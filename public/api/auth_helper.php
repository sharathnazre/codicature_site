<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';

function sendJson(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        sendJson(['error' => 'Invalid JSON request body.'], 400);
    }
    return $decoded;
}

function getBearerToken(): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';

    if ($header === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        foreach ($headers as $key => $val) {
            if (strtolower((string)$key) === 'authorization') {
                $header = (string)$val;
                break;
            }
        }
    }

    if (preg_match('/^Bearer\s+([a-f0-9]{32,128})$/i', trim($header), $matches)) {
        return $matches[1];
    }
    return null;
}

function getAllModuleKeys(): array
{
    return [
        'dashboard', 'cms_pages', 'cms_services', 'cms_content', 'cms_media',
        'cms_navigation', 'cms_theme', 'enquiries', 'clients', 'vendors',
        'products', 'subscriptions', 'renewals', 'amc', 'projects', 'tickets',
        'quotations', 'invoices', 'payments', 'expenses', 'reports',
        'notifications', 'integrations', 'users', 'audit', 'settings',
        'backups', 'setup',
    ];
}

function getRoleModules(string $role): array
{
    $map = [
        'super_admin' => getAllModuleKeys(),
        'administrator' => array_values(array_diff(getAllModuleKeys(), ['setup'])),
        'finance_manager' => ['dashboard', 'clients', 'vendors', 'subscriptions', 'renewals', 'amc', 'quotations', 'invoices', 'payments', 'expenses', 'reports', 'notifications'],
        'content_manager' => ['dashboard', 'cms_pages', 'cms_services', 'cms_content', 'cms_media', 'cms_navigation', 'cms_theme', 'enquiries'],
        'crm_manager' => ['dashboard', 'enquiries', 'clients', 'vendors', 'products', 'subscriptions', 'renewals', 'amc', 'projects', 'quotations', 'reports'],
        'tech_support' => ['dashboard', 'clients', 'subscriptions', 'renewals', 'amc', 'projects', 'tickets'],
        'auditor' => ['dashboard', 'clients', 'subscriptions', 'renewals', 'invoices', 'payments', 'expenses', 'reports', 'audit'],
    ];
    return $map[$role] ?? ['dashboard'];
}

/**
 * Safely resolve the currently authenticated user from a Bearer token, or return null.
 * Never throws or exits — safe to call from diagnostic/health endpoints before DB setup.
 */
function getAuthenticatedUser(): ?array
{
    $token = getBearerToken();
    if ($token === null) {
        return null;
    }

    try {
        $pdo = getDb();
        $hash = hash('sha256', $token);
        $stmt = $pdo->prepare(
            'SELECT u.id, u.username, u.email, u.full_name, u.is_active, u.must_change_password,
                    u.two_factor_enabled, u.last_login_at, u.failed_attempts, u.created_at,
                    COALESCE(ur.role_id, "auditor") AS role
             FROM user_sessions s
             INNER JOIN users u ON u.id = s.user_id
             LEFT JOIN user_roles ur ON ur.user_id = u.id
             WHERE s.token_hash = :hash AND s.expires_at > NOW() AND u.is_active = 1
             LIMIT 1'
        );
        $stmt->execute([':hash' => $hash]);
        $user = $stmt->fetch();
        if (!$user) {
            return null;
        }
        $role = (string)$user['role'];
        return [
            'id' => (int)$user['id'],
            'username' => (string)$user['username'],
            'email' => (string)($user['email'] ?? ''),
            'full_name' => (string)$user['full_name'],
            'role' => $role,
            'custom_modules' => [],
            'permissions' => getRoleModules($role),
            'is_active' => (bool)$user['is_active'],
            'must_change_password' => (bool)$user['must_change_password'],
            'two_factor_enabled' => (bool)$user['two_factor_enabled'],
            'last_login_at' => $user['last_login_at'],
            'failed_attempts' => (int)$user['failed_attempts'],
            'created_at' => (string)$user['created_at'],
        ];
    } catch (Throwable $ignored) {
        return null;
    }
}

