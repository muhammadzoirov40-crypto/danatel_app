# -*- coding: utf-8 -*-
"""
➕ АДМИН-ИЛОВАҲО (талаби соҳиб, 06.11.2026) — БЕ тағйири admin.py:
  · GET /api/admin/games/{slug}/full  — Нархҳо бо sku + нархи харид (cost_tjs)
  · GET /api/admin/orders/{id}/detail — Кодҳои МАХФИЯШИ фармоиш (ник, fl_ref,
      транзаксия, ҳисоби DC, миқдор, забон, санаҳо)
  · GET /api/admin/stats/profit       — ФОИДА = даромад − нархи харид
      (танҳо аз фармоишҳои маҳсулотҳои бо cost_tjs > 0; боқимонда ҳисоб
       намешавад — 0 = ворид нашудааст, на «фоидаи баробар»)
  · GET /api/admin/users/secrets      — Кодҳои даъват + вазъияти пароли
      ҳар корбар (парол АСЛӢ дидан номумкин — Argon2id ҳосс; танҳо ҳаст/нест)
  · DELETE /api/admin/users/{id}      — Нест кардани корбар: фармоишҳо
      МЕМОНАНД (FK SET NULL → даромад/фоида вайрон намешавад); тарихи
      баланс/танга/назар/чеҳра аз рӯи FK-ҳои CASCADE нест мешавад
  · PUT /api/admin/users/{id}/password — Иваз/нсб кардани пароли корбар:
      пароли АСЛӢ бозхонидан номумкин (Argon2id яктарафа) → админ пароли
      нав мегузорад ва онро худаш медонад; сеансҳои кӯҳна бекор мешаванд

⚠️ admin.py ҳамчун файл ҳифз аст (кори агенти дигар) — ҳамаи тафсилот
   дар ин фоидаи нав аст.
"""
from __future__ import annotations

from datetime import datetime, timedelta
from app.time import utcnow
from decimal import ROUND_HALF_UP, Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import delete as sa_delete, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Game, Order, OrderStatus, Product, User
from app.routers.auth import _weak_password  # ҳамон сиёсати пароли қайд
from app.schemas import GameOut
from app.security import bump_token_version, hash_password, require_admin
from app.ratelimit import enforce
from app.services import coins, regions as region_settings
from app.services.delivery import _alu, _alu_configured

router = APIRouter(
    prefix="/api/admin",
    tags=["admin-extra"],
    dependencies=[Depends(require_admin)],
)


# =====================================================================
# 📚 НАРХҲО: маҳсулоти комил (sku + нархи харид)
# =====================================================================


class RegionToggle(BaseModel):
    game: str = "free-fire"
    region: str
    enabled: bool


@router.get("/regions/games")
def admin_region_games(db: Session = Depends(get_db)):
    """♻️ Ҳамаи бозиҳои ФАЪОЛ барои dropdown-и админ.
    Соҳиб 05.12.2026: қаблан танҳо 8 (SLUG_SKU_PREFIXES) буд → ҳамаи 165."""
    games = (
        db.query(Game)
        .filter(Game.is_active)
        .order_by(Game.sort_order, Game.slug)
        .all()
    )
    return [{"slug": g.slug, "name": g.name_tj or g.slug} for g in games]


class GroupToggle(BaseModel):
    game: str = "free-fire"
    group: str
    enabled: bool


class ProductVisibilityToggle(BaseModel):
    game: str = "free-fire"
    product_id: int
    enabled: bool


@router.get("/products-visibility")
def admin_products_visibility(game: str = "free-fire", db: Session = Depends(get_db)):
    """📦 Ҳар маҳсулот алоҳида: дастрас/нест (соҳиб 21.11.2026)."""
    from app.services.regions import disabled_products
    g = db.query(Game).filter(Game.slug == game).first()
    if not g:
        return {"game": game, "products": []}
    off = disabled_products(game)
    return {
        "game": game,
        "products": [
            {"id": p.id, "name": p.name_tj or p.name_ru or p.name_en or str(p.id),
             "enabled": p.id not in off}
            for p in db.query(Product).filter(Product.game_id == g.id).order_by(Product.id).all()
        ],
    }


