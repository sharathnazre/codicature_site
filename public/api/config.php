<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * codiCature Environment-Driven Configuration
 * Configure values in .env (recommended outside public_html).
 * Direct HTTP access to this file is blocked by /api/.htaccess.
 */

$appUrl = resolveAppUrl();
$rawOrigins = envValue('ALLOWED_ORIGINS', '');
$origins = [];
if ($rawOrigins !== '') {
    foreach (explode(',', $rawOrigins) as $o) {
        $clean = rtrim(trim($o), '/');
        if ($clean !== '') {
            $origins[] = $clean;
        }
    }
}
if (!in_array($appUrl, $origins, true)) {
    $origins[] = $appUrl;
}
$wwwVariant = preg_replace('#^(https?://)(?!www\.)#i', '$1www.', $appUrl);
if ($wwwVariant && $wwwVariant !== $appUrl && !in_array($wwwVariant, $origins, true)) {
    $origins[] = $wwwVariant;
}

return [
    'app_env'          => envValue('APP_ENV', 'production'),
    'app_url'          => $appUrl,
    'timezone'         => envValue('APP_TIMEZONE', 'Asia/Kolkata'),
    'default_currency' => strtoupper(envValue('DEFAULT_CURRENCY', 'INR')),

    'db' => [
        'engine'  => strtolower(envValue('DB_ENGINE', 'mysql')),
        'host'    => envValue('DB_HOST', envValue('CODICATURE_DB_HOST', 'localhost')),
        'port'    => (int)envValue('DB_PORT', envValue('CODICATURE_DB_PORT', '3306')),
        'name'    => envValue('DB_NAME', envValue('CODICATURE_DB_NAME', '')),
        'user'    => envValue('DB_USER', envValue('CODICATURE_DB_USER', '')),
        'pass'    => envValue('DB_PASS', envValue('CODICATURE_DB_PASS', '')),
        'charset' => envValue('DB_CHARSET', 'utf8mb4'),
    ],

    // Dynamic exact origin allowlist (never '*' for authenticated APIs)
    'allowed_origins' => $origins,

    // Token lifetime in hours
    'token_ttl_hours' => max(1, (int)envValue('TOKEN_TTL_HOURS', '24')),

    // Optional one-time installer protection token (set in .env for production)
    'install_token' => envValue('INSTALL_TOKEN', ''),

    // Optional secret for HTTP-triggered cron; leave blank to enforce CLI-only cron
    'cron_secret' => envValue('CRON_SECRET', envValue('CODICATURE_CRON_SECRET', '')),

    // Outbound SMTP email config (server-side only — never returned to browser)
    'smtp' => [
        'enabled'      => strtolower(envValue('SMTP_ENABLED', 'false')) === 'true',
        'host'         => envValue('SMTP_HOST', ''),
        'port'         => (int)envValue('SMTP_PORT', '587'),
        'encryption'   => envValue('SMTP_ENCRYPTION', 'tls'),
        'user'         => envValue('SMTP_USER', ''),
        'pass'         => envValue('SMTP_PASS', ''),
        'from_name'    => envValue('SMTP_FROM_NAME', 'codiCature'),
        'from_email'   => envValue('SMTP_FROM_EMAIL', 'info@codicature.com'),
    ],

    // Meta WhatsApp Business Cloud API (server-side only — never returned to browser)
    'whatsapp' => [
        'enabled'            => strtolower(envValue('WA_ENABLED', 'false')) === 'true',
        'business_account_id'=> envValue('WA_BUSINESS_ACCOUNT_ID', ''),
        'phone_number_id'    => envValue('WA_PHONE_NUMBER_ID', ''),
        'token'              => envValue('WA_TOKEN', ''),
        'webhook_verify'     => envValue('WA_WEBHOOK_VERIFY_TOKEN', ''),
    ],

    // Upload rules
    'upload' => [
        'max_bytes' => max(1024 * 1024, (int)envValue('UPLOAD_MAX_BYTES', (string)(10 * 1024 * 1024))),
        'dir'       => dirname(__DIR__) . '/uploads',
    ],

    // Initial backup storage (defaults outside public_html when writable)
    'backup_dir' => envValue('BACKUP_DIR', dirname(__DIR__, 2) . '/codicature_backups'),
];
