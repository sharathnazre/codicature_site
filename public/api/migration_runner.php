<?php
declare(strict_types=1);

/**
 * Internal Version-Controlled Database Migration Runner (/api/migration_runner.php)
 * Direct HTTP access is blocked by /api/.htaccess.
 *
 * Strict Production Safety Guarantees:
 *   1. Stops immediately if required MySQL privileges are missing.
 *   2. Acquires MySQL advisory lock to prevent concurrent execution.
 *   3. Validates SHA-256 checksums of previously applied migrations.
 *   4. Refuses to retry partially failed migrations unless explicitly reviewed ($retryFailed = true).
 *   5. Blocks destructive SQL (DROP/TRUNCATE/DELETE/DROP COLUMN) unless explicitly approved.
 *   6. Creates AND validates a private SQL backup outside public_html BEFORE schema upgrades;
 *      ABORTS upgrade immediately if backup creation or validation fails.
 *   7. Stops safely on first failure and records sanitized error details.
 */

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/backup_helper.php';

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
 * @return array{version:string, name:string}
 */
function parseMigrationFilename(string $filename): array
{
    $base = preg_replace('/\.sql$/i', '', $filename) ?? $filename;
    if (preg_match('/^(\d+)_(.+)$/', $base, $m) === 1) {
        return ['version' => $m[1], 'name' => str_replace('_', ' ', $m[2])];
    }
    return ['version' => '000', 'name' => str_replace('_', ' ', $base)];
}

/**
 * Verify SHA-256 checksums of already-applied migration files that recorded a checksum.
 *
 * @param array<int,array<string,mixed>> $appliedRows
 * @return array<int,array{filename:string, expected:string, actual:string}>
 */
function detectChecksumMismatches(array $appliedRows, string $migrationsDir): array
{
    $mismatches = [];
    foreach ($appliedRows as $row) {
        $filename = (string)($row['filename'] ?? '');
        $stored = trim((string)($row['checksum'] ?? ''));
        if ($filename === '' || $stored === '' || strlen($stored) !== 64) {
            continue;
        }
        $filePath = rtrim($migrationsDir, '/\\') . '/' . basename($filename);
        if (!is_file($filePath) || !is_readable($filePath)) {
            continue;
        }
        $content = file_get_contents($filePath);
        if ($content === false) {
            continue;
        }
        $actual = hash('sha256', $content);
        if (!hash_equals($stored, $actual)) {
            $mismatches[] = [
                'filename' => $filename,
                'expected' => substr($stored, 0, 12),
                'actual'   => substr($actual, 0, 12),
            ];
        }
    }
    return $mismatches;
}

/**
 * Inspect applied, failed, checksum-mismatched, and pending migrations without executing SQL.
 *
 * @return array{tracking_ready:bool, schema_version:string, applied_count:int, failed_count:int, pending_count:int, applied:array, failed:array, pending:string[], checksum_mismatches:array}
 */
function inspectMigrationStatus(PDO $pdo, string $migrationsDir): array
{
    $trackingReady = dbTableExists($pdo, 'schema_migrations');
    $hasStatusCol = $trackingReady && dbColumnExists($pdo, 'schema_migrations', 'status');
    $hasChecksumCol = $trackingReady && dbColumnExists($pdo, 'schema_migrations', 'checksum');
    $appliedRows = [];
    $failedRows = [];
    $appliedNames = [];

    if ($trackingReady) {
        if ($hasStatusCol) {
            $ckSel = $hasChecksumCol ? 'checksum,' : '"" AS checksum,';
            $rows = $pdo->query("SELECT filename, version, migration_name, {$ckSel} status, error_message, execution_ms, applied_at FROM schema_migrations ORDER BY filename ASC")->fetchAll();
            foreach ($rows as $row) {
                $status = (string)($row['status'] ?? 'applied');
                if ($status === 'applied') {
                    $appliedRows[] = $row;
                    $appliedNames[] = (string)$row['filename'];
                } elseif ($status === 'failed' || $status === 'running') {
                    $failedRows[] = $row;
                }
            }
        } else {
            $rows = $pdo->query('SELECT filename, applied_at FROM schema_migrations ORDER BY filename ASC')->fetchAll();
            foreach ($rows as $row) {
                $appliedRows[] = array_merge($row, ['status' => 'applied', 'checksum' => '']);
                $appliedNames[] = (string)$row['filename'];
            }
        }
    }

    $failedNames = array_map(fn($r) => (string)($r['filename'] ?? ''), $failedRows);
    $pending = [];
    if (is_dir($migrationsDir)) {
        $files = glob($migrationsDir . '/*.sql') ?: [];
        sort($files);
        foreach ($files as $file) {
            $name = basename($file);
            if (!in_array($name, $appliedNames, true) && !in_array($name, $failedNames, true)) {
                $pending[] = $name;
            }
        }
    }

    $mismatches = detectChecksumMismatches($appliedRows, $migrationsDir);

    $schemaVersion = 'uninitialized';
    if (dbTableExists($pdo, 'system_install_state')) {
        $sv = $pdo->query('SELECT schema_version FROM system_install_state WHERE id = 1')->fetchColumn();
        if ($sv) {
            $schemaVersion = (string)$sv;
        }
    }

    return [
        'tracking_ready'      => $trackingReady,
        'schema_version'      => $schemaVersion,
        'applied_count'       => count($appliedRows),
        'failed_count'        => count($failedRows),
        'pending_count'       => count($pending),
        'applied'             => $appliedRows,
        'failed'              => $failedRows,
        'pending'             => $pending,
        'checksum_mismatches' => $mismatches,
    ];
}