@router.post("/products-visibility")
def admin_set_product_visibility(body: ProductVisibilityToggle):
    from app.services.regions import set_product_enabled
    set_product_enabled(body.game, body.product_id, body.enabled)
    return {"ok": True, "product_id": body.product_id, "enabled": body.enabled}


@router.get("/groups")
def admin_groups(game: str = "free-fire"):
    """📦 Гурӯҳҳои маҳсулот + ҳолати фаъол/хомӯш."""
    from app.services.regions import GROUPS, disabled_groups
    off = disabled_groups(game)
    return {
        "game": game,
        "groups": [{"name": g, "enabled": g not in off} for g in GROUPS],
    }


@router.post("/groups")
def admin_set_group(body: GroupToggle):
    from app.services.regions import set_group_enabled
    set_group_enabled(body.game, body.group, body.enabled)
    return {"ok": True, "game": body.game, "group": body.group,
            "enabled": body.enabled}


@router.get("/regions")
async def admin_regions(game: str = "free-fire"):
    """🌍 Минтақаҳои воқеӣ + ҳолати фаъол/хомӯш (itan az admin panel)."""
    from app.routers.lookup import regions_for_slug
    current = await regions_for_slug(game)
    off = region_settings.disabled(game)
    all_regions = list(dict.fromkeys([*current, *region_settings.custom(game), *sorted(off)]))
    return {
        "game": game,
        "regions": [
            {"name": r, "enabled": r not in off, "custom": r in region_settings.custom(game)}
            for r in all_regions
        ],
    }


@router.post("/regions")
async def admin_set_region(body: RegionToggle):
    """Хомӯш/фаъол кардани минтақа (дарҳол барои ҳамаи харидорон)."""
    region_settings.set_enabled(body.game, body.region, body.enabled)
    return {"ok": True, "game": body.game, "region": body.region.upper(),
            "enabled": body.enabled}


class RegionManage(BaseModel):
    game: str = "free-fire"
    action: str
    region: str
    new_region: str | None = None


@router.post("/regions/manage")
def admin_manage_region(body: RegionManage):
    """Илова ё тағйири номи минтақаи дастӣ.

    Минтақаҳои провайдерро тағйир додан манъ аст; танҳо қиматҳои custom
    идора мешаванд, то пайванди маҳсулот ва маълумоти провайдер бетағйир монад.
    """
    action = body.action.strip().lower()
    try:
        if action == "add":
            result = region_settings.add_custom(body.game, body.region)
        elif action == "rename":
            result = region_settings.rename_custom(body.game, body.region, body.new_region or "")
        else:
            raise HTTPException(status_code=422, detail="action must be add or rename")
    except KeyError:
        raise HTTPException(status_code=404, detail="custom region not found")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    return {"ok": True, "game": body.game, "region": result}


class ProductFullOut(BaseModel):
    id: int
    name: str
    price_tjs: Decimal
    amount: int
    is_popular: bool = False
    is_active: bool = True
    region: str = ""
    # 🔥 sku дар каталоги FireLoot ($ барои намоиш)
    sku: str = ""
    # 💲 Нархи харид (TJS) — барои фоида ва %-и «аз харид»
    cost_tjs: Decimal = Decimal("0")
    # 👥 Шумораи харидорон — ЯК запрос бо GROUP BY (бе N+1)
    buyers_count: int = 0
    provider: str = ""
    ls_kind: str = ""


class GameFullOut(GameOut):
    products: list[ProductFullOut] = []
    regions: list[str] = []


