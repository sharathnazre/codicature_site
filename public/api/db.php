<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

function getDb(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = require __DIR__ . '/config.php';
    $db = $config['db'];
    if ($db['name'] === '' || $db['user'] === '') {
        throw new RuntimeException('Database environment variables (DB_NAME, DB_USER) are not configured.');
    }

    $tz = $config['timezone'] ?? 'Asia/Kolkata';
    @date_default_timezone_set($tz);

    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $db['host'],
        $db['port'],
        $db['name'],
        $db['charset']
    );

    $pdo = new PDO($dsn, $db['user'], $db['pass'], [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);

    // Align MySQL session timezone with Asia/Kolkata (+05:30)
    $pdo->exec("SET time_zone = '+05:30'");
    $pdo->exec('SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci');

    return $pdo;
}