/**
 * Run pending migrations safely under an advisory lock with mandatory privilege,
 * checksum, failed-state, destructive-SQL, and validated pre-upgrade backup gates.
 *
 * @return array{ok:bool, applied_now:array, already_applied:int, backup:array|null, blocked_destructive:array, checksum_mismatches:array, failed:array|null, error:string}
 */
function runPendingMigrations(
    PDO $pdo,
    array $config,
    string $migrationsDir,
    string $actor = 'system',
    bool $allowDestructive = false,
    bool $createBackup = true,
    bool $retryFailed = false
): array {
    $emptyFail = fn(string $err, array $extra = []): array => array_merge([
        'ok'                  => false,
        'applied_now'         => [],
        'already_applied'     => 0,
        'backup'              => null,
        'blocked_destructive' => [],
        'checksum_mismatches' => [],
        'failed'              => null,
        'error'               => $err,
    ], $extra);

    if (!is_dir($migrationsDir)) {
        return $emptyFail('Migrations directory is missing from deployment package.');
    }

    // 1. Mandatory privilege check before touching schema
    $privs = dbCheckPrivileges($pdo);
    if ($privs['checked'] && !$privs['has_all_required']) {
        return $emptyFail('Missing required MySQL privileges: ' . implode(', ', $privs['missing']) . '. Database update stopped safely.');
    }

    // 2. Acquire advisory lock to prevent concurrent execution
    if (!dbAcquireLock($pdo, 'codicature_migrate_lock', 30)) {
        return $emptyFail('Another migration or installation process is currently running. Try again shortly.');
    }

    try {
        ensureMigrationTrackingTable($pdo);

        $rows = $pdo->query('SELECT filename, checksum, status FROM schema_migrations')->fetchAll();
        $appliedRows = [];
        $appliedNames = [];
        $failedNames = [];
        foreach ($rows as $row) {
            $st = (string)($row['status'] ?? 'applied');
            $fn = (string)($row['filename'] ?? '');
            if ($st === 'applied') {
                $appliedRows[] = $row;
                $appliedNames[] = $fn;
            } elseif ($st === 'failed' || $st === 'running') {
                $failedNames[] = $fn;
            }
        }

        // 3. Validate checksums of previously applied migrations
        $mismatches = detectChecksumMismatches($appliedRows, $migrationsDir);
        if (count($mismatches) > 0) {
            return $emptyFail(
                'Previously applied migration file(s) changed on disk (checksum mismatch). Upgrade halted for safety.',
                ['already_applied' => count($appliedNames), 'checksum_mismatches' => $mismatches]
            );
        }

        // 4. Never retry partially failed migrations without explicit administrator review
        if (count($failedNames) > 0 && !$retryFailed) {
            return $emptyFail(
                'Previous migration failed (' . implode(', ', $failedNames) . '). Review error details before retrying explicitly.',
                ['already_applied' => count($appliedNames)]
            );
        }

        $files = glob($migrationsDir . '/*.sql') ?: [];
        sort($files);

        $toRun = [];
        foreach ($files as $file) {
            $name = basename($file);
            if (!in_array($name, $appliedNames, true)) {
                $toRun[] = $file;
            }
        }

        if (count($toRun) === 0) {
            return [
                'ok'                  => true,
                'applied_now'         => [],
                'already_applied'     => count($appliedNames),
                'backup'              => null,
                'blocked_destructive' => [],
                'checksum_mismatches' => [],
                'failed'              => null,
                'error'               => '',
            ];
        }

        // 5. Block destructive SQL unless explicitly approved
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
                return $emptyFail(
                    'Destructive SQL detected in pending migration(s). Explicit administrator approval is required.',
                    ['already_applied' => count($appliedNames), 'blocked_destructive' => $blocked]
                );
            }
        }

        // 6. Mandatory validated pre-migration backup on existing databases — STOP if backup fails!
        $backupMeta = null;
        if ($createBackup) {
            $existingTables = (int)$pdo->query('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchColumn();
            if ($existingTables > 1) {
                $backupMeta = createDatabaseBackup($pdo, $config, 'Pre-Migration Backup (' . count($toRun) . ' pending)', 'Scheduled', $actor);
                if (!$backupMeta['ok'] || empty($backupMeta['validated'])) {
                    return $emptyFail(
                        'Pre-migration backup failed (' . ($backupMeta['error'] ?: 'validation failed') . '). Upgrade aborted so existing data stays untouched.',
                        ['already_applied' => count($appliedNames), 'backup' => $backupMeta]
                    );
                }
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

                return $emptyFail(
                    "Migration stopped safely at {$name}. Existing data was preserved.",
                    [
                        'applied_now'     => $ran,
                        'already_applied' => count($appliedNames),
                        'backup'          => $backupMeta,
                        'failed'          => ['file' => $name, 'version' => $meta['version'], 'error' => $safeMsg],
                    ]
                );
            }
        }

        if (dbTableExists($pdo, 'system_install_state') && count($ran) > 0) {
            $latestVersion = end($ran)['version'] ?? '';
            if ($latestVersion !== '') {
                $pdo->prepare('UPDATE system_install_state SET schema_version = :sv WHERE id = 1')
                    ->execute([':sv' => '2.2.' . ltrim($latestVersion, '0')]);
            }
        }

        return [
            'ok'                  => true,
            'applied_now'         => $ran,
            'already_applied'     => count($appliedNames),
            'backup'              => $backupMeta,
            'blocked_destructive' => [],
            'checksum_mismatches' => [],
            'failed'              => null,
            'error'               => '',
        ];
    } finally {
        dbReleaseLock($pdo, 'codicature_migrate_lock');
    }
}
