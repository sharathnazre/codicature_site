<?php
declare(strict_types=1);

/**
 * codiCature Versioned SQL Migration Runner (/api/migrate.php)
 *
 * Run via Hostinger SSH / CLI:
 *   /usr/bin/php /home/uXXXXXXXXX/domains/codicature.com/public_html/api/migrate.php
 *
 * Or via authenticated Super Admin HTTP POST (requires Bearer token).
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';

$isCli = PHP_SAPI === 'cli';
if (!$isCli) {
    require_once __DIR__ . '/cors.php';
    require_once __DIR__ . '/auth_helper.php';
    $actor = requireAuth();
    requireRoles($actor, ['super_admin']);
}

$pdo = getDb();
$migrationsDir = dirname(__DIR__) . '/migrations';
if (!is_dir($migrationsDir)) {
    $msg = 'Migrations directory not found: ' . $migrationsDir;
    if ($isCli) {
        fwrite(STDERR, $msg . "\n");
        exit(1);
    }
    sendJson(['error' => $msg], 500);
}

$pdo->exec(
    'CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(160) PRIMARY KEY,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
);

$applied = $pdo->query('SELECT filename FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
$files = glob($migrationsDir . '/*.sql') ?: [];
sort($files);

$ran = [];
foreach ($files as $file) {
    $name = basename($file);
    if (in_array($name, $applied, true)) {
        continue;
    }
    $sql = file_get_contents($file);
    if ($sql === false || trim($sql) === '') {
        continue;
    }
    try {
        $executed = executeSqlStatements($pdo, $sql);
        $pdo->prepare('INSERT IGNORE INTO schema_migrations (filename) VALUES (:fn)')->execute([':fn' => $name]);
        $ran[] = ['file' => $name, 'statements' => $executed];
    } catch (Throwable $e) {
        error_log("Migration failed ({$name}): " . $e->getMessage());
        if ($isCli) {
            fwrite(STDERR, "Migration failed ({$name}): {$e->getMessage()}\n");
            exit(1);
        }
        sendJson(['error' => "Migration failed ({$name}). Check server error log."], 500);
    }
}

$result = ['ok' => true, 'applied_now' => $ran, 'already_applied' => count($applied)];
if ($isCli) {
    echo json_encode($result, JSON_PRETTY_PRINT) . PHP_EOL;
} else {
    sendJson($result);
}
