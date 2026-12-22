#!/usr/bin/env bash
# AVEL BRAIN backup — database plus uploaded documents.
# Usage: scripts/backup.sh
# Output: backups/avel-backup-<UTC timestamp>.tar.gz (mode 600, contains sensitive data).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Read a single key from .env without executing the file (values may contain special characters).
env_value() {
  local key="$1"
  if [ -f .env ]; then
    local line
    line="$(grep -E "^[[:space:]]*${key}=" .env | tail -n 1 || true)"
    if [ -n "$line" ]; then
      local value="${line#*=}"
      value="${value%\"}"; value="${value#\"}"
      value="${value%\'}"; value="${value#\'}"
      printf '%s' "$value"
    fi
  fi
}

DATABASE_URL="${DATABASE_URL:-$(env_value DATABASE_URL)}"
DATA_DIR="${DATA_DIR:-$(env_value DATA_DIR)}"; DATA_DIR="${DATA_DIR:-$ROOT/.data}"
UPLOAD_DIR="${UPLOAD_DIR:-$(env_value UPLOAD_DIR)}"; UPLOAD_DIR="${UPLOAD_DIR:-$ROOT/uploads}"
BACKUP_DIR="${BACKUP_DIR:-$(env_value BACKUP_DIR)}"; BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
APP_URL="${APP_URL:-$(env_value APP_URL)}"; APP_URL="${APP_URL:-http://127.0.0.1:3000}"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
OUT="$BACKUP_DIR/avel-backup-$STAMP.tar.gz"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

MODE="embedded"

if [ -n "$DATABASE_URL" ]; then
  if command -v pg_dump >/dev/null 2>&1; then
    MODE="postgresql"
    echo "Backing up PostgreSQL database..."
    pg_dump --no-owner --no-privileges --clean --if-exists --file="$TMP/db.sql" "$DATABASE_URL"
  else
    echo "DATABASE_URL is set, but pg_dump is not installed. Copying the data directory instead." >&2
    if [ ! -d "$DATA_DIR" ]; then
      echo "Data directory not found: $DATA_DIR" >&2
      exit 1
    fi
    cp -a "$DATA_DIR" "$TMP/data"
  fi
fi

if [ "$MODE" = "embedded" ]; then
  if [ ! -d "$DATA_DIR" ]; then
    echo "Data directory not found: $DATA_DIR" >&2
    exit 1
  fi
  if curl -fsS -m 2 "$APP_URL/api/health" >/dev/null 2>&1; then
    echo "WARNING: the app answers on $APP_URL. Stop it before an embedded-database backup for a consistent copy." >&2
  fi
  echo "Backing up embedded database directory ($DATA_DIR)..."
  cp -a "$DATA_DIR" "$TMP/data"
fi

if [ -d "$UPLOAD_DIR" ]; then
  echo "Backing up uploads ($UPLOAD_DIR)..."
  cp -a "$UPLOAD_DIR" "$TMP/uploads"
else
  mkdir -p "$TMP/uploads"
fi

CREATED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
cat > "$TMP/manifest.json" <<EOF
{
  "format": "avel-brain-backup-v1",
  "created_at": "$CREATED_AT",
  "database": "$MODE"
}
EOF

tar -czf "$OUT" -C "$TMP" .
chmod 600 "$OUT"

echo "Backup written to: $OUT"
echo "The archive contains database contents, uploads and the installation secret. Keep it private."
