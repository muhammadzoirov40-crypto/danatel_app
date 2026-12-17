# -*- coding: utf-8 -*-
"""❄️ Мавзӯи ЗИМИСТОН — танзимоти серверӣ.

PUBLIC :  GET  /api/public/theme
          → танҳо параметрҳои ороишӣ (бе иҷозат, бе маълумоти шахсӣ).
          Ҳамаи маълумот АЗ ДАТАБЕС гирифта мешавад → тағйирот БЕ reload
          ба frontend мерасад (код аз нав бор намешавад).

ADMIN :   GET  /api/admin/winter-settings
          PUT  /api/admin/winter-settings
          → санҷиши иҷозат ДАР СЕРВЕР (require_admin → 403 барои ҳамаи
            ғайриадмин). Ҳатто агар frontend-ро дастакӣ кунанд, сервер
            иҷозатро такроран санҷида, ҷавоби 403 медиҳад.
"""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, WinterSettings
from app.models import utcnow
from app.security import require_admin

router = APIRouter(prefix="/api/public", tags=["public"])
admin_router = APIRouter(prefix="/api/admin", tags=["winter"])

#: Шиддатҳои эътирофшудаи барф
INTENSITIES: tuple[str, ...] = ("low", "medium", "high")


# =====================================================================
# Ёфтани/сахтани як сатр (id=1)
# =====================================================================
def get_winter_settings(db: Session) -> WinterSettings:
    """Як сатр id=1. Агар ҷадвал холӣ бошад → танзимоти пешфарз."""
    s = db.get(WinterSettings, 1)
    if s is None:
        s = WinterSettings(id=1)
        db.add(s)
        db.commit()
        db.refresh(s)
    return s


def _auto_active(s: WinterSettings) -> bool:
    """Оё санаҳои худкор ҳозир иҷозат медиҳанд? (холӣ = ҳамеша)"""
    if s.auto_start is None and s.auto_end is None:
        return True
    today = date.today()
    if s.auto_start is not None and today < s.auto_start:
        return False
    if s.auto_end is not None and today > s.auto_end:
        return False
    return True


def _public_out(s: WinterSettings) -> dict:
    """ҲАҚИҚИИ ҳозира: enabled=1 ТОНАКИ агар санаҳо низ иҷозат диҳанд."""
    intensity = s.snow_intensity if s.snow_intensity in INTENSITIES else "medium"
    return {
        "enabled": bool(s.enabled) and _auto_active(s),
        "configured": bool(s.enabled),
        "snowIntensity": intensity,
        "snowCaps": bool(s.snow_caps),
        "icyStyle": bool(s.icy_style),
        "mobileSnow": bool(s.mobile_snow),
        "autoStart": s.auto_start.isoformat() if s.auto_start else None,
        "autoEnd": s.auto_end.isoformat() if s.auto_end else None,
    }


def _admin_out(s: WinterSettings) -> dict:
    out = _public_out(s)
    out.update(
        {
            "updatedAt": s.updated_at.isoformat() if s.updated_at else None,
            "updatedBy": s.updated_by,
        }
    )
    return out


# =====================================================================
# PUBLIC — барои ҳамаи барномаи веб (мизоқон ҳам)
# =====================================================================
@router.get("/theme")
def public_theme(db: Session = Depends(get_db)):
    """GET /api/public/theme — танзимоти мавзӯи зимистон барои ҳама.

    Маълумоти ороишӣ аст; ҳеҷ маълумоти шахсӣ ё идораӣ дода намешавад.
    """
    return _public_out(get_winter_settings(db))


# =====================================================================
# ADMIN — танҳо бо иҷозати серверӣ (require_admin)
# =====================================================================
class WinterSettingsIn(BaseModel):
    """strict: ҳар гуна майдони номаълум → 422 (бе тағйироти нолозим)."""

    model_config = ConfigDict(extra="forbid", strict=True)

    enabled: bool
    snowIntensity: str
    snowCaps: bool
    icyStyle: bool
    mobileSnow: bool
    autoStart: str | None = None
    autoEnd: str | None = None


@admin_router.get("/winter-settings")
def admin_get_winter(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """ADMIN ONLY (403 барои ғайриадмин — санҷиши иҷозат ДАР СЕРВЕР)."""
    return _admin_out(get_winter_settings(db))


@admin_router.put("/winter-settings")
def admin_put_winter(
    payload: WinterSettingsIn,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """ADMIN ONLY. 422 барои маълумоти нодуруст. Натиҷа = танзимоти нав."""
    if payload.snowIntensity not in INTENSITIES:
        raise HTTPException(
            status_code=422,
            detail="Шиддати барф бояд яке аз low / medium / high бошад",
        )

    def _parse(v: str | None, name: str):
        if v is None or v == "":
            return None
        try:
            return date.fromisoformat(v)
        except ValueError:
            raise HTTPException(
                status_code=422,
                detail=f"{name} бояд дар формати YYYY-MM-DD бошад",
            )

    start = _parse(payload.autoStart, "autoStart")
    end = _parse(payload.autoEnd, "autoEnd")
    if start is not None and end is not None and start > end:
        raise HTTPException(
            status_code=422,
            detail="autoStart наметавонад аз autoEnd калонтар бошад",
        )

    s = get_winter_settings(db)
    s.enabled = payload.enabled
    s.snow_intensity = payload.snowIntensity
    s.snow_caps = payload.snowCaps
    s.icy_style = payload.icyStyle
    s.mobile_snow = payload.mobileSnow
    s.auto_start = start
    s.auto_end = end
    s.updated_at = utcnow()
    s.updated_by = admin.id
    db.commit()
    db.refresh(s)
    return _admin_out(s)
