# codiCature Enterprise — PHP REST API (`/api/`)

Production PHP 8.2+ + MySQL/MariaDB backend for **Hostinger Business Hosting**.
For the full WordPress replacement, staging, backup, and rollback checklist, see **`/HOSTINGER_DEPLOYMENT_GUIDE.md`**.

## Key Architecture Highlights
- **Pure PHP `.env` loader (`env.php`):** Reads `.env` from **outside `public_html`** first (`dirname(__DIR__, 2)/.env`), with fallbacks to `public_html/.env` and `/api/.env`. Never hardcode DB passwords, tokens, or domains.
- **URL-agnostic (`resolveAppUrl()`):** Works identically on `staging.codicature.com` and `codicature.com` without changing code.
- **Same-origin SPA routing + real HTTP 301/302 redirects (`redirect_handler.php` + `.htaccess`):** Intercepts legacy WordPress URLs using the `seo_redirects` MySQL table before React boots, adds `X-Robots-Tag: noindex, nofollow` on `/admin`, and serves compiled `index.html`.
- **Enterprise Auth & RBAC (`auth.php`, `auth_helper.php`, `users.php`):** Uses `users`, `user_roles`, and `user_sessions` (SHA-256 hashed Bearer tokens, `password_hash`, 5-attempt 15-minute lockout, permanent one-time `setup` lock once the first user is created).
- **Full MySQL Persistence (`platform.php`):** Optimistic concurrency (`version`) inside `workspace_store`, mirrored normalized tables (`theme_settings`, `company_settings`, `pages`, `services`, `blog_posts`), strict sanitized `GET ?scope=public` projection, honeypot-protected enquiry intake.
- **Real Media Disk Uploads (`upload.php`):** Stores validated uploads in `/public_html/uploads/YYYY/MM/` with random filenames, `finfo` MIME validation, 10 MB limit, and MySQL `media_library` logging. Script execution in `/uploads/` is blocked via `.htaccess`.
- **Hostinger Cron Job (`cron_renewals.php`):** Daily renewal alerts in `Asia/Kolkata` with duplicate suppression, env-gated outbound email (`SMTP_ENABLED`), and strict manual vendor renewal confirmation.
- **Versioned Migrations (`migrate.php` + `/migrations/`):** CLI or Super Admin HTTP runner tracked in `schema_migrations`.
- **Backups (`backup.php`):** Authenticated full JSON export download + archive copy in `BACKUP_DIR` outside `public_html`.

## Environment Setup
Copy `.env.production.example` to `.env` **one level above `public_html`**, fill in your MySQL credentials and `APP_URL`, and restrict file permissions to `chmod 600`.
