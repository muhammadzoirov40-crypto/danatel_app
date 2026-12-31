"""Роутери рӯйхати бозиҳо ва маҳсулотҳо."""
import asyncio
import hashlib
import json
import time

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models import Game, Order, OrderStatus, Product, User
from app.routers.lookup import DEFAULT_REGION, GAMES_NEED_ZONE, TEXT_ID_GAMES, regions_for_slug
from app.schemas import GameDetailOut, GameOut, ProductOut, PublicStats
from app.security import get_current_user_optional
from app.services.game_aliases import (
    FREE_FIRE_B2B_SLUG,
    FREE_FIRE_SLUG,
    alias_for,
    canonical_slug,
    catalog_label,
    product_visible,
)
from app.services.provider_state import provider_is_enabled
from app.services.user_prices import overrides_for, price_of

router = APIRouter(prefix="/api", tags=["games"])

# 🔥 FireLoot: аз ин сервер TCP:443 маҳкам аст (аломатҳо аз 15.12.2026) →
#    ҳар дархости саҳифаи бозӣ 5 сония (connect timeout) мемонд →
#    иконкаи бозӣ ва контент «дароз холӣ» меомад.
#    1) мӯҳлати максималӣ 3 сония; 2) баъд аз нокомӣ 60 сония аз нав
#    напурсидан (натиҷа [] → ҳамон фолбэк-и минтақаҳо, ки ҳозир ҳаст).
_REGIONS_TIMEOUT = 3.0
_REGIONS_COOLDOWN = 60.0
_regions_retry_at = 0.0


async def _regions_fast(slug: str) -> list[str]:
    """Минтақаҳои бозӣ бе банд шудани саҳифа (FireLoot дастрас набошад ҳам)."""
    global _regions_retry_at
    if time.monotonic() < _regions_retry_at:
        return []
    try:
        return await asyncio.wait_for(
            regions_for_slug(slug), timeout=_REGIONS_TIMEOUT
        )
    except asyncio.TimeoutError:
        _regions_retry_at = time.monotonic() + _REGIONS_COOLDOWN
        return []

# 📦 Рӯйхати бозиҳо барои саҳифаи асосӣ.
#    `private` — ҷавоб барои корбари вурудшуда шахсӣ аст (нархи шахсӣ),
#    пас КАШИ ГУМРУХОҒАР (CDN/proxy) ҳеҷ гоҳ онро барои дигаре нигоҳ
#    намедорад. 304 → бозгашт = 0 байт бо ETag.
GAMES_CACHE = "private, max-age=30, stale-while-revalidate=600"


def _lang(lang: str) -> str:
    return lang if lang in ("tj", "ru", "en", "uz") else "tj"


def _default_products(g: Game, db: Session | None = None) -> list[Product]:
    """Маҳсулотҳои минтақаи пешфарз — барои омори промо-кортоҳои асосӣ.

    "" = маҳсулоти дастӣ / бозии якминтақаӣ (PUBG …) — ҳамеша дохил мешавад.
    ⚠️ Агар минтақаи пешфарз маҳсулот надошта бошад (бозии серминтақаӣ
    бе DEFAULT_REGION) → ҳамаи маҳсулоти фаъол, то корти асосӣ
    һеҷ гоҳ нарх/шумори холӣ нишон надиҳад.
    """
    dflt = DEFAULT_REGION.get(g.slug)
    active = [p for p in g.products if p.is_active]
    # Филтрро пеш аз интихоби минтақа иҷро мекунем. Ҳамин тавр, маҳсулоти
    # API-и хомӯшшуда интихобро ба минтақаи нодуруст маҳкам намекунад ва
    # бозии дорои якчанд манбаъ ҳангоми фаъол будани яке аз онҳо намоён мемонад.
    if db is not None:
        active = [p for p in active if provider_is_enabled(db, p.provider)]
    matched = [p for p in active if not p.region or p.region == dflt]
    return matched if matched else active


