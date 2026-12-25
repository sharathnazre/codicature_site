# codiCature — Hostinger Business Production Deployment Guide

Complete checklist to replace WordPress on **`codicature.com`** with this independent, MySQL-backed React + PHP 8.2+ platform on **Hostinger Business Hosting** (staging first, then production cutover with fast rollback).

---

## Architecture & Hosting Compatibility

- **Runtime on Hostinger:** Static compiled React SPA (`dist/`) + PHP 8.2+ REST API (`/api/*.php`) + MySQL/MariaDB (`InnoDB`, `utf8mb4`) + Apache/LiteSpeed `.htaccess` + Cron Jobs.
- **Zero WordPress dependency.** Zero Google AI Studio preview infrastructure required in production.
- **Zero persistent Node.js server required.** Do **not** run `npm start` or Express on Hostinger.
- **URL-agnostic:** The compiled frontend automatically calls same-origin `/api` on any domain (`staging.codicature.com`, `codicature.com`, etc.), and the PHP backend derives URLs dynamically from `.env` (`APP_URL`) or the incoming request host — no hardcoded URL changes needed when promoting from staging to production.

### Unused Template Dependencies in `package.json`
The following packages exist in `package.json` from the starter workspace template, are **never imported by the frontend or bundled into `dist/`**, and are not needed on Hostinger:
- `@google/genai`
- `express`
- `dotenv`
- `@types/express`

They are only present in the local build repo and have zero impact on the uploaded production files.

---

## Step 1 — Full Backup of Existing WordPress Site (Mandatory)

1. Log in to **Hostinger hPanel → Websites → `codicature.com` → Files → Backups**.
2. Generate and download a **Full File Backup** of `public_html` (WordPress files, `wp-content/uploads`, `.htaccess`, `wp-config.php`).
3. Open **phpMyAdmin** for the current WordPress database → **Export → Custom → Gzipped SQL** and download it safely offline.
4. Keep a list of your existing WordPress public page URLs (from WordPress **Pages/Posts** or `sitemap_index.xml`) so you can configure exact **301 redirects** to the new URLs.

---

## Step 2 — Build Production Files Locally

```bash
npm install
npm run build
```

Verify the generated `dist/` folder contains:
- `index.html` and `assets/` (compiled JS/CSS + optimized images)
- `.htaccess` (HTTPS, security headers, `.env`/`.sql` blocking, `sitemap.xml` rewrite, and Apache front-controller routing via `/api/redirect_handler.php`)
- `robots.txt`
- `schema_enterprise.sql` (fresh full MySQL schema)
- `migrations/` (`002_workspace_store_and_seo_redirects.sql`)
- `uploads/.htaccess` (blocks PHP/script execution inside uploads)
- `api/` (all PHP endpoints + `.htaccess`)

---

## Step 3 — Deploy to `staging.codicature.com` First

1. In Hostinger **hPanel → Domains → Subdomains**, create **`staging.codicature.com`** (with its own document root, e.g. `/home/uXXXXXXXXX/domains/staging.codicature.com/public_html`).
2. Issue **Free SSL (HTTPS)** for `staging.codicature.com`.
3. In **hPanel → Databases → Management**, create a **staging MySQL database** and user (e.g., `uXXXXXXXXX_cc_stage`). Grant full privileges to that user.
4. Upload all **contents of `dist/`** (including hidden `.htaccess` files!) into `staging.codicature.com/public_html/`.
5. **Create `.env` OUTSIDE `public_html`:**
   - Place `.env` at `/home/uXXXXXXXXX/domains/staging.codicature.com/.env` (one folder above `public_html`, chmod `600`).
   - Copy from `.env.production.example` and configure:
     ```env
     APP_ENV=staging
     APP_URL=https://staging.codicature.com
     CORS_ALLOWED_ORIGINS=https://staging.codicature.com
     DB_HOST=127.0.0.1
     DB_PORT=3306
     DB_NAME=uXXXXXXXXX_cc_stage
     DB_USER=uXXXXXXXXX_stage_user
     DB_PASS=STRONG_RANDOM_DB_PASSWORD
     SMTP_ENABLED=false
     BACKUP_DIR=/home/uXXXXXXXXX/domains/staging.codicature.com/backups
     CRON_SECRET=LONG_RANDOM_SECRET
     ```
6. **Import MySQL schema:**
   - Open **phpMyAdmin** for the staging database and import `schema_enterprise.sql`.
   - *(Optional SSH check for future updates)*:
     ```bash
     php /home/uXXXXXXXXX/domains/staging.codicature.com/public_html/api/migrate.php
     ```
7. **Remove installer SQL & migrations from public web access** (already blocked by `.htaccess`, and you may delete `public_html/schema_enterprise.sql` once imported).
8. **First-Run Super Administrator Setup:**
   - Visit `https://staging.codicature.com/admin`.
   - The **Initial Admin Setup** wizard opens automatically when `users` is empty.
   - Create your Super Administrator account with a strong unique password. The wizard **locks permanently** immediately after the first user is created.
   - Signing in automatically seeds the clean starter CMS structure into MySQL (`workspace_store` + mirrored normalized tables).
9. **Staging QA Verification Checklist:**
   - Public pages load over HTTPS with crisp Apple-inspired layout (zero admin links or client portal links visible).
   - Direct refresh on `/services/...`, `/about`, `/contact` works via Apache rewrite.
   - Submit an enquiry on `/contact` → confirm it arrives in **Admin → Enquiries** and persists across page refresh.
   - Upload an image in **Admin → Media Library** → confirm it saves to `public_html/uploads/YYYY/MM/` and renders publicly.
   - Test **Admin → Clients / Subscriptions / Invoices / Payments** → confirm **MySQL Saved** status indicator in admin header and confirm client payments never auto-renew vendor services.
   - Configure WordPress → new URL **301 Redirects** in **Admin → Hostinger Setup → SEO 301 / 302 Redirects** and test with `curl -I https://staging.codicature.com/old-slug`.
   - Confirm `https://staging.codicature.com/sitemap.xml` returns valid XML with staging URLs (and excludes `/admin`).
   - Confirm `https://staging.codicature.com/.env` and `/schema_enterprise.sql` return `403`/`404`.
   - Confirm PHP `cron_renewals.php` runs cleanly via SSH without errors.

