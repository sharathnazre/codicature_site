# codiCature — Direct Hostinger Git Deployment & Web Installer Guide

Simple, direct production deployment for **`https://codicature.com`** on Hostinger Business shared hosting using GitHub (`main` → `production` branch) and the built-in **8-step browser installer at `/install`**.

- No staging website required
- No Node.js runtime on Hostinger
- No manual phpMyAdmin SQL imports
- No SSH required for normal setup or updates
- **Your existing WordPress site is never touched until you approve live cutover**

---

## How Branches Work

| Branch | Purpose |
| --- | --- |
| `main` | Full development source code (React/Vite + PHP + migrations + workflow). |
| `production` | Auto-generated, compiled, ready-to-deploy web root (`index.html`, `assets/`, `api/`, `migrations/`, `codicature_schema.sql`, `.htaccess`, `api/.htaccess`, `uploads/.htaccess`). Never edit this branch directly. |

Whenever you push to `main`, **GitHub Actions** (`.github/workflows/deploy-production.yml`):
1. Installs packages strictly from `bun.lock` (`bun install --frozen-lockfile`).
2. Runs TypeScript validation (`bun run lint`).
3. Validates PHP 8.2 syntax across `public/api/` and `deploy/`.
4. Builds the production bundle with `VITE_API_BASE_URL=/api`.
5. Verifies all required files and dotfiles (`.htaccess`, `api/.htaccess`, `uploads/.htaccess`) exist and that no `.env`, private keys, or `node_modules` leaked into `dist/`.
6. Publishes the clean output to the `production` branch with a `.gitignore` protecting `.env` and `uploads/*` (while keeping `uploads/.htaccess`).

---

## Target Configuration (Non-Secret Defaults)

| Setting | Default |
| --- | --- |
| Production URL | `https://codicature.com` |
| Database engine | MySQL (`InnoDB`, `utf8mb4`) |
| Database host | `localhost` *(quick switch to `srv1493.hstgr.io` available in `/install`)* |
| Database port | `3306` |
| Database name & user | `u732498060_codisite` |
| Database password | Entered securely during `/install` and saved **only** in private `.env` |
| Timezone / Currency | `Asia/Kolkata` / `INR` |
| SMTP | `smtp.hostinger.com`, port `465`, `ssl`, `info@codicature.com` |
| WhatsApp API | Disabled by default (`WA_ENABLED=false`) |
| Session TTL / Max upload | `TOKEN_TTL_HOURS=8` / `UPLOAD_MAX_BYTES=20971520` (20 MB) |

---

## Step 1 — Back Up Existing WordPress (Do Not Remove Yet)

1. In **Hostinger hPanel → Files → Backups**, create a full backup of your current `public_html` WordPress files.
2. In **phpMyAdmin**, export the existing WordPress MySQL database and save it offline.
3. Keep a list of active WordPress URLs so you can add exact **301 redirects** inside **Admin → Hostinger Setup** after launch.

---

## Step 2 — Connect Hostinger Git to the `production` Branch

1. Push your latest code to `main` on `https://github.com/sharathnazre/codicature_site.git` and confirm the **Build & Publish Production Branch** GitHub Action succeeds (green checkmark).
2. In **Hostinger hPanel → Advanced → Git**:
   - **Repository:** `https://github.com/sharathnazre/codicature_site.git`
   - **Branch:** `production`
   - **Install Path:** your target `public_html` directory *(only when ready to deploy to the site root — keep your WordPress backup safe first)*.
3. Click **Create / Deploy**. *(Optionally enable Auto-Deployment webhook in Hostinger so future pushes to `production` pull automatically.)*

> **If `/install` or `/admin` returns 404 (and `/public/api/install.php` responds):** Hostinger deployed the raw `main` source branch instead of the compiled `production` branch. Confirm the **Build & Publish Production Branch** GitHub Action is green, switch the Hostinger Git branch to **`production`**, and redeploy so `index.html`, `.htaccess`, `assets/`, and `/api/` live directly at the web root.

---

## Step 3 — Set One-Time `INSTALL_TOKEN` (Private `.env` Outside `public_html`)

To stop unauthorized visitors from claiming your fresh site, create a private `.env` file **one level above `public_html`** (for example, `/home/u732498060/domains/codicature.com/.env`) with permission **`600`**:

```env
INSTALL_TOKEN=replace-with-a-random-24-char-token
```

