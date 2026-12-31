"""Роутери сохтани фармоиш ва пардохти DC Wallet / Баланс."""
from __future__ import annotations

import logging
import os
import secrets
import uuid
from datetime import datetime
from app.time import utcnow
from decimal import Decimal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import ratelimit
from app.config import settings
from app.database import get_db
from app.models import Game, GameId, Order, OrderStatus, PaymentMethod, Product, User
from app.schemas import OrderCreate, OrderOut, PaymentInitOut, clean_nickname
from app.security import get_current_user, get_current_user_optional, require_admin
from app.services import dc_service, realtime, telegram_service, wallet
from app.services.daily_bonus import safe_grant_daily_bonus
from app.services.game_aliases import canonical_slug, product_visible
from app.services.provider_state import provider_is_enabled
from app.services.user_prices import effective_price

logger = logging.getLogger("orders")
router = APIRouter(prefix="/api/orders", tags=["orders"])

# 🧾 Ҷои нигоҳдории расмҳои чек (аз тарафи nginx/SPA дастрас)
_RECEIPT_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "uploads",
    "receipts",
)

# Паёми «Баланс нокифоя аст» (4 забон)
_BALANCE_MSG = {
    "tj": "Баланс нокифоя аст",
    "ru": "Недостаточно средств на балансе",
    "en": "Insufficient balance",
    "uz": "Balans yetarli emas",
}
_ZERO_MSG = {
    "tj": "Баланс сифат аст — аввал балансро афзоед",
    "ru": "Баланс нулевой — сначала пополните баланс",
    "en": "Balance is zero — top up your balance first",
    "uz": "Balans nol — avval balansni to'ldiring",
}


def _lang(lang: str) -> str:
    return lang if lang in ("tj", "ru", "en", "uz") else "tj"


def _bal_msg(lang: str, zero: bool = False) -> str:
    table = _ZERO_MSG if zero else _BALANCE_MSG
    return table.get(lang, table["tj"])


def _payment_link(amount_tjs: float) -> str | None:
    """Линки пардохти берунӣ (ҳамон усули бот: pay.dc.tj).

    {amount} дар линк бо маблағи фармоиш иваз мешавад.
    """
    tpl = settings.PAYMENT_LINK_URL
    if not tpl:
        return None
    # Миқдори пул: бе нуқта (100 → 100, 100.50 → 100.50)
    amt = f"{float(amount_tjs):.2f}".rstrip("0").rstrip(".")
    return tpl.replace("{amount}", amt)


def _resolve_player_nickname(
    *,
    db: Session,
    user: User | None,
    game: Game,
    player_id: str,
    supplied: str | None,
) -> str | None:
    """
    Интихоби ники бастаи фармоиш.

    Агар корбаре IDи бозӣ дорад → ники дар `game_ids.nickname` гирифта
    шавад. Агар дар дархости интихоб чашмандоши ник бошад → он истифода
    мешавад ва `game_ids.nickname` илова/иваз карда мешавад.
    """
    nickname = clean_nickname(supplied)
    if user is None:
        return nickname
    row = db.scalar(
        select(GameId).where(
            GameId.user_id == user.id,
            GameId.game_id == game.id,
            GameId.player_id == player_id,
        )
    )
    if row is None:
        if nickname is not None:
            db.add(
                GameId(
                    user_id=user.id,
                    game_id=game.id,
                    player_id=player_id,
                    nickname=nickname,
                )
            )
    elif nickname is not None:
        row.nickname = nickname
    else:
        nickname = row.nickname
    return nickname


# =====================================================================
# 🎫 МУҲОФИЗАТ АЗ IDOR — дастрасӣ ба фармоиш
# =====================================================================
ORDER_TOKEN_HEADER = "X-Order-Token"


def _new_order_token() -> str:
    """Токени тасодуфии 64-ҳарфӣ барои мизоҷи бе вуруд."""
    return secrets.token_hex(32)


def _has_order_access(order: Order, user: User | None, request: Request | None) -> bool:
    """Оё ин дархост ба ин фармоиш иҷозат дорад?

    ✅ Молики фармоиш (бо вуруд) ё админ
    ✅ Токени дастрасии фармоиш (`X-Order-Token`) — барои мизоҷи бе вуруд
    ❌ Ҳар чизи дигар → 404 (ба ҷои 403, то вуҷуди фармоиш ифшо нашавад)
    """
    if user is not None:
        if user.is_admin:
            return True
        if order.user_id is not None and order.user_id == user.id:
            return True
    if request is not None:
        token = request.headers.get(ORDER_TOKEN_HEADER) or request.query_params.get("t") or ""
        if token and order.access_token and secrets.compare_digest(token, order.access_token):
            return True
    return False


