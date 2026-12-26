<?php
declare(strict_types=1);

/**
 * codiCature Database Connectivity & Hosting Check (/api/db_test.php)
 *
 * Uses config.php as the single configuration provider and db.php for PDO (TCP or Unix socket).
 * Fixes the previous HTTP 500 caused by undefined getAuthenticatedUser(), catches ALL PHP
 * Errors/Exceptions/PDOExceptions, verifies SELECT 1, distinguishes auth vs connection vs
 * missing-table failures, and supports pre-installation testing via X-Install-Token.
 *
 * NEVER exposes DB_HOST, DB_NAME, DB_USER, DB_PASS, DB_SOCKET, DSN, or raw filesystem paths.
 */

// Ensure fatal/unexpected PHP errors always respond as sanitized JSON instead of blank HTTP 500
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate');

try {
    require_once __DIR__ . '/cors.php';
    require_once __DIR__ . '/env.php';
    require_once __DIR__ . '/db.php';
    require_once __DIR__ . '/auth_helper.php';
    require_once __DIR__ . '/bootstrap_helper.php';
    require_once __DIR__ . '/migration_runner.php';

    $config = getAppConfig();
    $envMeta = envLoaderMeta();
    $paths = $config['paths'] ?? [];
    $appRoot = (string)($paths['app_root'] ?? dirname(__DIR__));
    $uploadsDir = (string)($config['upload']['dir'] ?? ($appRoot . '/uploads'));
    $dbCfg = is_array($config['db'] ?? null) ? $config['db'] : [];

    $envConfigured = trim((string)($dbCfg['name'] ?? '')) !== ''
        && trim((string)($dbCfg['user'] ?? '')) !== ''
        && (trim((string)($dbCfg['host'] ?? '')) !== '' || trim((string)($dbCfg['socket'] ?? '')) !== '');

    $expectedInstallToken = (string)($config['install_token'] ?? '');
    $tokenConfigured = strlen($expectedInstallToken) >= 12;

    // Authorization check: admin Bearer session OR valid X-Install-Token header (pre-install)
    $adminUser = getAuthenticatedUser();
    $isAdmin = $adminUser !== null;

    $providedInstallToken = trim((string)($_SERVER['HTTP_X_INSTALL_TOKEN'] ?? ''));
    if ($providedInstallToken === '' && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $raw = @file_get_contents('php://input');
        if (is_string($raw) && trim($raw) !== '') {
            $body = json_decode($raw, true);
            if (is_array($body) && isset($body['install_token'])) {
                $providedInstallToken = trim((string)$body['install_token']);
            }
        }
    }
    $hasValidInstallToken = $tokenConfigured
        && $providedInstallToken !== ''
        && hash_equals($expectedInstallToken, $providedInstallToken);

    $authMethod = $isAdmin
        ? 'admin_session'
        : ($hasValidInstallToken ? 'install_token' : 'anonymous_minimal');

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
        'env_configured'     => $envConfigured,
        'env_file_found'     => !empty($envMeta['file_found']),
        'env_file_location'  => (string)($envMeta['file_location'] ?? 'none'),
        'token_configured'   => $tokenConfigured,
        'schema_file_exists' => is_file($appRoot . '/codicature_schema.sql'),
    ];

    $requiredTables = getRequiredTablesList();

    $dbResult = [
        'connected'                => false,
        'status'                   => 'connection_failed',
        'select_1_ok'              => false,
        'connection_mode'          => null,
        'engine'                   => strtoupper((string)($dbCfg['engine'] ?? 'mysql')),
        'auth_method'              => $authMethod,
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
        $ping = $pdo->query('SELECT 1 AS ok')->fetch();
        $dbResult['select_1_ok'] = $ping && (int)($ping['ok'] ?? 0) === 1;
        $dbResult['connected'] = $dbResult['select_1_ok'];
        $dbResult['connection_mode'] = dbLastConnectionMode();
        $dbResult['status'] = $dbResult['connected'] ? 'connected' : 'connection_failed';
        $dbResult['message'] = $dbResult['connected']
            ? 'MySQL connection succeeded (SELECT 1 verified).'
            : 'MySQL connected, but SELECT 1 verification failed.';

        $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
        if ($meta) {
            $dbResult['server_version'] = (string)($meta['ver'] ?? '');
            $dbResult['charset'] = (string)($meta['cs'] ?? '');
            $dbResult['session_tz'] = (string)($meta['tz'] ?? '');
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

        $mig = inspectMigrationStatus($pdo, $appRoot . '/migrations');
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

        // Reveal missing table/grant names only to authenticated admins OR authorized pre-install callers (X-Install-Token)
        $canInspectDetails = $isAdmin || (!$dbResult['is_installed'] && $hasValidInstallToken);
        $dbResult['missing_tables'] = $canInspectDetails ? $missing : [];
        $dbResult['missing_grants'] = $canInspectDetails ? $privs['missing'] : [];

        $privsReady = !$privs['checked'] || (bool)$privs['has_all_required'];
        $dbResult['auto_install_ready'] = $dbResult['connected']
            && !$dbResult['is_installed']
            && $privsReady
            && $tokenConfigured
            && $checks['schema_file_exists'];

        if (!$privsReady) {
            $dbResult['status'] = 'permission_denied';
            $dbResult['message'] = 'MySQL connected (SELECT 1 verified), but required database privileges are missing.';
        } elseif (!$dbResult['schema_ready']) {
            $dbResult['status'] = 'missing_tables';
            $dbResult['message'] = 'MySQL connected (SELECT 1 verified), but ' . count($missing) . ' required table(s) are missing. Ready for authorized installation.';
        }
    } catch (Throwable $e) {
        $classified = classifyDatabaseError($e);
        $dbResult['connected'] = false;
        $dbResult['select_1_ok'] = false;
        $dbResult['error_code'] = $classified['code'];
        $dbResult['status'] = $classified['status'];
        $dbResult['message'] = $classified['message'];
        error_log('codiCature db_test error [' . $classified['code'] . ']: ' . $e->getMessage());
    }

    http_response_code(200);
    echo json_encode([
        'ok'               => $dbResult['connected'],
        'environment'      => $config['app_env'],
        'timezone'         => $config['timezone'],
        'default_currency' => $config['default_currency'],
        'requirements'     => $checks,
        'database'         => $dbResult,
        'checked_at'       => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $fatal) {
    error_log('codiCature db_test fatal [' . get_class($fatal) . ']: ' . $fatal->getMessage());
    http_response_code(503);
    echo json_encode([
        'ok'       => false,
        'database' => [
            'connected'   => false,
            'status'      => 'error',
            'select_1_ok' => false,
            'error_code'  => 'runtime_error',
            'message'     => 'Database diagnostic endpoint encountered an internal error. Check Hostinger PHP error logs.',
        ],
        'checked_at' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
