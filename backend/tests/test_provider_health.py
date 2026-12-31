"""Endpoint-и ҳолати провайдерҳо: танҳо metadata, бе HTTP ба провайдер."""
from fastapi.testclient import TestClient


def test_provider_health_requires_admin(client: TestClient):
    from app.main import app
    from app.security import require_admin

    # Баъзе тестҳои кӯҳна dependency override-ро дар вақти нокомӣ боқӣ
    # мегузоранд; барои ин санҷиш иҷозаи воқеии админро барқарор мекунем.
    app.dependency_overrides.pop(require_admin, None)
    response = client.get("/api/admin/providers/health")
    assert response.status_code == 401


def test_provider_health_shape_is_safe_for_admin(client: TestClient):
    # Ба ҷои сохтани аккаунти админ аз dependency override истифода мебарем;
    # ин санҷиш ба базаи production ва ба провайдерҳо даст намерасонад.
    from app.main import app
    from app.security import require_admin

    class _Admin:
        is_admin = True

    app.dependency_overrides[require_admin] = lambda: _Admin()
    try:
        response = client.get("/api/admin/providers/health")
    finally:
        app.dependency_overrides.pop(require_admin, None)

    assert response.status_code == 200
    body = response.json()
    assert body["mode"] == "configuration_only"
    assert {item["id"] for item in body["providers"]} == {
        "fireloot",
        "alu",
        "leakstudio",
        "toplane",
        "dc_wallet",
    }
    assert all(item["probe"] == "not_run" for item in body["providers"])
    assert all(
        not {"api_key", "secret", "token"}.intersection(item)
        for item in body["providers"]
    )
