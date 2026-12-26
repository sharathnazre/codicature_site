<?php
declare(strict_types=1);

/**
 * Shared Authorized Installation Engine (/api/install_core.php)
 * Direct HTTP access is blocked by /api/.htaccess.
 *
 * Used identically by:
 *   - /api/install.php  (JSON API for React /install wizard)
 *   - /install.php      (Standalone PHP fallback wizard, zero React/Vite dependency)
 *
 * Safety & Security Invariants:
 *   - Never bypasses INSTALL_TOKEN verification.
 *   - Uses the EXISTING working database connection & .env without overwriting .env.
 *   - Confirms selected database equals expected database (u732498060_codisite).
 *   - Strictly verifies the database is EMPTY before running codicature_schema.sql.
 *   - Verifies all 62 required tables exist after schema import.
 *   - Applies all pending migrations via checksummed migration_runner.php.
 *   - Never resets existing databases, exposes credentials, or sends emails to customers.
 *   - Permanently locks installation via system_install_state.is_installed = 1,
 *     users table existence, and outside-public_html marker file.
 */

require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/bootstrap_helper.php';
require_once __DIR__ . '/migration_runner.php';

const EXPECTED_PROD_DB_NAME = 'u732498060_codisite';

/**
 * Locate codicature_schema.sql and migrations/ reliably across both compiled
 * production layout (/api/) and nested raw repo layout (/public/api/).
 *
 * @return array{schema_path:string, migrations_dir:string, app_root:string}
 */
function resolveInstallAssets(): array
{
    $appRoot = dirname(__DIR__);
    return [
        'app_root'       => $appRoot,
        'schema_path'    => $appRoot . '/codicature_schema.sql',
        'migrations_dir' => $appRoot . '/migrations',
    ];
}

/**
 * Check whether installation is permanently locked.
 */