@router.get("/games/{slug}/full", response_model=GameFullOut)
def admin_game_full(slug: str, db: Session = Depends(get_db)):
    """Нархҳои комил: ҳамон GameDetail + sku + cost_tjs (admin.py дахл надорад)."""
    game = db.scalar(select(Game).where(Game.slug == slug))
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")
    # 👥 ЯК запрос: шумораи харидорон барои ҳамаи маҳсулоти ин бозӣ
    counts = {
        row[0]: int(row[1])
        for row in db.execute(
            select(Order.product_id, func.count(Order.id))
            .where(Order.game_id == game.id)
            .group_by(Order.product_id)
        ).all()
    }
    products = [
        ProductFullOut(
            id=p.id,
            name=p.name_tj,
            price_tjs=p.price_tjs,
            amount=p.amount,
            is_popular=p.is_popular,
            is_active=p.is_active,
            region=p.region or "",
            sku=p.sku or "",
            cost_tjs=Decimal(str(p.cost_tjs or 0)),
            buyers_count=counts.get(p.id, 0),
            provider=p.provider or "",
            ls_kind=p.ls_kind or "",
        )
        for p in sorted(game.products, key=lambda x: x.sort_order)
    ]
    return GameFullOut(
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
        products_count=len(products),
        regions_count=len({p.region for p in products if p.region}),
        regions=sorted({p.region for p in products if p.region}),
    )


# =====================================================================
# 🔍 КОДҲОИ МАХФИЯШИ ФАРМОИШ
# =====================================================================


class OrderDetailOut(BaseModel):
    id: int
    player_nickname: str | None = None
    quantity: int = 1
    # 🔥 Истиноди иҷрои FireLoot: '' | 'WIP' | 'ref:<id>' | 'ERR:<code>'
    fl_ref: str = ""
    transaction_id: str | None = None
    dc_invoice_id: str | None = None
    language: str = "tj"
    payment_method: str = ""
    created_at: datetime | None = None
    updated_at: datetime | None = None


@router.get("/orders/{order_id}/detail", response_model=OrderDetailOut)
def order_detail(order_id: int, db: Session = Depends(get_db)):
    o = db.get(Order, order_id)
    if o is None:
        raise HTTPException(status_code=404, detail="Фармоиш ёфт нашуд")
    return OrderDetailOut(
        id=o.id,
        player_nickname=o.player_nickname,
        quantity=o.quantity or 1,
        fl_ref=o.fl_ref or "",
        transaction_id=o.transaction_id,
        dc_invoice_id=o.dc_invoice_id,
        language=o.language or "",
        payment_method=o.payment_method or "",
        created_at=o.created_at,
        updated_at=o.updated_at,
    )


# =====================================================================
# 💲 ФОИДА = даромад − нархи харид
# =====================================================================


class ProfitOut(BaseModel):
    profit_total_tjs: float = 0.0
    profit_today_tjs: float = 0.0
    # Даромади танҳо аз маҳсулотҳои бо нархи харид (асоси ҳисоб)
    revenue_costed_tjs: float = 0.0
    costed_orders: int = 0
    # Даромади маҳсулотҳои БЕ нархи харид — барои таъкиди «ворид кунед»
    uncosted_revenue_tjs: float = 0.0
    # Чанд маҳсулот аллакай нархи харид дорад
    costed_products: int = 0


@router.get("/stats/profit", response_model=ProfitOut)
def stats_profit(db: Session = Depends(get_db)):
    now = utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    paid = [OrderStatus.PAID, OrderStatus.DELIVERED]

    def _totals(extra=None):  # noqa: ANN001
        q = (
            select(
                func.coalesce(func.sum(Order.amount_tjs), 0),
                func.coalesce(
                    func.sum(
                        func.coalesce(Product.cost_tjs, 0)
                        * func.coalesce(Order.quantity, 1)
                    ),
                    0,
                ),
                func.count(),
            )
            .select_from(Order)
            .join(Product, Product.id == Order.product_id)
            .where(Order.status.in_(paid), Product.cost_tjs > 0)
        )
        if extra is not None:
            q = q.where(extra)
        return db.execute(q).one()

    rev, cost, cnt = _totals()
    rev_t, cost_t, _ = _totals(Order.created_at >= today_start)

    uncosted = (
        db.execute(
            select(func.coalesce(func.sum(Order.amount_tjs), 0))
            .select_from(Order)
            .join(Product, Product.id == Order.product_id)
            .where(
                Order.status.in_(paid),
                (Product.cost_tjs == 0) | (Product.cost_tjs.is_(None)),
            )
        ).scalar()
        or 0
    )
    costed_products = (
        db.scalar(
            select(func.count()).select_from(Product).where(Product.cost_tjs > 0)
        )
        or 0
    )

    return ProfitOut(
        profit_total_tjs=float(rev) - float(cost),
        profit_today_tjs=float(rev_t) - float(cost_t),
        revenue_costed_tjs=float(rev),
        costed_orders=int(cnt),
        uncosted_revenue_tjs=float(uncosted),
        costed_products=int(costed_products),
    )


