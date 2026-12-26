<?php
declare(strict_types=1);

/**
 * codiCature Standalone PHP Installation Wizard (/install.php)
 *
 * Operates completely independently of React, Vite, or JavaScript.
 * Works identically on Hostinger at:
 *   - https://codicature.com/install.php        (compiled production branch)
 *   - https://codicature.com/public/install.php (raw repository layout)
 *
 * Security Invariants:
 *   - Always verifies INSTALL_TOKEN in constant time (never bypassed).
 *   - Uses strict CSRF protection tied to an HttpOnly, SameSite=Strict PHP session.
 *   - Never overwrites .env, resets existing databases, exposes credentials,
 *     or sends automated emails to customers.
 *   - Permanently locks itself after successful installation.
 */

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store, no-cache, must-revalidate');

$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

session_name('cc_installer_sid');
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

require_once __DIR__ . '/api/env.php';
require_once __DIR__ . '/api/db.php';
require_once __DIR__ . '/api/auth_helper.php';
require_once __DIR__ . '/api/bootstrap_helper.php';
require_once __DIR__ . '/api/migration_runner.php';
require_once __DIR__ . '/api/install_core.php';

function esc(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function getCsrfToken(): string
{
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(24));
    }
    return $_SESSION['csrf_token'];
}

function checkCsrfToken(string $provided): bool
{
    $expected = (string)($_SESSION['csrf_token'] ?? '');
    return $expected !== '' && $provided !== '' && hash_equals($expected, $provided);
}

$config = getAppConfig();
$locked = isInstallationLocked($config);
$tokenConfigured = strlen((string)($config['install_token'] ?? '')) >= 12;

$error = '';
$installResult = null;
$preflight = null;
$csrf = getCsrfToken();

