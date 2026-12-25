<?php
declare(strict_types=1);

/**
 * Pure PHP .env loader (zero Composer/Node dependency, Hostinger Business compatible).
 * Search order (first match wins):
 *   1. Two levels above /api/  (outside public_html — recommended for production!)
 *   2. One level above /api/   (inside public_html, blocked by .htaccess)
 *   3. Inside /api/.env        (fallback, blocked by /api/.htaccess)
 */

function loadEnvFile(): void
{
    static $loaded = false;
    if ($loaded) {
        return;
    }
    $loaded = true;

    $candidates = [
        dirname(__DIR__, 2) . '/.env',
        dirname(__DIR__) . '/.env',
        __DIR__ . '/.env',
    ];

    foreach ($candidates as $path) {
        if (!is_file($path) || !is_readable($path)) {
            continue;
        }
        $lines = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            continue;
        }
        foreach ($lines as $rawLine) {
            $line = trim($rawLine);
            if ($line === '' || str_starts_with($line, '#')) {
                continue;
            }
            $eqPos = strpos($line, '=');
            if ($eqPos === false) {
                continue;
            }
            $key = trim(substr($line, 0, $eqPos));
            $val = trim(substr($line, $eqPos + 1));
            if ($key === '' || !preg_match('/^[A-Z0-9_]+$/i', $key)) {
                continue;
            }
            if ((str_starts_with($val, '"') && str_ends_with($val, '"')) ||
                (str_starts_with($val, "'") && str_ends_with($val, "'"))) {
                $val = substr($val, 1, -1);
            }
            if (getenv($key) === false && !isset($_ENV[$key])) {
                putenv("{$key}={$val}");
                $_ENV[$key] = $val;
            }
        }
        break;
    }
}

function envValue(string $key, string $default = ''): string
{
    loadEnvFile();
    $v = $_ENV[$key] ?? getenv($key);
    if ($v === false || $v === null || $v === '') {
        return $default;
    }
    return (string)$v;
}

/**
 * Derive current base URL dynamically without hardcoded domains.
 * Works identically on staging.codicature.com, codicature.com, or localhost.
 */
function resolveAppUrl(): string
{
    $configured = rtrim(envValue('APP_URL'), '/');
    if ($configured !== '') {
        return $configured;
    }
    $proto = 'http';
    if ((!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
        (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')) {
        $proto = 'https';
    }
    $host = $_SERVER['HTTP_HOST'] ?? '';
    $host = preg_replace('/[^a-zA-Z0-9.\-:]/', '', (string)$host);
    if ($host === '') {
        return 'https://localhost';
    }
    return "{$proto}://{$host}";
}
