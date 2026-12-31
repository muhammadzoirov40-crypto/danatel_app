"""Роутери Admin Panel — идора кардани фармоишҳо, бозиҳо, нархҳо."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta
from app.time import utcnow

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database import get_db
from app.models import (AuditLog,BalanceRequest,BalanceRequestStatus,BalanceTransaction,CoinTransactionKind,Game,Order,OrderStatus,Product,TopupBonusGrant,User,)
from app.schemas import (AdminCoinsGrant,AdminOrderUpdate,AdminStats,AdminTopupOut,AdminUserOut,BalanceAdjustRequest,BalanceOut,BalanceTransactionOut,BotImportReport,CoinsGrantOut,GameDetailOut,GameOut,GameUpdate,GameUpsert,OrderOut,ProductOut,ProductUpdate,ProductUpsert,TopupDecideOut,)
from app.security import require_admin
from app.routers.lookup import SLUG_SKU_PREFIXES, _fireloot
from app.services import coins, leakstudio, realtime, telegram_service, topups, wallet
from app.services.delivery import _alu, _alu_configured
from app.services.catalog_sync import _amount_of
from app.services.daily_bonus import safe_grant_daily_bonus
from app.services.provider_catalog import provider_labels

router = APIRouter(
    prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)]
)


# =====================================================================
# 📊 ОМОР
# =====================================================================
@router.get("/stats", response_model=AdminStats)
def stats(db: Session = Depends(get_db)):
    now = utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    def count(status: str) -> int:
        return db.scalar(
            select(func.count()).select_from(Order).where(Order.status == status)
        ) or 0

    revenue_total = (
        db.scalar(
            select(func.coalesce(func.sum(Order.amount_tjs), 0)).where(
                Order.status.in_([OrderStatus.PAID, OrderStatus.DELIVERED])
            )
        )
        or 0
    )
    revenue_today = (
        db.scalar(
            select(func.coalesce(func.sum(Order.amount_tjs), 0)).where(
                Order.status.in_([OrderStatus.PAID, OrderStatus.DELIVERED]),
                Order.created_at >= today_start,
            )
        )
        or 0
    )

    return AdminStats(
        orders_total=db.scalar(select(func.count()).select_from(Order)) or 0,
        orders_today=db.scalar(
            select(func.count()).select_from(Order).where(Order.created_at >= today_start)
        ) or 0,
        orders_pending=count(OrderStatus.PENDING),
        orders_paid=count(OrderStatus.PAID),
        orders_delivered=count(OrderStatus.DELIVERED),
        orders_failed=count(OrderStatus.FAILED),
        revenue_total_tjs=float(revenue_total),
        revenue_today_tjs=float(revenue_today),
        users_total=db.scalar(select(func.count()).select_from(User)) or 0,
        games_active=db.scalar(
            select(func.count()).select_from(Game).where(Game.is_active.is_(True))
        ) or 0,
    )


# =====================================================================
# 📦 ФАРМОИШҲО
# =====================================================================
@router.get("/orders", response_model=list[OrderOut])
def list_orders(
    status: str | None = None,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
):
    q = (
        select(Order)
        # 🚀 N+1 → 2 запроса: game/product грузим вместе со списком
        .options(selectinload(Order.game), selectinload(Order.product))
        .order_by(Order.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    if status:
        q = q.where(Order.status == status)
    orders = db.scalars(q).all()
    return [
        OrderOut(
            id=o.id,
            status=o.status,
            amount_tjs=o.amount_tjs,
            player_id=o.player_id,
            region=o.region or "",
            payment_method=o.payment_method,
            dc_payment_url=o.dc_payment_url,
            created_at=o.created_at,
            game_name=o.game.get_name("tj") if o.game else "",
            product_name=o.product.get_name("tj") if o.product else "",
            # 🧾 Чеки пардохти корбар (расм/матн)
            receipt_file=o.receipt_file,
            receipt_text=o.receipt_text,
        )
        for o in orders
    ]


@router.patch("/orders/{order_id}", response_model=OrderOut)
async def update_order(
    order_id: int, payload: AdminOrderUpdate, db: Session = Depends(get_db)
):
    """Тағйири статуси фармоиш (бо асоси админ)."""
    if payload.status not in OrderStatus.ALL:
        raise HTTPException(status_code=422, detail="Статус нодуруст")

    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")

    prev_status = order.status
    order.status = payload.status
    if payload.transaction_id:
        order.transaction_id = payload.transaction_id

    db.add(
        AuditLog(
            action="order_status_change",
            entity="order",
            entity_id=str(order.id),
            details=f"status -> {payload.status}",
        )
    )
    db.commit()
    db.refresh(order)

    if payload.status == OrderStatus.PAID and prev_status != OrderStatus.PAID:
        # 🎁 Бонуси рӯзона ҳангоми аввалин табдил ба "paid" (идемпотент)
        safe_grant_daily_bonus(order.user_id, db, order_id=order.id)

    if payload.status == OrderStatus.DELIVERED:
        # 🪙 Cashback барои фармоиши иҷрочуда.
        #    ТАНҲО як дафъа барои як фармоиш (идемпотентия дар хидмат),
        #    ва ҲЕҶ ГОҲ вазифаи асосиро (тағйири статус) халалдор намекунад.
        coins.grant_order_cashback(db, order=order)
        await telegram_service.notify_order_delivered(order.id, order.telegram_chat_id)

    return OrderOut(
        id=order.id,
        status=order.status,
        amount_tjs=order.amount_tjs,
        player_id=order.player_id,
        region=order.region or "",
        payment_method=order.payment_method,
        dc_payment_url=order.dc_payment_url,
        created_at=order.created_at,
        game_name=order.game.get_name("tj"),
        product_name=order.product.get_name("tj"),
    )


# =====================================================================
# 🎮 БОЗИҲО
# =====================================================================
@router.get("/games", response_model=list[GameOut])
def admin_games(db: Session = Depends(get_db)):
    games = db.scalars(
        select(Game).options(selectinload(Game.products)).order_by(Game.sort_order, Game.id)
    ).all()
    return [
        GameOut(
            id=g.id,
            slug=g.slug,
            name=g.name_tj,
            emoji=g.emoji,
            currency=g.currency_tj,
            requires_player_id=g.requires_player_id,
            player_id_label=g.player_id_label_tj,
            image_url=g.image_url,
            image_pad=g.image_pad,
            catalog_sources=provider_labels(g.products),
            # 🔴 Соҳиб 03.12.2026 — то тугмаи хомӯш/фаъол дар admin ҳолати
            #    воқеии бозиро нишон диҳад (пеш намедид, чунки майдон набуд).
            is_active=bool(g.is_active),
            products_count=len(g.products),
            regions_count=len({(p.region or "").strip() for p in g.products if (p.region or "").strip()}),
        )
        for g in games
    ]


@router.patch("/games/{slug}", response_model=GameOut)
def update_game(slug: str, payload: GameUpdate, db: Session = Depends(get_db)):
    """✏️ Соҳиб 03.12.2026 — ислоҳи бозӣ аз панели admin.

    Ҳадафи асосӣ: **`is_active=false` → бозӣ аз сайт пинҳон мешавад**
    (`/api/games` танҳо `is_active=true`-ро бар меорад), бе ҳамчори додан
    ё нобудсозии маълумот. Ҳамаи ислоҳҳо танҳо майдонҳои додашуда.
    """
    game = db.scalar(select(Game).where(Game.slug == slug))
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")

    fields = payload.model_dump(exclude_none=True)
    if not fields:
        raise HTTPException(status_code=400, detail="Ҳеҷ майдон барои ислоҳ дода нашудааст")
    for key, value in fields.items():
        setattr(game, key, value)
    db.commit()
    db.refresh(game)
    return GameOut(
        id=game.id,
        slug=game.slug,
        name=game.name_tj,
        emoji=game.emoji,
        currency=game.currency_tj,
        requires_player_id=game.requires_player_id,
        player_id_label=game.player_id_label_tj,
        image_url=game.image_url,
        image_pad=game.image_pad,
        catalog_sources=provider_labels(game.products),
        is_active=bool(game.is_active),
        products_count=len(game.products),
        regions_count=len({(p.region or "").strip() for p in game.products if (p.region or "").strip()}),
    )


@router.post("/games", response_model=GameOut)
def create_game(payload: GameUpsert, db: Session = Depends(get_db)):
    if db.scalar(select(Game).where(Game.slug == payload.slug)):
        raise HTTPException(status_code=409, detail="Чунин slug аллакай ҳаст")
    game = Game(**payload.model_dump())
    db.add(game)
    db.commit()
    db.refresh(game)
    return GameOut(
        id=game.id,
        slug=game.slug,
        name=game.name_tj,
        emoji=game.emoji,
        currency=game.currency_tj,
        requires_player_id=game.requires_player_id,
        player_id_label=game.player_id_label_tj,
        image_url=game.image_url,
        image_pad=game.image_pad,
    )


@router.get("/games/{slug}", response_model=GameDetailOut)
def admin_game_detail(slug: str, db: Session = Depends(get_db)):
    game = db.scalar(select(Game).where(Game.slug == slug))
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")
    products = [
        ProductOut(
            id=p.id,
            name=p.name_tj,
            price_tjs=p.price_tjs,
            amount=p.amount,
            is_popular=p.is_popular,
            is_active=p.is_active,
            region=p.region,
        )
        for p in sorted(game.products, key=lambda x: x.sort_order)
    ]
    return GameDetailOut(
        id=game.id,
        slug=game.slug,
        name=game.name_tj,
        emoji=game.emoji,
        currency=game.currency_tj,
        requires_player_id=game.requires_player_id,
        player_id_label=game.player_id_label_tj,
        image_url=game.image_url,
        image_pad=game.image_pad,
        products=products,
        catalog_sources=provider_labels(game.products),
        products_count=len(products),
        regions_count=len({p.region for p in products if p.region}),
    )


# =====================================================================
# 💎 НАРХҲО / МАҲСУЛОТҲО
# =====================================================================
@router.post("/products", response_model=ProductOut)
def create_product(payload: ProductUpsert, db: Session = Depends(get_db)):
    if db.get(Game, payload.game_id) is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")
    product = Product(**payload.model_dump())
    db.add(product)
    db.commit()
    db.refresh(product)
    return ProductOut(
        id=product.id,
        name=product.name_tj,
        price_tjs=product.price_tjs,
        amount=product.amount,
        is_popular=product.is_popular,
        is_active=product.is_active,
        provider=product.provider or "",
        ls_kind=product.ls_kind or "",
        sku=product.sku or "",
        cost_tjs=product.cost_tjs or 0,
    )


@router.patch("/products/{product_id}", response_model=ProductOut)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Маҳсулот ёфт нашуд")
    for key, value in payload.model_dump(exclude_none=True).items():
        setattr(product, key, value)
    db.commit()
    db.refresh(product)
    return ProductOut(
        id=product.id,
        name=product.name_tj,
        price_tjs=product.price_tjs,
        amount=product.amount,
        is_popular=product.is_popular,
        is_active=product.is_active,
        provider=product.provider or "",
        ls_kind=product.ls_kind or "",
        sku=product.sku or "",
        cost_tjs=product.cost_tjs or 0,
    )


@router.delete("/products/{product_id}")
def delete_product(product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Маҳсулот ёфт нашуд")
    db.delete(product)
    db.commit()
    return {"ok": True}


# =============================================================
# 🔥 FIRELOOT — баланс, каталоги воқеӣ, ҳамоҳангсозӣ
# =============================================================


@router.get("/fireloot/balance")
async def fireloot_balance():
    """💰 Баланси ҳисоби FireLoot — воқеӣ аз API партнёрӣ ($)."""
    if not _fireloot.configured:
        raise HTTPException(status_code=400, detail="FireLoot API танзим нашудааст")
    try:
        data = await _fireloot.balance()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502, detail=f"FireLoot дастрас нест ({exc.__class__.__name__})"
        )
    return {
        "balance": data.get("balance"),
        "currency": data.get("currency") or "USD",
        "telegram_active": bool(data.get("telegram_active")),
        "stars_balance": data.get("stars_balance"),
    }


# =============================================================
# 💠 ALU (aluu.in) — баланс
# =============================================================


@router.get("/alu/balance")
async def alu_balance():
    """💰 Баланси ҳисоби ALU (aluu.in) — воқеӣ аз API партнёрӣ."""
    if not _alu_configured():
        raise HTTPException(status_code=400, detail="ALU API танзим нашудааст")
    try:
        data = await _alu("GET", "/api/v.1/balance", timeout=30.0)
    except Exception as exc:  # noqa: BLE001
        # мисали 403 → «alu_IP_WHITELIST_REQUIRED» (IP-и сервер дар aluu.in whitelist нест)
        # мисали 401 → «Invalid API key» (калиди ALU_API_KEY дуруст нест)
        hint = ""
        low = str(exc).lower()
        if "invalid api key" in low or "api key required" in low:
            hint = " — калиди ALU_API_KEY дуруст нест, онро аз профили aluu.in нав кунед"
        elif "whitelist" in low:
            hint = " — IP-и сервер бояд дар aluu.in whitelist шуда бошад"
        raise HTTPException(
            status_code=502, detail=f"ALU дастрас нест ({exc}){hint}"
        ) from exc
    # Шакли ҷавоб: {"success":true,"data":{"wallet_balance":10.765,"currency":"USD"}}
    inner = data.get("data") if isinstance(data.get("data"), dict) else data
    bal = inner.get("wallet_balance", inner.get("balance"))
    return {
        "balance": bal,
        "currency": inner.get("currency") or "USD",
    }


@router.get("/fireloot/catalog")
async def fireloot_catalog(db: Session = Depends(get_db)):
    """📚 Каталоги воқеии FireLoot + нархи шумо (пайваст аз рӯи sku)."""
    if not _fireloot.configured:
        raise HTTPException(status_code=400, detail="FireLoot API танзим нашудааст")
    try:
        items = await _fireloot.products()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502, detail=f"FireLoot дастрас нест ({exc.__class__.__name__})"
        )
    mine = {p.sku: p for p in db.scalars(select(Product).where(Product.sku != ""))}
    rows = []
    for it in items:
        sku = str(it.get("sku") or "")
        slug = next(
            (s for s, prefixes in SLUG_SKU_PREFIXES.items() if sku.startswith(prefixes)),
            "",
        )
        try:
            usd = float(it.get("price") or 0)
        except (TypeError, ValueError):
            usd = 0.0
        p = mine.get(sku)
        tjs = float(p.price_tjs) if p is not None and p.price_tjs is not None else None
        rows.append({
            "sku": sku,
            "name": str(it.get("name") or ""),
            "category": str(it.get("category") or ""),
            "region": str(it.get("region") or ""),
            "game": slug,
            "usd": usd,
            "tjs": tjs,
            "rate": round(tjs / usd, 2) if (tjs and usd) else None,
        })
    rows.sort(key=lambda r: (r["game"], r["region"], r["category"], r["usd"]))
    return {
        "items": rows,
        "total": len(rows),
        "matched": sum(1 for r in rows if r["tjs"] is not None),
        "manual": db.scalar(
            select(func.count()).select_from(Product).where(Product.sku == "")
        )
        or 0,
    }


@router.post("/fireloot/sync")
async def fireloot_sync(db: Session = Depends(get_db)):
    """🔄 Ҳамоҳангсозии фаврӣ: минтақаҳои нав аз каталог сохта мешавад."""
    from app.services.catalog_sync import sync_catalog

    return await sync_catalog(db)


# =====================================================================
# 🎯 LEAK STUDIO BD — бастаҳои воқеӣ (нархи BDT) барои эҷоди маҳсулот
# =====================================================================
@router.get("/leakstudio/packages")
async def leakstudio_packages():
    """📦 Рӯйхати бастаҳои Leak Studio (нархи воқеӣ дар BDT).

    Ҳар навъ алоҳида: як хато (масалан 522) барои боқимонда халал
    намерасонад → `errors: {kind: code}`. Дархостҳо: 5 (лимит 20/дақиқа/IP).
    """
    if not leakstudio.configured():
        raise HTTPException(status_code=400, detail="LEAKSTUDIO_API_KEY нест")
    # 🚀 Дархостҳо ба як вақт (gather) → 5 × ~0.5s ба ~0.6s (на 2.7s)
    results = await asyncio.gather(
        *(leakstudio.packages(kind) for kind in leakstudio.KINDS),
        return_exceptions=True,
    )
    packages: dict[str, list] = {}
    errors: dict[str, str] = {}
    for kind, res in zip(leakstudio.KINDS, results):
        if isinstance(res, leakstudio.LSError):
            errors[kind] = res.code  # як хато (масалан 522) боқимондаро намекушад
        elif isinstance(res, BaseException):
            errors[kind] = type(res).__name__
        else:
            packages[kind] = res
    out: dict[str, object] = {"configured": True, "packages": packages}
    if errors:
        out["errors"] = errors
    return out


# =====================================================================
# 💳 ДАРХОСТҲОИ ПУР КАРДАНИ БАЛАНС (чек → қабул / рад)
# =====================================================================


@router.get("/balance-requests", response_model=list[AdminTopupOut])
def list_topup_requests(
    status: str | None = None,
    limit: int = 200,
    db: Session = Depends(get_db),
):
    """💳 Дархостҳои пур кардан (бинандаи админ + навсозии худкор)."""
    q = (
        select(BalanceRequest)
        .order_by(BalanceRequest.id.desc())
        .limit(max(1, min(limit, 500)))
    )
    if status:
        q = q.where(BalanceRequest.status == status)
    rows = list(db.scalars(q).all())

    uids = {r.user_id for r in rows if r.user_id is not None}
    users: dict[int, User] = {}
    if uids:
        users = {
            u.id: u for u in db.scalars(select(User).where(User.id.in_(uids))).all()
        }

    out: list[AdminTopupOut] = []
    for r in rows:
        u = users.get(r.user_id) if r.user_id else None
        out.append(
            AdminTopupOut(
                id=r.id,
                amount_tjs=r.amount_tjs,
                status=r.status,
                receipt_file=r.receipt_file,
                receipt_deadline=r.receipt_deadline,
                dc_ref=r.dc_ref,
                dc_payment_url=r.dc_payment_url,
                created_at=r.created_at,
                decided_at=r.decided_at,
                user_id=r.user_id,
                user_phone=u.phone if u else None,
                user_name=(u.full_name or u.username) if u else None,
            )
        )
    return out


@router.post("/balance-requests/{request_id}/approve", response_model=TopupDecideOut)
def approve_topup_request(
    request_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """✅ Қабул → баланс + маблағ (як transaction + audit + email)."""
    try:
        req, _user = topups.approve_topup(
            db, request_id, admin_user_id=admin.id, via="web"
        )
    except topups.TopupError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc
    except wallet.WalletError as exc:
        raise HTTPException(
            status_code=getattr(exc, "status", 400), detail=str(exc)
        ) from exc
    return TopupDecideOut(id=req.id, status=req.status)


@router.post("/balance-requests/{request_id}/reject", response_model=TopupDecideOut)
def reject_topup_request(
    request_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """❌ Рад → баланс тағйир намеёбад."""
    try:
        req = topups.reject_topup(
            db, request_id, admin_user_id=admin.id, via="web"
        )
    except topups.TopupError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc
    return TopupDecideOut(id=req.id, status=req.status)


@router.post("/balance-requests/{request_id}/revert", response_model=TopupDecideOut)
def revert_topup_request(
    request_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """🔄 Возвратка → баланс − маблағ, ҳолат: reverted.

    Аз ҷониби админ (веб ё Telegram) — ҳамеша иҷро мешавад,
    баланс манфӣ ҳам мешавад; такрорӣ → 409.
    """
    try:
        req, _user = topups.revert_topup(
            db, request_id, admin_user_id=admin.id, via="web"
        )
    except topups.TopupError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc
    except wallet.WalletError as exc:
        raise HTTPException(
            status_code=getattr(exc, "status", 400), detail=str(exc)
        ) from exc
    return TopupDecideOut(id=req.id, status=req.status)


# =====================================================================
# 💰 ИДОРАКУНИИ БАЛАНСИ КОРБАРОН (танҳо Admin)
# =====================================================================


@router.get("/users", response_model=list[AdminUserOut])
def list_users(db: Session = Depends(get_db)):
    """
    📋 Рӯйхати корбарон бо баланси ҷорӣ.

    Барои ҳар як корбар: телефон, ном, баланс, шумораи фармоишҳо.
    """
    orders_count = (
        select(Order.user_id, func.count(Order.id).label("cnt"))
        .group_by(Order.user_id)
        .subquery()
    )

    # 🎁 Ҷамъи бонусҳои пур кардани ҳар корбар (только credited)
    bonus_sum = (
        select(
            TopupBonusGrant.user_id,
            func.coalesce(func.sum(TopupBonusGrant.bonus_amount), 0).label("bonus"),
        )
        .where(TopupBonusGrant.status == "credited")
        .group_by(TopupBonusGrant.user_id)
        .subquery()
    )

    rows = db.execute(
        select(
            User,
            func.coalesce(orders_count.c.cnt, 0),
            func.coalesce(bonus_sum.c.bonus, 0),
        )
        .outerjoin(orders_count, orders_count.c.user_id == User.id)
        .outerjoin(bonus_sum, bonus_sum.c.user_id == User.id)
        .order_by(User.id.desc())
    ).all()

    return [
        AdminUserOut(
            id=u.id,
            phone=u.phone,
            username=u.username,
            full_name=u.full_name,
            language=u.language,
            is_admin=u.is_admin,
            balance=u.balance or 0,
            orders_count=int(cnt or 0),
            total_bonus=bonus or 0,
            created_at=u.created_at,
        )
        for u, cnt, bonus in rows
    ]


@router.post("/users/{user_id}/balance", response_model=AdminUserOut)
def add_balance(
    user_id: int,
    payload: BalanceAdjustRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    ➕ Ба баланси корбар маблағ илова кардан.

    Мисол: Admin ба User 50 сомонӣ медиҳад → баланс +50 сомонӣ.
    Ҳамаи тағйирот дар як transaction сабт мешавад (таърих + баланс).
    """
    # Агар дархост бо path user_id номувофиқ бошад — аз body истифода мебарем
    target_id = payload.user_id or user_id

    try:
        user, entry = wallet.credit_balance(
            db,
            user_id=target_id,
            amount=payload.amount,
            reason=payload.reason,
            admin_id=admin.id,
        )
    except wallet.UserNotFound as exc:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд") from exc
    except wallet.InvalidAmount as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    # 📜 Сабти audit-log
    db.add(
        AuditLog(
            admin_id=admin.id,
            action="balance_credit",
            entity="user",
            entity_id=str(user.id),
            details=f"+{payload.amount} TJS | {payload.reason or '-'}",
        )
    )
    db.commit()

    # 📡 Тағйири баланс → ҳамаи админҳо (зинда)
    try:
        realtime.publish_admin(
            db,
            event="balance_changed",
            data={"user_id": user.id, "balance": float(user.balance), "delta": float(payload.amount)},
        )
    except Exception:  # noqa: BLE001
        pass

    # 📧 Email notification (async-safe, won't block response)
    if user.email:
        try:
            from app.services.email_service import send_balance_topup_email
            send_balance_topup_email(
                to_email=user.email,
                user_id=user.id,
                amount_added=float(payload.amount),
                new_balance=float(user.balance),
                date_str=utcnow().strftime("%Y-%m-%d %H:%M"),
            )
        except Exception:
            pass  # Email failure won't block balance credit

    # 📩 Огоҳиномаи EMAIL барои админ — бо тафсилоти маблағ
    #    (корбари ҳадаф + маблағ + баланси нав + сабаб + кӣ илова кард).
    #    ADMIN_EMAIL ё SMTP холӣ → хомӯш; хатогӣ ҷавобро бозмедорад.
    if settings.ADMIN_EMAIL:
        try:
            from app.services.email_service import send_balance_admin_email
            send_balance_admin_email(
                to_email=settings.ADMIN_EMAIL,
                user_id=user.id,
                user_label=user.full_name or user.username or user.phone or f"#{user.id}",
                amount=float(payload.amount),
                new_balance=float(user.balance),
                reason=payload.reason or "",
                admin_label=f"#{admin.id}"
                + (f" {admin.full_name or admin.username}" if (admin.full_name or admin.username) else ""),
                date_str=utcnow().strftime("%Y-%m-%d %H:%M"),
            )
        except Exception:
            pass  # Email failure won't block balance credit

    orders_count = db.scalar(
        select(func.count(Order.id)).where(Order.user_id == user.id)
    ) or 0

    return AdminUserOut(
        id=user.id,
        phone=user.phone,
        username=user.username,
        full_name=user.full_name,
        language=user.language,
        is_admin=user.is_admin,
        balance=user.balance,
        orders_count=orders_count,
        created_at=user.created_at,
    )


