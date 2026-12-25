<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();

try {
    $actor = requireAuth();
    requireRoles($actor, ['super_admin', 'administrator']);

    if ($method === 'GET') {
        $rows = $pdo->query(
            'SELECT u.id, u.username, u.email, u.full_name, u.is_active, u.must_change_password,
                    u.two_factor_enabled, u.last_login_at, u.failed_attempts, u.created_at,
                    COALESCE(ur.role_id, "auditor") AS role
             FROM users u
             LEFT JOIN user_roles ur ON ur.user_id = u.id
             ORDER BY u.id ASC'
        )->fetchAll();

        $users = array_map(static function (array $r): array {
            return [
                'id'                   => (int)$r['id'],
                'username'             => (string)$r['username'],
                'email'                => (string)($r['email'] ?? ''),
                'full_name'            => (string)$r['full_name'],
                'role'                 => (string)$r['role'],
                'custom_modules'       => [],
                'is_active'            => (bool)$r['is_active'],
                'must_change_password' => (bool)$r['must_change_password'],
                'two_factor_enabled'   => (bool)$r['two_factor_enabled'],
                'last_login_at'        => $r['last_login_at'],
                'failed_attempts'      => (int)$r['failed_attempts'],
                'created_at'           => (string)$r['created_at'],
            ];
        }, $rows);

        sendJson(['users' => $users]);
    }

    if ($method === 'POST') {
        $b = getJsonBody();
        $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', cleanString($b['username'] ?? '', 80)));
        $fullName = cleanString($b['full_name'] ?? '', 140);
        $email = cleanString($b['email'] ?? '', 190);
        $role = cleanString($b['role'] ?? 'crm_manager', 48);
        $password = (string)($b['password'] ?? '');
        $isActive = !empty($b['is_active']) ? 1 : 0;
        $twoFa = !empty($b['two_factor_enabled']) ? 1 : 0;

        if (strlen($username) < 3 || strlen($password) < 8) {
            sendJson(['error' => 'Username (min 3 chars) and password (min 8 chars) are required.'], 400);
        }
        if ($role === 'super_admin' && $actor['role'] !== 'super_admin') {
            sendJson(['error' => 'Only a Super Administrator can assign the super_admin role.'], 403);
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $pdo->beginTransaction();
        $stmt = $pdo->prepare(
            'INSERT INTO users (username, email, password_hash, full_name, is_active, must_change_password, two_factor_enabled)
             VALUES (:u, :e, :h, :fn, :act, 0, :tfa)'
        );
        $stmt->execute([
            ':u' => $username, ':e' => $email, ':h' => $hash, ':fn' => $fullName ?: $username,
            ':act' => $isActive, ':tfa' => $twoFa,
        ]);
        $newId = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (:uid, :rid)')
            ->execute([':uid' => $newId, ':rid' => $role]);
        $pdo->commit();

        writeAuditLog($pdo, $actor, 'Create User', 'Users', $username, ['role' => $role]);
        sendJson(['id' => $newId, 'message' => 'User created.'], 201);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'User ID is required.'], 400);
        }
        $role = cleanString($b['role'] ?? 'crm_manager', 48);
        if ($role === 'super_admin' && $actor['role'] !== 'super_admin') {
            sendJson(['error' => 'Only a Super Administrator can assign the super_admin role.'], 403);
        }

        $pdo->beginTransaction();
        $fields = [
            'full_name = :fn',
            'email = :e',
            'is_active = :act',
            'two_factor_enabled = :tfa',
        ];
        $params = [
            ':id' => $id,
            ':fn' => cleanString($b['full_name'] ?? '', 140),
            ':e' => cleanString($b['email'] ?? '', 190),
            ':act' => !empty($b['is_active']) ? 1 : 0,
            ':tfa' => !empty($b['two_factor_enabled']) ? 1 : 0,
        ];
        if (!empty($b['is_active'])) {
            $fields[] = 'failed_attempts = 0';
            $fields[] = 'locked_until = NULL';
        }
        if (!empty($b['password'])) {
            $pw = (string)$b['password'];
            if (strlen($pw) < 8) {
                $pdo->rollBack();
                sendJson(['error' => 'Password must be at least 8 characters.'], 400);
            }
            $fields[] = 'password_hash = :ph';
            $fields[] = 'must_change_password = 0';
            $params[':ph'] = password_hash($pw, PASSWORD_DEFAULT);
        }
        $sql = 'UPDATE users SET ' . implode(', ', $fields) . ' WHERE id = :id';
        $pdo->prepare($sql)->execute($params);
        $pdo->prepare('DELETE FROM user_roles WHERE user_id = :uid')->execute([':uid' => $id]);
        $pdo->prepare('INSERT INTO user_roles (user_id, role_id) VALUES (:uid, :rid)')
            ->execute([':uid' => $id, ':rid' => $role]);
        $pdo->commit();

        writeAuditLog($pdo, $actor, 'Update User', 'Users', "#{$id}", ['role' => $role]);
        sendJson(['message' => 'User updated.']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        if ($id <= 0 || $id === $actor['id']) {
            sendJson(['error' => 'Cannot delete your own active account or invalid ID.'], 400);
        }
        $pdo->prepare('DELETE FROM users WHERE id = :id')->execute([':id' => $id]);
        writeAuditLog($pdo, $actor, 'Delete User', 'Users', "#{$id}");
        sendJson(['message' => 'User deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('codiCature users error: ' . $e->getMessage());
    sendJson(['error' => 'Failed to process user operation.'], 500);
}