# =====================================================================
# 💠 ALU (aluu.in) — ФОИДА/ЗАРАР + Нархи зинда ($) + курси доллар
# =====================================================================


@router.get("/alu/summary")
def alu_summary(db: Session = Depends(get_db)):
    """📊 Ҳисоби фоида/зарари ҳамаи бозиҳои ALU (аз DB).
    Пеш аз fill-alu-costs → cost=0 → фоида баробари фурӯш мешавад
    (synced_games=0 нишон медиҳад ки ҳанӯз пур нашудааст)."""
    rows = db.execute(
        select(
            Game.slug,
            Game.name_tj,
            func.count(Product.id),
            func.coalesce(func.sum(Product.price_tjs), 0),
            func.coalesce(func.sum(Product.cost_tjs), 0),
        )
        .join(Game, Game.id == Product.game_id)
        .where(Product.provider == "aluu", Product.is_active)
        .group_by(Game.slug, Game.name_tj)
    ).all()

    games: list[dict] = []
    t_sell = t_cost = 0.0
    synced = 0
    for slug, name, n, sell, cost in rows:
        s = float(sell or 0)
        c = float(cost or 0)
        profit = s - c
        t_sell += s
        t_cost += c
        if c > 0:
            synced += 1
        games.append(
            {
                "slug": slug,
                "name": name or slug,
                "products": int(n),
                "sell_tjs": round(s, 2),
                "cost_tjs": round(c, 2),
                "profit_tjs": round(profit, 2),
                "margin": round(profit / s * 100, 1) if s > 0 else 0.0,
            }
        )
    # 🔴 Зарардорҳо аввал → ФОИДАКОН
    games.sort(key=lambda g: g["profit_tjs"])

    t_profit = t_sell - t_cost
    return {
        "games": games,
        "totals": {
            "games": len(games),
            "products": sum(g["products"] for g in games),
            "sell_tjs": round(t_sell, 2),
            "cost_tjs": round(t_cost, 2),
            "profit_tjs": round(t_profit, 2),
            "margin": round(t_profit / t_sell * 100, 1) if t_sell > 0 else 0.0,
        },
        "synced_games": synced,
    }


