#!/usr/bin/env bash
set -euo pipefail

HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8899/api/health}"
EXPECTED_SERVICE="${EXPECTED_SERVICE:-danatel-api}"

response="$(curl --fail --silent --show-error --max-time 10 "$HEALTH_URL")"
if ! grep -Fq '"ok":true' <<<"$response" || ! grep -Fq "\"service\":\"$EXPECTED_SERVICE\"" <<<"$response"; then
  echo "Health check failed: $response" >&2
  exit 1
fi
echo "Health check passed: $HEALTH_URL"
