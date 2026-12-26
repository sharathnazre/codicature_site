<?php
declare(strict_types=1);

/**
 * Internal Private Backup Helper (/api/backup_helper.php)
 * Direct HTTP access is blocked by /api/.htaccess.
 *
 * Creates & validates full pure-PHP PDO SQL backups (works on Hostinger shared hosting
 * even when shell exec / mysqldump is disabled), enforces BACKUP_DIR confinement strictly
 * outside public_html, compresses with gzip when zlib is available, and chmods 0600.
 */

require_once __DIR__ . '/db.php';

/**
 * Verify BACKUP_DIR resolves outside public_html and write protective files.
 *
 * @return array{outside_public:bool, is_absolute:bool, configured:bool, exists:bool, writable:bool, protected:bool, path_status:string, label:string}
 */
function inspectBackupDirectory(array $config): array
{
    $publicRoot = rtrim((string)($config['public_root'] ?? dirname(__DIR__)), '/\\');
    $realPublic = realpath($publicRoot) ?: $publicRoot;
    $backupDir = rtrim((string)($config['backup_dir'] ?? ''), '/\\');

    if ($backupDir === '') {
        return [
            'configured'     => false,
            'is_absolute'    => false,
            'outside_public' => false,
            'exists'         => false,
            'writable'       => false,
            'protected'      => false,
            'path_status'    => 'unset',
            'label'          => 'unset',
        ];
    }

    $isAbsolute = str_starts_with($backupDir, '/') || (bool)preg_match('/^[A-Za-z]:[\\\\\/]/', $backupDir);
    if (!$isAbsolute) {
        return [
            'configured'     => true,
            'is_absolute'    => false,
            'outside_public' => false,
            'exists'         => false,
            'writable'       => false,
            'protected'      => false,
            'path_status'    => 'must_be_absolute',
            'label'          => 'relative (rejected)',
        ];
    }

    $realBackup = realpath($backupDir) ?: $backupDir;
    $normPub = rtrim(str_replace('\\', '/', $realPublic), '/') . '/';
    $normBkp = rtrim(str_replace('\\', '/', $realBackup), '/') . '/';

    if (str_starts_with($normBkp, $normPub)) {
        return [
            'configured'     => true,
            'is_absolute'    => true,
            'outside_public' => false,
            'exists'         => is_dir($backupDir),
            'writable'       => false,
            'protected'      => false,
            'path_status'    => 'inside_public_html_blocked',
            'label'          => '.../' . basename($backupDir) . ' (blocked inside web root)',
        ];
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
        'configured'     => true,
        'is_absolute'    => true,
        'outside_public' => true,
        'exists'         => $exists,
        'writable'       => $writable,
        'protected'      => $exists && is_file($htPath),
        'path_status'    => $writable ? 'ready' : ($exists ? 'not_writable' : 'cannot_create'),
        'label'          => '.../' . basename($backupDir),
    ];
}

/**
 * Validate a newly written backup archive (exists, non-empty, valid gzip/SQL content).
 */
function validateBackupArchive(string $filePath, bool $compressed): bool
{
    if (!is_file($filePath) || !is_readable($filePath)) {
        return false;
    }
    $size = @filesize($filePath);
    if (!is_int($size) || $size < 32) {
        return false;
    }
    $fh = @fopen($filePath, 'rb');
    if ($fh === false) {
        return false;
    }
    $head = (string)@fread($fh, 64);
    @fclose($fh);
    if ($compressed) {
        // Verify RFC 1952 gzip magic bytes (0x1f 0x8b) and successful inflate
        if (strlen($head) < 2 || ord($head[0]) !== 0x1f || ord($head[1]) !== 0x8b) {
            return false;
        }
        $raw = @file_get_contents($filePath);
        if ($raw === false || !function_exists('gzdecode')) {
            return $raw !== false;
        }
        $decoded = @gzdecode($raw);
        return is_string($decoded) && str_contains($decoded, 'codiCature Automated MySQL Backup');
    }
    return str_contains($head, 'codiCature Automated MySQL Backup');
}

/**
 * Create and validate a pure-PHP SQL backup strictly outside public_html before schema upgrades.
 *
 * @return array{ok:bool, validated:bool, filename:string, size_bytes:int, tables_count:int, compressed:bool, error:string}
 */
