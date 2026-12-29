# -*- coding: utf-8 -*-
"""📈 Идоракунии наценка (global / game / product) + пешнамоиш + таърих."""
from __future__ import annotations

import asyncio
from decimal import Decimal, InvalidOperation
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog, Game, MarkupHistory, PricingChange, PricingPending, PricingRule, Product, User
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


class ManualPriceIn(BaseModel):
    """Нархи дастии як маҳсулот; None override-ро хомӯш мекунад."""

    price_tjs: Decimal | None = Field(None, gt=0)
    confirm_large_change: bool = False

    @field_validator("price_tjs")
    @classmethod
    def _max_two_decimals(cls, value: Decimal | None):
        if value is not None and abs(value.as_tuple().exponent) > 2:
            raise ValueError("price_tjs must have at most 2 decimal places")
        return value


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


class PricingRuleIn(BaseModel):
    provider: str | None = None
    game_id: int | None = None
    product_id: int | None = None
    purchase_currency: str = Field("TJS", min_length=3, max_length=8)
    exchange_rate: float | None = Field(None, gt=0)
    exchange_rate_source: str = Field("manual", min_length=1, max_length=32)
    markup_percent: float = Field(0, ge=-100, le=1000)
    markup_fixed_tjs: float = Field(0, ge=-1000000, le=1000000)
    rounding_step: str = "0.01"
    rounding_mode: str = "nearest"
    min_price_tjs: float | None = Field(None, ge=0)
    min_margin_percent: float | None = Field(None, ge=-100, le=1000)
    manual_price_tjs: float | None = Field(None, gt=0)
    manual_override: bool = False
    auto_mode: str = Field("off", pattern="^(off|notify|auto)$")
    schedule_minutes: int = Field(60, ge=5, le=10080)
    change_threshold_percent: float = Field(20, ge=0, le=1000)
    daily_apply_limit: int = Field(1, ge=0, le=1000)


class ApplySelectedIn(BaseModel):
    product_ids: list[int] = Field(..., min_length=1, max_length=500)
    confirm: bool = False
    reason: str = Field("manual", min_length=1, max_length=24)


class AutoRunIn(BaseModel):
    provider: str = Field(..., min_length=1, max_length=32)
    dry_run: bool = True


class PendingApplyIn(BaseModel):
    pending_ids: list[int] = Field(..., min_length=1, max_length=500)
    confirm: bool = False


_auto_lock = asyncio.Lock()


def _rule_scope(rule: PricingRule) -> str:
    if rule.product_id is not None:
        return "product"
    if rule.game_id is not None:
        return "game"
    if rule.provider:
        return "provider"
    return "global"


def _rule_for(db: Session, product: Product) -> PricingRule | None:
    """Қоидаи дорои афзалияти product → game → provider → global."""
    q = select(PricingRule).where(
        or_(PricingRule.product_id == product.id,
            PricingRule.game_id == product.game_id,
            PricingRule.provider == (product.provider or ""),
            (PricingRule.product_id.is_(None) & PricingRule.game_id.is_(None) & PricingRule.provider.is_(None)))
    )
    rules = db.scalars(q).all()
    rank = {"product": 4, "game": 3, "provider": 2, "global": 1}
    matching = [r for r in rules if (
        (r.product_id == product.id) or
        (r.product_id is None and r.game_id == product.game_id) or
        (r.product_id is None and r.game_id is None and r.provider == (product.provider or "")) or
        (r.product_id is None and r.game_id is None and r.provider in (None, ""))
    )]
    return max(matching, key=lambda r: rank[_rule_scope(r)], default=None)


def _rule_to_dict(rule: PricingRule) -> dict:
    return {c: getattr(rule, c) for c in (
        "id", "provider", "game_id", "product_id", "purchase_currency", "exchange_rate",
        "exchange_rate_source", "markup_percent", "markup_fixed_tjs", "rounding_step",
        "rounding_mode", "min_price_tjs", "min_margin_percent", "manual_price_tjs",
        "manual_override", "auto_mode", "schedule_minutes", "change_threshold_percent",
        "daily_apply_limit", "updated_by")}


@router.get("/rules")
def pricing_rules(db: Session = Depends(get_db)):
    return {"items": [_rule_to_dict(r) for r in db.scalars(select(PricingRule).order_by(PricingRule.id)).all()]}


