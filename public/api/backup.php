<?php
declare(strict_types=1);

/**
 * codiCature Authenticated Backup Endpoint (/api/backup.php)
 *
 * Enforces BACKUP_DIR confinement strictly outside public_html, auto-creates the
 * directory (0700) when permitted, writes protective `.htaccess` + `index.html`,
 * and creates downloadable JSON backups directly from MySQL.
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$config = require __DIR__ . '/config.php';

/**
 * Verify backup directory resolves outside public_html and prepare protection files.
 *
 * @return array{outside_public:bool, exists:bool, writable:bool, protected:bool, path_status:string}
 */
function inspectBackupDirectory(array $config): array
{
    $publicRoot = rtrim((string)($config['public_root'] ?? dirname(__DIR__)), '/\\');
    $realPublic = realpath($publicRoot) ?: $publicRoot;
    $backupDir = rtrim((string)($config['backup_dir'] ?? ''), '/\\');

    if ($backupDir === '') {
        return ['outside_public' => false, 'exists' => false, 'writable' => false, 'protected' => false, 'path_status' => 'unset'];
    }

    // Reject relative paths in production (require explicit absolute path outside public_html)
    $isAbsolute = str_starts_with($backupDir, '/') || (bool)preg_match('/^[A-Za-z]:[\\\\\/]/', $backupDir);
    if (!$isAbsolute) {
        return ['outside_public' => false, 'exists' => false, 'writable' => false, 'protected' => false, 'path_status' => 'must_be_absolute'];
    }

    $realBackup = realpath($backupDir) ?: $backupDir;
    $normPub = rtrim(str_replace('\\', '/', $realPublic), '/') . '/';
    $normBkp = rtrim(str_replace('\\', '/', $realBackup), '/') . '/';

    // Confinement check: block backup dir inside public_html (trailing slash prevents sibling prefix match)
    if (str_starts_with($normBkp, $normPub)) {
        return ['outside_public' => false, 'exists' => is_dir($backupDir), 'writable' => false, 'protected' => false, 'path_status' => 'inside_public_html_blocked'];
    }

    if (!is_dir($backupDir)) {
        @mkdir($backupDir, 0700, true);
    }
    $exists = is_dir($backupDir);
    $writable = $exists && is_writable($backupDir);

    $htPath = $backupDir . '/.htaccess';
    $idxPath = $backupDir . '/index.html';
    if ($writable && !is_file($htPath)) {
        @file_put_contents($htPath, "Options -Indexes\nRequire all denied\n");
    }
    if ($writable && !is_file($idxPath)) {
        @file_put_contents($idxPath, '');
    }

    return [
        'outside_public' => true,
        'exists'         => $exists,
        'writable'       => $writable,
        'protected'      => $exists && is_file($htPath),
        'path_status'    => $writable ? 'ready' : ($exists ? 'not_writable' : 'cannot_create'),
    ];
}

try {
    $pdo = getDb();
} catch (Throwable $e) {
    error_log('codiCature backup DB error: ' . $e->getMessage());
    sendJson(['error' => 'MySQL database is unavailable. Verify server .env configuration.'], 503);
}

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
