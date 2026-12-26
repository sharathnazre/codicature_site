<?php
declare(strict_types=1);

/**
 * Pure PHP .env & Runtime Environment Loader (zero Composer/Node dependency).
 * Compatible with Hostinger Business shared hosting (Apache/LiteSpeed + PHP 8.1/8.2+)
 * and containerized environments (CLI / cloud).
 *
 * Hostinger document-root resolution:
 *   - Compiled production deploy:  <home>/public_html/api/env.php        -> public_root = <home>/public_html
 *   - Raw source repo deploy:      <home>/public_html/public/api/env.php -> public_root = <home>/public_html
 *   - Always keeps private .env, backups, and private docs OUTSIDE the real public_html directory.
 *
 * Resolution order for envValue($key, $default):
 *   1. $_ENV[$key]    (non-empty string)
 *   2. $_SERVER[$key] (non-empty string — Apache/LiteSpeed FastCGI SetEnv/PassEnv)
 *   3. getenv($key)   (non-empty string — OS / container environment)
 *   4. Default value  (only when unset or empty in all sources)
 */

/**
 * Resolve the real web-accessible document root (public_html) and its private parent directory.
 * Works identically when served from /api/ or /public/api/ on Hostinger.
 *
 * @return array{api_dir:string, public_root:string, private_root:string, is_nested_public:bool}
 */
function resolveHostingRoots(): array
{
    static $roots = null;
    if (is_array($roots)) {
        return $roots;
    }

    $apiDir = realpath(__DIR__) ?: __DIR__;
    $normApi = rtrim(str_replace('\\', '/', $apiDir), '/');
    $isNestedPublic = str_ends_with($normApi, '/public/api');

    // Candidate derived from script location
    $derivedPublic = $isNestedPublic ? dirname($apiDir, 2) : dirname($apiDir);
    $realDerivedPublic = realpath($derivedPublic) ?: $derivedPublic;

    // Cross-check Apache/LiteSpeed DOCUMENT_ROOT when it clearly encloses this script
    $docRootRaw = isset($_SERVER['DOCUMENT_ROOT']) ? trim((string)$_SERVER['DOCUMENT_ROOT']) : '';
    $realDocRoot = ($docRootRaw !== '' && is_dir($docRootRaw)) ? (realpath($docRootRaw) ?: $docRootRaw) : '';
    $normDocRoot = $realDocRoot !== '' ? rtrim(str_replace('\\', '/', $realDocRoot), '/') . '/' : '';
    $normApiPrefix = $normApi . '/';

    if ($realDocRoot !== '' && str_starts_with($normApiPrefix, $normDocRoot)) {
        $publicRoot = rtrim($realDocRoot, '/\\');
    } else {
        $publicRoot = rtrim($realDerivedPublic, '/\\');
    }

    $privateRoot = rtrim(dirname($publicRoot), '/\\');

    $roots = [
        'api_dir'          => $apiDir,
        'public_root'      => $publicRoot,
        'private_root'     => $privateRoot,
        'is_nested_public' => $isNestedPublic,
    ];
    return $roots;
}

/**
 * Verify that a given filesystem path is strictly outside the real public_html directory.
 */
function isPathOutsidePublicRoot(string $path): bool
{
    $trimmed = trim($path);
    if ($trimmed === '') {
        return false;
    }
    $isAbs = str_starts_with($trimmed, '/') || preg_match('/^[A-Za-z]:[\\\\\/]/', $trimmed) === 1;
    if (!$isAbs) {
        return false;
    }
    $roots = resolveHostingRoots();
    $normPub = rtrim(str_replace('\\', '/', realpath($roots['public_root']) ?: $roots['public_root']), '/') . '/';
    $target = realpath($trimmed) ?: $trimmed;
    $normTarget = rtrim(str_replace('\\', '/', $target), '/') . '/';
    return !str_starts_with($normTarget, $normPub);
}

function &envLoaderMeta(): array
{
    static $meta = [
        'loaded'         => false,
        'file_found'     => false,
        'file_location'  => 'none', // outside_public_html | public_html | nested_public | api | none
        'file_path'      => '',
        'keys_from_file' => [],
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

    $roots = resolveHostingRoots();
    $candidates = [
        'outside_public_html' => $roots['private_root'] . '/.env',
        'public_html'         => $roots['public_root'] . '/.env',
    ];
    if ($roots['is_nested_public']) {
        $candidates['nested_public'] = dirname($roots['api_dir']) . '/.env';
    }
    $candidates['api'] = $roots['api_dir'] . '/.env';

    foreach ($candidates as $locationLabel => $path) {
        if (!@is_file($path) || !@is_readable($path)) {
            continue;
        }
        $lines = @file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if (!is_array($lines)) {
            continue;
        }
        $meta['file_found'] = true;
        $meta['file_location'] = $locationLabel;
        $meta['file_path'] = $path;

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
                $val = str_replace(['\"', '\\\\'], ['"', '\\'], $val);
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
 * Safely quote a .env value so special characters never break parsing.
 */
function formatEnvValue(string $value): string
{
    $escaped = str_replace(['\\', '"', "\r", "\n"], ['\\\\', '\\"', '', ''], $value);
    if ($value === '' || preg_match('/[\s#"\'=$`]/', $value) === 1) {
        return '"' . $escaped . '"';
    }
    return $escaped;
}

/**
 * Atomically write a private .env file strictly outside the real public_html (chmod 0600).
 * Never echoes secrets or raw paths in HTTP responses.
 *
 * @param array<string,string> $pairs
 * @return array{ok:bool, location:string, error:string}
 */
function writePrivateEnvFile(array $pairs, string $targetPath = ''): array
{
    $roots = resolveHostingRoots();
    $resolvedTarget = $targetPath !== '' ? $targetPath : ($roots['private_root'] . '/.env');
    $targetDir = dirname($resolvedTarget);

    if (!isPathOutsidePublicRoot($targetDir)) {
        return ['ok' => false, 'location' => 'blocked_inside_public_html', 'error' => 'Refusing to write .env inside public_html.'];
    }

    $realDir = realpath($targetDir);
    if ($realDir === false) {
        @mkdir($targetDir, 0750, true);
        $realDir = realpath($targetDir);
    }
    if ($realDir === false) {
        return ['ok' => false, 'location' => 'none', 'error' => 'Private parent directory is not available for .env creation.'];
    }
    if (!isPathOutsidePublicRoot($realDir)) {
        return ['ok' => false, 'location' => 'blocked_inside_public_html', 'error' => 'Refusing to write .env inside public_html.'];
    }

    $lines = [
        '# codiCature Private Production Environment — KEEP OUTSIDE public_html (chmod 600)',
        '# Generated: ' . date('c'),
    ];
    foreach ($pairs as $k => $v) {
        if (!preg_match('/^[A-Z0-9_]+$/i', (string)$k)) {
            continue;
        }
        $lines[] = $k . '=' . formatEnvValue((string)$v);
    }
    $content = implode("\n", $lines) . "\n";

    $tmpPath = $realDir . '/.env.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmpPath, $content, LOCK_EX) === false) {
        return ['ok' => false, 'location' => 'outside_public_html', 'error' => 'Unable to write private .env file. Check parent directory permissions.'];
    }
    @chmod($tmpPath, 0600);
    if (!@rename($tmpPath, $resolvedTarget)) {
        @unlink($tmpPath);
        return ['ok' => false, 'location' => 'outside_public_html', 'error' => 'Unable to finalize private .env file.'];
    }
    @chmod($resolvedTarget, 0600);

    return ['ok' => true, 'location' => 'outside_public_html', 'error' => ''];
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
