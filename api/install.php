<?php
declare(strict_types=1);

/**
 * codiCature One-Time Browser Installation Wizard API (/api/install.php)
 *
 * SECURITY INVARIANTS:
 *   - Requires a strong INSTALL_TOKEN configured privately on the server BEFORE any step runs.
 *   - Never allows an unauthorized visitor to claim an unconfigured installation.
 *   - Permanently locked once system_install_state.is_installed = 1 OR any user exists.
 *   - Never returns DB passwords, SMTP passwords, or generated security tokens in JSON responses.
 *   - Writes private .env strictly outside public_html (chmod 0600) and invalidates INSTALL_TOKEN.
 *   - Never overwrites existing client/financial records or unrelated databases.
 *   - Sends ZERO emails to clients during installation.
 *
 * Endpoints:
 *   GET  ?action=status         -> Minimal locked/token-configured status
 *   POST ?action=verify_token   -> Constant-time INSTALL_TOKEN validation
 *   POST ?action=requirements   -> Step 1: PHP, extensions, files, dirs, private storage checks
 *   POST ?action=test_db        -> Step 2: Live PDO test with submitted credentials (empty/codiCature/foreign detection)
 *   POST ?action=test_smtp      -> Step 6: Live authenticated SMTP test email
 *   POST ?action=install        -> Step 3–8: Full locked DB install, seeding, admin setup, business config, .env generation & lock
 */

require_once __DIR__ . '/cors.php';
require_once __DIR__ . '/env.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';
require_once __DIR__ . '/smtp_mailer.php';
require_once __DIR__ . '/backup_helper.php';
require_once __DIR__ . '/bootstrap_helper.php';
require_once __DIR__ . '/migration_runner.php';
require_once __DIR__ . '/install_core.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? 'status';
$config = getAppConfig();

/**
 * Check whether installation is permanently locked via existing DB credentials (if configured).
 */
function checkAlreadyInstalledFromConfig(): bool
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
        // DB not yet configured — check lock marker file outside public_html
    }
    $roots = resolveHostingRoots();
    $lockMarker = $roots['private_root'] . '/.codicature_installed';
    return is_file($lockMarker);
}

/**
 * Enforce strong server-configured INSTALL_TOKEN on every setup action.
 */
function requireInstallToken(array $config, array $body): void
{
    $expected = (string)($config['install_token'] ?? '');
    if (strlen($expected) < 12) {
        sendJson([
            'error' => 'Installation is blocked until a strong INSTALL_TOKEN (at least 12 characters) is configured privately in your server .env outside public_html.',
        ], 403);
    }
    $provided = (string)($_SERVER['HTTP_X_INSTALL_TOKEN'] ?? ($body['install_token'] ?? ''));
    if ($provided === '' || !hash_equals($expected, $provided)) {
        sendJson(['error' => 'Invalid or missing installation token.'], 403);
    }
}

/**
 * Build a fresh, uncached PDO connection strictly from submitted wizard credentials.
 */
function connectWithSubmittedDb(array $dbInput): array
{
    $host = trim((string)($dbInput['host'] ?? ''));
    $port = max(1, min(65535, (int)($dbInput['port'] ?? 3306)));
    $name = trim((string)($dbInput['name'] ?? ''));
    $user = trim((string)($dbInput['user'] ?? ''));
    $pass = (string)($dbInput['pass'] ?? '');
    $charset = preg_replace('/[^a-zA-Z0-9_]/', '', (string)($dbInput['charset'] ?? 'utf8mb4')) ?: 'utf8mb4';

    if ($host === '' || $name === '' || $user === '') {
        throw new InvalidArgumentException('Database host, database name, and username are required.');
    }
    if (preg_match('/[^a-zA-Z0-9.\-_:]/', $host) === 1) {
        throw new InvalidArgumentException('Database host contains invalid characters.');
    }
    if (preg_match('/[^a-zA-Z0-9_\-$]/', $name) === 1) {
        throw new InvalidArgumentException('Database name contains invalid characters.');
    }

    $conn = createPdoConnection([
        'engine'  => 'mysql',
        'host'    => $host,
        'port'    => $port,
        'socket'  => trim((string)($dbInput['socket'] ?? '')),
        'name'    => $name,
        'user'    => $user,
        'pass'    => $pass,
        'charset' => $charset,
    ]);

    return [
        'pdo'     => $conn['pdo'],
        'mode'    => $conn['mode'],
        'host'    => $host,
        'port'    => $port,
        'name'    => $name,
        'user'    => $user,
        'pass'    => $pass,
        'charset' => $charset,
    ];
}