function isInstallationLocked(array $config): bool
{
    try {
        $pdo = getDb();
        if (dbTableExists($pdo, 'system_install_state')) {
            $row = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
            if ($row && (int)$row['is_installed'] === 1) {
                return true;
            }
        }
        if (dbTableExists($pdo, 'users') && (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0) {
            return true;
        }
    } catch (Throwable $ignored) {
        // Fall through to filesystem lock marker check
    }
    $roots = resolveHostingRoots();
    $lockMarker = $roots['private_root'] . '/.codicature_installed';
    return is_file($lockMarker);
}

/**
 * Validate INSTALL_TOKEN in constant time. Never accepts empty or weak server tokens.
 */
function verifyConfiguredInstallToken(array $config, string $provided): bool
{
    $expected = (string)($config['install_token'] ?? '');
    if (strlen($expected) < 12 || $provided === '') {
        return false;
    }
    return hash_equals($expected, $provided);
}

/**
 * Validate administrator account creation inputs.
 *
 * @return array{ok:bool, error:string, username:string, full_name:string, email:string, password:string}
 */
function validateAdminInput(array $adminInput): array
{
    $rawUser = function_exists('cleanString')
        ? cleanString($adminInput['username'] ?? '', 80)
        : trim(strip_tags((string)($adminInput['username'] ?? '')));
    $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', $rawUser) ?? '');

    $fullName = trim(preg_replace('/\s+/', ' ', strip_tags((string)($adminInput['full_name'] ?? ''))) ?? '');
    $fullName = substr($fullName, 0, 140);
    $email = substr(trim((string)($adminInput['email'] ?? '')), 0, 190);
    $password = (string)($adminInput['password'] ?? '');

    if (strlen($username) < 3 || strlen($username) > 40) {
        return ['ok' => false, 'error' => 'Administrator username must be 3 to 40 characters (letters, numbers, dot, underscore, hyphen).', 'username' => '', 'full_name' => '', 'email' => '', 'password' => ''];
    }
    if (strlen($fullName) < 2) {
        return ['ok' => false, 'error' => 'Administrator full name is required.', 'username' => '', 'full_name' => '', 'email' => '', 'password' => ''];
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        return ['ok' => false, 'error' => 'Enter a valid administrator email address.', 'username' => '', 'full_name' => '', 'email' => '', 'password' => ''];
    }
    if (strlen($password) < 10 || !preg_match('/[A-Z]/', $password) || !preg_match('/[a-z]/', $password) || !preg_match('/[0-9]/', $password)) {
        return ['ok' => false, 'error' => 'Administrator password must be at least 10 characters and include uppercase, lowercase, and a number.', 'username' => '', 'full_name' => '', 'email' => '', 'password' => ''];
    }
    return ['ok' => true, 'error' => '', 'username' => $username, 'full_name' => $fullName, 'email' => $email, 'password' => $password];
}

/**
 * Normalize business configuration inputs safely without exposing or changing secrets.
 *
 * @return array<string,string>
 */
function normalizeBusinessInput(array $bizInput, array $config): array
{
    $clean = static fn($v, int $max, string $fallback = ''): string => substr(trim(strip_tags((string)($v ?? $fallback))), 0, $max);
    $appUrl = rtrim($clean($bizInput['website_url'] ?? '', 200, (string)($config['app_url'] ?? 'https://codicature.com')), '/');
    if ($appUrl === '' || !preg_match('#^https?://#i', $appUrl)) {
        $appUrl = 'https://codicature.com';
    }
    $currency = strtoupper(preg_replace('/[^A-Z]/', '', $clean($bizInput['currency'] ?? '', 5, (string)($config['default_currency'] ?? 'INR'))) ?? 'INR');
    if ($currency === '') {
        $currency = 'INR';
    }
    $timezone = $clean($bizInput['timezone'] ?? '', 64, (string)($config['timezone'] ?? 'Asia/Kolkata')) ?: 'Asia/Kolkata';
    $email = $clean($bizInput['email'] ?? '', 190, (string)($config['smtp']['from_email'] ?? 'info@codicature.com'));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        $email = 'info@codicature.com';
    }
    $logoUrl = $clean($bizInput['logo_url'] ?? '', 255);
    if ($logoUrl !== '' && !preg_match('#^(https?://|/)#i', $logoUrl)) {
        $logoUrl = '';
    }

    return [
        'company_name' => $clean($bizInput['company_name'] ?? '', 160, 'codiCature') ?: 'codiCature',
        'website_url'  => $appUrl,
        'currency'     => $currency,
        'timezone'     => $timezone,
        'email'        => $email,
        'logo_url'     => $logoUrl,
        'phone'        => $clean($bizInput['phone'] ?? '', 40),
        'address'      => $clean($bizInput['address'] ?? '', 300, 'Tamil Nadu, India'),
        'gstin'        => strtoupper(preg_replace('/[^A-Z0-9]/i', '', $clean($bizInput['gstin'] ?? '', 20)) ?? ''),
    ];
}

/**
 * Strictly read-only preflight inspection using the EXISTING configured .env database.
 * Never prints passwords, tokens, raw grants, or internal filesystem paths.
 *
 * @return array<string,mixed>
 */
