<?php
declare(strict_types=1);

/**
 * codiCature Protected Administrator Configuration Diagnostics (/api/diagnostics.php)
 *
 * Strictly requires authenticated Super Admin or Administrator Bearer token.
 * Displays ONLY masked values and real test results — NEVER exposes secrets,
 * passwords, tokens, DSNs, or raw private filesystem paths.
 *
 * Routes:
 *   GET                        -> Full masked configuration, migration & health diagnostics
 *   POST ?action=test_smtp     -> Execute real SMTP SSL/STARTTLS auth + test email
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/smtp_mailer.php';
require_once __DIR__ . '/backup_helper.php';
require_once __DIR__ . '/bootstrap_helper.php';
require_once __DIR__ . '/migration_runner.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$config = require __DIR__ . '/config.php';

// Enforce strict administrator authentication BEFORE inspecting or returning anything
$actor = requireAuth();
requireRoles($actor, ['super_admin', 'administrator']);

if ($method === 'POST' && $action === 'test_smtp') {
    $body = getJsonBody();
    $recipient = cleanString($body['to'] ?? ($actor['email'] ?? ''), 190);
    if (!filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
        sendJson(['error' => 'Please enter a valid recipient email address for the SMTP test.'], 400);
    }

    $subject = 'codiCature SMTP Test (' . strtoupper((string)$config['app_env']) . ')';
    $message = "This is a live SMTP authentication test sent from codiCature Configuration Diagnostics.\n"
        . "Time (IST): " . date('Y-m-d H:i:s T') . "\n"
        . "If you received this email, outbound SMTP authentication is working correctly.";

    $res = sendSmtpEmail($config['smtp'] ?? [], $recipient, $subject, $message);

    try {
        $pdo = getDb();
        writeAuditLog($pdo, $actor, 'SMTP Test', 'Diagnostics', maskValue($recipient, 2, 4), [
            'ok'        => $res['ok'],
            'stage'     => $res['stage'],
            'transport' => $res['transport'],
        ]);
    } catch (Throwable $ignored) {
        // Do not fail SMTP response if audit DB write is unavailable
    }

    sendJson([
        'ok'         => $res['ok'],
        'stage'      => $res['stage'],
        'transport'  => $res['transport'],
        'error'      => $res['error'],
        'checked_at' => date('c'),
    ], $res['ok'] ? 200 : 502);
}

if ($method !== 'GET') {
    sendJson(['error' => 'Method not allowed.'], 405);
}

$envMeta = envLoaderMeta();
$envKeys = [
    'APP_ENV', 'APP_URL', 'APP_TIMEZONE', 'DEFAULT_CURRENCY',
    'DB_ENGINE', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASS', 'DB_CHARSET',
    'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS',
    'INSTALL_TOKEN', 'CRON_SECRET', 'TOKEN_TTL_HOURS', 'BACKUP_DIR',
    'WA_ENABLED', 'WA_PHONE_NUMBER_ID', 'WA_TOKEN',
];
$envSources = [];
foreach ($envKeys as $k) {
    $envSources[$k] = envSource($k);
}

$requiredTables = getRequiredTablesList();
$dbDiag = [
    'connected'          => false,
    'host_masked'        => maskValue((string)$config['db']['host'], 3, 4),
    'port'               => (int)$config['db']['port'],
    'database_masked'    => maskValue((string)$config['db']['name'], 3, 3),
    'user_masked'        => maskValue((string)$config['db']['user'], 3, 3),
    'has_password'       => (string)$config['db']['pass'] !== '',
    'server_version'     => null,
    'charset'            => null,
    'session_tz'         => null,
    'tables_count'       => 0,
    'missing_tables'     => [],
    'schema_ready'       => false,
    'privileges_ok'      => null,
    'missing_privileges' => [],
    'message'            => '',
];
$migrationsDiag = [
    'schema_version' => 'uninitialized',
    'applied_count'  => 0,
    'failed_count'   => 0,
    'pending_count'  => 0,
    'pending'        => [],
    'failed'         => [],
];
$installerLocked = false;
$installedAt = null;
$cronDiag = [
    'cron_secret_configured' => (string)$config['cron_secret'] !== '',
    'last_notification_at'   => null,
    'recent_sent'            => 0,
    'recent_failed'          => 0,
    'recommended_schedule'   => '0 3 * * * (08:30–09:00 IST daily via Hostinger CLI Cron)',
];

try {
    $pdo = getDb();
    $pdo->query('SELECT 1');
    $dbDiag['connected'] = true;
    $dbDiag['message'] = 'MySQL connection succeeded.';

    $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
    if ($meta) {
        $dbDiag['server_version'] = (string)$meta['ver'];
        $dbDiag['charset'] = (string)$meta['cs'];
        $dbDiag['session_tz'] = (string)$meta['tz'];
    }

    $privs = dbCheckPrivileges($pdo);
    $dbDiag['privileges_ok'] = $privs['checked'] ? $privs['has_all_required'] : null;
    $dbDiag['missing_privileges'] = $privs['missing'];

    $tables = $pdo->query('SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchAll(PDO::FETCH_COLUMN);
    $tableSet = array_map('strtolower', array_map('strval', $tables));
    $dbDiag['tables_count'] = count($tableSet);

    $missing = [];
    foreach ($requiredTables as $tbl) {
        if (!in_array(strtolower($tbl), $tableSet, true)) {
            $missing[] = $tbl;
        }
    }
    $dbDiag['missing_tables'] = $missing;
    $dbDiag['schema_ready'] = count($missing) === 0;

    $mig = inspectMigrationStatus($pdo, dirname(__DIR__) . '/migrations');
    $migrationsDiag = [
        'schema_version'      => $mig['schema_version'],
        'applied_count'       => $mig['applied_count'],
        'failed_count'        => $mig['failed_count'],
        'pending_count'       => $mig['pending_count'],
        'pending'             => $mig['pending'],
        'checksum_mismatches' => $mig['checksum_mismatches'] ?? [],
        'failed'              => array_map(fn($r) => ['filename' => $r['filename'] ?? '', 'error' => $r['error_message'] ?? ''], $mig['failed']),
    ];

    if (in_array('system_install_state', $tableSet, true)) {
        $stRow = $pdo->query('SELECT is_installed, installed_at FROM system_install_state WHERE id = 1')->fetch();
        if ($stRow) {
            $installerLocked = (int)$stRow['is_installed'] === 1;
            $installedAt = $stRow['installed_at'] ? (string)$stRow['installed_at'] : null;
        }
    }
    if (!$installerLocked && in_array('users', $tableSet, true)) {
        $installerLocked = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0;
    }

    if (in_array('notification_logs', $tableSet, true)) {
        $last = $pdo->query('SELECT MAX(sent_at) FROM notification_logs')->fetchColumn();
        $cronDiag['last_notification_at'] = $last ? (string)$last : null;
        $stats = $pdo->query(
            'SELECT
                SUM(CASE WHEN status = "Sent" AND sent_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS sent7,
                SUM(CASE WHEN status = "Failed" AND sent_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END) AS fail7
             FROM notification_logs'
        )->fetch();
        if ($stats) {
            $cronDiag['recent_sent'] = (int)($stats['sent7'] ?? 0);
            $cronDiag['recent_failed'] = (int)($stats['fail7'] ?? 0);
        }
    }
} catch (Throwable $e) {
    $classified = classifyDatabaseError($e);
    $dbDiag['message'] = $classified['message'];
    error_log('codiCature diagnostics DB error [' . $classified['code'] . ']');
}

// Backup Directory Diagnostic (shared confinement check)
$backupCheck = inspectBackupDirectory($config);

// SMTP Diagnostic (masked host/user — never password!)
$smtp = $config['smtp'];
$smtpDiag = [
    'enabled'      => !empty($smtp['enabled']),
    'host_masked'  => maskValue((string)$smtp['host'], 3, 4),
    'port'         => (int)$smtp['port'],
    'encryption'   => (string)$smtp['encryption'],
    'user_masked'  => maskValue((string)$smtp['user'], 2, 4),
    'from_masked'  => maskValue((string)$smtp['from_email'], 2, 4),
    'has_password' => (string)$smtp['pass'] !== '',
    'ready'        => !empty($smtp['enabled']) && (string)$smtp['host'] !== '' && (string)$smtp['user'] !== '' && (string)$smtp['pass'] !== '',
];

// Security & Integrations Diagnostic (never returns token values!)
$securityDiag = [
    'install_token_configured' => (string)$config['install_token'] !== '',
    'cron_secret_configured'   => (string)$config['cron_secret'] !== '',
    'token_ttl_hours'          => (int)$config['token_ttl_hours'],
    'installer_locked'         => $installerLocked,
    'installed_at'             => $installedAt,
    'whatsapp_enabled'         => !empty($config['whatsapp']['enabled']),
    'whatsapp_has_valid_creds' => !empty($config['whatsapp']['has_valid_creds']),
    'cors_origins_count'       => count($config['allowed_origins'] ?? []),
];

// PHP & Hosting Extensions
$uploadsDir = (string)($config['upload']['dir'] ?? (dirname(__DIR__) . '/uploads'));
$phpDiag = [
    'version'          => PHP_VERSION,
    'version_ok'       => version_compare(PHP_VERSION, '8.1.0', '>='),
    'ext_pdo'          => extension_loaded('pdo'),
    'ext_pdo_mysql'    => extension_loaded('pdo_mysql'),
    'ext_json'         => extension_loaded('json'),
    'ext_mbstring'     => extension_loaded('mbstring'),
    'ext_openssl'      => extension_loaded('openssl'),
    'ext_fileinfo'     => extension_loaded('fileinfo'),
    'socket_client_ok' => function_exists('stream_socket_client'),
    'uploads_writable' => is_dir($uploadsDir) && is_writable($uploadsDir),
];

sendJson([
    'ok'          => true,
    'checked_at'  => date('c'),
    'environment' => [
        'app_env'           => $config['app_env'],
        'app_url'           => $config['app_url'],
        'timezone'          => $config['timezone'],
        'default_currency'  => $config['default_currency'],
        'env_file_found'    => !empty($envMeta['file_found']),
        'env_file_location' => $envMeta['file_location'],
        'sources'           => $envSources,
    ],
    'database'    => $dbDiag,
    'migrations'  => $migrationsDiag,
    'smtp'        => $smtpDiag,
    'security'    => $securityDiag,
    'backups'     => [
        'configured'     => $backupCheck['configured'],
        'is_absolute'    => $backupCheck['is_absolute'],
        'outside_public' => $backupCheck['outside_public'],
        'exists'         => $backupCheck['exists'],
        'writable'       => $backupCheck['writable'],
        'protected'      => $backupCheck['protected'],
        'label'          => $backupCheck['label'],
    ],
    'php'         => $phpDiag,
    'cron'        => $cronDiag,
]);
