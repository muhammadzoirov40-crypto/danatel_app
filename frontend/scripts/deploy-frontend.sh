#!/usr/bin/env bash
# Atomic full-dist deploy. Keep last 3 releases. Does NOT touch nginx.
set -euo pipefail
FRONTEND_DIR="${FRONTEND_DIR:-/home/dev/.donatshop/frontend}"
REMOTE_HOST="${REMOTE_HOST:-dev@37.27.245.216}"
RELEASES="${RELEASES:-$FRONTEND_DIR/releases}"
REMOTE_DIR="${REMOTE_DIR:-$FRONTEND_DIR/dist}"  # legacy: keep dist symlink to current
cd "$(dirname "$0")/.."
npm run build
STAMP="$(date +%Y%m%d%H%M%S)"
TAR=/tmp/frontend-dist-$STAMP.tar

# verify referenced chunks exist locally (MISSING prints nothing on success)
tmp_refs=$(mktemp)
grep -oE '(src|href)="[^"]+"' dist/index.html | sed -E 's/^(src|href)="//; s/"$//' > "$tmp_refs"
grep -rohE "[\"'\`][^\"'\`]+\.(js|css)[\"'\`]" dist/assets 2>/dev/null | tr -d "\"'\`" >> "$tmp_refs" || true
while IFS= read -r ref; do
  [ -z "$ref" ] && continue
  case "$ref" in http*|//*|data:*|\#*) continue ;; esac
  p="dist${ref}"; p="${p%%\?*}"; p="${p%%#*}"
  case "$p" in dist/*) [ -f "$p" ] || { echo "MISSING: $ref"; rm -f "$tmp_refs"; exit 1; } ;; esac
done < <(sort -u "$tmp_refs")
rm -f "$tmp_refs"

tar -cf "$TAR" -C dist .
ssh "$REMOTE_HOST" "mkdir -p '$RELEASES'"
scp "$TAR" "$REMOTE_HOST:/tmp/frontend-dist-$STAMP.tar"
# NOTE: nginx root is `releases/dist` — a REAL DIRECTORY
# (/etc/nginx/sites-enabled/donatshop-ssl.conf:19), NOT the `current` symlink.
# So the new build must be swapped INTO `releases/dist`; merely pointing
# `current` at a stamp would leave the site serving the old build.
ssh "$REMOTE_HOST" "
  set -e
  NEW='$RELEASES/.dist.new'
  rm -rf \"\$NEW\" && mkdir -p \"\$NEW\"
  tar -xf /tmp/frontend-dist-$STAMP.tar -C \"\$NEW\"
  CUR='$RELEASES/dist'
  # keep previous assets so already-cached index.html keeps resolving its chunks
  if [ -d \"\$CUR\" ]; then cp -an \"\$CUR/assets/.\" \"\$NEW/assets/\" 2>/dev/null || cp -nr \"\$CUR/assets/.\" \"\$NEW/assets/\" 2>/dev/null || true; fi
  # rotate: dist -> dist.prev_<stamp>, new -> dist
  if [ -d \"\$CUR\" ]; then mv \"\$CUR\" '$RELEASES/dist.prev_$STAMP'; fi
  mv \"\$NEW\" \"\$CUR\"
  ln -sfn \"\$CUR\" '$FRONTEND_DIR/current'
  rm -rf '$REMOTE_DIR'
  ln -sfn '$FRONTEND_DIR/current' '$REMOTE_DIR'   # legacy dist -> current
  # keep last 3 backups
  ls -1dt '$RELEASES'/dist.prev_* 2>/dev/null | tail -n +4 | xargs -r rm -rf
"
rm -f "$TAR"
