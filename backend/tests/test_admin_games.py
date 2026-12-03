# -*- coding: utf-8 -*-
"""
🎮 Санҷишҳо: хомӯш/фаъол кардани БОЗӢ аз панели admin (соҳиб 03.12.2026).

Талаби соҳиб: «агар аз admin хомӯш кунам, ҳамин бозӣ нест шавад».

Ин ҷо санҷида мешавад:
  · PATCH /api/admin/games/{slug}  — танҳо ба админ (401/403 барои дигарон)
  · номаълум slug                  → 404
  · пуст body                      → 400 (ягон майдон иваз нашуд)
  · is_active=false                → аз /api/games МЕАФТАД + саҳифааш 404
  · is_active=true                 → БАРМЕГАРДАД (бозгаштан = як тугма)
  · ислоҳи ҷузъӣ                   → майдонҳои дигар ДАСТ НАМЕХУРАНД
  · GET /api/admin/games           → is_active дар ҷавоб ҳаст

⚠️ Ҳар тест бозии худро месозад ва ДАР `finally` АЗ DB ПОК МЕКУНАД,
   то ягон тести дигарро вайрон накунад (free-fire-и seed дастназардод).
"""
from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models import Game

SLUG = "zz-toggle-test"


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def admin_token(client: TestClient) -> str:
    r = client.post(
        "/api/auth/login",
        json={"phone": settings.ADMIN_PHONE, "password": settings.ADMIN_PASSWORD},
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _cleanup() -> None:
    """Поксозӣ — бозии тестӣ аз DB нест мешавад (ҳатмо, ҳатто ҳангоми хатогӣ)."""
    db: Session = SessionLocal()
    try:
        db.query(Game).filter(Game.slug == SLUG).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _make_game(client: TestClient) -> str:
    """Бозии тестӣ эҷод мекунад; агар аллакай боқӣ мондааст — аввал пок."""
    _cleanup()
    token = admin_token(client)
    r = client.post(
        "/api/admin/games",
        headers=auth(token),
        json={
            "slug": SLUG,
            "name_tj": "Тест Toggle",
            "name_ru": "Тест Toggle",
            "emoji": "🧪",
            "currency_tj": "алмос",
            "is_active": True,
            "sort_order": 9999,
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["slug"] == SLUG
    return token


# =====================================================================
# 1. ИҶОЗАТ
# =====================================================================
def test_patch_game_requires_admin(client: TestClient):
    token = _make_game(client)
    try:
        # корбари оддӣ → 403
        from test_topups import auth as user_auth, register

        user_token = register(client)
        r = client.patch(
            f"/api/admin/games/{SLUG}",
            headers=user_auth(user_token),
            json={"is_active": False},
        )
        assert r.status_code == 403, r.text

        # бе токен → 401/403
        r2 = client.patch(f"/api/admin/games/{SLUG}", json={"is_active": False})
        assert r2.status_code in (401, 403), r2.text
    finally:
        _cleanup()


def test_patch_game_unknown_slug_404(client: TestClient):
    token = admin_token(client)
    r = client.patch(
        "/api/admin/games/definitely-not-a-real-slug",
        headers=auth(token),
        json={"is_active": False},
    )
    assert r.status_code == 404, r.text


def test_patch_game_empty_body_400(client: TestClient):
    token = _make_game(client)
    try:
        r = client.patch(f"/api/admin/games/{SLUG}", headers=auth(token), json={})
        assert r.status_code == 400, r.text
    finally:
        _cleanup()


# =====================================================================
# 2. ҲАДАФИ АСОСӢ: хомӯш → аз сайт нест, бозгаштан → бармегардад
# =====================================================================
def test_toggle_off_hides_game_and_toggle_on_restores(client: TestClient):
    token = _make_game(client)
    try:
        # -- пеш: бояд дар рӯйхати кушода бошад
        r = client.get("/api/games")
        assert r.status_code == 200
        assert any(g["slug"] == SLUG for g in r.json()), "бозии нав дар /api/games нест"
        assert any(
            g["slug"] == SLUG and g.get("is_active") is True for g in r.json()
        ), "is_active=true бояд дар ҷавоби кушода бошад"

        # -- ХОМӮШ
        r = client.patch(
            f"/api/admin/games/{SLUG}", headers=auth(token), json={"is_active": False}
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["is_active"] is False, body

        # -- аз рӯйхати кушода МЕАФТАД
        r = client.get("/api/games")
        assert r.status_code == 200
        assert not any(g["slug"] == SLUG for g in r.json()), (
            "бозии хомӯшшуда ҳанӯз дар /api/games аст"
        )

        # -- саҳифаи худаш 404 мешавад
        r = client.get(f"/api/games/{SLUG}")
        assert r.status_code == 404, f"саҳифаи бозии хомӯш бояд 404 бошад, гирифт {r.status_code}"

        # -- admin ҳанӯз мебинад (бо is_active=false)
        r = client.get("/api/admin/games", headers=auth(token))
        assert r.status_code == 200
        row = next((g for g in r.json() if g["slug"] == SLUG), None)
        assert row is not None, "admin бояд бозии хомӯшшударо ҳанӯз нишон диҳад"
        assert row["is_active"] is False

        # -- БОЗГАШТАН = як тугма
        r = client.patch(
            f"/api/admin/games/{SLUG}", headers=auth(token), json={"is_active": True}
        )
        assert r.status_code == 200, r.text
        assert r.json()["is_active"] is True

        r = client.get("/api/games")
        assert r.status_code == 200
        assert any(g["slug"] == SLUG for g in r.json()), "бозӣ бояд бармегардад"
    finally:
        _cleanup()


# =====================================================================
# 3. Ислоҳи ҷузъӣ — майдонҳои дигар ДАСТ НАМЕХУРАНД
# =====================================================================
def test_partial_patch_leaves_other_fields_alone(client: TestClient):
    token = _make_game(client)
    try:
        before = client.get("/api/admin/games", headers=auth(token)).json()
        orig = next(g for g in before if g["slug"] == SLUG)

        # танҳо emoji иваз мешавад
        r = client.patch(
            f"/api/admin/games/{SLUG}", headers=auth(token), json={"emoji": "🎯"}
        )
        assert r.status_code == 200, r.text
        after = r.json()
        assert after["emoji"] == "🎯"
        # майдонҳои дигар ҳамон мемонанд
        assert after["name"] == orig["name"], "ислоҳи ҷузъӣ номро вайрон кард"
        assert after["currency"] == orig["currency"]
        assert after["is_active"] == orig["is_active"]

        # `sort_order` дар ҷавоби API нест → аз DB санҷида мешавад
        db: Session = SessionLocal()
        try:
            row = db.query(Game).filter(Game.slug == SLUG).first()
            assert row is not None
            assert row.sort_order == 9999, "ислоҳи ҷузъӣ sort_order-ро вайрон кард"
            assert row.name_tj == "Тест Toggle"
            assert row.emoji == "🎯"
        finally:
            db.close()
    finally:
        _cleanup()


def test_admin_games_list_exposes_is_active(client: TestClient):
    """Пеш `is_active` дар ҷавоби admin НЕСТ БУД → тугма ҳолатро намедид."""
    token = admin_token(client)
    r = client.get("/api/admin/games", headers=auth(token))
    assert r.status_code == 200, r.text
    rows = r.json()
    assert rows, "рӯйхати бозиҳо холӣ аст"
    assert all("is_active" in g for g in rows), "is_active дар ҷавоби admin нест"
