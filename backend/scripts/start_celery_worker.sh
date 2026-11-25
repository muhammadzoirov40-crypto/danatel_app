#!/usr/bin/env bash
# 🧵 Celery worker барои вазифаҳои заминави́ (GeoIP / User-Agent / трафик)
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -f .env ]]; then set -a; source .env; set +a; fi
: "${CELERY_BROKER_URL:?CELERY_BROKER_URL should be set in .env}"
exec venv/bin/celery -A app.tasks.celery_app:celery_app worker \
  --loglevel=INFO --queues=default --concurrency=2 --hostname=danatel@%h