// Ensure any completed session is cleared if already locked
if ($locked && empty($_SESSION['install_just_completed'])) {
    http_response_code(409);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$postAction = (string)($_POST['action'] ?? '');

// Handle POST actions strictly when unlocked
if ($method === 'POST' && !$locked) {
    if (!checkCsrfToken((string)($_POST['csrf_token'] ?? ''))) {
        $error = 'Invalid or expired form session. Refresh this page and try again.';
    } elseif ($postAction === 'verify_token') {
        $provided = trim((string)($_POST['install_token'] ?? ''));
        if (!verifyConfiguredInstallToken($config, $provided)) {
            $error = 'Invalid installation token. Check INSTALL_TOKEN in your private server .env file.';
        } else {
            session_regenerate_id(true);
            $_SESSION['verified_token_hash'] = hash('sha256', $provided);
            $_SESSION['csrf_token'] = bin2hex(random_bytes(24));
            $csrf = $_SESSION['csrf_token'];
        }
    } elseif ($postAction === 'logout_installer') {
        $_SESSION = [];
        session_destroy();
        header('Location: ' . strtok((string)($_SERVER['REQUEST_URI'] ?? '/install.php'), '?'));
        exit;
    } elseif ($postAction === 'install_database') {
        $expectedHash = hash('sha256', (string)($config['install_token'] ?? ''));
        $sessHash = (string)($_SESSION['verified_token_hash'] ?? '');
        if (!$tokenConfigured || $sessHash === '' || !hash_equals($expectedHash, $sessHash)) {
            $error = 'Your installation token session has expired. Unlock the installer again.';
            unset($_SESSION['verified_token_hash']);
        } else {
            $confirmPass = (string)($_POST['admin_password_confirm'] ?? '');
            $pass = (string)($_POST['admin_password'] ?? '');
            if ($pass !== $confirmPass) {
                $error = 'Administrator passwords do not match.';
            } elseif (empty($_POST['confirm_empty_db'])) {
                $error = 'Confirm that you are initializing the empty u732498060_codisite database.';
            } else {
                $res = executeAuthorizedEnvInstall(
                    $config,
                    [
                        'username'  => $_POST['admin_username'] ?? '',
                        'full_name' => $_POST['admin_full_name'] ?? '',
                        'email'     => $_POST['admin_email'] ?? '',
                        'password'  => $pass,
                    ],
                    [
                        'company_name' => $_POST['company_name'] ?? 'codiCature',
                        'website_url'  => $_POST['website_url'] ?? 'https://codicature.com',
                        'currency'     => $_POST['currency'] ?? 'INR',
                        'timezone'     => $_POST['timezone'] ?? 'Asia/Kolkata',
                        'email'        => $_POST['biz_email'] ?? 'info@codicature.com',
                        'phone'        => $_POST['biz_phone'] ?? '',
                        'address'      => $_POST['biz_address'] ?? 'Tamil Nadu, India',
                        'gstin'        => $_POST['biz_gstin'] ?? '',
                    ],
                    null,
                    EXPECTED_PROD_DB_NAME
                );
                if (!empty($res['ok'])) {
                    $installResult = $res;
                    $locked = true;
                    unset($_SESSION['verified_token_hash']);
                    $_SESSION['install_just_completed'] = true;
                } else {
                    $error = (string)($res['error'] ?? 'Installation failed safely.');
                }
            }
        }
    }
}

$tokenVerified = false;
if (!$locked && $tokenConfigured && !empty($_SESSION['verified_token_hash'])) {
    $expectedHash = hash('sha256', (string)($config['install_token'] ?? ''));
    $tokenVerified = hash_equals($expectedHash, (string)$_SESSION['verified_token_hash']);
}

if ($tokenVerified) {
    $preflight = inspectExistingEnvDatabase($config, EXPECTED_PROD_DB_NAME);
}

$formVal = static fn(string $key, string $default = ''): string => esc((string)($_POST[$key] ?? $default));
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>codiCature Setup — Standalone PHP Installer</title>
  <style>
    :root {
      --bg: #f5f5f7;
      --surface: #ffffff;
      --text: #1d1d1f;
      --muted: #6e6e73;
      --line: rgba(29,29,31,0.10);
      --navy: #123b5d;
      --blue: #007aff;
      --ok-bg: #ecfdf5;
      --ok-bd: rgba(16,185,129,0.30);
      --ok-tx: #065f46;
      --warn-bg: #fffbeb;
      --warn-bd: rgba(245,158,11,0.35);
      --warn-tx: #92400e;
      --err-bg: #fef2f2;
      --err-bd: rgba(220,38,38,0.25);
      --err-tx: #991b1b;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header {
      background: rgba(255,255,255,0.88);
      border-bottom: 1px solid var(--line);
      padding: 14px 20px;
    }
    .hdr-inner {
      max-width: 920px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 36px; height: 36px; border-radius: 10px;
      background: var(--navy); color: #fff; font-weight: 700;
      display: flex; align-items: center; justify-content: center; font-size: 14px;
    }
    main { max-width: 920px; margin: 28px auto; padding: 0 16px 48px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 22px;
      padding: 28px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.03);
      margin-bottom: 20px;
    }
    h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.02em; }
    h2 { margin: 0 0 10px; font-size: 17px; }
    p.sub { margin: 0; font-size: 14px; color: var(--muted); }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    .stat {
      background: var(--bg);
      border-radius: 14px;
      padding: 12px 14px;
      font-size: 12px;
    }
    .stat span { display: block; color: var(--muted); margin-bottom: 3px; }
    .stat strong { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
    .alert {
      border-radius: 14px;
      padding: 12px 15px;
      font-size: 13px;
      margin-top: 16px;
      border: 1px solid transparent;
    }
    .alert-ok { background: var(--ok-bg); border-color: var(--ok-bd); color: var(--ok-tx); }
    .alert-warn { background: var(--warn-bg); border-color: var(--warn-bd); color: var(--warn-tx); }
    .alert-err { background: var(--err-bg); border-color: var(--err-bd); color: var(--err-tx); }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 14px;
      margin-top: 14px;
    }
    .full { grid-column: 1 / -1; }
    label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 5px;
      color: #3a3a3c;
    }
    input[type="text"], input[type="email"], input[type="password"], input[type="url"], select {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid rgba(29,29,31,0.16);
      border-radius: 11px;
      font-size: 14px;
      background: #fff;
      color: var(--text);
    }
    input:focus, select:focus {
      outline: none;
      border-color: var(--blue);
      box-shadow: 0 0 0 3px rgba(0,122,255,0.14);
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border: none;
      border-radius: 999px;
      padding: 11px 22px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
    }
    .btn-primary { background: var(--navy); color: #fff; }
    .btn-primary:hover { background: #0d2b45; }
    .btn-secondary { background: #e8e8ed; color: var(--text); }
    .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; }
    .check-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      margin-top: 16px;
      font-size: 13px;
      background: var(--bg);
      padding: 12px 14px;
      border-radius: 12px;
    }
    footer { text-align: center; font-size: 12px; color: var(--muted); padding: 12px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: rgba(0,0,0,0.05); padding: 2px 5px; border-radius: 5px; }
  </style>
</head>
<body>
  <header>
    <div class="hdr-inner">
      <div class="brand">
        <div class="logo">cC</div>
        <div>
          <div style="font-weight:700;font-size:14px;">codiCature Setup</div>
          <div style="font-size:12px;color:#6e6e73;">Standalone PHP Installer (Independent of React &amp; Vite)</div>
        </div>
      </div>
      <a class="btn btn-secondary" style="padding:7px 14px;font-size:12px;" href="/">Back to Website</a>
    </div>
  </header>

  <main>
    <?php if ($installResult !== null):
      $diag = is_array($installResult['diagnostics'] ?? null) ? $installResult['diagnostics'] : [];
    ?>
      <div class="card">
        <h1>Database Initialized &amp; Installer Locked</h1>
        <p class="sub"><?= esc((string)($installResult['message'] ?? 'codiCature is now installed.')) ?></p>

        <div class="alert alert-ok">
          <strong>Completed safely:</strong> All required tables were created, pending migrations applied, defaults initialized, and the initial Super Administrator account (<code><?= esc((string)($installResult['admin_username'] ?? '')) ?></code>) was created. Your existing <code>.env</code> file was preserved untouched and zero emails were sent to customers.
        </div>

        <div class="grid">
          <div class="stat"><span>Database</span><strong><?= esc((string)($diag['database_name'] ?? EXPECTED_PROD_DB_NAME)) ?></strong></div>
          <div class="stat"><span>SELECT 1 Check</span><strong><?= !empty($diag['select_1_ok']) ? 'Passed' : 'Check' ?></strong></div>
          <div class="stat"><span>Tables Created</span><strong><?= (int)($diag['total_tables'] ?? 0) ?> / <?= (int)($diag['required_tables_count'] ?? 62) ?></strong></div>
          <div class="stat"><span>Missing Tables</span><strong><?= (int)($diag['missing_tables_count'] ?? 0) ?></strong></div>
          <div class="stat"><span>Migrations Applied</span><strong><?= count((array)($installResult['migrations_applied'] ?? [])) ?> (<?= (int)($diag['pending_migrations_count'] ?? 0) ?> pending)</strong></div>
          <div class="stat"><span>Schema Version</span><strong><?= esc((string)($diag['schema_version'] ?? '')) ?></strong></div>
          <div class="stat"><span>Privileges Verified</span><strong><?= !empty($diag['privileges_verified']) ? 'Yes' : 'No' ?></strong></div>
          <div class="stat"><span>Readiness State</span><strong><?= esc((string)($diag['readiness_state'] ?? 'initialized')) ?></strong></div>
          <div class="stat"><span>Roles / Permissions</span><strong><?= (int)($diag['roles_count'] ?? 0) ?> / <?= (int)($diag['permissions_count'] ?? 0) ?></strong></div>
          <div class="stat"><span>Settings / Sequences</span><strong><?= (int)($diag['system_settings_count'] ?? 0) ?> / <?= (int)($diag['invoice_sequences_count'] ?? 0) ?></strong></div>
          <div class="stat"><span>Nav Items / Pages</span><strong><?= (int)($diag['navigation_items_count'] ?? 0) ?> / <?= (int)($diag['pages_count'] ?? 0) ?></strong></div>
          <div class="stat"><span>Notification Templates</span><strong><?= (int)($diag['notification_templates_count'] ?? 0) ?></strong></div>
        </div>

        <div style="margin-top:22px;display:flex;flex-wrap:wrap;gap:12px;">
          <a class="btn btn-primary" href="/admin">Go to Admin Console (/admin)</a>
          <a class="btn btn-secondary" href="/">View Public Website</a>
        </div>
      </div>

    <?php elseif ($locked): ?>
      <div class="card">
        <h1>Installation Already Completed &amp; Locked</h1>
        <p class="sub">codiCature is already installed and this standalone installer is permanently disabled to protect your database and business records.</p>
        <div style="margin-top:20px;display:flex;flex-wrap:wrap;gap:12px;">
          <a class="btn btn-primary" href="/admin">Go to Admin Console</a>
          <a class="btn btn-secondary" href="/">View Public Website</a>
        </div>
      </div>

    <?php elseif (!$tokenConfigured): ?>
      <div class="card">
        <h1>One-Time INSTALL_TOKEN Required</h1>
        <p class="sub">Configure a strong <code>INSTALL_TOKEN</code> (at least 12 characters) in your private server <code>.env</code> outside <code>public_html</code> before running setup.</p>
        <div class="alert alert-warn">No credentials are displayed or modified by this page.</div>
      </div>

    <?php elseif (!$tokenVerified): ?>
      <div class="card" style="max-width:520px;margin:20px auto;">
        <h1>Unlock Database Installer</h1>
        <p class="sub">Enter the temporary <code>INSTALL_TOKEN</code> configured in your private Hostinger <code>.env</code> file.</p>
        <?php if ($error !== ''): ?>
          <div class="alert alert-err"><?= esc($error) ?></div>
        <?php endif; ?>
        <form method="post" autocomplete="off" style="margin-top:18px;">
          <input type="hidden" name="csrf_token" value="<?= esc($csrf) ?>">
          <input type="hidden" name="action" value="verify_token">
          <label for="install_token">Installation Token</label>
          <input id="install_token" name="install_token" type="password" required placeholder="Paste INSTALL_TOKEN" autocomplete="off">
          <div style="margin-top:16px;">
            <button class="btn btn-primary" type="submit" style="width:100%;">Verify Token &amp; Inspect Database</button>
          </div>
        </form>
      </div>

    <?php else: ?>
      <div class="card">
        <div style="display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:12px;">
          <div>
            <h1>Authorized Database Installation</h1>
            <p class="sub">Uses your existing working <code>.env</code> MySQL connection without overwriting credentials or sending customer emails.</p>
          </div>
          <form method="post">
            <input type="hidden" name="csrf_token" value="<?= esc($csrf) ?>">
            <input type="hidden" name="action" value="logout_installer">
            <button class="btn btn-secondary" type="submit" style="padding:7px 14px;font-size:12px;">Lock Session</button>
          </form>
        </div>

        <?php if ($preflight !== null): ?>
          <div class="grid">
            <div class="stat"><span>Selected Database</span><strong><?= esc((string)($preflight['database_name'] ?? '—')) ?></strong></div>
            <div class="stat"><span>Target Match (<?= esc(EXPECTED_PROD_DB_NAME) ?>)</span><strong><?= !empty($preflight['database_match']) ? 'Confirmed' : 'Mismatch' ?></strong></div>
            <div class="stat"><span>Database Empty</span><strong><?= !empty($preflight['is_empty']) ? 'Yes (0 tables)' : 'No (' . (int)($preflight['total_tables'] ?? 0) . ' tables)' ?></strong></div>
            <div class="stat"><span>Tables To Create</span><strong><?= (int)($preflight['required_tables_count'] ?? 62) ?></strong></div>
            <div class="stat"><span>Pending Migrations</span><strong><?= (int)($preflight['pending_migrations_count'] ?? 0) ?></strong></div>
            <div class="stat"><span>Privileges Verified</span><strong><?= !empty($preflight['privileges_verified']) ? 'Yes' : 'Missing' ?></strong></div>
            <div class="stat"><span>MySQL / Latency</span><strong><?= esc((string)($preflight['mysql_version'] ?? '—')) ?> · <?= (int)($preflight['connection_time_ms'] ?? 0) ?> ms</strong></div>
            <div class="stat"><span>.env File</span><strong>Preserved (read-only)</strong></div>
          </div>

          <?php if (!empty($preflight['ready_to_install'])): ?>
            <div class="alert alert-ok">Ready for clean installation: connected to empty database <code><?= esc((string)$preflight['database_name']) ?></code> with all required privileges verified.</div>
          <?php else: ?>
            <div class="alert alert-err"><?= esc((string)($preflight['error'] ?: 'Preflight checks did not pass. Installation button is disabled for safety.')) ?></div>
          <?php endif; ?>
        <?php endif; ?>

        <?php if ($error !== ''): ?>
          <div class="alert alert-err"><?= esc($error) ?></div>
        <?php endif; ?>
      </div>

      <?php if (!empty($preflight['ready_to_install'])): ?>
        <form method="post" autocomplete="off" class="card">
          <input type="hidden" name="csrf_token" value="<?= esc($csrf) ?>">
          <input type="hidden" name="action" value="install_database">

          <h2>1. Initial Super Administrator Account</h2>
          <p class="sub">Stored using strong one-way PHP password hashing (<code>password_hash</code>). No default password is ever created.</p>
          <div class="form-grid">
            <div>
              <label for="admin_username">Username</label>
              <input id="admin_username" name="admin_username" type="text" required value="<?= $formVal('admin_username', 'admin') ?>">
            </div>
            <div>
              <label for="admin_full_name">Full Name</label>
              <input id="admin_full_name" name="admin_full_name" type="text" required value="<?= $formVal('admin_full_name', 'Administrator') ?>">
            </div>
            <div class="full">
              <label for="admin_email">Email Address</label>
              <input id="admin_email" name="admin_email" type="email" required value="<?= $formVal('admin_email', 'info@codicature.com') ?>">
            </div>
            <div>
              <label for="admin_password">Strong Password (min 10 chars, upper, lower, number)</label>
              <input id="admin_password" name="admin_password" type="password" required autocomplete="new-password">
            </div>
            <div>
              <label for="admin_password_confirm">Confirm Password</label>
              <input id="admin_password_confirm" name="admin_password_confirm" type="password" required autocomplete="new-password">
            </div>
          </div>

          <h2 style="margin-top:26px;">2. Default Business Settings</h2>
          <div class="form-grid">
            <div>
              <label for="company_name">Company Name</label>
              <input id="company_name" name="company_name" type="text" required value="<?= $formVal('company_name', 'codiCature') ?>">
            </div>
            <div>
              <label for="website_url">Website URL</label>
              <input id="website_url" name="website_url" type="url" required value="<?= $formVal('website_url', 'https://codicature.com') ?>">
            </div>
            <div>
              <label for="currency">Default Currency</label>
              <select id="currency" name="currency">
                <option value="INR" <?= (($_POST['currency'] ?? 'INR') === 'INR') ? 'selected' : '' ?>>INR</option>
                <option value="USD" <?= (($_POST['currency'] ?? '') === 'USD') ? 'selected' : '' ?>>USD</option>
                <option value="EUR" <?= (($_POST['currency'] ?? '') === 'EUR') ? 'selected' : '' ?>>EUR</option>
              </select>
            </div>
            <div>
              <label for="timezone">Timezone</label>
              <select id="timezone" name="timezone">
                <option value="Asia/Kolkata" <?= (($_POST['timezone'] ?? 'Asia/Kolkata') === 'Asia/Kolkata') ? 'selected' : '' ?>>Asia/Kolkata (IST)</option>
                <option value="UTC" <?= (($_POST['timezone'] ?? '') === 'UTC') ? 'selected' : '' ?>>UTC</option>
              </select>
            </div>
            <div>
              <label for="biz_email">Contact Email</label>
              <input id="biz_email" name="biz_email" type="email" required value="<?= $formVal('biz_email', 'info@codicature.com') ?>">
            </div>
            <div>
              <label for="biz_phone">Phone (Optional)</label>
              <input id="biz_phone" name="biz_phone" type="text" value="<?= $formVal('biz_phone', '') ?>">
            </div>
            <div>
              <label for="biz_gstin">GSTIN (Optional)</label>
              <input id="biz_gstin" name="biz_gstin" type="text" value="<?= $formVal('biz_gstin', '') ?>">
            </div>
            <div>
              <label for="biz_address">Business Address</label>
              <input id="biz_address" name="biz_address" type="text" value="<?= $formVal('biz_address', 'Tamil Nadu, India') ?>">
            </div>
          </div>

          <label class="check-row">
            <input type="checkbox" name="confirm_empty_db" value="1" required style="margin-top:3px;">
            <span>I confirm initializing the empty database <strong><?= esc(EXPECTED_PROD_DB_NAME) ?></strong> with all 62 tables, 3 pending migrations, roles/permissions, GST/invoice sequences, CMS defaults, and notification templates. Existing <code>.env</code> credentials will not be overwritten.</span>
          </label>

          <div style="margin-top:20px;">
            <button class="btn btn-primary" type="submit">Install Database</button>
          </div>
        </form>
      <?php endif; ?>
    <?php endif; ?>
  </main>

  <footer>codiCature · Authorized Production Installer · Zero credentials exposed</footer>
</body>
</html>