You do **not** need to type your database password, SMTP password, or application secrets here — the wizard writes them automatically and clears `INSTALL_TOKEN` as soon as installation finishes.

---

## Step 4 — Run the 8-Step Web Installer (`/install`)

Open **`https://codicature.com/install`** in your browser, paste your one-time `INSTALL_TOKEN`, and complete the guided wizard:

1. **Server Requirements** — Verifies PHP 8.1+, required extensions (`pdo`, `pdo_mysql`, `openssl`, `mbstring`, `fileinfo`), writable `uploads/`, application files, and private storage outside `public_html`.
2. **Database Configuration** — Prefilled with `u732498060_codisite` (`localhost` with quick switch to `srv1493.hstgr.io`). Enter your MySQL password and click **Test Database Connection**.
3. **Automatic Database Installation** — Confirms non-destructive table creation, migrations, and default seeding (no manual SQL import needed; creates a validated backup automatically if upgrading an existing codiCature database).
4. **Administrator Account** — Create your Super Admin username, full name, email, and strong password (10+ characters, uppercase, lowercase, number).
5. **Business Configuration** — Confirm `codiCature`, `https://codicature.com`, `INR`, `Asia/Kolkata`, contact email, phone, address, logo URL, and GSTIN.
6. **SMTP Configuration** — Prefilled for `smtp.hostinger.com:465 (SSL)`. Enter your mailbox password and optionally send a live test email (or skip for now). WhatsApp stays disabled by default.
7. **Security Configuration** — Review auto-generated secrets (`APP_SECRET`, `CRON_SECRET`, `WA_WEBHOOK_VERIFY_TOKEN`), 8-hour session TTL, 20 MB upload cap, private `BACKUP_DIR` outside `public_html`, and `chmod 600` `.env`.
8. **Complete Installation** — Click **Install codiCature Now**. The server installs the database, writes private `.env`, clears `INSTALL_TOKEN`, locks `system_install_state`, sends **zero** client emails, and links directly to `/admin`.

Once finished, `/install` is permanently locked.

---

## Step 5 — Future Updates (Safe, Non-Destructive)

1. Push code changes to `main`.
2. GitHub Actions validates TypeScript + PHP, rebuilds, and updates `production`.
3. Click **Deploy** in Hostinger Git (or let Auto-Deployment pull automatically).
   - Existing `.env`, `uploads/`, MySQL database, client records, invoices, and private backups are **preserved**.
4. Log into **`/admin`**. If new database migrations were included in the release, an amber **Pending Database Update** banner appears for Administrators.
   - Click **Review & Apply Update** (Super Admin only). The server checks privileges, acquires a lock, verifies migration checksums, creates a validated backup outside `public_html`, and applies pending updates safely.

---

## Step 6 — Automated Renewal Alerts & Nightly Backups (Optional Cron)

In **Hostinger hPanel → Advanced → Cron Jobs**:

1. **Daily renewal alerts (09:00 IST / 03:30 UTC):**
   ```bash
   /usr/bin/php /home/u732498060/domains/codicature.com/public_html/api/cron_renewals.php >/dev/null 2>&1
   ```
2. **Nightly MySQL backup (outside `public_html`, 30-day retention):**
   ```bash
   mysqldump -h localhost -P 3306 -u u732498060_codisite -p'YOUR_DB_PASS' u732498060_codisite | gzip > /home/u732498060/codicature_backups/cc_$(date +\%F).sql.gz && find /home/u732498060/codicature_backups/ -name 'cc_*.sql.gz' -mtime +30 -delete
   ```
   *(For strongest security, store MySQL credentials in `~/.my.cnf` with `chmod 600` instead of inline `-p`.)*

---

## Step 7 — Live Verification Checklist & Safe Rollback

After deploying on Hostinger:
- Open **Admin → Hostinger Setup → Run Full Diagnostics** to confirm DB, `.env`, SMTP, `BACKUP_DIR`, and PHP extensions.
- Confirm direct HTTP access to `/.env`, `/codicature_schema.sql`, `/migrations/`, `/api/env.php`, and PHP execution in `/uploads/` are all blocked.
- Add WordPress **301 Redirects** in **Admin → Hostinger Setup** and submit `https://codicature.com/sitemap.xml` in Google Search Console.
- Keep your WordPress backup (`public_html_wp_backup`) for at least 30 days so rollback takes under 5 minutes if ever needed.
