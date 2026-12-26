<?php
declare(strict_types=1);

/**
 * codiCature Apache Front Controller (/api/redirect_handler.php)
 * Invoked by root .htaccess for non-file routes:
 *  1. Checks MySQL `seo_redirects` for configurable 301/302 redirects (preserves old WordPress URLs).
 *  2. Sets `X-Robots-Tag: noindex, nofollow` automatically for /admin routes.
 *  3. Serves the compiled React SPA `index.html`.
 */

require_once __DIR__ . '/env.php';

$requestUri = (string)($_SERVER['REQUEST_URI'] ?? '/');
$rawPath = (string)(parse_url($requestUri, PHP_URL_PATH) ?: '/');
$normalizedPath = strlen($rawPath) > 1 ? rtrim($rawPath, '/') : '/';

// Never expose private admin or installer routes to search engines
$isPrivateRoute = $normalizedPath === '/admin' || str_starts_with($normalizedPath, '/admin/')
    || $normalizedPath === '/install' || str_starts_with($normalizedPath, '/install/')
    || $normalizedPath === '/setup.php' || $normalizedPath === '/install.php';
if ($isPrivateRoute) {
    header('X-Robots-Tag: noindex, nofollow');
}

// Check configurable 301/302 redirects in MySQL before serving SPA
if ($normalizedPath !== '/' && !$isPrivateRoute) {
    try {
        require_once __DIR__ . '/db.php';
        $pdo = getDb();
        $stmt = $pdo->prepare(
            'SELECT id, target_url, status_code FROM seo_redirects
             WHERE source_path = :path AND is_enabled = 1 LIMIT 1'
        );
        $stmt->execute([':path' => $normalizedPath]);
        $row = $stmt->fetch();

        if ($row && !empty($row['target_url'])) {
            $target = (string)$row['target_url'];
            $isRelative = str_starts_with($target, '/') && !str_starts_with($target, '//');
            $isHttp = preg_match('#^https?://#i', $target) === 1;
            if ($isRelative || $isHttp) {
                $pdo->prepare('UPDATE seo_redirects SET hit_count = hit_count + 1 WHERE id = :id')
                    ->execute([':id' => (int)$row['id']]);
                $code = ((int)$row['status_code'] === 302) ? 302 : 301;
                header('Location: ' . $target, true, $code);
                exit;
            }
        }
    } catch (Throwable $e) {
        // Fall through cleanly to SPA if DB is still being initialized
    }
}

$indexPath = dirname(__DIR__) . '/index.html';
if (is_file($indexPath)) {
    header('Content-Type: text/html; charset=UTF-8');
    header('Cache-Control: no-cache, no-store, must-revalidate');
    header('Pragma: no-cache');
    header('Expires: 0');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    readfile($indexPath);
    exit;
}

http_response_code(503);
echo 'Production frontend build (index.html) not found. Upload dist/ contents to public_html/.';
