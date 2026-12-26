<?php
declare(strict_types=1);

/**
 * Centralized PDO MySQL Connection Helper (/api/db.php)
 * Reads configuration exclusively from config.php (never hardcoded credentials).
 * Supports both TCP and Unix socket connections, verifies PDO/pdo_mysql availability,
 * and never leaks credentials or raw DSNs in exceptions or HTTP responses.
 */

/**
 * Load centralized configuration once per request.
 */
function getAppConfig(): array
{
    static $config = null;
    if (!is_array($config)) {
        $config = require __DIR__ . '/config.php';
    }
    return $config;
}

/**
 * Create a consistent PDO connection from a normalized DB config array.
 * Supports both Unix socket and TCP host/port connections.
 *
 * @param array{engine?:string, host?:string, port?:int, socket?:string, name?:string, user?:string, pass?:string, charset?:string} $db
 * @return array{pdo:PDO, mode:string}
 */
function createPdoConnection(array $db): array
{
    if (!extension_loaded('pdo')) {
        throw new RuntimeException('Required PHP extension missing: pdo.');
    }
    if (!extension_loaded('pdo_mysql')) {
        throw new RuntimeException('Required PHP extension missing: pdo_mysql.');
    }

    $engine = strtolower((string)($db['engine'] ?? 'mysql'));
    if (!in_array($engine, ['mysql', 'mariadb'], true)) {
        throw new RuntimeException('Unsupported DB_ENGINE configured. Expected mysql.');
    }

    $host = trim((string)($db['host'] ?? ''));
    $port = max(1, min(65535, (int)($db['port'] ?? 3306)));
    $socket = trim((string)($db['socket'] ?? ''));
    $name = trim((string)($db['name'] ?? ''));
    $user = trim((string)($db['user'] ?? ''));
    $pass = (string)($db['pass'] ?? '');
    $charset = preg_replace('/[^a-zA-Z0-9_]/', '', (string)($db['charset'] ?? 'utf8mb4')) ?: 'utf8mb4';

    if ($name === '' || $user === '' || ($host === '' && $socket === '')) {
        throw new RuntimeException('Database environment variables (DB_HOST, DB_NAME, DB_USER) are not configured.');
    }

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 10,
    ];

    // Prefer explicit Unix socket when configured and available on disk
    $useSocket = $socket !== '' && @file_exists($socket);
    if ($useSocket) {
        $dsn = sprintf('mysql:unix_socket=%s;dbname=%s;charset=%s', $socket, $name, $charset);
        $mode = 'unix_socket';
    } else {
        if ($host === '') {
            throw new RuntimeException('Database host is not configured and configured DB_SOCKET is unavailable.');
        }
        $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $host, $port, $name, $charset);
        $mode = 'tcp';
    }

    $pdo = new PDO($dsn, $user, $pass, $options);

    // Align MySQL session timezone with Asia/Kolkata (+05:30) and enforce utf8mb4
    $pdo->exec("SET time_zone = '+05:30'");
    $pdo->exec('SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci');

    return ['pdo' => $pdo, 'mode' => $mode];
}

/**
 * Create and cache the active PDO MySQL connection using config.php only.
 */
function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = getAppConfig();
    $tz = (string)($config['timezone'] ?? 'Asia/Kolkata');
    @date_default_timezone_set($tz);

    $conn = createPdoConnection($config['db'] ?? []);
    $pdo = $conn['pdo'];
    dbLastConnectionMode($conn['mode']);
    return $pdo;
}

/**
 * Store or retrieve the transport mode used by getDb() ('tcp' | 'unix_socket' | null).
 */
