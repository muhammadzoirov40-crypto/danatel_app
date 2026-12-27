# -*- coding: utf-8 -*-
"""📈 Идоракунии наценка (global / game / product) + пешнамоиш + таърих."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog, Game, MarkupHistory, Product, User
from app.security import require_admin
from app.services.markup import (
    calc_retail, effective_markup_percent, get_settings, log_markup_change, preview_changes, recalc_all,
)
from app.services.pricing_engine import calculate_price

router = APIRouter(prefix="/api/admin/markup", tags=["admin-markup"], dependencies=[Depends(require_admin)])


class GlobalMarkupIn(BaseModel):
    percent: float = Field(..., ge=-95, le=1000)
    # Тағйири қоида танҳо пешнамоиш/танзим аст; татбиқи нарх амали алоҳида мебошад.
    apply: bool = False


class ScopeMarkupIn(BaseModel):
    percent: float | None = Field(None, ge=-95, le=1000)
    apply: bool = False


class PriceCalculateIn(BaseModel):
    """Параметрҳои пешнамоиш; ин endpoint ба база нарх намесабзонад."""

    purchase: float | None = Field(None, gt=0)
    rate: float | None = Field(None, gt=0)
    markup_percent: float = Field(0, ge=-100, le=1000)
    markup_fixed_tjs: float = Field(0, ge=-1000000, le=1000000)
    rounding: str = "0.01"
    rounding_mode: str = "nearest"
    min_price_tjs: float | None = Field(None, ge=0)
    min_margin_percent: float | None = Field(None, ge=-100, le=1000)
    manual_price_tjs: float | None = Field(None, gt=0)
    beautiful_ending: float | None = Field(None, ge=0, lt=1)


@router.get("/overview")
def markup_overview(db: Session = Depends(get_db)):
    s = get_settings(db)
    games = db.scalars(select(Game).order_by(Game.sort_order, Game.id)).all()
    # 🚀 ЯК запрос ба ҷои N (N = шумораи бозиҳо): ҳамаи маҳсулоти фаъол
    #    як дафъа хонда мешавад ва бо game_id гурӯҳбандӣ мешавад.
    active = db.scalars(select(Product).where(Product.is_active == True)).all()  # noqa: E712
    by_game: dict[int, list] = {}
    for p in active:
        by_game.setdefault(p.game_id, []).append(p)
    rows = []
    for g in games:
        prods = by_game.get(g.id, [])
        with_cost = [p for p in prods if float(p.cost_tjs or 0) > 0]
        with_override = [p for p in prods if p.markup_percent is not None]
        below = 0
        profit_sum = 0.0
        for p in with_cost:
            pct = effective_markup_percent(p, g, float(s.markup_percent or 0))
            retail = calc_retail(float(p.cost_tjs or 0), pct)
            profit = retail - float(p.cost_tjs or 0)
            profit_sum += profit
            if retail < float(p.cost_tjs or 0):
                below += 1
        rows.append({
            "id": g.id, "slug": g.slug, "name": g.name_tj or g.name_ru or g.name_en,
            "is_active": g.is_active,
            "markup_percent": float(g.markup_percent) if g.markup_percent is not None else None,
            "products_count": len(prods), "with_cost": len(with_cost),
            "product_overrides": len(with_override), "below_cost": below,
            "profit_sum": round(profit_sum, 2),
        })
    return {"global_percent": float(s.markup_percent or 0), "pricing_mode": s.pricing_mode, "games": rows}


@router.put("/global")
def set_global_markup(payload: GlobalMarkupIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    s = get_settings(db)
    old = float(s.markup_percent or 0)
    s.markup_percent = float(payload.percent)
    s.pricing_mode = "markup"
    log_markup_change(db, scope="global", scope_id=None, old=old, new=float(payload.percent), admin_id=admin.id)
    db.add(AuditLog(admin_id=admin.id, action="markup_global_set", entity="alu_settings", entity_id="1",
                    details=f"global {old}% -> {payload.percent}%"))
    result = {"ok": True, "old_percent": old, "new_percent": float(payload.percent)}
    if payload.apply:
        result["recalc"] = recalc_all(db)
    db.commit()
    return result


@router.put("/game/{game_id}")
def set_game_markup(game_id: int, payload: ScopeMarkupIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    game = db.get(Game, game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")
    old = float(game.markup_percent) if game.markup_percent is not None else None
    game.markup_percent = None if payload.percent is None else float(payload.percent)
    log_markup_change(db, scope="game", scope_id=game_id, old=old, new=game.markup_percent, admin_id=admin.id, note=game.slug)
    db.add(AuditLog(admin_id=admin.id, action="markup_game_set", entity="game", entity_id=str(game_id),
                    details=f"{game.slug}: {old} -> {game.markup_percent}"))
    result = {"ok": True, "game_id": game_id, "old_percent": old, "new_percent": game.markup_percent}
    if payload.apply:
        result["recalc"] = recalc_all(db, game_id=game_id)
    db.commit()
    return result


@router.put("/product/{product_id}")
def set_product_markup(product_id: int, payload: ScopeMarkupIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    pr = db.get(Product, product_id)
    if not pr:
        raise HTTPException(status_code=404, detail="Маҳсулот ёфт нашуд")
    old = float(pr.markup_percent) if pr.markup_percent is not None else None
    pr.markup_percent = None if payload.percent is None else float(payload.percent)
    log_markup_change(db, scope="product", scope_id=product_id, old=old, new=pr.markup_percent, admin_id=admin.id, note=f"game={pr.game_id}")
    db.add(AuditLog(admin_id=admin.id, action="markup_product_set", entity="product", entity_id=str(product_id),
                    details=f"{old} -> {pr.markup_percent}"))
    result = {"ok": True, "product_id": product_id, "old_percent": old, "new_percent": pr.markup_percent}
    if payload.apply:
        result["recalc"] = recalc_all(db, product_id=product_id)
    db.commit()
    return result


@router.post("/preview")
def preview_markup(payload: dict, db: Session = Depends(get_db)):
    scope = str(payload.get("scope") or "global")
    scope_id = payload.get("scope_id")
    new_percent = payload.get("percent")
    if scope not in ("global", "game", "product"):
        raise HTTPException(status_code=422, detail="scope нодуруст")
    if new_percent is not None:
        new_percent = float(new_percent)
        if new_percent < -95 or new_percent > 1000:
            raise HTTPException(status_code=422, detail="percent бояд аз -95 то 1000 бошад")
    res = preview_changes(db, scope=scope, scope_id=int(scope_id) if scope_id is not None else None, new_percent=new_percent)
    db.rollback()
    return res


@router.post("/calculate")
def calculate_markup(payload: PriceCalculateIn):
    """Ҳисоби муфассали пешнамоиш бе тағйири нарх ё журнал."""
    result = calculate_price(**payload.model_dump())
    if not result.ok:
        return {
            "ok": False,
            "error": result.error,
            "formula": result.formula,
        }
    return {
        "ok": True,
        "price_tjs": float(result.price_tjs),
        "purchase_tjs": float(result.purchase_tjs),
        "margin_tjs": float(result.margin_tjs),
        "margin_percent": float(result.margin_percent),
        "formula": result.formula,
        "overridden": result.overridden,
    }


@router.post("/recalc")
def recalc_markup(game_id: int | None = Query(None), db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    res = recalc_all(db, game_id=game_id)
    db.add(AuditLog(admin_id=admin.id, action="markup_recalc", entity="product", entity_id=str(game_id or "all"), details=str(res)))
    db.commit()
    return {"ok": True, **res}


@router.get("/history")
def markup_history(limit: int = Query(100, ge=1, le=500), db: Session = Depends(get_db)):
    rows = db.scalars(select(MarkupHistory).order_by(MarkupHistory.id.desc()).limit(limit)).all()
    return {"items": [
        {"id": r.id, "scope": r.scope, "scope_id": r.scope_id,
         "old_percent": float(r.old_percent) if r.old_percent is not None else None,
         "new_percent": float(r.new_percent) if r.new_percent is not None else None,
         "admin_id": r.admin_id, "note": r.note,
         "created_at": r.created_at.isoformat() if r.created_at else None}
        for r in rows
    ]}


@router.get("/products")
def markup_products(game_id: int = Query(...), db: Session = Depends(get_db)):
    s = get_settings(db)
    game = db.get(Game, game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")
    products = db.scalars(select(Product).where(Product.game_id == game_id).order_by(Product.sort_order, Product.id)).all()
    items = []
    for p in products:
        cost = float(p.cost_tjs or 0)
        pct = effective_markup_percent(p, game, float(s.markup_percent or 0))
        retail = calc_retail(cost, pct) if cost > 0 else float(p.price_tjs or 0)
        profit = round(retail - cost, 2) if cost > 0 else None
        src = "product" if p.markup_percent is not None else ("game" if game.markup_percent is not None else "global")
        items.append({
            "id": p.id, "name": p.name_tj, "sku": p.sku, "provider": p.provider, "is_active": p.is_active,
            "amount": p.amount, "cost_tjs": round(cost, 2), "price_tjs": round(float(p.price_tjs or 0), 2),
            "effective_markup_percent": pct, "markup_source": src,
            "product_markup_percent": float(p.markup_percent) if p.markup_percent is not None else None,
            "profit_tjs": profit, "below_cost": (cost > 0 and retail < cost),
        })
    return {"game": {"id": game.id, "slug": game.slug, "name": game.name_tj,
                     "markup_percent": float(game.markup_percent) if game.markup_percent is not None else None},
            "global_percent": float(s.markup_percent or 0), "items": items}
