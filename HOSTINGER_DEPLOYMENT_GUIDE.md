# codiCature — Hostinger Business Deployment & MySQL Installation Guide

Complete, zero-WordPress production deployment guide tailored to your Hostinger Business hosting MySQL database. **Your existing WordPress site is never touched during development or staging.**

---

## Target Production Configuration

| Setting | Value |
| --- | --- |
| Domain | `https://codicature.com` |
| Database engine | MySQL (`InnoDB`, `utf8mb4_unicode_ci`) |
| Database host | `srv1493.hstgr.io` |
| Database port | `3306` |
| Database name | `u732498060_codisite` |
| Database username | `u732498060_codisite` |
| Database password | Configured **only** inside server `.env` (never in code or browser) |
| Timezone | `Asia/Kolkata` (`+05:30`) |
| Default currency | `INR` |

---

## Step 1 — Back Up Existing WordPress (Do Not Remove Yet)

1. In **Hostinger hPanel → Files → Backups**, create and download a full backup of your current `public_html` WordPress files.
2. In **phpMyAdmin**, export the existing WordPress MySQL database (`.sql.gz`) and save it offline.
3. Save a list of active WordPress URLs so you can add exact **301 redirects** inside **Admin → Hostinger Setup** after install.

---

## Step 2 — Build Production Files Locally

```bash
npm install
npm run build
```

Generated production artifacts inside `dist/`:
- `index.html` & `assets/` (compiled React SPA — **zero** DB credentials or Node.js runtime inside!)
- `.htaccess`, `api/.htaccess`, `uploads/.htaccess` (HTTPS, security headers, blocks `.env`/`.sql`/`.md`, disables PHP inside `/uploads/`, routes SPA + 301 redirects)
- `codicature_schema.sql` (complete standalone MySQL installer for phpMyAdmin or `/api/install.php`)
- `migrations/` (`002_workspace_store_and_seo_redirects.sql`, `003_service_details_installments_and_system_settings.sql`, `004_enterprise_deploy_migrations_and_seeds.sql`)
- `api/` (`env.php`, `config.php`, `db.php`, `db_test.php`, `install.php`, `diagnostics.php`, `smtp_mailer.php`, `backup_helper.php`, `bootstrap_helper.php`, `migration_runner.php`, `auth.php`, `platform.php`, `users.php`, `upload.php`, `redirects.php`, `redirect_handler.php`, `sitemap.php`, `cron_renewals.php`, `backup.php`, `migrate.php`)
- `deploy/` (outside `public_html` — `deploy.php`, `configure_env.php`, `verify_deployment.php`, `hostinger_deploy.sh`)
- `robots.txt`
- `.env.production` sets `VITE_API_BASE_URL=/api` (no secrets; zero Node.js server required on Hostinger!)

> **Note:** Starter template packages in `package.json` (`@google/genai`, `express`, `dotenv`, `@types/express`) are never bundled into `dist/` and are not needed on Hostinger.

---

## Step 3 — Configure Server Environment (`.env` OUTSIDE `public_html`)

Create `/home/u732498060/domains/codicature.com/.env` (one level **above** `public_html`, permission **`600`**) using `.env.example`:

```env
APP_ENV=production
APP_URL=https://codicature.com
APP_TIMEZONE=Asia/Kolkata
DEFAULT_CURRENCY=INR
ALLOWED_ORIGINS=https://codicature.com,https://www.codicature.com

DB_ENGINE=mysql
DB_HOST=srv1493.hstgr.io
DB_PORT=3306
DB_NAME=u732498060_codisite
DB_USER=u732498060_codisite
DB_PASS=YOUR_SECURE_HOSTINGER_MYSQL_PASSWORD
DB_CHARSET=utf8mb4

TOKEN_TTL_HOURS=24
INSTALL_TOKEN=GENERATE_A_LONG_RANDOM_SETUP_TOKEN
CRON_SECRET=

SMTP_ENABLED=true
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=587
SMTP_ENCRYPTION=tls
SMTP_USER=info@codicature.com
SMTP_PASS=YOUR_EMAIL_PASSWORD
SMTP_FROM_NAME=codiCature
SMTP_FROM_EMAIL=info@codicature.com

UPLOAD_MAX_BYTES=10485760
BACKUP_DIR=/home/u732498060/codicature_backups
```

> **Important — Google AI Studio Secrets do NOT transfer to Hostinger.** Any environment variables or Secrets configured in Google AI Studio only apply inside the AI Studio cloud workspace and are never exported into `dist/` or copied to your Hostinger account. You **must** create `/home/u732498060/domains/codicature.com/.env` directly on Hostinger (outside `public_html`, `chmod 600`).
>
> **SMTP options on Hostinger:**
> - Implicit SSL/TLS: `SMTP_PORT=465` and `SMTP_ENCRYPTION=ssl`
> - STARTTLS: `SMTP_PORT=587` and `SMTP_ENCRYPTION=tls`
>
> **Staging note:** When deploying to `staging.codicature.com`, set `APP_ENV=staging`, `APP_URL=https://staging.codicature.com`, `ALLOWED_ORIGINS=https://staging.codicature.com`, and `SMTP_ENABLED=false` inside staging's `.env`.

---

## Step 4 — Automatic Database Installation & Migration (No Manual SQL Import Required)

