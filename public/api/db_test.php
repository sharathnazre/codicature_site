<?php
declare(strict_types=1);

/**
 * codiCature Database Connectivity & Hosting Check (/api/db_test.php)
 *
 * Reports real PHP/MySQL connectivity status WITHOUT EVER exposing
 * DB_HOST, DB_NAME, DB_USER, DB_PASS, DSN, file paths, or raw PDO error strings.
 *
 * - GET: safe status summary (for pre-login setup wizard and admin DB test button)
 * - Authenticated Admin (Bearer token) receives table readiness breakdown.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$config = require __DIR__ . '/config.php';

function classifyDbError(Throwable $e): array
{
    $code = (int)$e->getCode();
    $msg = strtolower($e->getMessage());

    if (str_contains($msg, 'not configured')) {
        return ['code' => 'env_missing', 'message' => 'Database environment variables (DB_NAME, DB_USER) are missing in server .env.'];
    }
    if ($code === 1045 || str_contains($msg, 'access denied')) {
        return ['code' => 'auth_failed', 'message' => 'MySQL rejected the configured username or password. Verify .env credentials in Hostinger hPanel.'];
    }
    if ($code === 1049 || str_contains($msg, 'unknown database')) {
        return ['code' => 'database_missing', 'message' => 'Configured MySQL database does not exist. Verify DB_NAME in server .env.'];
    }
    if ($code === 2002 || $code === 2003 || $code === 2005 || str_contains($msg, 'getaddrinfo') || str_contains($msg, 'connection refused') || str_contains($msg, 'timed out')) {
        return ['code' => 'host_unreachable', 'message' => 'Unable to reach the MySQL host/port. Confirm Hostinger DB host/port and firewall access.'];
    }
    return ['code' => 'connection_error', 'message' => 'Unable to establish a MySQL connection. Check server error logs.'];
}

$uploadsDir = (string)($config['upload']['dir'] ?? (dirname(__DIR__) . '/uploads'));
$envLoaded = envValue('DB_NAME') !== '' && envValue('DB_USER') !== '';

$checks = [
    'php_version_ok'     => version_compare(PHP_VERSION, '8.1.0', '>='),
    'php_version'        => PHP_VERSION,
    'ext_pdo'            => extension_loaded('pdo'),
    'ext_pdo_mysql'      => extension_loaded('pdo_mysql'),
    'ext_json'           => extension_loaded('json'),
    'ext_mbstring'       => extension_loaded('mbstring'),
    'ext_openssl'        => extension_loaded('openssl'),
    'ext_fileinfo'       => extension_loaded('fileinfo'),
    'uploads_writable'   => is_dir($uploadsDir) && is_writable($uploadsDir),
    'env_configured'     => $envLoaded,
    'schema_file_exists' => is_file(dirname(__DIR__) . '/codicature_schema.sql'),
];

$isAdmin = getAuthenticatedUser() !== null;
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

$dbResult = [
    'connected'       => false,
    'error_code'      => null,
    'message'         => '',
    'server_version'  => null,
    'charset'         => null,
    'session_tz'      => null,
    'tables_count'    => 0,
    'missing_tables'  => [],
    'schema_ready'    => false,
    'is_installed'    => false,
    'users_count'     => 0,
    'workspace_ready' => false,
];

try {
    $pdo = getDb();
    $pdo->query('SELECT 1');
    $dbResult['connected'] = true;
    $dbResult['message'] = 'MySQL connection succeeded.';

    $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
    if ($meta) {
        $dbResult['server_version'] = (string)$meta['ver'];
        $dbResult['charset'] = (string)$meta['cs'];
        $dbResult['session_tz'] = (string)$meta['tz'];
    }

    $tables = $pdo->query(
        'SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()'
    )->fetchAll(PDO::FETCH_COLUMN);
    $tableSet = array_map('strtolower', array_map('strval', $tables));
    $dbResult['tables_count'] = count($tableSet);

    $missing = [];
    foreach ($requiredTables as $tbl) {
        if (!in_array(strtolower($tbl), $tableSet, true)) {
            $missing[] = $tbl;
        }
    }
    $dbResult['schema_ready'] = count($missing) === 0;
    if ($isAdmin || !$dbResult['schema_ready']) {
        $dbResult['missing_tables'] = $isAdmin ? $missing : [];
        $dbResult['missing_tables_count'] = count($missing);
    }

    if (in_array('users', $tableSet, true)) {
        $dbResult['users_count'] = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
    }
    if (in_array('workspace_store', $tableSet, true)) {
        $dbResult['workspace_ready'] = (int)$pdo->query('SELECT COUNT(*) FROM workspace_store WHERE id = 1')->fetchColumn() > 0;
    }
    if (in_array('system_install_state', $tableSet, true)) {
        $state = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
        $dbResult['is_installed'] = $state ? ((int)$state['is_installed'] === 1) : ($dbResult['users_count'] > 0);
    } else {
        $dbResult['is_installed'] = $dbResult['users_count'] > 0;
    }
} catch (Throwable $e) {
    $classified = classifyDbError($e);
    $dbResult['connected'] = false;
    $dbResult['error_code'] = $classified['code'];
    $dbResult['message'] = $classified['message'];
    error_log('codiCature db_test error [' . $classified['code'] . ']: ' . $e->getMessage());
}

sendJson([
    'ok'                 => $dbResult['connected'],
    'environment'        => $config['app_env'],
    'timezone'           => $config['timezone'],
    'default_currency'   => $config['default_currency'],
    'requirements'       => $checks,
    'database'           => $dbResult,
    'checked_at'         => date('c'),
]);
