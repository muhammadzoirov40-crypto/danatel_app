"""
🎁 Роутерҳои бонуси рӯзона.

  • Админ (require_admin): /api/admin/bonus-tiers — CRUD-и сатҳҳо
  • Корбар (auth):          /api/bonus/today, /api/bonus/history
    Ҳар корбар ТАНҲО маълумоти худашро мебинад.
"""
from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from app.services.bonus_settings import get_bonus_settings, update_bonus_settings, MAX_THRESHOLD_SM, MIN_PERCENT, MAX_PERCENT
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import BalanceRequest, BalanceRequestStatus, BonusTier, DailyBonusClaim, User
from app.schemas.bonus import (
    BonusHistoryItemOut,
    BonusTierCreate,
    BonusTierInfoOut,
    BonusTierOut,
    BonusTierUpdate,
    BonusTodayOut,
)
from app.security import get_current_user, require_admin
from app.services import topup_bonus as topup_bonus_svc
from app.services.bonus_settings import progress_payload
from app.services.daily_bonus import (
    check_and_grant_daily_bonus,
    dushanbe_today,
    next_dushanbe_midnight_iso,
)

# =====================================================================
# 🛠️ АДМИН — /api/admin/bonus-tiers (танҳо админ)
# =====================================================================
admin_settings_router = APIRouter(prefix="/api/admin", tags=["bonus"])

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

@router.get("/progress")
def user_bonus_progress(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """GET /api/bonus/progress (auth): { dayTotal, bonus, threshold, percent } current settings.

    dayTotal = sum successful top-ups CURRENT day (Asia/Dushanbe). server computes bonus;
    exact integer diram. bonus=floor(dayTotalDiram*percent/100) if dayTotalDiram>=threshold_diram else 0.
    """
    try:
        summary = topup_bonus_svc.summary(db, user.id, days=1)  # current day only
    except Exception:
        summary = {"total_amount": 0.0}
    day_total_diram = int(round(float(summary.get("total_amount", 0.0) or 0.0) * 100))
    day_total_diram = max(0, day_total_diram)
    return progress_payload(db, day_total_diram)

class BonusSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    threshold: float  # sm; 0 < threshold <= 100000
    percent: int     # 1..100

_rate_bucket: dict[int, list[float]] = {}

def _rate_limit(admin_id: int, limit: int = 10, window: float = 60.0) -> None:
    import time
    now = time.monotonic()
    hits = [x for x in _rate_bucket.get(admin_id, []) if now - x < window]
    if len(hits) >= limit:
        raise HTTPException(status_code=429, detail="Бештар аз ҳадди дархост; баъдтар кӯшиш кунед")
    hits.append(now)
    _rate_bucket[admin_id] = hits

def _settings_out(db: Session, s) -> dict:
    return {
        "threshold": s.bonus_threshold_diram / 100.0,
        "percent": s.bonus_percent,
        "bonus_threshold_diram": s.bonus_threshold_diram,
        "bonus_percent": s.bonus_percent,
        "updated_at": s.updated_at.isoformat() if s.updated_at else None,
        "updated_by": s.updated_by,
    }

@admin_settings_router.get("/bonus-settings")
def admin_get_bonus_settings(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """ADMIN ONLY (403 otherwise). GET /api/admin/bonus-settings."""
    return _settings_out(db, get_bonus_settings(db))

@admin_settings_router.put("/bonus-settings")
def admin_put_bonus_settings(payload: BonusSettingsUpdate, request: Request, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """ADMIN ONLY. strict model. threshold>0<=100000 sm; percent 1..100. NOT retroactive. audit."""
    _rate_limit(admin.id)
    if not (payload.threshold > 0 and payload.threshold <= MAX_THRESHOLD_SM):
        raise HTTPException(status_code=422, detail="Ҳадди пурра бояд > 0 ва <= 100000 sm бошад")
    if not (MIN_PERCENT <= payload.percent <= MAX_PERCENT):
        raise HTTPException(status_code=422, detail="Фоиз бояд аз 1 то 100 бошад")
    ip = request.client.host if request.client else None
    s = update_bonus_settings(db, threshold_sm=payload.threshold, percent=payload.percent, admin_id=admin.id, ip=ip)
    return _settings_out(db, s)


# =====================================================================
# 🎁 ОМОРИ БОНУС — GET /api/bonus/overview (карти «Пур кун ва бонус бигир»)
# =====================================================================
@router.get("/overview")
def bonus_overview(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Сатҳҳои ФАЪОЛ + пешрасонии имрӯз. Бонус аз СЕРВЕР.

    Бармегардонад: {todayTotal, tiers:[{id, reach, threshold_amount, bonus,
    reached, granted, claimed, remaining}], nextTier, bonusEarnedToday,
    resets_at, kind:"bonus"}. `check_and_grant_daily_bonus` иҷро мешавад
    (идемпотент). ПЕШФАРЗ `reach` = `threshold_amount` (НА `reach_amount`).
    """
    result = check_and_grant_daily_bonus(user.id, db)
    spent = result["spent_today"]
    claimed_ids = result["claimed_tier_ids"]
    today = dushanbe_today()

    tiers = list(
        db.scalars(
            select(BonusTier)
            .where(BonusTier.is_active.is_(True))
            .order_by(BonusTier.threshold_amount.asc(), BonusTier.id.asc())
        ).all()
    )

    infos: list[dict] = []
    next_tier: dict | None = None
    for tier in tiers:
        threshold = tier.threshold_amount
        bonus = tier.bonus_amount
        reached = spent >= threshold
        granted = tier.id in claimed_ids
        remaining = threshold - spent
        if remaining < 0:
            remaining = Decimal("0.00")
        info = {
            "id": tier.id,
            "reach": threshold,               # ← номи талабшуда
            "threshold_amount": threshold,    # ← номи воқеии app
            "bonus": bonus,
            "bonus_amount": bonus,
            "reached": reached,
            "granted": granted,               # дар ин дархост дода шуд
            "claimed": granted,               # аллакай имрӯз гирифта шуд
            "remaining": remaining,
        }
        infos.append(info)
        if next_tier is None and not reached:
            next_tier = info

    bonus_earned_today = db.scalar(
        select(func.coalesce(func.sum(DailyBonusClaim.amount_given), 0)).where(
            DailyBonusClaim.user_id == user.id,
            DailyBonusClaim.bonus_date == today,
        )
    ) or 0

    # 🟡 дар интизории тасдиқ (pending + awaiting_receipt) имрӯза — БАШМОРИ spent
    pending_total = db.scalar(
        select(func.coalesce(func.sum(BalanceRequest.amount_tjs), 0)).where(
            BalanceRequest.user_id == user.id,
            BalanceRequest.status.in_(
                [BalanceRequestStatus.PENDING, BalanceRequestStatus.AWAITING]
            ),
        )
    ) or 0

    return {
        "todayTotal": spent,
        "today_total": spent,
        "spent_today": spent,
        "tiers": infos,
        "nextTier": next_tier,
        "next_tier": next_tier,
        "bonusEarnedToday": bonus_earned_today,
        "bonus_earned_today": bonus_earned_today,
        "resets_at": next_dushanbe_midnight_iso(),
        "pendingTotal": pending_total,      # «В интизорӣ» (НА дар spent)
        "pending_total": pending_total,
        "kind": "bonus",   # BalanceTransactionKind.BONUS (на "daily_bonus")
    }
