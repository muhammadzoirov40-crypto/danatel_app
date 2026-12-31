"""Ҳолати танзимоти провайдерҳо барои панели админ.

Ин endpoint танҳо конфигуратсияи маҳаллиро мехонад ва ба ягон API-и воқеӣ
дархост намефиристад. Аз ин рӯ онро метавон дар dev/test бе таъсири пулӣ истифода бурд.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import settings
from app.database import get_db
from app.models import AuditLog, Game, GameSupplier, User
from app.security import require_admin
from app.time import utcnow

router = APIRouter(
    prefix="/api/admin/providers",
    tags=["admin-provider-health"],
    dependencies=[Depends(require_admin)],
)

# Provider values are stored on products in the existing schema.  An empty
# value is the historical FireLoot value, so it must not be treated as a new
# or unknown supplier in the admin UI.
SUPPLIER_META: tuple[tuple[str, str], ...] = (
    ("fireloot", "FireLoot"),
    ("alu", "ALU"),
    ("leakstudio", "Leak Studio"),
    ("toplane", "Toplane B2B"),
)
SUPPLIER_ORDER = {provider_id: index for index, (provider_id, _) in enumerate(SUPPLIER_META)}


class PrimarySupplierIn(BaseModel):
    supplier_id: str = Field(min_length=1, max_length=32)
    confirm: bool = False


def _normalise_supplier(value: str | None) -> str:
    value = (value or "").strip().lower()
    # Delivery and ALU sync historically use `aluu`; the menu name is ALU.
    if value in {"", "fireloot", "fire-loot"}:
        return "fireloot"
    if value in {"alu", "aluu"}:
        return "alu"
    return value


def _ordered_sources(
    counts: dict[str, int], links: list[GameSupplier], *, selected: str | None = None
) -> list[str]:
    """Манбаъҳоро бо афзалияти сабтшуда ва баъд бо маълумоти маҳсулот тартиб медиҳад."""
    link_priority = {
        _normalise_supplier(link.supplier_id): int(link.priority or 999)
        for link in links
        if link.enabled
    }
    ids = set(key for key in counts if key in SUPPLIER_ORDER)
    ids.update(key for key in link_priority if key in SUPPLIER_ORDER)
    if selected and selected in SUPPLIER_ORDER:
        ids.add(selected)
    return sorted(
        ids,
        key=lambda key: (
            0 if key == selected else (1 if key in link_priority else 2),
            link_priority.get(key, 999),
            -counts.get(key, 0),
            SUPPLIER_ORDER.get(key, 999),
            key,
        ),
    )


def _game_provider_counts(game: Game) -> tuple[dict[str, int], dict[str, int]]:
    counts: dict[str, int] = {}
    active_counts: dict[str, int] = {}
    for product in game.products:
        provider_id = _normalise_supplier(product.provider)
        counts[provider_id] = counts.get(provider_id, 0) + 1
        if product.is_active:
            active_counts[provider_id] = active_counts.get(provider_id, 0) + 1
    return counts, active_counts


def _provider(
    provider_id: str,
    name: str,
    *,
    configured: bool,
    enabled: bool,
    reason: str | None = None,
) -> dict[str, object]:
    result: dict[str, object] = {
        "id": provider_id,
        "name": name,
        "configured": configured,
        "enabled": enabled,
        # Ин endpoint probe-и шабакавиро иҷро намекунад.
        "probe": "not_run",
    }
    if reason:
        result["reason"] = reason
    return result


@router.get("/health")
def provider_health() -> dict[str, object]:
    """Намоиши ҳолати бехатари конфигуратсияи провайдерҳо.

    Калидҳо ё ҷавоби API баргардонда намешаванд. Барои probe-и воқеӣ
    бояд алоҳида иҷозат ва муҳити санҷишӣ дода шавад.
    """
    fireloot_configured = bool(
        (settings.FIRELOOT_API_URL or "").strip()
        and (settings.FIRELOOT_API_KEY or "").strip()
    )
    alu_configured = bool((settings.ALU_API_KEY or "").strip())
    leakstudio_configured = bool((settings.LEAKSTUDIO_API_KEY or "").strip())
    toplane_configured = bool(
        (settings.TOPLANE_API_URL or "").strip() and (settings.TOPLANE_API_KEY or "").strip()
    )
    dc_configured = bool(
        (settings.PAYDC_ENABLED and (settings.PAYDC_ACCOUNT or "").strip())
        or ((settings.DC_MERCHANT_ID or "").strip() and (settings.DC_SECRET_KEY or "").strip())
    )

    return {
        "checked_at": utcnow().isoformat() + "Z",
        "mode": "configuration_only",
        "providers": [
            _provider(
                "fireloot",
                "FireLoot",
                configured=fireloot_configured,
                enabled=not settings.DISABLE_DELIVERY,
                reason=None if fireloot_configured else "FIRELOOT_API_KEY танзим нашудааст",
            ),
            _provider(
                "alu",
                "ALU",
                configured=alu_configured,
                enabled=not settings.DISABLE_ALU_SYNC,
                reason=None if alu_configured else "ALU_API_KEY танзим нашудааст",
            ),
            _provider(
                "leakstudio",
                "Leak Studio",
                configured=leakstudio_configured,
                enabled=not settings.DISABLE_DELIVERY,
                reason=None if leakstudio_configured else "LEAKSTUDIO_API_KEY танзим нашудааст",
            ),
            _provider(
                "toplane",
                "Toplane B2B",
                configured=toplane_configured,
                enabled=not settings.DISABLE_DELIVERY,
                reason=None if toplane_configured else "TOPLANE_API_KEY танзим нашудааст",
            ),
            _provider(
                "dc_wallet",
                "DC Wallet",
                configured=dc_configured,
                enabled=bool(settings.PAYDC_ENABLED),
                reason=None if dc_configured else "танзимоти DC Wallet нопурра аст",
            ),
        ],
    }


@router.get("/overview")
def provider_overview(db: Session = Depends(get_db)) -> dict[str, object]:
    """Гурӯҳи таъминкунандагон ва бозӣҳоро аз робитаи мавҷудаи Product.provider бармегардонад.

    Ин endpoint танҳо хондан аст: он нарх, SKU, маҳсулот ё манбаи фармоишро
    тағйир намедиҳад.  Ҳамин тавр бозиҳои мавҷуда такрор намешаванд; ҳар бозӣ
    як бор меояд ва дар дохилаш шумори маҳсулоти ҳар таъминкунанда нишон дода мешавад.
    """
    games = db.scalars(
        select(Game)
        .options(selectinload(Game.products), selectinload(Game.supplier_links))
        .order_by(Game.sort_order, Game.id)
    ).all()

    supplier_games: dict[str, list[dict[str, object]]] = {
        provider_id: [] for provider_id, _ in SUPPLIER_META
    }
    games_without_supplier: list[dict[str, object]] = []

    for game in games:
        counts, active_counts = _game_provider_counts(game)
        providers = _ordered_sources(counts, game.supplier_links)

        payload: dict[str, object] = {
            "id": game.id,
            "slug": game.slug,
            "name": game.name_tj,
            "emoji": game.emoji,
            "image_url": game.image_url,
            "is_active": bool(game.is_active),
            "products_count": len(game.products),
            "provider_counts": counts,
            "active_provider_counts": active_counts,
            "providers": providers,
            "primary_provider": providers[0] if providers else None,
        }

        if not providers:
            games_without_supplier.append(payload)
            continue
        for provider_id in providers:
            supplier_games.setdefault(provider_id, []).append(payload)

    suppliers = []
    for provider_id, name in SUPPLIER_META:
        rows = supplier_games.get(provider_id, [])
        suppliers.append(
            {
                "id": provider_id,
                "name": name,
                "game_count": len(rows),
                "product_count": sum(
                    int(row["provider_counts"].get(provider_id, 0))
                    for row in rows
                ),
                "games": rows,
            }
        )

    return {
        "checked_at": utcnow().isoformat() + "Z",
        "suppliers": suppliers,
        "games_without_supplier": games_without_supplier,
    }


@router.get("/games/{slug}/sources")
def game_supplier_sources(slug: str, db: Session = Depends(get_db)) -> dict[str, object]:
    """Манбаъҳои бозиро бо афзалият нишон медиҳад; танҳо хондан."""
    game = db.scalar(
        select(Game)
        .options(selectinload(Game.products), selectinload(Game.supplier_links))
        .where(Game.slug == slug)
    )
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")

    counts, _ = _game_provider_counts(game)
    ordered = _ordered_sources(counts, game.supplier_links)
    link_by_provider = {
        _normalise_supplier(link.supplier_id): link for link in game.supplier_links
    }
    sources = []
    for index, provider_id in enumerate(ordered, start=1):
        link = link_by_provider.get(provider_id)
        sources.append(
            {
                "provider": provider_id,
                "name": dict(SUPPLIER_META).get(provider_id, provider_id),
                "priority": int(link.priority) if link else index,
                "enabled": bool(link.enabled) if link else True,
                "product_count": counts.get(provider_id, 0),
                "configured": link is not None,
            }
        )
    return {
        "game_id": game.id,
        "slug": game.slug,
        "primary_provider": ordered[0] if ordered else None,
        "sources": sources,
    }


@router.put("/games/{slug}/sources/primary")
def set_game_primary_supplier(
    slug: str,
    payload: PrimarySupplierIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
) -> dict[str, object]:
    """Манбаи асосиро танҳо дар ҷадвали танзимот иваз мекунад.

    Ин амал нарх, SKU, номи маҳсулот, API-и фармоиш ва интихоби таъминкунанда
    ҳангоми фармоишро тағйир намедиҳад.
    """
    if not payload.confirm:
        raise HTTPException(status_code=400, detail="Барои иваз кардан confirm=true лозим аст")
    provider_id = _normalise_supplier(payload.supplier_id)
    if provider_id not in SUPPLIER_ORDER:
        raise HTTPException(status_code=400, detail="Таъминкунанда дастгирӣ намешавад")

    game = db.scalar(
        select(Game)
        .options(selectinload(Game.products), selectinload(Game.supplier_links))
        .where(Game.slug == slug)
    )
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")

    counts, _ = _game_provider_counts(game)
    existing = {
        _normalise_supplier(link.supplier_id): link for link in game.supplier_links
    }
    provider_ids = set(key for key in counts if key in SUPPLIER_ORDER)
    provider_ids.update(key for key in existing if key in SUPPLIER_ORDER)
    provider_ids.add(provider_id)

    # Сарчашмаи интихобшуда якум мешавад; дигарон ҳамчун резерв боқӣ мемонанд.
    ordered = sorted(
        provider_ids,
        key=lambda key: (0 if key == provider_id else 1, SUPPLIER_ORDER.get(key, 999), key),
    )
    for priority, source_id in enumerate(ordered, start=1):
        link = existing.get(source_id)
        if link is None:
            link = GameSupplier(
                game_id=game.id,
                supplier_id=source_id,
                priority=priority,
                enabled=True,
            )
            db.add(link)
        else:
            link.priority = priority
            if source_id == provider_id:
                link.enabled = True

    db.add(
        AuditLog(
            admin_id=admin.id,
            action="supplier_primary_changed",
            entity="game_supplier",
            entity_id=str(game.id),
            details=f"game={game.slug};provider={provider_id};providers={','.join(ordered)}",
        )
    )
    db.commit()
    return {
        "ok": True,
        "game_id": game.id,
        "slug": game.slug,
        "primary_provider": provider_id,
        "sources": [
            {
                "provider": source_id,
                "name": dict(SUPPLIER_META).get(source_id, source_id),
                "priority": priority,
                "enabled": True,
                "product_count": counts.get(source_id, 0),
                "configured": True,
            }
            for priority, source_id in enumerate(ordered, start=1)
        ],
    }
