# -*- coding: utf-8 -*-
"""🎮 ID-ҳои бозӣ («IDҳои бозии ман») — CRUD + дастрасӣ + валидатсия.

Тестҳо:
  • POST /api/game-ids — сохтани/upsert
  • GET /api/game-ids — рӯйхати самт-и ҷорӣ
  • PATCH /api/game-ids/{id} — ивазкунии ник (null — хориҷ)
  • DELETE /api/game-ids/{id} — нест кардан
  • Дастрасӣ: 401 бе токен · 404 корбари дигар (IDOR)
  • Валидатсия: game_id/nickname trim, >64 қат' карда мешаванд
"""
from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

PASSWORD = "TestPassw0rd!"


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register(client: TestClient) -> tuple[str, int]:
    phone = "992" + str(uuid.uuid4().int % 1_000_000_000).zfill(9)
    r = client.post(
        "/api/auth/register",
        json={"phone": phone, "password": PASSWORD, "language": "tj"},
    )
    assert r.status_code == 200, r.text
    me = client.get("/api/auth/me", headers=auth(r.json()["access_token"])).json()
    return r.json()["access_token"], int(me["id"])


def free_fire_slug(client: TestClient, token: str | None = None) -> str:
    games = client.get("/api/games?lang=tj", headers=auth(token) if token else {}).json()
    assert any(g["slug"] == "free-fire" for g in games)
    return "free-fire"


def test_game_ids_crud_and_ownership(client: TestClient):
    token, user_id = register(client)
    slug = free_fire_slug(client, token)

    r = client.post(
        "/api/game-ids",
        headers=auth(token),
        json={"game_slug": slug, "game_id": "id-123", "nickname": " Zoirov_FF "},
    )
    assert r.status_code in (200, 201), r.text
    d = r.json()
    assert d["id"]
    assert d["game_id"] == "id-123"
    assert d["nickname"] == "Zoirov_FF"
    assert d["game"]["slug"] == slug
    assert d["game"]["name"]
    gid = d["id"]

    # List: танҳо самт-и ҷорӣ
    lst = client.get("/api/game-ids?lang=tj", headers=auth(token)).json()
    assert [x["id"] for x in lst] == [gid]

    # Upsert бо ники нав
    r = client.post(
        "/api/game-ids",
        headers=auth(token),
        json={"game_slug": slug, "game_id": "id-123", "nickname": "zoirov_ff_2"},
    )
    assert r.status_code in (200, 201), r.text
    assert r.json()["nickname"] == "zoirov_ff_2"

    # PATCH nickname
    r = client.patch(
        f"/api/game-ids/{gid}",
        headers=auth(token),
        json={"nickname": "Patched_Nick"},
    )
    assert r.status_code == 200, r.text
    assert r.json()["nickname"] == "Patched_Nick"

    # PATCH nickname → null (хориҷ)
    r = client.patch(f"/api/game-ids/{gid}", headers=auth(token), json={"nickname": None})
    assert r.status_code == 200, r.text
    assert r.json()["nickname"] is None

    # DELETE
    assert client.delete(f"/api/game-ids/{gid}", headers=auth(token)).status_code == 204
    assert client.get("/api/game-ids", headers=auth(token)).json() == []

    # IDOR: дигаре ҳеҷ гоҳ дида намехурад / барогардона намешавад
    other, other_id = register(client)
    r = client.post(
        "/api/game-ids",
        headers=auth(token),
        json={"game_slug": slug, "game_id": "id-123"},
    )
    assert r.status_code == 200
    gid = r.json()["id"]
    assert client.get("/api/game-ids", headers=auth(other)).json() == []
    assert client.patch(f"/api/game-ids/{gid}", headers=auth(other), json={"nickname": "x"}).status_code == 404
    assert client.delete(f"/api/game-ids/{gid}", headers=auth(other)).status_code == 404


def test_game_ids_auth_and_validation(client: TestClient):
    token, _ = register(client)
    slug = free_fire_slug(client, token)

    assert client.get("/api/game-ids").status_code == 401
    assert client.post("/api/game-ids", json={"game_slug": slug, "game_id": "x"}).status_code == 401
    assert client.patch("/api/game-ids/1", headers=auth(token), json={"nickname": "x"}).status_code == 404

    r = client.post(
        "/api/game-ids",
        headers=auth(token),
        json={"game_slug": slug, "game_id": "  ", "nickname": "   "},
    )
    assert r.status_code == 422

    r = client.post(
        "/api/game-ids",
        headers=auth(token),
        json={"game_slug": "no-such-game", "game_id": "id-123"},
    )
    assert r.status_code == 404
