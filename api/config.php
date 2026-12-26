<?php
declare(strict_types=1);

require_once __DIR__ . '/env.php';

/**
 * codiCature Single Centralized Configuration Provider (/api/config.php)
 * Zero hardcoded credentials or tokens — all secrets come from server-side environment
 * variables or a `.env` file placed outside the real `public_html`.
 * Direct HTTP access to this file is blocked by /api/.htaccess.
 */

$roots = resolveHostingRoots();
$publicRoot = $roots['public_root'];
$privateRoot = $roots['private_root'];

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
if ($appUrl !== '' && !in_array($appUrl, $origins, true)) {
    $origins[] = $appUrl;
}
if ($appUrl !== '') {
    $wwwVariant = preg_replace('#^(https?://)(?!www\.)#i', '$1www.', $appUrl);
    if ($wwwVariant && $wwwVariant !== $appUrl && !in_array($wwwVariant, $origins, true)) {
        $origins[] = $wwwVariant;
    }
}

$smtpHost = envValue('SMTP_HOST', '');
$smtpPort = (int)envValue('SMTP_PORT', '465');
$smtpEncEnv = strtolower(envValue('SMTP_ENCRYPTION', ''));
if ($smtpEncEnv === '') {
    $smtpEncEnv = ($smtpPort === 465) ? 'ssl' : 'tls';
}
$smtpUser = envValue('SMTP_USER', '');
$smtpPass = envValue('SMTP_PASS', '');
$smtpExplicitEnabled = envValue('SMTP_ENABLED', '');
$smtpEnabled = $smtpExplicitEnabled !== ''
    ? strtolower($smtpExplicitEnabled) === 'true'
    : ($smtpHost !== '' && $smtpUser !== '' && $smtpPass !== '');

// WhatsApp remains strictly disabled unless explicitly enabled AND valid Meta credentials exist
$waAccountId = envValue('WA_BUSINESS_ACCOUNT_ID', '');
$waPhoneId = envValue('WA_PHONE_NUMBER_ID', '');
$waToken = envValue('WA_TOKEN', '');
$waRequested = strtolower(envValue('WA_ENABLED', 'false')) === 'true';
$waHasValidCreds = ($waPhoneId !== '' && $waToken !== '');
$waEnabled = $waRequested && $waHasValidCreds;

// Default session lifetime: 8 hours (clamped safely between 1 and 720 hours)
$tokenTtlHours = max(1, min(720, (int)envValue('TOKEN_TTL_HOURS', '8')));

// Default upload size limit: 20 MB (20971520 bytes)
$uploadMaxBytes = max(1024 * 1024, (int)envValue('UPLOAD_MAX_BYTES', '20971520'));

// Keep BACKUP_DIR & private docs strictly outside the real public_html directory
$configuredBackupDir = rtrim(envValue('BACKUP_DIR', ''), '/\\');
$defaultBackupDir = $privateRoot . '/codicature_backups';
$backupDir = ($configuredBackupDir !== '' && isPathOutsidePublicRoot($configuredBackupDir))
    ? $configuredBackupDir
    : $defaultBackupDir;

$configuredDocsDir = rtrim(envValue('PRIVATE_DOCS_DIR', ''), '/\\');
$defaultDocsDir = $privateRoot . '/codicature_private_docs';
$privateDocsDir = ($configuredDocsDir !== '' && isPathOutsidePublicRoot($configuredDocsDir))
    ? $configuredDocsDir
    : $defaultDocsDir;

// App root containing index.html / codicature_schema.sql / migrations / uploads
$appRoot = $roots['is_nested_public'] ? dirname($roots['api_dir']) : $publicRoot;

return [
    'app_env'          => envValue('APP_ENV', 'production'),
    'app_url'          => $appUrl,
    'app_secret'       => envValue('APP_SECRET', ''),
    'timezone'         => envValue('APP_TIMEZONE', 'Asia/Kolkata'),
    'default_currency' => strtoupper(envValue('DEFAULT_CURRENCY', 'INR')),

    'paths' => [
        'api_dir'          => $roots['api_dir'],
        'app_root'         => $appRoot,
        'public_root'      => $publicRoot,
        'private_root'     => $privateRoot,
        'env_file_target'  => $privateRoot . '/.env',
        'uploads_dir'      => $appRoot . '/uploads',
        'backup_dir'       => $backupDir,
        'private_docs_dir' => $privateDocsDir,
        'is_nested_public' => $roots['is_nested_public'],
    ],

    'db' => [
        'engine'  => strtolower(envValue('DB_ENGINE', 'mysql')),
        'host'    => envValue('DB_HOST', envValue('CODICATURE_DB_HOST', '')),
        'port'    => max(1, min(65535, (int)envValue('DB_PORT', envValue('CODICATURE_DB_PORT', '3306')))),
        'socket'  => trim(envValue('DB_SOCKET', '')),
        'name'    => envValue('DB_NAME', envValue('CODICATURE_DB_NAME', '')),
        'user'    => envValue('DB_USER', envValue('CODICATURE_DB_USER', '')),
        'pass'    => envValue('DB_PASS', envValue('CODICATURE_DB_PASS', '')),
        'charset' => preg_replace('/[^a-zA-Z0-9_]/', '', envValue('DB_CHARSET', 'utf8mb4')) ?: 'utf8mb4',
    ],

    // Dynamic exact origin allowlist (never '*' for authenticated APIs)
    'allowed_origins' => $origins,

    // Session & Security Tokens (server-side only — never returned to browser!)
    'token_ttl_hours' => $tokenTtlHours,
    'install_token'   => envValue('INSTALL_TOKEN', ''),
    'cron_secret'     => envValue('CRON_SECRET', envValue('CODICATURE_CRON_SECRET', '')),

    // Outbound SMTP email config (server-side only — defaults to Hostinger 465 SSL)
    'smtp' => [
        'enabled'    => $smtpEnabled,
        'host'       => $smtpHost,
        'port'       => $smtpPort > 0 ? $smtpPort : 465,
        'encryption' => in_array($smtpEncEnv, ['ssl', 'tls', 'none'], true) ? $smtpEncEnv : 'ssl',
        'user'       => $smtpUser,
        'pass'       => $smtpPass,
        'from_name'  => envValue('SMTP_FROM_NAME', 'codiCature'),
        'from_email' => envValue('SMTP_FROM_EMAIL', $smtpUser),
    ],

    // Meta WhatsApp Business Cloud API (strictly disabled until valid Meta credentials exist)
    'whatsapp' => [
        'enabled'             => $waEnabled,
        'requested'           => $waRequested,
        'has_valid_creds'     => $waHasValidCreds,
        'business_account_id' => $waAccountId,
        'phone_number_id'     => $waPhoneId,
        'token'               => $waToken,
        'webhook_verify'      => envValue('WA_WEBHOOK_VERIFY_TOKEN', ''),
    ],

    // Upload rules (20 MB default)
    'upload' => [
        'max_bytes' => $uploadMaxBytes,
        'dir'       => $appRoot . '/uploads',
    ],

    // Private backup & documents storage (strictly outside real public_html)
    'backup_dir'       => $backupDir,
    'private_docs_dir' => $privateDocsDir,
    'public_root'      => $publicRoot,
];
