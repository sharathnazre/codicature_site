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

function getAllPermissions(): array
{
    return ['dashboard', 'clients', 'renewals', 'quotations', 'invoices', 'settings', 'users', 'setup'];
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
        'SELECT u.id, u.username, u.full_name, u.role, u.permissions, u.is_active
         FROM auth_tokens t
         INNER JOIN users u ON u.id = t.user_id
         WHERE t.token_hash = :hash AND t.expires_at > NOW() AND u.is_active = 1
         LIMIT 1'
    );
    $stmt->execute([':hash' => $hash]);
    $user = $stmt->fetch();

    if (!$user) {
        sendJson(['error' => 'Invalid, disabled, or expired session token.'], 401);
    }

    $decoded = json_decode((string)$user['permissions'], true);
    $user['id'] = (int)$user['id'];
    $user['is_active'] = (bool)$user['is_active'];
    $user['permissions'] = is_array($decoded) ? array_values($decoded) : [];
    return $user;
}

function requirePermission(array $user, string $permission): void
{
    if ($user['role'] === 'super_admin') {
        return;
    }
    if (!in_array($permission, $user['permissions'] ?? [], true)) {
        sendJson(['error' => 'Insufficient privileges for this action.'], 403);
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

function getAllowedPillars(): array
{
    return [
        'Website & App Building',
        'Network Infrastructure',
        'Security & Cybersecurity Solutions',
        'AI & Automation Solutions',
        'Server Implementation',
    ];
}

function computeRenewalStatus(string $expiryDate, string $currentStatus = 'Active'): string
{
    if ($currentStatus === 'Renewed') {
        return 'Renewed';
    }
    $today = new DateTime('today');
    $expiry = DateTime::createFromFormat('Y-m-d', $expiryDate);
    if (!$expiry) {
        return $currentStatus;
    }
    $diff = (int)$today->diff($expiry)->format('%r%a');
    if ($diff < 0) {
        return 'Overdue';
    }
    if ($diff <= 30) {
        return 'Expiring Soon';
    }
    return 'Active';
}
