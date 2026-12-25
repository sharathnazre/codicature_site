<?php
declare(strict_types=1);

/**
 * codiCature Versioned SQL Migration Runner (/api/migrate.php)
 *
 * Run via Hostinger SSH / CLI:
 *   /usr/bin/php /home/u732498060/domains/codicature.com/public_html/api/migrate.php
 *   Optional flags:
 *     --status             Check applied, failed & pending migrations without applying
 *     --allow-destructive  Explicitly permit destructive SQL (DROP/TRUNCATE/DELETE/DROP COLUMN)
 *     --skip-backup        Skip pre-migration backup (not recommended in production)
 *
 * Or via authenticated Super Admin HTTP request:
 *   GET  /api/migrate.php?action=status
 *   POST /api/migrate.php  { "allow_destructive": false }
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/migration_runner.php';

$config = require __DIR__ . '/config.php';
$migrationsDir = dirname(__DIR__) . '/migrations';
$isCli = PHP_SAPI === 'cli';

if ($isCli) {
    $args = $argv ?? [];
    $statusOnly = in_array('--status', $args, true);
    $allowDestructive = in_array('--allow-destructive', $args, true);
    $createBackup = !in_array('--skip-backup', $args, true);
    $actorName = 'cli_deploy';
} else {
    require_once __DIR__ . '/cors.php';
    require_once __DIR__ . '/auth_helper.php';
    $actor = requireAuth();
    requireRoles($actor, ['super_admin']);
    $actorName = (string)($actor['username'] ?? 'super_admin');
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $action = $_GET['action'] ?? '';
    $statusOnly = ($method === 'GET' && ($action === '' || $action === 'status'));
    $body = $method === 'POST' ? getJsonBody() : [];
    $allowDestructive = !empty($body['allow_destructive']);
    $createBackup = !array_key_exists('create_backup', $body) || !empty($body['create_backup']);
    if (!$statusOnly && $method !== 'POST') {
        sendJson(['error' => 'Method not allowed.'], 405);
    }
}

try {
    $pdo = getDb();
} catch (Throwable $e) {
    $classified = classifyDatabaseError($e);
    if ($isCli) {
        fwrite(STDERR, "[FAIL] {$classified['message']}\n");
        exit(1);
    }
    sendJson(['error' => $classified['message']], 503);
}

if ($statusOnly) {
    $status = inspectMigrationStatus($pdo, $migrationsDir);
    if ($isCli) {
        echo json_encode($status, JSON_PRETTY_PRINT) . PHP_EOL;
        exit(0);
    }
    sendJson(['ok' => true, 'migrations' => $status]);
}

$result = runPendingMigrations($pdo, $config, $migrationsDir, $actorName, $allowDestructive, $createBackup);

if ($isCli) {
    echo json_encode($result, JSON_PRETTY_PRINT) . PHP_EOL;
    exit($result['ok'] ? 0 : 1);
}

if (!$result['ok']) {
    sendJson($result, count($result['blocked_destructive']) > 0 ? 409 : 500);
}
sendJson($result);
