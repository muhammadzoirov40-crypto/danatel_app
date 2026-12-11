# -*- coding: utf-8 -*-
"""🎮 ALU (aluu.in) — webhook + санҷиши конфиг ҳангоми оғоз.

Сенарияҳо:
  1  Санҷиши оғоз: ALU_WEBHOOK_URL холӣ → блоккунанда (talabi №3);
     бо URL → холӣ; ALU_API_KEY нест → ҳеҷ талаб нест;
     ALU_SECRET_KEY холӣ → огоҳинома.
  2  Иҷро (talabi №4): webhook нест → ба ALU ФИРИСТО НАМЕШАВЕМ,
     фармоиш ноком + БАРГАРДОНИИ ПУЛ мешавад.
  3  Вебхук (talabi №5): successful → delivered;
     error → failed + баргардон; pending → ҳеҷ кор;
     имзои нодуруст → 401; фармоиш ёфт нашуд → 200 (skipped).
  4  Логҳо (talabi №6) дар ҳолати хатогӣ.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import uuid

from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.models import (
    BalanceTransaction,
    BalanceTransactionKind,
    Game,
    Order,
    OrderStatus,
    Product,
)
from app.services import delivery
from test_delivery_refund import _balance, _register

_ALU_KEY = "alu_test_key_0123456789"
_ALU_SECRET = "alu_test_secret_0123456789"


# =====================================================================
# 🧰 Ёрӣ
# =====================================================================
def _alu_order(user_id: int, *, amount: float = 6.0, sku: str = "577") -> int:
    """Фармоиши `paid` бо маҳсулоти ALU (provider=aluu)."""
    db = SessionLocal()
    try:
        game = db.query(Game).filter(Game.slug == "free-fire").first()
        assert game is not None, "бозии seed ёфт нашуд"
        product = Product(
            game_id=game.id,
            name_tj=f"ALU {uuid.uuid4().hex[:6]}",
            price_tjs=amount,
            amount=50,
            provider="aluu",
            sku=sku,
        )
        db.add(product)
        db.commit()
        db.refresh(product)
        order = Order(
            user_id=user_id,
            game_id=game.id,
            product_id=product.id,
            player_id="15542327285",
            quantity=1,
            amount_tjs=amount,
            payment_method="balance",
            status=OrderStatus.PAID,
            language="tj",
        )
        db.add(order)
        db.commit()
        db.refresh(order)
        return order.id
    finally:
        db.close()


def _set_fl_ref(order_id: int, ref: str | None) -> None:
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None
        order.fl_ref = ref
        db.commit()
    finally:
        db.close()


def _get_order(order_id: int) -> Order:
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None
        db.expunge(order)
        return order
    finally:
        db.close()


def _set_balance(user_id: int, value: float) -> None:
    db = SessionLocal()
    try:
        from app.models import User

        user = db.get(User, user_id)
        assert user is not None
        user.balance = value
        db.commit()
    finally:
        db.close()


def _refund_count(order_id: int) -> int:
    db = SessionLocal()
    try:
        return (
            db.query(BalanceTransaction)
            .filter(
                BalanceTransaction.order_id == order_id,
                BalanceTransaction.kind == BalanceTransactionKind.REFUND,
            )
            .count()
        )
    finally:
        db.close()


def _run_deliver(order_id: int) -> None:
    """`_deliver` бо сессияи тоза (Telegram дар тест хомӯш)."""
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None
        asyncio.run(delivery._deliver(db, order))
    finally:
        db.close()


def _post_alu(client: TestClient, payload: dict, *, secret: str | None = None):
    body = json.dumps(payload).encode()
    headers = {"Content-Type": "application/json"}
    if secret:
        headers["X-Webhook-Signature"] = "sha256=" + hmac.new(
            secret.encode(), body, hashlib.sha256
        ).hexdigest()
    return client.post("/api/webhook/alu", content=body, headers=headers)


# =====================================================================
# 1. САНҶИШИ ОҒОЗ (talabi №3)
# =====================================================================
def test_startup_check_blocks_without_webhook(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "")
    monkeypatch.setattr(settings, "ALU_WEBHOOK_REQUIRED", True)
    blockers, _ = delivery.alu_startup_check()
    assert blockers, "ALU_WEBHOOK_URL холӣ бояд блоккунанда диҳад"
    assert "ALU_WEBHOOK_URL" in blockers[0]
    assert "alu_partner_webhook_url" in blockers[0]


def test_startup_check_ok_with_webhook(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "https://x.tj/api/webhook/alu")
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)
    blockers, warnings = delivery.alu_startup_check()
    assert blockers == []
    assert warnings == []


def test_startup_check_warns_without_secret(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "https://x.tj/api/webhook/alu")
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", "")
    blockers, warnings = delivery.alu_startup_check()
    assert blockers == []
    assert any("ALU_SECRET_KEY" in w for w in warnings)


def test_startup_check_skipped_when_alu_off(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "")
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "")
    assert delivery.alu_startup_check() == ([], [])


def test_startup_check_not_blocking_when_not_required(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "")
    monkeypatch.setattr(settings, "ALU_WEBHOOK_REQUIRED", False)
    blockers, warnings = delivery.alu_startup_check()
    assert blockers == []
    assert any("ALU_WEBHOOK_URL" in w for w in warnings)


# =====================================================================
# 2. ИҶРО: WEBHOOK НЕСТ → ФИРИСТО НАМЕШАВЕМ + БАРГАРДОН (talabi №4)
# =====================================================================
def test_deliver_alu_refuses_and_refunds(client: TestClient, monkeypatch):
    """Webhook нест → POST /api/v.1/create иҷро намешавад, пул бармегардад."""
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "")
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    def _boom(*_a, **_k):  # noqa: ANN002
        raise AssertionError("ALU бояд даъват НАШАВАД")

    monkeypatch.setattr(delivery, "_alu", _boom)

    uid = _register(client)
    oid = _alu_order(uid, amount=6.0)
    _set_balance(uid, 20.0)

    _run_deliver(oid)

    order = _get_order(oid)
    assert order.status == OrderStatus.FAILED
    assert (order.fl_ref or "").startswith("ERR:alu_webhook_not_configured")
    assert _refund_count(oid) == 1
    assert abs(_balance(uid) - 26.0) < 0.001


def test_deliver_alu_sends_webhook_url(client: TestClient, monkeypatch):
    """Талаби соҳиб №2: `partner_webhook_url` ҳамеша дар create ҳаст."""
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(
        settings, "ALU_WEBHOOK_URL", "https://donatshop.test/api/webhook/alu"
    )
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    captured: dict = {}

    async def _fake_alu(method, path, *, json=None, timeout=30.0):  # noqa: A002
        captured["method"] = method
        captured["path"] = path
        captured["json"] = json or {}
        return {
            "success": True,
            "data": {"orderid": "ALUWEB1", "status": "pending"},
        }

    monkeypatch.setattr(delivery, "_alu", _fake_alu)

    uid = _register(client)
    oid = _alu_order(uid)
    _run_deliver(oid)

    assert captured.get("path") == "/api/v.1/create"
    assert (
        captured["json"].get("partner_webhook_url")
        == "https://donatshop.test/api/webhook/alu"
    )
    assert captured["json"].get("partner_orderid") == f"ALU-{oid}"

    order = _get_order(oid)
    assert order.status == OrderStatus.PAID  # pending → интизорӣ
    assert (order.fl_ref or "").startswith("ALU:")


# =====================================================================
# 3. ВЕБХУК (talabi №5)
# =====================================================================
def test_webhook_success_delivers(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    uid = _register(client)
    oid = _alu_order(uid)
    _set_fl_ref(oid, "ALU:ALU-777")

    r = _post_alu(
        client,
        {"partner_orderid": "ALU-777", "status": "successful", "orderid": "ALU-777"},
        secret=_ALU_SECRET,
    )
    assert r.status_code == 200, r.text
    assert r.json()["ok"] is True
    assert _get_order(oid).status == OrderStatus.DELIVERED


def test_webhook_error_refunds(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    uid = _register(client)
    oid = _alu_order(uid, amount=6.0)
    _set_balance(uid, 20.0)
    _set_fl_ref(oid, "ALU:ALU-778")

    r = _post_alu(
        client,
        {
            "partner_orderid": "ALU-778",
            "status": "error",
            "message": "invalid userid",
        },
        secret=_ALU_SECRET,
    )
    assert r.status_code == 200, r.text

    order = _get_order(oid)
    assert order.status == OrderStatus.FAILED
    assert (order.fl_ref or "").startswith("ERR:alu_error")
    assert _refund_count(oid) == 1
    assert abs(_balance(uid) - 26.0) < 0.001


def test_webhook_nested_data_and_orderid(client: TestClient, monkeypatch):
    """ALU метавонад `data`-и дохилӣ ва `orderid`-и худашро фиристад."""
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", "")

    uid = _register(client)
    oid = _alu_order(uid)
    _set_fl_ref(oid, "ALU:XYZ99")

    r = _post_alu(client, {"data": {"orderid": "XYZ99", "status": "successful"}})
    assert r.status_code == 200, r.text
    assert _get_order(oid).status == OrderStatus.DELIVERED


def test_webhook_pending_is_noop(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    uid = _register(client)
    oid = _alu_order(uid)
    _set_fl_ref(oid, "ALU:ALU-779")

    r = _post_alu(
        client, {"partner_orderid": "ALU-779", "status": "pending"}, secret=_ALU_SECRET
    )
    assert r.status_code == 200, r.text
    assert _get_order(oid).status == OrderStatus.PAID


def test_webhook_by_partner_orderid_without_fl_ref(client: TestClient, monkeypatch):
    """`partner_orderid = ALU-<id>` → рақами фармоиши мо (path 2)."""
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    uid = _register(client)
    oid = _alu_order(uid)
    _set_fl_ref(oid, "")  # ҳанӯз «ALU:...» гузошта нашудааст

    r = _post_alu(
        client,
        {"partner_orderid": f"ALU-{oid}", "status": "successful"},
        secret=_ALU_SECRET,
    )
    assert r.status_code == 200, r.text
    assert _get_order(oid).status == OrderStatus.DELIVERED


def test_webhook_bad_signature_rejected(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    body = json.dumps({"partner_orderid": "ALU-1", "status": "successful"}).encode()
    r = client.post(
        "/api/webhook/alu",
        content=body,
        headers={
            "X-Webhook-Signature": "sha256=" + "0" * 64,
            "Content-Type": "application/json",
        },
    )
    assert r.status_code == 401


def test_webhook_without_secret_still_accepted(client: TestClient, monkeypatch):
    """ALU_SECRET_KEY холӣ → кор мекунад, вале дар лог огоҳинома (talabi №6)."""
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", "")

    uid = _register(client)
    oid = _alu_order(uid)
    _set_fl_ref(oid, "ALU:ALU-780")

    r = _post_alu(client, {"partner_orderid": "ALU-780", "status": "successful"})
    assert r.status_code == 200, r.text
    assert _get_order(oid).status == OrderStatus.DELIVERED


def test_webhook_unknown_order_skipped(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    r = _post_alu(
        client,
        {"partner_orderid": "ALU-99999999", "status": "successful"},
        secret=_ALU_SECRET,
    )
    assert r.status_code == 200, r.text
    assert r.json().get("skipped") is True


def test_webhook_no_ref_skipped(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", _ALU_KEY)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)

    r = _post_alu(client, {"status": "successful"}, secret=_ALU_SECRET)
    assert r.status_code == 200, r.text
    assert r.json().get("skipped") is True


def test_webhook_disabled_without_api_key(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "")
    r = _post_alu(client, {"partner_orderid": "ALU-1", "status": "successful"})
    assert r.status_code == 400


def test_sig_helper_accepts_both_formats(monkeypatch):
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", _ALU_SECRET)
    raw = b'{"a":1}'
    digest = hmac.new(_ALU_SECRET.encode(), raw, hashlib.sha256).hexdigest()
    from app.routers.webhook import _alu_sig_ok  # noqa: PLC0415

    assert _alu_sig_ok(raw, digest) is True
    assert _alu_sig_ok(raw, f"sha256={digest}") is True
    assert _alu_sig_ok(raw, "0" * 64) is False
    assert _alu_sig_ok(raw, "") is False
