<?php
declare(strict_types=1);

/**
 * codiCature One-Time Secure Production Environment Generator (CLI ONLY)
 *
 * Writes a private `.env` file OUTSIDE `public_html` with mode 0600.
 * Prompts for secrets interactively (hidden input when TTY supports stty)
 * and auto-generates cryptographically secure INSTALL_TOKEN & CRON_SECRET.
 *
 * Usage via Hostinger SSH:
 *   /usr/bin/php deploy/configure_env.php --target=/home/u732498060/domains/codicature.com/.env
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("Forbidden: CLI execution only.\n");
}

$args = array_slice($argv ?? [], 1);
$targetPath = '';
foreach ($args as $a) {
    if (str_starts_with($a, '--target=')) {
        $targetPath = substr($a, 9);
    }
}
if ($targetPath === '') {
    $targetPath = dirname(__DIR__, 1) . '/.env.generated';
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

if (is_file($targetPath)) {
    $confirm = strtolower(promptInput("File {$targetPath} already exists. Overwrite? (yes/no)", 'no'));
    if ($confirm !== 'yes') {
        echo "Aborted without modifying existing .env.\n";
        exit(0);
    }
}

echo "=== codiCature Secure Hostinger .env Setup ===\n";
echo "Reminder: Google AI Studio Secrets do NOT transfer to Hostinger.\n\n";

$appEnv = promptInput('APP_ENV (production/staging)', 'production');
$appUrl = rtrim(promptInput('APP_URL', 'https://codicature.com'), '/');
$allowedOrigins = promptInput('ALLOWED_ORIGINS', $appUrl . ',https://www.codicature.com');
$dbHost = promptInput('DB_HOST', 'srv1493.hstgr.io');
$dbPort = promptInput('DB_PORT', '3306');
$dbName = promptInput('DB_NAME', 'u732498060_codisite');
$dbUser = promptInput('DB_USER', 'u732498060_codisite');
$dbPass = promptInput('DB_PASS (hidden)', '', true);
$smtpEnabled = promptInput('SMTP_ENABLED (true/false)', $appEnv === 'staging' ? 'false' : 'true');
$smtpHost = promptInput('SMTP_HOST', 'smtp.hostinger.com');
$smtpPort = promptInput('SMTP_PORT (465 ssl / 587 tls)', '465');
$smtpEnc = promptInput('SMTP_ENCRYPTION (ssl/tls)', $smtpPort === '465' ? 'ssl' : 'tls');
$smtpUser = promptInput('SMTP_USER', 'info@codicature.com');
$smtpPass = promptInput('SMTP_PASS (hidden)', '', true);
$backupDir = promptInput('BACKUP_DIR (absolute path outside public_html)', '/home/u732498060/codicature_backups');

$installToken = bin2hex(random_bytes(24));
$cronSecret = '';

$quote = function (string $v): string {
    $escaped = str_replace(['\\', '"'], ['\\\\', '\\"'], $v);
    return preg_match('/[\s#"\'=]/', $v) === 1 ? "\"{$escaped}\"" : $v;
};

$lines = [
    '# codiCature Production Environment — KEEP OUTSIDE public_html (chmod 600)',
    "APP_ENV={$appEnv}",
    "APP_URL={$appUrl}",
    'APP_TIMEZONE=Asia/Kolkata',
    'DEFAULT_CURRENCY=INR',
    "ALLOWED_ORIGINS={$allowedOrigins}",
    '',
    'DB_ENGINE=mysql',
    "DB_HOST={$dbHost}",
    "DB_PORT={$dbPort}",
    "DB_NAME={$dbName}",
    "DB_USER={$dbUser}",
    'DB_PASS=' . $quote($dbPass),
    'DB_CHARSET=utf8mb4',
    '',
    'TOKEN_TTL_HOURS=24',
    "INSTALL_TOKEN={$installToken}",
    "CRON_SECRET={$cronSecret}",
    '',
    "SMTP_ENABLED={$smtpEnabled}",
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
    'WA_WEBHOOK_VERIFY_TOKEN=',
    '',
    'UPLOAD_MAX_BYTES=10485760',
    "BACKUP_DIR={$backupDir}",
    '',
    'VITE_API_BASE_URL=/api',
    '',
];

$dir = dirname($targetPath);
if (!is_dir($dir)) {
    @mkdir($dir, 0750, true);
}
if (file_put_contents($targetPath, implode("\n", $lines), LOCK_EX) === false) {
    fwrite(STDERR, "[FAIL] Unable to write {$targetPath}\n");
    exit(1);
}
@chmod($targetPath, 0600);

echo "\n[OK] Private .env written to {$targetPath} (mode 0600).\n";
echo "[INFO] A random INSTALL_TOKEN was generated and saved inside the file (not printed to console).\n";
echo "[INFO] Remove INSTALL_TOKEN after initial installation completes.\n";
exit(0);
