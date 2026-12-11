# -*- coding: utf-8 -*-
"""
📊 Санҷиши Омор (бахши 1 — талаби соҳиб, 05.12.2026):

  · GET /api/admin/stats/overview?period=today|week|month|all
  · Ҳисоби фоида = даромад − харид (Decimal, 0.01, HALF_UP)
  · ТАҚСИМ БЕ 0: 0 фармоиш → avg = 0 (на ZeroDivisionError)
  · Даромади БЕ нархи харид → uncosted_revenue_tjs (огоҳинома)
  · Муҳофизат: 401 бе токен, 403 бе мақоми админ
  · Давраи нодуруст → 422
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models import Game, Order, OrderStatus, Product, User
from app.routers.admin_extra import _avg_per_order, _period_start, _q

URL = "/api/admin/stats/overview"


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def admin_token(client: TestClient) -> str:
    r = client.post(
        "/api/auth/login",
        json={"phone": settings.ADMIN_PHONE, "password": settings.ADMIN_PASSWORD},
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _register(client: TestClient) -> tuple[str, str]:
    """Қайди корбар (ғайри-админ) → (phone, token)."""
    phone = "992" + str(uuid.uuid4().int % 1_000_000_000).zfill(9)
    r = client.post(
        "/api/auth/register",
        json={"phone": phone, "password": "TestPassw0rd!", "language": "tj"},
    )
    assert r.status_code == 200, r.text
    return phone, r.json()["access_token"]


def _free_fire(db: Session) -> tuple[Game, Product]:
    game = db.query(Game).filter(Game.slug == "free-fire").first()
    assert game is not None, "бозии seed ёфт нашуд"
    product = (
        db.query(Product)
        .filter(Product.game_id == game.id, Product.is_active.is_(True))
        .order_by(Product.id.asc())
        .first()
    )
    assert product is not None
    return game, product


def _mk_paid_order(
    db: Session, *, amount: float, cost: float | None
) -> tuple[Order, callable]:
    """Фармоиши пардохтшуда бо МАҲСУЛОТИ МАХСУС.

    ✅ Маҳсулоти нав (`is_active=False`, sku-и беназир) → ҳисоб НОБОЯД аз
       фармоишҳои seed ё тестҳои дигар вобаста бошад.
    ⚠️ Бармегардонад `(order, cleanup)` — `cleanup()` ПЕШ аз `db.close()`
       дахил шавад (фармоиш, баъд маҳсулот нест мешаванд).
    `cost=None` → cost = 0 (сутун NOT NULL).
    """
    game, _ = _free_fire(db)
    product = Product(
        game_id=game.id,
        name_tj="TEST_STAT",
        name_ru="TEST_STAT",
        name_en="TEST_STAT",
        name_uz="TEST_STAT",
        price_tjs=amount,
        cost_tjs=cost or 0,
        amount=0,
        is_active=False,  # пинҳон → дар UI/тестҳои дигар тағир намедиҳад
        sku=f"test-stat-{uuid.uuid4().hex[:10]}",
    )
    db.add(product)
    db.flush()

    order = Order(
        user_id=None,
        game_id=game.id,
        product_id=product.id,
        player_id="999000111",
        player_nickname="TEST",
        quantity=1,
        amount_tjs=amount,
        payment_method="dc_wallet",
        status=OrderStatus.PAID,
        language="tj",
        fl_ref="ref:t1",
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    def cleanup() -> None:
        db.delete(order)  # аввал фармоиш (FK → product)
        db.commit()
        db.delete(product)
        db.commit()

    return order, cleanup


# =====================================================================
# 1. МУҲОФИЗАТ
# =====================================================================
def test_overview_requires_auth(client: TestClient):
    assert client.get(URL).status_code == 401


def test_overview_requires_admin(client: TestClient):
    _phone, user_token = _register(client)
    r = client.get(URL, headers=auth(user_token))
    assert r.status_code == 403, r.text


# =====================================================================
# 2. ДАВРАҲО + ВАЛИДАТСИЯ
# =====================================================================
def test_all_periods_ok_and_echoed(client: TestClient):
    h = auth(admin_token(client))
    for p in ("today", "week", "month", "all"):
        r = client.get(URL, params={"period": p}, headers=h)
        assert r.status_code == 200, f"{p}: {r.text}"
        assert r.json()["period"] == p


def test_invalid_period_422(client: TestClient):
    h = auth(admin_token(client))
    r = client.get(URL, params={"period": "banana"}, headers=h)
    assert r.status_code == 422, r.text


# =====================================================================
# 3. ШАКЛ (ҳамаи 6 картҳо + чарт)
# =====================================================================
def test_overview_shape(client: TestClient):
    h = auth(admin_token(client))
    body = client.get(URL, params={"period": "today"}, headers=h).json()
    for key in (
        "period",
        "profit_tjs",
        "revenue_tjs",
        "cost_tjs",
        "orders",
        "paid_orders",
        "new_users",
        "avg_profit_per_order_tjs",
        "uncosted_revenue_tjs",
        "granularity",
        "daily",
    ):
        assert key in body, f"куҷо {key}?"

    # Имрӯз → соатӣ, рӯзҳо → рӯзона
    assert body["granularity"] == "hour"
    week = client.get(URL, params={"period": "week"}, headers=h).json()
    assert week["granularity"] == "day"

    # Чарт холӣ НЕСТ барои «Имрӯз» (сатрҳои соат пур карда мешаванд)
    assert isinstance(body["daily"], list) and len(body["daily"]) > 0
    assert all("label" in p and "profit_tjs" in p for p in body["daily"])

    # Ҳеҷ гоҳ манфӣ/нол нест
    assert body["paid_orders"] >= 0
    assert body["orders"] >= 0
    assert body["avg_profit_per_order_tjs"] >= 0 or body["profit_tjs"] < 0


# =====================================================================
# 4. ҲИСОБИ ФОИДА = ДАРОМАД − ХАРИД
# =====================================================================
def test_profit_equals_revenue_minus_cost(client: TestClient):
    h = auth(admin_token(client))
    body = client.get(URL, params={"period": "today"}, headers=h).json()
    # 0.01 — хатогии гармшудаи float ҳангоми ҷамъкунӣ
    assert abs(
        body["profit_tjs"] - (body["revenue_tjs"] - body["cost_tjs"])
    ) <= 0.01, body


def test_new_paid_order_moves_profit(client: TestClient):
    h = auth(admin_token(client))
    before = client.get(URL, params={"period": "today"}, headers=h).json()

    db = SessionLocal()
    cleanup = None
    try:
        _order, cleanup = _mk_paid_order(db, amount=100.0, cost=60.0)
        # Ҷавоб ДАР ҲОЛБАТИ нархи хариди 60 гирифта мешавад
        after = client.get(URL, params={"period": "today"}, headers=h).json()

        # Даромад +100, харид +60, фоида +40 (Decimal → 0.01)
        assert abs((after["revenue_tjs"] - before["revenue_tjs"]) - 100.0) <= 0.01
        assert abs((after["cost_tjs"] - before["cost_tjs"]) - 60.0) <= 0.01
        assert abs((after["profit_tjs"] - before["profit_tjs"]) - 40.0) <= 0.01
        assert after["orders"] == before["orders"] + 1
    finally:
        if cleanup:
            cleanup()
        db.close()


def test_uncosted_revenue_reported(client: TestClient):
    """Фармоиш БЕ нархи харид → даромадаш ба uncosted мебарояд (огоҳинома)."""
    h = auth(admin_token(client))
    before = client.get(URL, params={"period": "today"}, headers=h).json()

    db = SessionLocal()
    cleanup = None
    try:
        # cost = 0 → «бе нархи харид» (сутун NOT NULL)
        _order, cleanup = _mk_paid_order(db, amount=77.0, cost=0)
        after = client.get(URL, params={"period": "today"}, headers=h).json()

        assert abs(
            (after["uncosted_revenue_tjs"] - before["uncosted_revenue_tjs"]) - 77.0
        ) <= 0.01
        # Харид барои ин фармоиш илова НАШУД (cost = 0)
        assert abs((after["cost_tjs"] - before["cost_tjs"])) <= 0.01
        # ⚠️ Даромади бе харид ба ФОИДА ҷорӣ мешавад → ҳамин сабаби
        #    огоҳиномаи зарди дар UI: фоида то 77 баландтар нишон дода мешавад
        assert abs((after["profit_tjs"] - before["profit_tjs"]) - 77.0) <= 0.01
    finally:
        if cleanup:
            cleanup()
        db.close()


# =====================================================================
# 5. ЮНИТ: ТАҚСИМ БЕ 0 + ДАВРА + ROUNDING
# =====================================================================
def test_avg_division_by_zero_is_zero():
    """0 фармоиш → 0, НЕ ZeroDivisionError (талаби техникӣ)."""
    assert _avg_per_order(Decimal("1000"), 0) == Decimal("0")
    assert _avg_per_order(Decimal("1000"), -5) == Decimal("0")


def test_avg_per_order_positive():
    assert _avg_per_order(Decimal("100"), 4) == Decimal("25")
    # Тاқсим бо рӯшноӣ: 10 / 3 → 3.333… (бе захираи float)
    assert _avg_per_order(Decimal("10"), 3) == Decimal("10") / Decimal("3")


def test_period_start_boundaries():
    now = datetime(2026, 12, 6, 15, 45, 30)

    today = _period_start("today", now)
    assert today == datetime(2026, 12, 6, 0, 0, 0)  # сарҳади рӯз

    week = _period_start("week", now)
    assert week == datetime(2026, 11, 30, 0, 0, 0)  # 7 рӯз бо имрӯз
    assert (now - week).days == 6

    month = _period_start("month", now)
    assert month == datetime(2026, 11, 7, 0, 0, 0)  # 30 рӯз бо имрӯз

    assert _period_start("all", now) is None  # ҳамаи вақт


def test_q_rounding_half_up():
    """Пул = Decimal, 0.01, HALF_UP (на Banker's rounding)."""
    assert _q(Decimal("1.005")) == 1.01
    assert _q(Decimal("1.004")) == 1.0
    assert _q(Decimal("0")) == 0.0
    assert _q(Decimal("-2.345")) == -2.35


# =====================================================================
# 6. РАНГҲО: фоидаи манфӣ → сурх (танҳо мантиқи ҷавоб)
# =====================================================================
def test_negative_profit_returned_as_is(client: TestClient):
    """Агар харид аз даромад зиёд бошад → фоида МАНФӢ (на 0)."""
    h = auth(admin_token(client))
    body = client.get(URL, params={"period": "all"}, headers=h).json()
    # Дар ҳамаи ҳолатҳо profit = revenue − cost (бе clamp)
    assert abs(
        body["profit_tjs"] - (body["revenue_tjs"] - body["cost_tjs"])
    ) <= 0.01
