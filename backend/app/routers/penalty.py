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

from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Request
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
@router.get(
    "/config",
    response_model=PenaltyConfigOut,
    summary="📊 Конфиги бозии «Пеналти» / Penalty game config",
    responses={
        200: {
            "description": "Қоидаҳои оммавӣ / Public rules",
            "content": {
                "application/json": {
                    "example": {
                        "enabled": True,
                        "min_bet": "1.00",
                        "max_bet": "500.00",
                        "zones": 6,
                        "modes": ["shoot", "defend"],
                        "mode_coefficients": {"shoot": "2.00", "defend": "2.10"},
                        "tiers": [
                            {
                                "min_bet": "1.00",
                                "max_bet": "9.99",
                                "win_prob": 0.42,
                                "coefficient": "5.00",
                            }
                        ],
                    }
                }
            },
        }
    },
)
def config():
    """
    Қоидаҳои бозӣ барои саҳифа: ҳудуди шарт, кэффициентҳои режимҳо
    ва ҷадвали душворӣ (шарт → эҳтимоли бурд + кэффициент).
    Маълумоти шахсӣ дар ин ҷо НЕСТ.

    **EN:** Public game rules for the page: bet limits, per-mode
    coefficients and the difficulty table (bet → win probability +
    coefficient). No personal data is returned.
    """
    return penalty.public_config()


# =====================================================================
# ▶ ЯК ДАВР
# =====================================================================
@router.post(
    "/play",
    response_model=PenaltyPlayOut,
    summary="▶ Як даври «Пеналти» / Play one penalty round",
    responses={
        200: {
            "description": "Натиҷаи давр (ҳама аз сервер) / Round result (server-side)",
            "content": {
                "application/json": {
                    "example": {
                        "round_id": 1051,
                        "mode": "shoot",
                        "result": "win",
                        "goal": True,
                        "zone": 4,
                        "bot_zone": 1,
                        "keeper_zone": 1,
                        "x": 0.62,
                        "y": 0.35,
                        "speed": "green",
                        "speed_level": 0,
                        "outcome": "goal",
                        "miss_reason": None,
                        "ball": {"x": 0.62, "y": 0.35},
                        "keeper": {"x": 0.33, "y": 0.5},
                        "bet": "10.00",
                        "coefficient": "2.00",
                        "payout": "20.00",
                        "balance": "990.00",
                    }
                }
            },
        }
    },
)
def play(
    payload: Annotated[
        PenaltyPlayIn,
        Body(
            openapi_examples={
                "Ҳамла: тирифт бо x/y (Shoot: precise aim)": {
                    "summary": "ТҶ: ҳамла бо майдони дақиқ",
                    "description": "**ТҶ:** танҳо режим, шарт, зона/ҳадаф ва суръат.",
                    "value": {
                        "mode": "shoot",
                        "bet": "10.00",
                        "zone": 4,
                        "x": 0.62,
                        "y": 0.35,
                        "speed": 0.81,
                        "speed_level": "green",
                        "idempotency_key": "penalty-1733100000000-a1b2c3",
                    },
                },
                "Ҳифз: интихоби зона (Defend: pick a zone)": {
                    "summary": "ТҶ: ҳифз — зонаи дарвоза 0..5",
                    "description": "**ТҶ:** дар режим `defend` танҳо `zone` (0..5) муҳим аст.",
                    "value": {
                        "mode": "defend",
                        "bet": "10.00",
                        "zone": 2,
                        "idempotency_key": "penalty-1733100000001-d4e5f6",
                    },
                },
            }
        ),
    ],
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Як даври пурра.

    Ҳама дар ЯК transaction бо қулфи сатри User → ду клики ҳамзамон
    пули дубра намесӯзад. Натиҷа бо `secrets.randbelow` (сирри сервер)
    ҳисоб мешавад — фронт онро пешакӣ намедонад.

    **EN:** One full round. Everything runs in a single transaction with
    a row lock on `User`, so two simultaneous clicks can never spend the
    same money twice. The outcome is computed server-side with
    `secrets.randbelow` — the client cannot predict it. The bet is
    debited from the balance (`22` = insufficient balance,
    `403` = game disabled, `429` = rate limit 30 rounds/60 s).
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
@router.get(
    "/history",
    response_model=list[PenaltyRoundOut],
    summary="📜 Таърихи даврҳо / Round history",
    responses={
        200: {
            "description": "Охирин даврҳо (аз навтарин) / Latest rounds, newest first",
            "content": {
                "application/json": {
                    "example": [
                        {
                            "id": 1051,
                            "mode": "shoot",
                            "result": "win",
                            "bet": "10.00",
                            "zone": 4,
                            "bot_zone": 1,
                            "coefficient": "2.00",
                            "payout": "20.00",
                            "created_at": "2026-12-02T10:15:04",
                        }
                    ]
                }
            },
        }
    },
)
def history(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Охирин даврҳои корбар (аз навтарин, на зиёда аз `_HISTORY_LIMIT`).

    Танҳо даврҳои худи корбар — таърихи дигарон намерасад.

    **EN:** The caller's own latest rounds, newest first (capped at
    `_HISTORY_LIMIT`). Only your own rounds are returned — other
    players' history is never exposed.
    """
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
