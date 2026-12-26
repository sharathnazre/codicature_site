<?php
declare(strict_types=1);

/**
 * codiCature Authenticated Backup Endpoint (/api/backup.php)
 *
 * Uses shared backup_helper.php to enforce BACKUP_DIR confinement strictly
 * outside public_html, supports pure-PHP SQL gzip snapshots and JSON exports.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/backup_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$config = require __DIR__ . '/config.php';

try {
    $pdo = getDb();
} catch (Throwable $e) {
    error_log('codiCature backup DB error: ' . $e->getMessage());
    sendJson(['error' => 'MySQL database is unavailable. Verify server .env configuration.'], 503);
}

try {
    $actor = requireAuth();
    requireRoles($actor, ['super_admin', 'administrator']);

    if ($method === 'POST' && ($_GET['action'] ?? '') === 'sql_backup') {
        $result = createDatabaseBackup($pdo, $config, 'Manual SQL Snapshot ' . date('Y-m-d H:i'), 'Manual', (string)$actor['username']);
        if (!$result['ok']) {
            sendJson(['ok' => false, 'error' => $result['error']], 500);
        }
        writeAuditLog($pdo, $actor, 'Create SQL Backup', 'Backups', $result['filename'] ?: 'empty', [
            'bytes'      => $result['size_bytes'],
            'tables'     => $result['tables_count'],
            'compressed' => $result['compressed'],
        ]);
        sendJson($result, 201);
    }

    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'list';
        if ($action === 'download') {
            $wsRow = $pdo->query('SELECT payload_json, version, updated_at FROM workspace_store WHERE id = 1')->fetch();
            $enquiries = $pdo->query('SELECT * FROM enquiries ORDER BY id DESC')->fetchAll();
            $redirects = $pdo->query('SELECT * FROM seo_redirects ORDER BY id DESC')->fetchAll();
            $payload = [
                'exported_at'   => date('c'),
                'exported_by'   => $actor['username'],
                'app_url'       => $config['app_url'],
                'timezone'      => $config['timezone'],
                'currency'      => $config['default_currency'],
                'version'       => $wsRow ? (int)$wsRow['version'] : 0,
                'workspace'     => $wsRow ? json_decode((string)$wsRow['payload_json'], true) : null,
                'enquiries'     => $enquiries,
                'seo_redirects' => $redirects,
            ];
            $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
            $bytes = strlen((string)$json);

            // Archive strictly outside public_html when verified
            $dirCheck = inspectBackupDirectory($config);
            $savedPath = 'streamed_only';
            if ($dirCheck['outside_public'] && $dirCheck['writable']) {
                $backupDir = rtrim((string)$config['backup_dir'], '/\\');
                $fname = 'codicature_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3)) . '.json';
                $target = $backupDir . '/' . $fname;
                if (@file_put_contents($target, $json, LOCK_EX) !== false) {
                    @chmod($target, 0600);
                    $savedPath = $fname;
                }
            }

            $id = 'bkp_' . date('YmdHis') . '_' . bin2hex(random_bytes(2));
            $pdo->prepare(
                'INSERT INTO backup_records (id, label, backup_type, created_by, size_bytes, private_path)
                 VALUES (:id, :lbl, "Manual", :by, :sz, :path)'
            )->execute([
                ':id'   => $id,
                ':lbl'  => 'Full MySQL Export ' . date('Y-m-d H:i'),
                ':by'   => $actor['username'],
                ':sz'   => $bytes,
                ':path' => $savedPath,
            ]);

            writeAuditLog($pdo, $actor, 'Download Backup', 'Backups', $id, ['bytes' => $bytes, 'archived' => $savedPath !== 'streamed_only']);
            header('Content-Type: application/json; charset=UTF-8');
            header('Content-Disposition: attachment; filename="codicature_mysql_backup_' . date('Y-m-d') . '.json"');
            echo $json;
            exit;
        }

        $rows = $pdo->query('SELECT id, label, backup_type, created_by, size_bytes, created_at FROM backup_records ORDER BY created_at DESC LIMIT 50')->fetchAll();
        sendJson([
            'backups'   => $rows,
            'directory' => inspectBackupDirectory($config),
        ]);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature backup error: ' . $e->getMessage());
    sendJson(['error' => 'Backup service error.'], 500);
}
