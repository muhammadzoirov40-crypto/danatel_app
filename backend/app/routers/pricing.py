# -*- coding: utf-8 -*-
"""
💱 Як рақам (%) → ҲАМАИ нархҳо (талаби соҳиб, 31.10.2026).

POST /api/admin/products/adjust-prices   {"percent": 15, "mode": "current"}
  · mode="current" → ҳамаи маҳсулотҳои бо нархи мусбат: price_tjs × (1 + percent/100)
  · mode="cost"    → танҳо аз НАРХИ ХАРИД (cost_tjs, 0% фоиз): price = cost × (1 + p/100)
                     — такрории ҳамон % НАРХРО ДУБОРА НАМЕТОБОНАД (пойдор)
  · ҳисоб бо Decimal + ROUND_HALF_UP (пул дақиқ, бе хатогии float)
  · percent = 0 → ҳеҷ чиз намешавад (бе AuditLog)
  · баргардонидан = %-и манфӣ (масалан -9.09 → ҳамон нархи пешина)
  · ҳар дафъа AuditLog → дар панели админ ва логҳо намоён

POST /api/admin/products/fill-costs   {"rate": 11}
  · 💲 Нархи харид = FireLoot $ × курс (валюти худатон) барои ҳамаи sku-дорҳо
"""
from __future__ import annotations

import asyncio
import random
from decimal import ROUND_HALF_UP, Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog, Game, PricingRule, Product
from app.routers.lookup import _fireloot
from app.security import require_admin
from app.services.delivery import _alu, _alu_configured

router = APIRouter(
    prefix="/api/admin",
    tags=["admin-pricing"],
    dependencies=[Depends(require_admin)],
)


class PricesAdjustIn(BaseModel):
    percent: float = Field(..., description="Масалан +15 (баланд) ё -10 (арзон)")
    # "current" = аз нархи ҷорӣ · "cost" = аз нархи харид (0% фоиз, пойдор)
    mode: str = "current"


def _apply_percent(db: Session, percent: float, mode: str = "current") -> int:
    """Худи амал: ҳамаи нархҳоро мекобад. БЕ commit — барои санҷиш rollback.
    Бармегардонад: чанд маҳсулот иваз шуд.
    mode="cost" → асос = cost_tjs (нархи харид); маҳсулоти бе харид дароз мемонад."""
    factor = Decimal(1) + (Decimal(str(percent)) / Decimal(100))
    products = db.scalars(select(Product)).all()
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
    updated = 0
    for pr in products:
        if pr.id in manual_ids:
            continue
        if mode == "cost":
            base = Decimal(str(pr.cost_tjs or 0))
        else:
            base = Decimal(str(pr.price_tjs or 0))
        if base <= 0:
            continue
        new = (base * factor).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if new <= 0:
            continue
        if new == Decimal(str(pr.price_tjs or 0)):
            continue
        pr.price_tjs = float(new)
        updated += 1
    return updated


@router.post("/products/adjust-prices")
def adjust_prices(payload: PricesAdjustIn, db: Session = Depends(get_db)):
    p = float(payload.percent)
    if p != p or abs(p) > 100000:  # NaN / Inf
        raise HTTPException(status_code=422, detail="percent нодуруст")
    if not (-95.0 <= p <= 1000.0):
        raise HTTPException(
            status_code=422, detail="percent бояд аз -95 то +1000 бошад"
        )
    mode = payload.mode if payload.mode in ("current", "cost") else "current"
    if p == 0:
        return {"updated": 0, "percent": 0.0, "mode": mode}

    updated = _apply_percent(db, p, mode)
    db.add(
        AuditLog(
            action="prices_adjusted",
            entity="product",
            entity_id="all",
            details=(
                f"{updated}× price_tjs ×{1 + p / 100:.4f} ({p:+g}%, mode={mode})"
            ),
        )
    )
    db.commit()
    return {"updated": updated, "percent": p, "mode": mode}


# =====================================================================
# 💲 НАРХИ ХАРИД = FireLoot $ × курс (барои ҳисоби ФОИДА)
# =====================================================================


class FillCostsIn(BaseModel):
    rate: float = Field(..., gt=0, le=10000, description="Курси USD → сомонӣ")


@router.post("/products/fill-costs")
async def fill_costs(payload: FillCostsIn, db: Session = Depends(get_db)):
    """Пур кардани cost_tjs барои ҳамаи маҳсулотҳои бо sku:
    cost = нархи воқеии FireLoot ($) × курси худатон. AuditLog → дар логҳо."""
    if not _fireloot.configured:
        raise HTTPException(status_code=400, detail="FireLoot API танзим нашудааст")
    try:
        items = await _fireloot.products()
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=502, detail=f"FireLoot дастрас нест ({exc.__class__.__name__})"
        )

    usd_by_sku: dict[str, float] = {}
    for it in items:
        sku = str(it.get("sku") or "")
        usd = float(it.get("price") or 0)
        if sku and usd > 0:
            usd_by_sku.setdefault(sku, usd)

    rate = Decimal(str(payload.rate))
    updated = 0
    for pr in db.scalars(select(Product).where(Product.sku != "")).all():
        usd = usd_by_sku.get(pr.sku or "")
        if not usd:
            continue
        pr.cost_tjs = float(
            (Decimal(str(usd)) * rate).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
        )
        updated += 1

    if updated:
        db.add(
            AuditLog(
                action="costs_filled",
                entity="product",
                entity_id="all",
                details=f"{updated}× cost_tjs = USD × {payload.rate:g}",
            )
        )
        db.commit()
    return {"updated": updated, "rate": payload.rate}


