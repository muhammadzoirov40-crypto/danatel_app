# -*- coding: utf-8 -*-
"""🔢 МИҚДОРИ ЗИЁДА — «N бор равонкун» (09.12.2026).

Сабаб: ALU ва FireLoot параметри `quantity` НАДОРАНД → фармоиши quantity=3
бо 3 баробар пул канда мешуд, вале ТАНАҲО ЯК дархост мерафт → мизоҷ 1 мегирифт.

Сенарияҳо:
  1  `_part_ref`: 1 → `ALU-123` (кӯҳна), 2 → `ALU-123-2`
  2  ALU quantity=3, ҳама successful → 3 дархост бо idҳои ягона + delivered
  3  ALU quantity=3, қисми 1 pending → poll ҳисоб мекунад → 2 ва 3 мефиристад
  4  ALU quantity=3, қисми 2 ноком → delivered + баргардони ТАНАҲО 2/3
  5  ALU quantity=3, қисми 1 ноком → failed + баргардони ПУРРА
  6  FireLoot quantity=2 → 2 дархост (`order-<id>`, `order-<id>-2`)
  7  quantity=1 → ҳамон рӯйхати кӯҳна (бе тағйир — регрессия нест)
  8  webhook барои `ALU-<id>-<part>` фармоишро меёбад
"""
from __future__ import annotations

import asyncio
import uuid

from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.models import Game, Order, OrderStatus, Product
from app.routers.webhook import _alu_order_by_ref
from app.services import delivery
from test_delivery_refund import _balance, _register, _set_balance

PASSWORD = "TestPassw0rd!"


