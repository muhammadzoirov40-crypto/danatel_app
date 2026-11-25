"""Роутери ID-ҳои бозӣ («IDҳои бозии ман»).

Индекс аз фармоишҳои воқеӣ сохта мешавад (user_id + game_id + player_id),
барои корбари ҷорӣ танҳо онҳоро дидан мумкин бошад.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Game, GameId, User
from app.schemas import GameIdCreate, GameIdGameOut, GameIdOut, GameIdUpdate
from app.security import get_current_user

router = APIRouter(prefix="/api/game-ids", tags=["game-ids"])


def _lang(lang: str) -> str:
    return lang if lang in ("tj", "ru", "en", "uz") else "tj"


def _out(row: GameId, lang: str) -> GameIdOut:
    g = row.game
    return GameIdOut(
        id=row.id,
        game=GameIdGameOut(
            id=g.id,
            slug=g.slug,
            name=g.get_name(lang),
            emoji=g.emoji,
            currency=g.get_currency(lang),
            image_url=g.image_url,
            player_id_label=g.get_player_label(lang),
        ),
        game_id=row.player_id,
        nickname=row.nickname,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _get_own(
    db: Session,
    user: User,
    game_id_row_id: int,
) -> GameId:
    row = db.scalar(
        select(GameId).where(
            GameId.id == game_id_row_id,
            GameId.user_id == user.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="IDи бозӣ ёфт нашуд")
    return row


@router.get("", response_model=list[GameIdOut])
def list_game_ids(
    lang: str = Query("tj"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Ҳамаи ID-ҳои корбар (танҳо самт-и ҷорӣ)."""
    lang = _lang(lang)
    rows = db.scalars(
        select(GameId)
        .options(joinedload(GameId.game))
        .where(GameId.user_id == user.id)
        .order_by(GameId.updated_at.desc(), GameId.id.desc())
    ).all()
    return [_out(r, lang) for r in rows]


@router.post("", response_model=GameIdOut)
def create_game_id(
    payload: GameIdCreate,
    lang: str = Query("tj"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Сохтани ID-и бозӣ (upsert по на бозӣ + IDи воқеӣ). Ник ихтиёрӣ аст."""
    lang = _lang(lang)
    game = db.scalar(
        select(Game).where(
            Game.slug == payload.game_slug,
            Game.is_active.is_(True),
        )
    )
    if game is None:
        raise HTTPException(status_code=404, detail="Бозӣ ёфт нашуд")

    row = db.scalar(
        select(GameId).where(
            GameId.user_id == user.id,
            GameId.game_id == game.id,
            GameId.player_id == payload.game_id,
        )
    )
    if row is None:
        row = GameId(
            user_id=user.id,
            game_id=game.id,
            player_id=payload.game_id,
            nickname=payload.nickname,
        )
        db.add(row)
    elif payload.nickname is not None:
        row.nickname = payload.nickname
    row.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return _out(row, lang)


@router.patch("/{gid}", response_model=GameIdOut)
def update_game_id(
    gid: int,
    payload: GameIdUpdate,
    lang: str = Query("tj"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Ивазкунии ники ID-и бозӣ (танҳо самт-и ҷорӣ)."""
    lang = _lang(lang)
    row = _get_own(db, user, gid)
    if "nickname" in payload.model_fields_set:
        row.nickname = payload.nickname
        row.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return _out(row, lang)


@router.delete("/{gid}", status_code=204)
def delete_game_id(
    gid: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    row = _get_own(db, user, gid)
    db.delete(row)
    db.commit()
    return Response(status_code=204)
