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
 *   GET                        -> Full masked configuration & health diagnostics
 *   POST ?action=test_smtp     -> Execute real SMTP SSL/STARTTLS auth + test email
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/smtp_mailer.php';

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
    'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASS',
    'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS',
    'INSTALL_TOKEN', 'CRON_SECRET', 'TOKEN_TTL_HOURS', 'BACKUP_DIR',
    'WA_ENABLED', 'WA_PHONE_NUMBER_ID', 'WA_TOKEN',
];
$envSources = [];
foreach ($envKeys as $k) {
    $envSources[$k] = envSource($k);
}

// 1. Live Database Diagnostic (masked host/db/user — never password!)
$requiredTables = [
    'users', 'roles', 'user_roles', 'user_sessions', 'audit_logs',
    'theme_settings', 'company_settings', 'system_settings', 'system_install_state',
    'pages', 'page_sections', 'navigation_menus', 'navigation_items', 'media_library',
    'services', 'solutions', 'technologies', 'portfolio_projects', 'blog_posts', 'enquiries',
    'clients', 'client_contacts', 'vendors', 'products', 'subscriptions',
    'domain_hosting_records', 'email_workspace_accounts', 'cloud_service_accounts',
    'amc_contracts', 'renewal_records', 'quotations', 'quotation_items',
    'invoices', 'invoice_items', 'payments', 'payment_allocations', 'payment_installments',
    'expenses', 'notification_rules', 'notification_templates', 'notification_logs',
    'workspace_store', 'seo_redirects', 'schema_migrations',
];

$dbDiag = [
    'connected'      => false,
    'host_masked'    => maskValue((string)$config['db']['host'], 3, 4),
    'port'           => (int)$config['db']['port'],
    'database_masked'=> maskValue((string)$config['db']['name'], 3, 3),
    'user_masked'    => maskValue((string)$config['db']['user'], 3, 3),
    'has_password'   => (string)$config['db']['pass'] !== '',
    'server_version' => null,
    'charset'        => null,
    'session_tz'     => null,
    'tables_count'   => 0,
    'missing_tables' => [],
    'schema_ready'   => false,
    'message'        => '',
];
$installerLocked = false;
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

    if (in_array('system_install_state', $tableSet, true)) {
        $stRow = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
        $installerLocked = $stRow && (int)$stRow['is_installed'] === 1;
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
    $code = (int)$e->getCode();
    $msg = strtolower($e->getMessage());
    if (str_contains($msg, 'not configured')) {
        $dbDiag['message'] = 'Missing DB_HOST, DB_NAME, or DB_USER in server environment.';
    } elseif ($code === 1045 || str_contains($msg, 'access denied')) {
        $dbDiag['message'] = 'MySQL authentication failed. Verify DB credentials in server .env.';
    } elseif ($code === 1049 || str_contains($msg, 'unknown database')) {
        $dbDiag['message'] = 'Configured database was not found on MySQL server.';
    } else {
        $dbDiag['message'] = 'Unable to connect to MySQL server. Verify host, port, and firewall access.';
    }
    error_log('codiCature diagnostics DB error: code=' . $code);
}

// 2. Backup Directory Diagnostic (confined strictly outside public_html)
$publicRoot = rtrim((string)($config['public_root'] ?? dirname(__DIR__)), '/\\');
$realPublic = realpath($publicRoot) ?: $publicRoot;
$backupDir = rtrim((string)($config['backup_dir'] ?? ''), '/\\');
$isAbsolute = $backupDir !== '' && (str_starts_with($backupDir, '/') || (bool)preg_match('/^[A-Za-z]:[\\\\\/]/', $backupDir));
$realBackup = $isAbsolute ? (realpath($backupDir) ?: $backupDir) : '';
$normPub = rtrim(str_replace('\\', '/', $realPublic), '/') . '/';
$normBkp = $realBackup !== '' ? (rtrim(str_replace('\\', '/', $realBackup), '/') . '/') : '';
$outsidePublic = $isAbsolute && !str_starts_with($normBkp, $normPub);
$backupExists = $outsidePublic && is_dir($backupDir);
if ($outsidePublic && !$backupExists) {
    @mkdir($backupDir, 0700, true);
    $backupExists = is_dir($backupDir);
}
$backupWritable = $backupExists && is_writable($backupDir);
if ($backupWritable && !is_file($backupDir . '/.htaccess')) {
    @file_put_contents($backupDir . '/.htaccess', "Options -Indexes\nRequire all denied\n");
}
$backupProtected = $backupExists && is_file($backupDir . '/.htaccess');

// 3. SMTP Diagnostic (masked host/user — never password!)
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

// 4. Security & Integrations Diagnostic (never returns token values!)
$securityDiag = [
    'install_token_configured' => (string)$config['install_token'] !== '',
    'cron_secret_configured'   => (string)$config['cron_secret'] !== '',
    'token_ttl_hours'          => (int)$config['token_ttl_hours'],
    'installer_locked'         => $installerLocked,
    'whatsapp_enabled'         => !empty($config['whatsapp']['enabled']),
    'whatsapp_has_valid_creds' => !empty($config['whatsapp']['has_valid_creds']),
    'cors_origins_count'       => count($config['allowed_origins'] ?? []),
];

// 5. PHP & Hosting Extensions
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
    'smtp'        => $smtpDiag,
    'security'    => $securityDiag,
    'backups'     => [
        'configured'     => $backupDir !== '',
        'is_absolute'    => $isAbsolute,
        'outside_public' => $outsidePublic,
        'exists'         => $backupExists,
        'writable'       => $backupWritable,
        'protected'      => $backupProtected,
        'label'          => $backupDir !== '' ? ('.../' . basename($backupDir)) : 'unset',
    ],
    'php'         => $phpDiag,
    'cron'        => $cronDiag,
]);
