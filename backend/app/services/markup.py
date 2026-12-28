# -*- coding: utf-8 -*-
"""Ҳисоби нархи фурӯш аз рӯи наценкаи фоизӣ.

Формула: retail = cost_tjs * (1 + markup/100)
Приоритет: product.markup_percent -> game.markup_percent -> global (alu_settings.markup_percent)
Наценкаҳо ҷамъ НЕ мешаванд.
"""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AluSettings, Game, MarkupHistory, PricingRule, Product


def _q(v: Decimal) -> float:
    return float(v.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def get_settings(db: Session) -> AluSettings:
    row = db.get(AluSettings, 1)
    if row is None:
        row = AluSettings(id=1)
        db.add(row)
        db.flush()
    return row


def effective_markup_percent(product: Product, game: Game | None, global_percent: float) -> float:
    """Приоритет: маҳсулот → бозӣ → умумӣ."""
    if product.markup_percent is not None:
        return float(product.markup_percent)
    g = game if game is not None else getattr(product, "game", None)
    if g is not None and g.markup_percent is not None:
        return float(g.markup_percent)
    return float(global_percent or 0)


def calc_retail(cost_tjs: float, markup_percent: float) -> float:
    cost = Decimal(str(cost_tjs or 0))
    pct = Decimal(str(markup_percent or 0))
    retail = cost * (Decimal("1") + (pct / Decimal("100")))
    if retail < 0:
        retail = Decimal("0")
    return _q(retail)


def apply_markup_to_product(product: Product, game: Game | None, global_percent: float) -> tuple[bool, float | None]:
    """Нархи фурӯшро аз cost_tjs ҳисоб мекунад. Бармегардонад (changed, new_price)."""
    cost = float(product.cost_tjs or 0)
    if cost <= 0:
        return False, None
    pct = effective_markup_percent(product, game, global_percent)
    new_price = calc_retail(cost, pct)
    old = float(product.price_tjs or 0)
    if abs(old - new_price) < 0.001:
        return False, new_price
    product.price_tjs = new_price
    return True, new_price


def recalc_all(db: Session, *, game_id: int | None = None, product_id: int | None = None) -> dict:
    s = get_settings(db)
    global_pct = float(s.markup_percent or 0)
    q = select(Product)
    if product_id is not None:
        q = q.where(Product.id == product_id)
    elif game_id is not None:
        q = q.where(Product.game_id == game_id)
    products = db.scalars(q).all()
    # Нархи дастии маҳсулот бояд аз тағйири фоизи умумӣ ё бозӣ эмин монад.
    # Override-и дастиро танҳо endpoint-и махсуси маҳсулот тағйир медиҳад.
    manual_ids = {
        int(row)
        for row in db.scalars(
            select(PricingRule.product_id).where(
                PricingRule.product_id.is_not(None),
                PricingRule.manual_override == True,  # noqa: E712
                PricingRule.manual_price_tjs.is_not(None),
            )
        ).all()
    }
    # preload games
    game_ids = {p.game_id for p in products}
    games = {g.id: g for g in db.scalars(select(Game).where(Game.id.in_(game_ids))).all()} if game_ids else {}
    changed = 0
    skipped_no_cost = 0
    skipped_manual = 0
    below_cost = 0
    for p in products:
        if p.id in manual_ids:
            skipped_manual += 1
            continue
        cost = float(p.cost_tjs or 0)
        if cost <= 0:
            skipped_no_cost += 1
            continue
        pct = effective_markup_percent(p, games.get(p.game_id), global_pct)
        new_price = calc_retail(cost, pct)
        if new_price < cost:
            below_cost += 1
        if abs(float(p.price_tjs or 0) - new_price) >= 0.001:
            p.price_tjs = new_price
            changed += 1
    return {
        "changed": changed,
        "total": len(products),
        "skipped_no_cost": skipped_no_cost,
        "skipped_manual": skipped_manual,
        "below_cost": below_cost,
        "global_percent": global_pct,
    }


def preview_changes(db: Session, *, scope: str, scope_id: int | None, new_percent: float | None) -> dict:
    """Пешнамоиш бе commit."""
    s = get_settings(db)
    global_pct = float(s.markup_percent or 0)

    q = select(Product).where(Product.is_active == True)  # noqa: E712
    if scope == "game":
        q = q.where(Product.game_id == scope_id)
    elif scope == "product":
        q = q.where(Product.id == scope_id)
    products = db.scalars(q).all()
    manual_ids = {
        int(row)
        for row in db.scalars(
            select(PricingRule.product_id).where(
                PricingRule.product_id.is_not(None),
                PricingRule.manual_override == True,  # noqa: E712
                PricingRule.manual_price_tjs.is_not(None),
            )
        ).all()
    }
    game_ids = {p.game_id for p in products}
    games = {g.id: g for g in db.scalars(select(Game).where(Game.id.in_(game_ids))).all()} if game_ids else {}

    items = []
    changed = 0
    below_cost = 0
    for p in products:
        if p.id in manual_ids:
            continue
        cost = float(p.cost_tjs or 0)
        if cost <= 0:
            continue
        g = games.get(p.game_id)
        # determine pct with hypothetical new_percent
        if scope == "product" and p.id == scope_id:
            pct = global_pct if new_percent is None else float(new_percent)
        elif scope == "game" and p.game_id == scope_id:
            if p.markup_percent is not None:
                pct = float(p.markup_percent)  # product override stays
            else:
                pct = global_pct if new_percent is None else float(new_percent)
        elif scope == "global":
            if p.markup_percent is not None:
                pct = float(p.markup_percent)
            elif g is not None and g.markup_percent is not None:
                pct = float(g.markup_percent)
            else:
                pct = float(new_percent or 0)
        else:
            pct = effective_markup_percent(p, g, global_pct)

        new_price = calc_retail(cost, pct)
        old = float(p.price_tjs or 0)
        profit = round(new_price - cost, 2)
        is_below = new_price < cost
        if is_below:
            below_cost += 1
        if abs(old - new_price) >= 0.001:
            changed += 1
            items.append({
                "id": p.id,
                "game_id": p.game_id,
                "name": p.name_tj,
                "cost_tjs": round(cost, 2),
                "old_price_tjs": round(old, 2),
                "new_price_tjs": round(new_price, 2),
                "markup_percent": pct,
                "profit_tjs": profit,
                "below_cost": is_below,
            })
    # limit preview size
    return {
        "scope": scope,
        "scope_id": scope_id,
        "new_percent": new_percent,
        "changed": changed,
        "below_cost": below_cost,
        "items": items[:200],
        "total_items": len(items),
    }


def log_markup_change(db: Session, *, scope: str, scope_id: int | None, old: float | None, new: float | None, admin_id: int | None, note: str | None = None):
    db.add(MarkupHistory(scope=scope, scope_id=scope_id, old_percent=old, new_percent=new, admin_id=admin_id, note=note))
