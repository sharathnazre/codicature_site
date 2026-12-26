<?php
declare(strict_types=1);

/**
 * codiCature Versioned SQL Migration Runner (/api/migrate.php)
 *
 * Run via Hostinger SSH / CLI:
 *   /usr/bin/php /home/u732498060/domains/codicature.com/public_html/api/migrate.php
 *   Flags: --status | --allow-destructive | --retry-failed
 *
 * Or via authenticated Super Admin HTTP request (never unrestricted public requests):
 *   GET  /api/migrate.php?action=status
 *   POST /api/migrate.php  { "allow_destructive": false, "retry_failed": false }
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
    $retryFailed = in_array('--retry-failed', $args, true);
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
    $retryFailed = !empty($body['retry_failed']);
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

// Always create & validate a private pre-migration backup on existing databases
$result = runPendingMigrations($pdo, $config, $migrationsDir, $actorName, $allowDestructive, true, $retryFailed);

if ($isCli) {
    echo json_encode($result, JSON_PRETTY_PRINT) . PHP_EOL;
    exit($result['ok'] ? 0 : 1);
}

if (!$result['ok']) {
    $status = (!empty($result['blocked_destructive']) || !empty($result['checksum_mismatches'])) ? 409 : 500;
    sendJson($result, $status);
}

try {
    writeAuditLog($pdo, $actor, 'Apply Database Migrations', 'Migrations', 'schema_migrations', [
        'applied' => array_map(fn($m) => (string)$m['file'], $result['applied_now']),
        'backup'  => $result['backup']['filename'] ?? '',
    ]);
} catch (Throwable $ignored) {
    // Do not fail completed migration response
}

sendJson($result);
