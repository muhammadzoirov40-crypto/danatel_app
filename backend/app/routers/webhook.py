"""Вебхукҳо: DC Wallet (пардохт)."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import ratelimit
from app.config import settings
from app.database import get_db
from app.models import Order, OrderStatus
from app.services import dc_push, dc_service, delivery, telegram_service, toplane
from app.services.daily_bonus import safe_grant_daily_bonus

logger = logging.getLogger("webhook")
router = APIRouter(prefix="/api/webhook", tags=["webhook"])


@router.post("/toplane")
async def toplane_webhook(request: Request, db: Session = Depends(get_db)):
    """Қабули order.fulfilled/order.refunded аз Toplane бо санҷиши HMAC."""
    raw = await request.body()
    signature = (request.headers.get("x-toplane-signature") or "").strip()
    if not toplane.verify_webhook(raw, signature):
        raise HTTPException(status_code=401, detail="Имзои Toplane нодуруст аст")
    try:
        payload = json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="JSON нодуруст аст") from exc
    if not isinstance(payload, dict):
        return {"ok": True, "skipped": True}
    remote = payload.get("order") if isinstance(payload.get("order"), dict) else payload
    remote_id = str(remote.get("id") or remote.get("number") or payload.get("order_id") or "").strip()
    status = str(payload.get("status") or remote.get("status") or "").lower()
    if not remote_id:
        return {"ok": True, "skipped": True}
    order = db.scalar(select(Order).where(Order.fl_ref == f"TLP:{remote_id}"))
    if order is None:
        return {"ok": True, "skipped": True}
    if status in {"fulfilled", "completed"}:
        await delivery._part_arrived(
            db, order, remote_id, provider="Toplane", pfx="TLP:",
            send_next=lambda: delivery._continue_chain(db, order),
        )
    elif status in {"failed", "refunded"}:
        await delivery._part_failed(db, order, f"toplane_{status}", provider="toplane")
    return {"ok": True}


@router.post("/dc")
async def dc_webhook(request: Request, db: Session = Depends(get_db)):
    """Посхат аз DC Wallet дар бораи натиҷаи пардохт."""
    try:
        payload = await request.json()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="JSON нодуруст") from exc

    # ---- Санҷиши имзо ----
    if not dc_service.verify_webhook_signature(payload):
        logger.warning("Имзои вебхуки DC нодуруст: %s", payload)
        raise HTTPException(status_code=401, detail="Имзо нодуруст")

    order_id_raw = payload.get("order_id") or payload.get("invoice_id")
    status_raw = str(payload.get("status", "")).lower()
    transaction_id = payload.get("transaction_id") or payload.get("payment_id")

    try:
        order_id = int(str(order_id_raw).replace("demo-", ""))
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="order_id нодуруст")

    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")

    # ---- Навсозии статус ----
    if status_raw in ("paid", "success", "completed", "confirmed"):
        if order.status != OrderStatus.PAID:
            order.status = OrderStatus.PAID
            if transaction_id:
                order.transaction_id = str(transaction_id)
            db.commit()
            # 🎁 Бонуси рӯзона (идемпотент; хатогӣ пардохтро халалдор намекунад)
            safe_grant_daily_bonus(order.user_id, db, order_id=order.id)
            await telegram_service.notify_order_paid(
                order.id, order.telegram_chat_id, float(order.amount_tjs)
            )
    elif status_raw in ("failed", "error", "cancelled", "canceled"):
        order.status = OrderStatus.FAILED
        db.commit()
    elif status_raw in ("refunded", "refund"):
        order.status = OrderStatus.REFUNDED
        db.commit()

    return {"ok": True, "order_id": order.id, "status": order.status}


# =====================================================================
# 🔔 ПУШ-ОГОҲИНОМАИ DC АЗ ТЕЛЕФОН → ХУДКОР ТАСДИҚИ ПАРДОХТ
# =====================================================================
class PushPayload(BaseModel):
    """Пуш аз телефони соҳиб: унвон + матни огоҳиномаи DC."""

    title: str = ""
    body: str = ""


@router.post("/dc-push")
async def dc_push_webhook(
    payload: PushPayload,
    request: Request,
    x_secret_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """🔔 Огоҳиномаи DC (аз телефон) → худкор қабули дархости баланс.

    • `X-Secret-Token` бояд баробари `DC_PUSH_TOKEN` бошад (бе он → 403;
      токени холӣ → ҳама рад, то ки хатогии танзим пулро нодуруст
      қабул накунад);
    • аз матн маблағ + рақам → дархости ҳалнашудаи корбар → ҳамон
      `approve_topup` (баланс + audit + realtime + email);
    • мувофиқат нашуд → AuditLog + огоҳинома ба админ дар Telegram.
    """
    ip = request.client.host if request.client else "unknown"
    # 🚦 60 дархост дар дақиқа барои як IP
    ratelimit.enforce(request, "dc_push", 60, 60, identifier=ip)

    if (
        not settings.DC_PUSH_TOKEN
        or not x_secret_token
        or not hmac.compare_digest(x_secret_token, settings.DC_PUSH_TOKEN)
    ):
        logger.warning("DC push: токен нодуруст (IP=%s)", ip)
        raise HTTPException(status_code=403, detail="Тасдиқ нашуд")

    if not f"{payload.title} {payload.body}".strip():
        raise HTTPException(status_code=422, detail="Матн холӣ аст")

    result = dc_push.process_push(db, title=payload.title, body=payload.body)

    admin_text = result.pop("admin_text", None)
    if admin_text:
        try:
            await telegram_service.notify_admin(admin_text)
        except Exception:  # noqa: BLE001 — Telegram набояд ҷавобро бозмедорад
            logger.exception("Огоҳиномаи Telegram (dc push) ноком шуд")
    return result


# =====================================================================
# 🎯 LEAK STUDIO BD — вебхуки статуси фармоиш (order.status)
# =====================================================================
# Имзо: `X-LS-Signature: sha256=HMAC-SHA256(raw body, LEAKSTUDIO_API_KEY)`.
# URL дар панели Leak Studio насб мешавад (кори соҳиб). Мо танҳо:
#   completed → расонда (CAS аз `paid`)
#   cancelled → ноком + баргардони пул (CAS аз `paid`)
#   pending   → ҳеҷ кор (ҳанӯз расонда нашуда)
# Ҳамаи ҳолатҳои дигар → 2xx {"ok": true} то Leak Studio дубра фиристад.
@router.post("/leakstudio")
async def leakstudio_webhook(request: Request, db: Session = Depends(get_db)):
    """🔔 Статуси фармоиши Leak Studio → расонидан/баргардон (идемпотент)."""
    ip = request.client.host if request.client else "unknown"
    ratelimit.enforce(request, "ls_webhook", 60, 60, identifier=ip)

    if not settings.LEAKSTUDIO_API_KEY:
        # Калид нест → имзо санҷида намешавад → рад (бе иттилоот)
        raise HTTPException(status_code=400, detail="LEAKSTUDIO_API_KEY нест")

    raw = await request.body()
    sig = (request.headers.get("X-LS-Signature") or "").strip()
    expected = "sha256=" + hmac.new(
        settings.LEAKSTUDIO_API_KEY.encode("utf-8"), raw, hashlib.sha256
    ).hexdigest()
    if not hmac.compare_digest(sig, expected):
        logger.warning("LeakStudio webhook: имзо нодуруст (IP=%s)", ip)
        raise HTTPException(status_code=401, detail="Имзо тасдиқ нашуд")

    try:
        payload = json.loads(raw)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="JSON нодуруст") from exc

    event = str(payload.get("event") or "")
    ls_order_id = str(payload.get("order_id") or "").strip()
    status = str(payload.get("status") or "").lower()
    if event != "order.status" or not ls_order_id:
        return {"ok": True, "skipped": True}

    # Ёфтани фармоиши мо: дар `pending` мо fl_ref='LSP:<order_id>' гузоштем
    order = db.scalar(select(Order).where(Order.fl_ref == f"LSP:{ls_order_id}"))
    if order is None:
        # Нодида гирифтан бехатар: 2xx → Leak Studio дубра намефиристад
        return {"ok": True, "skipped": True}

    if status == "completed":
        await delivery._finish(db, order.id, ls_order_id, provider="LeakStudio")
    elif status in ("cancelled", "canceled", "failed"):
        # Пул дар LS харҷ шудааст → баргардон ба баланси мизоҷи мо
        await delivery._fail(db, order.id, "ls_cancelled", provider="leakstudio")
    # pending → ҳанӯз расонда нашуд — интизорӣ
    return {"ok": True}


# =====================================================================
# 🎮 ALU (aluu.in) — вебхуки ниҳоии статуси фармоиш (talabi соҳиб №5)
# =====================================================================
# URL дар .env:  ALU_WEBHOOK_URL=https://<domain>/api/webhook/alu
# Имзо: `X-Webhook-Signature: HMAC-SHA256(raw body, ALU_SECRET_KEY)`
#       (ҳам бо пешванди `sha256=` ва ҳам бе он қабул мешавад).
#
#   successful                → расонда   (CAS аз `paid`)
#   error / failed / cancelled → ноком + БАРГАРДОНИИ ПУЛ (CAS аз `paid`)
#   pending / processing      → ҳеҷ кор (интизорӣ; poller ҳам мекунад)
#   Ҳамаи ҳолатҳои дигар      → 2xx то ALU дубра напаёмад.
_ALU_OK = ("successful", "success", "completed", "delivered")
_ALU_BAD = ("error", "failed", "cancelled", "canceled", "refunded", "refund")
_ALU_WAIT = ("pending", "processing", "confirming", "in_progress")


def _alu_sig_ok(raw: bytes, sig: str) -> bool:
    """HMAC-SHA256 бе пардохти ҳассосият (ҳам бо `sha256=`, ҳам бе он)."""
    secret = (settings.ALU_SECRET_KEY or "").strip()
    if not secret or not sig:
        return False
    digest = hmac.new(secret.encode("utf-8"), raw, hashlib.sha256).hexdigest()
    sig = sig.strip()
    return any(hmac.compare_digest(sig, c) for c in (digest, f"sha256={digest}"))


def _alu_extract(payload: dict) -> tuple[str, str, str]:
    """→ (ref, status, message). Ҳам сатри болоӣ, ҳам `data`-и дохилӣ."""
    blobs: list[dict] = [payload]
    inner = payload.get("data")
    if isinstance(inner, dict):
        blobs.append(inner)
    order_id = ""
    status = ""
    message = ""
    for blob in blobs:
        if not order_id:
            for key in ("partner_orderid", "orderid", "order_id", "external_id"):
                val = str(blob.get(key) or "").strip()
                if val:
                    order_id = val
                    break
        if not status:
            status = str(blob.get("status") or blob.get("state") or "").strip().lower()
        if not message:
            message = str(blob.get("message") or blob.get("error") or blob.get("reason") or "").strip()
    return order_id, status, message


def _alu_order_by_ref(db: Session, ref: str) -> Order | None:
    """Ёфтани фармоиши мо аз `partner_orderid` ё `orderid`-и ALU."""
    ref = (ref or "").strip()
    if not ref:
        return None
    # 1) fl_ref = «ALU:<ref>» (мо ҳаминро ҳангоми create гузоштем)
    order = db.scalar(select(Order).where(Order.fl_ref == f"ALU:{ref}"))
    if order is not None:
        return order
    # 2) partner_orderid = «ALU-<id>» ё «ALU-<id>-<part>» → рақами фармоиши мо
    #    (миқдори зиёда: қисми 2 = `ALU-123-2`)
    if ref.upper().startswith("ALU-"):
        rest = ref[4:]
        oid = rest.split("-", 1)[0]
        if oid.isdigit():
            order = db.get(Order, int(oid))
            if order is not None:
                return order
    return None


@router.post("/alu")
async def alu_webhook(request: Request, db: Session = Depends(get_db)):
    """🔔 Статуси фармоиши ALU → расонидан / баргардони пул (идемпотент)."""
    ip = request.client.host if request.client else "unknown"
    # 🚦 120 дархост дар дақиқа барои як IP
    ratelimit.enforce(request, "alu_webhook", 120, 60, identifier=ip)

    if not settings.ALU_API_KEY:
        raise HTTPException(status_code=400, detail="ALU_API_KEY нест")

    raw = await request.body()
    sig = (
        request.headers.get("X-Webhook-Signature")
        or request.headers.get("x-webhook-signature")
        or request.headers.get("X-Signature")
        or request.headers.get("X-Alu-Signature")
        or ""
    ).strip()

    # ---- Санҷиши имзо (талаби №6: ҳамаи хатогӣ дар лог) ----
    if (settings.ALU_SECRET_KEY or "").strip():
        if not _alu_sig_ok(raw, sig):
            logger.warning("ALU webhook: имзо нодуруст (IP=%s)", ip)
            raise HTTPException(status_code=401, detail="Имзо тасдиқ нашуд")
    else:
        logger.warning(
            "ALU webhook: ALU_SECRET_KEY нест — имзо санҷида нашуд (IP=%s, sig=%s)",
            ip, "ҳаст" if sig else "не",
        )

    try:
        payload = json.loads(raw or b"{}")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="JSON нодуруст") from exc
    if not isinstance(payload, dict):
        return {"ok": True, "skipped": True}

    ref, status, message = _alu_extract(payload)
    if not ref:
        logger.info("ALU webhook: ref ёфт нашуд — нодида гирифтем (IP=%s)", ip)
        return {"ok": True, "skipped": True}

    order = _alu_order_by_ref(db, ref)
    if order is None:
        # Нодида гирифтан бехатар: 2xx → ALU дубра намефиристад
        logger.info("ALU webhook: фармоиш барои ref=%s ёфт нашуд", ref)
        return {"ok": True, "skipped": True}

    logger.info(
        "ALU webhook: фармоиш #%s ← status=%r ref=%s%s",
        order.id, status, ref, f" ({message})" if message else "",
    )

    if status in _ALU_OK:
        # 🔢 Миқдори зиёда: ҳисоби қисм + фиристодани қисми нав
        await delivery._part_arrived(
            db,
            order,
            ref,
            provider="ALU",
            pfx=delivery._ALU_PFX,
            send_next=lambda: delivery._continue_chain(db, order),
        )
    elif status in _ALU_BAD:
        if message:
            logger.warning("ALU webhook: фармоиш #%s ноком: %s", order.id, message)
        await delivery._part_failed(
            db, order, f"alu_{status}"[:64], provider="aluu"
        )
    elif status in _ALU_WAIT:
        pass  # интизорӣ — poller ҳам мекунад
    else:
        logger.warning(
            "ALU webhook: статуси номаълум барои #%s: %r", order.id, status
        )
    return {"ok": True, "order_id": order.id, "status": status}
