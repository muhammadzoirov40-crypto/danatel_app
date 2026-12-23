# -*- coding: utf-8 -*-
"""🔁 Дубраи гузаришӣ + муҳлати 3 соат (ислоҳи 20.12.2026).

Сабаб: дар `_TRANSIENT_MARKS` ҳарфҳои паст буданд → `ConnectTimeout`
(«Timeout» ≠ «timeout») ҷойгир НАБУД → фармоишҳои #28–#37 (10 дона!)
бе кӯшиши дубра ноком + баргардон мешуданд. Дуюм: «out_of_stock …
try_again»-и провайдер ҳам гузаришӣ аст (rejected = ҳеҷ чиз харҷ нашуд).
Сеюм: кӯшишҳои гузаришӣ БЕЯКОЯ мемонданд → ҳоло ≤3 соат, баъд
ноком + баргардон + хабар ба админ.

Сенарияҳо:
  1  `_is_transient`: ConnectTimeout/ReadError/out_of_stock → гузаришӣ;
     invalid_uid/insufficient_balance → корӣ (бе дубра)
  2  FireLoot ConnectTimeout → WIP мемонад, баргардон НЕСТ
  3  FireLoot хатои корӣ → failed + баргардон (регрессия)
  4  ALU ConnectTimeout → WIP мемонад (ҳамон ислоҳи ҳарфӣ)
  5  Поллер: WIP + 4 соат гузашта → delivery_timeout + баргардон
  6  Поллер: WIP + тоза → танҳо reset (дубра идома дорад)
  7  LeakStudio носток → WIP (дубра то муҳлат); рӯзона пур → failed
  8  `_hint` барои кодҳои маълум тавзеҳи одамона медиҳад
  9  Mobile Legends: «uid (zone)» → zone алоҳида ба FireLoot
     (тағйироти дар сервер иловашуда — бо ислоҳ муттаҳид шуд)
"""
from __future__ import annotations

import asyncio
from datetime import timedelta

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import settings
from app.database import SessionLocal
from app.models import Game, Order, OrderStatus
from app.services import delivery, leakstudio
from app.time import utcnow
from test_delivery_refund import _balance, _register, _refund_count, _set_balance
from test_leakstudio import (
    _FakeTransport,
    _LS_KEY,
    _get_order,
    _ls_product_and_order,
    _run_deliver,
)
from test_quantity_delivery import _mk_order

# =====================================================================
# 🧰 Ёрӣ
# =====================================================================
def _deliver_fireloot_sync(order_id: int) -> None:
    db = SessionLocal()
    try:
        order = db.get(Order, order_id)
        assert order is not None
        asyncio.run(delivery._deliver(db, order))
    finally:
        db.close()


def _set_wip_backdated(
    order_id: int, *, created_hours: float, updated_minutes: float
) -> None:
    """`fl_ref='WIP'` + сабти хоми вақтҳо (бе onupdate-и ORM)."""
    db = SessionLocal()
    try:
        db.execute(
            text(
                "UPDATE orders SET fl_ref = 'WIP', created_at = :c, "
                "updated_at = :u WHERE id = :i"
            ),
            {
                "c": utcnow() - timedelta(hours=created_hours),
                "u": utcnow() - timedelta(minutes=updated_minutes),
                "i": order_id,
            },
        )
        db.commit()
    finally:
        db.close()


def _isolate_foreign_paid() -> None:
    """Фармоишҳои paid-и тестҳои дигарро аз поллер мепечонад.

    DB-и тест ягона аст (session) → поллер набояд дархостҳои воқеӣ
    ба провайдер барои фармоишҳои боқимонда фиристад."""
    db = SessionLocal()
    try:
        db.execute(
            text(
                "UPDATE orders SET status = 'failed', fl_ref = 'ERR:isolate' "
                "WHERE status = 'paid'"
            )
        )
        db.commit()
    finally:
        db.close()


def _bomb(*_args, **_kwargs):
    raise AssertionError("поллер набояд ба провайдер муроҷиат кунад")


def _patch_poller(monkeypatch) -> None:
    monkeypatch.setattr(delivery, "configured", lambda: True)
    monkeypatch.setattr(delivery, "_fl", _bomb)
    monkeypatch.setattr(delivery, "_alu", _bomb)


def _poll_once() -> None:
    asyncio.run(delivery.poller_once())


