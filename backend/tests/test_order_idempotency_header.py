"""Санҷишҳои идемпотентии фармоиш барои мизоҷони web/mobile."""
from __future__ import annotations

import uuid

from fastapi.testclient import TestClient


def _order_payload(client: TestClient) -> dict:
    games = client.get("/api/games?lang=tj").json()
    slug = games[0]["slug"]
    product_id = client.get(f"/api/games/{slug}?lang=tj").json()["products"][0]["id"]
    return {
        "game_slug": slug,
        "product_id": product_id,
        "player_id": "123456789",
        "language": "tj",
        "payment_method": "dc_wallet",
    }


def test_idempotency_key_header_reuses_guest_order(client: TestClient):
    payload = _order_payload(client)
    key = f"mobile-{uuid.uuid4().hex}"

    first = client.post("/api/orders", json=payload, headers={"Idempotency-Key": key})
    second = client.post("/api/orders", json=payload, headers={"Idempotency-Key": key})

    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json()["order_id"] == first.json()["order_id"]
    assert second.json()["access_token"] == first.json()["access_token"]


def test_idempotency_key_header_rejects_oversized_value(client: TestClient):
    payload = _order_payload(client)
    response = client.post(
        "/api/orders",
        json=payload,
        headers={"Idempotency-Key": "x" * 65},
    )

    assert response.status_code == 422
    assert "too long" in response.json()["detail"]
