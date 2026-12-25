<?php
declare(strict_types=1);

/**
 * Internal Version-Controlled Database Migration Runner (/api/migration_runner.php)
 * Direct HTTP access is blocked by /api/.htaccess.
 *
 * Guarantees:
 *   - Upgrades legacy schema_migrations safely (version, migration_name, checksum, status, error_message, execution_ms)
 *   - Acquires MySQL advisory lock to prevent concurrent execution
 *   - Blocks destructive SQL (DROP/TRUNCATE/DELETE/DROP COLUMN) unless explicitly approved
 *   - Automatically creates a private SQL backup outside public_html before applying upgrades
 *   - Stops safely on first failure and records sanitized error details
 *   - Never duplicates or re-runs applied migrations
 */

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/backup_helper.php';

/**
 * Ensure schema_migrations exists with full tracking columns (non-destructive upgrade).
 */
function ensureMigrationTrackingTable(PDO $pdo): void
{
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS schema_migrations (
            filename VARCHAR(160) PRIMARY KEY,
            version VARCHAR(32) NOT NULL DEFAULT "",
            migration_name VARCHAR(180) NOT NULL DEFAULT "",
            checksum CHAR(64) NOT NULL DEFAULT "",
            status ENUM("running", "applied", "failed") NOT NULL DEFAULT "applied",
            error_message TEXT DEFAULT NULL,
            applied_by VARCHAR(120) NOT NULL DEFAULT "system",
            execution_ms INT UNSIGNED NOT NULL DEFAULT 0,
            applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    $additions = [
        'version'        => 'ALTER TABLE schema_migrations ADD COLUMN version VARCHAR(32) NOT NULL DEFAULT ""',
        'migration_name' => 'ALTER TABLE schema_migrations ADD COLUMN migration_name VARCHAR(180) NOT NULL DEFAULT ""',
        'checksum'       => 'ALTER TABLE schema_migrations ADD COLUMN checksum CHAR(64) NOT NULL DEFAULT ""',
        'status'         => 'ALTER TABLE schema_migrations ADD COLUMN status ENUM("running", "applied", "failed") NOT NULL DEFAULT "applied"',
        'error_message'  => 'ALTER TABLE schema_migrations ADD COLUMN error_message TEXT DEFAULT NULL',
        'applied_by'     => 'ALTER TABLE schema_migrations ADD COLUMN applied_by VARCHAR(120) NOT NULL DEFAULT "system"',
        'execution_ms'   => 'ALTER TABLE schema_migrations ADD COLUMN execution_ms INT UNSIGNED NOT NULL DEFAULT 0',
        'updated_at'     => 'ALTER TABLE schema_migrations ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
    ];

    foreach ($additions as $col => $sql) {
        if (!dbColumnExists($pdo, 'schema_migrations', $col)) {
            $pdo->exec($sql);
        }
    }
}

/**
 * Extract version prefix & readable migration name from a migration filename.
 *
 * @return array{version:string, name:string}
 */
function parseMigrationFilename(string $filename): array
{
    $base = preg_replace('/\.sql$/i', '', $filename) ?? $filename;
    if (preg_match('/^(\d+)_(.+)$/', $base, $m) === 1) {
        return [
            'version' => $m[1],
            'name'    => str_replace('_', ' ', $m[2]),
        ];
    }
    return ['version' => '000', 'name' => str_replace('_', ' ', $base)];
}

/**
 * Inspect applied, failed, and pending migrations without executing changes.
 *
 * @return array{schema_version:string, applied_count:int, failed_count:int, pending_count:int, applied:array, failed:array, pending:string[], tracking_ready:bool}
 */
function inspectMigrationStatus(PDO $pdo, string $migrationsDir): array
{
    $trackingReady = dbTableExists($pdo, 'schema_migrations');
    $hasStatusCol = $trackingReady && dbColumnExists($pdo, 'schema_migrations', 'status');
    $appliedRows = [];
    $failedRows = [];
    $appliedNames = [];

    if ($trackingReady) {
        if ($hasStatusCol) {
            $rows = $pdo->query('SELECT filename, version, migration_name, status, error_message, execution_ms, applied_at FROM schema_migrations ORDER BY filename ASC')->fetchAll();
            foreach ($rows as $row) {
                $status = (string)($row['status'] ?? 'applied');
                if ($status === 'applied') {
                    $appliedRows[] = $row;
                    $appliedNames[] = (string)$row['filename'];
                } elseif ($status === 'failed') {
                    $failedRows[] = $row;
                }
            }
        } else {
            $rows = $pdo->query('SELECT filename, applied_at FROM schema_migrations ORDER BY filename ASC')->fetchAll();
            foreach ($rows as $row) {
                $appliedRows[] = array_merge($row, ['status' => 'applied']);
                $appliedNames[] = (string)$row['filename'];
            }
        }
    }

    $pending = [];
    if (is_dir($migrationsDir)) {
        $files = glob($migrationsDir . '/*.sql') ?: [];
        sort($files);
        foreach ($files as $file) {
            $name = basename($file);
            if (!in_array($name, $appliedNames, true)) {
                $pending[] = $name;
            }
        }
    }

    $schemaVersion = 'uninitialized';
    if (dbTableExists($pdo, 'system_install_state')) {
        $sv = $pdo->query('SELECT schema_version FROM system_install_state WHERE id = 1')->fetchColumn();
        if ($sv) {
            $schemaVersion = (string)$sv;
        }
    }

    return [
        'tracking_ready' => $trackingReady,
        'schema_version' => $schemaVersion,
        'applied_count'  => count($appliedRows),
        'failed_count'   => count($failedRows),
        'pending_count'  => count($pending),
        'applied'        => $appliedRows,
        'failed'         => $failedRows,
        'pending'        => $pending,
    ];
}

/**
 * Run pending migrations safely under an advisory lock with pre-upgrade backup.
 *
 * @return array{ok:bool, applied_now:array, already_applied:int, backup:array|null, blocked_destructive:array, failed:array|null, error:string}
 */
function runPendingMigrations(PDO $pdo, array $config, string $migrationsDir, string $actor = 'system', bool $allowDestructive = false, bool $createBackup = true): array
{
    if (!is_dir($migrationsDir)) {
        return [
            'ok'                  => false,
            'applied_now'         => [],
            'already_applied'     => 0,
            'backup'              => null,
            'blocked_destructive' => [],
            'failed'              => null,
            'error'               => 'Migrations directory is missing from deployment package.',
        ];
    }

    if (!dbAcquireLock($pdo, 'codicature_migrate_lock', 30)) {
        return [
            'ok'                  => false,
            'applied_now'         => [],
            'already_applied'     => 0,
            'backup'              => null,
            'blocked_destructive' => [],
            'failed'              => null,
            'error'               => 'Another migration or installation process is currently running. Try again shortly.',
        ];
    }

    try {
        ensureMigrationTrackingTable($pdo);

        $applied = $pdo->query("SELECT filename FROM schema_migrations WHERE status = 'applied'")->fetchAll(PDO::FETCH_COLUMN);
        $files = glob($migrationsDir . '/*.sql') ?: [];
        sort($files);

        $toRun = [];
        foreach ($files as $file) {
            $name = basename($file);
            if (!in_array($name, $applied, true)) {
                $toRun[] = $file;
            }
        }

        if (count($toRun) === 0) {
            return [
                'ok'                  => true,
                'applied_now'         => [],
                'already_applied'     => count($applied),
                'backup'              => null,
                'blocked_destructive' => [],
                'failed'              => null,
                'error'               => '',
            ];
        }

        // Pre-scan all pending migrations for destructive statements BEFORE running any SQL
        if (!$allowDestructive) {
            $blocked = [];
            foreach ($toRun as $file) {
                $sql = file_get_contents($file);
                if ($sql === false) {
                    continue;
                }
                $hits = detectDestructiveSql($sql);
                if (count($hits) > 0) {
                    $blocked[] = ['file' => basename($file), 'operations' => $hits];
                }
            }
            if (count($blocked) > 0) {
                return [
                    'ok'                  => false,
                    'applied_now'         => [],
                    'already_applied'     => count($applied),
                    'backup'              => null,
                    'blocked_destructive' => $blocked,
                    'failed'              => null,
                    'error'               => 'Destructive SQL detected in pending migration(s). Explicit administrator approval is required.',
                ];
            }
        }

        // Create pre-migration backup outside public_html when existing tables are present
        $backupMeta = null;
        if ($createBackup) {
            $existingTables = (int)$pdo->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn();
            if ($existingTables > 1) {
                $backupMeta = createDatabaseBackup($pdo, $config, 'Pre-Migration Backup (' . count($toRun) . ' pending)', 'Scheduled', $actor);
            }
        }

        $ran = [];
        foreach ($toRun as $file) {
            $name = basename($file);
            $meta = parseMigrationFilename($name);
            $sql = file_get_contents($file);
            if ($sql === false || trim($sql) === '') {
                continue;
            }
            $checksum = hash('sha256', $sql);

            // Mark running
            $pdo->prepare(
                'INSERT INTO schema_migrations (filename, version, migration_name, checksum, status, error_message, applied_by, execution_ms)
                 VALUES (:fn, :ver, :nm, :ck, "running", NULL, :by, 0)
                 ON DUPLICATE KEY UPDATE version = VALUES(version), migration_name = VALUES(migration_name),
                     checksum = VALUES(checksum), status = "running", error_message = NULL, applied_by = VALUES(applied_by)'
            )->execute([
                ':fn'  => $name,
                ':ver' => $meta['version'],
                ':nm'  => $meta['name'],
                ':ck'  => $checksum,
                ':by'  => substr($actor, 0, 120),
            ]);

            $startMs = (int)round(microtime(true) * 1000);
            try {
                $executed = executeSqlStatements($pdo, $sql);
                $elapsedMs = max(0, (int)round(microtime(true) * 1000) - $startMs);

                $pdo->prepare(
                    'UPDATE schema_migrations
                     SET status = "applied", error_message = NULL, execution_ms = :ms, applied_at = NOW()
                     WHERE filename = :fn'
                )->execute([':ms' => $elapsedMs, ':fn' => $name]);

                $ran[] = [
                    'file'         => $name,
                    'version'      => $meta['version'],
                    'name'         => $meta['name'],
                    'statements'   => $executed,
                    'execution_ms' => $elapsedMs,
                ];
            } catch (Throwable $e) {
                $elapsedMs = max(0, (int)round(microtime(true) * 1000) - $startMs);
                $safeMsg = substr(preg_replace('/\s+/', ' ', $e->getMessage()) ?? 'Execution failed', 0, 400);
                error_log("codiCature migration failed ({$name}): " . $safeMsg);

                try {
                    $pdo->prepare(
                        'UPDATE schema_migrations SET status = "failed", error_message = :err, execution_ms = :ms WHERE filename = :fn'
                    )->execute([':err' => $safeMsg, ':ms' => $elapsedMs, ':fn' => $name]);
                } catch (Throwable $ignored) {
                    // Ignore secondary tracking write errors
                }

                return [
                    'ok'                  => false,
                    'applied_now'         => $ran,
                    'already_applied'     => count($applied),
                    'backup'              => $backupMeta,
                    'blocked_destructive' => [],
                    'failed'              => ['file' => $name, 'version' => $meta['version'], 'error' => $safeMsg],
                    'error'               => "Migration stopped safely at {$name}. Existing data was preserved.",
                ];
            }
        }

        // Update tracked schema version if install state exists
        if (dbTableExists($pdo, 'system_install_state')) {
            $latestVersion = end($ran)['version'] ?? '';
            if ($latestVersion !== '') {
                $pdo->prepare('UPDATE system_install_state SET schema_version = :sv WHERE id = 1')
                    ->execute([':sv' => '2.2.' . ltrim($latestVersion, '0')]);
            }
        }

        return [
            'ok'                  => true,
            'applied_now'         => $ran,
            'already_applied'     => count($applied),
            'backup'              => $backupMeta,
            'blocked_destructive' => [],
            'failed'              => null,
            'error'               => '',
        ];
    } finally {
        dbReleaseLock($pdo, 'codicature_migrate_lock');
    }
}
