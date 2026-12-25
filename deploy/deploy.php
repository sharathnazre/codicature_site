<?php
declare(strict_types=1);

/**
 * codiCature Automated Hostinger CLI Deployment & Initialization Script
 * STRICTLY CLI ONLY — refuses HTTP execution!
 *
 * Safeguards:
 *   - Stops if required MySQL privileges are missing.
 *   - Stops immediately if pre-upgrade backup creation or integrity validation fails.
 *   - Never retries failed migrations unless --retry-failed is passed explicitly.
 *   - Validates SHA-256 checksums of previously applied migrations.
 *   - Never overwrites existing private .env or uploaded media files.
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
    foreach ([dirname(__DIR__) . '/public_html', dirname(__DIR__) . '/dist', dirname(__DIR__) . '/public'] as $c) {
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
$retryFailed = $hasFlag('--retry-failed');

if (!$doCheck && !$doInstall && !$doMigrate && !$doVerify) {
    $doVerify = true;
}

echo "=== codiCature Automated Hostinger Deployment ===\n";
echo "Environment: {$config['app_env']} | Timezone: {$config['timezone']} | Currency: {$config['default_currency']}\n";

$requiredExts = ['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl', 'fileinfo'];
$missingExts = array_values(array_filter($requiredExts, fn($e) => !extension_loaded($e)));
if (count($missingExts) > 0) {
    fwrite(STDERR, '[FAIL] Missing PHP extensions: ' . implode(', ', $missingExts) . "\n");
    exit(1);
}
echo '[OK] PHP ' . PHP_VERSION . " with required extensions.\n";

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

$privs = dbCheckPrivileges($pdo);
if ($privs['checked'] && !$privs['has_all_required']) {
    fwrite(STDERR, '[FAIL] Missing required MySQL privileges: ' . implode(', ', $privs['missing']) . "\n");
    exit(1);
}
if ($privs['checked']) {
    echo "[OK] MySQL privileges verified.\n";
}

if ($doCheck) {
    echo "[OK] Pre-flight check completed.\n";
    exit(0);
}

if ($doInstall) {
    if (!dbAcquireLock($pdo, 'codicature_install_lock', 30)) {
        fwrite(STDERR, "[FAIL] Another installation process holds the lock.\n");
        exit(1);
    }
    try {
        $existingCount = (int)$pdo->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn();
        if ($existingCount > 0) {
            $bkp = createDatabaseBackup($pdo, $config, 'Pre-Install Safety Backup', 'Scheduled', 'cli_deploy');
            if (!$bkp['ok'] || empty($bkp['validated'])) {
                fwrite(STDERR, '[FAIL] Pre-install backup failed (' . ($bkp['error'] ?: 'validation failed') . "). Aborting safely.\n");
                exit(1);
            }
            if ($bkp['filename'] !== '') {
                echo "[OK] Validated safety backup saved: {$bkp['filename']} ({$bkp['size_bytes']} bytes)\n";
            }
        }

        $schemaPath = $publicDir . '/codicature_schema.sql';
        if (!is_file($schemaPath) || !is_readable($schemaPath)) {
            fwrite(STDERR, "[FAIL] Missing codicature_schema.sql in {$publicDir}\n");
            exit(1);
        }
        $count = executeSqlStatements($pdo, (string)file_get_contents($schemaPath));
        echo "[OK] Schema applied non-destructively ({$count} statements).\n";

        $mig = runPendingMigrations($pdo, $config, $publicDir . '/migrations', 'cli_deploy', $allowDestructive, $existingCount > 0, $retryFailed);
        if (!$mig['ok']) {
            fwrite(STDERR, "[FAIL] {$mig['error']}\n");
            exit(1);
        }
        echo '[OK] Migrations applied now: ' . count($mig['applied_now']) . " (already applied: {$mig['already_applied']}).\n";

        $seeds = seedApplicationDefaults($pdo, $config, 'cli_deploy');
        echo '[OK] Application defaults ensured: ' . json_encode($seeds) . "\n";
    } finally {
        dbReleaseLock($pdo, 'codicature_install_lock');
    }
}

if ($doMigrate && !$doInstall) {
    $mig = runPendingMigrations($pdo, $config, $publicDir . '/migrations', 'cli_deploy', $allowDestructive, true, $retryFailed);
    if (!$mig['ok']) {
        fwrite(STDERR, "[FAIL] {$mig['error']}\n");
        if (!empty($mig['blocked_destructive'])) {
            fwrite(STDERR, 'Blocked operations: ' . json_encode($mig['blocked_destructive']) . "\n");
        }
        if (!empty($mig['checksum_mismatches'])) {
            fwrite(STDERR, 'Checksum mismatches: ' . json_encode($mig['checksum_mismatches']) . "\n");
        }
        exit(1);
    }
    if (!empty($mig['backup']['filename'])) {
        echo "[OK] Validated pre-migration backup created: {$mig['backup']['filename']}\n";
    }
    echo '[OK] Migrations applied now: ' . count($mig['applied_now']) . " (already applied: {$mig['already_applied']}).\n";
}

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
    echo "Schema version: {$migStatus['schema_version']} | Pending: {$migStatus['pending_count']} | Failed: {$migStatus['failed_count']} | Checksum mismatches: " . count($migStatus['checksum_mismatches']) . "\n";
    echo 'Backup dir: ' . ($bkpCheck['outside_public'] && $bkpCheck['writable'] ? 'READY' : 'ATTENTION (' . $bkpCheck['path_status'] . ')') . "\n";
    echo 'Uploads dir: ' . ($uploadsWritable ? 'WRITABLE' : 'NOT WRITABLE') . "\n";
    echo 'WhatsApp API: ' . (!empty($config['whatsapp']['enabled']) ? 'ENABLED' : 'DISABLED (waiting for Meta creds)') . "\n";

    if (count($missing) > 0 || $migStatus['pending_count'] > 0 || $migStatus['failed_count'] > 0 || count($migStatus['checksum_mismatches']) > 0) {
        echo "[WARN] Verification found pending or failed database items.\n";
        exit(2);
    }
    echo "[OK] Deployment verification passed.\n";
}
exit(0);
