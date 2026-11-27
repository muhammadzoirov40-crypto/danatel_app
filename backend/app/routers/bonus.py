"""
🎁 Роутерҳои бонуси рӯзона.

  • Админ (require_admin): /api/admin/bonus-tiers — CRUD-и сатҳҳо
  • Корбар (auth):          /api/bonus/today, /api/bonus/history
    Ҳар корбар ТАНҲО маълумоти худашро мебинад.
"""
from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BonusTier, DailyBonusClaim, User
from app.schemas.bonus import (
    BonusHistoryItemOut,
    BonusTierCreate,
    BonusTierInfoOut,
    BonusTierOut,
    BonusTierUpdate,
    BonusTodayOut,
)
from app.security import get_current_user, require_admin
from app.services.daily_bonus import (
    check_and_grant_daily_bonus,
    next_dushanbe_midnight_iso,
)

# =====================================================================
# 🛠️ АДМИН — /api/admin/bonus-tiers (танҳо админ)
# =====================================================================
admin_router = APIRouter(
    prefix="/api/admin/bonus-tiers",
    tags=["admin-bonus"],
    dependencies=[Depends(require_admin)],
)

_MAX_TIERS = 10


def _positive(value, name: str) -> None:
    """Санҷиши > 0 бо паёми тоҷикӣ."""
    if value is None:
        return
    try:
        if float(value) <= 0:
            raise ValueError
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=422,
            detail=f"{name} бояд аз сифат зиёд бошад",
        )


@admin_router.get("", response_model=list[BonusTierOut])
def admin_list_tiers(db: Session = Depends(get_db)):
    """Рӯйхати ҲАМАИ сатҳҳо (фаъол ва ғайрифаъол)."""
    return list(
        db.scalars(
            select(BonusTier).order_by(
                BonusTier.threshold_amount.asc(), BonusTier.id.asc()
            )
        ).all()
    )


@admin_router.post("", response_model=BonusTierOut, status_code=201)
def admin_create_tier(payload: BonusTierCreate, db: Session = Depends(get_db)):
    _positive(payload.threshold_amount, "Сатҳи расидан")
    _positive(payload.bonus_amount, "Маблағи бонус")

    total = db.scalar(select(func.count()).select_from(BonusTier)) or 0
    if total >= _MAX_TIERS:
        raise HTTPException(
            status_code=422,
            detail=f"Ҳадди ақал {_MAX_TIERS} сатҳ — зиёдаш нодуруст аст",
        )

    conflict = db.scalar(
        select(BonusTier).where(
            BonusTier.is_active.is_(True),
            BonusTier.threshold_amount == payload.threshold_amount,
        )
    )
    if conflict is not None:
        raise HTTPException(
            status_code=422,
            detail=(
                "Чунин сатҳи фаъол аллакай мавҷудаст — "
                "арзиши дигар интихоб кунед"
            ),
        )

    tier = BonusTier(
        threshold_amount=payload.threshold_amount,
        bonus_amount=payload.bonus_amount,
        sort_order=payload.sort_order,
        is_active=True,
    )
    db.add(tier)
    db.commit()
    db.refresh(tier)
    return tier


@admin_router.patch("/{tier_id}", response_model=BonusTierOut)
def admin_update_tier(
    tier_id: int, payload: BonusTierUpdate, db: Session = Depends(get_db)
):
    tier = db.get(BonusTier, tier_id)
    if tier is None:
        raise HTTPException(status_code=404, detail="Сатҳ ёфт нашуд")

    _positive(payload.threshold_amount, "Сатҳи расидан")
    _positive(payload.bonus_amount, "Маблағи бонус")

    if payload.threshold_amount is not None:
        conflict = db.scalar(
            select(BonusTier).where(
                BonusTier.is_active.is_(True),
                BonusTier.threshold_amount == payload.threshold_amount,
                BonusTier.id != tier_id,
            )
        )
        if conflict is not None:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Чунин сатҳи фаъол аллакай мавҷудаст — "
                    "арзиши дигар интихоб кунед"
                ),
            )
        tier.threshold_amount = payload.threshold_amount

    if payload.bonus_amount is not None:
        tier.bonus_amount = payload.bonus_amount
    if payload.sort_order is not None:
        tier.sort_order = payload.sort_order
    if payload.is_active is not None:
        tier.is_active = payload.is_active

    db.commit()
    db.refresh(tier)
    return tier


@admin_router.delete("/{tier_id}")
def admin_delete_tier(tier_id: int, db: Session = Depends(get_db)):
    """Ҳузфи сатҳ (таърихи бонусҳои додашуда низ ҳамроҳаш меравад)."""
    tier = db.get(BonusTier, tier_id)
    if tier is None:
        raise HTTPException(status_code=404, detail="Сатҳ ёфт нашуд")
    db.delete(tier)
    db.commit()
    return {"detail": "Сатҳ ҳузф шуд"}


# =====================================================================
# 🌐 КОРБАР — /api/bonus (танҳо маълумоти худи корбар)
# =====================================================================
router = APIRouter(prefix="/api/bonus", tags=["bonus"])


@router.get("/today", response_model=BonusTodayOut)
def user_bonus_today(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Бонуси имрӯза: ҷамъи харид, сатҳҳо ва вақти барқарорсозӣ.

    Дар ин ҷо ҲАМ check_and_grant_daily_bonus иҷро мешавад (идемпотент) →
    пас аз харид фронт танҳо ин роутерро нав мекунад.
    """
    result = check_and_grant_daily_bonus(user.id, db)

    spent = result["spent_today"]
    claimed_ids = result["claimed_tier_ids"]

    tiers = list(
        db.scalars(
            select(BonusTier)
            .where(BonusTier.is_active.is_(True))
            .order_by(BonusTier.threshold_amount.asc(), BonusTier.id.asc())
        ).all()
    )

    infos: list[BonusTierInfoOut] = []
    for tier in tiers:
        threshold = tier.threshold_amount
        bonus = tier.bonus_amount
        remaining = threshold - spent
        if remaining < 0:
            remaining = Decimal("0.00")
        infos.append(
            BonusTierInfoOut(
                id=tier.id,
                threshold=threshold,
                bonus=bonus,
                reached=spent >= threshold,
                claimed=tier.id in claimed_ids,
                remaining=remaining,
            )
        )

    return BonusTodayOut(
        spent_today=spent,
        resets_at=next_dushanbe_midnight_iso(),
        tiers=infos,
    )


@router.get("/history", response_model=list[BonusHistoryItemOut])
def user_bonus_history(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    limit: int = 30,
):
    """Охирин 30 бонуси додашудаи ТАНҲО ин корбар."""
    limit = max(1, min(limit, 30))
    rows = db.execute(
        select(DailyBonusClaim, BonusTier.threshold_amount)
        .join(BonusTier, BonusTier.id == DailyBonusClaim.tier_id)
        .where(DailyBonusClaim.user_id == user.id)
        .order_by(
            DailyBonusClaim.bonus_date.desc(), DailyBonusClaim.id.desc()
        )
        .limit(limit)
    ).all()
    return [
        BonusHistoryItemOut(
            date=claim.bonus_date.isoformat(),
            threshold=threshold,
            amount=claim.amount_given,
        )
        for claim, threshold in rows
    ]
