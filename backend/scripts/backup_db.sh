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
# SQLAlchemy driver prefix (`postgresql+psycopg://`) ба pg_dump нафаҳманд аст
PGURL="$(echo "${DATABASE_URL:-}" | sed -E 's#^postgresql\+psycopg2?://#postgresql://#')"
pg_dump "$PGURL" --no-owner --no-privileges --exclude-table='donatshop_products_backup_*' -f "$OUT"
echo "backup: $OUT ($(wc -c < "$OUT") bytes)"
