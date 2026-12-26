<?php
declare(strict_types=1);

/**
 * codiCature Live Read-Only MySQL Diagnostics Endpoint (/api/db_test.php)
 *
 * Uses config.php as the single configuration provider and db.php for centralized PDO
 * (TCP or Unix socket). Performs read-only checks only — NEVER creates, alters, or deletes data.
 *
 * Read-only SQL checks executed when connected:
 *   SELECT 1, SELECT DATABASE(), SELECT VERSION(), SELECT NOW(),
 *   SELECT @@character_set_database, SELECT @@session.time_zone,
 *   SHOW TABLES, SHOW GRANTS (capability flags only — raw grants never exposed).
 *
 * Authorization:
 *   - Detailed diagnostics (database_name, missing_tables, missing_grants, missing_env_keys,
 *     mysql_version, server_time, connection_mode, env_file_location) require EITHER:
 *       1. Authenticated Admin Bearer session (Authorization: Bearer ...)
 *       2. Valid INSTALL_TOKEN (X-Install-Token header or POST JSON install_token)
 *   - Unauthorized callers receive minimal safe booleans only.
 */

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
    $paths = is_array($config['paths'] ?? null) ? $config['paths'] : [];
    $appRoot = (string)($paths['app_root'] ?? dirname(__DIR__));
    $uploadsDir = (string)($config['upload']['dir'] ?? ($appRoot . '/uploads'));
    $dbCfg = is_array($config['db'] ?? null) ? $config['db'] : [];

    // Detect missing/empty DB env variables (names only — NEVER return values!)
    $missingEnvKeys = [];
    if (envValue('DB_ENGINE', '') === '') {
        $missingEnvKeys[] = 'DB_ENGINE';
    }
    if (trim((string)($dbCfg['host'] ?? '')) === '' && trim((string)($dbCfg['socket'] ?? '')) === '') {
        $missingEnvKeys[] = 'DB_HOST';
    }
    if (envValue('DB_PORT', '') === '' && trim((string)($dbCfg['socket'] ?? '')) === '') {
        $missingEnvKeys[] = 'DB_PORT';
    }
    if (trim((string)($dbCfg['name'] ?? '')) === '') {
        $missingEnvKeys[] = 'DB_NAME';
    }
    if (trim((string)($dbCfg['user'] ?? '')) === '') {
        $missingEnvKeys[] = 'DB_USER';
    }
    if ((string)($dbCfg['pass'] ?? '') === '') {
        $missingEnvKeys[] = 'DB_PASS';
    }
    if (envValue('DB_CHARSET', '') === '') {
        $missingEnvKeys[] = 'DB_CHARSET';
    }

    $envConfigured = trim((string)($dbCfg['name'] ?? '')) !== ''
        && trim((string)($dbCfg['user'] ?? '')) !== ''
        && (trim((string)($dbCfg['host'] ?? '')) !== '' || trim((string)($dbCfg['socket'] ?? '')) !== '');

    $expectedInstallToken = (string)($config['install_token'] ?? '');
    $tokenConfigured = strlen($expectedInstallToken) >= 12;

    // Authorization check: authenticated admin OR valid INSTALL_TOKEN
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

    $authorizedForDetails = $isAdmin || $hasValidInstallToken;
    $authMethod = $isAdmin
        ? 'admin_session'
        : ($hasValidInstallToken ? 'install_token' : 'anonymous_minimal');

    $pdoLoaded = extension_loaded('pdo');
    $pdoMysqlLoaded = extension_loaded('pdo_mysql');

    $checks = [
        'php_version_ok'     => version_compare(PHP_VERSION, '8.1.0', '>='),
        'php_version'        => PHP_VERSION,
        'ext_pdo'            => $pdoLoaded,
        'ext_pdo_mysql'      => $pdoMysqlLoaded,
        'ext_json'           => extension_loaded('json'),
        'ext_mbstring'       => extension_loaded('mbstring'),
        'ext_openssl'        => extension_loaded('openssl'),
        'ext_fileinfo'       => extension_loaded('fileinfo'),
        'uploads_writable'   => is_dir($uploadsDir) && is_writable($uploadsDir),
        'env_configured'     => $envConfigured,
        'env_file_found'     => !empty($envMeta['file_found']),
        'env_file_location'  => $authorizedForDetails ? (string)($envMeta['file_location'] ?? 'none') : (!empty($envMeta['file_found']) ? 'found' : 'none'),
        'token_configured'   => $tokenConfigured,
        'schema_file_exists' => is_file($appRoot . '/codicature_schema.sql'),
        'missing_env_keys'   => $authorizedForDetails ? $missingEnvKeys : [],
    ];

    $requiredTables = getRequiredTablesList();
    $codiMarkers = ['workspace_store', 'system_install_state', 'invoices', 'clients', 'schema_migrations'];

    $dbResult = [
        'connected'                => false,
        'status'                   => 'connection_failed',
        'readiness_state'          => 'unreachable',
        'auth_status'              => 'not_checked',
        'select_1_ok'              => false,
        'connection_mode'          => null,
        'connection_time_ms'       => null,
        'engine'                   => strtoupper((string)($dbCfg['engine'] ?? 'mysql')),
        'database_name'            => null,
        'auth_method'              => $authMethod,
        'error_code'               => null,
        'message'                  => '',
        'server_version'           => null,
        'server_time'              => null,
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
        'installation_required'    => true,
        'users_count'              => 0,
        'workspace_ready'          => false,
        'auto_install_ready'       => false,
    ];

    $startMs = microtime(true);
    try {
        $pdo = getDb();

        // 1. Verify active connectivity
        $ping = $pdo->query('SELECT 1 AS ok')->fetch();
        $dbResult['connection_time_ms'] = (int)round((microtime(true) - $startMs) * 1000);
        $dbResult['select_1_ok'] = $ping && (int)($ping['ok'] ?? 0) === 1;
        $dbResult['connected'] = $dbResult['select_1_ok'];
        $dbResult['auth_status'] = $dbResult['connected'] ? 'authenticated' : 'failed';
        $dbResult['connection_mode'] = $authorizedForDetails ? dbLastConnectionMode() : null;
        $dbResult['status'] = $dbResult['connected'] ? 'connected' : 'connection_failed';
        $dbResult['message'] = $dbResult['connected']
            ? 'MySQL connection succeeded (SELECT 1 verified).'
            : 'MySQL connected, but SELECT 1 verification failed.';

        // 2. Selected database identity
        $selectedDb = (string)($pdo->query('SELECT DATABASE()')->fetchColumn() ?: '');
        $dbResult['database_name'] = $authorizedForDetails ? $selectedDb : null;

        // 3. Server version, clock, charset & session timezone
        $meta = $pdo->query('SELECT VERSION() AS ver, NOW() AS db_now, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
        if ($meta) {
            $dbResult['server_version'] = $authorizedForDetails ? (string)($meta['ver'] ?? '') : null;
            $dbResult['server_time'] = $authorizedForDetails ? (string)($meta['db_now'] ?? '') : null;
            $dbResult['charset'] = (string)($meta['cs'] ?? '');
            $dbResult['session_tz'] = (string)($meta['tz'] ?? '');
        }

        // 4. Read-only table enumeration via SHOW TABLES
        $rawTables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
        $tableSet = array_map('strtolower', array_map('strval', $rawTables));
        $dbResult['tables_count'] = count($tableSet);

        $missing = [];
        foreach ($requiredTables as $tbl) {
            if (!in_array(strtolower($tbl), $tableSet, true)) {
                $missing[] = $tbl;
            }
        }
        $dbResult['schema_ready'] = count($missing) === 0;
        $dbResult['missing_tables_count'] = count($missing);
        $dbResult['missing_tables'] = $authorizedForDetails ? $missing : [];

        // 5. Read-only migration status inspection
        $mig = inspectMigrationStatus($pdo, $appRoot . '/migrations');
        $dbResult['schema_version'] = $authorizedForDetails ? $mig['schema_version'] : null;
        $dbResult['pending_migrations_count'] = (int)$mig['pending_count'];

        // 6. Read-only privilege verification via SHOW GRANTS (booleans + missing grant names only when authorized)
        $privs = dbCheckPrivileges($pdo);
        $dbResult['privileges_checked'] = (bool)$privs['checked'];
        $dbResult['privileges_ok'] = $privs['checked'] ? (bool)$privs['has_all_required'] : null;
        $dbResult['missing_grants'] = $authorizedForDetails ? $privs['missing'] : [];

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

        // Classify database installation readiness accurately
        $markerMatches = count(array_filter($codiMarkers, fn($t) => in_array($t, $tableSet, true)));
        if ($dbResult['tables_count'] === 0) {
            $dbResult['readiness_state'] = 'empty';
        } elseif ($markerMatches === 0) {
            $dbResult['readiness_state'] = 'unrelated_non_empty';
        } elseif ($dbResult['is_installed'] && $dbResult['schema_ready'] && $dbResult['pending_migrations_count'] === 0) {
            $dbResult['readiness_state'] = 'initialized';
        } elseif ($dbResult['schema_ready'] && $dbResult['pending_migrations_count'] > 0) {
            $dbResult['readiness_state'] = 'awaiting_migrations';
        } elseif (!$dbResult['schema_ready'] && $dbResult['is_installed']) {
            $dbResult['readiness_state'] = 'missing_tables';
        } else {
            $dbResult['readiness_state'] = 'partially_initialized';
        }

        $dbResult['installation_required'] = !$dbResult['is_installed'];
        $privsReady = !$privs['checked'] || (bool)$privs['has_all_required'];
        $dbResult['auto_install_ready'] = $dbResult['connected']
            && !$dbResult['is_installed']
            && $dbResult['readiness_state'] !== 'unrelated_non_empty'
            && $privsReady
            && $tokenConfigured
            && $checks['schema_file_exists'];

        if (!$privsReady) {
            $dbResult['status'] = 'permission_denied';
            $dbResult['message'] = 'MySQL connected (SELECT 1 verified), but required database privileges are missing.';
        } elseif ($dbResult['readiness_state'] === 'unrelated_non_empty') {
            $dbResult['status'] = 'unrelated_database';
            $dbResult['message'] = 'MySQL connected, but this database contains unrelated tables. Use an empty database or the codiCature database.';
        } elseif ($dbResult['readiness_state'] === 'empty') {
            $dbResult['status'] = 'empty_ready';
            $dbResult['message'] = 'MySQL connected (SELECT 1 verified). Database is empty and ready for authorized installation.';
        } elseif ($dbResult['readiness_state'] === 'missing_tables' || $dbResult['readiness_state'] === 'partially_initialized') {
            $dbResult['status'] = 'missing_tables';
            $dbResult['message'] = 'MySQL connected (SELECT 1 verified), but ' . count($missing) . ' required table(s) are missing.';
        } elseif ($dbResult['readiness_state'] === 'awaiting_migrations') {
            $dbResult['status'] = 'awaiting_migrations';
            $dbResult['message'] = 'MySQL connected (SELECT 1 verified). ' . $dbResult['pending_migrations_count'] . ' migration(s) awaiting review.';
        }
    } catch (Throwable $e) {
        $dbResult['connection_time_ms'] = (int)round((microtime(true) - $startMs) * 1000);
        $classified = classifyDatabaseError($e);
        $dbResult['connected'] = false;
        $dbResult['select_1_ok'] = false;
        $dbResult['auth_status'] = $classified['code'] === 'auth_failed' ? 'failed' : 'unavailable';
        $dbResult['error_code'] = $classified['code'];
        $dbResult['status'] = $classified['status'];
        $dbResult['readiness_state'] = 'unreachable';
        $dbResult['message'] = $classified['message'];
        error_log('codiCature db_test error [' . $classified['code'] . ']: ' . $e->getMessage());
    }

    $checkedAt = date('c');
    http_response_code(200);
    echo json_encode([
        'ok'                        => $dbResult['connected'],
        'database_connected'        => $dbResult['connected'],
        'database_name'             => $dbResult['database_name'],
        'engine'                    => strtolower((string)($dbCfg['engine'] ?? 'mysql')),
        'php_version'               => PHP_VERSION,
        'mysql_version'             => $dbResult['server_version'],
        'pdo_mysql_enabled'         => $pdoMysqlLoaded,
        'charset'                   => $dbResult['charset'],
        'connection_time_ms'        => $dbResult['connection_time_ms'],
        'total_tables'              => $dbResult['tables_count'],
        'missing_tables'            => $dbResult['missing_tables'],
        'privileges_verified'       => $dbResult['privileges_ok'],
        'installation_required'     => $dbResult['installation_required'],
        'readiness_state'           => $dbResult['readiness_state'],
        'auth_required_for_details' => !$authorizedForDetails,
        'environment'               => $config['app_env'],
        'timezone'                  => $config['timezone'],
        'default_currency'          => $config['default_currency'],
        'requirements'              => $checks,
        'database'                  => $dbResult,
        'checked_at'                => $checkedAt,
        'last_connected_at'         => $dbResult['connected'] ? $checkedAt : null,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $fatal) {
    error_log('codiCature db_test fatal [' . get_class($fatal) . ']: ' . $fatal->getMessage());
    http_response_code(503);
    echo json_encode([
        'ok'                    => false,
        'database_connected'    => false,
        'database_name'         => null,
        'engine'                => 'mysql',
        'php_version'           => PHP_VERSION,
        'mysql_version'         => null,
        'pdo_mysql_enabled'     => extension_loaded('pdo_mysql'),
        'charset'               => null,
        'connection_time_ms'    => null,
        'total_tables'          => null,
        'missing_tables'        => [],
        'privileges_verified'   => null,
        'installation_required' => null,
        'readiness_state'       => 'error',
        'database'              => [
            'connected'   => false,
            'status'      => 'error',
            'select_1_ok' => false,
            'error_code'  => 'runtime_error',
            'message'     => 'Database diagnostic endpoint encountered an internal error. Check Hostinger PHP error logs.',
        ],
        'checked_at' => date('c'),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