@router.post("/users/{user_id}/balance/deduct", response_model=AdminUserOut)
def deduct_balance(
    user_id: int,
    payload: BalanceAdjustRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    ➖ Аз баланси корбар маблағ буриш.

    Мисол: Admin 50 сомонӣ бурад → баланс −50 сомонӣ.

    Қоидаи соҳиб (27.10.2026): буриш ҲЕША иҷро мешавад — агар баланс
    нокифоя бошад, баланс манфӣ мешавад (монанди возвраткаи админ).
    Ҳамаи тағйирот дар як transaction бо сабти таърих сабт мешавад.
    """
    # Агар дархост бо path user_id номувофиқ бошад — аз body истифода мебарем
    target_id = payload.user_id or user_id

    try:
        user, _entry = wallet.debit_balance(
            db,
            user_id=target_id,
            amount=payload.amount,
            reason=payload.reason or "Буриши дастӣ аз ҷониби админ",
            admin_id=admin.id,
            allow_negative=True,
        )
    except wallet.UserNotFound as exc:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд") from exc
    except wallet.InvalidAmount as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except wallet.WalletError as exc:
        raise HTTPException(
            status_code=getattr(exc, "status", 400), detail=str(exc)
        ) from exc

    # 📜 Сабти audit-log
    db.add(
        AuditLog(
            admin_id=admin.id,
            action="balance_debit",
            entity="user",
            entity_id=str(user.id),
            details=f"-{payload.amount} TJS | {payload.reason or '-'}",
        )
    )
    db.commit()

    # 📡 Тағйири баланс → ҳамаи админҳо (зинда)
    try:
        realtime.publish_admin(
            db,
            event="balance_changed",
            data={"user_id": user.id, "balance": float(user.balance), "delta": -float(payload.amount)},
        )
    except Exception:  # noqa: BLE001
        pass

    orders_count = db.scalar(
        select(func.count(Order.id)).where(Order.user_id == user.id)
    ) or 0

    return AdminUserOut(
        id=user.id,
        phone=user.phone,
        username=user.username,
        full_name=user.full_name,
        language=user.language,
        is_admin=user.is_admin,
        balance=user.balance,
        orders_count=orders_count,
        created_at=user.created_at,
    )


# =====================================================================
# 🪙 ТАНГАҲО (PERS COINS) — иловакунии админ
# =====================================================================
@router.post("/users/{user_id}/coins", response_model=CoinsGrantOut)
def add_coins_admin(
    user_id: int,
    payload: AdminCoinsGrant,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """
    ➕ Ба тангаҳои корбар илова кардан.

    Мисол: админ ба муштарӣ 100 танга медиҳад.
    Ҳамаи тағйирот дар як transaction сабт мешавад (таърих + баланс).
    """
    target_id = payload.user_id or user_id

    try:
        user, _entry = coins.add_coins(
            db,
            user_id=target_id,
            amount=payload.amount,
            kind=CoinTransactionKind.ADMIN_GRANT,
            reason=payload.reason or "Иловакунии танга аз ҷониби Admin",
        )
    except coins.CoinsError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from exc

    db.add(
        AuditLog(
            admin_id=admin.id,
            action="coins_grant",
            entity="user",
            entity_id=str(user.id),
            details=f"+{payload.amount} танга | {payload.reason or '-'}",
        )
    )
    db.commit()

    return CoinsGrantOut(
        user_id=user.id,
        coins=int(user.coins or 0),
        granted=payload.amount,
    )


@router.get("/users/{user_id}/transactions", response_model=list[BalanceTransactionOut])
def user_transactions(user_id: int, db: Session = Depends(get_db)):
    """
    📜 Таърихи ҳамаи тағйироти баланси корбар.

    Ҳар як сатр: User, маблағ, сана, Admin, сабаб.
    """
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд")

    rows = db.execute(
        select(BalanceTransaction, User.full_name)
        .outerjoin(User, User.id == BalanceTransaction.admin_id)
        .where(BalanceTransaction.user_id == user_id)
        .order_by(BalanceTransaction.id.desc())
        .limit(200)
    ).all()

    return [
        BalanceTransactionOut(
            id=t.id,
            user_id=t.user_id,
            admin_id=t.admin_id,
            kind=t.kind,
            amount=t.amount,
            balance_after=t.balance_after,
            reason=t.reason,
            order_id=t.order_id,
            created_at=t.created_at,
            admin_name=admin_name,
        )
        for t, admin_name in rows
    ]


@router.get("/me/balance", response_model=BalanceOut)
def my_balance(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    """💰 Баланси ҷории худи Admin (санҷишӣ)."""
    return BalanceOut(user_id=admin.id, balance=admin.balance or 0)


# =====================================================================
# 🔄 ИМПОРТИ МАЪЛОМОТ АЗ БОТИ TELEGRAM (фақат маълумот, не робот)
# =====================================================================


@router.post("/import-bot", response_model=BotImportReport)
def import_from_bot(db: Session = Depends(get_db)):
    """
    🔄 Нусхабардории маълумот аз боти Telegram ба сайти мо.

    1) Нархҳо   bot.products → site.products
    2) Корбарон bot.users     → site.users  (+ балансҳо + таърих)
    3) Фармоишҳо bot.orders   → site.orders

    ⚠️ Токени робот истифода НАМЕШАВAD — танҳо DB хонда мешавад.
    Idempotent: бори дуюм такрорӣ намесозад.
    """
    from app.services.bot_import import import_bot_data

    try:
        report = import_bot_data(db)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Хатои импорт: {exc}") from exc

    if not report.get("ok"):
        raise HTTPException(status_code=400, detail=report.get("error") or "Импорт ноком")
    return BotImportReport(**report)
