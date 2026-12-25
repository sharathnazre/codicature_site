<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * Create and cache a secure PDO MySQL connection using server-side .env values only.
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
    if ($db['host'] === '' || $db['name'] === '' || $db['user'] === '') {
        throw new RuntimeException('Database environment variables (DB_HOST, DB_NAME, DB_USER) are not configured.');
    }

    $tz = $config['timezone'] ?? 'Asia/Kolkata';
    @date_default_timezone_set($tz);

    $charset = preg_replace('/[^a-zA-Z0-9_]/', '', (string)($db['charset'] ?? 'utf8mb4')) ?: 'utf8mb4';
    $port = max(1, min(65535, (int)($db['port'] ?? 3306)));

    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $db['host'],
        $port,
        $db['name'],
        $charset
    );

    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 8,
    ];

    $pdo = new PDO($dsn, $db['user'], $db['pass'], $options);

    // Align MySQL session timezone with Asia/Kolkata (+05:30) and enforce utf8mb4
    $pdo->exec("SET time_zone = '+05:30'");
    $pdo->exec('SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci');

    return $pdo;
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
 * Execute a SQL file statement-by-statement safely (handles comments and quoted strings).
 */
function executeSqlStatements(PDO $pdo, string $sql): int
{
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

    $executed = 0;
    foreach ($statements as $stmt) {
        $pdo->exec($stmt);
        $executed++;
    }
    return $executed;
}
