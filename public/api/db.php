<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * Create and cache a secure PDO MySQL connection using server-side .env values only.
 * Supports both Hostinger local MySQL (localhost / optional DB_SOCKET) and remote TCP hosts.
 * Never logs or exposes credentials in exceptions or HTTP responses.
 */
function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = require __DIR__ . '/config.php';
    $db = $config['db'];
    $engine = strtolower((string)($db['engine'] ?? 'mysql'));
    if (!in_array($engine, ['mysql', 'mariadb'], true)) {
        throw new RuntimeException('Unsupported DB_ENGINE configured. Expected mysql.');
    }

    if ($db['host'] === '' || $db['name'] === '' || $db['user'] === '') {
        throw new RuntimeException('Database environment variables (DB_HOST, DB_NAME, DB_USER) are not configured.');
    }

    $tz = $config['timezone'] ?? 'Asia/Kolkata';
    @date_default_timezone_set($tz);

    $charset = preg_replace('/[^a-zA-Z0-9_]/', '', (string)($db['charset'] ?? 'utf8mb4')) ?: 'utf8mb4';
    $port = max(1, min(65535, (int)($db['port'] ?? 3306)));
    $socket = trim(envValue('DB_SOCKET', ''));

    if ($socket !== '' && strtolower((string)$db['host']) === 'localhost' && file_exists($socket)) {
        $dsn = sprintf('mysql:unix_socket=%s;dbname=%s;charset=%s', $socket, $db['name'], $charset);
    } else {
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $db['host'], $port, $db['name'], $charset);
    }

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 10,
    ];

    $pdo = new PDO($dsn, $db['user'], $db['pass'], $options);

    // Align MySQL session timezone with Asia/Kolkata (+05:30) and enforce utf8mb4
    $pdo->exec("SET time_zone = '+05:30'");
    $pdo->exec('SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci');

    return $pdo;
}

/**
 * Acquire a MySQL named advisory lock to prevent concurrent installs/migrations.
 */
function dbAcquireLock(PDO $pdo, string $lockName, int $timeoutSeconds = 20): bool
{
    $stmt = $pdo->prepare('SELECT GET_LOCK(:name, :timeout)');
    $stmt->execute([
        ':name'    => substr($lockName, 0, 64),
        ':timeout' => max(1, min(120, $timeoutSeconds)),
    ]);
    return (int)$stmt->fetchColumn() === 1;
}

/**
 * Release a previously acquired MySQL advisory lock safely.
 */
function dbReleaseLock(PDO $pdo, string $lockName): void
{
    try {
        $stmt = $pdo->prepare('SELECT RELEASE_LOCK(:name)');
        $stmt->execute([':name' => substr($lockName, 0, 64)]);
    } catch (Throwable $ignored) {
        // Ignore cleanup errors on closing connection
    }
}

/**
 * Check whether a table exists in the currently selected database.
 */
function dbTableExists(PDO $pdo, string $tableName): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.tables
         WHERE table_schema = DATABASE() AND table_name = :tbl'
    );
    $stmt->execute([':tbl' => $tableName]);
    return (int)$stmt->fetchColumn() > 0;
}

/**
 * Check whether a column exists on a table in the current database.
 */
function dbColumnExists(PDO $pdo, string $tableName, string $columnName): bool
{
    $stmt = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.columns
         WHERE table_schema = DATABASE() AND table_name = :tbl AND column_name = :col'
    );
    $stmt->execute([':tbl' => $tableName, ':col' => $columnName]);
    return (int)$stmt->fetchColumn() > 0;
}

/**
 * Verify MySQL user privileges required for automatic install & migrations.
 * Returns boolean capability flags without exposing grants text or usernames.
 *
 * @return array{checked:bool, has_all_required:bool, capabilities:array<string,bool>, missing:string[]}
 */
function dbCheckPrivileges(PDO $pdo): array
{
    $required = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'INDEX', 'REFERENCES'];
    $caps = [];
    foreach ($required as $p) {
        $caps[$p] = false;
    }

    try {
        $grants = $pdo->query('SHOW GRANTS FOR CURRENT_USER()')->fetchAll(PDO::FETCH_COLUMN);
        $joined = strtoupper(implode("\n", array_map('strval', $grants)));
        if (str_contains($joined, 'ALL PRIVILEGES')) {
            foreach ($required as $p) {
                $caps[$p] = true;
            }
        } else {
            foreach ($required as $p) {
                if (preg_match('/\b' . preg_quote($p, '/') . '\b/', $joined) === 1) {
                    $caps[$p] = true;
                }
            }
        }
        $missing = array_values(array_keys(array_filter($caps, fn($v) => !$v)));
        return [
            'checked'          => true,
            'has_all_required' => count($missing) === 0,
            'capabilities'     => $caps,
            'missing'          => $missing,
        ];
    } catch (Throwable $ignored) {
        return [
            'checked'          => false,
            'has_all_required' => false,
            'capabilities'     => $caps,
            'missing'          => [],
        ];
    }
}

