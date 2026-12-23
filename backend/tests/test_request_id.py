"""Пайгирии дархостҳо бе фош кардани маълумоти ҳассос."""
from fastapi.testclient import TestClient


def test_request_id_is_added_to_response(client: TestClient):
    response = client.get("/api/health")
    value = response.headers.get("x-request-id")
    assert response.status_code == 200
    assert value is not None
    assert 1 <= len(value) <= 64


def test_safe_client_request_id_is_preserved(client: TestClient):
    response = client.get("/api/health", headers={"X-Request-ID": "dev-test-42"})
    assert response.headers.get("x-request-id") == "dev-test-42"


def test_unsafe_client_request_id_is_replaced(client: TestClient):
    response = client.get("/api/health", headers={"X-Request-ID": "bad id\nsecret"})
    value = response.headers.get("x-request-id")
    assert value != "bad id\nsecret"
    assert value and "\n" not in value and " " not in value
