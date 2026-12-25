<?php
declare(strict_types=1);

/**
 * codiCature Database Connectivity & Hosting Check (/api/db_test.php)
 *
 * Reports real PHP/MySQL connectivity (via PDO from server .env), privilege checks,
 * missing tables, migration readiness, and safe installation state
 * WITHOUT EVER exposing DB_HOST, DB_NAME, DB_USER, DB_PASS, DSN, or raw PDO strings.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/bootstrap_helper.php';
require_once __DIR__ . '/migration_runner.php';

$config = require __DIR__ . '/config.php';
$envMeta = envLoaderMeta();

$uploadsDir = (string)($config['upload']['dir'] ?? (dirname(__DIR__) . '/uploads'));
$envLoaded = trim((string)($config['db']['host'] ?? '')) !== ''
    && trim((string)($config['db']['name'] ?? '')) !== ''
    && trim((string)($config['db']['user'] ?? '')) !== '';
$tokenConfigured = strlen((string)($config['install_token'] ?? '')) >= 12;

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
    'env_file_found'     => !empty($envMeta['file_found']),
    'env_file_location'  => (string)($envMeta['file_location'] ?? 'none'),
    'token_configured'   => $tokenConfigured,
    'schema_file_exists' => is_file(dirname(__DIR__) . '/codicature_schema.sql'),
];

$isAdmin = getAuthenticatedUser() !== null;
$requiredTables = getRequiredTablesList();

$dbResult = [
    'connected'                => false,
    'engine'                   => strtoupper((string)($config['db']['engine'] ?? 'mysql')),
    'error_code'               => null,
    'message'                  => '',
    'server_version'           => null,
    'charset'                  => null,
    'session_tz'               => null,
    'tables_count'             => 0,
    'required_tables_count'    => count($requiredTables),
    'missing_tables'           => [],
    'missing_tables_count'     => 0,
    'schema_ready'             => false,
    'schema_version'           => null,
    'pending_migrations_count' => 0,
    'privileges_checked'       => false,
    'privileges_ok'            => null,
    'missing_grants'           => [],
    'is_installed'             => false,
    'users_count'              => 0,
    'workspace_ready'          => false,
    'auto_install_ready'       => false,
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
    $dbResult['missing_tables_count'] = count($missing);

    $mig = inspectMigrationStatus($pdo, dirname(__DIR__) . '/migrations');
    $dbResult['schema_version'] = $mig['schema_version'];
    $dbResult['pending_migrations_count'] = $mig['pending_count'];

    $privs = dbCheckPrivileges($pdo);
    $dbResult['privileges_checked'] = (bool)$privs['checked'];
    $dbResult['privileges_ok'] = $privs['checked'] ? (bool)$privs['has_all_required'] : null;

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

    // Share missing table & grant names only to authenticated admins OR while installation is still unlocked
    $canInspectSchemaDetails = $isAdmin || !$dbResult['is_installed'];
    $dbResult['missing_tables'] = $canInspectSchemaDetails ? $missing : [];
    $dbResult['missing_grants'] = $canInspectSchemaDetails ? $privs['missing'] : [];

    // Ready for authorized automatic install when DB connects, privileges pass, token is configured, and not locked
    $privsReady = !$privs['checked'] || (bool)$privs['has_all_required'];
    $dbResult['auto_install_ready'] = $dbResult['connected']
        && !$dbResult['is_installed']
        && $privsReady
        && $tokenConfigured
        && $checks['schema_file_exists'];

    if (!$dbResult['schema_ready']) {
        $dbResult['message'] = 'MySQL connected, but ' . count($missing) . ' required table(s) are missing. Ready for authorized installation.';
    } elseif (!$privsReady) {
        $dbResult['message'] = 'MySQL connected, but required database privileges are missing.';
    }
} catch (Throwable $e) {
    $classified = classifyDatabaseError($e);
    $dbResult['connected'] = false;
    $dbResult['error_code'] = $classified['code'];
    $dbResult['message'] = $classified['message'];
    error_log('codiCature db_test error [' . $classified['code'] . ']: ' . $e->getMessage());
}

sendJson([
    'ok'               => $dbResult['connected'],
    'environment'      => $config['app_env'],
    'timezone'         => $config['timezone'],
    'default_currency' => $config['default_currency'],
    'requirements'     => $checks,
    'database'         => $dbResult,
    'checked_at'       => date('c'),
]);
