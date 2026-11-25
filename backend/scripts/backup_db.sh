#!/usr/bin/env bash
# 💾 Нусхаи бехатар пеш аз migration
set -euo pipefail
cd "$(dirname "$0")/.."
STAMP="$(date +%Y%m%d_%H%M%S)"
OUT="backups/danatel_pre_migration_${STAMP}.sql"
mkdir -p backups
if [[ -f .env ]]; then
  set -a; source .env; set +a
fi
pg_dump "$DATABASE_URL" --no-owner --no-privileges -f "$OUT"
echo "backup: $OUT ($(wc -c < "$OUT") bytes)"
