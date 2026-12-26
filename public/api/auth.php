<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$config = require __DIR__ . '/config.php';

try {
    $pdo = getDb();
} catch (Throwable $e) {
    error_log('codiCature auth DB connection error: ' . $e->getMessage());
    if ($method === 'GET' && $action === 'status') {
        sendJson([
            'ok'                     => false,
            'status'                 => 'db_unavailable',
            'db_connected'           => false,
            'schema_ready'           => false,
            'is_installed'           => false,
            'locked'                 => false,
            'needs_setup'            => false,
            'requires_install_token' => (string)($config['install_token'] ?? '') !== '',
            'env'                    => $config['app_env'],
            'timezone'               => $config['timezone'],
            'default_currency'       => $config['default_currency'],
            'db_engine'              => 'MySQL',
            'error'                  => 'MySQL connection unavailable. Check server .env configuration.',
        ]);
    }
    sendJson(['error' => 'Database connection unavailable. Check server .env configuration.'], 503);
}

try {
    // Public health & first-run setup indicator (never leaks sensitive info)
    if ($method === 'GET' && $action === 'status') {
        $hasUsersTable = dbTableExists($pdo, 'users');
        $hasWorkspaceTable = dbTableExists($pdo, 'workspace_store');
        $hasInstallTable = dbTableExists($pdo, 'system_install_state');
        $count = $hasUsersTable ? (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() : 0;
        $isInstalled = $count > 0;
        $isLocked = false;
        if ($hasInstallTable) {
            $lockRow = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
            if ($lockRow && (int)$lockRow['is_installed'] === 1) {
                $isInstalled = true;
                $isLocked = true;
            }
        }
        sendJson([
            'ok'                     => true,
            'db_connected'           => true,
            'schema_ready'           => $hasUsersTable && $hasWorkspaceTable && $hasInstallTable,
            'is_installed'           => $isInstalled,
            'locked'                 => $isLocked || $isInstalled,
            'needs_setup'            => !$isInstalled,
            'requires_install_token' => (string)($config['install_token'] ?? '') !== '',
            'env'                    => $config['app_env'],
            'timezone'               => $config['timezone'],
            'default_currency'       => $config['default_currency'],
            'db_engine'              => 'MySQL',
            'service'                => 'codiCature Enterprise PHP API',
        ]);
    }

    // One-time Super Admin creation (locks permanently once installed or any user exists)
    if ($method === 'POST' && $action === 'setup') {
        $locked = false;
        if (dbTableExists($pdo, 'system_install_state')) {
            $lockRow = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
            $locked = $lockRow && (int)$lockRow['is_installed'] === 1;
        }
        $count = dbTableExists($pdo, 'users') ? (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() : 0;
        if ($locked || $count > 0) {
            sendJson(['error' => 'Initial administrator account already exists. Please sign in.'], 409);
        }

        $body = getJsonBody();
        $expectedToken = (string)($config['install_token'] ?? '');
        if (strlen($expectedToken) < 12) {
            sendJson(['error' => 'Initial setup requires a strong INSTALL_TOKEN configured privately in server .env.'], 403);
        }
        $providedToken = (string)($_SERVER['HTTP_X_INSTALL_TOKEN'] ?? ($body['install_token'] ?? ''));
        if ($providedToken === '' || !hash_equals($expectedToken, $providedToken)) {
            sendJson(['error' => 'Invalid or missing installation token.'], 403);
        }

        $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', cleanString($body['username'] ?? '', 80)));
        $fullName = cleanString($body['full_name'] ?? 'Super Administrator', 140);
        $email = cleanString($body['email'] ?? '', 190);
        $password = (string)($body['password'] ?? '');

        if (strlen($username) < 3 || strlen($password) < 8) {
            sendJson(['error' => 'Username (min 3 chars) and strong password (min 8 chars) are required.'], 400);
        }

        if (!dbAcquireLock($pdo, 'codicature_install_lock', 20)) {
            sendJson(['error' => 'Setup is currently running in another request. Please retry.'], 409);
        }

        try {
            $hash = password_hash($password, PASSWORD_DEFAULT);
            $pdo->beginTransaction();
            $recheck = (int)$pdo->query('SELECT COUNT(*) FROM users FOR UPDATE')->fetchColumn();
            if ($recheck > 0) {
                $pdo->rollBack();
                sendJson(['error' => 'Initial administrator account already exists. Please sign in.'], 409);
            }
            $stmt = $pdo->prepare(
                'INSERT INTO users (username, email, password_hash, full_name, is_active, must_change_password)
                 VALUES (:username, :email, :hash, :full_name, 1, 0)'
            );
            $stmt->execute([
                ':username'  => $username,
                ':email'     => $email,
                ':hash'      => $hash,
                ':full_name' => $fullName,
            ]);
            $userId = (int)$pdo->lastInsertId();

            $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (:uid, "super_admin")')
                ->execute([':uid' => $userId]);
            if (dbTableExists($pdo, 'system_install_state')) {
                $pdo->prepare(
                    'INSERT INTO system_install_state (id, is_installed, schema_version, installed_at, installed_by, php_version, default_currency, timezone)
                     VALUES (1, 1, "2.2.0", NOW(), :by, :php, :curr, :tz)
                     ON DUPLICATE KEY UPDATE is_installed = 1, installed_at = NOW(), installed_by = VALUES(installed_by)'
                )->execute([
                    ':by'   => $username,
                    ':php'  => PHP_VERSION,
                    ':curr' => $config['default_currency'],
                    ':tz'   => $config['timezone'],
                ]);
            }
            $pdo->commit();

            writeAuditLog($pdo, ['id' => $userId, 'username' => $username], 'Initial Setup', 'Auth', $username, ['role' => 'super_admin']);
            sendJson(['message' => 'Super Administrator account created. Please sign in.'], 201);
        } finally {
            dbReleaseLock($pdo, 'codicature_install_lock');
        }
    }

    // Login -> verifies password_hash + lockout -> stores SHA-256 token hash in user_sessions
    if ($method === 'POST' && $action === 'login') {
        $body = getJsonBody();
        $username = strtolower(cleanString($body['username'] ?? '', 80));
        $password = (string)($body['password'] ?? '');

        if ($username === '' || $password === '') {
            sendJson(['error' => 'Username and password are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'SELECT u.id, u.username, u.email, u.full_name, u.password_hash, u.is_active,
                    u.must_change_password, u.two_factor_enabled, u.failed_attempts, u.locked_until,
                    COALESCE(ur.role_id, "auditor") AS role
             FROM users u
             LEFT JOIN user_roles ur ON ur.user_id = u.id
             WHERE u.username = :username LIMIT 1'
        );
        $stmt->execute([':username' => $username]);
        $user = $stmt->fetch();

        if (!$user || !(int)$user['is_active']) {
            sendJson(['error' => 'Invalid username or password.'], 401);
        }

        if (!empty($user['locked_until']) && strtotime((string)$user['locked_until']) > time()) {
            sendJson(['error' => 'Account temporarily locked after repeated failed attempts. Try again in 15 minutes.'], 429);
        }

        if (!password_verify($password, (string)$user['password_hash'])) {
            $attempts = (int)$user['failed_attempts'] + 1;
            $lockedUntil = $attempts >= 5 ? date('Y-m-d H:i:s', time() + 900) : null;
            $pdo->prepare('UPDATE users SET failed_attempts = :att, locked_until = :lock WHERE id = :id')
                ->execute([':att' => $attempts, ':lock' => $lockedUntil, ':id' => (int)$user['id']]);
            sendJson(['error' => 'Invalid username or password.'], 401);
        }

        // Reset lockout & purge expired sessions
        $pdo->prepare('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = :id')
            ->execute([':id' => (int)$user['id']]);
        $pdo->exec('DELETE FROM user_sessions WHERE expires_at <= NOW()');

        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $ttlHours = max(1, (int)($config['token_ttl_hours'] ?? 24));
        $expiresAt = date('Y-m-d H:i:s', time() + ($ttlHours * 3600));

        $pdo->prepare(
            'INSERT INTO user_sessions (user_id, token_hash, ip_address, user_agent, expires_at)
             VALUES (:uid, :hash, :ip, :ua, :exp)'
        )->execute([
            ':uid'  => (int)$user['id'],
            ':hash' => $tokenHash,
            ':ip'   => substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45),
            ':ua'   => substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
            ':exp'  => $expiresAt,
        ]);

        $role = (string)$user['role'];
        $safeUser = [
            'id'                   => (int)$user['id'],
            'username'             => (string)$user['username'],
            'email'                => (string)($user['email'] ?? ''),
            'full_name'            => (string)$user['full_name'],
            'role'                 => $role,
            'custom_modules'       => [],
            'permissions'          => getRoleModules($role),
            'is_active'            => true,
            'must_change_password' => (bool)$user['must_change_password'],
            'two_factor_enabled'   => (bool)$user['two_factor_enabled'],
            'last_login_at'        => date('c'),
            'failed_attempts'      => 0,
            'created_at'           => date('Y-m-d'),
        ];

        writeAuditLog($pdo, $safeUser, 'Login', 'Auth', $username, ['mode' => 'mysql']);
        sendJson([
            'token'      => $rawToken,
            'expires_at' => $expiresAt,
            'user'       => $safeUser,
        ]);
    }

    if ($method === 'GET' && $action === 'me') {
        $user = requireAuth();
        sendJson(['user' => $user]);
    }

    if ($method === 'POST' && $action === 'change_password') {
        $actor = requireAuth();
        $body = getJsonBody();
        $newPassword = (string)($body['new_password'] ?? '');
        if (strlen($newPassword) < 8) {
            sendJson(['error' => 'New password must be at least 8 characters.'], 400);
        }
        $stmt = $pdo->prepare('SELECT password_hash, must_change_password FROM users WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $actor['id']]);
        $row = $stmt->fetch();
        if (!$row) {
            sendJson(['error' => 'User not found.'], 404);
        }
        $currentPassword = (string)($body['current_password'] ?? '');
        if (!(int)$row['must_change_password'] && ($currentPassword === '' || !password_verify($currentPassword, (string)$row['password_hash']))) {
            sendJson(['error' => 'Current password is required and must be correct.'], 403);
        }
        $hash = password_hash($newPassword, PASSWORD_DEFAULT);
        $pdo->prepare('UPDATE users SET password_hash = :hash, must_change_password = 0 WHERE id = :id')
            ->execute([':hash' => $hash, ':id' => $actor['id']]);
        writeAuditLog($pdo, $actor, 'Change Password', 'Auth', $actor['username']);
        sendJson(['message' => 'Password updated.']);
    }

    if ($method === 'POST' && $action === 'logout') {
        $token = getBearerToken();
        if ($token !== null) {
            $pdo->prepare('DELETE FROM user_sessions WHERE token_hash = :hash')
                ->execute([':hash' => hash('sha256', $token)]);
        }
        sendJson(['message' => 'Signed out.']);
    }

    sendJson(['error' => 'Unsupported auth endpoint.'], 404);
} catch (Throwable $e) {
    error_log('codiCature auth error: ' . $e->getMessage());
    sendJson(['error' => 'Authentication service error. Check server DB configuration.'], 500);
}
