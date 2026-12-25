<?php
declare(strict_types=1);

/**
 * codiCature Automated Hostinger CLI Deployment & Initialization Script
 *
 * STRICTLY CLI ONLY — refuses HTTP execution!
 *
 * Usage (via Hostinger SSH):
 *   /usr/bin/php deploy/deploy.php --install
 *   /usr/bin/php deploy/deploy.php --migrate
 *   /usr/bin/php deploy/deploy.php --verify
 *   /usr/bin/php deploy/deploy.php --install --admin-user=owner --admin-email=info@codicature.com --admin-pass-stdin
 *
 * Flags:
 *   --check              Verify env, PHP extensions, DB connection & privileges without writes
 *   --install            Create missing tables non-destructively, migrate, and seed defaults
 *   --migrate            Backup DB outside public_html and apply pending SQL migrations
 *   --verify             Run full production readiness verification report
 *   --allow-destructive  Explicitly approve destructive SQL statements in pending migrations
 *   --public-dir=PATH    Override path to public_html (defaults to ../public_html or ../dist)
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Forbidden: CLI execution only.\n");
}

$args = array_slice($argv ?? [], 1);
$hasFlag = fn(string $flag): bool => in_array($flag, $args, true);
$getOpt = function (string $prefix) use ($args): string {
    foreach ($args as $a) {
        if (str_starts_with($a, $prefix . '=')) {
            return substr($a, strlen($prefix) + 1);
        }
    }
    return '';
};

$publicDir = $getOpt('--public-dir');
if ($publicDir === '') {
    $candidates = [
        dirname(__DIR__) . '/public_html',
        dirname(__DIR__) . '/dist',
        dirname(__DIR__) . '/public',
    ];
    foreach ($candidates as $c) {
        if (is_dir($c . '/api')) {
            $publicDir = $c;
            break;
        }
    }
}

if ($publicDir === '' || !is_dir($publicDir . '/api')) {
    fwrite(STDERR, "[FAIL] Could not locate public API directory. Pass --public-dir=/path/to/public_html\n");
    exit(1);
}

require_once $publicDir . '/api/env.php';
require_once $publicDir . '/api/db.php';
require_once $publicDir . '/api/backup_helper.php';
require_once $publicDir . '/api/bootstrap_helper.php';
require_once $publicDir . '/api/migration_runner.php';

$config = require $publicDir . '/api/config.php';
$doCheck = $hasFlag('--check');
$doInstall = $hasFlag('--install');
$doMigrate = $hasFlag('--migrate');
$doVerify = $hasFlag('--verify');
$allowDestructive = $hasFlag('--allow-destructive');

if (!$doCheck && !$doInstall && !$doMigrate && !$doVerify) {
    $doVerify = true;
}

echo "=== codiCature Automated Hostinger Deployment ===\n";
echo "Environment: {$config['app_env']} | Timezone: {$config['timezone']} | Currency: {$config['default_currency']}\n";

// 1. PHP Extensions
$requiredExts = ['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl', 'fileinfo'];
$missingExts = array_values(array_filter($requiredExts, fn($e) => !extension_loaded($e)));
if (count($missingExts) > 0) {
    fwrite(STDERR, '[FAIL] Missing PHP extensions: ' . implode(', ', $missingExts) . "\n");
    exit(1);
}
echo '[OK] PHP ' . PHP_VERSION . " with required extensions.\n";

// 2. Database connection
try {
    $pdo = getDb();
    $pdo->query('SELECT 1');
    $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
    echo "[OK] MySQL connected ({$meta['ver']}, charset={$meta['cs']}, tz={$meta['tz']}).\n";
} catch (Throwable $e) {
    $classified = classifyDatabaseError($e);
    fwrite(STDERR, "[FAIL] {$classified['message']}\n");
    exit(1);
}

// 3. Privileges
$privs = dbCheckPrivileges($pdo);
if ($privs['checked']) {
    if ($privs['has_all_required']) {
        echo "[OK] MySQL privileges verified.\n";
    } else {
        echo '[WARN] Missing MySQL privileges: ' . implode(', ', $privs['missing']) . "\n";
    }
}

if ($doCheck) {
    echo "[OK] Pre-flight check completed.\n";
    exit(0);
}

// 4. Install schema non-destructively & seed defaults
if ($doInstall) {
    if (!dbAcquireLock($pdo, 'codicature_install_lock', 30)) {
        fwrite(STDERR, "[FAIL] Another installation process holds the lock.\n");
        exit(1);
    }
    try {
        $schemaPath = $publicDir . '/codicature_schema.sql';
        if (!is_file($schemaPath) || !is_readable($schemaPath)) {
            fwrite(STDERR, "[FAIL] Missing codicature_schema.sql in {$publicDir}\n");
            exit(1);
        }
        $existingCount = (int)$pdo->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn();
        if ($existingCount > 0) {
            $bkp = createDatabaseBackup($pdo, $config, 'Pre-Install Safety Backup', 'Scheduled', 'cli_deploy');
            echo $bkp['ok'] && $bkp['filename'] !== ''
                ? "[OK] Safety backup saved: {$bkp['filename']} ({$bkp['size_bytes']} bytes)\n"
                : "[WARN] Safety backup skipped or unavailable: {$bkp['error']}\n";
        }
        $sql = file_get_contents($schemaPath);
        $count = executeSqlStatements($pdo, (string)$sql);
        echo "[OK] Schema applied non-destructively ({$count} statements).\n";

        $mig = runPendingMigrations($pdo, $config, $publicDir . '/migrations', 'cli_deploy', $allowDestructive, $existingCount > 0);
        if (!$mig['ok']) {
            fwrite(STDERR, "[FAIL] {$mig['error']}\n");
            exit(1);
        }
        echo '[OK] Migrations applied now: ' . count($mig['applied_now']) . " (already applied: {$mig['already_applied']}).\n";

        $seeds = seedApplicationDefaults($pdo, $config, 'cli_deploy');
        echo '[OK] Application defaults ensured: ' . json_encode($seeds) . "\n";

        // Optional secure initial Super Admin creation (password read ONLY from stdin)
        $adminUser = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', $getOpt('--admin-user')));
        $adminEmail = trim($getOpt('--admin-email'));
        $adminName = trim($getOpt('--admin-name')) ?: 'Super Administrator';
        if ($adminUser !== '' && $hasFlag('--admin-pass-stdin')) {
            $existingUsers = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
            if ($existingUsers > 0) {
                echo "[SKIP] Administrator account(s) already exist; skipping admin creation.\n";
            } else {
                $password = rtrim((string)fgets(STDIN), "\r\n");
                if (strlen($password) < 8) {
                    fwrite(STDERR, "[FAIL] Password read from STDIN must be at least 8 characters.\n");
                    exit(1);
                }
                $pdo->beginTransaction();
                $hash = password_hash($password, PASSWORD_DEFAULT);
                $pdo->prepare(
                    'INSERT INTO users (username, email, password_hash, full_name, is_active, must_change_password)
                     VALUES (:u, :e, :h, :n, 1, 0)'
                )->execute([':u' => $adminUser, ':e' => $adminEmail, ':h' => $hash, ':n' => $adminName]);
                $uid = (int)$pdo->lastInsertId();
                $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (:uid, "super_admin")')->execute([':uid' => $uid]);
                $pdo->prepare(
                    'INSERT INTO system_install_state (id, is_installed, schema_version, installed_at, installed_by, php_version, mysql_version, default_currency, timezone)
                     VALUES (1, 1, :sv, NOW(), :by, :php, :mysql, :curr, :tz)
                     ON DUPLICATE KEY UPDATE is_installed = 1, schema_version = VALUES(schema_version), installed_at = NOW(), installed_by = VALUES(installed_by)'
                )->execute([
                    ':sv'    => CODICATURE_SCHEMA_VERSION,
                    ':by'    => $adminUser,
                    ':php'   => PHP_VERSION,
                    ':mysql' => (string)$pdo->query('SELECT VERSION()')->fetchColumn(),
                    ':curr'  => $config['default_currency'],
                    ':tz'    => $config['timezone'],
                ]);
                $pdo->commit();
                echo "[OK] Initial Super Administrator created ({$adminUser}) and installer locked.\n";
            }
        }
    } finally {
        dbReleaseLock($pdo, 'codicature_install_lock');
    }
}

// 5. Run migrations independently if requested
if ($doMigrate && !$doInstall) {
    $mig = runPendingMigrations($pdo, $config, $publicDir . '/migrations', 'cli_deploy', $allowDestructive, true);
    if (!$mig['ok']) {
        fwrite(STDERR, "[FAIL] {$mig['error']}\n");
        if (!empty($mig['blocked_destructive'])) {
            fwrite(STDERR, 'Blocked operations: ' . json_encode($mig['blocked_destructive']) . "\n");
        }
        exit(1);
    }
    if (!empty($mig['backup']['filename'])) {
        echo "[OK] Pre-migration backup created: {$mig['backup']['filename']}\n";
    }
    echo '[OK] Migrations applied now: ' . count($mig['applied_now']) . " (already applied: {$mig['already_applied']}).\n";
}

// 6. Verify readiness
if ($doVerify) {
    $required = getRequiredTablesList();
    $existing = array_map(
        'strtolower',
        array_map('strval', $pdo->query('SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchAll(PDO::FETCH_COLUMN))
    );
    $missing = array_values(array_filter($required, fn($t) => !in_array(strtolower($t), $existing, true)));
    $migStatus = inspectMigrationStatus($pdo, $publicDir . '/migrations');
    $bkpCheck = inspectBackupDirectory($config);
    $uploadsWritable = is_dir($config['upload']['dir']) && is_writable($config['upload']['dir']);

    echo "Tables: " . count($existing) . ' total, ' . count($missing) . " missing required.\n";
    echo "Schema version: {$migStatus['schema_version']} | Pending migrations: {$migStatus['pending_count']} | Failed: {$migStatus['failed_count']}\n";
    echo 'Backup dir: ' . ($bkpCheck['outside_public'] && $bkpCheck['writable'] ? 'READY' : 'ATTENTION (' . $bkpCheck['path_status'] . ')') . "\n";
    echo 'Uploads dir: ' . ($uploadsWritable ? 'WRITABLE' : 'NOT WRITABLE') . "\n";
    echo 'WhatsApp API: ' . (!empty($config['whatsapp']['enabled']) ? 'ENABLED' : 'DISABLED (waiting for Meta creds)') . "\n";

    if (count($missing) > 0 || $migStatus['pending_count'] > 0 || $migStatus['failed_count'] > 0) {
        echo "[WARN] Run with --install or --migrate to finish initialization.\n";
        exit(2);
    }
    echo "[OK] Deployment verification passed.\n";
}
exit(0);
