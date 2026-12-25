<?php
declare(strict_types=1);

/**
 * codiCature One-Time Secure Production Environment Generator (CLI ONLY)
 *
 * Writes a private `.env` file strictly OUTSIDE `public_html` with mode 0600.
 * Never overwrites an existing `.env` file without explicit `--force` confirmation.
 * Defaults: TOKEN_TTL_HOURS=8, UPLOAD_MAX_BYTES=20971520, SMTP 465 SSL, WA disabled.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Forbidden: CLI execution only.\n");
}

$args = array_slice($argv ?? [], 1);
$targetPath = '';
$force = in_array('--force', $args, true);
foreach ($args as $a) {
    if (str_starts_with($a, '--target=')) {
        $targetPath = substr($a, 9);
    }
}
if ($targetPath === '') {
    $targetPath = dirname(__DIR__, 1) . '/.env.generated';
}

if (is_file($targetPath) && !$force) {
    fwrite(STDERR, "[ABORT] Existing .env found at {$targetPath}. Refusing to overwrite private configuration. Pass --force only if intentional.\n");
    exit(1);
}

function promptInput(string $label, string $default = '', bool $hidden = false): string
{
    $suffix = $default !== '' ? " [{$default}]" : '';
    echo "{$label}{$suffix}: ";
    if ($hidden && function_exists('shell_exec')) {
        @shell_exec('stty -echo');
    }
    $val = rtrim((string)fgets(STDIN), "\r\n");
    if ($hidden && function_exists('shell_exec')) {
        @shell_exec('stty echo');
        echo "\n";
    }
    return $val !== '' ? $val : $default;
}

echo "=== codiCature Secure Hostinger .env Setup ===\n";
echo "Reminder: Google AI Studio Secrets do NOT transfer to Hostinger.\n\n";

$appUrl = rtrim(promptInput('APP_URL', 'https://codicature.com'), '/');
$dbHost = promptInput('DB_HOST (localhost or srv1493.hstgr.io)', 'localhost');
$dbPort = promptInput('DB_PORT', '3306');
$dbName = promptInput('DB_NAME', 'u732498060_codisite');
$dbUser = promptInput('DB_USER', 'u732498060_codisite');
$dbPass = promptInput('DB_PASS (hidden)', '', true);
$smtpHost = promptInput('SMTP_HOST', 'smtp.hostinger.com');
$smtpPort = promptInput('SMTP_PORT', '465');
$smtpEnc = promptInput('SMTP_ENCRYPTION', $smtpPort === '465' ? 'ssl' : 'tls');
$smtpUser = promptInput('SMTP_USER', 'info@codicature.com');
$smtpPass = promptInput('SMTP_PASS (hidden, blank to configure later)', '', true);
$backupDir = promptInput('BACKUP_DIR (absolute path outside public_html)', '/home/u732498060/codicature_backups');

$appSecret = bin2hex(random_bytes(32));
$installToken = bin2hex(random_bytes(24));
$cronSecret = bin2hex(random_bytes(24));
$waVerify = bin2hex(random_bytes(20));

$quote = function (string $v): string {
    $escaped = str_replace(['\\', '"'], ['\\\\', '\\"'], $v);
    return preg_match('/[\s#"\'=$`]/', $v) === 1 ? "\"{$escaped}\"" : $v;
};

$lines = [
    '# codiCature Production Environment — KEEP OUTSIDE public_html (chmod 600)',
    'APP_ENV=production',
    "APP_URL={$appUrl}",
    "APP_SECRET={$appSecret}",
    'APP_TIMEZONE=Asia/Kolkata',
    'DEFAULT_CURRENCY=INR',
    "ALLOWED_ORIGINS={$appUrl},https://www.codicature.com",
    '',
    'DB_ENGINE=mysql',
    "DB_HOST={$dbHost}",
    "DB_PORT={$dbPort}",
    "DB_NAME={$dbName}",
    "DB_USER={$dbUser}",
    'DB_PASS=' . $quote($dbPass),
    'DB_CHARSET=utf8mb4',
    '',
    'TOKEN_TTL_HOURS=8',
    "INSTALL_TOKEN={$installToken}",
    "CRON_SECRET={$cronSecret}",
    '',
    'SMTP_ENABLED=true',
    "SMTP_HOST={$smtpHost}",
    "SMTP_PORT={$smtpPort}",
    "SMTP_ENCRYPTION={$smtpEnc}",
    "SMTP_USER={$smtpUser}",
    'SMTP_PASS=' . $quote($smtpPass),
    'SMTP_FROM_NAME=codiCature',
    "SMTP_FROM_EMAIL={$smtpUser}",
    '',
    'WA_ENABLED=false',
    'WA_BUSINESS_ACCOUNT_ID=',
    'WA_PHONE_NUMBER_ID=',
    'WA_TOKEN=',
    "WA_WEBHOOK_VERIFY_TOKEN={$waVerify}",
    '',
    'UPLOAD_MAX_BYTES=20971520',
    "BACKUP_DIR={$backupDir}",
    '',
    'VITE_API_BASE_URL=/api',
    '',
];

$dir = dirname($targetPath);
if (!is_dir($dir)) {
    @mkdir($dir, 0750, true);
}
$tmp = $targetPath . '.tmp.' . bin2hex(random_bytes(4));
if (file_put_contents($tmp, implode("\n", $lines), LOCK_EX) === false) {
    fwrite(STDERR, "[FAIL] Unable to write {$targetPath}\n");
    exit(1);
}
@chmod($tmp, 0600);
if (!rename($tmp, $targetPath)) {
    @unlink($tmp);
    fwrite(STDERR, "[FAIL] Unable to finalize {$targetPath}\n");
    exit(1);
}
@chmod($targetPath, 0600);

echo "\n[OK] Private .env written to {$targetPath} (mode 0600).\n";
echo "[INFO] Random APP_SECRET, INSTALL_TOKEN, CRON_SECRET, and WA_WEBHOOK_VERIFY_TOKEN were saved inside the file (not printed).\n";
exit(0);
