#!/usr/bin/env bash
# =============================================================================
# codiCature Safe Hostinger Deployment Helper (preserves .env, uploads & backups)
# Usage: bash deploy/hostinger_deploy.sh /home/u732498060/domains/codicature.com/public_html
# =============================================================================
set -euo pipefail

PUBLIC_DIR="${1:-/home/u732498060/domains/codicature.com/public_html}"
PHP_BIN="${PHP_BIN:-/usr/bin/php}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ ! -x "$PHP_BIN" ]]; then
  PHP_BIN="$(command -v php || true)"
fi
if [[ -z "$PHP_BIN" ]]; then
  echo "[FAIL] PHP CLI binary not found." >&2
  exit 1
fi

if [[ ! -d "$PUBLIC_DIR/api" ]]; then
  echo "[FAIL] Public API directory not found at $PUBLIC_DIR/api" >&2
  exit 1
fi

echo "==> Step 1: Pre-flight environment, privilege & database check"
"$PHP_BIN" "$SCRIPT_DIR/deploy.php" --public-dir="$PUBLIC_DIR" --check

echo "==> Step 2: Validated backup & pending non-destructive migrations"
"$PHP_BIN" "$SCRIPT_DIR/deploy.php" --public-dir="$PUBLIC_DIR" --migrate --verify

echo "==> Deployment verified. Existing .env, uploads, client records, and backups were preserved."