# =====================================================================
# 💠 НАРХИ ХАРИДИ ALU = ALU $ × курс (ФОИДАИ бозиҳои ALU)
# =====================================================================


@router.post("/products/fill-alu-costs")
async def fill_alu_costs(payload: FillCostsIn, db: Session = Depends(get_db)):
    """Пур кардани cost_tjs барои ҳамаи маҳсулотҳои provider=aluu:
    cost = нархи воқеии ALU ($) × курси шумо.
    ✅ РОЙГОН: /api/store/* quota надорад (танҳо game-check quota дорад).
    Мувофиқат: `sku`-и мо == `providerDenom`-и ALU (санҷиш: 100%)."""
    if not _alu_configured():
        raise HTTPException(status_code=400, detail="ALU API танзим нашудааст")

    # 1) ҳамаи кодҳои ALU: sku = "<code>|<denom>" → "code".
    #    ⚠️ Ислоҳии 13.12.2026: қаблан `Game.slug` («pubg-mobile») ба
    #    /api/v.1/products/* endpoint-и расмии коди ALU аст
    #    («pubgm») мехоҳад → count=0 → 0 маҳсулот пур мешуд.
    codes = sorted({
        (s or "").split("|", 1)[0]
        for (s,) in db.execute(
            select(Product.sku).where(Product.provider == "aluu", Product.sku != "")
        ).all()
        if s and "|" in s
    })
    if not codes:
        return {"updated": 0, "rate": payload.rate, "games": 0, "errors": 0}

    # ⚠️ Транзаксияро БАЛОБАН: fetch-и дароз (дақиқаҳо бо 429-backoff) вагарна
    #    PostgreSQL-ро «idle-in-transaction timeout» мекушад. `codes` аллакай
    #    ба рӯҳамон баромадааст → rollback бехатар; баъдан аз сари нав мекушем.
    db.rollback()

    # 2) Нархи зиндаи ALU ($) — ҳамзамон (6), ройгон, бе quota.
    #    ⚠️ ALU store = 429 "Too many requests from this IP" → retry + backoff
    #    (бо jitter), пас ГУЗАРИШИ ДУЮМ СУСТ барои номуваффақҳо.
    sem = asyncio.Semaphore(6)
    usd_by_key: dict[tuple[str, str], float] = {}
    retried = 0
    failed: set[str] = set()

    def _store(code: str, data: dict) -> None:
        for it in data.get("data") or []:
            if not isinstance(it, dict):
                continue
            denom = str(it.get("Pack") or it.get("providerDenom") or "")
            usd = float(it.get("price") or 0)
            if denom and usd > 0:
                usd_by_key[(code, denom)] = usd

    async def _get(code: str, tries: int) -> dict | None:
        """Нархи ALU ё None. 429 → backoff; хатогии дигар (404) → None."""
        nonlocal retried
        for attempt in range(tries):
            try:
                return await _alu("GET", f"/api/v.1/products/{code}", timeout=25.0)
            except Exception as exc:  # noqa: BLE001
                msg = str(exc).lower()
                if "too many requests" in msg or "429" in msg:
                    retried += 1
                    await asyncio.sleep(1.5 * (attempt + 1) + random.random() * 1.5)
                    continue
                return None
        return None

    async def _fetch(code: str) -> None:
        async with sem:
            data = await _get(code, 6)
        if data is None:
            failed.add(code)
            return
        _store(code, data)

    await asyncio.gather(*(_fetch(c) for c in codes))

    # 🔄 Гузариши дуюм: ТАНҲО номуваффақҳо — СУСТ, як-ба-як (20s иҷозат
    #    диҳед bucket пур шавад). Омехтаи 4 давр хеле дароз мешуд.
    if failed:
        await asyncio.sleep(20)
        todo = sorted(failed)
        failed.clear()
        for code in todo:
            for _attempt in range(2):
                data = await _get(code, 1)
                if data is not None:
                    _store(code, data)
                    break
                await asyncio.sleep(5.0)
            else:
                failed.add(code)
            await asyncio.sleep(1.5)

    errors = len(failed)

    # 3) синхрон: sku = "<code>|<denom>" → cost = $ × курс
    rate = Decimal(str(payload.rate))
    updated = 0
    rows = db.execute(
        select(Product, Game.slug)
        .join(Game, Game.id == Product.game_id)
        .where(Product.provider == "aluu", Product.is_active)
    ).all()
    for pr, _slug in rows:
        code, _, denom = (pr.sku or "").partition("|")
        usd = usd_by_key.get((code, denom)) if code and denom else None
        if not usd:
            continue
        pr.cost_tjs = float(
            (Decimal(str(usd)) * rate).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
        )
        updated += 1

    if updated:
        db.add(
            AuditLog(
                action="alu_costs_filled",
                entity="product",
                entity_id="all",
                details=f"{updated}× cost_tjs = ALU USD × {payload.rate:g}",
            )
        )
        db.commit()
    return {
        "updated": updated,
        "rate": payload.rate,
        "games": len(codes),
        "matched": len(usd_by_key),
        "errors": errors,
        "retried": retried,
    }
