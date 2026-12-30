from __future__ import annotations

import hashlib
import hmac
import json

from app.config import settings
from app.services import toplane


def test_toplane_webhook_signature_is_checked_with_timestamp(monkeypatch):
    secret = "test-webhook-secret"
    body = json.dumps({"event": "order.fulfilled", "order_id": "tl-1"}).encode()
    timestamp = 1_700_000_000
    digest = hmac.new(secret.encode(), f"{timestamp}.".encode() + body, hashlib.sha256).hexdigest()
    signature = f"t={timestamp},v1={digest}"

    assert toplane.verify_webhook(body, signature, secret, now=timestamp)
    assert not toplane.verify_webhook(body, signature, secret, now=timestamp + 301)
    assert not toplane.verify_webhook(body + b"x", signature, secret, now=timestamp)


def test_toplane_configuration_requires_key(monkeypatch):
    monkeypatch.setattr(settings, "TOPLANE_API_URL", "https://toplaneb2b.com/api/v1")
    monkeypatch.setattr(settings, "TOPLANE_API_KEY", "")
    assert not toplane.configured()
    monkeypatch.setattr(settings, "TOPLANE_API_KEY", "test-key")
    assert toplane.configured()
