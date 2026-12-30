# -*- coding: utf-8 -*-
"""
🎮 Иҷрои худкори фармоишҳои пардохтшуда — FireLoot partner API
   (ҳамон API-и боти кӯҳнаи DANAT.TJ: POST /order → GET /order/{ref}).

Ҷараён (poller-и доимӣ, ҳар 30 сония, дар ҳар worker):
  status=paid & fl_ref=''        → CAS-эълон ('WIP') → POST /order
      · completed  → paid → delivered (CAS) + cashback + Telegram «расид»
      · processing → fl_ref='ref:<id>' → дар давраҳои баъдӣ GET /order/{ref}
            · completed → delivered
            · failed/refunded → status=failed + БАРГАРДОНИИ ПУЛ ба баланси
              мизоҷ (пули ноком гум намешавад) + AuditLog + хабар ба админ
      · хато       → мувофиқи код: гузаришӣ (сет/таймаут/429/5xx/носток)
                     → дубра ҳар 3 дақиқа, ҳамагӣ то 3 соат (баъд ноком +
                     баргардон + админ); корӣ (invalid_uid, …)
                     → fl_ref='ERR:<code>' — бе кӯшиши дубра, дар лог + админ

Идемпотентӣ (муҳим: пул воқеӣ харҷ мешавад!):
  · ҳамаи гузаришҳо бо `UPDATE … WHERE status='paid'` (CAS) → байни worker-ҳо
    ҳам як дафъа;
  · танҳо фармоишҳои ТОЗА (updated_at ≤ 24 соат) ба кор мераванд — фармоишҳои
    кӯҳнаи paid (админ дастӣ иҷро карда буд, вале статусро нодида гирифтааст)
    АЗ ДАСТ ДОРЕ НАМЕРОВАНД → хатогии дубра-фурӯш нест;
  · cashback худаш идемпотент аст (coins.grant_order_cashback);
  · баргардони пул ҳам бо CAS (`status='paid'`), ҳам бо сатри
    `refund`-и ягона барои ҳар фармоиш → ҳеҷ гоҳ баргардонии дубра нест.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json as jsonlib
import logging
import time
from datetime import datetime, timedelta
from app.time import utcnow
from decimal import Decimal

import httpx
from sqlalchemy import or_, select, true, update
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models import (
    AuditLog,
    BalanceTransaction,
    BalanceTransactionKind,
    Game,
    Order,
    OrderStatus,
    Product,
)
from app.services import alu_codes, coins, leakstudio, telegram_service, toplane, wallet

logger = logging.getLogger("delivery")

_FRESH_HOURS = 24          # тозаӣ: танҳо фармоишҳои ≤24 соат
_WIP_STALE_MIN = 3         # WIP-и кӯҳна = кӯшиши паст → барқарор → дубра
# ⏱️ Муҳлати умумии кӯшиш: аз лаҳзаи офаридани фармоиш ≤3 соат кӯшиш →
#    ноком + БАРГАРДОНИИ ПУЛ + админ. Пештар кӯшишҳои гузаришӣ БЕЯКОЯ
#    идома доштанд (WIP ҳамеша нав мешавад) → пули фармоиш бе хабар банд
#    мемонд. 3 соат ≈ 50 кӯшиш (ҳар 3 дақиқа) — барои барқарорсозии
#    пайвастагӣ кофӣ аст.
_RETRY_HOURS = 3
_POLL_EVERY = 30.0

_CLAIM = "WIP"
_REF_PFX = "ref:"
_ERR_PFX = "ERR:"
# 🎯 Leak Studio: «pending» = қабул+харҷ → интизори webhook/админ (ДУБРА НАКОШ!)
_LSP_PFX = "LSP:"
# 🎮 ALU (aluu.in): «pending» → дар давраҳои баъдӣ GET /api/v.1/:partner_orderid
_ALU_PFX = "ALU:"
# Toplane B2B: external order id-и Toplane дар ин prefix нигоҳ дошта мешавад.
_TLP_PFX = "TLP:"

# Гузаришӣ = дубра таҳо (баъди WIP-stale-reset); корӣ = бе кӯшиши дубра
# ⚠️ 20.12.2026 — ду хатогии воқеӣ аз фармоишҳои #28–#37:
#   1) Ҳарф калон/хурд: `ConnectTimeout` дар худ «timeout» НАДОД
#      («Timeout» ≠ «timeout») → фармоишҳои гузаришӣ бе дубра ноком
#      мешуданд. Ҳоло ҳамаи хатогиҳои ТРАНСПОРТИИ httpx (ConnectTimeout,
#      ReadTimeout, ConnectError, NetworkError, …) → дубра бехатар.
#   2) «out_of_stock … try_again»-и провайдер = гузаришӣ: rejected
#      яъне ҳеҷ чиз харҷ нашудааст → то муҳлати 3 соат такрор бехатар.
_TRANSIENT_MARKS = (
    "network",
    "timeout",
    "rate_limited",
    "http_5",
    "service_unavailable",
    "out_of_stock",
    "try_again",
)


def _is_transient(exc: BaseException) -> bool:
    """Хатогии гузаришӣ → WIP мемонад → дубраи худкор бехатар аст."""
    if isinstance(exc, httpx.TransportError):
        return True
    code = (str(exc).strip() or exc.__class__.__name__).lower()
    return any(m in code for m in _TRANSIENT_MARKS)


def _stock_code(code: str) -> bool:
    """«Носток + лозим аст дубра» — бе харҷ, бехатар барои кӯшиши дубра."""
    c = (code or "").lower()
    return "out_of_stock" in c or "try_again" in c


def configured() -> bool:
    """Ягон провайдер мавҷуд бошад → poller кор мекунад (FireLoot / Leak Studio / ALU)."""
    return (
        bool(settings.FIRELOOT_API_URL and settings.FIRELOOT_API_KEY)
        or leakstudio.configured()
        or bool(settings.ALU_API_KEY)
        or toplane.configured()
    )


def _base() -> str:
    return (settings.FIRELOOT_API_URL or "https://partner.firelootshop.com/api/v1").rstrip("/")


async def _fl(method: str, path: str, *, json: dict | None = None, timeout: float = 20.0) -> dict:
    headers = {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.FIRELOOT_API_KEY}",
        "User-Agent": "DonatshopBot/1.0",
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.request(method, f"{_base()}/{path.lstrip('/')}", json=json, headers=headers)
    data = None
    try:
        data = resp.json()
    except ValueError:
        pass
    if resp.status_code >= 400:
        code = ""
        if isinstance(data, dict):
            err = data.get("error") if isinstance(data.get("error"), dict) else {}
            code = str(err.get("code") or data.get("code") or "")
        raise RuntimeError(code or f"http_{resp.status_code}")
    if not isinstance(data, dict):
        raise RuntimeError("invalid_response")
    return data


def _cas(db: Session, order_id: int, where_extra, **values) -> int:
    """Амният: танҳо аз `paid` (бо шарти иловагӣ) + ҳамаи ивазҳо дар як UPDATE."""
    res = db.execute(
        update(Order)
        .where(Order.id == order_id, Order.status == OrderStatus.PAID, where_extra)
        .values(**values)
    )
    db.commit()
    return int(res.rowcount or 0)


def _hint(code: str) -> str:
    """Тавзеҳи одамона барои коди хато — ба админ дар Telegram.

    Кодҳои хом (ConnectTimeout, out_of_stock…) барои одам фаҳмо нестанд →
    як сатри тавзеҳ илова мекунем (забон — ҳамон русии хабарҳои бот)."""
    c = (code or "").lower()
    if "out_of_stock" in c or "try_again" in c:
        return "Маҳсулот дар провайдер муввақатан носток буд."
    if c == "delivery_timeout" or "timeout" in c:
        return (
            "Кӯшишҳои худкор (3 соат) натиҷа надоданд: провайдер дастрас "
            "набуд ё мол носток буд."
        )
    if "rate_limited" in c:
        return "Маҳдудияти дархост дар провайдер — каме баъд такрор кунед."
    if "already_likes_today" in c:
        return "Лайкии имрӯзаи ин бозигар аллакай пур аст."
    if "insufficient_balance" in c:
        return "Баланси провайдер кофӣ нест."
    if c.startswith("http_5") or "unavailable" in c:
        return "Хизматрасонии провайдер мувақатан кор намекунад."
    return ""


async def _notify_failed(
    order_id: int, code: str, refunded: Decimal | None = None
) -> None:
    extra = (
        f"\n💰 Пул ба баланси мизоҷ баргардонда шуд: +{refunded} TJS"
        if refunded
        else ""
    )
    hint = _hint(code)
    hint_line = f"\nℹ️ {hint}" if hint else ""
    try:
        await telegram_service.notify_admin(
            f"❌ Фармоиш #{order_id} ба бозигар расонда нашуд: <code>{code}</code>{hint_line}\n"
            f"Аз панели админ дастӣ ҷо кунед.{extra}"
        )
    except Exception:  # noqa: BLE001
        logger.warning("delivery: notify_admin ноком (#%s)", order_id, exc_info=True)


async def _finish(db: Session, order_id: int, ref: str, provider: str = "FireLoot") -> bool:
    """paid → delivered (CAS) + cashback + AuditLog + Telegram. Агар каси дигар
    пештар расонида бошад — ҳеҷ кор намекунад (rowcount=0)."""
    stored = f"{_REF_PFX}{ref}" if ref else ""
    if _cas(db, order_id, true(), status=OrderStatus.DELIVERED, fl_ref=stored) != 1:
        db.rollback()
        return False
    order = db.get(Order, order_id)
    try:
        coins.grant_order_cashback(db, order=order)
        db.add(
            AuditLog(
                action="order_delivered",
                entity="order",
                entity_id=str(order_id),
                details=f"auto ({provider} {ref or 'ok'})",
            )
        )
        db.commit()
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.warning("delivery: cashback/audit ноком (#%s)", order_id, exc_info=True)
    try:
        await telegram_service.notify_order_delivered(order_id, order.telegram_chat_id)
    except Exception:  # noqa: BLE001
        logger.warning("delivery: notify ноком (#%s)", order_id, exc_info=True)
    logger.info("🎮 Фармоиш #%s расид (FireLoot %s)", order_id, ref or "-")
    return True


def _refund_order(
    db: Session, order: Order, code: str, *, only_remaining: bool = False
) -> Decimal:
    """💰 Пули пардохтшудаи фармоиши ноком → баланси мизоҷ.

    Идемпотент: танҳо як сатри `refund` барои як фармоиш — баргардонии
    дубра ғайриимкон аст. Ҳамаи намудҳои пардохт (balance / dc_wallet)
    → балансҳои дохилии сайт: мол расонда нашуд → пул бояд баргардад.

    `only_remaining=True` (миқдори зиёда): танҳо қисмҳои НОРАСИДА
    баргардонда мешавад — қисмҳои расида молашонро гирифтаанд."""
    if order.user_id is None:
        return Decimal("0.00")
    try:
        amount = Decimal(str(order.amount_tjs or 0))
    except Exception:  # noqa: BLE001
        logger.warning("delivery: маблағи нодуруст (#%s): %r", order.id, order.amount_tjs)
        return Decimal("0.00")
    if only_remaining:
        qty, done = _parts_of(order)
        remaining = max(0, qty - done)
        if remaining == 0:
            return Decimal("0.00")
        if remaining < qty:
            try:
                amount = (amount / Decimal(qty) * Decimal(remaining)).quantize(
                    Decimal("0.01")
                )
            except Exception:  # noqa: BLE001
                logger.warning("delivery: ҳисоби қисм нодуруст (#%s)", order.id)
                return Decimal("0.00")
    if amount <= 0:
        return Decimal("0.00")

    exists = db.scalar(
        select(BalanceTransaction.id)
        .where(
            BalanceTransaction.order_id == order.id,
            BalanceTransaction.kind == BalanceTransactionKind.REFUND,
        )
        .limit(1)
    )
    if exists is not None:
        return Decimal("0.00")

    # AuditLog ПЕШ аз пул: дар як commit бо баланс мемонад
    # (агар баргардон ноком шавад → rollback ҳардуро пок мекунад).
    db.add(
        AuditLog(
            action="order_refunded",
            entity="order",
            entity_id=str(order.id),
            details=f"+{amount} TJS → user {order.user_id} ({code})",
        )
    )
    try:
        wallet.refund_balance(
            db,
            user_id=order.user_id,
            amount=amount,
            reason=f"Баргардон: фармоиши ноком №{order.id} ({code})",
            order_id=order.id,
        )
    except Exception:  # noqa: BLE001
        logger.exception("delivery: баргардон ноком (#%s)", order.id)
        return Decimal("0.00")
    return amount


# =====================================================================
# 🔢 МИҚДОРИ ЗИЁДА — «N бор равонкун» (09.12.2026)
#    ALU ва FireLoot параметри `quantity` НАДОРАНД (санҷида шуд дар docs)
#    → барои quantity=N бояд N дархости алоҳида бо id-и ягона равад:
#      1 → `ALU-123` / `order-123` (кӯҳна — идемпотенти мавҷуд),
#      2 → `ALU-123-2` / `order-123-2`
#    Ҳар қисм бо `orders.parts_done` ҳисоб мешавад; фармоиш танҳо ҳангоми
#    `parts_done == quantity` «расид» мешавад. Қисми ноком ҳангоми мавҷудии
#    қисмҳои расида → баргардони ТАНАҲО боқимона (пули рафта гум нест).
# =====================================================================

def _parts_of(order: Order) -> tuple[int, int]:
    """→ (миқдори умумӣ, қисмҳои расида). Ҳеҷ гоҳ done > qty нест."""
    try:
        qty = max(1, int(order.quantity or 1))
    except (TypeError, ValueError):
        qty = 1
    try:
        done = int(order.parts_done or 0)
    except (TypeError, ValueError):
        done = 0
    return qty, max(0, min(done, qty))


def _part_ref(prefix: str, order_id: int, part: int) -> str:
    """Ягона id-и қисм: 1 → `ALU-123` (кӯҳна), 2+ → `ALU-123-2`."""
    return f"{prefix}{order_id}" if part <= 1 else f"{prefix}{order_id}-{part}"


async def _notify_partial(
    order_id: int, done: int, qty: int, refunded: Decimal | None = None
) -> None:
    extra = f"\n💰 Баргардон: +{refunded} TJS" if refunded else ""
    try:
        await telegram_service.notify_admin(
            f"⚠️ Фармоиш #{order_id}: қисми {done}/{qty} расид — боқимонда "
            f"нарасид ва баргардонда шуд.{extra}"
        )
    except Exception:  # noqa: BLE001
        logger.warning("delivery: notify_admin ноком (#%s)", order_id, exc_info=True)


async def _part_arrived(
    db: Session,
    order: Order,
    ref: str,
    *,
    provider: str,
    pfx: str,
    send_next=None,  # noqa: ANN001
) -> bool:
    """Як қисм расид → `parts_done+1`, пас ё «расид» ё фиристодани қисми нав.

    CAS танҳо аз `paid` + (WIP ё ҳамон ref) → дар байни webhook/poller як
    дафъа ҳисоб мешавад; ғайр аз он `False` → ҳеҷ кор намекунад."""
    qty, done = _parts_of(order)
    if done >= qty:
        return False
    expected = f"{pfx}{ref}"[:64] if ref else ""
    # Розигӣ: холӣ (вебхук пештар омад / корти DB нодуруст), WIP (мо фиристодем)
    # ё ҳамон ref (pending). ERR:* ва ref-и қисми ДИГАР → рад (механик).
    conds = [
        Order.fl_ref.is_(None),
        Order.fl_ref == "",
        Order.fl_ref == _CLAIM,
    ]
    if expected:
        conds.append(Order.fl_ref == expected)
    res = db.execute(
        update(Order)
        .where(
            Order.id == order.id,
            Order.status == OrderStatus.PAID,
            Order.parts_done == done,
            or_(*conds),
        )
        .values(parts_done=done + 1, fl_ref="")
    )
    db.commit()
    if int(res.rowcount or 0) != 1:
        return False  # каси дигар пештар ҳисоб кард / фармоиш баста шуд
    if done + 1 >= qty:
        await _finish(db, order.id, ref, provider=provider)
        return True
    logger.info(
        "🎮 Фармоиш #%s: қисм %d/%d расид → қисми нав", order.id, done + 1, qty
    )
    if send_next is not None:
        await send_next()
    return True


async def _part_failed(db: Session, order: Order, code: str, *, provider: str) -> None:
    """Қисм ноком шуд.

    • 0 қисм расида → нокомии ПУРРА + баргардони пурра (ҳамон `_fail`);
    • қисмҳои расида ҳаст → танҳо боқимона баргардон + фармоиш «расид»."""
    qty, done = _parts_of(order)
    if done <= 0:
        await _fail(db, order.id, code, provider=provider)
        return
    # Манъи дубра: дигар ҳеҷ қисм қабул намешавад
    _cas(db, order.id, true(), fl_ref=f"{_ERR_PFX}{code}"[:64])
    await _finish(db, order.id, f"partial-{code}"[:40], provider=provider)
    refunded = _refund_order(db, order, code, only_remaining=True)
    if refunded:
        db.add(
            AuditLog(
                action="order_partial_refund",
                entity="order",
                entity_id=str(order.id),
                details=f"{done}/{qty} расид | +{refunded} TJS ({code})",
            )
        )
        db.commit()
    logger.error(
        "🎮 Фармоиш #%s: қисм ноком (%s) — %d/%d расид, баргардон %s",
        order.id, code, done, qty, refunded,
    )
    await _notify_partial(order.id, done, qty, refunded)


async def _continue_chain(db: Session, order: Order) -> None:
    """Фиристодани қисми баъдӣ (после ҳисоби қисми расида)."""
    product = db.get(Product, order.product_id) if order.product_id else None
    provider = ((product.provider if product else "") or "").strip()
    if provider == "leakstudio":
        return  # он худаш quantity-ро мегирад → занҷир лозим нест
    await _deliver(db, order)


def _toplane_parts(product: Product | None, game: Game | None) -> tuple[str, str]:
    """SKU барои Toplane: `categoryId|offerId`; барои SKU-и кӯҳна slug fallback мешавад."""
    raw = (product.sku if product else "") or ""
    if "|" in raw:
        category_id, offer_id = raw.split("|", 1)
        return category_id.strip(), offer_id.strip()
    return toplane.category_id_for_game(game.slug if game else ""), raw.strip()


async def _deliver_toplane(db: Session, order: Order, product: Product | None, game: Game | None, uid: str) -> None:
    """Оформление заказа Toplane бо Idempotency-Key ва refund-и умумии мавҷуда."""
    category_id, offer_id = _toplane_parts(product, game)
    if not toplane.configured():
        await _fail(db, order.id, "toplane_not_configured", provider="toplane")
        return
    if not category_id or not offer_id or not uid:
        await _fail(db, order.id, f"missing_{'category' if not category_id else 'offer' if not offer_id else 'uid'}", provider="toplane")
        return

    qty, done = _parts_of(order)
    while done < qty:
        part = done + 1
        if _cas(db, order.id, or_(Order.fl_ref.is_(None), Order.fl_ref == ""), fl_ref=_CLAIM) != 1:
            return
        try:
            data = await toplane.create_order(
                category_id,
                offer_id,
                {"player_id": uid},
                idempotency_key=_part_ref("toplane-", order.id, part),
            )
        except Exception as exc:  # noqa: BLE001
            code = str(exc).strip() or exc.__class__.__name__
            if _is_transient(exc) or "in_progress" in code:
                logger.warning("delivery: Toplane муваққатан дастнорас (#%s): %s", order.id, code)
            else:
                await _part_failed(db, order, f"toplane_{code}", provider="toplane")
            return

        remote = data.get("order") if isinstance(data.get("order"), dict) else {}
        status = str(remote.get("status") or "").lower()
        remote_id = str(remote.get("id") or remote.get("number") or "").strip()
        if status == "fulfilled":
            if not await _part_arrived(db, order, remote_id, provider="Toplane", pfx=_TLP_PFX):
                return
            db.refresh(order)
            qty, done = _parts_of(order)
            continue
        if status in {"pending", "fulfilling", "processing"} and remote_id:
            _cas(db, order.id, true(), fl_ref=f"{_TLP_PFX}{remote_id}"[:64])
            logger.info("delivery: order #%s → Toplane %s", order.id, remote_id)
            return
        if status in {"failed", "refunded"}:
            await _part_failed(db, order, f"toplane_{status}", provider="toplane")
            return
        await _part_failed(db, order, "toplane_unknown_status", provider="toplane")
        return


async def _fail(
    db: Session, order_id: int, code: str, provider: str = "fireloot"
) -> bool:
    """paid → failed (CAS — танҳо як бор) + БАРГАРДОНИИ ПУЛ + AuditLog + Telegram.

    Мол расонда нашод → пул фавран ба баланси мизоҷ бармегардад
    (пули фармоиши ноком беҷуброн гум намешавад).
    Ҳифз аз дубра: CAS (`status='paid'`) + сатри `refund`-и ягона.
    Барқарори дастӣ: админ ба `delivered` мегузорад — баргардонро дар он
    ҳолат аз баланс бурдан лозим (панели админ → баланс)."""
    if (
        _cas(
            db,
            order_id,
            true(),
            status=OrderStatus.FAILED,
            fl_ref=f"{_ERR_PFX}{code}"[:64],
        )
        != 1
    ):
        return False  # каси дигар пештар ноком кард — такрор манъ

    order = db.get(Order, order_id)
    refunded = _refund_order(db, order, code) if order is not None else Decimal("0.00")
    db.add(
        AuditLog(
            action="order_delivery_failed",
            entity="order",
            entity_id=str(order_id),
            details=f"{provider}: {code}"
            + (f" | баргардон: +{refunded} TJS" if refunded else ""),
        )
    )
    db.commit()
    logger.error("🎮 Фармоиш #%s иҷро ноком (%s): %s", order_id, provider, code)
    await _notify_failed(order_id, code, refunded)
    return True


async def _deliver(db: Session, order: Order) -> None:
    """CAS-эълон → провайдер: FireLoot POST /order | Leak Studio purchase()."""
    product = db.get(Product, order.product_id) if order.product_id else None
    game = db.get(Game, order.game_id) if order.game_id else None
    uid = (order.player_id or "").strip()
    provider = ((product.provider if product else "") or "").strip()
    if provider == "leakstudio":
        await _deliver_ls(db, order, product, uid)
        return
    if provider == "aluu":
        await _deliver_alu(db, order, product, uid)
        return
    if provider == "toplane":
        await _deliver_toplane(db, order, product, game, uid)
        return
    sku = (product.sku if product else "") or ""
    if not sku or not uid:
        await _fail(db, order.id, f"missing_{'sku' if not sku else 'uid'}")
        return

    # Эълон: ягона дар байни worker-ҳо (баъди эълон updated_at нав мешавад)
    # 🔢 Миқдори зиёда → ҳар қисм бо id-и ягона («N бор равонкун»)
    qty, done = _parts_of(order)
    while done < qty:
        part = done + 1
        if _cas(db, order.id, or_(Order.fl_ref.is_(None), Order.fl_ref == ""), fl_ref=_CLAIM) != 1:
            return

        try:
            # 🔱 Mobile Legends: uid = «user_id (zone_id)» — FireLoot zone-ро
            #    алоҳида мехоҳад (тағйироти дар сервер иловашуда, 20.12.2026;
            #    бо ислоҳи гузаришӣ муттаҳид карда шуд).
            fireloot_uid, fireloot_zone = (
                _split_zone(uid)
                if game is not None and game.slug == "mobile-legends"
                else (uid, "")
            )
            order_payload = {
                "external_id": _part_ref("order-", order.id, part),
                "sku": sku,
                "uid": fireloot_uid,
            }
            if fireloot_zone:
                order_payload["zone"] = fireloot_zone
            data = await _fl(
                "POST",
                "/order",
                json=order_payload,
                timeout=30.0,
            )
        except Exception as exc:  # noqa: BLE001
            code = str(exc).strip() or exc.__class__.__name__
            if _is_transient(exc):
                # гузаришӣ: WIP мемонад → 3 дақиқа баъд сикл аз сар кӯшиш мекунад
                logger.warning("delivery: гузаришӣ (#%s) — дубра таҳо: %s", order.id, code)
            else:
                await _part_failed(db, order, code, provider="fireloot")
            return

        st = str(data.get("status") or "").lower()
        ref = str(data.get("order_id") or data.get("reference") or "").strip()
        if st == "completed":
            if not await _part_arrived(
                db, order, ref, provider="FireLoot", pfx=_REF_PFX
            ):
                return
            db.refresh(order)
            qty, done = _parts_of(order)
            continue
        if st == "processing" and ref:
            _cas(db, order.id, true(), fl_ref=f"{_REF_PFX}{ref}")
            logger.info(
                "🎮 Фармоиш #%s → FireLoot processing (%s, қисм %d/%d)",
                order.id, ref, part, qty,
            )
            return
        await _part_failed(
            db, order, st or "unknown_status", provider="fireloot"
        )
        return


# =====================================================================
# 🎮 ALU (aluu.in) — топ-апи бозӣ. Провайдер: products.provider = 'aluu'
#    slug = ALU gameCode, sku = providerDenom (Pack), partner_orderid = ALU-<id>
#
#    Идемпотентӣ: ҳамон partner_orderid дубра → 409 бо фармоиши мавҷуда,
#    яъне таҳои бехатар. (FireLoot ҳамин тавр нест — вай external_id дорад.)
#    IP бояд дар профили aluu.in whitelist шавад, вагарна 403.
# =====================================================================
# Ҳамон масъалаи ҳарфҳои калон: кодҳои httpx (`ConnectTimeout`) ва
# `alu_<code>` ҳамеша бо ҳарфи паст тафтиш мешаванд + TransportError.
_ALU_TRANSIENT = (
    "network",
    "timeout",
    "rate_limited",
    "http_5",
    "service_unavailable",
    "out_of_stock",
    "try_again",
)


def alu_auth_headers(method: str, path: str, raw_body: bytes = b"") -> dict[str, str]:
    """Сарлавҳаҳои ALU бо имзои HMAC барои API-и ҳозира."""
    headers = {"Accept": "application/json", "x-api-key": settings.ALU_API_KEY}
    secret = (settings.ALU_SECRET_KEY or "").strip()
    if not secret:
        return headers
    timestamp = str(int(time.time()))
    raw = raw_body.decode("utf-8")
    string_to_sign = f"{timestamp}.{method.upper()}.{path}.{raw}"
    signature = hmac.new(
        secret.encode("utf-8"), string_to_sign.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    headers["X-Timestamp"] = timestamp
    headers["X-Signature"] = signature
    return headers


def _alu_configured() -> bool:
    return bool(settings.ALU_API_KEY)


def alu_webhook_url() -> str:
    """HTTPS-URL-и вебхуки мо барои ALU (холӣ → "")."""
    return (settings.ALU_WEBHOOK_URL or "").strip()


def alu_webhook_configured() -> bool:
    return bool(alu_webhook_url())


def alu_startup_check() -> tuple[list[str], list[str]]:
    """Санҷиши конфиги ALU ҳангоми оғози сервер.

    Returns:
        (блоккунанда, огоҳинома) — блоккунанда холӣ бошад → ҳама дуруст.
        Блоккунанда → бот бояд ОҒОЗ НАШАВАД (talabi соҳиб №3).
    """
    if not _alu_configured():
        # ALU умуман истифода намешавад → ҳеҷ талаб нест
        return [], []
    blockers: list[str] = []
    warnings: list[str] = []
    if not alu_webhook_configured():
        if settings.ALU_WEBHOOK_REQUIRED:
            blockers.append(
                "ALU_WEBHOOK_URL холӣ аст. ALU бе webhook сифоро рад мекунад: "
                "«alu_partner_webhook_url is required». Дар .env гузоред: "
                "ALU_WEBHOOK_URL=https://<domain>/api/webhook/alu"
            )
        else:
            warnings.append(
                "ALU_WEBHOOK_URL холӣ аст ва ALU_WEBHOOK_REQUIRED=false — "
                "ALU бояд дар панели худ «default webhook URL» дошта бошад."
            )
    if not (settings.ALU_SECRET_KEY or "").strip():
        warnings.append(
            "ALU_SECRET_KEY холӣ аст — имзои webhook (HMAC-SHA256) санҷида "
            "намешавад. Калидро аз профили aluu.in гузоред."
        )
    return blockers, warnings


async def _alu(method: str, path: str, *, json: dict | None = None, timeout: float = 30.0) -> dict:
    """Дархост ба ALU бо x-api-key. Хатогӣ → RuntimeError бо код."""
    raw_body = (
        jsonlib.dumps(json, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        if json is not None
        else b""
    )
    headers = alu_auth_headers(method, path, raw_body)
    if raw_body:
        headers["Content-Type"] = "application/json"
    url = f"{settings.ALU_API_URL.rstrip('/')}{path}"
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.request(method, url, headers=headers, content=raw_body or None)
    try:
        data = resp.json()
    except Exception:  # noqa: BLE001
        data = {}
    if resp.status_code >= 400:
        err = data if isinstance(data, dict) else {}
        code = str(err.get("code") or err.get("message") or "") or f"http_{resp.status_code}"
        # 409 = дубраи partner_orderid → фармоиши мавҷуда бармегардад
        if resp.status_code == 409:
            return data if isinstance(data, dict) else {}
        raise RuntimeError(f"alu_{code}"[:64])
    if not isinstance(data, dict):
        raise RuntimeError("invalid_response")
    return data


async def _deliver_alu(db: Session, order: Order, product: Product, uid: str) -> None:
    """POST /api/v.1/create → pending | successful | хатогӣ (+ баргардон)."""
    slug = ""
    sku = (product.sku if product else "") or ""
    game = db.get(Game, order.game_id) if order.game_id else None
    region = (product.region if product else "") or ""
    # 💠 ALU: sku = "<gamecode>|<pack>" (намуна `freefire_bd|25`).
    #    Ҳамин тавр (game_id, sku) ягона мемонад, вале бе `|` →
    #    gamecode аз slug + минтақа ҳисоб мешавад.
    if "|" in sku:
        slug, sku = sku.split("|", 1)
    elif game is not None:
        # 💠 ALU кодҳои худашро дорад (`freefire_bd`, `pubgm` …) —
        #    slug-и мо бевосита фиристода намешавад → бо минтақа табдил медиҳем.
        slug = alu_codes.alu_gamecode(game.slug, region)
    if not _alu_configured():
        await _fail(db, order.id, "alu_not_configured", provider="aluu")
        return
    # 🪝 Талаби соҳиб №4: webhook нест → ба ALU ФИРИСТО НАМЕШАВЕМ ва
    #    пулро нигоҳ НАМЕДОРЕМ → `_fail` фавран баргардон мекунад + админ.
    if not alu_webhook_configured():
        logger.error(
            "delivery: ALU_WEBHOOK_URL танзим нашудааст — фармоиши #%s ба ALU "
            "фиристода намешавад; баргардони пул оғоз мешавад (talabi №4)",
            order.id,
        )
        await _fail(db, order.id, "alu_webhook_not_configured", provider="aluu")
        return
    if not slug or not sku or not uid:
        await _fail(
            db,
            order.id,
            f"missing_{'game' if not slug else 'sku' if not sku else 'uid'}",
            provider="aluu",
        )
        return

    # Эълон: ягона дар байни worker-ҳо (ҳамон CAS мисли FireLoot)
    # 🔢 Миқдори зиёда → ҳар қисм бо id-и ягона: `ALU-<id>`, `ALU-<id>-2`…
    userid, serverid = _split_zone(uid)
    qty, done = _parts_of(order)
    while done < qty:
        part = done + 1
        if _cas(db, order.id, or_(Order.fl_ref.is_(None), Order.fl_ref == ""), fl_ref=_CLAIM) != 1:
            return

        payload: dict = {
            "game": slug,
            "denom": sku,
            "userid": userid,
            "partner_orderid": _part_ref("ALU-", order.id, part),
        }
        if serverid:
            payload["serverid"] = serverid
        # 🪝 Талаби соҳиб №2: ҳамеша фиристед — ALU бе он сифоро рад мекунад
        payload["partner_webhook_url"] = alu_webhook_url()

        logger.info(
            "delivery: ALU create #%s (қисм %d/%d) → game=%s denom=%s userid=%s webhook=%s",
            order.id, part, qty, slug, sku, userid, payload["partner_webhook_url"],
        )

        try:
            data = await _alu("POST", "/api/v.1/create", json=payload, timeout=60.0)
        except Exception as exc:  # noqa: BLE001
            code = str(exc).strip() or exc.__class__.__name__
            if isinstance(exc, httpx.TransportError) or any(
                m in code.lower() for m in _ALU_TRANSIENT
            ):
                # гузаришӣ → WIP мемонад → 3 дақиқа баъд аз сар
                logger.warning("delivery: ALU гузаришӣ (#%s) — дубра таҳо: %s", order.id, code)
            else:
                await _part_failed(db, order, code, provider="aluu")
            return

        inner = data.get("data") if isinstance(data.get("data"), dict) else {}
        st = str(inner.get("status") or "").lower()
        ref = str(inner.get("orderid") or payload["partner_orderid"]).strip()

        if data.get("success") is False and not inner:
            await _part_failed(
                db,
                order,
                str(data.get("message") or "alu_rejected")[:64],
                provider="aluu",
            )
            return

        if st == "successful":
            if not await _part_arrived(db, order, ref, provider="ALU", pfx=_ALU_PFX):
                return
            db.refresh(order)
            qty, done = _parts_of(order)
            continue
        if st in ("pending", "processing", "confirming") and ref:
            _cas(db, order.id, true(), fl_ref=f"{_ALU_PFX}{ref}"[:64])
            logger.info(
                "🎮 Фармоиш #%s → ALU pending (%s, қисм %d/%d)",
                order.id, ref, part, qty,
            )
            return
        if st in ("error", "failed", "cancelled"):
            await _part_failed(db, order, f"alu_{st}", provider="aluu")
            return
        # Статус номаълум → интизорӣ (webhook ё poll ниҳоӣ мекунад)
        _cas(db, order.id, true(), fl_ref=f"{_ALU_PFX}{ref}"[:64])
        logger.warning(
            "delivery: ALU статуси номаълум (#%s, қисм %d/%d): %r",
            order.id, part, qty, st,
        )
        return


async def _poll_alu(db: Session, order: Order, ref: str) -> None:
    """GET /api/v.1/:partner_orderid — санҷиши статус (ҳамон 20/дақиқа)."""
    try:
        data = await _alu("GET", f"/api/v.1/{ref}", timeout=20.0)
    except Exception as exc:  # noqa: BLE001
        logger.warning("delivery: ALU санҷии %s ноком: %s", ref, exc)
        return
    inner = data.get("data") if isinstance(data.get("data"), dict) else {}
    st = str(inner.get("status") or "").lower()
    if st == "successful":
        await _part_arrived(
            db,
            order,
            ref,
            provider="ALU",
            pfx=_ALU_PFX,
            send_next=lambda: _continue_chain(db, order),
        )
    elif st in ("error", "failed", "cancelled"):
        await _part_failed(db, order, f"alu_{st}", provider="aluu")
    elif st in ("pending", "processing", "confirming"):
        pass  # интизорӣ
    else:
        logger.warning("delivery: ALU статуси номаълум барои %s: %r", ref, st)


async def _poll_toplane(db: Session, order: Order, ref: str) -> None:
    """Санҷиши /orders/{id} барои фармоиши Toplane, ки ҳоло иҷро шуда истодааст."""
    try:
        data = await toplane.order(ref)
    except Exception as exc:  # noqa: BLE001
        logger.warning("delivery: Toplane status check failed for %s: %s", ref, exc)
        return
    remote = data.get("order") if isinstance(data.get("order"), dict) else {}
    status = str(remote.get("status") or "").lower()
    if status == "fulfilled":
        await _part_arrived(
            db, order, ref, provider="Toplane", pfx=_TLP_PFX,
            send_next=lambda: _continue_chain(db, order),
        )
    elif status in {"failed", "refunded"}:
        await _part_failed(db, order, f"toplane_{status}", provider="toplane")
    elif status in {"pending", "fulfilling", "processing"}:
        return
    else:
        logger.warning("delivery: unknown Toplane status for %s: %r", ref, status)


def _split_zone(uid: str) -> tuple[str, str]:
    """«12345678 (1234)» → ('12345678', '1234'); бе зона → ('12345678', '')."""
    raw = (uid or "").strip()
    for sep in ("(", ",", "|", "\t", " "):
        if sep in raw:
            left, _, right = raw.partition(sep)
            left = "".join(ch for ch in left if ch.isdigit())
            right = "".join(ch for ch in right if ch.isdigit())
            if left and right and 2 <= len(right) <= 6:
                return left, right
    return "".join(ch for ch in raw if ch.isdigit()) or raw, ""


# =====================================================================
# 🎯 LEAK STUDIO BD — хариди синхронӣ (лайкҳо / авто-лайк)
# =====================================================================
# Натиҷаи ноумеди амнияти пул (сет/таймаут/5xx): дубра = ХАРҶИ ДУБРА
# (LS параметри external_id надорад → идемпотентӣ нест!).
_LS_AMBIG = ("network", "invalid_response", "not_configured")


def _ls_ambiguous(code: str) -> bool:
    return code in _LS_AMBIG or code.startswith("http_5")


async def _notify_ls(order_id: int, text: str) -> None:
    try:
        await telegram_service.notify_admin(text)
    except Exception:  # noqa: BLE001
        logger.warning("delivery: notify LS ноком (#%s)", order_id, exc_info=True)


async def _deliver_ls(
    db: Session, order: Order, product: Product | None, uid: str
) -> None:
    """🎯 Leak Studio → completed | pending | rejected | unknown.

    • completed → расонда (ҳамон лаҳза)
    • pending   → fl_ref='LSP:<ref>' → webhook ё админ (харҷ шуд — ДУБРА НАКОШ)
    • rejected  → ҳеҷ чиз барнаёмад → _fail + баргардони пул
    • unknown   → fl_ref='LSP:unknown:<code>' → бе дубра + хабар ба админ
    """
    kind = ((product.ls_kind if product else "") or "").strip()
    if not uid:
        await _fail(db, order.id, "missing_uid", provider="leakstudio")
        return
    if kind not in leakstudio.KINDS:
        await _fail(db, order.id, "ls_bad_kind", provider="leakstudio")
        return

    # Эълон: ягона дар байни worker-ҳо (ҳамон CAS-и умумӣ)
    if _cas(db, order.id, or_(Order.fl_ref.is_(None), Order.fl_ref == ""), fl_ref=_CLAIM) != 1:
        return

    if not leakstudio.configured():
        # Калид нест → WIP мемонад → баъди 3 дақиқа дубра (логҳо ҳар 3 дақиқа)
        logger.warning("delivery: LEAKSTUDIO_API_KEY нест (#%s) — дубра баъд", order.id)
        return

    try:
        res = await leakstudio.purchase(
            kind,
            uid=uid,
            sku=(product.sku if product else "") or "",
            amount=int(product.amount or 0),
            quantity=int(order.quantity or 1),
        )
    except leakstudio.LSError as exc:
        if exc.transient:
            # 429: дархост ҚАБУЛ НАШУД → WIP мемонад → дубра бехатар
            logger.warning("delivery: LS гузаришӣ (#%s): %s", order.id, exc.code)
            return
        if _ls_ambiguous(exc.code):
            # Амнияти пул: харҷ шояд шуда бошад → ДУБРА НАКОШ, админ месанҷад
            if _cas(db, order.id, true(), fl_ref=f"{_LSP_PFX}unknown:{exc.code}"[:64]) == 1:
                logger.error("delivery: LS натиҷаи номаълум (#%s): %s", order.id, exc.code)
                await _notify_ls(
                    order.id,
                    f"⚠️ Фармоиш #{order.id}: Leak Studio натиҷаи номаълум "
                    f"(<code>{exc.code}</code>) — пули харҷ шояд шуд.\n"
                    f"Аз панели Leak Studio санҷед → баъд расонда ё баргардонед. "
                    f"ДУБРА НАКОШ.",
                )
            return
        # Хатои корӣ (bad_uid, insufficient_balance, …) → бе дубра + баргардон
        await _fail(db, order.id, exc.code, provider="leakstudio")
        return

    outcome = str(res.get("outcome") or "")
    ref = str(res.get("ref") or "").strip()
    if outcome == "completed":
        await _finish(db, order.id, ref, provider="LeakStudio")
    elif outcome == "pending":
        if _cas(db, order.id, true(), fl_ref=f"{_LSP_PFX}{ref or 'pending'}"[:64]) == 1:
            logger.info("🎮 Фармоиш #%s → Leak Studio pending (%s)", order.id, ref or "-")
            await _notify_ls(
                order.id,
                f"⏳ Фармоиш #{order.id}: Leak Studio қабул кард "
                f"(пул харҷ шуд, интизори расонидан){f', ref={ref}' if ref else ''}.\n"
                f"Webhook ё админ тасдиқ мекунад — ДУБРА НАКОШ.",
            )
    else:
        code = str(res.get("code") or "rejected")
        if _stock_code(code):
            # Ностокии мувақатанӣ (провайдер худаш «try_again» гуфт):
            # rejected = ҳеҷ чиз харҷ НАШУД → WIP мемонад → дубра ҳар
            # 3 дақиқа то 3 соат (баъд ноком + баргардон). Кодҳои дигари
            # rejected (already_likes_today, bad_uid, …) → ҳамон лаҳза.
            logger.warning(
                "delivery: LS носток (#%s) — дубра то муҳлати 3 соат: %s",
                order.id, code,
            )
            return
        await _fail(db, order.id, code, provider="leakstudio")


async def _poll_ref(db: Session, order: Order, ref: str) -> None:
    try:
        data = await _fl("GET", f"/order/{ref}", timeout=15.0)
    except Exception as exc:  # noqa: BLE001
        logger.warning("delivery: санҷиши %s ноком: %s", ref, exc)
        return
    st = str(data.get("status") or "").lower()
    if st == "completed":
        await _part_arrived(
            db,
            order,
            ref,
            provider="FireLoot",
            pfx=_REF_PFX,
            send_next=lambda: _continue_chain(db, order),
        )
    elif st in ("failed", "refunded"):
        await _part_failed(db, order, f"fireloot_{st}", provider="fireloot")
    elif st == "processing":
        pass  # интизорӣ
    else:
        logger.warning("delivery: статуси номаълум барои %s: %r", ref, st)


async def poller_once() -> None:
    if not configured():
        return
    cutoff = utcnow() - timedelta(hours=_FRESH_HOURS)
    stale_wip = utcnow() - timedelta(minutes=_WIP_STALE_MIN)
    with SessionLocal() as db:
        rows = db.scalars(
            select(Order).where(
                Order.status == OrderStatus.PAID,
                Order.updated_at >= cutoff,
                or_(
                    Order.fl_ref.is_(None),
                    Order.fl_ref == "",
                    Order.fl_ref == _CLAIM,
                    Order.fl_ref.like(f"{_REF_PFX}%"),
                    Order.fl_ref.like(f"{_ALU_PFX}%"),
                    Order.fl_ref.like(f"{_TLP_PFX}%"),
                ),
            )
        ).all()
        for order in rows:
            ref = (order.fl_ref or "").strip()
            try:
                if ref.startswith(_ALU_PFX):
                    await _poll_alu(db, order, ref[len(_ALU_PFX):])
                elif ref.startswith(_TLP_PFX):
                    await _poll_toplane(db, order, ref[len(_TLP_PFX):])
                elif ref.startswith(_LSP_PFX):
                    # Leak Studio: «pending» = интизори webhook/админ — дубра накун
                    pass
                elif ref.startswith(_REF_PFX):
                    await _poll_ref(db, order, ref[len(_REF_PFX):])
                elif ref == _CLAIM:
                    updated = order.updated_at or utcnow()
                    if updated <= stale_wip:
                        # ⏱️ Муҳлати кӯшиш (3 соат аз лаҳзаи офаридан):
                        # аз он зиёд → ноком + БАРГАРДОНИИ ПУЛ + админ —
                        # пули фармоиш дар WIP ҳамеша банд намемонад.
                        born = order.created_at or updated
                        if utcnow() - born > timedelta(hours=_RETRY_HOURS):
                            prod = (
                                db.get(Product, order.product_id)
                                if order.product_id
                                else None
                            )
                            prov = (
                                ((prod.provider if prod else "") or "").strip()
                                or "fireloot"
                            )
                            await _fail(
                                db, order.id, "delivery_timeout", provider=prov
                            )
                        else:
                            _cas(db, order.id, Order.fl_ref == _CLAIM, fl_ref="")
                            logger.info(
                                "delivery: WIP-и кӯҳна барқарор шуд (#%s)", order.id
                            )
                elif ref == "":
                    await _deliver(db, order)
                # ERR:* → бе кӯшиш (аллакай дар лог/аудит/Telegram)
            except Exception:  # noqa: BLE001
                logger.warning("delivery: хатогии фармоиш #%s", order.id, exc_info=True)
                try:
                    db.rollback()
                except Exception:  # noqa: BLE001
                    pass


async def poller_loop() -> None:
    if not configured():
        logger.info(
            "🎮 Delivery poller: FIRELOOT_API_KEY/LEAKSTUDIO_API_KEY нест — хомӯш"
        )
        return
    logger.info("🎮 Delivery poller оғоз ёфт (ҳар %ss, тозаӣ=%sh)", int(_POLL_EVERY), _FRESH_HOURS)
    while True:
        try:
            await poller_once()
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            logger.warning("delivery: хатогии давр", exc_info=True)
        await asyncio.sleep(_POLL_EVERY)
