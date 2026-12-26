<?php
declare(strict_types=1);

/**
 * Dynamic XML Sitemap Generator (/api/sitemap.php)
 * Derives base URL from .env APP_URL or active request host (zero hardcoded domains).
 * Never includes /admin or unpublished drafts.
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';

header('Content-Type: application/xml; charset=UTF-8');
$base = resolveAppUrl();
$urls = ['/', '/services', '/solutions', '/technologies', '/work', '/insights', '/contact'];

try {
    $pdo = getDb();
    $wsRow = $pdo->query('SELECT payload_json FROM workspace_store WHERE id = 1')->fetch();
    if ($wsRow) {
        $ws = json_decode((string)$wsRow['payload_json'], true);
        if (is_array($ws)) {
            foreach (($ws['pages'] ?? []) as $p) {
                if (($p['status'] ?? '') === 'published' && !empty($p['slug'])) {
                    $urls[] = $p['slug'] === 'home' ? '/' : '/' . rawurlencode((string)$p['slug']);
                }
            }
            foreach (($ws['services'] ?? []) as $s) {
                if (!empty($s['published']) && !empty($s['slug'])) {
                    $urls[] = '/services/' . rawurlencode((string)$s['slug']);
                }
            }
            foreach (($ws['portfolio'] ?? []) as $pr) {
                if (!empty($pr['published']) && !empty($pr['approvedForPublic']) && !empty($pr['slug'])) {
                    $urls[] = '/work/' . rawurlencode((string)$pr['slug']);
                }
            }
            foreach (($ws['blogPosts'] ?? []) as $bp) {
                if (($bp['status'] ?? '') === 'published' && !empty($bp['slug'])) {
                    $urls[] = '/insights/' . rawurlencode((string)$bp['slug']);
                }
            }
        }
    }
} catch (Throwable $e) {
    // Emit core routes cleanly even before initial DB seed
}

$urls = array_values(array_unique($urls));
echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach ($urls as $path) {
    echo '  <url><loc>' . htmlspecialchars($base . $path, ENT_XML1, 'UTF-8') . '</loc></url>' . "\n";
}
echo '</urlset>';