function inspectExistingEnvDatabase(array $config, string $expectedDbName = EXPECTED_PROD_DB_NAME): array
{
    $assets = resolveInstallAssets();
    $envMeta = envLoaderMeta();
    $schemaExists = is_file($assets['schema_path']) && is_readable($assets['schema_path']);
    $requiredTables = getRequiredTablesList();
    $expectedDb = trim($expectedDbName) !== '' ? trim($expectedDbName) : (string)($config['db']['name'] ?? '');
    $tokenConfigured = strlen((string)($config['install_token'] ?? '')) >= 12;

    $extChecks = [
        'php_version_ok' => version_compare(PHP_VERSION, '8.1.0', '>='),
        'ext_pdo'        => extension_loaded('pdo'),
        'ext_pdo_mysql'  => extension_loaded('pdo_mysql'),
        'ext_json'       => extension_loaded('json'),
        'ext_mbstring'   => extension_loaded('mbstring'),
        'ext_openssl'    => extension_loaded('openssl'),
        'ext_fileinfo'   => extension_loaded('fileinfo'),
    ];
    $allExtsOk = !in_array(false, $extChecks, true);

    $base = [
        'ok'                       => false,
        'ready_to_install'         => false,
        'database_connected'       => false,
        'select_1_ok'              => false,
        'database_name'            => null,
        'expected_database_name'   => $expectedDb,
        'database_match'           => false,
        'connection_mode'          => null,
        'connection_time_ms'       => null,
        'mysql_version'            => null,
        'charset'                  => null,
        'session_tz'               => null,
        'php_version'              => PHP_VERSION,
        'extensions_ok'            => $allExtsOk,
        'env_file_found'           => !empty($envMeta['file_found']),
        'token_configured'         => $tokenConfigured,
        'schema_file_exists'       => $schemaExists,
        'total_tables'             => 0,
        'required_tables_count'    => count($requiredTables),
        'missing_tables_count'     => count($requiredTables),
        'is_empty'                 => false,
        'pending_migrations_count' => 0,
        'pending_migrations'       => [],
        'privileges_checked'       => false,
        'privileges_verified'      => false,
        'missing_grants'           => [],
        'is_installed'             => false,
        'readiness_state'          => 'unreachable',
        'error'                    => '',
    ];

    if (!$allExtsOk || !$schemaExists) {
        $base['error'] = !$schemaExists
            ? 'codicature_schema.sql is missing from the deployment root.'
            : 'One or more required PHP extensions are missing.';
        return $base;
    }

    $t0 = microtime(true);
    try {
        $conn = createPdoConnection($config['db']);
        $pdo = $conn['pdo'];
        $elapsedMs = (int)round((microtime(true) - $t0) * 1000);
        $one = (int)$pdo->query('SELECT 1')->fetchColumn();
        $selectedDb = (string)($pdo->query('SELECT DATABASE()')->fetchColumn() ?: '');
        $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch(PDO::FETCH_ASSOC) ?: [];
        $tables = array_map('strval', $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
        $lowerTables = array_map('strtolower', $tables);
        $missing = array_values(array_filter($requiredTables, fn($t) => !in_array(strtolower($t), $lowerTables, true)));
        $privs = dbCheckPrivileges($pdo);
        $mig = inspectMigrationStatus($pdo, $assets['migrations_dir']);

        $isEmpty = count($tables) === 0;
        $dbMatch = ($selectedDb !== '' && strcasecmp($selectedDb, $expectedDb) === 0);
        $locked = isInstallationLocked($config);
        $privOk = $privs['checked'] ? $privs['has_all_required'] : false;

        $readiness = $locked
            ? 'initialized'
            : ($isEmpty
                ? 'empty'
                : (count($missing) === 0 ? ($mig['pending_count'] > 0 ? 'awaiting_migrations' : 'initialized') : 'non_empty'));

        $ready = ($one === 1) && $dbMatch && $isEmpty && $privOk && !$locked && $schemaExists && $allExtsOk && $tokenConfigured;

        $base['ok'] = true;
        $base['ready_to_install'] = $ready;
        $base['database_connected'] = true;
        $base['select_1_ok'] = ($one === 1);
        $base['database_name'] = $selectedDb;
        $base['database_match'] = $dbMatch;
        $base['connection_mode'] = $conn['mode'];
        $base['connection_time_ms'] = $elapsedMs;
        $base['mysql_version'] = (string)($meta['ver'] ?? '');
        $base['charset'] = (string)($meta['cs'] ?? '');
        $base['session_tz'] = (string)($meta['tz'] ?? '');
        $base['total_tables'] = count($tables);
        $base['missing_tables_count'] = count($missing);
        $base['is_empty'] = $isEmpty;
        $base['pending_migrations_count'] = $mig['pending_count'];
        $base['pending_migrations'] = $mig['pending'];
        $base['privileges_checked'] = $privs['checked'];
        $base['privileges_verified'] = $privOk;
        $base['missing_grants'] = $privs['missing'];
        $base['is_installed'] = $locked;
        $base['readiness_state'] = $readiness;

        if (!$dbMatch) {
            $base['error'] = "Connected database ({$selectedDb}) does not match expected target database ({$expectedDb}). Installation blocked for safety.";
        } elseif ($locked) {
            $base['error'] = 'Installation is already completed and permanently locked.';
        } elseif (!$isEmpty) {
            $base['error'] = 'Database is not empty (' . count($tables) . ' existing tables found). Automatic fresh installation aborted to protect existing data.';
        } elseif (!$privOk) {
            $base['error'] = 'Missing required MySQL privileges: ' . implode(', ', $privs['missing']);
        }
        return $base;
    } catch (Throwable $e) {
        $classified = classifyDatabaseError($e);
        $base['error'] = $classified['message'];
        return $base;
    }
}

/**
 * Strictly read-only post-installation diagnostic report.
 *
 * @return array<string,mixed>
 */
function runPostInstallDiagnostics(PDO $pdo, array $config, int $connectMs = 0): array
{
    $assets = resolveInstallAssets();
    $requiredTables = getRequiredTablesList();

    $one = (int)$pdo->query('SELECT 1')->fetchColumn();
    $selectedDb = (string)($pdo->query('SELECT DATABASE()')->fetchColumn() ?: '');
    $meta = $pdo->query('SELECT VERSION() AS ver, NOW() AS srv_time, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch(PDO::FETCH_ASSOC) ?: [];
    $tables = array_map('strval', $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
    $lowerTables = array_map('strtolower', $tables);
    $missing = array_values(array_filter($requiredTables, fn($t) => !in_array(strtolower($t), $lowerTables, true)));
    $privs = dbCheckPrivileges($pdo);
    $mig = inspectMigrationStatus($pdo, $assets['migrations_dir']);

    $countOf = static function (PDO $p, string $tbl): int {
        if (!dbTableExists($p, $tbl)) {
            return 0;
        }
        return (int)$p->query("SELECT COUNT(*) FROM `{$tbl}`")->fetchColumn();
    };

    $isInstalled = false;
    if (dbTableExists($pdo, 'system_install_state')) {
        $row = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
        $isInstalled = $row && (int)$row['is_installed'] === 1;
    }

    $readyState = (count($missing) === 0 && $mig['pending_count'] === 0 && $isInstalled)
        ? 'initialized'
        : (count($missing) > 0 ? 'missing_tables' : 'awaiting_migrations');

    return [
        'ok'                           => ($one === 1 && count($missing) === 0 && $mig['pending_count'] === 0 && $isInstalled),
        'database_connected'           => true,
        'select_1_ok'                  => ($one === 1),
        'database_name'                => $selectedDb,
        'mysql_version'                => (string)($meta['ver'] ?? ''),
        'server_time'                  => (string)($meta['srv_time'] ?? ''),
        'charset'                      => (string)($meta['cs'] ?? ''),
        'session_tz'                   => (string)($meta['tz'] ?? ''),
        'connection_time_ms'           => $connectMs,
        'php_version'                  => PHP_VERSION,
        'total_tables'                 => count($tables),
        'required_tables_count'        => count($requiredTables),
        'missing_tables_count'         => count($missing),
        'missing_tables'               => $missing,
        'applied_migrations_count'     => $mig['applied_count'],
        'pending_migrations_count'     => $mig['pending_count'],
        'schema_version'               => $mig['schema_version'],
        'privileges_verified'          => $privs['checked'] ? $privs['has_all_required'] : null,
        'is_installed'                 => $isInstalled,
        'readiness_state'              => $readyState,
        'users_count'                  => $countOf($pdo, 'users'),
        'roles_count'                  => $countOf($pdo, 'roles'),
        'permissions_count'            => $countOf($pdo, 'permissions'),
        'system_settings_count'        => $countOf($pdo, 'system_settings'),
        'invoice_sequences_count'      => $countOf($pdo, 'invoice_sequences'),
        'invoice_templates_count'      => $countOf($pdo, 'invoice_templates'),
        'notification_templates_count' => $countOf($pdo, 'notification_templates'),
        'navigation_items_count'       => $countOf($pdo, 'navigation_items'),
        'pages_count'                  => $countOf($pdo, 'pages'),
        'env_preserved'                => true,
        'emails_sent'                  => 0,
    ];
}

/**
 * Execute the full authorized installation against the EXISTING configured .env database.
 * NEVER modifies .env, NEVER resets existing data, and NEVER sends customer emails.
 *
 * @return array{ok:bool, status:int, error?:string, message?:string, schema_version?:string, schema_statements?:int, migrations_applied?:string[], admin_username?:string, seed_counts?:array, diagnostics?:array, redirect_to?:string, env_preserved?:bool}
 */
function executeAuthorizedEnvInstall(
    array $config,
    array $adminInput,
    array $bizInput = [],
    ?array $initialWorkspace = null,
    string $expectedDbName = EXPECTED_PROD_DB_NAME
): array {
    if (isInstallationLocked($config)) {
        return ['ok' => false, 'status' => 409, 'error' => 'Installation is already completed and permanently locked.'];
    }

    $admin = validateAdminInput($adminInput);
    if (!$admin['ok']) {
        return ['ok' => false, 'status' => 400, 'error' => $admin['error']];
    }

    foreach (['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl', 'fileinfo'] as $ext) {
        if (!extension_loaded($ext)) {
            return ['ok' => false, 'status' => 500, 'error' => "Required PHP extension missing: {$ext}."];
        }
    }

    $assets = resolveInstallAssets();
    if (!is_file($assets['schema_path']) || !is_readable($assets['schema_path'])) {
        return ['ok' => false, 'status' => 500, 'error' => 'Schema file (codicature_schema.sql) is missing or unreadable.'];
    }
    $schemaSql = file_get_contents($assets['schema_path']);
    if ($schemaSql === false || trim($schemaSql) === '') {
        return ['ok' => false, 'status' => 500, 'error' => 'Unable to read codicature_schema.sql.'];
    }

    $t0 = microtime(true);
    try {
        $conn = createPdoConnection($config['db']);
    } catch (Throwable $e) {
        $classified = classifyDatabaseError($e);
        return ['ok' => false, 'status' => 400, 'error' => $classified['message']];
    }
    $pdo = $conn['pdo'];
    $connectMs = (int)round((microtime(true) - $t0) * 1000);

    // 1. Confirm selected database matches expected production database (u732498060_codisite)
    $selectedDb = (string)($pdo->query('SELECT DATABASE()')->fetchColumn() ?: '');
    $targetExpected = trim($expectedDbName) !== '' ? trim($expectedDbName) : (string)($config['db']['name'] ?? '');
    if ($selectedDb === '' || strcasecmp($selectedDb, $targetExpected) !== 0) {
        return [
            'ok'     => false,
            'status' => 409,
            'error'  => "Selected database ({$selectedDb}) does not match expected target database ({$targetExpected}). Installation stopped safely.",
        ];
    }

    // 2. Verify required MySQL privileges BEFORE modifying schema
    $privs = dbCheckPrivileges($pdo);
    if (!$privs['checked'] || !$privs['has_all_required']) {
        $missingGrants = !empty($privs['missing']) ? implode(', ', $privs['missing']) : 'Unable to verify grants';
        return ['ok' => false, 'status' => 400, 'error' => "Missing required MySQL privileges: {$missingGrants}. Installation stopped safely."];
    }

    // 3. Strictly verify the target database is EMPTY before initialization
    $existingTables = $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
    if (count($existingTables) > 0) {
        return [
            'ok'     => false,
            'status' => 409,
            'error'  => 'Target database is not empty (' . count($existingTables) . ' existing tables found). Automatic installation refused to protect existing data.',
        ];
    }

    // 4. Acquire advisory lock so concurrent clicks cannot race
    if (!dbAcquireLock($pdo, 'codicature_install_lock', 30)) {
        return ['ok' => false, 'status' => 409, 'error' => 'Another installation process is already running.'];
    }

    try {
        // Re-check emptiness inside lock
        if (count($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN)) > 0) {
            return ['ok' => false, 'status' => 409, 'error' => 'Database became non-empty while waiting for installation lock. Aborted safely.'];
        }

        // 5. Execute codicature_schema.sql
        $schemaStatements = executeSqlStatements($pdo, $schemaSql);

        // 6. Verify all 62 required tables exist
        $requiredTables = getRequiredTablesList();
        $createdTables = array_map('strtolower', array_map('strval', $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN)));
        $missingAfterSchema = array_values(array_filter($requiredTables, fn($t) => !in_array(strtolower($t), $createdTables, true)));
        if (count($missingAfterSchema) > 0) {
            return [
                'ok'     => false,
                'status' => 500,
                'error'  => 'Schema import incomplete. Missing ' . count($missingAfterSchema) . ' required table(s): ' . implode(', ', array_slice($missingAfterSchema, 0, 10)),
            ];
        }

        // 7. Apply all pending migrations (checksummed, non-destructive)
        $migResult = runPendingMigrations(
            $pdo,
            $config,
            $assets['migrations_dir'],
            $admin['username'],
            false,
            false
        );
        if (!$migResult['ok']) {
            return ['ok' => false, 'status' => 500, 'error' => $migResult['error'] ?: 'Database migration failed during installation.'];
        }

        // 8. Normalize business configuration WITHOUT modifying .env or sending emails
        $biz = normalizeBusinessInput($bizInput, $config);
        $effectiveConfig = array_merge($config, [
            'app_name'         => $biz['company_name'],
            'app_url'          => $biz['website_url'],
            'timezone'         => $biz['timezone'],
            'default_currency' => $biz['currency'],
        ]);

        // 9. Seed roles, permissions, settings, GST, invoice sequences/templates, menus/items, pages, rules & notification templates
        $seedCounts = seedApplicationDefaults($pdo, $effectiveConfig, $admin['username']);

        // 10. Transactionally create initial Super Admin, CMS workspace config, and permanent DB lock
        $pdo->beginTransaction();
        try {
            $userCount = (int)$pdo->query('SELECT COUNT(*) FROM users FOR UPDATE')->fetchColumn();
            if ($userCount > 0) {
                $pdo->rollBack();
                return ['ok' => false, 'status' => 409, 'error' => 'Administrator account already exists. Installation locked.'];
            }

            $passwordHash = password_hash($admin['password'], PASSWORD_DEFAULT);
            $pdo->prepare(
                'INSERT INTO users (username, email, password_hash, full_name, is_active, must_change_password)
                 VALUES (:u, :e, :h, :n, 1, 0)'
            )->execute([
                ':u' => $admin['username'],
                ':e' => $admin['email'],
                ':h' => $passwordHash,
                ':n' => $admin['full_name'],
            ]);
            $adminId = (int)$pdo->lastInsertId();
            $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (:uid, "super_admin")')
                ->execute([':uid' => $adminId]);

            // Update company_settings with submitted business details
            $companyPayload = [
                'brandName' => $biz['company_name'],
                'tagline'   => 'Inspire Now',
                'website'   => $biz['website_url'],
                'email'     => $biz['email'],
                'phone'     => $biz['phone'],
                'address'   => $biz['address'],
                'gstin'     => $biz['gstin'],
                'logoUrl'   => $biz['logo_url'],
                'currency'  => $biz['currency'],
                'timezone'  => $biz['timezone'],
                'stateCode' => '33',
                'stateName' => 'Tamil Nadu',
            ];
            $pdo->prepare(
                'INSERT INTO company_settings (id, config_json) VALUES (1, :j)
                 ON DUPLICATE KEY UPDATE config_json = VALUES(config_json)'
            )->execute([':j' => json_encode($companyPayload, JSON_UNESCAPED_UNICODE)]);

            // Seed workspace_store (use React initial_state if supplied, else safe minimal PHP CMS payload)
            $wsExists = (int)$pdo->query('SELECT COUNT(*) FROM workspace_store WHERE id = 1')->fetchColumn() > 0;
            if (!$wsExists) {
                $wsPayload = is_array($initialWorkspace) ? $initialWorkspace : [
                    'version' => 2,
                    'company' => $companyPayload,
                    'theme'   => [
                        'primaryBg'          => '#FFFFFF',
                        'secondaryBg'        => '#F5F5F7',
                        'primaryText'        => '#1D1D1F',
                        'brandNavy'          => '#123B5D',
                        'brandYellow'        => '#F5C451',
                        'electricBlue'       => '#007AFF',
                        'vibrantPurple'      => '#6E56CF',
                        'freshGreen'         => '#10B981',
                        'borderRadiusPx'     => 16,
                        'fontFamily'         => 'Manrope',
                        'animationIntensity' => 'subtle',
                    ],
                ];
                // Never persist any raw passwords/tokens inside workspace_store JSON
                unset($wsPayload['integrations']['smtp']['password'], $wsPayload['integrations']['whatsapp']['token']);
                if (isset($wsPayload['company']) && is_array($wsPayload['company'])) {
                    $wsPayload['company'] = array_merge($wsPayload['company'], array_filter($companyPayload, fn($v) => $v !== ''));
                }
                if (isset($wsPayload['integrations']['whatsapp'])) {
                    $wsPayload['integrations']['whatsapp']['enabled'] = false;
                    $wsPayload['integrations']['whatsapp']['hasTokenConfigured'] = false;
                }
                $pdo->prepare('INSERT INTO workspace_store (id, version, payload_json, updated_by) VALUES (1, 1, :json, :by)')
                    ->execute([':json' => json_encode($wsPayload, JSON_UNESCAPED_UNICODE), ':by' => $admin['username']]);
                if (isset($wsPayload['theme']) && is_array($wsPayload['theme'])) {
                    $pdo->prepare('INSERT IGNORE INTO theme_settings (id, tokens_json) VALUES (1, :j)')
                        ->execute([':j' => json_encode($wsPayload['theme'], JSON_UNESCAPED_UNICODE)]);
                }
            }

            // Mark installation permanently complete in MySQL
            $mysqlVer = (string)$pdo->query('SELECT VERSION()')->fetchColumn();
            $pdo->prepare(
                'INSERT INTO system_install_state (id, is_installed, schema_version, installed_at, installed_by, php_version, mysql_version, default_currency, timezone)
                 VALUES (1, 1, :sv, NOW(), :by, :php, :mysql, :curr, :tz)
                 ON DUPLICATE KEY UPDATE is_installed = 1, schema_version = VALUES(schema_version), installed_at = NOW(), installed_by = VALUES(installed_by)'
            )->execute([
                ':sv'    => CODICATURE_SCHEMA_VERSION,
                ':by'    => $admin['username'],
                ':php'   => PHP_VERSION,
                ':mysql' => $mysqlVer,
                ':curr'  => $biz['currency'],
                ':tz'    => $biz['timezone'],
            ]);

            $pdo->commit();
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            error_log('codiCature install transaction failed: ' . $txErr->getMessage());
            return ['ok' => false, 'status' => 500, 'error' => 'Unable to finalize administrator account and installation lock.'];
        }

        // 11. Write permanent filesystem lock marker strictly outside public_html (DO NOT touch .env!)
        $roots = resolveHostingRoots();
        $lockMarkerPath = $roots['private_root'] . '/.codicature_installed';
        @file_put_contents($lockMarkerPath, date('c') . "\n");
        @chmod($lockMarkerPath, 0600);

        $appliedFiles = array_map(fn($m) => (string)$m['file'], $migResult['applied_now']);

        // 12. Audit log
        if (function_exists('writeAuditLog')) {
            writeAuditLog($pdo, ['id' => $adminId, 'username' => $admin['username']], 'Authorized Database Installation Complete', 'System', 'codicature_schema.sql', [
                'database'           => $selectedDb,
                'schema_version'     => CODICATURE_SCHEMA_VERSION,
                'schema_statements'  => $schemaStatements,
                'migrations_applied' => $appliedFiles,
                'seed_counts'        => $seedCounts,
                'env_preserved'      => true,
                'emails_sent'        => 0,
            ]);
        }

        // 13. Run read-only post-installation diagnostics immediately
        $postDiag = runPostInstallDiagnostics($pdo, $effectiveConfig, $connectMs);

        return [
            'ok'                 => true,
            'status'             => 201,
            'message'            => 'codiCature database initialized successfully. Your .env file was preserved untouched and the installer is now permanently locked.',
            'schema_version'     => CODICATURE_SCHEMA_VERSION,
            'schema_statements'  => $schemaStatements,
            'migrations_applied' => $appliedFiles,
            'admin_username'     => $admin['username'],
            'seed_counts'        => $seedCounts,
            'env_preserved'      => true,
            'diagnostics'        => $postDiag,
            'redirect_to'        => '/admin',
        ];
    } catch (Throwable $e) {
        error_log('codiCature authorized install failed: ' . $e->getMessage());
        return ['ok' => false, 'status' => 500, 'error' => 'Database installation failed safely. Check Hostinger PHP error logs for details.'];
    } finally {
        dbReleaseLock($pdo, 'codicature_install_lock');
    }
}
