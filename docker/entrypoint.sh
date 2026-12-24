#!/bin/sh
set -eu
cd /app

echo "AVEL BRAIN: checking required public assets..."
sh scripts/check-public-assets.sh

echo "AVEL BRAIN: applying database migrations..."
./node_modules/.bin/tsx scripts/migrate.ts

echo "AVEL BRAIN: starting server on port ${PORT:-3000}"
exec ./node_modules/.bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