### Option A — Automated Hostinger SSH Deployment (Recommended)
Upload `dist/` contents to `public_html/` and `deploy/` **outside** `public_html` (e.g. `~/domains/codicature.com/deploy/`):
```bash
# 1. One-time secure .env setup outside public_html (hidden password prompts, chmod 600, auto-generates INSTALL_TOKEN)
/usr/bin/php ~/domains/codicature.com/deploy/configure_env.php --target=/home/u732498060/domains/codicature.com/.env

# 2. Automatic pre-flight check, safety backup, schema creation, pending migrations, default seeding & verification
bash ~/domains/codicature.com/deploy/hostinger_deploy.sh /home/u732498060/domains/codicature.com/public_html

# 3. For subsequent upgrades (backs up DB outside public_html before applying pending migrations, refuses destructive SQL without explicit flag)
/usr/bin/php ~/domains/codicature.com/deploy/deploy.php --public-dir=/home/u732498060/domains/codicature.com/public_html --migrate --verify
```
*(If SSH is unavailable, use Option B below — the browser-based Initial Installer performs the exact same locked, non-destructive setup!)*

### Option B — Protected Browser Initial Installer Wizard
1. Upload the contents of `dist/` (including hidden `.htaccess` files!) to your target domain `public_html/`.
2. Visit **`/admin`** in your browser.
3. The **codiCature Initial Installer** automatically:
   - Tests live MySQL connectivity, PHP extensions, storage permissions, and DB grants via `/api/db_test.php`.
   - Verifies your `.env` `INSTALL_TOKEN` (also enforced on `/api/auth.php?action=setup`).
   - Acquires a MySQL lock to prevent concurrent runs.
   - Creates missing tables safely from `codicature_schema.sql` (`CREATE TABLE IF NOT EXISTS` only — never deletes or overwrites records).
   - Runs pending migrations from `/migrations/` with full tracking (`version`, `migration_name`, `checksum`, `status`, `error_message`, `execution_ms`).
   - Seeds 7 roles, module permissions, GST & non-GST settings, invoice sequences (`CC`, `PI`, `QT`, `RCP`), navigation menus, notification rules, and email templates (`INSERT IGNORE`).
   - Creates your initial Super Administrator account (hashed password only) and seeds default website content **only** if empty.
   - Locks installation permanently inside `system_install_state`. Sends **zero** emails to clients during install or migration.

### Option C — Manual Import Fallback (Only if Needed)
You can still import `public/codicature_schema.sql` in **phpMyAdmin** if desired; automated installs remain idempotent and preserve existing tables.

> **Security cleanup after install:** Remove `INSTALL_TOKEN` from `.env`. Direct HTTP access to `/migrations`, `/deploy`, `.env`, `.sql`, and internal PHP helper files is blocked by `.htaccess`.

---

## Step 5 — Verify Live MySQL, SMTP, Backups & Cron (Diagnostics)

Inside **Admin → Hostinger Setup**:
1. Click **Test Connection** (calls `/api/db_test.php`) to verify live MySQL connectivity, version, `utf8mb4`, `+05:30` timezone, `INR`, and required PHP extensions.
2. Click **Run Full Diagnostics** (protected admin-only `/api/diagnostics.php`) to verify masked configuration status for:
   - Environment file discovery & variable sources (`os` / `server` / `env` / `default` / `unset`)
   - Database tables & schema readiness
   - SMTP readiness, `INSTALL_TOKEN` / `CRON_SECRET`, installer lock state, WhatsApp disabled-until-creds gate
   - `BACKUP_DIR` confinement outside `public_html`, write permissions, and `.htaccess` protection
   - PHP runtime & extensions (`pdo`, `pdo_mysql`, `json`, `mbstring`, `openssl`, `fileinfo`, `stream_socket_client`, writable `uploads/`)
   - Cron renewal notification stats
3. Enter a mailbox under **Send Live SMTP Test Email** and click **Send Test Email** to confirm real authenticated SMTP delivery (`465 SSL/TLS` or `587 STARTTLS`).
4. **Never** exposes DB passwords, SMTP passwords, tokens, DSNs, or raw private paths.

---

## Step 6 — Cron Jobs & Automated Backups (hPanel → Advanced → Cron Jobs)

1. **Daily renewal alerts (09:00 IST / 03:30 UTC) — sends via authenticated SMTP (`smtp_mailer.php`):**
   ```bash
   /usr/bin/php /home/u732498060/domains/codicature.com/public_html/api/cron_renewals.php >/dev/null 2>&1
   ```
   *(Ensure SPF/DKIM/DMARC are configured for `codicature.com` in hPanel and `SMTP_ENABLED=true` in `.env`. Keep `CRON_SECRET` blank for CLI-only cron execution.)*
2. **Nightly MySQL backup (outside `public_html`, 30-day retention):**
   ```bash
   mysqldump -h srv1493.hstgr.io -P 3306 -u u732498060_codisite -p'YOUR_DB_PASS' u732498060_codisite | gzip > /home/u732498060/codicature_backups/cc_$(date +\%F).sql.gz && find /home/u732498060/codicature_backups/ -name 'cc_*.sql.gz' -mtime +30 -delete
   ```
   *(For strongest security, place credentials in `~/.my.cnf` with `chmod 600` instead of inline `-p`.)*

---

## Step 7 — Safe Cutover & Instant Rollback

When ready to replace WordPress after staging QA passes:
```bash
mv ~/domains/codicature.com/public_html ~/domains/codicature.com/public_html_wp_backup
mkdir ~/domains/codicature.com/public_html
```
Upload the verified `dist/` contents into the new `public_html/`, copy verified `uploads/` media from staging, configure WordPress **301 Redirects** in **Admin → Hostinger Setup**, and submit `https://codicature.com/sitemap.xml` in Google Search Console.

**Rollback (< 5 minutes):**
```bash
mv ~/domains/codicature.com/public_html ~/domains/codicature.com/public_html_new_failed
mv ~/domains/codicature.com/public_html_wp_backup ~/domains/codicature.com/public_html
```
Your WordPress database remains untouched, so the original site resumes immediately. Keep `public_html_wp_backup` for at least 30 days.