@router.put("/rules")
def upsert_pricing_rule(payload: PricingRuleIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if sum(v is not None for v in (payload.game_id, payload.product_id)) > 1:
        raise HTTPException(status_code=422, detail="Қоида танҳо барои як сатҳ буда метавонад")
    if payload.rounding_step not in {"0.01", "0.10", "0.50", "1"}:
        raise HTTPException(status_code=422, detail="rounding_step нодуруст аст")
    if payload.rounding_mode not in {"up", "down", "nearest"}:
        raise HTTPException(status_code=422, detail="rounding_mode нодуруст аст")
    provider = payload.provider or None
    q = select(PricingRule)
    if payload.product_id is not None:
        q = q.where(PricingRule.product_id == payload.product_id)
    elif payload.game_id is not None:
        q = q.where(PricingRule.product_id.is_(None), PricingRule.game_id == payload.game_id)
    elif provider:
        q = q.where(PricingRule.product_id.is_(None), PricingRule.game_id.is_(None), PricingRule.provider == provider)
    else:
        q = q.where(PricingRule.product_id.is_(None), PricingRule.game_id.is_(None), PricingRule.provider.is_(None))
    rule = db.scalars(q).first() or PricingRule()
    db.add(rule)
    for key, value in payload.model_dump().items():
        setattr(rule, key, value or None if key == "provider" else value)
    rule.updated_by = admin.id
    db.add(AuditLog(admin_id=admin.id, action="pricing_rule_upsert", entity="pricing_rule", entity_id=str(rule.id or "new"), details=_rule_scope(rule)))
    db.commit()
    db.refresh(rule)
    return {"ok": True, "rule": _rule_to_dict(rule)}


def _calculate_product(db: Session, product: Product):
    rule = _rule_for(db, product)
    if rule is None:
        return None, "missing_rule"
    result = calculate_price(
        purchase=float(product.cost_tjs or 0), rate=float(rule.exchange_rate or 0),
        markup_percent=float(rule.markup_percent or 0), markup_fixed_tjs=float(rule.markup_fixed_tjs or 0),
        rounding=rule.rounding_step, rounding_mode=rule.rounding_mode,
        min_price_tjs=rule.min_price_tjs, min_margin_percent=rule.min_margin_percent,
        manual_price_tjs=rule.manual_price_tjs if rule.manual_override else None,
    )
    return result, rule


@router.get("/pending")
def pricing_pending(db: Session = Depends(get_db)):
    rows = db.scalars(select(PricingPending).where(PricingPending.status == "pending").order_by(PricingPending.id.desc()).limit(500)).all()
    return {"items": [{
        "id": row.id, "product_id": row.product_id, "old_price_tjs": float(row.old_price_tjs),
        "proposed_price_tjs": float(row.proposed_price_tjs), "purchase_tjs": float(row.purchase_tjs) if row.purchase_tjs is not None else None,
        "exchange_rate": float(row.exchange_rate) if row.exchange_rate is not None else None,
        "reason": row.reason, "created_at": row.created_at.isoformat() if row.created_at else None,
    } for row in rows]}


@router.post("/auto-run")
async def pricing_auto_run(payload: AutoRunIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Як даври бехатари sync. Пешфарз dry-run аст ва нархро намеёбад."""
    async with _auto_lock:
        rule = db.scalars(select(PricingRule).where(
            PricingRule.provider == payload.provider,
            PricingRule.product_id.is_(None), PricingRule.game_id.is_(None),
        ).order_by(PricingRule.id.desc())).first()
        if rule is None or rule.auto_mode == "off":
            return {"ok": True, "status": "disabled", "provider": payload.provider, "changed": 0, "pending": 0}
        if payload.provider != "fireloot":
            return {"ok": False, "status": "unsupported_provider", "provider": payload.provider, "changed": 0, "pending": 0}
        from app.routers.lookup import _fireloot
        if not _fireloot.configured:
            raise HTTPException(status_code=503, detail="FireLoot API танзим нашудааст")
        try:
            catalog = await _fireloot.products()
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            raise HTTPException(status_code=502, detail="FireLoot ҳоло дастрас нест") from exc
        products = {p.sku: p for p in db.scalars(select(Product).where(Product.sku != ""))}
        changed = 0
        pending = 0
        skipped = 0
        errors = 0
        batch_id = uuid4().hex
        for item in catalog:
            sku = str(item.get("sku") or "")
            product = products.get(sku)
            if product is None or not product.is_active:
                skipped += 1
                continue
            try:
                purchase_usd = float(item.get("price") or 0)
            except (TypeError, ValueError):
                errors += 1
                continue
            effective = _rule_for(db, product) or rule
            result = calculate_price(
                purchase=purchase_usd, rate=float(effective.exchange_rate or 0),
                markup_percent=float(effective.markup_percent or 0), markup_fixed_tjs=float(effective.markup_fixed_tjs or 0),
                rounding=effective.rounding_step, rounding_mode=effective.rounding_mode,
                min_price_tjs=effective.min_price_tjs, min_margin_percent=effective.min_margin_percent,
                manual_price_tjs=effective.manual_price_tjs if effective.manual_override else None,
            )
            if not result.ok:
                errors += 1
                continue
            old = float(product.price_tjs or 0)
            new = float(result.price_tjs)
            delta_pct = abs(new - old) / old * 100 if old else 100.0
            threshold = float(effective.change_threshold_percent or 20)
            if payload.dry_run:
                pending += 1
                continue
            if rule.auto_mode == "notify" or delta_pct > threshold:
                exists = db.scalars(select(PricingPending).where(PricingPending.product_id == product.id, PricingPending.status == "pending")).first()
                if not exists:
                    db.add(PricingPending(product_id=product.id, old_price_tjs=old, proposed_price_tjs=new,
                                          purchase_tjs=float(result.purchase_tjs), exchange_rate=float(effective.exchange_rate),
                                          reason="dry_run" if payload.dry_run else ("notify" if rule.auto_mode == "notify" else "threshold")))
                    pending += 1
                continue
            product.cost_tjs = float(result.purchase_tjs)
            product.price_tjs = new
            db.add(PricingChange(batch_id=batch_id, product_id=product.id, old_price_tjs=old,
                                 new_price_tjs=new, purchase_tjs=float(result.purchase_tjs),
                                 exchange_rate=float(effective.exchange_rate), reason="auto", admin_id=admin.id))
            changed += 1
        db.add(AuditLog(admin_id=admin.id, action="pricing_auto_run", entity="provider", entity_id=payload.provider,
                        details=f"changed={changed};pending={pending};errors={errors};dry_run={payload.dry_run}"))
        db.commit()
        return {"ok": True, "status": "dry_run" if payload.dry_run else "completed", "provider": payload.provider,
                "changed": changed, "pending": pending, "skipped": skipped, "errors": errors}


@router.post("/pending/apply")
def apply_pending_prices(payload: PendingApplyIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if not payload.confirm:
        raise HTTPException(status_code=400, detail="Барои татбиқ confirm=true лозим аст")
    rows = db.scalars(select(PricingPending).where(PricingPending.id.in_(payload.pending_ids), PricingPending.status == "pending")).all()
    if len(rows) != len(set(payload.pending_ids)):
        raise HTTPException(status_code=409, detail="Баъзе pending-ҳо аллакай ҳал шудаанд")
    batch_id = uuid4().hex
    for row in rows:
        product = db.get(Product, row.product_id)
        if product is None or abs(float(product.price_tjs or 0) - float(row.old_price_tjs)) >= 0.001:
            db.rollback()
            raise HTTPException(status_code=409, detail="Нархи маҳсулот пеш аз pending дастӣ тағйир ёфтааст")
    for row in rows:
        product = db.get(Product, row.product_id)
        product.price_tjs = float(row.proposed_price_tjs)
        db.add(PricingChange(batch_id=batch_id, product_id=product.id, old_price_tjs=float(row.old_price_tjs),
                             new_price_tjs=float(row.proposed_price_tjs), purchase_tjs=row.purchase_tjs,
                             exchange_rate=row.exchange_rate, reason="pending", admin_id=admin.id))
        row.status = "applied"
        row.resolved_by = admin.id
    db.add(AuditLog(admin_id=admin.id, action="pricing_pending_apply", entity="pricing_pending", entity_id=batch_id, details=str(len(rows))))
    db.commit()
    return {"ok": True, "batch_id": batch_id, "applied": len(rows)}


@router.post("/apply-selected")
def apply_selected_prices(payload: ApplySelectedIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    if not payload.confirm:
        raise HTTPException(status_code=400, detail="Барои татбиқ confirm=true лозим аст")
    products = db.scalars(select(Product).where(Product.id.in_(payload.product_ids))).all()
    if len(products) != len(set(payload.product_ids)):
        raise HTTPException(status_code=404, detail="Як маҳсулот ёфт нашуд")
    calculations = []
    for product in products:
        result, rule = _calculate_product(db, product)
        if not result or not result.ok:
            db.rollback()
            raise HTTPException(status_code=422, detail=f"Маҳсулоти {product.id}: {getattr(result, 'error', rule)}")
        calculations.append((product, result, float(product.price_tjs or 0), rule))
    batch_id = uuid4().hex
    changed = 0
    for product, result, old, rule in calculations:
        if abs(old - float(result.price_tjs)) < 0.001:
            continue
        product.price_tjs = float(result.price_tjs)
        changed += 1
        db.add(PricingChange(batch_id=batch_id, product_id=product.id, old_price_tjs=old,
                             new_price_tjs=float(result.price_tjs), purchase_tjs=float(result.purchase_tjs),
                             exchange_rate=float(rule.exchange_rate), reason=payload.reason, admin_id=admin.id))
    db.add(AuditLog(admin_id=admin.id, action="pricing_apply_selected", entity="product", entity_id=batch_id, details=str(changed)))
    db.commit()
    return {"ok": True, "batch_id": batch_id, "changed": changed}


@router.post("/rollback-last")
def rollback_last_prices(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    last = db.scalars(select(PricingChange).where(PricingChange.rolled_back == False).order_by(PricingChange.id.desc()).limit(1)).first()  # noqa: E712
    if last is None:
        raise HTTPException(status_code=404, detail="Тағйири қобили баргардондан нест")
    rows = db.scalars(select(PricingChange).where(PricingChange.batch_id == last.batch_id, PricingChange.rolled_back == False)).all()
    for row in rows:
        product = db.get(Product, row.product_id)
        if product is None or abs(float(product.price_tjs or 0) - float(row.new_price_tjs)) >= 0.001:
            db.rollback()
            raise HTTPException(status_code=409, detail="Нархи маҳсулот баъди татбиқ дастӣ тағйир ёфтааст")
    for row in rows:
        product = db.get(Product, row.product_id)
        product.price_tjs = float(row.old_price_tjs)
        row.rolled_back = True
    db.add(AuditLog(admin_id=admin.id, action="pricing_rollback", entity="pricing_change", entity_id=last.batch_id, details=str(len(rows))))
    db.commit()
    return {"ok": True, "batch_id": last.batch_id, "restored": len(rows)}


async def pricing_auto_loop() -> None:
    """Scheduler-и умумӣ; танҳо ҳангоми PRICING_AUTO_ENABLED=true фаъол мешавад."""
    from app.config import settings
    from app.database import SessionLocal

    await asyncio.sleep(90)
    while True:
        interval = max(int(getattr(settings, "PRICING_AUTO_INTERVAL_MINUTES", 60) or 60), 5)
        if getattr(settings, "PRICING_AUTO_ENABLED", False):
            try:
                with SessionLocal() as db:
                    admin = db.scalars(select(User).where(User.is_admin == True).order_by(User.id)).first()  # noqa: E712
                    providers = db.scalars(select(PricingRule.provider).where(
                        PricingRule.provider.is_not(None), PricingRule.auto_mode != "off"
                    ).distinct()).all()
                if admin:
                    for provider in providers:
                        with SessionLocal() as db:
                            current_admin = db.get(User, admin.id)
                            if current_admin:
                                await pricing_auto_run(AutoRunIn(provider=str(provider), dry_run=False), db, current_admin)
            except Exception:  # noqa: BLE001
                import logging
                logging.getLogger("pricing").warning("pricing auto-run ноком шуд", exc_info=True)
        await asyncio.sleep(interval * 60)


@router.get("/overview")
def markup_overview(db: Session = Depends(get_db)):
    s = get_settings(db)
    games = db.scalars(select(Game).order_by(Game.sort_order, Game.id)).all()
    manual_prices = {
        int(product_id): float(price)
        for product_id, price in db.execute(
            select(PricingRule.product_id, PricingRule.manual_price_tjs).where(
                PricingRule.product_id.is_not(None),
                PricingRule.manual_override == True,  # noqa: E712
                PricingRule.manual_price_tjs.is_not(None),
            )
        ).all()
    }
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
            retail = manual_prices.get(p.id, calc_retail(float(p.cost_tjs or 0), pct))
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


@router.put("/product/{product_id}/manual-price")
def set_manual_product_price(
    product_id: int,
    payload: ManualPriceIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Нархи як маҳсулотро дастӣ мегузорад ё override-и онро хомӯш мекунад."""
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Маҳсулот ёфт нашуд")

    rule = db.scalars(select(PricingRule).where(
        PricingRule.product_id == product_id,
        PricingRule.game_id.is_(None),
        PricingRule.provider.is_(None),
    )).first()
    if rule is None:
        rule = PricingRule(product_id=product_id)
        db.add(rule)

    old_price = float(product.price_tjs or 0)
    if payload.price_tjs is None:
        rule.manual_price_tjs = None
        rule.manual_override = False
        game = db.get(Game, product.game_id)
        settings = get_settings(db)
        next_price = calc_retail(float(product.cost_tjs or 0), effective_markup_percent(product, game, float(settings.markup_percent or 0))) if float(product.cost_tjs or 0) > 0 else old_price
        reason = "manual_clear"
    else:
        try:
            raw_price = Decimal(str(payload.price_tjs))
        except (InvalidOperation, ValueError):
            raise HTTPException(status_code=422, detail="Нарх бояд рақами дуруст бошад")
        if raw_price <= 0 or abs(raw_price.as_tuple().exponent) > 2:
            raise HTTPException(status_code=422, detail="Нарх бояд аз 0 зиёд ва бо ҳадди 2 рақам пас аз вергул бошад")
        next_price = float(raw_price.quantize(Decimal("0.01")))
        if old_price > 0 and abs(next_price - old_price) / old_price > 0.30 and not payload.confirm_large_change:
            raise HTTPException(status_code=409, detail="Тағйири нарх аз 30% зиёд аст; тасдиқи иловагӣ лозим")
        rule.manual_price_tjs = next_price
        rule.manual_override = True
        reason = "manual"

    product.price_tjs = next_price
    db.flush()
    if abs(old_price - next_price) >= 0.001:
        db.add(PricingChange(
            batch_id=uuid4().hex,
            product_id=product.id,
            old_price_tjs=old_price,
            new_price_tjs=next_price,
            purchase_tjs=float(product.cost_tjs or 0) if product.cost_tjs else None,
            reason=reason,
            admin_id=admin.id,
        ))
    db.add(AuditLog(
        admin_id=admin.id,
        action="pricing_manual_price_set",
        entity="product",
        entity_id=str(product_id),
        details=f"{old_price} -> {next_price}; override={rule.manual_override}",
    ))
    db.commit()
    return {
        "ok": True,
        "product_id": product_id,
        "price_tjs": next_price,
        "manual_override": bool(rule.manual_override),
    }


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
        "purchase_tjs": float(result.purchase_tjs) if result.purchase_tjs is not None else None,
        "margin_tjs": float(result.margin_tjs) if result.margin_tjs is not None else None,
        "margin_percent": float(result.margin_percent) if result.margin_percent is not None else None,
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
        product_rule = db.scalars(select(PricingRule).where(
            PricingRule.product_id == p.id,
            PricingRule.game_id.is_(None),
            PricingRule.provider.is_(None),
        )).first()
        pct = effective_markup_percent(p, game, float(s.markup_percent or 0))
        manual_override = bool(product_rule and product_rule.manual_override and product_rule.manual_price_tjs is not None)
        manual_price = float(product_rule.manual_price_tjs) if manual_override else None
        retail = manual_price if manual_price is not None else (calc_retail(cost, pct) if cost > 0 else float(p.price_tjs or 0))
        profit = round(retail - cost, 2) if cost > 0 else None
        src = "manual" if manual_override else ("product" if p.markup_percent is not None else ("game" if game.markup_percent is not None else "global"))
        items.append({
            "id": p.id, "name": p.name_tj, "sku": p.sku, "provider": p.provider, "is_active": p.is_active,
            "amount": p.amount, "cost_tjs": round(cost, 2), "price_tjs": round(retail, 2),
            "effective_markup_percent": pct, "markup_source": src,
            "product_markup_percent": float(p.markup_percent) if p.markup_percent is not None else None,
            "manual_price_tjs": manual_price,
            "manual_override": manual_override,
            "profit_tjs": profit, "below_cost": (cost > 0 and retail < cost),
        })
    return {"game": {"id": game.id, "slug": game.slug, "name": game.name_tj,
                     "markup_percent": float(game.markup_percent) if game.markup_percent is not None else None},
            "global_percent": float(s.markup_percent or 0), "items": items}