@router.get("/alu/prices")
async def alu_prices(
    game: str = Query(..., min_length=1, max_length=64, description="slug-и бозӣ"),
    rate: float = Query(11, gt=0, le=10000, description="Курси USD → TJS"),
    db: Session = Depends(get_db),
):
    """💰 Нархи ЗИНДАИ ALU ($) барои як бозӣ + фоида/зарар (вақти воқеӣ).
    Асос: GET /api/store/products/{game} (РОЙГОН, бе quota) + мо (price_tjs)."""
    if not _alu_configured():
        raise HTTPException(status_code=400, detail="ALU API танзим нашудааст")
    try:
        data = await _alu("GET", f"/api/v.1/products/{game}", timeout=25.0)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"ALU дастрас нест ({exc})")

    # маҳсулоти мо (provider=aluu) барои ин бозӣ — аз рӯи sku
    mine = {
        (p.sku or ""): p
        for p in db.scalars(
            select(Product)
            .join(Game, Game.id == Product.game_id)
            .where(
                Game.slug == game, Product.provider == "aluu", Product.is_active
            )
        ).all()
    }

    rows: list[dict] = []
    seen: set[str] = set()
    for it in data.get("data") or []:
        if not isinstance(it, dict):
            continue
        denom = str(it.get("Pack") or it.get("providerDenom") or "")
        if not denom:
            continue
        seen.add(denom)
        pr = mine.get(denom)
        alu_usd = float(it.get("price") or 0)
        cost = round(alu_usd * rate, 2)
        price = float(pr.price_tjs or 0) if pr else 0.0
        profit = round(price - cost, 2)
        rows.append(
            {
                "sku": denom,
                "name": (pr.name_tj if pr else None) or str(it.get("name") or denom),
                "in_shop": pr is not None,
                "price_tjs": price,
                "alu_usd": alu_usd,
                "cost_tjs": cost,
                "profit_tjs": profit,
                "margin": round(profit / price * 100, 1) if price > 0 else 0.0,
                "stock": str(it.get("stockStatus") or ""),
            }
        )

    # маҳсулоти мо, ки дар ALU нест → фурӯхта намешавад (зарар/хатар)
    for sku, pr in mine.items():
        if sku in seen:
            continue
        rows.append(
            {
                "sku": sku,
                "name": pr.name_tj or sku,
                "in_shop": True,
                "price_tjs": float(pr.price_tjs or 0),
                "alu_usd": None,
                "cost_tjs": None,
                "profit_tjs": None,
                "margin": None,
                "stock": "not_in_alu",
            }
        )

    # фоида аз баланд → пасти; бе нархи ALU → охир
    rows.sort(
        key=lambda r: (
            r["profit_tjs"] is None,
            -(r["profit_tjs"] or 0),
        )
    )
    sell = sum(r["price_tjs"] for r in rows if r["in_shop"])
    cost = sum(r["cost_tjs"] or 0 for r in rows)
    return {
        "game": game,
        "rate": rate,
        "currency": "USD",
        "rows": rows,
        "totals": {
            "sell_tjs": round(sell, 2),
            "cost_tjs": round(cost, 2),
            "profit_tjs": round(sell - cost, 2),
            "margin": round((sell - cost) / sell * 100, 1) if sell else 0.0,
        },
    }


# =====================================================================
# 📊 ОМОР — давра (Имрӯз | Ҳафта | Моҳ | Ҳама) + чарт (талаби соҳиб 05.12.2026)
# =====================================================================

_STATS_PERIODS = ("today", "week", "month", "all")
_PAID_STATUSES = (OrderStatus.PAID, OrderStatus.DELIVERED)


class DailyPoint(BaseModel):
    """Нуқтаи чарт: «14:00» (имрӯз) ё «05.12» (рӯз)."""

    label: str
    revenue_tjs: float = 0.0
    cost_tjs: float = 0.0
    profit_tjs: float = 0.0
    orders: int = 0


class StatsOverview(BaseModel):
    period: str
    profit_tjs: float = 0.0
    revenue_tjs: float = 0.0
    cost_tjs: float = 0.0
    orders: int = 0  # ҲАМАИ фармоишҳои давра
    paid_orders: int = 0  # пардохтшуда/расондашуда (асоси ҳисоби пул)
    new_users: int = 0
    # ⚠️ ТАҚСИМ БЕ 0: 0 фармоиш → 0 (на ZeroDivisionError)
    avg_profit_per_order_tjs: float = 0.0
    # 💡 Даромади БЕ нархи харид → фоида БОЛОИБАРӢ мешавад (огоҳинома)
    uncosted_revenue_tjs: float = 0.0
    granularity: str = "day"  # "hour" | "day"
    daily: list[DailyPoint] = []


def _period_start(period: str, now: datetime) -> datetime | None:
    """Оғози давра ДАР САРҲАИ РӮЗ (мутобиқати пул + чарт). None = Ҳама."""
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "today":
        return day0
    if period == "week":
        return day0 - timedelta(days=6)  # 7 рӯзи тақвимӣ бо имрӯз
    if period == "month":
        return day0 - timedelta(days=29)  # 30 рӯзи тақвимӣ бо имрӯз
    return None