function createDatabaseBackup(PDO $pdo, array $config, string $label = 'Pre-Migration Snapshot', string $type = 'Scheduled', string $createdBy = 'system'): array
{
    $dirCheck = inspectBackupDirectory($config);
    if (!$dirCheck['outside_public'] || !$dirCheck['writable']) {
        return [
            'ok'           => false,
            'validated'    => false,
            'filename'     => '',
            'size_bytes'   => 0,
            'tables_count' => 0,
            'compressed'   => false,
            'error'        => 'Backup directory is not writable or not confined outside public_html (' . $dirCheck['path_status'] . ').',
        ];
    }

    $tables = $pdo->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")->fetchAll(PDO::FETCH_NUM);
    if (count($tables) === 0) {
        return [
            'ok'           => true,
            'validated'    => true,
            'filename'     => '',
            'size_bytes'   => 0,
            'tables_count' => 0,
            'compressed'   => false,
            'error'        => '',
        ];
    }

    $backupDir = rtrim((string)$config['backup_dir'], '/\\');
    $useGzip = function_exists('gzencode') && function_exists('gzdecode');
    $filename = 'codicature_db_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3)) . ($useGzip ? '.sql.gz' : '.sql');
    $targetPath = $backupDir . '/' . $filename;

    $dump = [];
    $dump[] = '-- codiCature Automated MySQL Backup';
    $dump[] = '-- Created: ' . date('c');
    $dump[] = '-- Type: ' . $type;
    $dump[] = 'SET NAMES utf8mb4;';
    $dump[] = "SET time_zone = '+05:30';";
    $dump[] = 'SET FOREIGN_KEY_CHECKS = 0;';
    $dump[] = '';

    $tablesExported = 0;
    foreach ($tables as $tRow) {
        $tableName = (string)$tRow[0];
        if (!preg_match('/^[a-zA-Z0-9_]+$/', $tableName)) {
            continue;
        }
        $createRow = $pdo->query("SHOW CREATE TABLE `{$tableName}`")->fetch(PDO::FETCH_NUM);
        if (!$createRow || empty($createRow[1])) {
            continue;
        }
        $dump[] = "-- Table: `{$tableName}`";
        $dump[] = $createRow[1] . ';';

        $stmt = $pdo->query("SELECT * FROM `{$tableName}`");
        while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
            $cols = array_map(fn($c) => '`' . str_replace('`', '``', (string)$c) . '`', array_keys($row));
            $vals = [];
            foreach ($row as $val) {
                $vals[] = $val === null ? 'NULL' : $pdo->quote((string)$val);
            }
            $dump[] = 'INSERT INTO `' . $tableName . '` (' . implode(', ', $cols) . ') VALUES (' . implode(', ', $vals) . ');';
        }
        $dump[] = '';
        $tablesExported++;
    }
    $dump[] = 'SET FOREIGN_KEY_CHECKS = 1;';
    $rawSql = implode("\n", $dump) . "\n";

    $payload = $useGzip ? gzencode($rawSql, 6) : $rawSql;
    if ($payload === false || @file_put_contents($targetPath, $payload, LOCK_EX) === false) {
        return [
            'ok'           => false,
            'validated'    => false,
            'filename'     => '',
            'size_bytes'   => 0,
            'tables_count' => $tablesExported,
            'compressed'   => $useGzip,
            'error'        => 'Unable to write backup archive to private backup directory.',
        ];
    }
    @chmod($targetPath, 0600);

    $validated = validateBackupArchive($targetPath, $useGzip);
    if (!$validated) {
        @unlink($targetPath);
        return [
            'ok'           => false,
            'validated'    => false,
            'filename'     => '',
            'size_bytes'   => 0,
            'tables_count' => $tablesExported,
            'compressed'   => $useGzip,
            'error'        => 'Backup archive integrity validation failed. Upgrade aborted to protect existing data.',
        ];
    }

    $sizeBytes = strlen($payload);
    if (dbTableExists($pdo, 'backup_records')) {
        try {
            $bkpId = 'bkp_' . date('YmdHis') . '_' . bin2hex(random_bytes(2));
            $pdo->prepare(
                'INSERT INTO backup_records (id, label, backup_type, created_by, size_bytes, private_path)
                 VALUES (:id, :lbl, :type, :by, :sz, :path)'
            )->execute([
                ':id'   => $bkpId,
                ':lbl'  => substr($label, 0, 180),
                ':type' => $type === 'Scheduled' ? 'Scheduled' : 'Manual',
                ':by'   => substr($createdBy, 0, 120),
                ':sz'   => $sizeBytes,
                ':path' => $filename,
            ]);
        } catch (Throwable $ignored) {
            // Do not fail validated backup if metadata insert fails
        }
    }

    return [
        'ok'           => true,
        'validated'    => true,
        'filename'     => $filename,
        'size_bytes'   => $sizeBytes,
        'tables_count' => $tablesExported,
        'compressed'   => $useGzip,
        'error'        => '',
    ];
}
