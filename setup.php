<?php
declare(strict_types=1);

/**
 * codiCature Standalone One-Page Production Installer (/setup.php)
 *
 * Operates completely independently of React, Vite, JavaScript build assets,
 * or an initialized MySQL database. Accessible directly at:
 *   - https://codicature.com/setup.php        (compiled production root)
 *   - https://codicature.com/public/setup.php (raw repository layout)
 *
 * Reuses the existing centralized backend:
 *   - /api/env.php
 *   - /api/db.php
 *   - /api/auth_helper.php
 *   - /api/bootstrap_helper.php
 *   - /api/migration_runner.php
 *   - /api/install_core.php
 *
 * Safeguards:
 *   - HTTPS enforcement (redirects non-HTTPS outside localhost/127.0.0.1).
 *   - Constant-time INSTALL_TOKEN validation (never bypassed).
 *   - CSRF protection tied to an HttpOnly, SameSite=Strict PHP session.
 *   - File-backed per-client rate limiting for failed installation attempts.
 *   - Strictly verifies database is u732498060_codisite AND empty before DDL.
 *   - Never overwrites .env, resets databases, exposes credentials, or sends emails.
 *   - Permanently locks /setup.php, /install.php, /install, and /api/install.php.
 */

// ---------------------------------------------------------------------------
// 1. Security Headers & HTTPS Enforcement
// ---------------------------------------------------------------------------
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");