def _q(value: Decimal) -> float:
    """Decimal → 0.01 (HALF_UP). Ҳеҷ гоҳ float дар ҳисоб истифода намешавад."""
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _avg_per_order(profit: Decimal, paid_cnt: int) -> Decimal:
    """Фоидаи 1 фармоиш. ⚠️ ТАҚСИМ БЕ 0: 0 фармоиш → 0 (на ZeroDivisionError)."""
    if paid_cnt <= 0:
        return Decimal("0")
    return profit / Decimal(paid_cnt)


def _build_chart(
    db: Session,
    chart_start: datetime | None,
    now: datetime,
    granularity: str,
    money_rows: list,
) -> list[DailyPoint]:
    """Чарт: сатрҳои холӣ + пур аз маълумот.
    ✅ Ҳисоб дар Python → SQLite (тест) ва PostgreSQL (прод) як хел кор мекунад."""
    keys: list[str] = []
    if granularity == "hour":
        base = chart_start or now.replace(hour=0, minute=0, second=0, microsecond=0)
        for h in range(0, now.hour + 1):
            keys.append(
                base.replace(hour=h, minute=0, second=0, microsecond=0).strftime("%H:00")
            )
    else:
        d0 = (chart_start or now).replace(hour=0, minute=0, second=0, microsecond=0)
        d1 = now.replace(hour=0, minute=0, second=0, microsecond=0)
        cur, guard = d0, 0
        while cur <= d1 and guard < 90:
            keys.append(cur.strftime("%d.%m"))
            cur += timedelta(days=1)
            guard += 1

    # Ҳисобкунакҳои Decimal (бе float)
    acc: dict[str, dict] = {
        k: {"rev": Decimal("0"), "cost": Decimal("0"), "orders": 0} for k in keys
    }

    def _bucket(dt: datetime) -> str:
        return dt.strftime("%H:00") if granularity == "hour" else dt.strftime("%d.%m")

    # ҳамаи фармоишҳо → шумора дар сатр
    chart_crit = [Order.created_at >= chart_start] if chart_start is not None else []
    for (created_at,) in db.execute(select(Order.created_at).where(*chart_crit)).all():
        k = _bucket(created_at)
        if k in acc:
            acc[k]["orders"] = int(acc[k]["orders"]) + 1

    # пул (танҳо фармоишҳои пардохтшуда)
    for created_at, amount, qty, unit_cost in money_rows:
        if chart_start is not None and created_at < chart_start:
            continue
        k = _bucket(created_at)
        if k not in acc:
            continue
        a = Decimal(str(amount or 0))
        q = int(qty or 1)
        if q < 1:
            q = 1
        c = Decimal(str(unit_cost or 0)) * Decimal(q)
        acc[k]["rev"] = Decimal(str(acc[k]["rev"])) + a
        acc[k]["cost"] = Decimal(str(acc[k]["cost"])) + c

    points: list[DailyPoint] = []
    for k in keys:
        rev = Decimal(str(acc[k]["rev"]))
        cst = Decimal(str(acc[k]["cost"]))
        points.append(
            DailyPoint(
                label=k,
                revenue_tjs=_q(rev),
                cost_tjs=_q(cst),
                profit_tjs=_q(rev - cst),
                orders=int(acc[k]["orders"]),
            )
        )
    return points