# =====================================================================
# 🧰 Ёрӣ
# =====================================================================
def _mk_order(
    user_id: int,
    *,
    quantity: int = 1,
    amount: float | None = None,
    provider: str = "",
    sku: str = "577",
) -> int:
    """Фармоиши `paid` (пул аллакай канда шудааст) бо миқдори додашуда."""
    if amount is None:
        amount = 6.0 * quantity
    db = SessionLocal()
    try:
        game = db.query(Game).filter(Game.slug == "free-fire").first()
        assert game is not None, "бозии seed ёфт нашуд"
        product = Product(
            game_id=game.id,
            name_tj=f"QTY {uuid.uuid4().hex[:6]}",
            price_tjs=amount / quantity,
            amount=50,
            provider=provider,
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
            quantity=quantity,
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


def _order(order_id: int) -> Order:
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None, f"фармоиш #{order_id} ёфт нашуд"
        db.refresh(order)
        return order
    finally:
        db.close()


def _deliver_sync(order_id: int) -> None:
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None
        asyncio.run(delivery._deliver(db, order))
    finally:
        db.close()


def _poll_alu_sync(order_id: int, ref: str) -> None:
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None
        asyncio.run(delivery._poll_alu(db, order, ref))
    finally:
        db.close()


def _alu_ok(monkeypatch, calls: list, responder) -> None:
    """`_alu` + ҳамаи санҷишҳои конфиг барои тест."""

    async def fake_alu(method, path, *, json=None, timeout=0.0):  # noqa: A002
        payload = dict(json or {})
        calls.append({"method": method, "path": path, **payload})
        return responder(len(calls), payload)

    monkeypatch.setattr(delivery, "_alu", fake_alu)
    monkeypatch.setattr(delivery, "_alu_configured", lambda: True)
    monkeypatch.setattr(delivery, "alu_webhook_configured", lambda: True)
    monkeypatch.setattr(
        delivery, "alu_webhook_url", lambda: "https://x.test/api/webhook/alu"
    )


def _fl_ok(monkeypatch, calls: list, responder) -> None:
    async def fake_fl(method, path, *, json=None, timeout=0.0):  # noqa: A002
        payload = dict(json or {})
        calls.append({"method": method, "path": path, **payload})
        return responder(len(calls), payload)

    monkeypatch.setattr(delivery, "_fl", fake_fl)


def _successful(payload: dict) -> dict:
    return {
        "success": True,
        "data": {"status": "successful", "orderid": payload.get("partner_orderid")},
    }


# =====================================================================
# 1️⃣ id-и ягона
# =====================================================================
def test_part_ref_ids():
    assert delivery._part_ref("ALU-", 123, 1) == "ALU-123"
    assert delivery._part_ref("ALU-", 123, 2) == "ALU-123-2"
    assert delivery._part_ref("order-", 7, 3) == "order-7-3"


def test_parts_of_clamps():
    class _O:
        quantity = 3
        parts_done = 9

    assert delivery._parts_of(_O()) == (3, 3)

    class _P:
        quantity = None
        parts_done = None

    assert delivery._parts_of(_P()) == (1, 0)


# =====================================================================
# 2️⃣ ALU: ҳама successful → 3 дархост
# =====================================================================
def test_alu_three_parts_all_successful(client, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)  # 18 TJS аллакай канда шуд
    order_id = _mk_order(uid, quantity=3, amount=18.0, provider="aluu")
    calls: list = []
    _alu_ok(monkeypatch, calls, lambda n, p: _successful(p))

    _deliver_sync(order_id)

    assert [c.get("partner_orderid") for c in calls] == [
        f"ALU-{order_id}",
        f"ALU-{order_id}-2",
        f"ALU-{order_id}-3",
    ]
    order = _order(order_id)
    assert order.status == OrderStatus.DELIVERED
    assert order.parts_done == 3
    # Ҳеҷ баргардон нест — ҳама расид
    assert _balance(uid) == 0.0


# =====================================================================
# 3️⃣ pending → poll → қисмҳои баъдӣ
# =====================================================================
def test_alu_pending_then_poll_sends_next_parts(client, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, quantity=3, amount=18.0, provider="aluu")
    calls: list = []

    def responder(n, p):
        if n == 1:
            return {
                "success": True,
                "data": {"status": "pending", "orderid": "ALU-PART-1"},
            }
        return _successful(p)

    _alu_ok(monkeypatch, calls, responder)
    _deliver_sync(order_id)

    order = _order(order_id)
    assert order.status == OrderStatus.PAID
    assert order.parts_done == 0
    assert (order.fl_ref or "").startswith("ALU:")

    # Поллер: қисми 1 расид → қисмҳои 2 ва 3 мефиристад
    _poll_alu_sync(order_id, "ALU-PART-1")

    sent = [c.get("partner_orderid") for c in calls if c.get("partner_orderid")]
    assert sent == [
        f"ALU-{order_id}",
        f"ALU-{order_id}-2",
        f"ALU-{order_id}-3",
    ]
    order = _order(order_id)
    assert order.status == OrderStatus.DELIVERED
    assert order.parts_done == 3


# =====================================================================
# 4️⃣ қисми ноком бо мавҷудии қисмҳои расида → баргардони 2/3
# =====================================================================
def test_alu_partial_failure_refunds_remaining(client, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)  # 18 TJS канда шуд
    order_id = _mk_order(uid, quantity=3, amount=18.0, provider="aluu")
    calls: list = []

    def responder(n, p):
        if n == 2:
            return {"success": True, "data": {"status": "error"}}
        return _successful(p)

    _alu_ok(monkeypatch, calls, responder)
    _deliver_sync(order_id)

    order = _order(order_id)
    assert order.parts_done == 1
    assert order.status == OrderStatus.DELIVERED
    # 18 / 3 × 2 (боқимонда) = 12 баргардонда шуд
    assert _balance(uid) == 12.0

    refunds = _refund_rows(order_id)
    assert len(refunds) == 1
    assert float(refunds[0]) == 12.0


# =====================================================================
# 5️⃣ қисми аввал ноком → нокомии пурра + баргардони пурра
# =====================================================================
def test_alu_first_part_failure_is_full_fail(client, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, quantity=3, amount=18.0, provider="aluu")
    calls: list = []
    _alu_ok(
        monkeypatch,
        calls,
        lambda n, p: {"success": True, "data": {"status": "failed"}},
    )

    _deliver_sync(order_id)

    order = _order(order_id)
    assert order.status == OrderStatus.FAILED
    assert order.parts_done == 0
    assert _balance(uid) == 18.0


# =====================================================================
# 6️⃣ FireLoot: 2 қисм
# =====================================================================
def test_fireloot_two_parts(client, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, quantity=2, amount=10.0, provider="")
    calls: list = []
    _fl_ok(
        monkeypatch,
        calls,
        lambda n, p: {"status": "completed", "order_id": f"FL-{n}"},
    )

    _deliver_sync(order_id)

    assert [c.get("external_id") for c in calls] == [
        f"order-{order_id}",
        f"order-{order_id}-2",
    ]
    order = _order(order_id)
    assert order.status == OrderStatus.DELIVERED
    assert order.parts_done == 2
    assert _balance(uid) == 0.0


def test_fireloot_mobile_legends_order_sends_zone(client, monkeypatch):
    """FireLoot-и MLBB UID ва zone-ро ҳамчун майдонҳои ҷудо мегирад."""
    uid = _register(client)
    db = SessionLocal()
    try:
        game = db.query(Game).filter(Game.slug == "mobile-legends").first()
        assert game is not None
        product = Product(
            game_id=game.id,
            name_tj=f"MLBB {uuid.uuid4().hex[:6]}",
            price_tjs=6,
            amount=50,
            sku="mlbb_diamonds_32",
            region="MLBB RUSSIA",
        )
        db.add(product)
        db.commit()
        db.refresh(product)
        order = Order(
            user_id=uid,
            game_id=game.id,
            product_id=product.id,
            player_id="601234567 (6946)",
            quantity=1,
            amount_tjs=6,
            payment_method="balance",
            status=OrderStatus.PAID,
        )
        db.add(order)
        db.commit()
        db.refresh(order)
        order_id = order.id
    finally:
        db.close()

    calls: list = []
    _fl_ok(
        monkeypatch,
        calls,
        lambda _n, _p: {"status": "completed", "order_id": "FL-MLBB-1"},
    )
    _deliver_sync(order_id)

    assert calls[0]["uid"] == "601234567"
    assert calls[0]["zone"] == "6946"
    assert _order(order_id).status == OrderStatus.DELIVERED


# =====================================================================
# 7️⃣ quantity=1 → рӯйхати кӯҳна
# =====================================================================
def test_single_quantity_uses_legacy_ids(client, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, quantity=1, amount=6.0, provider="")
    calls: list = []
    _fl_ok(
        monkeypatch,
        calls,
        lambda n, p: {"status": "completed", "order_id": "FL-1"},
    )

    _deliver_sync(order_id)

    assert len(calls) == 1
    assert calls[0].get("external_id") == f"order-{order_id}"
    order = _order(order_id)
    assert order.status == OrderStatus.DELIVERED
    assert order.parts_done == 1


# =====================================================================
# 8️⃣ webhook: `ALU-<id>-<part>` → фармоиш ёфт мешавад
# =====================================================================
def test_alu_webhook_finds_part_ref(client):
    uid = _register(client)
    order_id = _mk_order(uid, quantity=3, amount=18.0, provider="aluu")

    db = SessionLocal()
    try:
        assert _alu_order_by_ref(db, f"ALU-{order_id}").id == order_id
        assert _alu_order_by_ref(db, f"ALU-{order_id}-2").id == order_id
        assert _alu_order_by_ref(db, f"ALU-{order_id}-3").id == order_id
        assert _alu_order_by_ref(db, "ALU-999999999-2") is None
    finally:
        db.close()


# =====================================================================
# 🧰
# =====================================================================
def _refund_rows(order_id: int) -> list:
    from app.models import BalanceTransaction, BalanceTransactionKind

    db = SessionLocal()
    try:
        rows = (
            db.query(BalanceTransaction.amount)
            .filter(
                BalanceTransaction.order_id == order_id,
                BalanceTransaction.kind == BalanceTransactionKind.REFUND,
            )
            .all()
        )
        return [r[0] for r in rows]
    finally:
        db.close()