def _require_order_access(order: Order, user: User | None, request: Request | None) -> None:
    if not _has_order_access(order, user, request):
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")


def _order_out(order: Order, lang: str = "tj") -> OrderOut:
    link = order.dc_payment_url
    if not link and order.payment_method == PaymentMethod.DC:
        link = _payment_link(float(order.amount_tjs))
    return OrderOut(
        id=order.id,
        status=order.status,
        amount_tjs=order.amount_tjs,
        player_id=order.player_id,
        player_nickname=order.player_nickname,
        region=order.region or "",
        payment_method=order.payment_method,
        dc_payment_url=order.dc_payment_url,
        created_at=order.created_at,
        game_name=order.game.get_name(lang),
        game_slug=order.game.slug or "",
        image_url=order.game.image_url,
        product_name=order.product.get_name(lang),
        receipt_file=order.receipt_file,
        receipt_text=order.receipt_text,
        payment_link=link,
        payment_card=settings.PAYMENT_CARD_NUMBER or None,
        payment_phone=settings.PAYMENT_PHONE or None,
    )


def _existing_order_token(order: Order, user: User | None) -> str | None:
    """Токени фармоиши аллакай сохташуда (идемпотентность).

    Танҳо ба молик ё админ баргардонида мешавад.
    """
    if user is not None and (user.is_admin or user.id == order.user_id):
        return order.access_token
    if order.user_id is None:
        # Мизоҷи бе вуруд — `client_token`-и худаш сирраш аст
        return order.access_token
    return None


def _payment_init_for_existing(
    order: Order,
    user: User | None,
    *,
    message: str,
) -> PaymentInitOut:
    """Ҷавоби ягона барои такрори бехатари фармоиши идемпотентӣ."""
    return PaymentInitOut(
        order_id=order.id,
        status=order.status,
        payment_url=order.dc_payment_url,
        invoice_id=order.dc_invoice_id,
        amount_tjs=order.amount_tjs,
        message=message,
        access_token=_existing_order_token(order, user),
    )