$rawHost = (string)($_SERVER['HTTP_HOST'] ?? '');
$hostOnly = strtolower(preg_replace('/:\d+$/', '', $rawHost) ?? '');
$isLocal = in_array($hostOnly, ['localhost', '127.0.0.1', '::1'], true);
$isHttps = (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off')
    || (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https')
    || ((int)($_SERVER['SERVER_PORT'] ?? 0) === 443);

if (!$isLocal && !$isHttps) {
    $safeHost = preg_replace('/[^a-zA-Z0-9.\-:]/', '', $rawHost);
    $reqMethod = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if ($reqMethod === 'GET' && $safeHost !== '') {
        $rawUri = str_replace(["\r", "\n"], '', (string)($_SERVER['REQUEST_URI'] ?? '/setup.php'));
        $reqUri = (str_starts_with($rawUri, '/') && !str_starts_with($rawUri, '//')) ? $rawUri : '/setup.php';
        header('Location: https://' . $safeHost . $reqUri, true, 301);
        exit;
    }
    http_response_code(403);
    exit('HTTPS is required to run codiCature setup.');
}

// ---------------------------------------------------------------------------
// 2. Hardened PHP Session for CSRF
// ---------------------------------------------------------------------------
session_name('cc_setup_sid');
session_set_cookie_params([
    'lifetime' => 1800,
    'path'     => '/',
    'secure'   => $isHttps,
    'httponly' => true,
    'samesite' => 'Strict',
]);
if (session_status() !== PHP_SESSION_ACTIVE) {
    session_start();
}

// ---------------------------------------------------------------------------
// 3. Load Shared Installation Backend (Single Source of Truth)
// ---------------------------------------------------------------------------
require_once __DIR__ . '/api/env.php';
require_once __DIR__ . '/api/db.php';
require_once __DIR__ . '/api/auth_helper.php';
require_once __DIR__ . '/api/bootstrap_helper.php';
require_once __DIR__ . '/api/migration_runner.php';
require_once __DIR__ . '/api/install_core.php';

function setupEsc(string $v): string
{
    return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function setupCsrfToken(): string
{
    if (empty($_SESSION['setup_csrf']) || !is_string($_SESSION['setup_csrf'])) {
        $_SESSION['setup_csrf'] = bin2hex(random_bytes(24));
    }
    return $_SESSION['setup_csrf'];
}

function setupVerifyCsrf(string $provided): bool
{
    $expected = (string)($_SESSION['setup_csrf'] ?? '');
    return $expected !== '' && $provided !== '' && hash_equals($expected, $provided);
}

/**
 * File-backed per-client rate limiting (works before MySQL tables exist).
 * Max 8 failed attempts per 15-minute rolling window.
 */
function setupRateLimitPath(): string
{
    $roots = resolveHostingRoots();
    $baseDir = (!empty($roots['private_root']) && @is_dir($roots['private_root']) && @is_writable($roots['private_root']))
        ? $roots['private_root']
        : sys_get_temp_dir();
    $ip = (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $key = hash('sha256', 'codicature_setup_rl|' . $ip);
    return rtrim($baseDir, '/\\') . '/.cc_setup_rl_' . substr($key, 0, 24);
}

/**
 * @return array{blocked:bool, attempts:int, retry_after_sec:int}
 */
function setupCheckRateLimit(): array
{
    $window = 900; // 15 minutes
    $maxAttempts = 8;
    $path = setupRateLimitPath();
    $now = time();
    if (!@is_file($path)) {
        return ['blocked' => false, 'attempts' => 0, 'retry_after_sec' => 0];
    }
    $raw = @file_get_contents($path);
    $timestamps = is_string($raw) ? json_decode($raw, true) : [];
    if (!is_array($timestamps)) {
        $timestamps = [];
    }
    $recent = array_values(array_filter($timestamps, static fn($ts) => is_int($ts) && ($now - $ts) < $window));
    if (count($recent) >= $maxAttempts) {
        $oldest = min($recent);
        return ['blocked' => true, 'attempts' => count($recent), 'retry_after_sec' => max(1, $window - ($now - $oldest))];
    }
    return ['blocked' => false, 'attempts' => count($recent), 'retry_after_sec' => 0];
}

function setupRecordFailedAttempt(): void
{
    $window = 900;
    $path = setupRateLimitPath();
    $now = time();
    $fp = @fopen($path, 'c+');
    if ($fp === false) {
        return;
    }
    if (@flock($fp, LOCK_EX)) {
        $raw = stream_get_contents($fp);
        $timestamps = is_string($raw) && $raw !== '' ? json_decode($raw, true) : [];
        if (!is_array($timestamps)) {
            $timestamps = [];
        }
        $recent = array_values(array_filter($timestamps, static fn($ts) => is_int($ts) && ($now - $ts) < $window));
        $recent[] = $now;
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($recent));
        fflush($fp);
        @flock($fp, LOCK_UN);
    }
    fclose($fp);
    @chmod($path, 0600);
}

function setupClearRateLimit(): void
{
    $path = setupRateLimitPath();
    if (@is_file($path)) {
        @unlink($path);
    }
}

// ---------------------------------------------------------------------------
// 4. Read Current Configuration & Lock State
// ---------------------------------------------------------------------------
$config = getAppConfig();
$locked = isInstallationLocked($config);
$tokenConfigured = strlen((string)($config['install_token'] ?? '')) >= 12;
$envMeta = envLoaderMeta();
$envFound = !empty($envMeta['file_found']);

$error = '';
$installResult = null;
$httpStatus = 200;

if ($locked) {
    $httpStatus = 409;
    http_response_code(409);
}

// Strictly read-only preflight check against existing private .env database
$preflight = $locked ? null : inspectExistingEnvDatabase($config, EXPECTED_PROD_DB_NAME);

// ---------------------------------------------------------------------------
// 5. Handle Authorized POST Submission
// ---------------------------------------------------------------------------
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
if ($method === 'POST') {
    if ($locked) {
        $httpStatus = 409;
        $error = 'Installation is already completed and permanently locked.';
    } elseif (!setupVerifyCsrf((string)($_POST['csrf_token'] ?? ''))) {
        $httpStatus = 403;
        $error = 'Invalid or expired form session. Refresh the page and try again.';
    } else {
        $rl = setupCheckRateLimit();
        if ($rl['blocked']) {
            $mins = (int)ceil($rl['retry_after_sec'] / 60);
            $httpStatus = 429;
            $error = "Too many failed installation attempts. Try again in {$mins} minute(s).";
        } elseif (!$tokenConfigured) {
            $httpStatus = 403;
            $error = 'INSTALL_TOKEN (at least 12 characters) must be configured in your private server .env file before installing.';
        } else {
            $providedToken = trim((string)($_POST['install_token'] ?? ''));
            if (!verifyConfiguredInstallToken($config, $providedToken)) {
                setupRecordFailedAttempt();
                $httpStatus = 403;
                $error = 'Invalid installation token. Check INSTALL_TOKEN in your private server .env file.';
            } else {
                $password = (string)($_POST['admin_password'] ?? '');
                $confirmPassword = (string)($_POST['admin_password_confirm'] ?? '');
                if ($password !== $confirmPassword) {
                    $httpStatus = 400;
                    $error = 'Administrator password and confirmation do not match.';
                } else {
                    $res = executeAuthorizedEnvInstall(
                        $config,
                        [
                            'username'  => $_POST['admin_username'] ?? 'admin',
                            'full_name' => $_POST['admin_full_name'] ?? '',
                            'email'     => $_POST['admin_email'] ?? '',
                            'password'  => $password,
                        ],
                        [
                            'company_name' => 'codiCature',
                            'website_url'  => (string)($config['app_url'] ?: 'https://codicature.com'),
                            'currency'     => (string)($config['default_currency'] ?: 'INR'),
                            'timezone'     => (string)($config['timezone'] ?: 'Asia/Kolkata'),
                            'email'        => (string)($config['smtp']['from_email'] ?: ($_POST['admin_email'] ?? 'info@codicature.com')),
                        ],
                        null,
                        EXPECTED_PROD_DB_NAME
                    );

                    if (!empty($res['ok'])) {
                        setupClearRateLimit();
                        session_regenerate_id(true);
                        $_SESSION = [];
                        $installResult = $res;
                        $locked = true;
                        $httpStatus = 200;
                    } else {
                        $httpStatus = (int)($res['status'] ?? 400);
                        $error = (string)($res['error'] ?? 'Installation failed safely. Check Hostinger PHP error logs.');
                    }
                }
            }
        }
    }
    http_response_code($httpStatus);
}

$csrf = setupCsrfToken();
$oldUser = setupEsc((string)($_POST['admin_username'] ?? 'admin'));
$oldName = setupEsc((string)($_POST['admin_full_name'] ?? ''));
$oldEmail = setupEsc((string)($_POST['admin_email'] ?? ''));
$readyToInstall = is_array($preflight) && !empty($preflight['ready_to_install']);
$dbConnected = is_array($preflight) && !empty($preflight['database_connected']);
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <?php if ($installResult !== null): ?>
    <meta http-equiv="refresh" content="6;url=/admin">
  <?php endif; ?>
  <title>codiCature Setup — Production Installer</title>
  <style>
    :root {
      --bg: #f5f5f7;
      --surface: #ffffff;
      --text: #1d1d1f;
      --muted: #6e6e73;
      --line: rgba(29,29,31,0.10);
      --navy: #123b5d;
      --navy-dark: #0d2b45;
      --blue: #007aff;
      --ok-bg: #ecfdf5;
      --ok-bd: rgba(16,185,129,0.28);
      --ok-tx: #065f46;
      --warn-bg: #fffbeb;
      --warn-bd: rgba(245,158,11,0.34);
      --warn-tx: #92400e;
      --err-bg: #fef2f2;
      --err-bd: rgba(220,38,38,0.24);
      --err-tx: #991b1b;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .wrap {
      max-width: 720px;
      margin: 36px auto;
      padding: 0 16px 48px;
    }
    .brand {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      margin-bottom: 22px;
    }
    .logo {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      background: var(--navy);
      color: #fff;
      font-weight: 700;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      letter-spacing: -0.02em;
    }
    .brand-title { font-weight: 700; font-size: 18px; letter-spacing: -0.02em; }
    .brand-sub { font-size: 12px; color: var(--muted); }
    .card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 24px;
      padding: 28px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.035);
      margin-bottom: 18px;
    }
    h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.025em; }
    h2 { margin: 0 0 10px; font-size: 16px; letter-spacing: -0.01em; }
    p.lead { margin: 0; font-size: 14px; color: var(--muted); }
    .status-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-top: 18px;
    }
    .stat {
      background: var(--bg);
      border-radius: 14px;
      padding: 11px 13px;
      font-size: 12px;
    }
    .stat .k { display: block; color: var(--muted); font-size: 11px; margin-bottom: 2px; }
    .stat .v { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600; font-size: 12.5px; }
    .v-ok { color: var(--ok-tx); }
    .v-err { color: var(--err-tx); }
    .v-warn { color: var(--warn-tx); }
    .alert {
      margin-top: 16px;
      border-radius: 14px;
      padding: 12px 14px;
      font-size: 13px;
      border: 1px solid transparent;
    }
    .alert-ok { background: var(--ok-bg); border-color: var(--ok-bd); color: var(--ok-tx); }
    .alert-warn { background: var(--warn-bg); border-color: var(--warn-bd); color: var(--warn-tx); }
    .alert-err { background: var(--err-bg); border-color: var(--err-bd); color: var(--err-tx); }
    .fields {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-top: 14px;
    }
    @media (max-width: 560px) {
      .fields { grid-template-columns: 1fr; }
      .card { padding: 22px; }
    }
    .full { grid-column: 1 / -1; }
    label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: #3a3a3c;
      margin-bottom: 5px;
    }
    input[type="text"],
    input[type="email"],
    input[type="password"] {
      width: 100%;
      padding: 11px 13px;
      border: 1px solid rgba(29,29,31,0.16);
      border-radius: 12px;
      font-size: 14px;
      color: var(--text);
      background: #fff;
      transition: border-color .15s, box-shadow .15s;
    }
    input:focus {
      outline: none;
      border-color: var(--blue);
      box-shadow: 0 0 0 3px rgba(0,122,255,0.14);
    }
    .hint {
      font-size: 11.5px;
      color: var(--muted);
      margin-top: 4px;
    }
    .actions {
      margin-top: 22px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: none;
      border-radius: 999px;
      padding: 12px 26px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
    }
    .btn-primary { background: var(--navy); color: #fff; }
    .btn-primary:hover { background: var(--navy-dark); }
    .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-secondary { background: #e8e8ed; color: var(--text); }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      background: rgba(0,0,0,0.055);
      padding: 1px 5px;
      border-radius: 5px;
    }
    footer {
      text-align: center;
      font-size: 12px;
      color: var(--muted);
      margin-top: 8px;
    }
    .divider {
      height: 1px;
      background: var(--line);
      margin: 22px 0;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="brand">
      <div class="logo">cC</div>
      <div>
        <div class="brand-title">codiCature Setup</div>
        <div class="brand-sub">Direct Production Database Installer</div>
      </div>
    </div>

    <?php if ($installResult !== null):
      $diag = is_array($installResult['diagnostics'] ?? null) ? $installResult['diagnostics'] : [];
    ?>
      <div class="card">
        <h1>codiCature Is Installed</h1>
        <p class="lead">Your production database is initialized, your administrator account is ready, and all setup endpoints are now permanently locked.</p>

        <div class="alert alert-ok">
          <strong>Completed safely:</strong> Existing <code>.env</code> credentials were preserved untouched, zero customer emails were sent, and both <code>/setup.php</code> and <code>/install</code> are now permanently disabled.
        </div>

        <div class="status-grid">
          <div class="stat"><span class="k">Database</span><span class="v v-ok"><?= setupEsc((string)($diag['database_name'] ?? EXPECTED_PROD_DB_NAME)) ?></span></div>
          <div class="stat"><span class="k">SELECT 1 Check</span><span class="v v-ok"><?= !empty($diag['select_1_ok']) ? 'Passed' : 'Checked' ?></span></div>
          <div class="stat"><span class="k">Tables Created</span><span class="v v-ok"><?= (int)($diag['total_tables'] ?? 0) ?> / <?= (int)($diag['required_tables_count'] ?? 62) ?></span></div>
          <div class="stat"><span class="k">Missing Tables</span><span class="v v-ok"><?= (int)($diag['missing_tables_count'] ?? 0) ?></span></div>
          <div class="stat"><span class="k">Migrations Applied</span><span class="v v-ok"><?= count((array)($installResult['migrations_applied'] ?? [])) ?> (<?= (int)($diag['pending_migrations_count'] ?? 0) ?> pending)</span></div>
          <div class="stat"><span class="k">Schema Version</span><span class="v"><?= setupEsc((string)($diag['schema_version'] ?? '')) ?></span></div>
          <div class="stat"><span class="k">Admin Username</span><span class="v"><?= setupEsc((string)($installResult['admin_username'] ?? '')) ?></span></div>
          <div class="stat"><span class="k">Readiness State</span><span class="v v-ok"><?= setupEsc((string)($diag['readiness_state'] ?? 'initialized')) ?></span></div>
          <div class="stat"><span class="k">Roles / Perms</span><span class="v"><?= (int)($diag['roles_count'] ?? 0) ?> / <?= (int)($diag['permissions_count'] ?? 0) ?></span></div>
          <div class="stat"><span class="k">Settings / Seq.</span><span class="v"><?= (int)($diag['system_settings_count'] ?? 0) ?> / <?= (int)($diag['invoice_sequences_count'] ?? 0) ?></span></div>
          <div class="stat"><span class="k">Nav / Pages</span><span class="v"><?= (int)($diag['navigation_items_count'] ?? 0) ?> / <?= (int)($diag['pages_count'] ?? 0) ?></span></div>
          <div class="stat"><span class="k">Templates</span><span class="v"><?= (int)($diag['notification_templates_count'] ?? 0) ?> notif · <?= (int)($diag['invoice_templates_count'] ?? 0) ?> inv</span></div>
        </div>

        <p class="hint" style="margin-top:16px;">Redirecting automatically to <code>/admin</code> in 6 seconds…</p>
        <div class="actions">
          <a class="btn btn-primary" href="/admin">Go to Admin Console (/admin)</a>
          <a class="btn btn-secondary" href="/">View Public Website</a>
        </div>
      </div>

    <?php elseif ($locked): ?>
      <div class="card">
        <h1>Installation Locked</h1>
        <p class="lead">codiCature is already installed on this server. To protect your database and business records, <code>/setup.php</code> and all other installer endpoints are permanently disabled.</p>
        <?php if (str_starts_with((string)($_SERVER['SCRIPT_NAME'] ?? ''), '/public/')): ?>
          <div class="alert alert-warn">
            <strong>Deployment branch notice:</strong> This page is currently served from <code>/public/setup.php</code> (the raw <code>main</code> source branch). In Hostinger hPanel &rarr; Git, switch the deployment branch to <code>production</code> so <code>/</code>, <code>/admin</code>, <code>/setup.php</code>, and <code>/api/</code> serve from the web root.
          </div>
        <?php endif; ?>
        <div class="actions">
          <a class="btn btn-primary" href="/admin">Go to Admin Console (/admin)</a>
          <a class="btn btn-secondary" href="/">View Public Website</a>
        </div>
      </div>

    <?php else: ?>
      <div class="card">
        <h1>Install codiCature</h1>
        <p class="lead">Complete this one-time setup using your existing server <code>.env</code> database connection. Your credentials will not be displayed or overwritten.</p>

        <div class="status-grid">
          <div class="stat">
            <span class="k">Database Connection</span>
            <span class="v <?= $dbConnected ? 'v-ok' : 'v-err' ?>"><?= $dbConnected ? 'Connected' : 'Unavailable' ?></span>
          </div>
          <div class="stat">
            <span class="k">Installation Readiness</span>
            <span class="v <?= $readyToInstall ? 'v-ok' : 'v-warn' ?>"><?= $readyToInstall ? 'Ready to Install' : 'Check Required' ?></span>
          </div>
          <div class="stat">
            <span class="k">Target Database</span>
            <span class="v <?= !empty($preflight['database_match']) ? 'v-ok' : 'v-err' ?>"><?= setupEsc(EXPECTED_PROD_DB_NAME) ?></span>
          </div>
          <div class="stat">
            <span class="k">Database State</span>
            <span class="v <?= !empty($preflight['is_empty']) ? 'v-ok' : 'v-err' ?>">
              <?= !empty($preflight['is_empty']) ? 'Empty (0 tables)' : ($dbConnected ? (int)($preflight['total_tables'] ?? 0) . ' existing' : '—') ?>
            </span>
          </div>
          <div class="stat">
            <span class="k">Tables / Migrations</span>
            <span class="v"><?= (int)($preflight['required_tables_count'] ?? 62) ?> tables · <?= (int)($preflight['pending_migrations_count'] ?? 3) ?> pending</span>
          </div>
          <div class="stat">
            <span class="k">Privileges</span>
            <span class="v <?= !empty($preflight['privileges_verified']) ? 'v-ok' : 'v-err' ?>"><?= !empty($preflight['privileges_verified']) ? 'Verified' : 'Unverified' ?></span>
          </div>
          <div class="stat">
            <span class="k">Private .env File</span>
            <span class="v <?= $envFound ? 'v-ok' : 'v-err' ?>"><?= $envFound ? 'Found (preserved)' : 'Missing' ?></span>
          </div>
          <div class="stat">
            <span class="k">Install Token</span>
            <span class="v <?= $tokenConfigured ? 'v-ok' : 'v-err' ?>"><?= $tokenConfigured ? 'Configured' : 'Missing' ?></span>
          </div>
        </div>

        <?php if ($error !== ''): ?>
          <div class="alert alert-err" role="alert"><?= setupEsc($error) ?></div>
        <?php elseif (!$readyToInstall && is_array($preflight) && !empty($preflight['error'])): ?>
          <div class="alert alert-err" role="alert"><?= setupEsc((string)$preflight['error']) ?></div>
        <?php elseif ($readyToInstall): ?>
          <div class="alert alert-ok">Ready: Connected to empty database <code><?= setupEsc(EXPECTED_PROD_DB_NAME) ?></code> (PHP <?= setupEsc(PHP_VERSION) ?>, <?= (int)($preflight['connection_time_ms'] ?? 0) ?> ms).</div>
        <?php endif; ?>

        <div class="divider"></div>

        <form method="post" action="" autocomplete="off">
          <input type="hidden" name="csrf_token" value="<?= setupEsc($csrf) ?>">

          <h2>Authorization &amp; Administrator Account</h2>
          <div class="fields">
            <div class="full">
              <label for="install_token">Installation Token</label>
              <input id="install_token" name="install_token" type="password" required autocomplete="off" placeholder="Enter your configured INSTALL_TOKEN">
              <div class="hint">Verified in constant time against your private server <code>.env</code>. Never bypassed or displayed.</div>
            </div>

            <div>
              <label for="admin_username">Administrator Username</label>
              <input id="admin_username" name="admin_username" type="text" required minlength="3" maxlength="40" value="<?= $oldUser ?>">
            </div>

            <div>
              <label for="admin_full_name">Administrator Full Name</label>
              <input id="admin_full_name" name="admin_full_name" type="text" required maxlength="140" value="<?= $oldName ?>" placeholder="e.g. Sharath Nazre">
            </div>

            <div class="full">
              <label for="admin_email">Administrator Email</label>
              <input id="admin_email" name="admin_email" type="email" required maxlength="190" value="<?= $oldEmail ?>" placeholder="admin@codicature.com">
            </div>

            <div>
              <label for="admin_password">Administrator Password</label>
              <input id="admin_password" name="admin_password" type="password" required minlength="10" autocomplete="new-password" placeholder="Min 10 chars, upper, lower, number">
            </div>

            <div>
              <label for="admin_password_confirm">Confirm Password</label>
              <input id="admin_password_confirm" name="admin_password_confirm" type="password" required minlength="10" autocomplete="new-password" placeholder="Re-enter password">
            </div>
          </div>

          <div class="actions">
            <button type="submit" class="btn btn-primary" <?= $readyToInstall ? '' : 'disabled' ?>>Install Application</button>
            <span class="hint" style="margin:0;">Creates all 62 tables, applies pending migrations, seeds defaults, creates your admin login, and permanently locks setup.</span>
          </div>
        </form>
      </div>
    <?php endif; ?>

    <footer>codiCature Production Setup · Zero credentials exposed · No external assets required</footer>
  </div>
</body>
</html>
