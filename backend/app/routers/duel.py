"""
🤺 Роутери бозии «ДУЭЛ 1v1» (Фаза 2).

  POST /api/duel/create           → эълони дуэл (стейк) + инвайт-код
  POST /api/duel/{code}/accept    → қабул (эскроу дар ЯК транзаксия)
  GET  /api/duel/{id}/state       → ҳолат барои polling (1 с)
  POST /api/duel/{id}/choose      → интихоби пинҳони раунд (idempotency_key)
  POST /api/duel/{id}/leave       → тарк кардан = forfeit (тағйирёфта мебарад)

Ҳамаи роутҳо танҳо бо Bearer-токен (401 бе токен).

🛡️ Ҳифзи интихоби пинҳон: `state` ҲЕҶ ГОҲ интихоби қаблан воридшудаи
   рақибро намерасонад — танҳо `my_choice` (хоиши худ) + `last_kick`
   (лагги қаблан ҳалшуда, ки ҳарду дидаанд).
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app import ratelimit
from app.database import get_db
from app.models import User
from app.schemas import DuelChooseIn, DuelCreateIn, DuelResultOut, DuelStateOut
from app.security import get_current_user
from app.services import duel_service

router = APIRouter(prefix="/api/duel", tags=["duel"])

# Маҳдудсозии амалиётҳо (polling-и state БЕ маҳдуд — он барои 1 с пешбинӣ шудааст)
_CREATE_LIMIT = 10
_ACCEPT_LIMIT = 20
_CHOOSE_LIMIT = 30
_LEAVE_LIMIT = 10
_WINDOW = 60


def _map(exc: duel_service.DuelError) -> HTTPException:
    """DuelError → HTTP. Баланс нокифоя = 422 (ҳамон рақами solo penalty)."""
    msg = str(exc)
    if msg.startswith("Баланс нокифоя"):
        return HTTPException(status_code=422, detail=msg)
    return HTTPException(status_code=400, detail=msg)


# =====================================================================
# ➕ ЭЪЛОН
# =====================================================================
@router.post("/create", response_model=DuelStateOut)
def create(
    payload: DuelCreateIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Эълон: стейк аз баланс ҲАНУЗ бурида намешавад (барои ҳарду = қабул)."""
    ratelimit.enforce(
        request, "duel_create", _CREATE_LIMIT, _WINDOW, identifier=str(user.id)
    )
    try:
        duel = duel_service.create_duel(
            db, player_a_id=user.id, stake_tjs=payload.stake_tjs
        )
        return duel_service.get_duel_state(db, duel_id=duel.id, viewer_id=user.id)
    except duel_service.DuelError as exc:
        raise _map(exc) from exc


# =====================================================================
# ✅ ҚАБУЛ (инвайт-код дар роҳ → эскроу)
# =====================================================================
@router.post("/{code}/accept", response_model=DuelStateOut)
def accept(
    code: str,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Қабул бо инвайт-код (4 ҳарф + 4 рақам).

    Агар ҳарду лаганзан ҳамзамон клик кунанд → эскроу танҳо ЯКТО
    мегузарад: қуфли сатр + санҷишҳо ДАР ЯК транзаксия.
    """
    ratelimit.enforce(
        request, "duel_accept", _ACCEPT_LIMIT, _WINDOW, identifier=str(user.id)
    )
    try:
        duel = duel_service.accept_duel(db, code=code, player_b_id=user.id)
        return duel_service.get_duel_state(db, duel_id=duel.id, viewer_id=user.id)
    except duel_service.DuelError as exc:
        raise _map(exc) from exc


# =====================================================================
# 📡 ҲОЛАТ (polling 1 с)
# =====================================================================
@router.get("/{duel_id}/state", response_model=DuelStateOut)
def state(
    duel_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Ҳолати дуэль барои ҳамин бозигар (1 сония).

    Интихоби пинҳони рақиб ҲЕҶ ГОҲ дар ин ҷо нест — танҳо оё вай
    интихоб кардааст ё не (`opponent_choice_submitted`).
    """
    try:
        return duel_service.get_duel_state(
            db, duel_id=duel_id, viewer_id=user.id
        )
    except duel_service.DuelError as exc:
        raise _map(exc) from exc


# =====================================================================
# 🎯 ИНТИХОБИ ПИНҲОН
# =====================================================================
@router.post("/{duel_id}/choose", response_model=DuelStateOut)
def choose(
    duel_id: int,
    payload: DuelChooseIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Ворид кардани интихоби ҳамин раунд.

    Сервис майдонҳои НАВБАТИ ХУДРО мегирад (shooter → aim+power,
    defender → dive). Такрори `idempotency_key` → бе тағйир (4xx НЕ).
    Ҳарду ворид карданд → раунд ҲАЛ мешавад ва ҷавоб `last_kick` дорад.
    """
    ratelimit.enforce(
        request, "duel_choose", _CHOOSE_LIMIT, _WINDOW, identifier=str(user.id)
    )
    try:
        return duel_service.submit_choice(
            db,
            duel_id=duel_id,
            user_id=user.id,
            aim_x=payload.aim_x,
            aim_y=payload.aim_y,
            power=payload.power,
            dive_x=payload.dive_x,
            dive_y=payload.dive_y,
            idempotency_key=payload.idempotency_key,
        )
    except duel_service.DuelError as exc:
        raise _map(exc) from exc


# =====================================================================
# 🚪 ТАРК КАРДАН = FORFEIT
# =====================================================================
@router.post("/{duel_id}/leave", response_model=DuelResultOut)
def leave(
    duel_id: int,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Тарк кардани дуэл → тағйирёфта мебарад, стейкҳо пардохт мешавад."""
    ratelimit.enforce(
        request, "duel_leave", _LEAVE_LIMIT, _WINDOW, identifier=str(user.id)
    )
    try:
        return duel_service.leave_duel(db, duel_id=duel_id, user_id=user.id)
    except duel_service.DuelError as exc:
        raise _map(exc) from exc