@router.post("", response_model=PaymentInitOut)
async def create_order(
    payload: OrderCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """
    Сохтани фармоиш.

    💳 `dc_wallet` — пардохти берунӣ аз DC Wallet (бе вуруд ҳам мумкин)
    💰 `balance`   — пардохт аз ҳамён (ҳатмии вуруд + баланси кофӣ)
    """
    lang = _lang(payload.language)

    # 0️⃣ Идемпотентӣ — калидро аз body ё header мегирем.
    #    Ин ба мизоҷони мобилӣ имкон медиҳад, ки ҳангоми retry фармоиши дуюм насозанд.
    client_token = (
        payload.client_token
        or request.headers.get("Idempotency-Key")
        or request.headers.get("X-Idempotency-Key")
        or None
    )
    if client_token is not None:
        client_token = client_token.strip() or None
        if client_token is not None and len(client_token) > 64:
            raise HTTPException(status_code=422, detail="Idempotency-Key is too long")

    # 0️⃣ Идемпотентӣ — агар ҳамон client_token аллакай фармоиш сохта бошад,
    #    яъне клики такрорӣ аст → ҳамон фармоишро бармегардонем (пул наканда бошад).
    if client_token:
        existing = db.scalar(
            select(Order).where(Order.client_token == client_token)
        )
        if existing is not None:
            return _payment_init_for_existing(
                existing,
                current_user,
                message="Фармоиш аллакай сохта шуд",
            )

    # 1️⃣ Санҷиши усули пардохт
    method = payload.payment_method or PaymentMethod.DC
    if method not in PaymentMethod.ALL:
        raise HTTPException(status_code=422, detail="Усули пардохт нодуруст аст")

    # 2️⃣ Пардохт аз баланс танҳо барои корбари вурудкарда
    #    ⚠️ Агар корбар ВУРУД карда бошад, фармоиш ҳамеша ба номи ӯ сабт мешавад
    #       (ҳатто ҳангоми пардохт аз DC Wallet) → дар «Фармоишҳои ман» дида мешавад
    #       ва ӯ ба он дастрасӣ дорад.
    user: User | None = current_user
    if method == PaymentMethod.BALANCE:
        if current_user is None:
            raise HTTPException(
                status_code=401,
                detail="Барои пардохт аз баланс вуруд кунед",
            )
        if current_user.is_admin:
            # Админ барои санҷиш ҳам иҷозат дорад — идома медиҳем
            pass
        user = current_user

    # 3️⃣ Ёфтани бозӣ ва маҳсулот
    source_slug = canonical_slug(payload.game_slug)
    game = db.scalar(select(Game).where(Game.slug == source_slug, Game.is_active.is_(True)))
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")

    product = db.scalar(
        select(Product).where(
            Product.id == payload.product_id,
            Product.game_id == game.id,
            Product.is_active.is_(True),
        )
    )
    if product is None:
        raise HTTPException(status_code=404, detail="Маҳсулот ёфт нашуд")

    if not product_visible(payload.game_slug, product.provider):
        raise HTTPException(status_code=404, detail="Product does not belong to this catalog")
    if not provider_is_enabled(db, product.provider):
        raise HTTPException(status_code=409, detail="Таъминкунандаи ин маҳсулот ҳоло хомӯш аст")

    player_id = payload.player_id.strip()
    if len(player_id) < 2:
        raise HTTPException(status_code=422, detail="Player ID нодуруст аст")

    # 🔎 Ники ID-и бозӣ (гирифта шудаванд барои оптимизатсияи бастаи фармоиш)
    player_nickname = _resolve_player_nickname(
        db=db,
        user=current_user,
        game=game,
        player_id=player_id,
        supplied=payload.player_nickname,
    )

    # 💰 Нархи самаранӣ: нархи ШАХСИИ корбар (админ таъин кардааст) ё
    #    нархи умумӣ. Дар `order.amount_tjs` ҳамин мемонад → дарвозаҳои
    #    тасдиқи пардохт (dc-push/чек) БЕ ТАҒЙИРИ МАНТИҚ кор мекунанд.
    price = effective_price(db, user, product)

    # 🔢 Миқдор (20.12.2026 — талаби соҳиб: «сумма = нарх × миқдор»):
    #    ҳамагӣ = НАРХИ ЯК ЭЛЕМЕНТ × Миқдор. Маҳдуд 1..100 (дубра бо
    #    schema гирифта мешавад — ин ҷо ҳам ях мезанем, то ҳеҷ роҳи
    #    дигар (бот / скрипт) нодаҳад).
    quantity = max(1, min(100, int(payload.quantity or 1)))
    total = price * quantity

    # ---------- 💰 ПАРДОХТ АЗ БАЛАНС ----------
    if method == PaymentMethod.BALANCE:
        return await _pay_from_balance(
            db=db,
            user=user,
            game=game,
            product=product,
            player_id=player_id,
            player_nickname=player_nickname,
            region=(payload.region or "").strip()[:64],
            price=price,
            quantity=quantity,
            lang=lang,
            client_token=client_token,
        )

    # ---------- 💳 ПАРДОХТ АЗ DC WALLET (линк + чек) ----------
    # Ҳамон усули бот: корбар линкро мекушояд, пардохт мекунад,
    # баъд чек (расм/матн) мефиристад → админ тасдиқ мекунад.
    order = Order(
        game_id=game.id,
        product_id=product.id,
        user_id=user.id if user else None,
        player_id=player_id,
        player_nickname=player_nickname,
        region=(payload.region or "").strip()[:64],
        amount_tjs=float(total),
        quantity=quantity,
        language=lang,
        payment_method=PaymentMethod.DC,
        status=OrderStatus.PENDING,
        client_token=client_token,
        access_token=_new_order_token(),
    )

    db.add(order)
    try:
        db.commit()
    except IntegrityError:
        # Ду дархости ҳамзамон бо як калид танҳо фармоиши аввалро нигоҳ медорад.
        db.rollback()
        if client_token:
            existing = db.scalar(select(Order).where(Order.client_token == client_token))
            if existing is not None:
                return _payment_init_for_existing(
                    existing,
                    current_user,
                    message="Фармоиш аллакай сохта шуд",
                )
        raise
    db.refresh(order)

    # Линки пардохти берунӣ (бо маблағ) — ҳамон усули боти Telegram
    link = _payment_link(float(total))

    if link:
        # ✅ Линки воқеии pay.dc.tj танзим аст → ҳамон «линк + чек».
        # DC API даъват намешавад, то линки намоишӣ (demo) ба корбар дода нашавад.
        order.dc_payment_url = link
    elif settings.DC_MERCHANT_ID and settings.DC_SECRET_KEY:
        # Оянда: DC API-и воқеӣ (агар линки оддӣ танзим нашуда бошад)
        try:
            inv = await dc_service.create_invoice(
                order_id=order.id,
                amount_tjs=float(total),
                description=f"{game.get_name('tj')} - {product.get_name('tj')}",
                lang=lang,
                redirect_url=f"{settings.FRONTEND_URL}/order/{order.id}",
            )
            order.dc_payment_url = inv.get("payment_url")
            order.dc_invoice_id = inv.get("invoice_id")
        except Exception:  # noqa: BLE001
            logger.exception("Хатогии DC — фармоиш бе линк мемонад")
            order.dc_payment_url = None
    else:
        # Ҳеҷ усули пардохт танзим нашудааст
        order.dc_payment_url = None

    db.commit()
    db.refresh(order)

    # 📡 Пардохти нав → панели админ (бе reload, ҳамаи админҳо)
    try:
        buyer = (user.full_name or user.username) if user else None
        realtime.publish_admin(
            db,
            event="purchase_new",
            data={
                "order_id": order.id,
                "user_id": order.user_id,
                "buyer": buyer or "Меҳмон",
                "product": product.get_name("tj"),
                "game": game.get_name("tj"),
                "amount": float(order.amount_tjs),
                "status": order.status,
            },
        )
    except Exception:  # noqa: BLE001
        logger.debug("purchase_new publish ноком", exc_info=True)

    # ---------- Огоҳинома ба Telegram ----------
    try:
        await telegram_service.notify_new_order(
            order_id=order.id,
            game=game.get_name("tj"),
            product=product.get_name("tj"),
            player_id=player_id,
            amount=float(total),
            buyer=telegram_service.user_label(user),
        )
    except Exception:  # noqa: BLE001
        logger.exception("Огоҳиномаи Telegram ноком шуд")

    return PaymentInitOut(
        order_id=order.id,
        status=order.status,
        payment_url=order.dc_payment_url,
        invoice_id=order.dc_invoice_id,
        amount_tjs=order.amount_tjs,
        message="Пардохтро дар DC Wallet тасдиқ кунед",
        access_token=order.access_token,
    )


async def _pay_from_balance(
    *,
    db: Session,
    user: User,
    game: Game,
    product: Product,
    player_id: str,
    player_nickname: str | None,
    region: str,
    price: Decimal,
    quantity: int,
    lang: str,
    client_token: str | None,
) -> PaymentInitOut:
    """
    💰 Донат аз баланси корбар.

    Тартиби амниятӣ:
      1. Санҷиши баланс ДАР як transaction (бо қулфи сатр)
      2. Баланс кофӣ аст? → буриш + сабти таърих + фармоиш PAID
      3. Баланс нокифоя? → InsufficientBalance → ROLLBACK → баланс бетағйир
      4. Ҳар хатогии дигар → ROLLBACK → ҲЕҶ тағйир намемонад
    """
    # Агар client_token аллакай фармоиш дошта бошад — такрорӣ нест
    if client_token:
        existing = db.scalar(select(Order).where(Order.client_token == client_token))
        if existing is not None:
            return PaymentInitOut(
                order_id=existing.id,
                status=existing.status,
                payment_url=existing.dc_payment_url,
                invoice_id=existing.dc_invoice_id,
                amount_tjs=existing.amount_tjs,
                message="Фармоиш аллакай иҷро шуд",
                access_token=_existing_order_token(existing, user),
            )

    # 🛡️ Санҷиши пешакӣ барои паёми возеҳ (дар ҳолати нокомӣ → ROLLBACK)
    # 🔢 Миқдор (20.12.2026): санҷиш ва буриш БА ҲАМАГӢ = як × миқдор.
    total = price * quantity
    bal_now = Decimal(str(user.balance or 0))
    if bal_now <= 0:
        raise HTTPException(status_code=400, detail=_bal_msg(lang, zero=True))
    if bal_now < total:
        raise HTTPException(status_code=400, detail=_bal_msg(lang))

    try:
        # 1️⃣ Фармоишро месозем (лаҳзаи ҳолӣ — ҳанӯз пул наканда)
        order = Order(
            game_id=game.id,
            product_id=product.id,
            user_id=user.id,
            player_id=player_id,
            player_nickname=player_nickname,
            region=region,
            amount_tjs=float(total),
            quantity=quantity,
            language=lang,
            payment_method=PaymentMethod.BALANCE,
            status=OrderStatus.PENDING,
            client_token=client_token,
            access_token=_new_order_token(),
        )
        db.add(order)
        db.flush()  # order.id мегирем

        # 2️⃣ Буриши баланс ДАР ҲАМОН transaction + сабти таърих
        wallet.debit_balance(
            db,
            user_id=user.id,
            amount=total,
            reason=f"Донат: {game.get_name('tj')} — {product.get_name('tj')} (#{order.id})",
            order_id=order.id,
        )

        # 3️⃣ Фармоишро PAID мекунем (пул аллакай аз баланс рафт)
        order.status = OrderStatus.PAID
        db.commit()
        db.refresh(order)

        # 🎁 Бонуси рӯзона пас аз пардохт аз баланс (идемпотент)
        safe_grant_daily_bonus(user.id, db, order_id=order.id)

    except wallet.WalletError as exc:
        db.rollback()
        logger.info("Донат манъ шуд (user=%s): %s", user.id, exc)
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except IntegrityError:
        # Дар retry-и ҳамзамон unique(client_token) сабт шуда метавонад.
        # Дар ин ҳолат баланс дубора кам намешавад: фармоиши аввал баргардонда мешавад.
        db.rollback()
        if client_token:
            existing = db.scalar(select(Order).where(Order.client_token == client_token))
            if existing is not None:
                return _payment_init_for_existing(
                    existing,
                    user,
                    message="Фармоиш аллакай сохта шуд",
                )
        raise
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        logger.exception("Хатогии донат аз баланс (user=%s)", user.id)
        raise HTTPException(status_code=500, detail="Донат ноком шуд — баланс бетағйир монад")

    # 4️⃣ Огоҳинома (хатогӣ балансро тағйир намедиҳад — аллакай commit шуд)
    try:
        await telegram_service.notify_new_order(
            order_id=order.id,
            game=game.get_name("tj"),
            product=product.get_name("tj"),
            player_id=player_id,
            amount=float(total),
            buyer=telegram_service.user_label(user),
        )
    except Exception:  # noqa: BLE001
        logger.exception("Огоҳиномаи Telegram ноком шуд")

    return PaymentInitOut(
        order_id=order.id,
        status=order.status,
        payment_url=None,
        invoice_id=None,
        amount_tjs=order.amount_tjs,
        message="Донат аз баланс муваффақ анҷом ёфт",
        access_token=order.access_token,
    )


@router.get("/my", response_model=list[OrderOut])
def my_orders(
    lang: str = "tj",
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Фармоишҳои корбари ҷорӣ (бо вуруд)."""
    lang = _lang(lang)
    orders = db.scalars(
        select(Order)
        .where(Order.user_id == user.id)
        .order_by(Order.id.desc())
    ).all()
    return [_order_out(o, lang) for o in orders]


@router.get("/buyer-labels")
def buyer_labels(
    ids: str = "",
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Ҳузвати харидорон барои рӯйхати админ: `{order_id: label}`.

    Барои сатри «харидор» дар кортҳои фармоиш (мобил):
    `label = «Ном · @username · 📞 рақам»` (танҳо мавҷудбудаҳо).
    Танҳо админ; `ids` — рӯйхати ID аз вергул (ҳадди 200).
    """
    id_list = [int(x) for x in ids.split(",") if x.strip().isdigit()][:200]
    if not id_list:
        return {}
    rows = db.scalars(select(Order).where(Order.id.in_(id_list))).all()
    out: dict[str, str] = {}
    for o in rows:
        label = telegram_service.user_label(o.user)
        if label:
            out[str(o.id)] = label
    return out


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int,
    request: Request,
    lang: str = "tj",
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Гирифтани маълумоти фармоиш — танҳо молик / админ / бо токен."""
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")
    _require_order_access(order, current_user, request)
    return _order_out(order, _lang(lang))


@router.get("/{order_id}/status")
async def order_status(
    order_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Санҷиши статус (аз DC ҳам санҷида мешавад)."""
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")
    _require_order_access(order, current_user, request)

    # Агар ҳанӯз pending бошад — аз DC санҷед
    if order.status == OrderStatus.PENDING and order.dc_invoice_id:
        if not order.dc_invoice_id.startswith("demo-"):
            st = await dc_service.get_invoice_status(order.dc_invoice_id)
            if st in ("paid", "success"):
                order.status = OrderStatus.PAID
                db.commit()
                # 🎁 Бонуси рӯзона пас аз тасдиқи DC Wallet (идемпотент)
                safe_grant_daily_bonus(order.user_id, db, order_id=order.id)
                await telegram_service.notify_order_paid(
                    order.id, order.telegram_chat_id, float(order.amount_tjs)
                )

    return {"order_id": order.id, "status": order.status}


# =====================================================================
# 🧾 ФИРИСТОДАНИ ЧЕКИ ПАРДОХТ (линк + чек — ҳамон усули бот)
# =====================================================================


@router.post("/{order_id}/receipt", response_model=OrderOut)
async def submit_receipt(
    order_id: int,
    request: Request,
    file: UploadFile | None = File(default=None),
    text: str | None = Form(default=None),
    lang: str = Form(default="tj"),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Корбар чеки пардохтро мефиристад (расм ё матн).

    Фармоиш → `checking` (чек = далел; пардохти ВОҚЕӢ санҷида мешавад —
    тасдиқ танҳо аз панели админ, талаби соҳиб: «то пул ба корти ман
    накунад»). Telegram танҳо хабар медиҳад (бе тугмаҳои [Қабул]/[Рад]).

    🛡️ Танҳо молики фармоиш / админ / соҳиби токени фармоиш.
    """
    # 🚦 Маҳдудсозӣ — аз фиристодани чекҳои такрорӣ/автоматӣ
    ratelimit.enforce(request, "receipt", 10, 600, identifier=str(order_id))

    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")
    _require_order_access(order, current_user, request)

    if order.status not in (OrderStatus.PENDING, OrderStatus.CHECKING):
        raise HTTPException(status_code=422, detail="Чек барои ин фармоиш қабул нест")

    saved_path: str | None = None

    if file is not None and file.filename:
        # Санҷиши навъи файл — фақат расм
        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
            raise HTTPException(
                status_code=422,
                detail="Файли расмӣ иҷозат дорад: jpg, png, webp, gif",
            )
        raw = await file.read()
        if len(raw) > 5 * 1024 * 1024:  # 5 MB
            raise HTTPException(status_code=422, detail="Аз 5 MB калон аст")
        if not raw:
            raise HTTPException(status_code=422, detail="Файл холӣ аст")

        # Номи беназир + нигоҳдорӣ дар uploads/receipts
        name = f"r{order.id}_{uuid.uuid4().hex[:10]}{ext}"
        os.makedirs(_RECEIPT_DIR, exist_ok=True)
        dest = os.path.join(_RECEIPT_DIR, name)
        with open(dest, "wb") as fh:
            fh.write(raw)
        saved_path = f"/uploads/receipts/{name}"

    txt = (text or "").strip()
    if not saved_path and not txt:
        raise HTTPException(
            status_code=422, detail="Чекро (расм ё матн) фиристед"
        )

    if saved_path:
        order.receipt_file = saved_path
    if txt:
        order.receipt_text = txt[:512]
    order.receipt_at = utcnow()
    # Чек = далел: фармоиш `checking` — тасдиқ танҳо пас аз пардохти
    # ВОҚЕӢ (панели админ), талаби соҳиб: «то пул ба корти ман накунад»
    order.status = OrderStatus.CHECKING
    db.commit()
    db.refresh(order)

    logger.info(
        "🧾 Чеки фармоиш #%s қабул шуд — далел, дар интизори пардохти воқеӣ",
        order.id,
    )

    # 📩 Ба Telegram-и админ: танҳо хабар (бе тугмаҳои қабул/рад)
    try:
        await telegram_service.notify_order_receipt(
            order_id=order.id,
            game=order.game.get_name("tj"),
            product=order.product.get_name("tj"),
            player_id=order.player_id or "",
            amount=float(order.amount_tjs),
            receipt_file=order.receipt_file,
            buyer=telegram_service.user_label(order.user),
        )
    except Exception:  # noqa: BLE001
        logger.exception("Огоҳиномаи Telegram ноком шуд")

    return _order_out(order, _lang(lang))
