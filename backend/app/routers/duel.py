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

from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Path, Request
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
_CREATE_STATE_EXAMPLE = {
    "duel_id": 77,
    "status": "created",
    "invite_code": "RKOP1185",
    "stake_tjs": "50.00",
    "player_a_id": 1,
    "player_b_id": None,
    "kicks_taken": 0,
    "round_num": 0,
    "sudden_death": False,
    "score": {"a": 0, "b": 0},
    "shooter_id": None,
    "defender_id": None,
    "my_role": None,
    "my_choice_submitted": False,
    "opponent_choice_submitted": False,
    "my_choice": None,
    "deadline": None,
    "last_kick": None,
    "winner_id": None,
    "finished": False,
    "payout_paid": False,
    "forfeit": None,
}


@router.post(
    "/create",
    response_model=DuelStateOut,
    summary="➕ Эълони дуэл + инвайт-код / Create duel + invite code",
    responses={
        200: {
            "description": "Дуэли нав бо инвайт-код (4 ҳарф + 4 рақам)",
            "content": {"application/json": {"example": _CREATE_STATE_EXAMPLE}},
        }
    },
)
def create(
    payload: Annotated[
        DuelCreateIn,
        Body(
            openapi_examples={
                "Стейки тайёр / Fixed stakes": {
                    "summary": "ТҶ: стейк аз 5/10/50/100/500 сомонӣ",
                    "description": "**ТҶ:** пули бозӣ ҲАНУЗ бурида намешавад — танҳо қабул.",
                    "value": {"stake_tjs": "50.00"},
                }
            }
        ),
    ],
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Эълони дуэл: стейк (5/10/50/100/500 сомонӣ) аз баланс ҲАНУЗ бурида
    намешавад — танҳо ҳангоми қабул дар ЯК транзаксия эскроу мешавад.
    Ҷавоб `invite_code` (4 ҳарф + 4 рақам, TTL 10 дақиқа) медиҳад.

    **EN:** Announce a duel with a fixed stake (5/10/50/100/500 TJS).
    The money is NOT reserved yet — escrow happens only on accept, in a
    single transaction. The response carries an `invite_code`
    (4 letters + 4 digits, valid for 10 minutes). `429` = rate limit
    10 creates/60 s, `422` = insufficient balance.
    """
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
_ACCEPT_STATE_EXAMPLE = {
    "duel_id": 77,
    "status": "active",
    "invite_code": "RKOP1185",
    "stake_tjs": "50.00",
    "player_a_id": 1,
    "player_b_id": 2,
    "kicks_taken": 0,
    "round_num": 1,
    "sudden_death": False,
    "score": {"a": 0, "b": 0},
    "shooter_id": 1,
    "defender_id": 2,
    "my_role": "defender",
    "my_choice_submitted": False,
    "opponent_choice_submitted": False,
    "my_choice": None,
    "deadline": "2026-12-02T12:01:15",
    "last_kick": None,
    "winner_id": None,
    "finished": False,
    "payout_paid": False,
    "forfeit": None,
}


@router.post(
    "/{code}/accept",
    response_model=DuelStateOut,
    summary="✅ Қабули дуэл бо инвайт-код / Accept duel by invite code",
    responses={
        200: {
            "description": "Дуэл фаъол шуд: эскроу + раунди 1 (шутер = A)",
            "content": {"application/json": {"example": _ACCEPT_STATE_EXAMPLE}},
        }
    },
)
def accept(
    code: Annotated[
        str,
        Path(
            description=(
                "Инвайт-код: 4 ҳарф + 4 рақам, TTL 10 дақиқа.\n\n"
                "**EN:** invite code — 4 letters + 4 digits, 10-minute TTL."
            ),
            examples=["RKOP1185"],
        ),
    ],
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Қабул бо инвайт-код (4 ҳарф + 4 рақам).

    Агар ҳарду лаганзан ҳамзамон клик кунанд → эскроу танҳо ЯКТО
    мегузарад: қуфли сатр + санҷишҳо ДАР ЯК транзаксия.
    Раунди 1: шутер = бозигари A (эълонкунанда).

    **EN:** Accept by invite code (4 letters + 4 digits). If both players
    click at the same instant, the escrow runs exactly once: row lock +
    checks inside one transaction. Round 1 shooter = player A (creator).
    `422` = insufficient balance, `429` = rate limit 20 accepts/60 s.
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
_STATE_IN_PROGRESS_EXAMPLE = {
    "duel_id": 77,
    "status": "active",
    "invite_code": "RKOP1185",
    "stake_tjs": "50.00",
    "player_a_id": 1,
    "player_b_id": 2,
    "kicks_taken": 1,
    "round_num": 2,
    "sudden_death": False,
    "score": {"a": 1, "b": 0},
    "shooter_id": 2,
    "defender_id": 1,
    "my_role": "shooter",
    "my_choice_submitted": False,
    "opponent_choice_submitted": True,
    "my_choice": None,
    "deadline": "2026-12-02T12:01:15",
    "last_kick": {
        "round_num": 1,
        "shooter_id": 1,
        "defender_id": 2,
        "aim_x": 0.62,
        "aim_y": 0.35,
        "power": 3,
        "dive_x": 0.33,
        "dive_y": 0.5,
        "result": "goal",
        "goal": True,
        "decided_at": "2026-12-02T12:00:45",
    },
    "winner_id": None,
    "finished": False,
    "payout_paid": False,
    "forfeit": None,
}


@router.get(
    "/{duel_id}/state",
    response_model=DuelStateOut,
    summary="📡 Ҳолати дуэл барои polling / Duel state (1 s poll)",
    responses={
        200: {
            "description": (
                "Ҳолати диданӣ барои ҳамин бозигар. Интихоби пинҳони "
                "рақиб ҲЕҶ ГОҲ нест — танҳо `opponent_choice_submitted`."
            ),
            "content": {"application/json": {"example": _STATE_IN_PROGRESS_EXAMPLE}},
        }
    },
)
def state(
    duel_id: Annotated[int, Path(description="ID-и дуэл / Duel ID", examples=[77])],
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Ҳолати дуэл барои ҳамин бозигар (polling ҳар 1 сония).

    Интихоби пинҳони рақиб ҲЕҶ ГОҲ дар ин ҷо нест — танҳо оё вай
    интихоб кардааст ё не (`opponent_choice_submitted`). Натиҷаи
    қаблан ҳалшуда танҳо дар `last_kick` (ҳарду дидаанд).

    **EN:** Per-player duel state (poll every 1 s). The opponent's
    pending secret choice is NEVER exposed — only whether they have
    submitted (`opponent_choice_submitted`). Already-resolved rounds
    appear in `last_kick`, visible to both sides.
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
_CHOSEN_STATE_EXAMPLE = {
    "duel_id": 77,
    "status": "active",
    "invite_code": "RKOP1185",
    "stake_tjs": "50.00",
    "player_a_id": 1,
    "player_b_id": 2,
    "kicks_taken": 2,
    "round_num": 3,
    "sudden_death": False,
    "score": {"a": 1, "b": 1},
    "shooter_id": 1,
    "defender_id": 2,
    "my_role": "shooter",
    "my_choice_submitted": False,
    "opponent_choice_submitted": False,
    "my_choice": None,
    "deadline": "2026-12-02T12:02:30",
    "last_kick": {
        "round_num": 2,
        "shooter_id": 2,
        "defender_id": 1,
        "aim_x": 0.41,
        "aim_y": 0.62,
        "power": 4,
        "dive_x": 0.55,
        "dive_y": 0.4,
        "result": "saved",
        "goal": False,
        "decided_at": "2026-12-02T12:01:58",
    },
    "winner_id": None,
    "finished": False,
    "payout_paid": False,
    "forfeit": None,
}


@router.post(
    "/{duel_id}/choose",
    response_model=DuelStateOut,
    summary="🎯 Интихоби пинҳони раунд / Submit secret round choice",
    responses={
        200: {
            "description": (
                "Интихоб қабул шуд. Ҳарду ворид карданд → раунд ҲАЛ мешавад, "
                "натиҷа дар `last_kick`."
            ),
            "content": {"application/json": {"example": _CHOSEN_STATE_EXAMPLE}},
        }
    },
)
def choose(
    duel_id: Annotated[int, Path(description="ID-и дуэл / Duel ID", examples=[77])],
    payload: Annotated[
        DuelChooseIn,
        Body(
            openapi_examples={
                "Тирифт (shooter → aim + power)": {
                    "summary": "ТҶ: самт ва нӯги барқи тир",
                    "description": "**ТҶ:** фақат барои навбати тир (shooter).",
                    "value": {
                        "aim_x": 0.62,
                        "aim_y": 0.35,
                        "power": 3,
                        "idempotency_key": "duel-1733100000000-a1b2c3",
                    },
                },
                "Дарвозабон (defender → dive)": {
                    "summary": "ТҶ: самти парвози дарвозабон",
                    "description": "**ТҶ:** фақат барои навбати дарвозабон (defender).",
                    "value": {
                        "dive_x": 0.33,
                        "dive_y": 0.5,
                        "idempotency_key": "duel-1733100000001-d4e5f6",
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
    Ворид кардани интихоби ҳамин раунд (интихоби ПИНҲОН).

    Сервис майдонҳои НАВБАТИ ХУДРО мегирад (shooter → aim+power,
    defender → dive). Такрори `idempotency_key` → бе тағйир (4xx НЕ).
    Ҳарду ворид карданд → раунд ҲАЛ мешавад ва ҷавоб `last_kick` дорад.

    **EN:** Submit this round's secret choice. The server only reads the
    fields for your current role (shooter → `aim_x/aim_y/power`,
    defender → `dive_x/dive_y`). Replaying the same `idempotency_key`
    is a no-op (no 4xx). Once both sides submit, the round is resolved
    and the response carries `last_kick`. `429` = 30 choices/60 s.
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
@router.post(
    "/{duel_id}/leave",
    response_model=DuelResultOut,
    summary="🚪 Тарк кардан = тағйирёфта / Leave = forfeit",
    responses={
        200: {
            "description": (
                "Эълони беқабул → `cancelled` (пули банд нашудааст); "
                "дуэли фаъол → тағйирёфта ва пардохт ба ғолиб."
            ),
            "content": {
                "application/json": {
                    "example": {
                        "cancelled": False,
                        "forfeit": True,
                        "loser_id": 2,
                        "already_paid": False,
                        "winner_id": 1,
                        "pot": "100.00",
                        "commission": "10.00",
                        "payout": "90.00",
                    }
                }
            },
        }
    },
)
def leave(
    duel_id: Annotated[int, Path(description="ID-и дуэл / Duel ID", examples=[77])],
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Тарк кардани дуэл → тағйирёфта мебарад, стейкҳо пардохт мешавад.

    - Эълон ҳанӯз қабул нашуда (`created`) → `cancelled: true`,
      ҳеҷ пули банд нашудааст.
    - Дуэл фаъол (`active`) → тарккунанда тағйирёфта, стейкҳо ба ғолиб
      пардохт мешавад (комиссия аз пот).

    **EN:** Leaving a duel = forfeit; stakes are paid out to the winner.
    - Not yet accepted (`created`) → `cancelled: true`, no money was
      reserved.
    - Active duel → the leaver forfeits, the winner receives the pot
      minus commission. `429` = 10 leaves/60 s.
    """
    ratelimit.enforce(
        request, "duel_leave", _LEAVE_LIMIT, _WINDOW, identifier=str(user.id)
    )
    try:
        return duel_service.leave_duel(db, duel_id=duel_id, user_id=user.id)
    except duel_service.DuelError as exc:
        raise _map(exc) from exc
