"""
⚽ Роутери бозии «ПЕНАЛТИ» (Фаза 3).

  GET  /api/penalty/config     → ҳудудҳо, кэффициентҳо, ҷадвали душворӣ
  POST /api/penalty/play       → як давр (нархи шарт АЗ БАЛАНС)
  GET  /api/penalty/history    → охирин даврҳои корбар

  GET  /api/admin/penalty/settings → конфиги админ
  PUT  /api/admin/penalty/settings → нав кардани конфиги админ

Фронт ТАНҲО режим, шарт ва зона мефиристад; натиҷа, зонаи сервер,
пул ва баланс ҳама дар backend ҳисоб мешаванд.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app import ratelimit
from app.database import get_db
from app.models import User
from app.schemas import (
    PenaltyConfigOut,
    PenaltyPlayIn,
    PenaltyPlayOut,
    PenaltyRoundOut,
)
from app.security import get_current_user, require_admin
from app.services import penalty, wallet

router = APIRouter(prefix="/api/penalty", tags=["penalty"])
admin_router = APIRouter(
    prefix="/api/admin/penalty",
    tags=["admin-penalty"],
    dependencies=[Depends(require_admin)],
)

# Маҳдудсозии даврҳо: 30 дар 60 сония (1 ип = 1 корбар)
_PLAY_LIMIT = 30
_PLAY_WINDOW = 60
_HISTORY_LIMIT = 30


# =====================================================================
# 📊 МАЪЛУМОТИ БОЗИ (оммавӣ, бе токен)
# =====================================================================
@router.get("/config", response_model=PenaltyConfigOut)
def config():
    """
    Қоидаҳои бозӣ барои саҳифа: ҳудуди шарт, кэффициентҳои режимҳо
    ва ҷадвали душворӣ (шарт → эҳтимоли бурд + кэффициент).
    Маълумоти шахсӣ дар ин ҷо НЕСТ.
    """
    return penalty.public_config()


# =====================================================================
# ▶ ЯК ДАВР
# =====================================================================
@router.post("/play", response_model=PenaltyPlayOut)
def play(
    payload: PenaltyPlayIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Як даври пурра.

    Ҳама дар ЯК transaction бо қулфи сатри User → ду клики ҳамзамон
    пули дубра намесӯзад. Натиҷа бо `secrets.randbelow` (сирри сервер)
    ҳисоб мешавад — фронт онро пешакӣ намедонад.
    """
    ratelimit.enforce(
        request, "penalty", _PLAY_LIMIT, _PLAY_WINDOW, identifier=str(user.id)
    )
    try:
        return penalty.play(
            db,
            user_id=user.id,
            mode=payload.mode,
            bet=payload.bet,
            zone=payload.zone,
            x=payload.x, y=payload.y, speed=payload.speed, speed_level=payload.speed_level,
            idempotency_key=payload.idempotency_key,
        )
    except penalty.GameDisabled as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except (penalty.InvalidBet, wallet.InvalidAmount) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except wallet.InsufficientBalance as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except wallet.UserNotFound as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except penalty.PenaltyError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# =====================================================================
# 📜 ТАЪРИХИ ДАВРҲО
# =====================================================================
@router.get("/history", response_model=list[PenaltyRoundOut])
def history(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Охирин даврҳои корбар (аз навтарин)."""
    return penalty.history(db, user.id, _HISTORY_LIMIT)


# =====================================================================
# ⚙️ АДМИН — ТАНЗИМОТИ БОЗИ
# =====================================================================
@admin_router.get("/settings")
def get_settings():
    """Конфиги ҷорӣ дар шакли JSON (пул = риштаи бехатар)."""
    return penalty.admin_settings()


@admin_router.put("/settings")
def put_settings(payload: dict):
    """
    Нав кардани конфиг: ҳудуди шарт, кэффициенти ҳар режим,
    вазни зонаҳои бот ва ҷадвали душворӣ (шарт → эҳтимол + кэффициент).

    Санҷиш дар `penalty._normalize` → вайрониҳо ба пешфарз мегарданд.
    """
    return penalty.save_admin_settings(payload)