function dbLastConnectionMode(?string $set = null): ?string
{
    static $mode = null;
    if ($set !== null) {
        $mode = $set;
    }
    return $mode;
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
 * Classify PDO/MySQL/PHP errors into safe, user-facing diagnostics without leaking secrets.
 *
 * @return array{code:string, status:string, message:string}
 */
function classifyDatabaseError(Throwable $e): array
{
    $code = (int)$e->getCode();
    $sqlState = ($e instanceof PDOException && isset($e->errorInfo[0])) ? (string)$e->errorInfo[0] : '';
    $driverCode = ($e instanceof PDOException && isset($e->errorInfo[1])) ? (int)$e->errorInfo[1] : $code;
    $msg = strtolower($e->getMessage());

    if (str_contains($msg, 'extension missing: pdo_mysql')) {
        return ['code' => 'pdo_mysql_missing', 'status' => 'extension_missing', 'message' => 'PHP extension pdo_mysql is not enabled. Enable it in Hostinger hPanel -> PHP Configuration.'];
    }
    if (str_contains($msg, 'extension missing: pdo')) {
        return ['code' => 'pdo_missing', 'status' => 'extension_missing', 'message' => 'PHP PDO extension is not enabled. Enable it in Hostinger hPanel -> PHP Configuration.'];
    }
    if (str_contains($msg, 'unsupported db_engine')) {
        return ['code' => 'unsupported_engine', 'status' => 'config_error', 'message' => 'DB_ENGINE must be set to mysql.'];
    }
    if (str_contains($msg, 'socket is unavailable')) {
        return ['code' => 'socket_error', 'status' => 'socket_error', 'message' => 'Configured DB_SOCKET path does not exist or is unreadable. Clear DB_SOCKET to use TCP or verify the Hostinger socket path.'];
    }
    if (str_contains($msg, 'not configured')) {
        return ['code' => 'env_missing', 'status' => 'env_missing', 'message' => 'Database environment variables (DB_HOST, DB_NAME, DB_USER) are missing or incomplete in server .env.'];
    }
    if ($driverCode === 1045 || $sqlState === '28000' || str_contains($msg, 'access denied for user')) {
        return ['code' => 'auth_failed', 'status' => 'auth_failed', 'message' => 'MySQL authentication failed. Verify DB_USER and DB_PASS in your private .env file.'];
    }
    if ($driverCode === 1044 || $driverCode === 1142 || $driverCode === 1143) {
        return ['code' => 'permission_denied', 'status' => 'permission_denied', 'message' => 'MySQL user lacks required privileges for this database.'];
    }
    if ($driverCode === 1049 || str_contains($msg, 'unknown database')) {
        return ['code' => 'database_missing', 'status' => 'connection_failed', 'message' => 'Configured MySQL database does not exist. Verify DB_NAME in your private .env file.'];
    }
    if (str_contains($msg, 'no such file or directory') && ($driverCode === 2002 || str_contains($msg, 'unix_socket'))) {
        return ['code' => 'socket_error', 'status' => 'socket_error', 'message' => 'MySQL Unix socket file was not found. Use DB_HOST=localhost or DB_HOST=srv1493.hstgr.io with TCP port 3306.'];
    }
    if ($driverCode === 2006 || str_contains($msg, 'timed out') || str_contains($msg, 'timeout')) {
        return ['code' => 'connection_timeout', 'status' => 'connection_timeout', 'message' => 'MySQL connection timed out. Confirm Hostinger allows connections to the configured DB_HOST and DB_PORT.'];
    }
    if (
        in_array($driverCode, [2002, 2003, 2005], true) ||
        str_contains($msg, 'getaddrinfo') ||
        str_contains($msg, 'connection refused')
    ) {
        return ['code' => 'host_unreachable', 'status' => 'host_unreachable', 'message' => 'Unable to reach the configured MySQL hostname/port. Confirm DB_HOST (localhost or srv1493.hstgr.io) and DB_PORT (3306) in your private .env file.'];
    }
    return ['code' => 'connection_error', 'status' => 'connection_failed', 'message' => 'Unable to establish a MySQL connection. Check Hostinger PHP error logs.'];
}

/**
 * Parse SQL text into individual statements safely (handles line/block comments and quoted strings).
 *
 * @return string[]
 */
function splitSqlStatements(string $sql): array
{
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