/**
 * Inspect whether target database is empty, an existing codiCature DB, or unrelated.
 *
 * @return array{state:string, tables_count:int, is_installed:bool, has_users:bool}
 */
function classifyTargetDatabase(PDO $pdo): array
{
    $tables = $pdo->query('SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()')->fetchAll(PDO::FETCH_COLUMN);
    $lower = array_map('strtolower', array_map('strval', $tables));
    $count = count($lower);
    if ($count === 0) {
        return ['state' => 'empty', 'tables_count' => 0, 'is_installed' => false, 'has_users' => false];
    }

    $codiMarkers = ['workspace_store', 'system_install_state', 'invoices', 'clients', 'schema_migrations'];
    $matched = count(array_filter($codiMarkers, fn($t) => in_array($t, $lower, true)));
    if ($matched === 0) {
        return ['state' => 'other_non_empty', 'tables_count' => $count, 'is_installed' => false, 'has_users' => false];
    }

    $hasUsers = in_array('users', $lower, true) && (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0;
    $locked = false;
    if (in_array('system_install_state', $lower, true)) {
        $st = $pdo->query('SELECT is_installed FROM system_install_state WHERE id = 1')->fetch();
        $locked = $st && (int)$st['is_installed'] === 1;
    }

    return [
        'state'        => 'codicature',
        'tables_count' => $count,
        'is_installed' => $locked || $hasUsers,
        'has_users'    => $hasUsers,
    ];
}

$isInstalled = checkAlreadyInstalledFromConfig();
$expectedToken = (string)($config['install_token'] ?? '');
$tokenConfigured = strlen($expectedToken) >= 12;

// ---------------------------------------------------------------------------
// GET ?action=status — Safe public lock/readiness check (minimal info only)
// ---------------------------------------------------------------------------
if ($method === 'GET' && $action === 'status') {
    if ($isInstalled) {
        sendJson([
            'ok'           => true,
            'is_installed' => true,
            'locked'       => true,
        ]);
    }
    $envMeta = envLoaderMeta();
    $envDbReady = !empty($config['db']['host']) && !empty($config['db']['name']) && !empty($config['db']['user']);
    sendJson([
        'ok'                     => true,
        'is_installed'           => false,
        'locked'                 => false,
        'requires_install_token' => true,
        'token_configured'       => $tokenConfigured,
        'env_file_found'         => !empty($envMeta['file_found']),
        'env_db_ready'           => $envDbReady,
        'expected_database_name' => EXPECTED_PROD_DB_NAME,
    ]);
}

// All remaining routes require unlocked state + valid POST + strong INSTALL_TOKEN
if ($method !== 'POST') {
    sendJson(['error' => 'Method not allowed.'], 405);
}
if ($isInstalled) {
    sendJson(['error' => 'Installation is already completed and permanently locked.'], 409);
}

$body = getJsonBody();
requireInstallToken($config, $body);

// ---------------------------------------------------------------------------
// POST ?action=verify_token
// ---------------------------------------------------------------------------
if ($action === 'verify_token') {
    sendJson([
        'ok'      => true,
        'message' => 'Installation token verified.',
    ]);
}

// ---------------------------------------------------------------------------
// POST ?action=preflight — Read-only verification against existing .env DB
// ---------------------------------------------------------------------------
if ($action === 'preflight') {
    $expectedDb = EXPECTED_PROD_DB_NAME;
    $report = inspectExistingEnvDatabase($config, $expectedDb);
    sendJson($report, $report['ok'] ? 200 : 400);
}

// ---------------------------------------------------------------------------
// POST ?action=install_from_env — Authorized one-click install keeping .env intact
// ---------------------------------------------------------------------------
if ($action === 'install_from_env') {
    $adminInput = is_array($body['admin'] ?? null) ? $body['admin'] : [];
    $bizInput = is_array($body['business'] ?? null) ? $body['business'] : [];
    $initialWorkspace = is_array($body['initial_state'] ?? null) ? $body['initial_state'] : null;

    $result = executeAuthorizedEnvInstall(
        $config,
        $adminInput,
        $bizInput,
        $initialWorkspace,
        EXPECTED_PROD_DB_NAME
    );
    $status = (int)($result['status'] ?? ($result['ok'] ? 201 : 400));
    unset($result['status']);
    sendJson($result, $status);
}

// ---------------------------------------------------------------------------
// POST ?action=requirements — Step 1 Server & Storage Checks
// ---------------------------------------------------------------------------
if ($action === 'requirements') {
    $roots = resolveHostingRoots();
    $publicRoot = $roots['is_nested_public'] ? dirname($roots['api_dir']) : $roots['public_root'];
    $parentDir = $roots['private_root'];
    $uploadsDir = (string)($config['upload']['dir'] ?? ($publicRoot . '/uploads'));
    if (!is_dir($uploadsDir)) {
        @mkdir($uploadsDir, 0755, true);
    }
    $bkpCheck = inspectBackupDirectory($config);
    $envTarget = $parentDir . '/.env';
    $envWritable = is_file($envTarget) ? is_writable($envTarget) : (is_dir($parentDir) && is_writable($parentDir));

    $checks = [
        ['key' => 'php_version', 'label' => 'PHP Version (>= 8.1)', 'ok' => version_compare(PHP_VERSION, '8.1.0', '>='), 'detail' => 'PHP ' . PHP_VERSION],
        ['key' => 'ext_pdo', 'label' => 'PDO Extension', 'ok' => extension_loaded('pdo'), 'detail' => extension_loaded('pdo') ? 'Loaded' : 'Missing'],
        ['key' => 'ext_pdo_mysql', 'label' => 'PDO MySQL Driver', 'ok' => extension_loaded('pdo_mysql'), 'detail' => extension_loaded('pdo_mysql') ? 'Loaded' : 'Missing'],
        ['key' => 'ext_openssl', 'label' => 'OpenSSL Extension', 'ok' => extension_loaded('openssl'), 'detail' => extension_loaded('openssl') ? 'Loaded' : 'Missing'],
        ['key' => 'ext_mbstring', 'label' => 'mbstring Extension', 'ok' => extension_loaded('mbstring'), 'detail' => extension_loaded('mbstring') ? 'Loaded' : 'Missing'],
        ['key' => 'ext_fileinfo', 'label' => 'Fileinfo Extension', 'ok' => extension_loaded('fileinfo'), 'detail' => extension_loaded('fileinfo') ? 'Loaded' : 'Missing'],
        ['key' => 'uploads_dir', 'label' => 'Uploads Directory Writable', 'ok' => is_dir($uploadsDir) && is_writable($uploadsDir), 'detail' => is_writable($uploadsDir) ? 'Writable' : 'Not writable'],
        ['key' => 'app_files', 'label' => 'Schema & Migration Files Present', 'ok' => is_file($publicRoot . '/codicature_schema.sql') && is_dir($publicRoot . '/migrations') && is_file($publicRoot . '/api/config.php'), 'detail' => is_file($publicRoot . '/codicature_schema.sql') ? 'Verified' : 'Missing required files'],
        ['key' => 'private_storage', 'label' => 'Private Storage Outside public_html', 'ok' => $bkpCheck['outside_public'] && $bkpCheck['writable'], 'detail' => $bkpCheck['path_status']],
        ['key' => 'private_env', 'label' => 'Private .env Writable Outside public_html', 'ok' => $envWritable, 'detail' => $envWritable ? 'Writable' : 'Check parent directory permissions'],
    ];
    $allOk = !in_array(false, array_column($checks, 'ok'), true);
    sendJson(['ok' => $allOk, 'checks' => $checks]);
}

// ---------------------------------------------------------------------------
// POST ?action=test_db — Step 2 Real PDO Database Test
// ---------------------------------------------------------------------------
if ($action === 'test_db') {
    try {
        $conn = connectWithSubmittedDb(is_array($body['db'] ?? null) ? $body['db'] : []);
        $pdo = $conn['pdo'];
        $pdo->query('SELECT 1');
        $meta = $pdo->query('SELECT VERSION() AS ver, @@character_set_database AS cs, @@session.time_zone AS tz')->fetch();
        $privs = dbCheckPrivileges($pdo);
        $dbState = classifyTargetDatabase($pdo);

        sendJson([
            'ok'             => true,
            'server_version' => (string)($meta['ver'] ?? ''),
            'charset'        => (string)($meta['cs'] ?? ''),
            'session_tz'     => (string)($meta['tz'] ?? ''),
            'privileges_ok'  => $privs['checked'] ? $privs['has_all_required'] : null,
            'missing_grants' => $privs['missing'],
            'db_state'       => $dbState['state'],
            'tables_count'   => $dbState['tables_count'],
            'is_installed'   => $dbState['is_installed'],
            'message'        => $dbState['state'] === 'other_non_empty'
                ? 'Connected, but this database contains unrelated non-codiCature tables. Choose an empty database or confirm before proceeding.'
                : ($dbState['is_installed']
                    ? 'Connected — existing installed codiCature database detected.'
                    : 'MySQL connection succeeded and database is ready for installation.'),
        ]);
    } catch (InvalidArgumentException $e) {
        sendJson(['ok' => false, 'error' => $e->getMessage()], 400);
    } catch (Throwable $e) {
        $classified = classifyDatabaseError($e);
        error_log('codiCature wizard DB test failed [' . $classified['code'] . ']');
        sendJson(['ok' => false, 'error' => $classified['message']], 400);
    }
}

// ---------------------------------------------------------------------------
// POST ?action=test_smtp — Step 6 Live SMTP Test Email
// ---------------------------------------------------------------------------
if ($action === 'test_smtp') {
    $smtpInput = is_array($body['smtp'] ?? null) ? $body['smtp'] : [];
    $to = cleanString($body['to'] ?? ($smtpInput['from_email'] ?? ''), 190);
    if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
        sendJson(['ok' => false, 'stage' => 'config', 'error' => 'Enter a valid recipient email address for the test email.'], 400);
    }
    $smtpCfg = [
        'enabled'    => true,
        'host'       => trim((string)($smtpInput['host'] ?? '')),
        'port'       => max(1, min(65535, (int)($smtpInput['port'] ?? 465))),
        'encryption' => strtolower((string)($smtpInput['encryption'] ?? 'ssl')),
        'user'       => trim((string)($smtpInput['user'] ?? '')),
        'pass'       => (string)($smtpInput['pass'] ?? ''),
        'from_name'  => trim((string)($smtpInput['from_name'] ?? 'codiCature')),
        'from_email' => trim((string)($smtpInput['from_email'] ?? ($smtpInput['user'] ?? ''))),
    ];
    $res = sendSmtpEmail(
        $smtpCfg,
        $to,
        'codiCature Installer SMTP Test',
        "This confirms outbound SMTP authentication succeeded during codiCature installation.\nTime (IST): " . date('Y-m-d H:i:s T')
    );
    sendJson([
        'ok'        => $res['ok'],
        'stage'     => $res['stage'],
        'transport' => $res['transport'],
        'error'     => $res['error'],
    ], $res['ok'] ? 200 : 502);
}

