#!/usr/bin/env bash
# Atomic full-dist deploy. Nginx root -> frontend/current symlink.
set -euo pipefail
APP_ROOT="${APP_ROOT:-/home/dev/.donatshop}"
FRONTEND_DIR="${FRONTEND_DIR:-$APP_ROOT/frontend}"
RELEASES="${RELEASES:-$APP_ROOT/releases}"
REMOTE_HOST="${REMOTE_HOST:-dev@37.27.245.216}"
STAMP="$(date +%Y%m%d%H%M%S)"
LOCAL_FRONTEND="$(cd "$(dirname "$0")/frontend" && pwd)"

cd "$LOCAL_FRONTEND"
npm run build
LOCAL_RELEASE="$PWD/dist"

# Verify every referenced file exists locally before touching live.
tmp_refs=$(mktemp)
tmp_files=$(mktemp)
find "$LOCAL_RELEASE" -type f -printf '%P\n' | sort > "$tmp_files"
# references from index.html + all assets/*.js
grep -oE '(src|href)="[^"]+"' "$LOCAL_RELEASE/index.html" | sed -E 's/^(src|href)="//; s/"$//' > "$tmp_refs"
grep -rohE '["'"'`][^"'"'`]+\.(js|css|png|webp|svg|ico|woff2?)["'"'`]' "$LOCAL_RELEASE/assets" 2>/dev/null | tr -d "\"'\`" >> "$tmp_refs" || true
refs=$(sort -u "$tmp_refs")
missing=0
while IFS= read -r ref; do
  [ -z "$ref" ] && continue
  case "$ref" in http*|//*|data:*|#*|/*) path="$LOCAL_RELEASE${ref}" ;; *) path="$LOCAL_RELEASE/$ref" ;; esac
  path="${path%%\?*}"; path="${path%%#*}"
  case "$path" in "$LOCAL_RELEASE"/*) ;; *) continue ;; esac
  if [ ! -f "$path" ]; then echo "MISSING: $ref"; missing=1; fi
done <<< "$refs"
if [ "$missing" = "1" ]; then echo "Refusing deploy: missing referenced files"; exit 1; fi
rm -f "$tmp_refs" "$tmp_files"

REMOTE_RELEASE="$RELEASES/$STAMP"
ssh "$REMOTE_HOST" "mkdir -p '$REMOTE_RELEASE' '$FRONTEND_DIR'"
scp -r "$LOCAL_RELEASE/." "$REMOTE_HOST:$REMOTE_RELEASE/"

# Copy previous release's assets WITHOUT overwriting so old clients don't get 404.
PREV=$(ssh "$REMOTE_HOST" "ls -1dt '$RELEASES'/* 2>/dev/null | head -n 1")
if [ -n "${PREV:-}" ]; then
  ssh "$REMOTE_HOST" "cp -an '$PREV/assets/.' '$REMOTE_RELEASE/assets/' 2>/dev/null || cp -nr '$PREV/assets/.' '$REMOTE_RELEASE/assets/' 2>/dev/null || true"
fi

# Atomic switch.
ssh "$REMOTE_HOST" "ln -sfn '$REMOTE_RELEASE' '$FRONTEND_DIR/current'"
ssh "$REMOTE_HOST" "nginx -t && nginx -s reload" || ssh "$REMOTE_HOST" "sudo nginx -t && sudo nginx -s reload"
# Keep last 3 releases.
ssh "$REMOTE_HOST" "ls -1dt '$RELEASES'/* 2>/dev/null | tail -n +4 | xargs -r rm -rf"
