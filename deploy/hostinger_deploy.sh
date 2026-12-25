#!/usr/bin/env bash
# =============================================================================
# codiCature Automated Hostinger Deployment Wrapper
# Usage (via SSH on Hostinger Business Hosting):
#   bash deploy/hostinger_deploy.sh /home/u732498060/domains/codicature.com/public_html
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

echo "==> Step 1: Pre-flight environment & database check"
"$PHP_BIN" "$SCRIPT_DIR/deploy.php" --public-dir="$PUBLIC_DIR" --check

echo "==> Step 2: Backup, schema initialization & pending migrations"
"$PHP_BIN" "$SCRIPT_DIR/deploy.php" --public-dir="$PUBLIC_DIR" --install --verify

echo "==> Deployment complete and verified."
