"""Pydantic-схемаҳои бонуси рӯзона (Daily Purchase Bonus)."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class BonusTierOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    threshold_amount: Decimal
    bonus_amount: Decimal
    is_active: bool
    sort_order: Optional[int] = None
    created_at: datetime


class BonusTierCreate(BaseModel):
    """Санҷиши > 0 ДАР ЭНДПОИНТ бо паёми тоҷикӣ анҷом мешавад."""

    threshold_amount: Decimal
    bonus_amount: Decimal
    sort_order: Optional[int] = Field(default=None, ge=0)


class BonusTierUpdate(BaseModel):
    threshold_amount: Optional[Decimal] = None
    bonus_amount: Optional[Decimal] = None
    sort_order: Optional[int] = Field(default=None, ge=0)
    is_active: Optional[bool] = None


class BonusTierInfoOut(BaseModel):
    id: int
    threshold: Decimal
    bonus: Decimal
    reached: bool
    claimed: bool
    remaining: Decimal


class BonusTodayOut(BaseModel):
    spent_today: Decimal
    resets_at: str
    tiers: list[BonusTierInfoOut]


class BonusHistoryItemOut(BaseModel):
    date: str
    threshold: Decimal
    amount: Decimal
