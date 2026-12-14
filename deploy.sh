#!/usr/bin/env bash
set -euo pipefail

# Deploy аз commit-и Git. Пеш аз иҷро тағйиротро commit ва push кунед.
REMOTE_HOST="${REMOTE_HOST:?REMOTE_HOST бояд дода шавад}"
REMOTE_PATH="${REMOTE_PATH:-/var/www/dcn709/data/donatshop}"
WEB_ROOT="${WEB_ROOT:?WEB_ROOT бояд дода шавад}"
BRANCH="${BRANCH:-game-catalog}"

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/frontend"
npm ci --no-audit --no-fund
npm run check:no-emoji
npm test
npm run build

ssh "$REMOTE_HOST" "cd '$REMOTE_PATH' && git pull --ff-only origin '$BRANCH' && cd frontend && npm ci --no-audit --no-fund && npm run build && rsync -a --exclude='index.html.bak-*' dist/ '$WEB_ROOT'/ && cd .. && systemctl --user restart danatel.service && bash backend/scripts/healthcheck.sh"
echo "Deploy completed: $BRANCH"
