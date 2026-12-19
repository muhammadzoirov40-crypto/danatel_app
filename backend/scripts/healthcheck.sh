#!/usr/bin/env bash
set -euo pipefail

HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8899/api/health}"
EXPECTED_SERVICE="${EXPECTED_SERVICE:-danatel-api}"
HEALTH_RETRIES="${HEALTH_RETRIES:-12}"
HEALTH_DELAY="${HEALTH_DELAY:-2}"

response=""
for attempt in $(seq 1 "$HEALTH_RETRIES"); do
  if response="$(curl --fail --silent --show-error --max-time 10 "$HEALTH_URL" 2>&1)" \
    && grep -Fq '"ok":true' <<<"$response" \
    && grep -Fq "\"service\":\"$EXPECTED_SERVICE\"" <<<"$response"; then
    echo "Health check passed on attempt $attempt/$HEALTH_RETRIES: $HEALTH_URL"
    exit 0
  fi
  if [ "$attempt" -lt "$HEALTH_RETRIES" ]; then
    sleep "$HEALTH_DELAY"
  fi
done

echo "Health check failed after $HEALTH_RETRIES attempts: $response" >&2
exit 1
