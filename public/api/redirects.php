<?php
declare(strict_types=1);

/**
 * codiCature Configurable SEO Redirects API (/api/redirects.php)
 * Preserves existing WordPress URLs with real HTTP 301/302 redirects stored in MySQL.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();

function normalizeSourcePath(string $path): string
{
    $clean = trim($path);
    $clean = parse_url($clean, PHP_URL_PATH) ?: $clean;
    if ($clean === '' || $clean[0] !== '/') {
        $clean = '/' . $clean;
    }
    return strlen($clean) > 1 ? rtrim($clean, '/') : '/';
}

try {
    $actor = requireAuth();
    requireRoles($actor, ['super_admin', 'administrator', 'content_manager']);

    if ($method === 'GET') {
        $rows = $pdo->query(
            'SELECT id, source_path, target_url, status_code, is_enabled, hit_count, notes, updated_at
             FROM seo_redirects ORDER BY id DESC'
        )->fetchAll();
        sendJson(['redirects' => $rows]);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $b = getJsonBody();
        $id = (int)($b['id'] ?? 0);
        $source = normalizeSourcePath(cleanString($b['source_path'] ?? '', 255));
        $target = cleanString($b['target_url'] ?? '', 500);
        $code = in_array((int)($b['status_code'] ?? 301), [301, 302], true) ? (int)$b['status_code'] : 301;
        $enabled = !isset($b['is_enabled']) || !empty($b['is_enabled']) ? 1 : 0;
        $notes = cleanString($b['notes'] ?? '', 255);

        if ($source === '/' || $source === '/admin' || str_starts_with($source, '/api')) {
            sendJson(['error' => 'Cannot redirect root, /admin, or /api paths.'], 400);
        }
        if (!isSafeRedirectTarget($target)) {
            sendJson(['error' => 'Target must be a relative path (/services) or valid http(s) URL.'], 400);
        }
        if ($source === $target) {
            sendJson(['error' => 'Source and target cannot be identical (redirect loop).'], 400);
        }

        if ($method === 'PUT' && $id > 0) {
            $stmt = $pdo->prepare(
                'UPDATE seo_redirects SET source_path = :s, target_url = :t, status_code = :c, is_enabled = :e, notes = :n WHERE id = :id'
            );
            $stmt->execute([':s' => $source, ':t' => $target, ':c' => $code, ':e' => $enabled, ':n' => $notes, ':id' => $id]);
            writeAuditLog($pdo, $actor, 'Update Redirect', 'SEO', $source, ['target' => $target, 'code' => $code]);
            sendJson(['message' => 'Redirect updated.']);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO seo_redirects (source_path, target_url, status_code, is_enabled, notes)
             VALUES (:s, :t, :c, :e, :n)
             ON DUPLICATE KEY UPDATE target_url = VALUES(target_url), status_code = VALUES(status_code),
               is_enabled = VALUES(is_enabled), notes = VALUES(notes)'
        );
        $stmt->execute([':s' => $source, ':t' => $target, ':c' => $code, ':e' => $enabled, ':n' => $notes]);
        writeAuditLog($pdo, $actor, 'Create Redirect', 'SEO', $source, ['target' => $target, 'code' => $code]);
        sendJson(['id' => (int)$pdo->lastInsertId(), 'message' => 'Redirect saved.'], 201);
    }

    if ($method === 'DELETE') {
        $id = (int)($_GET['id'] ?? 0);
        if ($id <= 0) {
            sendJson(['error' => 'Redirect ID required.'], 400);
        }
        $pdo->prepare('DELETE FROM seo_redirects WHERE id = :id')->execute([':id' => $id]);
        writeAuditLog($pdo, $actor, 'Delete Redirect', 'SEO', "#{$id}");
        sendJson(['message' => 'Redirect deleted.']);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature redirects error: ' . $e->getMessage());
    sendJson(['error' => 'Unable to process SEO redirect.'], 500);
}
