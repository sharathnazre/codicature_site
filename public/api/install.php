<?php
declare(strict_types=1);

/**
 * codiCature Secure Initial Installation Endpoint (/api/install.php)
 *
 * Non-destructive & permanently locked after initial setup:
 *   1. Validates PHP extensions, writable directories, and MySQL connectivity.
 *   2. Creates missing tables via codicature_schema.sql (CREATE TABLE IF NOT EXISTS only).
 *   3. Runs any pending SQL migrations from /migrations/.
 *   4. Initializes default system settings (Asia/Kolkata, INR) using INSERT IGNORE.
 *   5. Creates the initial Super Administrator account (hashed password only).
 *      Supports flagging must_change_password=1 for temporary setup passwords.
 *   6. Imports initial website content & global theme ONLY if workspace_store is empty.
 *   7. Writes system_install_state.is_installed=1 to lock repeated installation.
 *
 * Optional extra protection in .env: set INSTALL_TOKEN to require X-Install-Token.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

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
    error_log('codiCature installer DB connection error: ' . $e->getMessage());
    sendJson([
        'ok'           => false,
        'db_connected' => false,
        'error'        => 'Cannot connect to MySQL. Configure DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASS in your server .env file first.',
    ], 503);
}

try {
    $state = installerLockedState($pdo);
    $requiresToken = (string)($config['install_token'] ?? '') !== '';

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

        sendJson([
            'ok'                     => true,
            'db_connected'           => true,
            'is_installed'           => false,
            'locked'                 => false,
            'has_users'              => $state['has_users'],
            'tables_count'           => $tablesCount,
            'schema_ready'           => dbTableExists($pdo, 'users') && dbTableExists($pdo, 'workspace_store') && dbTableExists($pdo, 'system_install_state'),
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

        // Verify optional INSTALL_TOKEN from .env (prevents unauthorized setup)
        $expectedToken = (string)($config['install_token'] ?? '');
        if ($expectedToken !== '') {
            $bodyPeek = getJsonBody();
            $providedToken = (string)($_SERVER['HTTP_X_INSTALL_TOKEN'] ?? ($bodyPeek['install_token'] ?? ''));
            if (!hash_equals($expectedToken, $providedToken)) {
                sendJson(['error' => 'Invalid or missing installation token.'], 403);
            }
        }

        $body = getJsonBody();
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

        // 1. Check PHP hosting requirements
        foreach (['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl'] as $ext) {
            if (!extension_loaded($ext)) {
                sendJson(['error' => "Required PHP extension missing: {$ext}."], 500);
            }
        }

        // 2. Execute codicature_schema.sql non-destructively (CREATE TABLE IF NOT EXISTS only)
        $schemaPath = dirname(__DIR__) . '/codicature_schema.sql';
        if (!is_file($schemaPath) || !is_readable($schemaPath)) {
            sendJson(['error' => 'Installer schema file (codicature_schema.sql) is missing from server root.'], 500);
        }
        $schemaSql = file_get_contents($schemaPath);
        if ($schemaSql === false) {
            sendJson(['error' => 'Unable to read codicature_schema.sql.'], 500);
        }
        $schemaStatements = executeSqlStatements($pdo, $schemaSql);

        // 3. Apply any pending SQL migrations from /migrations/
        $migrationsApplied = [];
        $migrationsDir = dirname(__DIR__) . '/migrations';
        if (is_dir($migrationsDir)) {
            $applied = $pdo->query('SELECT filename FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
            $files = glob($migrationsDir . '/*.sql') ?: [];
            sort($files);
            foreach ($files as $file) {
                $name = basename($file);
                if (in_array($name, $applied, true)) {
                    continue;
                }
                $mSql = file_get_contents($file);
                if ($mSql !== false && trim($mSql) !== '') {
                    executeSqlStatements($pdo, $mSql);
                    $pdo->prepare('INSERT IGNORE INTO schema_migrations (filename) VALUES (:fn)')->execute([':fn' => $name]);
                    $migrationsApplied[] = $name;
                }
            }
        }

        // Double-check lock inside transaction so concurrent requests cannot race
        $pdo->beginTransaction();
        $userCount = (int)$pdo->query('SELECT COUNT(*) FROM users FOR UPDATE')->fetchColumn();
        if ($userCount > 0) {
            $pdo->rollBack();
            sendJson(['error' => 'Initial administrator account already exists. Installation locked.'], 409);
        }

        // 4. Create initial Super Administrator account (hashed password only!)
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

        // 5. Initialize default system settings (non-destructive)
        $defaults = [
            ['timezone', $config['timezone'], 'string', 'Default operational timezone'],
            ['default_currency', $config['default_currency'], 'string', 'Default billing currency'],
            ['install_locked', 'true', 'boolean', 'Blocks repeated installation runs'],
        ];
        $setStmt = $pdo->prepare(
            'INSERT IGNORE INTO system_settings (setting_key, setting_value, value_type, description, updated_by)
             VALUES (:k, :v, :t, :d, :by)'
        );
        foreach ($defaults as [$k, $v, $t, $d]) {
            $setStmt->execute([':k' => $k, ':v' => $v, ':t' => $t, ':d' => $d, ':by' => $username]);
        }

        // 6. Seed default website content & global theme ONLY if empty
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

        // 7. Record locked installation state
        $mysqlVer = (string)$pdo->query('SELECT VERSION()')->fetchColumn();
        $pdo->prepare(
            'INSERT INTO system_install_state (id, is_installed, schema_version, installed_at, installed_by, php_version, mysql_version, default_currency, timezone)
             VALUES (1, 1, "2.1.0", NOW(), :by, :php, :mysql, :curr, :tz)
             ON DUPLICATE KEY UPDATE is_installed = 1, installed_at = NOW(), installed_by = VALUES(installed_by)'
        )->execute([
            ':by'    => $username,
            ':php'   => PHP_VERSION,
            ':mysql' => $mysqlVer,
            ':curr'  => $config['default_currency'],
            ':tz'    => $config['timezone'],
        ]);

        $pdo->commit();

        writeAuditLog($pdo, ['id' => $adminId, 'username' => $username], 'Initial Installation', 'System', 'codicature_schema.sql', [
            'schema_statements'  => $schemaStatements,
            'migrations_applied' => $migrationsApplied,
            'currency'           => $config['default_currency'],
            'timezone'           => $config['timezone'],
        ]);

        sendJson([
            'ok'                 => true,
            'message'            => 'codiCature database installation completed and locked.',
            'schema_statements'  => $schemaStatements,
            'migrations_applied' => $migrationsApplied,
            'admin_username'     => $username,
            'must_change_password' => $requirePasswordChange,
            'content_seeded'     => !$wsExists && $initialWorkspace !== null,
        ], 201);
    }

    sendJson(['error' => 'Unsupported installer action.'], 404);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('codiCature install error: ' . $e->getMessage());
    sendJson(['error' => 'Installation failed. Check server error logs and MySQL privileges.'], 500);
}