// ---------------------------------------------------------------------------
// POST ?action=install — Full Atomic Installation & Lock (Steps 3–8)
// ---------------------------------------------------------------------------
if ($action === 'install') {
    $dbInput = is_array($body['db'] ?? null) ? $body['db'] : [];
    $adminInput = is_array($body['admin'] ?? null) ? $body['admin'] : [];
    $bizInput = is_array($body['business'] ?? null) ? $body['business'] : [];
    $smtpInput = is_array($body['smtp'] ?? null) ? $body['smtp'] : [];
    $initialWorkspace = is_array($body['initial_state'] ?? null) ? $body['initial_state'] : null;

    // Validate admin account strictly (never creates default password!)
    $username = strtolower(preg_replace('/[^a-zA-Z0-9._-]/', '', cleanString($adminInput['username'] ?? '', 80)));
    $fullName = cleanString($adminInput['full_name'] ?? '', 140);
    $adminEmail = cleanString($adminInput['email'] ?? '', 190);
    $password = (string)($adminInput['password'] ?? '');
    if (strlen($username) < 3) {
        sendJson(['error' => 'Administrator username must be at least 3 characters.'], 400);
    }
    if ($fullName === '') {
        sendJson(['error' => 'Administrator full name is required.'], 400);
    }
    if (!filter_var($adminEmail, FILTER_VALIDATE_EMAIL)) {
        sendJson(['error' => 'Enter a valid administrator email address.'], 400);
    }
    if (strlen($password) < 10 || !preg_match('/[A-Z]/', $password) || !preg_match('/[a-z]/', $password) || !preg_match('/[0-9]/', $password)) {
        sendJson(['error' => 'Administrator password must be at least 10 characters and include uppercase, lowercase, and a number.'], 400);
    }

    // Validate PHP extensions
    foreach (['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl', 'fileinfo'] as $ext) {
        if (!extension_loaded($ext)) {
            sendJson(['error' => "Required PHP extension missing: {$ext}."], 500);
        }
    }

    // Connect with submitted MySQL credentials
    try {
        $conn = connectWithSubmittedDb($dbInput);
    } catch (Throwable $e) {
        $classified = classifyDatabaseError($e);
        sendJson(['error' => $classified['message']], 400);
    }
    $pdo = $conn['pdo'];

    // Verify required privileges strictly BEFORE changing schema
    $privs = dbCheckPrivileges($pdo);
    if ($privs['checked'] && !$privs['has_all_required']) {
        sendJson(['error' => 'Missing required MySQL privileges: ' . implode(', ', $privs['missing']) . '. Installation stopped safely.'], 400);
    }

    // Verify database identity (refuse unrelated non-empty DB!)
    $dbState = classifyTargetDatabase($pdo);
    if ($dbState['state'] === 'other_non_empty') {
        sendJson(['error' => 'Target database contains unrelated non-codiCature tables. Installation aborted to protect existing data.'], 409);
    }
    if ($dbState['is_installed']) {
        sendJson(['error' => 'This codiCature database is already installed and locked.'], 409);
    }

    if (!dbAcquireLock($pdo, 'codicature_install_lock', 30)) {
        sendJson(['error' => 'Another installation process is already running.'], 409);
    }

    try {
        // Backup existing codiCature tables before applying upgrades; ABORT if backup fails!
        if ($dbState['state'] === 'codicature' && $dbState['tables_count'] > 0) {
            $bkp = createDatabaseBackup($pdo, $config, 'Pre-Installer Upgrade Backup', 'Scheduled', $username);
            if (!$bkp['ok'] || empty($bkp['validated'])) {
                sendJson(['error' => 'Pre-installation backup failed (' . ($bkp['error'] ?: 'validation failed') . '). Aborted safely.'], 500);
            }
        }

        // Apply base schema non-destructively (CREATE TABLE IF NOT EXISTS only)
        $schemaPath = dirname(__DIR__) . '/codicature_schema.sql';
        if (!is_file($schemaPath) || !is_readable($schemaPath)) {
            sendJson(['error' => 'Schema file (codicature_schema.sql) is missing from server root.'], 500);
        }
        $schemaSql = file_get_contents($schemaPath);
        if ($schemaSql === false) {
            sendJson(['error' => 'Unable to read codicature_schema.sql.'], 500);
        }
        $schemaStatements = executeSqlStatements($pdo, $schemaSql);

        // Apply pending migrations safely (tracked, checksummed, locked)
        $migResult = runPendingMigrations(
            $pdo,
            $config,
            dirname(__DIR__) . '/migrations',
            $username,
            false,
            $dbState['state'] === 'codicature'
        );
        if (!$migResult['ok']) {
            sendJson(['error' => $migResult['error'] ?: 'Database migration failed during installation.'], 500);
        }

        // Normalize business & SMTP settings
        $companyName = cleanString($bizInput['company_name'] ?? 'codiCature', 160) ?: 'codiCature';
        $appUrl = rtrim(cleanString($bizInput['website_url'] ?? 'https://codicature.com', 200), '/') ?: 'https://codicature.com';
        $currency = strtoupper(preg_replace('/[^A-Z]/', '', cleanString($bizInput['currency'] ?? 'INR', 5))) ?: 'INR';
        $timezone = cleanString($bizInput['timezone'] ?? 'Asia/Kolkata', 64) ?: 'Asia/Kolkata';
        $businessEmail = cleanString($bizInput['email'] ?? 'info@codicature.com', 190);
        $logoUrl = cleanString($bizInput['logo_url'] ?? '', 255);
        $phone = cleanString($bizInput['phone'] ?? '', 40);
        $address = cleanString($bizInput['address'] ?? '', 300);
        $gstin = strtoupper(cleanString($bizInput['gstin'] ?? '', 20));

        $smtpSkipped = !empty($smtpInput['skip']);
        $smtpEnabled = !$smtpSkipped && !empty($smtpInput['enabled']) && trim((string)($smtpInput['host'] ?? '')) !== '';
        $smtpHost = trim((string)($smtpInput['host'] ?? 'smtp.hostinger.com'));
        $smtpPort = max(1, min(65535, (int)($smtpInput['port'] ?? 465)));
        $smtpEnc = strtolower((string)($smtpInput['encryption'] ?? ($smtpPort === 465 ? 'ssl' : 'tls')));
        $smtpUser = trim((string)($smtpInput['user'] ?? $businessEmail));
        $smtpPass = $smtpSkipped ? '' : (string)($smtpInput['pass'] ?? '');
        $smtpFromName = cleanString($smtpInput['from_name'] ?? $companyName, 120) ?: $companyName;
        $smtpFromEmail = cleanString($smtpInput['from_email'] ?? $smtpUser, 190) ?: $businessEmail;

        $effectiveConfig = array_merge($config, [
            'app_url'          => $appUrl,
            'timezone'         => $timezone,
            'default_currency' => $currency,
            'smtp'             => [
                'enabled'    => $smtpEnabled,
                'host'       => $smtpHost,
                'port'       => $smtpPort,
                'encryption' => $smtpEnc,
                'user'       => $smtpUser,
                'pass'       => $smtpPass,
                'from_name'  => $smtpFromName,
                'from_email' => $smtpFromEmail,
            ],
            'whatsapp' => ['enabled' => false, 'has_valid_creds' => false],
        ]);

        // Seed roles, permissions, menus, GST/non-GST settings, invoice sequences, rules & templates
        $seedCounts = seedApplicationDefaults($pdo, $effectiveConfig, $username);

        // Persist business & admin record transactionally (never overwrites existing workspace!)
        $pdo->beginTransaction();
        $userCount = (int)$pdo->query('SELECT COUNT(*) FROM users FOR UPDATE')->fetchColumn();
        if ($userCount > 0) {
            $pdo->rollBack();
            sendJson(['error' => 'Administrator account already exists. Installation locked.'], 409);
        }

        $passwordHash = password_hash($password, PASSWORD_DEFAULT);
        $pdo->prepare(
            'INSERT INTO users (username, email, password_hash, full_name, is_active, must_change_password)
             VALUES (:u, :e, :h, :n, 1, 0)'
        )->execute([
            ':u' => $username,
            ':e' => $adminEmail,
            ':h' => $passwordHash,
            ':n' => $fullName,
        ]);
        $adminId = (int)$pdo->lastInsertId();
        $pdo->prepare('INSERT IGNORE INTO user_roles (user_id, role_id) VALUES (:uid, "super_admin")')->execute([':uid' => $adminId]);

        $wsExists = (int)$pdo->query('SELECT COUNT(*) FROM workspace_store WHERE id = 1')->fetchColumn() > 0;
        if (!$wsExists && $initialWorkspace !== null) {
            unset($initialWorkspace['integrations']['smtp']['password'], $initialWorkspace['integrations']['whatsapp']['token']);
            if (isset($initialWorkspace['company']) && is_array($initialWorkspace['company'])) {
                $initialWorkspace['company']['brandName'] = $companyName;
                $initialWorkspace['company']['email'] = $businessEmail;
                if ($phone !== '') $initialWorkspace['company']['phone'] = $phone;
                if ($address !== '') $initialWorkspace['company']['address'] = $address;
                if ($gstin !== '') $initialWorkspace['company']['gstin'] = $gstin;
                if ($logoUrl !== '') $initialWorkspace['company']['logoUrl'] = $logoUrl;
            }
            if (isset($initialWorkspace['integrations']['smtp'])) {
                $initialWorkspace['integrations']['smtp']['enabled'] = $smtpEnabled;
                $initialWorkspace['integrations']['smtp']['host'] = $smtpHost;
                $initialWorkspace['integrations']['smtp']['port'] = $smtpPort;
                $initialWorkspace['integrations']['smtp']['encryption'] = $smtpEnc;
                $initialWorkspace['integrations']['smtp']['senderName'] = $smtpFromName;
                $initialWorkspace['integrations']['smtp']['senderEmail'] = $smtpFromEmail;
                $initialWorkspace['integrations']['smtp']['hasPasswordConfigured'] = $smtpPass !== '';
            }
            if (isset($initialWorkspace['integrations']['whatsapp'])) {
                $initialWorkspace['integrations']['whatsapp']['enabled'] = false;
                $initialWorkspace['integrations']['whatsapp']['hasTokenConfigured'] = false;
            }
            $pdo->prepare('INSERT INTO workspace_store (id, version, payload_json, updated_by) VALUES (1, 1, :json, :by)')
                ->execute([':json' => json_encode($initialWorkspace, JSON_UNESCAPED_UNICODE), ':by' => $username]);
            if (isset($initialWorkspace['theme']) && is_array($initialWorkspace['theme'])) {
                $pdo->prepare('INSERT IGNORE INTO theme_settings (id, tokens_json) VALUES (1, :j)')
                    ->execute([':j' => json_encode($initialWorkspace['theme'], JSON_UNESCAPED_UNICODE)]);
            }
            if (isset($initialWorkspace['company']) && is_array($initialWorkspace['company'])) {
                $pdo->prepare('INSERT IGNORE INTO company_settings (id, config_json) VALUES (1, :j)')
                    ->execute([':j' => json_encode($initialWorkspace['company'], JSON_UNESCAPED_UNICODE)]);
            }
        }

        // Generate cryptographically secure production secrets (NEVER echoed to browser!)
        $appSecret = bin2hex(random_bytes(32));
        $cronSecret = bin2hex(random_bytes(24));
        $waVerifyToken = bin2hex(random_bytes(20));
        $roots = resolveHostingRoots();
        $backupDir = (string)($config['backup_dir'] ?? ($roots['private_root'] . '/codicature_backups'));
        if (!isPathOutsidePublicRoot($backupDir)) {
            $backupDir = $roots['private_root'] . '/codicature_backups';
        }
        @mkdir($backupDir, 0700, true);
        @file_put_contents($backupDir . '/.htaccess', "Options -Indexes\nRequire all denied\n");
        $docsDir = (string)($config['private_docs_dir'] ?? ($roots['private_root'] . '/codicature_private_docs'));
        if (!isPathOutsidePublicRoot($docsDir)) {
            $docsDir = $roots['private_root'] . '/codicature_private_docs';
        }
        @mkdir($docsDir, 0700, true);
        @file_put_contents($docsDir . '/.htaccess', "Options -Indexes\nRequire all denied\n");

        $wwwOrigin = preg_replace('#^(https?://)(?!www\.)#i', '$1www.', $appUrl) ?: $appUrl;
        $allowedOrigins = $wwwOrigin !== $appUrl ? "{$appUrl},{$wwwOrigin}" : $appUrl;

        // Preserve any existing custom entries (e.g., DB_SOCKET) from the private .env file
        $existingEnvPairs = [];
        $envMeta = envLoaderMeta();
        if (!empty($envMeta['file_found']) && !empty($envMeta['file_path']) && is_file((string)$envMeta['file_path']) && is_readable((string)$envMeta['file_path'])) {
            $lines = @file((string)$envMeta['file_path'], FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if (is_array($lines)) {
                foreach ($lines as $rawLine) {
                    $line = trim($rawLine);
                    if ($line === '' || str_starts_with($line, '#')) {
                        continue;
                    }
                    $eqPos = strpos($line, '=');
                    if ($eqPos === false) {
                        continue;
                    }
                    $ek = trim(substr($line, 0, $eqPos));
                    $ev = trim(substr($line, $eqPos + 1));
                    if ($ek !== '' && preg_match('/^[A-Z0-9_]+$/i', $ek)) {
                        if ((str_starts_with($ev, '"') && str_ends_with($ev, '"') && strlen($ev) >= 2) ||
                            (str_starts_with($ev, "'") && str_ends_with($ev, "'") && strlen($ev) >= 2)) {
                            $ev = substr($ev, 1, -1);
                            $ev = str_replace(['\"', '\\\\'], ['"', '\\'], $ev);
                        }
                        $existingEnvPairs[$ek] = $ev;
                    }
                }
            }
        }

        // Write private .env strictly outside public_html (chmod 0600), clearing INSTALL_TOKEN permanently
        $envPairs = array_merge($existingEnvPairs, [
            'APP_ENV'                 => 'production',
            'APP_URL'                 => $appUrl,
            'APP_SECRET'              => $appSecret,
            'APP_TIMEZONE'            => $timezone,
            'DEFAULT_CURRENCY'        => $currency,
            'ALLOWED_ORIGINS'         => $allowedOrigins,
            'DB_ENGINE'               => 'mysql',
            'DB_HOST'                 => $conn['host'],
            'DB_PORT'                 => (string)$conn['port'],
            'DB_NAME'                 => $conn['name'],
            'DB_USER'                 => $conn['user'],
            'DB_PASS'                 => $conn['pass'],
            'DB_CHARSET'              => $conn['charset'],
            'TOKEN_TTL_HOURS'         => '8',
            'INSTALL_TOKEN'           => '',
            'CRON_SECRET'             => $cronSecret,
            'SMTP_ENABLED'            => $smtpEnabled ? 'true' : 'false',
            'SMTP_HOST'               => $smtpHost,
            'SMTP_PORT'               => (string)$smtpPort,
            'SMTP_ENCRYPTION'         => $smtpEnc,
            'SMTP_USER'               => $smtpUser,
            'SMTP_PASS'               => $smtpPass,
            'SMTP_FROM_NAME'          => $smtpFromName,
            'SMTP_FROM_EMAIL'         => $smtpFromEmail,
            'WA_ENABLED'              => 'false',
            'WA_BUSINESS_ACCOUNT_ID'  => '',
            'WA_PHONE_NUMBER_ID'      => '',
            'WA_TOKEN'                => '',
            'WA_WEBHOOK_VERIFY_TOKEN' => $waVerifyToken,
            'UPLOAD_MAX_BYTES'        => '20971520',
            'BACKUP_DIR'              => $backupDir,
            'VITE_API_BASE_URL'       => '/api',
        ]);
        $envWrite = writePrivateEnvFile($envPairs);
        if (!$envWrite['ok']) {
            $pdo->rollBack();
            sendJson(['error' => $envWrite['error']], 500);
        }

        // Lock installation permanently in MySQL + outside-web-root marker file
        $mysqlVer = (string)$pdo->query('SELECT VERSION()')->fetchColumn();
        $pdo->prepare(
            'INSERT INTO system_install_state (id, is_installed, schema_version, installed_at, installed_by, php_version, mysql_version, default_currency, timezone)
             VALUES (1, 1, :sv, NOW(), :by, :php, :mysql, :curr, :tz)
             ON DUPLICATE KEY UPDATE is_installed = 1, schema_version = VALUES(schema_version), installed_at = NOW(), installed_by = VALUES(installed_by)'
        )->execute([
            ':sv'    => CODICATURE_SCHEMA_VERSION,
            ':by'    => $username,
            ':php'   => PHP_VERSION,
            ':mysql' => $mysqlVer,
            ':curr'  => $currency,
            ':tz'    => $timezone,
        ]);
        $pdo->commit();
        $lockMarkerPath = resolveHostingRoots()['private_root'] . '/.codicature_installed';
        @file_put_contents($lockMarkerPath, date('c') . "\n");
        @chmod($lockMarkerPath, 0600);

        writeAuditLog($pdo, ['id' => $adminId, 'username' => $username], 'Web Installation Complete', 'System', 'codicature_schema.sql', [
            'schema_version'     => CODICATURE_SCHEMA_VERSION,
            'schema_statements'  => $schemaStatements,
            'migrations_applied' => array_map(fn($m) => (string)$m['file'], $migResult['applied_now']),
            'seed_counts'        => $seedCounts,
            'smtp_enabled'       => $smtpEnabled,
        ]);

        sendJson([
            'ok'                 => true,
            'message'            => 'codiCature installation completed. The installer is now permanently disabled.',
            'schema_version'     => CODICATURE_SCHEMA_VERSION,
            'schema_statements'  => $schemaStatements,
            'migrations_applied' => array_map(fn($m) => (string)$m['file'], $migResult['applied_now']),
            'admin_username'     => $username,
            'content_seeded'     => !$wsExists && $initialWorkspace !== null,
            'env_saved'          => true,
            'redirect_to'        => '/admin',
        ], 201);
    } finally {
        dbReleaseLock($pdo, 'codicature_install_lock');
    }
}

sendJson(['error' => 'Unsupported installer action.'], 404);
