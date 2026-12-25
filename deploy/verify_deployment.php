<?php
declare(strict_types=1);

/**
 * codiCature Post-Deployment Verification Script (CLI ONLY)
 *
 * Usage:
 *   /usr/bin/php deploy/verify_deployment.php --public-dir=/home/u732498060/domains/codicature.com/public_html
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Forbidden: CLI execution only.\n");
}

$publicDir = '';
foreach (array_slice($argv ?? [], 1) as $a) {
    if (str_starts_with($a, '--public-dir=')) {
        $publicDir = substr($a, 13);
    }
}
if ($publicDir === '') {
    foreach ([dirname(__DIR__) . '/public_html', dirname(__DIR__) . '/dist', dirname(__DIR__) . '/public'] as $c) {
        if (is_dir($c . '/api')) {
            $publicDir = $c;
            break;
        }
    }
}

if ($publicDir === '' || !is_dir($publicDir . '/api')) {
    fwrite(STDERR, "[FAIL] API directory not found. Pass --public-dir=/path/to/public_html\n");
    exit(1);
}

require_once $publicDir . '/api/env.php';
require_once $publicDir . '/api/db.php';
require_once $publicDir . '/api/backup_helper.php';
require_once $publicDir . '/api/bootstrap_helper.php';
require_once $publicDir . '/api/migration_runner.php';

$config = require $publicDir . '/api/config.php';
$failures = 0;
$report = function (string $status, string $label, string $detail = '') use (&$failures): void {
    if ($status === 'FAIL') {
        $failures++;
    }
    echo sprintf("[%-4s] %s%s\n", $status, $label, $detail !== '' ? " — {$detail}" : '');
};

$envMeta = envLoaderMeta();
$report($envMeta['file_found'] || envValue('DB_HOST') !== '' ? 'OK' : 'FAIL', 'Environment source', $envMeta['file_found'] ? $envMeta['file_location'] : 'runtime_only');
$report(version_compare(PHP_VERSION, '8.1.0', '>=') ? 'OK' : 'FAIL', 'PHP version', PHP_VERSION);

foreach (['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl', 'fileinfo'] as $ext) {
    $report(extension_loaded($ext) ? 'OK' : 'FAIL', "PHP extension: {$ext}");
}

foreach (['.htaccess', 'api/.htaccess', 'codicature_schema.sql', 'index.html'] as $rel) {
    $report(is_file($publicDir . '/' . $rel) ? 'OK' : 'FAIL', "Package file: {$rel}");
}

$uploadsWritable = is_dir($config['upload']['dir']) && is_writable($config['upload']['dir']);
$report($uploadsWritable ? 'OK' : 'WARN', 'Uploads directory writable');

$bkp = inspectBackupDirectory($config);
$report($bkp['outside_public'] && $bkp['writable'] ? 'OK' : 'WARN', 'Backup directory outside public_html', $bkp['path_status']);

$smtpReady = !empty($config['smtp']['enabled']) && $config['smtp']['host'] !== '' && $config['smtp']['user'] !== '' && $config['smtp']['pass'] !== '';
$report($smtpReady ? 'OK' : 'WARN', 'SMTP configured (no email sent)', $config['smtp']['port'] . ' ' . $config['smtp']['encryption']);
$report(empty($config['whatsapp']['enabled']) || !empty($config['whatsapp']['has_valid_creds']) ? 'OK' : 'FAIL', 'WhatsApp safe gate', !empty($config['whatsapp']['enabled']) ? 'active' : 'disabled');

try {
    $pdo = getDb();
    $pdo->query('SELECT 1');
    $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
    $report('OK', 'MySQL connection', "{$meta['ver']} · {$meta['cs']} · {$meta['tz']}");

    $privs = dbCheckPrivileges($pdo);
    $report($privs['has_all_required'] ? 'OK' : 'WARN', 'MySQL privileges', $privs['has_all_required'] ? 'all required present' : ('missing: ' . implode(',', $privs['missing'])));

    $existing = array_map('strtolower', array_map('strval', $pdo->query('SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchAll(PDO::FETCH_COLUMN)));
    $required = getRequiredTablesList();
    $missing = array_values(array_filter($required, fn($t) => !in_array(strtolower($t), $existing, true)));
    $report(count($missing) === 0 ? 'OK' : 'FAIL', 'Required database tables', count($existing) . ' present, ' . count($missing) . ' missing');

    $mig = inspectMigrationStatus($pdo, $publicDir . '/migrations');
    $report($mig['pending_count'] === 0 && $mig['failed_count'] === 0 ? 'OK' : 'FAIL', 'Schema migrations', "version={$mig['schema_version']}, pending={$mig['pending_count']}, failed={$mig['failed_count']}");

    $locked = false;
    if (in_array('system_install_state', $existing, true)) {
        $locked = (int)$pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetchColumn() === 1;
    }
    $report($locked ? 'OK' : 'WARN', 'Installer lock state', $locked ? 'locked' : 'unlocked');
} catch (Throwable $e) {
    $classified = classifyDatabaseError($e);
    $report('FAIL', 'MySQL connection', $classified['message']);
}

exit($failures > 0 ? 1 : 0);
