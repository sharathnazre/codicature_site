<?php
declare(strict_types=1);

/**
 * Pure PHP .env & Runtime Environment Loader (zero Composer/Node dependency).
 * Compatible with Hostinger Business shared hosting (Apache/LiteSpeed + PHP 8.1/8.2+)
 * and containerized environments (Google AI Studio / Cloud Run / CLI).
 *
 * Resolution order for envValue($key, $default):
 *   1. $_ENV[$key]    (non-empty string)
 *   2. $_SERVER[$key] (non-empty string — Apache/LiteSpeed FastCGI SetEnv/PassEnv)
 *   3. getenv($key)   (non-empty string — OS / container environment)
 *   4. Default value  (only when unset or empty in all sources)
 *
 * .env file search order (first readable file wins; NEVER overwrites real OS env vars):
 *   1. dirname(__DIR__, 2) . '/.env'  (outside public_html — RECOMMENDED for Hostinger)
 *   2. dirname(__DIR__) . '/.env'     (inside public_html — blocked by .htaccess)
 *   3. __DIR__ . '/.env'              (inside /api/ — blocked by /api/.htaccess)
 */

function &envLoaderMeta(): array
{
    static $meta = [
        'loaded'        => false,
        'file_found'    => false,
        'file_location' => 'none', // outside_public_html | public_html | api | none
        'keys_from_file'=> [],
    ];
    return $meta;
}

function loadEnvFile(): void
{
    $meta =& envLoaderMeta();
    if ($meta['loaded']) {
        return;
    }
    $meta['loaded'] = true;

    $candidates = [
        'outside_public_html' => dirname(__DIR__, 2) . '/.env',
        'public_html'         => dirname(__DIR__) . '/.env',
        'api'                 => __DIR__ . '/.env',
    ];

    foreach ($candidates as $locationLabel => $path) {
        if (!is_file($path) || !is_readable($path)) {
            continue;
        }
        $lines = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            continue;
        }
        $meta['file_found'] = true;
        $meta['file_location'] = $locationLabel;

        foreach ($lines as $rawLine) {
            $line = trim($rawLine);
            if ($line === '' || str_starts_with($line, '#')) {
                continue;
            }
            if (str_starts_with($line, 'export ')) {
                $line = trim(substr($line, 7));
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
            if ((str_starts_with($val, '"') && str_ends_with($val, '"') && strlen($val) >= 2) ||
                (str_starts_with($val, "'") && str_ends_with($val, "'") && strlen($val) >= 2)) {
                $val = substr($val, 1, -1);
            }
            // Real OS / server environment variables always take precedence over .env file
            $existingEnv = $_ENV[$key] ?? null;
            $existingSrv = $_SERVER[$key] ?? null;
            $existingGet = getenv($key);
            $alreadySet = (is_string($existingEnv) && $existingEnv !== '')
                || (is_string($existingSrv) && $existingSrv !== '')
                || (is_string($existingGet) && $existingGet !== '');

            if (!$alreadySet) {
                @putenv("{$key}={$val}");
                $_ENV[$key] = $val;
                $_SERVER[$key] = $val;
                $meta['keys_from_file'][$key] = true;
            }
        }
        break;
    }
}

/**
 * Retrieve a server-side environment variable across $_ENV, $_SERVER, getenv(), and .env.
 * Configured non-empty values always take precedence over $default.
 */
function envValue(string $key, string $default = ''): string
{
    loadEnvFile();

    if (isset($_ENV[$key]) && is_scalar($_ENV[$key])) {
        $v = trim((string)$_ENV[$key]);
        if ($v !== '') {
            return $v;
        }
    }
    if (isset($_SERVER[$key]) && is_scalar($_SERVER[$key])) {
        $v = trim((string)$_SERVER[$key]);
        if ($v !== '') {
            return $v;
        }
    }
    $g = getenv($key);
    if ($g !== false && trim((string)$g) !== '') {
        return trim((string)$g);
    }

    return $default;
}

/**
 * Report which source provided a variable WITHOUT returning the value itself.
 */
function envSource(string $key): string
{
    loadEnvFile();
    $meta =& envLoaderMeta();
    $val = envValue($key, '');
    if ($val === '') {
        return 'unset';
    }
    if (!empty($meta['keys_from_file'][$key])) {
        return 'env_file_' . $meta['file_location'];
    }
    if (isset($_ENV[$key]) && trim((string)$_ENV[$key]) !== '') {
        return 'runtime_env';
    }
    if (isset($_SERVER[$key]) && trim((string)$_SERVER[$key]) !== '') {
        return 'runtime_server';
    }
    if (getenv($key) !== false && trim((string)getenv($key)) !== '') {
        return 'runtime_getenv';
    }
    return 'configured';
}

/**
 * Mask sensitive values safely for administrator diagnostics (never leaks secret).
 */
function maskValue(string $val, int $visibleStart = 2, int $visibleEnd = 2): string
{
    $len = strlen($val);
    if ($len === 0) {
        return '';
    }
    if ($len <= $visibleStart + $visibleEnd) {
        return str_repeat('*', $len);
    }
    return substr($val, 0, $visibleStart) . str_repeat('*', max(3, min(8, $len - $visibleStart - $visibleEnd))) . substr($val, -$visibleEnd);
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
    $host = preg_replace('/[^a-zA-Z0-9.\-:]/', '', (string)($_SERVER['HTTP_HOST'] ?? ''));
    if ($host === '') {
        return '';
    }
    return "{$proto}://{$host}";
}