# =====================================================================
# 1️⃣ Классификатсияи гузаришӣ
# =====================================================================
def test_is_transient_classification():
    """Ҳамаи хатогиҳои ТРАНСПОРТӣ ва кодҳои носток → дубра бехатар."""
    # Транспорт (httpx) — ҳатто бе рост кардани ҳарфҳо
    assert delivery._is_transient(httpx.ConnectTimeout("t")) is True
    assert delivery._is_transient(httpx.ReadTimeout("t")) is True
    assert delivery._is_transient(httpx.ConnectError("t")) is True
    # Номи класси холӣ (str(exc) == "") → ҳамон «ConnectTimeout»
    assert delivery._is_transient(RuntimeError("ConnectTimeout")) is True
    # Ҳарфи калон дар коди HTTP/провайдер
    assert delivery._is_transient(RuntimeError("http_503")) is True
    assert delivery._is_transient(
        RuntimeError("this_package_is_out_of_stock_please_try_again")
    ) is True
    # Корӣ (окончателӣ) — бе дубра
    assert delivery._is_transient(RuntimeError("invalid_uid")) is False
    assert delivery._is_transient(RuntimeError("insufficient_balance")) is False
    assert delivery._is_transient(RuntimeError("bad_request_400")) is False


# =====================================================================
# 2️⃣ FireLoot ConnectTimeout → WIP, бе баргардон
# =====================================================================
def test_fireloot_connect_timeout_keeps_wip(client: TestClient, monkeypatch):
    """ConnectTimeout = гузаришӣ → фармоиш ПАРТОВ НАМЕШАВАД, дубра мемонад."""
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, amount=5.0, provider="fireloot")

    async def boom(method, path, *, json=None, timeout=0.0):  # noqa: A002
        raise httpx.ConnectTimeout("connect timeout")

    monkeypatch.setattr(delivery, "_fl", boom)
    _deliver_fireloot_sync(order_id)

    order = _get_order(order_id)
    assert order.status == OrderStatus.PAID  # ноком НАШУД
    assert order.fl_ref == "WIP"  # → WIP-stale-reset → дубраи поллер
    assert _refund_count(order_id) == 0  # баргардон НЕСТ
    assert _balance(uid) == 0.0


# =====================================================================
# 3️⃣ FireLoot хатои корӣ → failed + баргардон (регрессия)
# =====================================================================
def test_fireloot_permanent_error_fails_and_refunds(
    client: TestClient, monkeypatch
):
    """Хатои корӣ (invalid_uid) → ҳамон лаҳза failed + пул бармегардад."""
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, amount=5.0, provider="fireloot")

    async def boom(method, path, *, json=None, timeout=0.0):  # noqa: A002
        raise RuntimeError("invalid_uid")

    monkeypatch.setattr(delivery, "_fl", boom)
    _deliver_fireloot_sync(order_id)

    order = _get_order(order_id)
    assert order.status == OrderStatus.FAILED
    assert "ERR:invalid_uid" in (order.fl_ref or "")
    assert _refund_count(order_id) == 1
    assert _balance(uid) == 5.0


# =====================================================================
# 4️⃣ ALU ConnectTimeout → WIP (ҳамон ислоҳи ҳарфӣ)
# =====================================================================
def test_alu_connect_timeout_keeps_wip(client: TestClient, monkeypatch):
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, amount=5.0, provider="aluu")

    async def boom(method, path, *, json=None, timeout=0.0):  # noqa: A002
        raise httpx.ConnectTimeout("connect timeout")

    monkeypatch.setattr(delivery, "_alu", boom)
    monkeypatch.setattr(delivery, "_alu_configured", lambda: True)
    monkeypatch.setattr(delivery, "alu_webhook_configured", lambda: True)
    monkeypatch.setattr(
        delivery, "alu_webhook_url", lambda: "https://x.test/api/webhook/alu"
    )
    _deliver_fireloot_sync(order_id)

    order = _get_order(order_id)
    assert order.status == OrderStatus.PAID
    assert order.fl_ref == "WIP"
    assert _refund_count(order_id) == 0


