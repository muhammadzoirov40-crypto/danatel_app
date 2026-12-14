# -*- coding: utf-8 -*-
"""🎁 /api/bonus/overview — сатҳҳои фаъол + пешрасонии имрӯз (system C).

Санҷиши таблиготи STEP-2:
  below first tier=0 · exactly at tier · between tiers · multiple tiers ·
  repeated callback = no double · `reach`=threshold_amount (на reach_amount) ·
  kind="bonus" (на daily_bonus) · `bonusEarnedToday` · `nextTier`.
(Рӯзгузаронии ягона дар test_daily_bonus санҷида мешавад.)
"""
from __future__ import annotations

import uuid
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.models import BalanceRequest, BalanceRequestStatus, BonusTier, Game, Order, OrderStatus, Product

PASSWORD = "TestPassw0rd!"
URL = "/api/bonus/overview"


@pytest.fixture(scope="module", autouse=True)
def _restore_bonus_tiers(client):
    """Сатҳҳои ивазкардаи ин модул ба санҷишҳои баъдӣ таъсир нарасонанд."""
    table = BonusTier.__table__
    with SessionLocal() as db:
        original = [dict(row) for row in db.execute(table.select()).mappings()]
    try:
        yield
    finally:
        with SessionLocal() as db:
            db.execute(table.delete())
            if original:
                db.execute(table.insert(), original)
            db.commit()


def _register(client: TestClient) -> str:
    phone = "992" + str(uuid.uuid4().int % 1_000_000_000).zfill(9)
    r = client.post("/api/auth/register", json={"phone": phone, "password": PASSWORD, "language": "tj"})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _auth(tok: str) -> dict:
    return {"Authorization": f"Bearer {tok}"}


def _set_tiers(*rows) -> None:
    db = SessionLocal()
    try:
        db.query(BonusTier).delete()
        for reach, bonus in rows:
            db.add(BonusTier(threshold_amount=Decimal(str(reach)), bonus_amount=Decimal(str(bonus)), is_active=True, sort_order=0))
        db.commit()
    finally:
        db.close()


def _user_id(client: TestClient, tok: str) -> int:
    r = client.get("/api/auth/me", headers=_auth(tok))
    return r.json()["id"]


def _add_paid_order(user_id: int, amount: float) -> None:
    db = SessionLocal()
    try:
        game = db.query(Game).first(); assert game is not None
        prod = db.query(Product).filter(Product.game_id == game.id).order_by(Product.id.asc()).first(); assert prod is not None
        db.add(Order(user_id=user_id, game_id=game.id, product_id=prod.id, player_id="1", quantity=1,
                     amount_tjs=amount, payment_method="dc_wallet", status=OrderStatus.PAID, language="tj"))
        db.commit()
    finally:
        db.close()


def test_overview_requires_auth(client: TestClient):
    assert client.get(URL).status_code == 401


def test_overview_shape_and_naming(client: TestClient):
    tok = _register(client)
    _set_tiers((100, 10), (300, 30))
    d = client.get(URL, headers=_auth(tok)).json()
    assert d["kind"] == "bonus"            # на "daily_bonus"
    assert set(d) >= {"todayTotal", "tiers", "nextTier", "bonusEarnedToday", "resets_at"}
    tr = d["tiers"][0]
    assert "reach" in tr and tr["reach"] == tr["threshold_amount"]  # на reach_amount
    assert "bonus_amount" in tr
    # below first tier = 0
    assert tr["reached"] is False and tr["claimed"] is False
    assert d["bonusEarnedToday"] in (0, 0.0, "0", "0.00")


def test_exactly_at_tier_and_between_and_multiple(client: TestClient):
    tok = _register(client); uid = _user_id(client, tok)
    _set_tiers((100, 10), (300, 30))

    _add_paid_order(uid, 100.0)  # exactly at tier
    d = client.get(URL, headers=_auth(tok)).json()
    reached = [t for t in d["tiers"] if t["reached"]]
    assert len(reached) == 1 and reached[0]["reach"] in (100, "100", "100.00")
    assert d["bonusEarnedToday"] not in (0, 0.0, "0", "0.00")

    _add_paid_order(uid, 50.0)   # between tiers -> only 100 reached (once)
    d = client.get(URL, headers=_auth(tok)).json()
    assert len([t for t in d["tiers"] if t["reached"]]) == 1

    _add_paid_order(uid, 150.0)  # total 300 -> both tiers reached
    d = client.get(URL, headers=_auth(tok)).json()
    assert len([t for t in d["tiers"] if t["reached"]]) == 2
    assert d["nextTier"] is None


def test_repeated_callback_no_double_credit(client: TestClient):
    tok = _register(client); uid = _user_id(client, tok)
    _set_tiers((100, 10))
    _add_paid_order(uid, 100.0)

    a = client.get(URL, headers=_auth(tok)).json()
    b = client.get(URL, headers=_auth(tok)).json()  # repeated
    earned = lambda x: Decimal(str(x["bonusEarnedToday"]))
    assert earned(a) == earned(b)
    claimed = [t for t in b["tiers"] if t["claimed"]]
    assert len(claimed) == 1


def _add_topup(user_id: int, amount: float, status: str) -> None:
    db = SessionLocal()
    try:
        db.add(BalanceRequest(user_id=user_id, amount_tjs=Decimal(str(amount)), status=status))
        db.commit()
    finally:
        db.close()


def test_topup_approved_today_shows_total_and_bonus(client: TestClient):
    """USER REQUIREMENT: 100 sm accepted today -> todayTotal=100 + bonus +10 once."""
    tok = _register(client); uid = _user_id(client, tok)
    _set_tiers((100, 10))
    _add_topup(uid, 100.0, BalanceRequestStatus.APPROVED)

    d = client.get(URL, headers=_auth(tok)).json()
    assert Decimal(str(d["todayTotal"])) == Decimal("100")
    assert Decimal(str(d["bonusEarnedToday"])) == Decimal("10")
    assert d["kind"] == "bonus"
    reached = [t for t in d["tiers"] if t["reached"]]
    assert len(reached) == 1
    assert reached[0]["reach"] in (100, "100", "100.00")

    # repeated -> no double credit
    again = client.get(URL, headers=_auth(tok)).json()
    assert Decimal(str(again["bonusEarnedToday"])) == Decimal("10")


def test_pending_topup_not_counted_but_shown(client: TestClient):
    tok = _register(client); uid = _user_id(client, tok)
    _set_tiers((100, 10))
    _add_topup(uid, 100.0, BalanceRequestStatus.PENDING)

    d = client.get(URL, headers=_auth(tok)).json()
    assert Decimal(str(d["todayTotal"])) == Decimal("0")     # pending NOT counted
    assert len([t for t in d["tiers"] if t["reached"]]) == 0
    assert Decimal(str(d.get("pendingTotal", 0))) == Decimal("100")  # «В интизорӣ»
