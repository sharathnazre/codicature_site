<?php
declare(strict_types=1);

/**
 * codiCature Hostinger MySQL Configuration
 * Update these values from hPanel -> Databases -> MySQL Databases.
 * Direct HTTP access to this file is blocked by .htaccess.
 */

return [
    'db' => [
        'host'    => getenv('CODICATURE_DB_HOST') ?: 'localhost',
        'port'    => (int)(getenv('CODICATURE_DB_PORT') ?: 3306),
        'name'    => getenv('CODICATURE_DB_NAME') ?: 'u123456789_codicature',
        'user'    => getenv('CODICATURE_DB_USER') ?: 'u123456789_admin',
        'pass'    => getenv('CODICATURE_DB_PASS') ?: 'REPLACE_WITH_HOSTINGER_DB_PASSWORD',
        'charset' => 'utf8mb4',
    ],

    // Exact origin allowlist (never use '*' for authenticated APIs)
    'allowed_origins' => [
        'https://codicature.com',
        'https://www.codicature.com',
        'https://portal.codicature.com',
        'http://localhost:3000',
        'http://localhost:5173',
    ],

    // Seller details for automatic GST calculation (33 = Tamil Nadu)
    'seller' => [
        'name'       => 'codiCature Technologies',
        'state_code' => '33',
        'state_name' => 'Tamil Nadu',
        'gstin'      => '33AAFCC0000A1Z5',
    ],

    // Bearer session lifetime in hours
    'token_ttl_hours' => 24,

    // Optional secret header (X-Cron-Secret) when invoking cron_renewals.php via HTTP
    // Leave blank to allow CLI-only execution via Hostinger Cron Jobs.
    'cron_secret' => getenv('CODICATURE_CRON_SECRET') ?: '',
];
