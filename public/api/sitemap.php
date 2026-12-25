<?php
declare(strict_types=1);

/**
 * Dynamic XML Sitemap Generator (/api/sitemap.php)
 * Outputs clean SEO sitemap referencing published pages, services, and insights.
 */

require_once __DIR__ . '/db.php';

header('Content-Type: application/xml; charset=UTF-8');
$base = 'https://codicature.com';
$urls = ['/', '/services', '/solutions', '/technologies', '/work', '/about', '/insights', '/contact'];

try {
    $pdo = getDb();
    foreach ($pdo->query('SELECT slug FROM pages WHERE status = "published" AND deleted_at IS NULL') as $r) {
        $urls[] = $r['slug'] === 'home' ? '/' : '/' . rawurlencode((string)$r['slug']);
    }
    foreach ($pdo->query('SELECT slug FROM services WHERE is_published = 1') as $r) {
        $urls[] = '/services/' . rawurlencode((string)$r['slug']);
    }
    foreach ($pdo->query('SELECT slug FROM blog_posts WHERE status = "published"') as $r) {
        $urls[] = '/insights/' . rawurlencode((string)$r['slug']);
    }
} catch (Throwable $e) {
    // Emit static core routes cleanly if DB is not initialized yet
}

$urls = array_values(array_unique($urls));
echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach ($urls as $path) {
    echo '  <url><loc>' . htmlspecialchars($base . $path, ENT_XML1, 'UTF-8') . '</loc></url>' . "\n";
}
echo '</urlset>';
