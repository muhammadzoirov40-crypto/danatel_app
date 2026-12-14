"""🎁 Bonus settings (app_settings, one row id=1) + exact integer-diram bonus.

1 sm = 100 diram. dayTotal = sum successful top-ups current day.
if dayTotalDiram >= bonus_threshold_diram:
    bonusDiram = floor(dayTotalDiram * bonus_percent / 100)  # floor to diram
else:
    bonusDiram = 0
Integer math only. Server decides; client never trusted for money.
"""
from __future__ import annotations

from datetime import datetime
from app.time import utcnow
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import BonusSettings, BonusSettingsAudit

DEFAULT_THRESHOLD_DIram = 10000  # 100 sm
DEFAULT_PERCENT = 10
MAX_THRESHOLD_SM = 100000
MIN_PERCENT = 1
MAX_PERCENT = 100


def _now() -> datetime:
    return utcnow()


def get_bonus_settings(db: Session) -> BonusSettings:
    row = db.scalar(select(BonusSettings).where(BonusSettings.id == 1))
    if row is None:
        row = BonusSettings(id=1, bonus_threshold_diram=DEFAULT_THRESHOLD_DIram, bonus_percent=DEFAULT_PERCENT)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def compute_bonus_diram(day_total_diram: int, threshold_diram: int, percent: int) -> int:
    """floor(dayTotalDiram * percent / 100) if dayTotalDiram >= threshold_diram else 0. Integer only."""
    total = max(0, int(day_total_diram))
    if total < int(threshold_diram):
        return 0
    return (total * int(percent)) // 100


def progress_payload(db: Session, day_total_diram: int) -> dict:
    s = get_bonus_settings(db)
    bonus = compute_bonus_diram(day_total_diram, s.bonus_threshold_diram, s.bonus_percent)
    return {
        "dayTotal": day_total_diram / 100.0,
        "day_total": day_total_diram / 100.0,
        "dayTotalDiram": day_total_diram,
        "toppedUp": day_total_diram / 100.0,  # backwards-compatible
        "topped_up": day_total_diram / 100.0,
        "bonus": bonus / 100.0,
        "bonusDiram": bonus,
        "threshold": s.bonus_threshold_diram / 100.0,
        "threshold_diram": s.bonus_threshold_diram,
        "bonus_threshold_diram": s.bonus_threshold_diram,
        "percent": s.bonus_percent,
        "bonus_percent": s.bonus_percent,
        "currency": "sm",
    }


def update_bonus_settings(
    db: Session,
    *,
    threshold_sm: float,
    percent: int,
    admin_id: int,
    ip: Optional[str] = None,
) -> BonusSettings:
    """Admin update in ONE DB transaction. NOT retroactive; audit log."""
    s = get_bonus_settings(db)
    old_threshold = s.bonus_threshold_diram
    old_percent = s.bonus_percent
    # threshold in sm (UI) -> integer diram. no retroactive effect.
    threshold_diram = int(round(float(threshold_sm) * 100))
    new_percent = int(percent)
    s.bonus_threshold_diram = threshold_diram
    s.bonus_percent = new_percent
    s.updated_at = _now()
    s.updated_by = admin_id
    db.add(BonusSettingsAudit(
        who_id=admin_id,
        when=_now(),
        old_threshold_diram=old_threshold,
        old_percent=old_percent,
        new_threshold_diram=threshold_diram,
        new_percent=new_percent,
        ip=ip,
    ))
    db.commit()
    db.refresh(s)
    return s
