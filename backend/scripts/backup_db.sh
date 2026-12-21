#!/usr/bin/env bash
# 💾 Нусхаи бехатар пеш аз migration
#
# 19.12.2026: прод ҳоло аз SQLite (backend/danatel.db) кор мекунад —
# фолбэк, зеро пароли PostgreSQL дар .env нодуруст аст (ба root лозим).
# Скрипт аввал PG-ро кӯшиш мекунад; агар ноком шавад → худкор ба DB-и
# воқеии коркунанда (SQLite) мегузарад, то бэкап ҲАМЕША гирифта шавад.
set -euo pipefail
cd "$(dirname "$0")/.."
STAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p backups

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env || echo "⚠️ .env дар bash source нашуд — давом мекунем" >&2
  set +a
fi

# SQLAlchemy driver prefix (`postgresql+psycopg://`) ба pg_dump нафаҳманд аст
PGURL="$(echo "${DATABASE_URL:-}" | sed -E 's#^postgresql\+psycopg2?://#postgresql://#')"

if [[ "$PGURL" == postgresql://* ]]; then
  OUT="backups/danatel_pre_migration_${STAMP}.sql"
  if pg_dump "$PGURL" --no-owner --no-privileges \
      --exclude-table='donatshop_products_backup_*' -f "$OUT"; then
    echo "backup (PostgreSQL): $OUT ($(wc -c < "$OUT") bytes)"
    exit 0
  fi
  echo "⚠️ PostgreSQL ноком шуд (парол/дастрасӣ) → гузариш ба SQLite-и коркунанда" >&2
fi

# SQLite — DB-и воқеии коркунанда (фолбэк-и шаблони app.database)
if [[ -f danatel.db ]]; then
  OUT="backups/danatel_pre_migration_${STAMP}.db"
  python3 - "$OUT" <<'PY'
import pathlib
import sqlite3
import sys

dst = sys.argv[1]
src = sqlite3.connect("danatel.db")
out = sqlite3.connect(dst)
try:
    src.backup(out)  # online backup — амн ҳангоми WAL ва навиштани хидмат
finally:
    out.close()
    src.close()
print("backup (SQLite):", dst, pathlib.Path(dst).stat().st_size, "bytes")
PY
  exit 0
fi

echo "❌ ягон DB ёфт нашуд: PostgreSQL дастрас нест ва backend/danatel.db вуҷуд надорад" >&2
exit 1