/**
 * Classify PDO/MySQL errors into safe, user-facing diagnostics without leaking secrets.
 *
 * @return array{code:string, message:string}
 */
function classifyDatabaseError(Throwable $e): array
{
    $code = (int)$e->getCode();
    $msg = strtolower($e->getMessage());

    if (str_contains($msg, 'unsupported db_engine')) {
        return ['code' => 'unsupported_engine', 'message' => 'DB_ENGINE must be set to mysql.'];
    }
    if (str_contains($msg, 'not configured')) {
        return ['code' => 'env_missing', 'message' => 'Database environment variables (DB_HOST, DB_NAME, DB_USER) are missing in server .env.'];
    }
    if ($code === 1045 || str_contains($msg, 'access denied')) {
        return ['code' => 'auth_failed', 'message' => 'MySQL rejected the configured username or password. Verify .env credentials in Hostinger hPanel.'];
    }
    if ($code === 1049 || str_contains($msg, 'unknown database')) {
        return ['code' => 'database_missing', 'message' => 'Configured MySQL database does not exist. Verify DB_NAME in server .env.'];
    }
    if ($code === 2002 || $code === 2003 || $code === 2005 || str_contains($msg, 'getaddrinfo') || str_contains($msg, 'connection refused') || str_contains($msg, 'timed out')) {
        return ['code' => 'host_unreachable', 'message' => 'Unable to reach the MySQL host/port. Confirm Hostinger DB host/port and firewall access.'];
    }
    return ['code' => 'connection_error', 'message' => 'Unable to establish a MySQL connection. Check server error logs.'];
}

/**
 * Parse SQL text into individual statements safely (handles line/block comments and quoted strings).
 *
 * @return string[]
 */
function splitSqlStatements(string $sql): array
{
    // Strip /* ... */ block comments (preserving MySQL conditional /*! ... */ comments)
    $sql = preg_replace('/\/\*(?!\!).*?\*\//s', '', $sql) ?? $sql;

    $lines = preg_split("/\r\n|\n|\r/", $sql) ?: [];
    $cleaned = '';
    foreach ($lines as $line) {
        $trimmed = ltrim($line);
        if (str_starts_with($trimmed, '--') || str_starts_with($trimmed, '#')) {
            continue;
        }
        $cleaned .= $line . "\n";
    }

    $statements = [];
    $buffer = '';
    $inSingle = false;
    $inDouble = false;
    $inBacktick = false;
    $len = strlen($cleaned);

    for ($i = 0; $i < $len; $i++) {
        $ch = $cleaned[$i];
        $prev = $i > 0 ? $cleaned[$i - 1] : '';

        if ($ch === "'" && !$inDouble && !$inBacktick && $prev !== '\\') {
            $inSingle = !$inSingle;
        } elseif ($ch === '"' && !$inSingle && !$inBacktick && $prev !== '\\') {
            $inDouble = !$inDouble;
        } elseif ($ch === '`' && !$inSingle && !$inDouble) {
            $inBacktick = !$inBacktick;
        }

        if ($ch === ';' && !$inSingle && !$inDouble && !$inBacktick) {
            $stmt = trim($buffer);
            if ($stmt !== '') {
                $statements[] = $stmt;
            }
            $buffer = '';
        } else {
            $buffer .= $ch;
        }
    }

    $tail = trim($buffer);
    if ($tail !== '') {
        $statements[] = $tail;
    }

    return $statements;
}

/**
 * Detect potentially destructive SQL statements that require explicit administrator approval.
 *
 * @return string[]
 */
function detectDestructiveSql(string $sql): array
{
    $hits = [];
    $statements = splitSqlStatements($sql);
    $patterns = [
        'DROP TABLE'    => '/^\s*DROP\s+(TEMPORARY\s+)?TABLE\b/i',
        'DROP DATABASE' => '/^\s*DROP\s+(DATABASE|SCHEMA)\b/i',
        'TRUNCATE'      => '/^\s*TRUNCATE\b/i',
        'DELETE FROM'   => '/^\s*DELETE\s+FROM\b/i',
        'DROP COLUMN'   => '/\bALTER\s+TABLE\b.*\bDROP\s+(COLUMN\s+)?`/is',
    ];
    foreach ($statements as $stmt) {
        foreach ($patterns as $label => $regex) {
            if (preg_match($regex, $stmt) === 1 && !in_array($label, $hits, true)) {
                $hits[] = $label;
            }
        }
    }
    return $hits;
}

/**
 * Execute a SQL file statement-by-statement safely.
 */
function executeSqlStatements(PDO $pdo, string $sql): int
{
    $statements = splitSqlStatements($sql);
    $executed = 0;
    foreach ($statements as $stmt) {
        $pdo->exec($stmt);
        $executed++;
    }
    return $executed;
}
