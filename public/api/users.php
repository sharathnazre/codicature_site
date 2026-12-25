<?php
declare(strict_types=1);

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$actor = requireAuth();
requirePermission($actor, 'users');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();
$allowedRoles = ['super_admin', 'manager', 'billing', 'support', 'viewer'];
$allowedPerms = getAllPermissions();

try {
    if ($method === 'GET') {
        $rows = $pdo->query(
            'SELECT id, username, full_name, role, permissions, is_active, created_at
             FROM users ORDER BY id ASC'
        )->fetchAll();

        foreach ($rows as &$r) {
            $decoded = json_decode((string)$r['permissions'], true);
            $r['id'] = (int)$r['id'];
            $r['is_active'] = (bool)$r['is_active'];
            $r['permissions'] = is_array($decoded) ? array_values($decoded) : [];
        }
        sendJson(['users' => $rows]);
    }

    if ($method === 'POST') {
        $b = getJsonBody();
        $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', cleanString($b['username'] ?? '', 80)));
        $fullName = cleanString($b['full_name'] ?? '', 140);
        $password = (string)($b['password'] ?? '');
        $role = in_array($b['role'] ?? 'viewer', $allowedRoles, true) ? $b['role'] : 'viewer';
        $rawPerms = is_array($b['permissions'] ?? null) ? $b['permissions'] : [];
        $perms = array_values(array_intersect($rawPerms, $allowedPerms));
        $isActive = isset($b['is_active']) ? ((bool)$b['is_active'] ? 1 : 0) : 1;

        if (strlen($username) < 3 || $fullName === '' || strlen($password) < 8) {
            sendJson(['error' => 'Username (min 3 chars), full name, and password (min 8 chars) are required.'], 400);
        }

        if ($role === 'super_admin') {
            $perms = $allowedPerms;
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare(
            'INSERT INTO users (username, password_hash, full_name, role, permissions, is_active)
             VALUES (:username, :hash, :full_name, :role, :perms, :active)'
        );
        $stmt->execute([
            ':username'  => $username,
            ':hash'      => $hash,
            ':full_name' => $fullName,
            ':role'      => $role,
            ':perms'     => json_encode($perms),
            ':active'    => $isActive,
        ]);

        sendJson(['id' => (int)$pdo->lastInsertId(), 'message' => 'User account created.'], 201);
    }

    if ($method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? $_GET['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'Valid user ID required.'], 400);
        }

        $fullName = cleanString($b['full_name'] ?? '', 140);
        $role = in_array($b['role'] ?? 'viewer', $allowedRoles, true) ? $b['role'] : 'viewer';
        $rawPerms = is_array($b['permissions'] ?? null) ? $b['permissions'] : [];
        $perms = $role === 'super_admin' ? $allowedPerms : array_values(array_intersect($rawPerms, $allowedPerms));
        $isActive = isset($b['is_active']) ? ((bool)$b['is_active'] ? 1 : 0) : 1;
        $newPassword = (string)($b['password'] ?? '');

        if ($fullName === '') {
            sendJson(['error' => 'Full name is required.'], 400);
        }

        if ($newPassword !== '') {
            if (strlen($newPassword) < 8) {
                sendJson(['error' => 'New password must be at least 8 characters.'], 400);
            }
            $stmt = $pdo->prepare(
                'UPDATE users
                 SET full_name = :full_name, role = :role, permissions = :perms, is_active = :active, password_hash = :hash
                 WHERE id = :id'
            );
            $stmt->execute([
                ':full_name' => $fullName,
                ':role'      => $role,
                ':perms'     => json_encode($perms),
                ':active'    => $isActive,
                ':hash'      => password_hash($newPassword, PASSWORD_DEFAULT),
                ':id'        => $id,
            ]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE users
                 SET full_name = :full_name, role = :role, permissions = :perms, is_active = :active
                 WHERE id = :id'
            );
            $stmt->execute([
                ':full_name' => $fullName,
                ':role'      => $role,
                ':perms'     => json_encode($perms),
                ':active'    => $isActive,
                ':id'        => $id,
            ]);
        }

        // Revoke active sessions if user was disabled
        if ($isActive === 0) {
            $rev = $pdo->prepare('DELETE FROM auth_tokens WHERE user_id = :id');
            $rev->execute([':id' => $id]);
        }

        sendJson(['message' => 'User privileges updated.']);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? (getJsonBody()['id'] ?? 0));
        if ($id <= 0) {
            sendJson(['error' => 'Valid user ID required.'], 400);
        }
        if ($id === (int)$actor['id']) {
            sendJson(['error' => 'You cannot delete your own active account.'], 400);
        }
        $stmt = $pdo->prepare('DELETE FROM users WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendJson(['message' => 'User deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature users error: ' . $e->getMessage());
    sendJson(['error' => 'User management operation failed.'], 500);
}
