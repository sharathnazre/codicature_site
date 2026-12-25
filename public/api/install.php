<?php
declare(strict_types=1);

/**
 * codiCature Secure Initial Installation Endpoint (/api/install.php)
 *
 * Non-destructive, concurrency-locked, and permanently locked after initial setup:
 *   1. Validates PHP extensions, storage permissions, and MySQL connectivity + privileges.
 *   2. Requires INSTALL_TOKEN (constant-time check) whenever configured in server .env.
 *   3. Creates all missing tables via codicature_schema.sql (CREATE TABLE IF NOT EXISTS only).
 *   4. Runs pending SQL migrations via migration_runner.php (tracked in schema_migrations).
 *   5. Seeds roles, permissions, menus, GST/non-GST settings, invoice sequences, notification
 *      rules, and email/WhatsApp templates non-destructively (INSERT IGNORE).
 *   6. Creates the initial Super Administrator account (hashed password only).
 *   7. Imports initial website content & global theme ONLY if workspace_store is empty.
 *   8. Locks system_install_state.is_installed = 1 permanently.
 *   9. Sends ZERO emails to clients during installation.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/backup_helper.php';
require_once __DIR__ . '/bootstrap_helper.php';
require_once __DIR__ . '/migration_runner.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? 'status';
$config = require __DIR__ . '/config.php';

function installerLockedState(PDO $pdo): array
{
    $hasUsers = dbTableExists($pdo, 'users') && (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0;
    $lockRow = null;
    if (dbTableExists($pdo, 'system_install_state')) {
        $lockRow = $pdo->query('SELECT * FROM system_install_state WHERE id = 1')->fetch() ?: null;
    }
    $isInstalled = $hasUsers || ($lockRow && (int)$lockRow['is_installed'] === 1);
    return [
        'is_installed' => $isInstalled,
        'has_users'    => $hasUsers,
        'lock_row'     => $lockRow,
    ];
}

try {
    $pdo = getDb();
} catch (Throwable $e) {
    $classified = classifyDatabaseError($e);
    error_log('codiCature installer DB connection error [' . $classified['code'] . ']: ' . $e->getMessage());
    sendJson([
        'ok'           => false,
        'db_connected' => false,
        'error_code'   => $classified['code'],
        'error'        => $classified['message'],
    ], 503);
}

try {
    $state = installerLockedState($pdo);
    $requiresToken = (string)($config['install_token'] ?? '') !== '';
    $uploadsDir = (string)($config['upload']['dir'] ?? (dirname(__DIR__) . '/uploads'));

    if ($method === 'GET' && $action === 'status') {
        if ($state['is_installed']) {
            sendJson([
                'ok'           => true,
                'db_connected' => true,
                'is_installed' => true,
                'locked'       => true,
            ]);
        }

        $tablesCount = (int)$pdo->query(
            'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()'
        )->fetchColumn();
        $required = getRequiredTablesList();
        $existingTables = array_map(
            'strtolower',
            array_map('strval', $pdo->query('SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchAll(PDO::FETCH_COLUMN))
        );
        $missingCount = count(array_filter($required, fn($t) => !in_array(strtolower($t), $existingTables, true)));
        $backupCheck = inspectBackupDirectory($config);
        $privCheck = dbCheckPrivileges($pdo);
        $migStatus = inspectMigrationStatus($pdo, dirname(__DIR__) . '/migrations');

        sendJson([
            'ok'                     => true,
            'db_connected'           => true,
            'is_installed'           => false,
            'locked'                 => false,
            'has_users'              => $state['has_users'],
            'tables_count'           => $tablesCount,
            'missing_tables_count'   => $missingCount,
            'schema_ready'           => $missingCount === 0,
            'pending_migrations'     => $migStatus['pending_count'],
            'privileges_ok'          => $privCheck['has_all_required'],
            'uploads_writable'       => is_dir($uploadsDir) && is_writable($uploadsDir),
            'backup_dir_ready'       => $backupCheck['outside_public'] && $backupCheck['writable'],
            'requires_install_token' => $requiresToken,
            'timezone'               => $config['timezone'],
            'default_currency'       => $config['default_currency'],
            'php_version'            => PHP_VERSION,
        ]);
    }

    if ($method === 'POST' && $action === 'install') {
        if ($state['is_installed']) {
            sendJson([
                'error' => 'Installation is already completed and permanently locked. Existing records will not be modified.',
            ], 409);
        }

        $body = getJsonBody();

        // Enforce INSTALL_TOKEN when configured in .env
        $expectedToken = (string)($config['install_token'] ?? '');
        if ($expectedToken !== '') {
            $providedToken = (string)($_SERVER['HTTP_X_INSTALL_TOKEN'] ?? ($body['install_token'] ?? ''));
            if (!hash_equals($expectedToken, $providedToken)) {
                sendJson(['error' => 'Invalid or missing installation token.'], 403);
            }
        }

        $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', cleanString($body['username'] ?? '', 80)));
        $fullName = cleanString($body['full_name'] ?? 'Super Administrator', 140);
        $email = cleanString($body['email'] ?? 'info@codicature.com', 190);
        $password = (string)($body['password'] ?? '');
        $requirePasswordChange = !empty($body['require_password_change']);
        $initialWorkspace = is_array($body['initial_state'] ?? null) ? $body['initial_state'] : null;

        if (strlen($username) < 3) {
            sendJson(['error' => 'Administrator username must be at least 3 characters.'], 400);
        }
        if (strlen($password) < 8) {
            sendJson(['error' => 'Administrator password must be at least 8 characters.'], 400);
        }
        if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendJson(['error' => 'Please enter a valid administrator email address.'], 400);
        }

        // 1. Validate required PHP extensions
        foreach (['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl'] as $ext) {
            if (!extension_loaded($ext)) {
                sendJson(['error' => "Required PHP extension missing: {$ext}."], 500);
            }
        }

        // 2. Acquire advisory lock to prevent concurrent installation races
        if (!dbAcquireLock($pdo, 'codicature_install_lock', 30)) {
            sendJson(['error' => 'Another installation process is currently running. Please wait and retry.'], 409);
        }

        try {
            // Re-check lock state after acquiring advisory lock
            $freshState = installerLockedState($pdo);
            if ($freshState['is_installed']) {
                sendJson(['error' => 'Installation is already completed and permanently locked.'], 409);
            }

            // 3. Apply complete base schema non-destructively (CREATE TABLE IF NOT EXISTS only)
            $schemaPath = dirname(__DIR__) . '/codicature_schema.sql';
            if (!is_file($schemaPath) || !is_readable($schemaPath)) {
                sendJson(['error' => 'Installer schema file (codicature_schema.sql) is missing from server root.'], 500);
            }
            $schemaSql = file_get_contents($schemaPath);
            if ($schemaSql === false) {
                sendJson(['error' => 'Unable to read codicature_schema.sql.'], 500);
            }
            $schemaStatements = executeSqlStatements($pdo, $schemaSql);

            // 4. Run any pending SQL migrations (tracked, locked, non-destructive)
            $migResult = runPendingMigrations(
                $pdo,
                $config,
                dirname(__DIR__) . '/migrations',
                $username,
                false,
                false // Empty/first-time install creates base tables; backup not needed on empty schema
            );
            if (!$migResult['ok']) {
                sendJson(['error' => $migResult['error'] ?: 'Database migration failed during installation.'], 500);
            }
            $migrationsApplied = array_map(fn($m) => (string)$m['file'], $migResult['applied_now']);

            // 5. Seed roles, permissions, settings, sequences, menus, rules & email templates (INSERT IGNORE)
            $seedCounts = seedApplicationDefaults($pdo, $config, $username);

            // 6. Create initial Super Administrator & lock installation inside transaction
            $pdo->beginTransaction();
            $userCount = (int)$pdo->query('SELECT COUNT(*) FROM users FOR UPDATE')->fetchColumn();
            if ($userCount > 0) {
                $pdo->rollBack();
                sendJson(['error' => 'Initial administrator account already exists. Installation locked.'], 409);
            }

            $passwordHash = password_hash($password, PASSWORD_DEFAULT);
            $pdo->prepare(
                'INSERT INTO users (username, email, password_hash, full_name, is_active, must_change_password)
                 VALUES (:username, :email, :hash, :full_name, 1, :must_change)'
            )->execute([
                ':username'    => $username,
                ':email'       => $email,
                ':hash'        => $passwordHash,
                ':full_name'   => $fullName,
                ':must_change' => $requirePasswordChange ? 1 : 0,
            ]);
            $adminId = (int)$pdo->lastInsertId();

            $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (:uid, "super_admin")')
                ->execute([':uid' => $adminId]);

            // 7. Seed default website content & global theme ONLY if workspace_store is empty
            $wsExists = (int)$pdo->query('SELECT COUNT(*) FROM workspace_store WHERE id = 1')->fetchColumn() > 0;
            if (!$wsExists && $initialWorkspace !== null) {
                unset($initialWorkspace['integrations']['smtp']['password'], $initialWorkspace['integrations']['whatsapp']['token']);
                $pdo->prepare(
                    'INSERT INTO workspace_store (id, version, payload_json, updated_by) VALUES (1, 1, :json, :by)'
                )->execute([
                    ':json' => json_encode($initialWorkspace, JSON_UNESCAPED_UNICODE),
                    ':by'   => $username,
                ]);
                if (isset($initialWorkspace['theme']) && is_array($initialWorkspace['theme'])) {
                    $pdo->prepare('INSERT IGNORE INTO theme_settings (id, tokens_json) VALUES (1, :j)')
                        ->execute([':j' => json_encode($initialWorkspace['theme'], JSON_UNESCAPED_UNICODE)]);
                }
                if (isset($initialWorkspace['company']) && is_array($initialWorkspace['company'])) {
                    $pdo->prepare('INSERT IGNORE INTO company_settings (id, config_json) VALUES (1, :j)')
                        ->execute([':j' => json_encode($initialWorkspace['company'], JSON_UNESCAPED_UNICODE)]);
                }
            }

            // 8. Record locked installation state
            $mysqlVer = (string)$pdo->query('SELECT VERSION()')->fetchColumn();
            $pdo->prepare(
                'INSERT INTO system_install_state (id, is_installed, schema_version, installed_at, installed_by, php_version, mysql_version, default_currency, timezone)
                 VALUES (1, 1, :sv, NOW(), :by, :php, :mysql, :curr, :tz)
                 ON DUPLICATE KEY UPDATE is_installed = 1, schema_version = VALUES(schema_version), installed_at = NOW(), installed_by = VALUES(installed_by)'
            )->execute([
                ':sv'    => CODICATURE_SCHEMA_VERSION,
                ':by'    => $username,
                ':php'   => PHP_VERSION,
                ':mysql' => $mysqlVer,
                ':curr'  => $config['default_currency'],
                ':tz'    => $config['timezone'],
            ]);

            $pdo->commit();

            // 9. Verify backup directory outside public_html (without failing install if host blocks parent mkdir)
            $backupDirCheck = inspectBackupDirectory($config);

            writeAuditLog($pdo, ['id' => $adminId, 'username' => $username], 'Initial Installation', 'System', 'codicature_schema.sql', [
                'schema_version'     => CODICATURE_SCHEMA_VERSION,
                'schema_statements'  => $schemaStatements,
                'migrations_applied' => $migrationsApplied,
                'seed_counts'        => $seedCounts,
                'currency'           => $config['default_currency'],
                'timezone'           => $config['timezone'],
                'backup_dir_ready'   => $backupDirCheck['writable'],
            ]);

            sendJson([
                'ok'                   => true,
                'message'              => 'codiCature database installation completed and permanently locked.',
                'schema_version'       => CODICATURE_SCHEMA_VERSION,
                'schema_statements'    => $schemaStatements,
                'migrations_applied'   => $migrationsApplied,
                'seed_counts'          => $seedCounts,
                'admin_username'       => $username,
                'must_change_password' => $requirePasswordChange,
                'content_seeded'       => !$wsExists && $initialWorkspace !== null,
                'backup_dir_ready'     => $backupDirCheck['outside_public'] && $backupDirCheck['writable'],
            ], 201);
        } finally {
            dbReleaseLock($pdo, 'codicature_install_lock');
        }
    }

    sendJson(['error' => 'Unsupported installer action.'], 404);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('codiCature install error: ' . $e->getMessage());
    sendJson(['error' => 'Installation failed. Check server error logs and MySQL privileges.'], 500);
}