def _catalog_products(g: Game, slug: str, db: Session | None = None) -> list[Product]:
    """Маҳсулоти намоёни як роҳи каталоги оммавӣ.

    Сабтҳои ``Product`` нусха намешаванд: барои B2B танҳо филтри provider
    истифода мешавад ва барои Free Fire-и мавҷуда маҳсулоти қаблӣ (ғайр аз
    Toplane) нигоҳ дошта мешаванд.
    """
    # Категорияҳои Toplane метавонанд минтақаи худро дошта бошанд
    # (масалан ``free-fire``), бинобар ин барои alias онҳоро бо DEFAULT_REGION
    # маҳдуд намекунем. Барои роҳи асосӣ тартиби пешина нигоҳ дошта мешавад.
    source = g.products if alias_for(slug) is not None else _default_products(g, db)
    return [
        p
        for p in source
        if p.is_active
        and product_visible(slug, p.provider)
        and (db is None or provider_is_enabled(db, p.provider))
    ]

@router.get("/games", response_model=list[GameOut])
def list_games(
    request: Request,
    response: Response,
    lang: str = Query("tj"),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Рӯйхати ҳамаи бозиҳои фаъол.

    💰 Агар корбар ВУРУД карда бошад → минимум аз нархи ШАХСӢИ ӯ
       (админ таъин кардааст) ҳисоб мешавад; бе вуруд → нархи умумӣ.

    📦 Кэш: ETag + `private, max-age=30`. Бозгашт ба саҳифа дар давоми
       30 сония → 0 байт; баъд аз 30 сония → 304 (тақрибан 0 байт).
       Пеш ҲЕҶ Cache-Control/ETag набуд → 48.5 KB ҳар бор аз нав.
    """
    lang = _lang(lang)
    ov = overrides_for(db, current_user.id if current_user else None)
    games = db.scalars(
        select(Game)
        .options(selectinload(Game.products))
        .where(Game.is_active.is_(True))
        .order_by(Game.sort_order, Game.id)
    ).all()
    delivered_counts = dict(
        db.execute(
            select(Order.game_id, func.count(Order.id))
            .where(
                Order.status == OrderStatus.DELIVERED,
                Order.game_id.is_not(None),
            )
            .group_by(Order.game_id)
        ).all()
    )
    games_with_popularity = [
        (game, int(delivered_counts.get(game.id, 0))) for game in games
    ]
    games_with_popularity.sort(key=lambda item: (-item[1], item[0].sort_order, item[0].id))
    result = [
        GameOut(
            id=g.id,
            slug=g.slug,
            name=g.get_name(lang),
            catalog_label=catalog_label(g.slug),
            emoji=g.emoji,
            currency=g.get_currency(lang),
            requires_player_id=g.requires_player_id,
            player_id_label=g.get_player_label(lang),
            image_url=g.image_url,
            image_pad=g.image_pad,
            min_price_tjs=_min_price_for_products(_catalog_products(g, g.slug, db), ov),
            products_count=len(_catalog_products(g, g.slug, db)),
            # is_popular аклае автоматику кофицент — маркази кард бо raqami delivered
            is_popular=pop > 0,
            delivered_count=pop,
        )
        for g, pop in games_with_popularity
    ]

    # 🏷️ ETag аз ҳамон маълумоте, ки ба клиент меравад (боэътимод ва баргарданда)
    # Нусха танҳо дар API аст: сабти нави Game ё Product сохта намешавад.
    # Он фавран баъди Free Fire гузошта мешавад, то манбаи B2B ҷудо бошад.
    for index, (g, _pop) in enumerate(games_with_popularity):
        if g.slug != FREE_FIRE_SLUG:
            continue
        b2b_visible = _catalog_products(g, FREE_FIRE_B2B_SLUG, db)
        result.insert(
            index + 1,
            GameOut(
                id=-(1_000_000 + g.id),
                slug=FREE_FIRE_B2B_SLUG,
                name=g.get_name(lang),
                catalog_label=catalog_label(FREE_FIRE_B2B_SLUG),
                emoji=g.emoji,
                currency=g.get_currency(lang),
                requires_player_id=g.requires_player_id,
                player_id_label=g.get_player_label(lang),
                image_url=g.image_url,
                image_pad=g.image_pad,
                min_price_tjs=_min_price_for_products(b2b_visible, ov),
                products_count=len(b2b_visible),
                is_popular=False,
                delivered_count=0,
            ),
        )
        break

    # Агар ҳамаи маҳсулоти бозӣ аз API-ҳои хомӯш бошанд, худи бозӣ низ
    # аз каталоги муштарӣ пинҳон мешавад. Маълумоти админ дар база боқӣ мемонад.
    result = [item for item in result if item.products_count > 0]

    fingerprint = json.dumps(
        jsonable_encoder(result),
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    etag = '"' + hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()[:32] + '"'
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = GAMES_CACHE

    if request.headers.get("if-none-match") == etag:
        # 🚫 Мазмуни иваз нашуда → 304, бе body
        return Response(status_code=304, headers={"ETag": etag, "Cache-Control": GAMES_CACHE})

    return result


@router.get("/stats", response_model=PublicStats)
def public_stats(db: Session = Depends(get_db)):
    """📊 Омори умумӣ барои саҳифаи асосӣ — танҳо рақамҳои воқеӣ."""
    delivered = db.scalar(
        select(func.count())
        .select_from(Order)
        .where(Order.status == OrderStatus.DELIVERED)
    ) or 0
    users = db.scalar(select(func.count()).select_from(User)) or 0
    return PublicStats(orders_delivered=delivered, users_total=users)


@router.get("/customers")
def list_customers(
    limit: int = Query(24, ge=1, le=60),
    db: Session = Depends(get_db),
):
    """👥 Муштариёни воқеӣ — танҳо онҳое, ки фармоиши иҷрочуда доранд.

    Маълумоти шахсӣ пинҳон карда мешавад (nom кӯтоҳ / телефон ниқобшуда).
    Ҳеҷ рейтинги сохта нест — танҳо шумораи фармоишҳои иҷрочуда.
    """
    rows = db.execute(
        select(
            User.id,
            User.full_name,
            User.username,
            User.phone,
            func.count(Order.id).label("delivered"),
            func.max(Order.updated_at).label("last_at"),
        )
        .join(Order, Order.user_id == User.id)
        .where(Order.status == OrderStatus.DELIVERED)
        .group_by(User.id, User.full_name, User.username, User.phone)
        .order_by(func.count(Order.id).desc(), func.max(Order.updated_at).desc())
        .limit(limit)
    ).all()

    def short_name(r) -> str:
        if r.full_name and r.full_name.strip():
            return r.full_name.strip()[:24]
        if r.username and r.username.strip():
            return r.username.strip()[:24]
        if r.phone:
            # 🔒 ниқоб: 992XXXXX5678 → ****5678
            digits = "".join(c for c in r.phone if c.isdigit())
            return f"•••{digits[-4:]}" if len(digits) >= 4 else "Муштарӣ"
        return "Муштарӣ"

    return {
        "customers_total": int(
            db.scalar(
                select(func.count(func.distinct(Order.user_id))).where(
                    Order.status == OrderStatus.DELIVERED,
                    Order.user_id.is_not(None),
                )
            )
            or 0
        ),
        "items": [
            {
                "name": short_name(r),
                "delivered": int(r.delivered),
            }
            for r in rows
        ],
    }


def _min_price(g: Game, overrides: dict | None = None):
    """Арзиши аз-рӯи арзонтарин маҳсулоти фаъоли минтақаи пешфарз.

    💰 `overrides` = нархҳои шахсии корбар (даромад: {product_id: narx}).
    """
    ov = overrides or {}
    prices = [
        price_of(p, ov) for p in _default_products(g) if p.price_tjs is not None
    ]
    return min(prices) if prices else None


def _min_price_for_products(products: list[Product], overrides: dict | None = None):
    """Минимум барои як намоиши каталоги филтршуда."""
    ov = overrides or {}
    prices = [price_of(p, ov) for p in products if p.price_tjs is not None]
    return min(prices) if prices else None


@router.get("/games/{slug}", response_model=GameDetailOut)
async def game_detail(
    slug: str,
    lang: str = Query("tj"),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
):
    """Тафсилоти бозӣ + маҳсулотҳо (нархҳо).

    💰 Вуруд → нархи ШАХСИИ корбар (админ таъин кардааст); бе вуруд →
       нархи умумӣ. Ҳеҷ маълумоти админӣ дар ин ҷо нест.
    """
    lang = _lang(lang)
    ov = overrides_for(db, current_user.id if current_user else None)
    alias = alias_for(slug)
    source_slug = canonical_slug(slug)
    game = db.scalar(
        select(Game)
        .options(selectinload(Game.products))
        .where(Game.slug == source_slug, Game.is_active.is_(True))
    )
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")

    # 🌍 Минтақаҳои хомӯшшуда (танзIMOти админ) — маҳсулоташон дар ҳеҷ ҷой нест
    from app.services.regions import (disabled as _disabled_regions, disabled_groups,
                                      disabled_products, group_of)
    _off = _disabled_regions(source_slug)
    _off_groups = disabled_groups(source_slug)
    _off_products = disabled_products(source_slug)

    products = [
        ProductOut(
            id=p.id,
            name=p.get_name(lang),
            price_tjs=price_of(p, ov),
            amount=p.amount,
            is_popular=p.is_popular,
            is_active=p.is_active,
            # 🌍 ҳамаи минтақаҳо мефуршад — филтр дар сӯи корбар
            region=p.region,
            # 🎯 провайдер/навъ → UI гурӯҳҳои лайк/авто-лайкро месозад
            provider=p.provider or "",
            ls_kind=p.ls_kind or "",
        )
        for p in game.products
        if p.is_active
        and product_visible(slug, p.provider)
        and provider_is_enabled(db, p.provider)
        and (not p.region or p.region not in _off)
        and group_of(p) not in _off_groups
        and p.id not in _off_products
    ]

    if not products:
        raise HTTPException(status_code=404, detail="Бозӣ ҳоло дастрас нест")

    # 🌍 Минтақаҳои каталоги FireLoot (хатогӣ/холӣ → [] → интихоб пинҳон мемонад)
    # Барои B2B минтақаҳои FireLoot-ро истифода намебарем: минтақаҳои
    # категорияҳои Toplane аз худи маҳсулот гирифта мешаванд.
    if alias is not None:
        regions = []
    else:
        try:
            regions = await _regions_fast(source_slug)
        except Exception:  # noqa: BLE001
            regions = []
    # 🔙 Фолбэк: аз маҳсулотҳои мо бо талабкунандаи FireLoot
    #    (фильтр аз номе маҳсулот ва minimal 2 минтақа — бояд интихоб пешкарда шуд)
    if not regions:
        seen: list[str] = []
        for p in game.products:
            r = (p.region or "").strip()
            if (
                p.is_active
                and product_visible(slug, p.provider)
                and provider_is_enabled(db, p.provider)
                and r
                and r not in _off
                and r not in seen
            ):
                seen.append(r)
        if len(seen) >= 2:
            dflt = DEFAULT_REGION.get(game.slug)
            regions = ([dflt] if dflt in seen else []) + sorted(r for r in seen if r != dflt)

    return GameDetailOut(
        id=game.id,
        slug=slug,
        name=game.get_name(lang),
        catalog_label=catalog_label(slug),
        emoji=game.emoji,
        currency=game.get_currency(lang),
        requires_player_id=game.requires_player_id,
        player_id_label=game.get_player_label(lang),
        image_url=game.image_url,
        image_pad=game.image_pad,
        products=products,
        regions=regions,
        needs_zone=source_slug in GAMES_NEED_ZONE,
        # ✅ Бозии бо МАТНӢ (GrowID / Username / @username) → клавиатураи матнӣ
        needs_text_id=source_slug in TEXT_ID_GAMES,
        # 📊 Ҳамон маълумоти промо мисли рӯйхат (минтақаи пешфарз + нархи шахсӣ)
        min_price_tjs=_min_price_for_products(
            [
                p
                for p in game.products
                if product_visible(slug, p.provider)
                and provider_is_enabled(db, p.provider)
                and p.is_active
            ],
            ov,
        ),
        products_count=len(
            [
                p
                for p in _catalog_products(game, slug, db)
                if (not p.region or p.region not in _off)
                and group_of(p) not in _off_groups
            ]
        ),
        is_popular=any(p.is_popular for p in _catalog_products(game, slug, db)),
    )