# =====================================================================
# 5️⃣ Поллер: WIP + 4 соат → delivery_timeout + баргардон
# =====================================================================
def test_poller_wip_age_limit_fails_and_refunds(
    client: TestClient, monkeypatch
):
    """Кӯшишҳои беякояро муҳлат 3 соат мебандад → пул бармегардад."""
    uid = _register(client)
    _set_balance(uid, 0.0)
    _isolate_foreign_paid()  # ПЕШ аз эълон — фармоиши худамро набастад
    order_id = _mk_order(uid, amount=5.0, provider="fireloot")

    _set_wip_backdated(order_id, created_hours=4.0, updated_minutes=10.0)
    _patch_poller(monkeypatch)
    _poll_once()

    order = _get_order(order_id)
    assert order.status == OrderStatus.FAILED
    assert "ERR:delivery_timeout" in (order.fl_ref or "")
    assert _refund_count(order_id) == 1
    assert _balance(uid) == 5.0


# =====================================================================
# 6️⃣ Поллер: WIP + тоза → reset (дубра идома дорад)
# =====================================================================
def test_poller_young_wip_resets_for_retry(
    client: TestClient, monkeypatch
):
    """Фармоиши тоза ҳанӯз кӯшиш мекунад — танҳо reset, бе баргардон."""
    uid = _register(client)
    _set_balance(uid, 0.0)
    _isolate_foreign_paid()  # ПЕШ аз эълон — фармоиши худамро набастад
    order_id = _mk_order(uid, amount=5.0, provider="fireloot")

    _set_wip_backdated(order_id, created_hours=0.5, updated_minutes=10.0)
    _patch_poller(monkeypatch)
    _poll_once()

    order = _get_order(order_id)
    assert order.status == OrderStatus.PAID  # ҳанӯз дар кор
    assert order.fl_ref == ""  # reset → поллер баъд аз сар мефиристад
    assert _refund_count(order_id) == 0


# =====================================================================
# 7️⃣ LeakStudio носток → WIP (дубра то муҳлат)
# =====================================================================
def test_ls_out_of_stock_keeps_wip(client: TestClient, monkeypatch):
    """«out_of_stock … try_again» → rejected = харҷ НЕСТ → дубра, на ноком."""
    monkeypatch.setattr(settings, "LEAKSTUDIO_API_KEY", _LS_KEY)
    monkeypatch.setattr(
        leakstudio,
        "_transport",
        _FakeTransport(
            200,
            {
                "success": False,
                "error": "this_package_is_out_of_stock_please_try_again",
            },
        ),
    )
    uid = _register(client)
    _set_balance(uid, 0.0)
    oid = _ls_product_and_order(uid)

    _run_deliver(oid)

    order = _get_order(oid)
    assert order.status == OrderStatus.PAID  # ноком НАШУД
    assert order.fl_ref == "WIP"  # → дубраи поллер
    assert _refund_count(oid) == 0
    assert _balance(uid) == 0.0


# =====================================================================
# 8️⃣ Тавзеҳҳои одамона барои Telegram
# =====================================================================
def test_hint_texts():
    assert "3 соат" in delivery._hint("delivery_timeout")
    assert "носток" in delivery._hint(
        "this_package_is_out_of_stock_please_try_"
    )
    assert delivery._hint("ConnectTimeout") != ""
    assert delivery._hint("already_likes_today") != ""
    assert delivery._hint("invalid_uid") == ""  # тавзеҳи нолозим нест


# =====================================================================
# 9️⃣ Mobile Legends: zone аз uid ҷудо мешавад (тағйироти сервер)
# =====================================================================
def test_fireloot_mobile_legends_zone_split(client: TestClient, monkeypatch):
    """MLBB «12345678 (9911)» → uid=12345678 + zone=9911 дар FireLoot."""
    uid = _register(client)
    _set_balance(uid, 0.0)
    order_id = _mk_order(uid, amount=5.0, provider="fireloot")

    db = SessionLocal()
    try:
        ml = db.query(Game).filter(Game.slug == "mobile-legends").first()
        assert ml is not None, "бозии mobile-legends дар seed нест"
        order = db.get(Order, order_id)
        assert order is not None
        order.game_id = ml.id
        order.player_id = "12345678 (9911)"
        db.commit()
    finally:
        db.close()

    calls: list = []

    async def capture(method, path, *, json=None, timeout=0.0):  # noqa: A002
        calls.append(dict(json or {}))
        return {"status": "completed", "order_id": "FL-ML-1"}

    monkeypatch.setattr(delivery, "_fl", capture)
    _deliver_fireloot_sync(order_id)

    assert calls, "дархост ба FireLoot наомад"
    assert calls[0]["uid"] == "12345678"
    assert calls[0]["zone"] == "9911"
    assert _get_order(order_id).status == OrderStatus.DELIVERED