@router.get("/stats/overview", response_model=StatsOverview)
def stats_overview(
    request: Request,
    period: str = Query("today", description="today | week | month | all"),
    db: Session = Depends(get_db),
):
    """📊 Омори давра: фоида, даромад, харид, фармоишҳо, корбарони нав,
    фоидаи 1 фармоиш + чарт. Пул = Decimal (ҳеҷ float дар ҳисоб)."""
    if period not in _STATS_PERIODS:
        raise HTTPException(
            status_code=422,
            detail="Давра нодуруст. Имкон: today | week | month | all",
        )
    # 🚦 Маҳдудсозии дархостҳои админ (талаби техникӣ)
    enforce(request, "admin_stats", 120, 60)

    now = utcnow()
    start = _period_start(period, now)
    granularity = "hour" if period == "today" else "day"

    # --- 1) Пул: даромад + харид (асос = фармоишҳои пардохтшуда) ---
    money_crit = [Order.status.in_(_PAID_STATUSES)]
    if start is not None:
        money_crit.append(Order.created_at >= start)
    money_rows = db.execute(
        select(Order.created_at, Order.amount_tjs, Order.quantity,
               func.coalesce(Product.cost_tjs, 0))
        .select_from(Order)
        .outerjoin(Product, Product.id == Order.product_id)
        .where(*money_crit)
    ).all()

    revenue = Decimal("0")
    cost = Decimal("0")
    uncosted = Decimal("0")
    for _dt, amount, qty, unit_cost in money_rows:
        a = Decimal(str(amount or 0))
        revenue += a
        q = int(qty or 1)
        if q < 1:
            q = 1
        uc = Decimal(str(unit_cost or 0))
        if uc > 0:
            cost += uc * Decimal(q)
        else:
            # маҳсулоти БЕ нархи харид → даромадро ба фоида ҳисоб накунем
            uncosted += a
    profit = revenue - cost

    # --- 2) Шумора ---
    all_crit = [Order.created_at >= start] if start is not None else []
    orders_cnt = int(
        db.scalar(select(func.count()).select_from(Order).where(*all_crit)) or 0
    )
    paid_cnt = len(money_rows)
    user_crit = [User.created_at >= start] if start is not None else []
    new_users = int(
        db.scalar(select(func.count()).select_from(User).where(*user_crit)) or 0
    )

    # --- 3) Фоидаи 1 фармоиш — ТАҚСИМ БЕ 0 ---
    avg = _avg_per_order(profit, paid_cnt)

    # --- 4) Чарт (барои «Ҳама» — 60 рӯзи охир; картҳо = ҳамаи вақт) ---
    chart_start = start
    if granularity == "day" and period == "all":
        chart_start = (
            now.replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=59)
        )
    daily = _build_chart(db, chart_start, now, granularity, money_rows)

    return StatsOverview(
        period=period,
        profit_tjs=_q(profit),
        revenue_tjs=_q(revenue),
        cost_tjs=_q(cost),
        orders=orders_cnt,
        paid_orders=paid_cnt,
        new_users=new_users,
        avg_profit_per_order_tjs=_q(avg),
        uncosted_revenue_tjs=_q(uncosted),
        granularity=granularity,
        daily=daily,
    )


# =====================================================================
# 👥 КОРБАРОН: кодҳои даъват + вазъияти парол (талаби соҳиб, 06.11.2026)
# =====================================================================


class UserSecretOut(BaseModel):
    id: int
    referral_code: str = ""
    has_password: bool = False


@router.get("/users/secrets", response_model=list[UserSecretOut])
def admin_user_secrets(db: Session = Depends(get_db)):
    """Кодҳои даъват ва вазъияти пароли ҳар корбар барои панели админ.

    ⚠️ Паролҳо ТАНҲО ҳосс мешаванд (Argon2id) → матни аслӣ дидан ва
    нишон додан НОМУМКИН аст — инҷо танҳо вазъият бармегардад:
    `has_password` = «парол дорад» / «парол надорад».
    Коди холӣ = автоматӣ сохта мешавад (ҳамон раванди coins.ensure,
    ягонаӣ санҷида мешавад) — барои ҳамаи 72 корбар як бор.
    """
    out: list[UserSecretOut] = []
    users = db.scalars(select(User).order_by(User.id.desc())).all()
    for u in users:
        code = coins.ensure_referral_code(db, u)
        out.append(
            UserSecretOut(
                id=u.id,
                referral_code=code,
                has_password=bool((u.password_hash or "").strip()),
            )
        )
    return out


# =====================================================================
# ❌ НЕСТ КАРДАНИ КОРБАР (талаби соҳиб, 06.11.2026)
# =====================================================================


