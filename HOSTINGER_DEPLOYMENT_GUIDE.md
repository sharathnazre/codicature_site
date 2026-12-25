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
- `migrations/` (`002_workspace_store_and_seo_redirects.sql`, `003_service_details_installments_and_system_settings.sql`)
- `api/` (`env.php`, `config.php`, `db.php`, `db_test.php`, `install.php`, `diagnostics.php`, `smtp_mailer.php`, `auth.php`, `platform.php`, `users.php`, `upload.php`, `redirects.php`, `redirect_handler.php`, `sitemap.php`, `cron_renewals.php`, `backup.php`, `migrate.php`)
- `robots.txt`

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

## Step 4 — Database Installation (Two Options)

### Option A — Automated Secure Initial Installer (Recommended)
1. Upload the contents of `dist/` (including hidden `.htaccess` files!) to your target subdomain/domain `public_html/`.
2. Visit **`/admin`** in your browser.
3. The **codiCature Initial Installer** automatically:
   - Tests live MySQL connectivity via `/api/db_test.php` (zero credentials exposed).
   - Verifies PHP 8.1+ (8.2+ recommended), `pdo_mysql`, `mbstring`, `openssl`, `fileinfo`, and writable `uploads/`.
   - Requires your `.env` `INSTALL_TOKEN` if configured.
   - Creates missing tables safely from `codicature_schema.sql` (`CREATE TABLE IF NOT EXISTS` — never deletes or overwrites existing records).
   - Runs pending migrations from `/migrations/`.
   - Initializes default settings (`Asia/Kolkata`, `INR`, GST defaults, invoice sequence `CC/2026-27`).
   - Creates your initial Super Administrator account (hashed password only via `password_hash()`).
     - **Development setup option:** If you use a temporary setup password (for example `admin` / temporary password), check **"Require password change on first sign-in"** so the portal enforces a mandatory password update before allowing any edits.
   - Seeds default website content and theme **only** if `workspace_store` is empty.
   - Locks installation permanently inside `system_install_state`.

### Option B — Manual Import via Hostinger phpMyAdmin
1. Open **hPanel → Databases → phpMyAdmin** for **`u732498060_codisite`**.
2. Go to **Import**, upload **`public/codicature_schema.sql`**, and click **Go**.
3. Confirm all tables use `InnoDB` and `utf8mb4_unicode_ci`.
4. Visit `/admin` to complete the one-time Super Administrator account creation (existing tables are preserved untouched).
5. For future upgrades, run via SSH:
   ```bash
   /usr/bin/php /home/u732498060/domains/codicature.com/public_html/api/migrate.php
   ```

> **Security cleanup after install:** Remove `INSTALL_TOKEN` from `.env`, and optionally delete `public_html/codicature_schema.sql` (direct HTTP access to `.sql` is already blocked by `.htaccess`).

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
