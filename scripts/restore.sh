#!/usr/bin/env bash
# AVEL BRAIN restore — database plus uploaded documents.
# Usage: scripts/restore.sh <backup.tar.gz> --yes
# Stop the app before you restore. The script refuses to continue while /api/health answers
# (set RESTORE_FORCE=1 only if you are sure the app is not using the data).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if [ $# -lt 1 ]; then
  echo "Usage: scripts/restore.sh <backup.tar.gz> --yes" >&2
  exit 1
fi
ARCHIVE="$1"
CONFIRM="${2:-}"

if [ ! -f "$ARCHIVE" ]; then
  echo "Backup file not found: $ARCHIVE" >&2
  exit 1
fi
if [ "$CONFIRM" != "--yes" ]; then
  echo "Restore replaces your current database and uploads with the contents of:"
  echo "  $ARCHIVE"
  echo "Stop the app first, then confirm with: scripts/restore.sh \"$ARCHIVE\" --yes"
  exit 1
fi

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
APP_URL="${APP_URL:-$(env_value APP_URL)}"; APP_URL="${APP_URL:-http://127.0.0.1:3000}"

if [ "${RESTORE_FORCE:-0}" != "1" ] && curl -fsS -m 2 "$APP_URL/api/health" >/dev/null 2>&1; then
  echo "The app still answers on $APP_URL. Stop it before restoring." >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
tar -xzf "$ARCHIVE" -C "$TMP"

if [ ! -f "$TMP/manifest.json" ]; then
  echo "This file is not an AVEL BRAIN backup (manifest.json is missing)." >&2
  exit 1
fi

MODE="$(sed -n 's/.*"database":[[:space:]]*"\([^"]*\)".*/\1/p' "$TMP/manifest.json" | head -n 1)"

if [ "$MODE" = "postgresql" ]; then
  if [ -z "$DATABASE_URL" ]; then
    echo "This is a PostgreSQL backup. Set DATABASE_URL to the target database." >&2
    exit 1
  fi
  if ! command -v psql >/dev/null 2>&1; then
    echo "psql is not installed. Install the PostgreSQL client tools, or restore inside the database container." >&2
    exit 1
  fi
  echo "Restoring PostgreSQL database..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$TMP/db.sql" >/dev/null
else
  if [ ! -d "$TMP/data" ]; then
    echo "The backup does not contain an embedded database directory." >&2
    exit 1
  fi
  case "$DATA_DIR" in
    ""|"/"|".") echo "Refusing to use DATA_DIR='$DATA_DIR'." >&2; exit 1 ;;
  esac
  echo "Restoring embedded database into $DATA_DIR..."
  if [ -e "$DATA_DIR" ]; then
    rm -rf "$DATA_DIR"
  fi
  mkdir -p "$DATA_DIR"
  cp -a "$TMP/data/." "$DATA_DIR/"
fi

if [ -d "$TMP/uploads" ]; then
  echo "Restoring uploads into $UPLOAD_DIR..."
  mkdir -p "$UPLOAD_DIR"
  cp -a "$TMP/uploads/." "$UPLOAD_DIR/"
fi

echo "Restore complete. Start the app again and check /api/health."