---

## Step 4 — Production Cutover to `codicature.com`

1. In **hPanel → Databases**, create a **production MySQL database** and user (separate from staging).
2. Create `/home/uXXXXXXXXX/domains/codicature.com/.env` (outside `public_html`, chmod `600`):
   ```env
   APP_ENV=production
   APP_URL=https://codicature.com
   CORS_ALLOWED_ORIGINS=https://codicature.com,https://www.codicature.com
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_NAME=uXXXXXXXXX_cc_prod
   DB_USER=uXXXXXXXXX_prod_user
   DB_PASS=STRONG_RANDOM_PROD_DB_PASSWORD
   SMTP_ENABLED=true
   SMTP_FROM_EMAIL=info@codicature.com
   SMTP_FROM_NAME=codiCature
   BACKUP_DIR=/home/uXXXXXXXXX/domains/codicature.com/backups
   CRON_SECRET=DIFFERENT_LONG_RANDOM_SECRET
   ```
3. **Database migration:**
   - Either import `schema_enterprise.sql` fresh into the production DB and complete the one-time Super Admin wizard at `https://codicature.com/admin`, **OR**
   - Export your tested staging MySQL DB (`mysqldump`) and import it into the production DB so your verified CMS content, images, and 301 redirects move over immediately.
   - Also copy verified `staging.codicature.com/public_html/uploads/` into `codicature.com/public_html/uploads/` if you uploaded new media on staging.
4. **Swap WordPress out cleanly (zero-data-loss cutover):**
   - Via SSH or Hostinger File Manager, move/rename the existing WordPress directory:
     ```bash
     mv ~/domains/codicature.com/public_html ~/domains/codicature.com/public_html_wp_backup
     mkdir ~/domains/codicature.com/public_html
     ```
   - Upload the contents of `dist/` (including hidden `.htaccess` files!) into `~/domains/codicature.com/public_html/`.
   - Ensure `public_html/uploads/` is writable (`755`).
   - Verify `.htaccess` and `/api/config.php` permissions (`644` / `600` for `.env`).
5. **Email delivery note:**
   - `cron_renewals.php` sends renewal emails via PHP `mail()` when `SMTP_ENABLED=true`. Ensure **SPF, DKIM, and DMARC** DNS records are enabled for `codicature.com` in Hostinger hPanel.
   - If you later move to an external authenticated SMTP relay (Google Workspace, Zoho, SendGrid, etc.), swap `sendConfiguredEmail()` in `/api/cron_renewals.php` to use PHPMailer over TLS port 587 with `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` from `.env`.

---

## Step 5 — Hostinger Cron Jobs & Automated Backups

In **Hostinger hPanel → Advanced → Cron Jobs**:

1. **Daily renewal alerts (09:00 IST / 03:30 UTC):**
   ```bash
   /usr/bin/php /home/uXXXXXXXXX/domains/codicature.com/public_html/api/cron_renewals.php >/dev/null 2>&1
   ```
2. **Nightly MySQL backup (outside `public_html`, retained 30 days):**
   ```bash
   mysqldump -u uXXXXXXXXX_prod_user -p'YOUR_DB_PASS' uXXXXXXXXX_cc_prod | gzip > /home/uXXXXXXXXX/domains/codicature.com/backups/cc_$(date +\%F).sql.gz && find /home/uXXXXXXXXX/domains/codicature.com/backups/ -name 'cc_*.sql.gz' -mtime +30 -delete
   ```
   *(For maximum security, store DB credentials in `~/.my.cnf` chmod `600` so the password does not appear in the cron command line.)*
3. **On-demand backups:** Use **Admin → Backups** to download a full JSON snapshot from MySQL and archive a copy in `BACKUP_DIR` outside `public_html`.

---

## Step 6 — Rollback Plan (Under 5 Minutes)

If anything unexpected occurs during cutover:

1. Rename the new web root aside:
   ```bash
   mv ~/domains/codicature.com/public_html ~/domains/codicature.com/public_html_new_failed
   ```
2. Restore WordPress instantly:
   ```bash
   mv ~/domains/codicature.com/public_html_wp_backup ~/domains/codicature.com/public_html
   ```
3. WordPress uses its own untouched MySQL database, so **`codicature.com` immediately resumes serving WordPress** with zero data loss.
4. Inspect PHP error logs in **hPanel → Advanced → PHP Configuration / Error Log**, resolve on `staging.codicature.com`, and re-attempt cutover.
5. Keep `public_html_wp_backup` and the WordPress SQL backup for **at least 30 days** post-launch before archiving offline.

---

## Post-Launch Verification

- Verify `https://codicature.com/sitemap.xml` emits `https://codicature.com/...` URLs and submit it in **Google Search Console**.
- Test 5–10 top legacy WordPress URLs return HTTP **`301 Moved Permanently`** to their new pages.
- Confirm `https://codicature.com/robots.txt` blocks `/admin`, `/api/`, and `/migrations/`.
- Confirm `X-Robots-Tag: noindex, nofollow` is sent on `/admin`.
- Delete `public_html/schema_enterprise.sql` after confirming DB import is complete.
- Once production is stable, password-protect or remove `staging.codicature.com` so search engines do not index a duplicate site.
