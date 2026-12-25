<?php
declare(strict_types=1);

/**
 * codiCature Authenticated Backup Endpoint (/api/backup.php)
 * Creates downloadable JSON backups directly from MySQL workspace_store + enquiries + seo_redirects.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$pdo = getDb();
$config = require __DIR__ . '/config.php';

try {
    $actor = requireAuth();
    requireRoles($actor, ['super_admin', 'administrator']);

    if ($method === 'GET') {
        $action = $_GET['action'] ?? 'list';
        if ($action === 'download') {
            $wsRow = $pdo->query('SELECT payload_json, version, updated_at FROM workspace_store WHERE id = 1')->fetch();
            $enquiries = $pdo->query('SELECT * FROM enquiries ORDER BY id DESC')->fetchAll();
            $redirects = $pdo->query('SELECT * FROM seo_redirects ORDER BY id DESC')->fetchAll();
            $payload = [
                'exported_at' => date('c'),
                'exported_by' => $actor['username'],
                'app_url' => $config['app_url'],
                'version' => $wsRow ? (int)$wsRow['version'] : 0,
                'workspace' => $wsRow ? json_decode((string)$wsRow['payload_json'], true) : null,
                'enquiries' => $enquiries,
                'seo_redirects' => $redirects,
            ];
            $json = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
            $bytes = strlen((string)$json);

            // Best-effort archive copy outside public_html
            $backupDir = (string)($config['backup_dir'] ?? '');
            $savedPath = 'streamed';
            if ($backupDir !== '' && (is_dir($backupDir) || @mkdir($backupDir, 0700, true))) {
                $fname = 'codicature_' . date('Ymd_His') . '.json';
                if (@file_put_contents(rtrim($backupDir, '/') . '/' . $fname, $json) !== false) {
                    $savedPath = $fname;
                }
            }

            $id = 'bkp_' . date('YmdHis');
            $pdo->prepare(
                'INSERT INTO backup_records (id, label, backup_type, created_by, size_bytes, private_path)
                 VALUES (:id, :lbl, "Manual", :by, :sz, :path)'
            )->execute([
                ':id' => $id,
                ':lbl' => 'Full MySQL Export ' . date('Y-m-d H:i'),
                ':by' => $actor['username'],
                ':sz' => $bytes,
                ':path' => $savedPath,
            ]);

            writeAuditLog($pdo, $actor, 'Download Backup', 'Backups', $id, ['bytes' => $bytes]);
            header('Content-Type: application/json; charset=UTF-8');
            header('Content-Disposition: attachment; filename="codicature_mysql_backup_' . date('Y-m-d') . '.json"');
            echo $json;
            exit;
        }

        $rows = $pdo->query('SELECT id, label, backup_type, created_by, size_bytes, created_at FROM backup_records ORDER BY created_at DESC LIMIT 50')->fetchAll();
        sendJson(['backups' => $rows]);
    }

    sendJson(['error' => 'Method not allowed.'], 405);
} catch (Throwable $e) {
    error_log('codiCature backup error: ' . $e->getMessage());
    sendJson(['error' => 'Backup service error.'], 500);
}