function requireAuth(): array
{
    $token = getBearerToken();
    if ($token === null) {
        sendJson(['error' => 'Authentication required.'], 401);
    }

    $pdo = getDb();
    $hash = hash('sha256', $token);

    $stmt = $pdo->prepare(
        'SELECT u.id, u.username, u.email, u.full_name, u.is_active, u.must_change_password,
                u.two_factor_enabled, u.last_login_at, u.failed_attempts, u.created_at,
                COALESCE(ur.role_id, "auditor") AS role
         FROM user_sessions s
         INNER JOIN users u ON u.id = s.user_id
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         WHERE s.token_hash = :hash AND s.expires_at > NOW() AND u.is_active = 1
         LIMIT 1'
    );
    $stmt->execute([':hash' => $hash]);
    $user = $stmt->fetch();

    if (!$user) {
        sendJson(['error' => 'Invalid, disabled, or expired session token.'], 401);
    }

    $role = (string)$user['role'];
    return [
        'id' => (int)$user['id'],
        'username' => (string)$user['username'],
        'email' => (string)($user['email'] ?? ''),
        'full_name' => (string)$user['full_name'],
        'role' => $role,
        'custom_modules' => [],
        'permissions' => getRoleModules($role),
        'is_active' => (bool)$user['is_active'],
        'must_change_password' => (bool)$user['must_change_password'],
        'two_factor_enabled' => (bool)$user['two_factor_enabled'],
        'last_login_at' => $user['last_login_at'],
        'failed_attempts' => (int)$user['failed_attempts'],
        'created_at' => (string)$user['created_at'],
    ];
}

function requireRoles(array $user, array $allowedRoles): void
{
    if ($user['role'] === 'super_admin') {
        return;
    }
    if (!in_array($user['role'], $allowedRoles, true)) {
        sendJson(['error' => 'Insufficient privileges for this action.'], 403);
    }
}

function requireModule(array $user, string $moduleKey): void
{
    if ($user['role'] === 'super_admin') {
        return;
    }
    $perms = $user['permissions'] ?? getRoleModules((string)$user['role']);
    if (!in_array($moduleKey, $perms, true)) {
        sendJson(['error' => 'Insufficient privileges for module: ' . $moduleKey], 403);
    }
}

function cleanString($value, int $maxLength = 255): string
{
    $trimmed = trim((string)($value ?? ''));
    return mb_substr($trimmed, 0, $maxLength, 'UTF-8');
}

function isValidDateString(string $date): bool
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        return false;
    }
    $dt = DateTime::createFromFormat('Y-m-d', $date);
    return $dt !== false && $dt->format('Y-m-d') === $date;
}

/**
 * Validate redirect target to prevent open-redirect attacks to javascript:/data:/malicious hosts.
 * Allows internal relative paths (/services/...) or valid http(s) URLs.
 */
function isSafeRedirectTarget(string $target): bool
{
    $t = trim($target);
    if ($t === '') {
        return false;
    }
    if (str_starts_with($t, '/') && !str_starts_with($t, '//')) {
        return true;
    }
    $parts = parse_url($t);
    if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
        return false;
    }
    return in_array(strtolower((string)$parts['scheme']), ['http', 'https'], true);
}

function writeAuditLog(PDO $pdo, ?array $actor, string $action, string $module, string $target = '', array $details = []): void
{
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO audit_logs (user_id, actor, action, module, target, details, ip_address)
             VALUES (:uid, :actor, :action, :module, :target, :details, :ip)'
        );
        $stmt->execute([
            ':uid' => $actor ? (int)$actor['id'] : null,
            ':actor' => $actor ? (string)$actor['username'] : 'system',
            ':action' => cleanString($action, 80),
            ':module' => cleanString($module, 80),
            ':target' => cleanString($target, 180),
            ':details' => json_encode($details, JSON_UNESCAPED_UNICODE),
            ':ip' => substr((string)($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45),
        ]);
    } catch (Throwable $e) {
        error_log('codiCature audit log warning: ' . $e->getMessage());
    }
}
