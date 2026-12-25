# codiCature Enterprise — Hostinger Business Deployment Guide

This package is designed specifically for **Hostinger Business Hosting** (PHP 8.2+, MySQL / MariaDB, Apache `.htaccess`, cron jobs — **no persistent Node.js server, Docker, Redis, or Firebase required**).

## 1. Upload & Build
1. Build the production React SPA locally:
   ```bash
   npm install
   npm run build
   ```
2. Upload the contents of `dist/` to `public_html/` on Hostinger.
3. Verify `public_html/api/` contains `platform.php`, `sitemap.php`, `auth.php`, `config.php`, `db.php`, `cors.php`, and `.htaccess`.
4. Ensure SPA fallback routing is enabled in `public_html/.htaccess` so direct visits to `/services/...`, `/about`, and `/admin` serve `index.html` while `/api/*` executes PHP.

## 2. Database Setup (MySQL / MariaDB)
1. In Hostinger hPanel, create a MySQL database and user.
2. Open **phpMyAdmin**, select your database, and import **`schema_enterprise.sql`** (included in `/public/schema_enterprise.sql`).
3. Review **`ER_DIAGRAM.md`** for table relationships and indexing details.

## 3. Server Secrets Configuration (`/api/config.php`)
Update `/api/config.php` **outside** version control (never commit live secrets):
- `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`
- `APP_ORIGIN`: `https://codicature.com`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (Hostinger mailbox for `info@codicature.com`)
- `WA_BUSINESS_ACCOUNT_ID`, `WA_PHONE_NUMBER_ID`, `WA_TOKEN` (Meta WhatsApp Business Cloud API, optional — click-to-chat fallback works without it)

> **Security note:** Never store SMTP passwords, WhatsApp access tokens, or plaintext admin passwords in the React frontend or SQL seed files.

## 4. Initial Administrator Account Setup
1. Call `POST https://codicature.com/api/auth.php?action=setup` **once** with a strong password to create the initial Super Admin account hashed with `password_hash(..., PASSWORD_DEFAULT)`.
2. In the local AI Studio preview mode, `admin` / `admin@123` is only a controlled preview setup account with a forced change-password reminder. Never deploy default preview credentials to production.
3. Lock or delete the setup action once your real administrator account is created.

## 5. Connecting Frontend to Live PHP API
1. Navigate directly to `https://codicature.com/admin` (there is intentionally no admin link or client portal in the public header or footer).
2. Open **Administration → Hostinger Setup** and save your API endpoint (`https://codicature.com/api`).

## 6. Automated Cron Jobs (hPanel → Advanced → Cron Jobs)
- **Daily renewal & notification sweep (IST morning):**
  ```
  0 3 * * * /usr/bin/php /home/uXXXXXXXXX/domains/codicature.com/public_html/api/cron_renewals.php >/dev/null 2>&1
  ```
- **Nightly database backup:**
  ```
  0 2 * * * mysqldump -u DB_USER -p'DB_PASS' DB_NAME | gzip > /home/uXXXXXXXXX/backups/cc_$(date +\%F).sql.gz
  ```

## 7. Security & Permissions Checklist
- Confirm `public_html/api/config.php` has file permission `600` or `640`.
- Keep `/admin` excluded from search engines (`noindex, nofollow` is set dynamically, and `sitemap.php` only outputs published public URLs).
- Keep `public_html/uploads/` restricted from executing `.php` scripts via `.htaccess`.
- Verify client payment receipt never auto-completes vendor renewals; staff must confirm vendor renewals separately.