class UserDeletedOut(BaseModel):
    ok: bool = True
    id: int
    orders_kept: int = 0


@router.delete("/users/{user_id}", response_model=UserDeletedOut)
def admin_delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """❌ Нест кардани корбар аз ҷадвали админ.

    Семантика аз FK-ҳои воқеии PostgreSQL:
      · `orders.user_id`        = ON DELETE SET NULL → **фармоишҳо мемонанд**
        (даромад/фоида/статистика вайрон НАМЕШАВАД)
      · `balance_requests`      = ON DELETE SET NULL → дархостҳо мемонанд
      · `balance_transactions`  = ON DELETE CASCADE → тарихи баланс нест
      · `coin_transactions`     = ON DELETE CASCADE → тангаҳо нест
      · `reviews`               = ON DELETE CASCADE → назарҳо нест
      · `face_credentials`      = ON DELETE CASCADE → чеҳра нест
      · коди даъват → бо сатр нест мешавад

    Амният: админ ХУДРО нест карда наметавонад.
    Токенҳои корбар баъди несткунӣ беэътибор мешаванд (калид дар DB ёфт
    намешавад).
    """
    if user_id == admin.id:
        raise HTTPException(
            status_code=400, detail="Худро нест кардан мумкин нест"
        )
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд")

    orders_kept = (
        db.scalar(select(func.count()).where(Order.user_id == user_id)) or 0
    )
    # Як DELETE-и оддӣ → ҳамаи ON DELETE-*ҳои ҷадвал худкор иҷро мешаванд
    db.execute(sa_delete(User).where(User.id == user_id))
    db.commit()
    return UserDeletedOut(
        id=user_id, orders_kept=int(orders_kept), ok=True
    )


# =====================================================================
# 🔑 ИВАЗ/НСБ КАРДАНИ ПАРОЛИ КОРБАР АЗ ҶОНИБИ АДМИН (талаби соҳиб)
# =====================================================================


class SetPasswordIn(BaseModel):
    password: str


class PasswordSetOut(BaseModel):
    ok: bool = True
    id: int
    has_password: bool = True


@router.put("/users/{user_id}/password", response_model=PasswordSetOut)
def admin_set_user_password(
    user_id: int,
    payload: SetPasswordIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """🔑 Иваз ё насб кардани пароли корбар аз ҷониби админ.

    Чаро НЕ пароли аслӣ: паролҳо дар DB ҳамчун **Argon2id-ҳосс** (яктарафа,
    64 MB) нигоҳ дошта мешаванд → бозхонидани матни аслӣ техникӣ номумкин
    аст. Ҷойгузини амалии талаби соҳиб: админ пароли нав мегузорад → онро
    худаш медонад, метавонад ҳамчун он корбар вуруд кунад ё ба соҳибаш бигӯяд.

    • Ҳамон сиёсати пароли қайд (`_weak_password`): ≥8 ҳарф, танҳо рақам не,
      «password»/«qwertyui»/рақами телефон не
    • Баъди ивазкунӣ ҲАМАИ токенҳои кӯҳнаи он корбар беэътибор мешавад
      (`token_version` +1) → сеансҳои кушодаи кӯҳна кор намекунанд
    • Худро аз ин ҷо иваз кардан мумкин нест → 400 (профил истифода бурда мешавад)
    """
    raise HTTPException(status_code=410, detail="auth_method_disabled")
    if user_id == admin.id:
        raise HTTPException(
            status_code=400,
            detail="Пароли худро аз профил иваз кунед",
        )
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд")

    weak = _weak_password(payload.password or "", user.phone or "")
    if weak:
        raise HTTPException(status_code=422, detail=weak)

    user.password_hash = hash_password(payload.password)
    db.commit()
    # 🚫 Ҳамаи токенҳои кӯҳнаи ин корбар (сеансҳои кушода) беэътибор
    bump_token_version(db, user)
    return PasswordSetOut(id=user_id, has_password=True)
