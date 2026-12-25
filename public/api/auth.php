<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';
$pdo = getDb();
$config = require __DIR__ . '/config.php';

try {
    // Public health check & setup state (no sensitive data returned)
    if ($method === 'GET' && $action === 'status') {
        $count = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        sendJson([
            'ok' => true,
            'needs_setup' => $count === 0,
            'service' => 'codiCature PHP REST API',
        ]);
    }

    // One-time bootstrap super admin creation (locks permanently once first user exists)
    if ($method === 'POST' && $action === 'setup') {
        $count = (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        if ($count > 0) {
            sendJson(['error' => 'Admin account already initialized. Please sign in.'], 409);
        }

        $body = getJsonBody();
        $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', cleanString($body['username'] ?? '', 80)));
        $fullName = cleanString($body['full_name'] ?? 'Administrator', 140);
        $password = (string)($body['password'] ?? '');

        if (strlen($username) < 3 || strlen($password) < 8) {
            sendJson(['error' => 'Provide a username (min 3 chars) and password (min 8 chars).'], 400);
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $allPerms = json_encode(getAllPermissions());
        $stmt = $pdo->prepare(
            'INSERT INTO users (username, password_hash, full_name, role, permissions, is_active)
             VALUES (:username, :hash, :full_name, :role, :perms, 1)'
        );
        $stmt->execute([
            ':username'  => $username,
            ':hash'      => $hash,
            ':full_name' => $fullName,
            ':role'      => 'super_admin',
            ':perms'     => $allPerms,
        ]);

        sendJson(['message' => 'Super Admin account initialized. Please sign in.'], 201);
    }

    // Login via username + password -> issues server-stored Bearer token (SHA-256 hashed in DB)
    if ($method === 'POST' && $action === 'login') {
        $body = getJsonBody();
        $username = strtolower(cleanString($body['username'] ?? '', 80));
        $password = (string)($body['password'] ?? '');

        if ($username === '' || $password === '') {
            sendJson(['error' => 'Username and password are required.'], 400);
        }

        $stmt = $pdo->prepare(
            'SELECT id, username, full_name, password_hash, role, permissions, is_active
             FROM users WHERE username = :username LIMIT 1'
        );
        $stmt->execute([':username' => $username]);
        $user = $stmt->fetch();

        if (!$user || !(int)$user['is_active'] || !password_verify($password, $user['password_hash'])) {
            sendJson(['error' => 'Invalid credentials or account disabled.'], 401);
        }

        // Purge expired tokens opportunistically
        $pdo->exec('DELETE FROM auth_tokens WHERE expires_at <= NOW()');

        $rawToken = bin2hex(random_bytes(32));
        $tokenHash = hash('sha256', $rawToken);
        $ttlHours = max(1, (int)($config['token_ttl_hours'] ?? 24));
        $expiresAt = date('Y-m-d H:i:s', time() + ($ttlHours * 3600));

        $insert = $pdo->prepare(
            'INSERT INTO auth_tokens (user_id, token_hash, expires_at) VALUES (:uid, :hash, :exp)'
        );
        $insert->execute([
            ':uid'  => $user['id'],
            ':hash' => $tokenHash,
            ':exp'  => $expiresAt,
        ]);

        $perms = json_decode((string)$user['permissions'], true);

        sendJson([
            'token' => $rawToken,
            'expires_at' => $expiresAt,
            'user' => [
                'id'          => (int)$user['id'],
                'username'    => $user['username'],
                'full_name'   => $user['full_name'],
                'role'        => $user['role'],
                'permissions' => is_array($perms) ? array_values($perms) : [],
                'is_active'   => (bool)$user['is_active'],
            ],
        ]);
    }

    if ($method === 'GET' && $action === 'me') {
        $user = requireAuth();
        sendJson(['user' => $user]);
    }

    if ($method === 'POST' && $action === 'logout') {
        $token = getBearerToken();
        if ($token !== null) {
            $stmt = $pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = :hash');
            $stmt->execute([':hash' => hash('sha256', $token)]);
        }
        sendJson(['message' => 'Signed out.']);
    }

    sendJson(['error' => 'Unsupported auth endpoint.'], 404);
} catch (Throwable $e) {
    error_log('codiCature auth error: ' . $e->getMessage());
    sendJson(['error' => 'Authentication service error.'], 500);
}
