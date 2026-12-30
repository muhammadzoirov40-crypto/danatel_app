"""Идемпотентная синхронизация каталога Toplane с товарами Donatshop.

Синхронизируются только категории, для которых в проекте уже есть игра. Новые
товары получают цену Toplane в TJS как себестоимость и продажную цену; если у
игры задана наценка, она применяется только к новым товарам. Уже существующие
цены и названия никогда не перезаписываются.
"""
from __future__ import annotations

import logging
import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Game, Product
from app.services import toplane

logger = logging.getLogger("toplane.sync")

_MONEY = Decimal("0.01")
_AMOUNT_RE = re.compile(r"(?<!\d)(\d[\d, ]{0,14})(?!\d)")


def _decimal(value: Any) -> Decimal | None:
    try:
        result = Decimal(str(value).replace(",", ".").strip())
    except (InvalidOperation, TypeError, ValueError):
        return None
    return result if result.is_finite() and result > 0 else None


def _amount(title: str) -> int:
    match = _AMOUNT_RE.search(title or "")
    if not match:
        return 0
    try:
        return int(re.sub(r"\D", "", match.group(1)))
    except ValueError:
        return 0


def _sale_price(cost: Decimal, game: Game) -> Decimal:
    markup = _decimal(getattr(game, "markup_percent", None)) or Decimal("0")
    return (cost * (Decimal("1") + markup / Decimal("100"))).quantize(_MONEY, rounding=ROUND_HALF_UP)


async def sync_catalog(db: Session) -> dict[str, Any]:
    """Fetch mapped Toplane categories and upsert provider products safely."""
    if not toplane.configured():
        return {"ok": False, "error": "not_configured", "created": 0, "updated_cost": 0}

    summary: dict[str, Any] = {
        "ok": True,
        "categories": 0,
        "created": 0,
        "updated_cost": 0,
        "unchanged": 0,
        "skipped_missing_game": 0,
        "skipped_invalid_offer": 0,
        "errors": [],
    }

    for slug, category_id in toplane.GAME_CATEGORY_IDS.items():
        game = db.scalar(select(Game).where(Game.slug == slug, Game.is_active.is_(True)))
        if game is None:
            summary["skipped_missing_game"] += 1
            continue
        try:
            payload = await toplane.category(category_id)
        except toplane.ToplaneError as exc:
            summary["errors"].append({"category": category_id, "code": exc.code})
            continue

        category = payload.get("category") if isinstance(payload.get("category"), dict) else {}
        offers = category.get("offers") if isinstance(category.get("offers"), list) else []
        summary["categories"] += 1
        existing = {
            str(product.sku or ""): product
            for product in db.scalars(select(Product).where(Product.game_id == game.id, Product.sku != ""))
        }

        for index, offer in enumerate(offers):
            if not isinstance(offer, dict):
                summary["skipped_invalid_offer"] += 1
                continue
            offer_id = str(offer.get("offerId") or "").strip()
            title = str(offer.get("title") or "").strip()
            cost = _decimal(offer.get("priceTjs"))
            sku = f"{category_id}|{offer_id}" if category_id and offer_id else ""
            if not sku or len(sku) > 64 or not title or cost is None:
                summary["skipped_invalid_offer"] += 1
                continue

            product = existing.get(sku)
            if product is not None:
                # Existing sale price/name/activation are business data. Only refresh provider cost.
                if product.provider == "toplane" and Decimal(str(product.cost_tjs or 0)) != cost:
                    product.cost_tjs = cost
                    summary["updated_cost"] += 1
                else:
                    summary["unchanged"] += 1
                continue

            product = Product(
                game_id=game.id,
                name_tj=title,
                name_ru=title,
                name_en=title,
                name_uz=title,
                price_tjs=_sale_price(cost, game),
                cost_tjs=cost,
                amount=_amount(title),
                is_active=True,
                is_popular=False,
                sort_order=5000 + index,
                region=category_id,
                sku=sku,
                provider="toplane",
            )
            db.add(product)
            existing[sku] = product
            summary["created"] += 1

        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            summary["errors"].append({"category": category_id, "code": "integrity_conflict"})

    logger.info(
        "Toplane sync: categories=%s created=%s cost_updates=%s errors=%s",
        summary["categories"], summary["created"], summary["updated_cost"], len(summary["errors"]),
    )
    return summary
