"""Сервис для Дуэл 1v1 Penalty."""

from __future__ import annotations

import secrets
import string
from datetime import datetime, timedelta, timezone

from decimal import Decimal, InvalidOperation

from sqlalchemy import select, and_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, Duel, DuelKick, DuelStateSnapshot, BalanceTransaction, \
    BalanceTransactionKind, wallet
from app.services.penalty import resolve as penalty_resolve, load_config
from app.services import wallet
from app.schemas import (
    DuelCreateIn,
    DuelAcceptIn,
    DuelChooseIn,
    DuelStateOut,
)

STATUS_CREATED = "created"
STATUS_ACCEPTED = "accepted"
STATUS_ACTIVE = "active"
STATUS_FINISHED = "finished"
STATUS_EXPIRED = "expired"

STAKES_ALLOWED = (5, 10, 50, 100, 500)
COMMISSION_DEFAULT = Decimal("0.10")  # 10%
MAX_ROUNDS = 10
SUBMISSION_TIMEOUT_SEC = 15  # таймаут на выбор Aim/Dive
RECONNECT_TIMEOUT_SEC = 30  # таймаут на реконнект


def _make_invite_code() -> str:
    """Генерация уникального код-ивайта (4 буквы + 4 цифры)."""
    letters = "".join(secrets.choice(string.ascii_uppercase) for _ in range(4))
    digits = "".join(secrets.choice(string.digits) for _ in range(4))
    return f"{letters}{digits}"


def _is_valid_stake(stake: Decimal) -> bool:
    return stake in [Decimal(str(s)) for s in STAKES_ALLOWED]


def create_duel(db: Session, *, player_a_id: int, stake_tjs: Decimal) -> Duel:
    """Создать дуэль. Идempotent по invite_code."""
    if not _is_valid_stake(stake_tjs):
        raise ValueError(f"Стейк должен быть одним из: {STAKES_ALLOWED}")

    # Проверка: у игрока уже есть активная дуэль?
    existing = db.execute(
        select(Duel).where(
            Duel.player_a_id == player_a_id,
            Duel.status.in_(STATUS_CREATED, STATUS_ACCEPTED),
        )
    ).scalar_one_or_none()
    if existing:
        raise ValueError("У этого игрока уже есть активная/create дуэль")

    invite_code = _make_invite_code()
    # Проверка уникальности (маловероятно, но на случай)
    while db.execute(select(Duel).where(Duel.invite_code == invite_code)).scalar_one_or_none():
        invite_code = _make_invite_code()

    expires_at = datetime.utcnow() + timedelta(minutes=10)

    duel = Duel(
        player_a_id=player_a_id,
        stake_tjs=stake_tjs,
        status=STATUS_CREATED,
        invite_code=invite_code,
        expires_at=expires_at,
    )
    db.add(duel)
    db.commit()
    db.refresh(duel)
    return duel


def accept_duel(db: Session, *, code: str, player_b_id: int) -> Duel:
    """Игрок Б принимает инвайт. Эскроу ставок."""
    duel = db.execute(select(Duel).where(Duel.invite_code == code)).scalar_one_or_none()
    if not duel:
        raise ValueError("Инвайт-код не найден")
    if duel.is_expired:
        raise ValueError("Инвайт истёк (10 мин)")
    if duel.status != STATUS_CREATED:
        raise ValueError("Дуэль уже начата или завершена")

    # Проверка: у игрока Б уже есть активная дуэль?
    ob = db.execute(
        select(Duel).where(
            Duel.player_a_id == player_b_id,
            Duel.status.in_(STATUS_CREATED, STATUS_ACCEPTED),
        )
    ).scalar_one_or_none()
    if ob:
        raise ValueError("У игрока Б уже есть активная/create дуэль")

    # Проверка: нельзя играть против себя
    if duel.player_a_id == player_b_id:
        raise ValueError("Нельзя играть против себя")

    # Эскроу: проверить балансы обоих игроков
    player_a = db.execute(select(User).where(User.id == duel.player_a_id)).scalar_one()
    player_b = db.execute(select(User).where(User.id == player_b_id)).scalar_one()

    for p in (player_a, player_b):
        if (p.balance or Decimal("0")) < duel.stake_tjs:
            raise ValueError(
                f"Баланс niedostatochno ({p.balance or Decimal('0')} < {duel.stake_tjs})"
            )

    # Атомарно: меняем статус и записываем escrow (BalanceTransaction DEBIT для обоих)
    duel.status = STATUS_ACCEPTED
    duel.player_b_id = player_b_id

    # Декретируем средства из баланса обоих игроков
    for p in (player_a, player_b):
        db.add(
            BalanceTransaction(
                user_id=p.id,
                kind=BalanceTransactionKind.DEBIT,
                amount=-duel.stake_tjs,
                balance_after=(p.balance or Decimal("0")) - duel.stake_tjs,
                reason=f"Дуэль стэк: {duel.invite_code}",
            )
        )

    db.commit()
    db.refresh(duel)
    return duel


def get_duel_state(db: Session, duel_id: int) -> DuelStateOut | None:
    """Получить состояние дуэли для фронтента (короткий polling)."""
    duel = db.execute(select(Duel).where(Duel.id == duel_id)).scalar_one_or_none()
    if not duel or duel.status != STATUS_ACTIVE:
        return None

    # Последний kick или раунд
    last_kick = db.execute(
        select(DuelKick).where(DuelKick.duel_id == duel_id).order_by(DuelKick.decided_at.desc())
    ).scalar_one_or_none()

    # Подсчитайте голы
    goals_a = db.execute(
        select(DuelKick.result).where(
            DuelKick.duel_id == duel_id,
            DuelKick.shooter_id == duel.player_a_id,
            DuelKick.result == "goal",
        )
    ).count()
    goals_b = db.execute(
        select(DuelKick.result).where(
            DuelKick.duel_id == duel_id,
            DuelKick.shooter_id == duel.player_b_id,
            DuelKick.result == "goal",
        )
    ).count()

    # Если нет kick'ов — round=0, статус waiting
    if not last_kick:
        return DuelStateOut(
            duel_id=duel.id,
            status="waiting",
            round_num=0,
            goals_a=goals_a,
            goals_b=goals_b,
            invite_code=duel.invite_code,
            my_turn=None,
        )

    return DuelStateOut(
        duel_id=duel.id,
        status="active",
        round_num=last_kick.round_num,
        goals_a=goals_a,
        goals_b=goals_b,
        invite_code=duel.invite_code,
        my_turn=None,
    )


def place_kick(
    db: Session, *, duel_id: int, shooter_id: int, choice: dict
) -> DuelKick | None:
    """Записать выбор Aim/Power (для shooting) или Dive Zone (для defender)."""
    duel = db.execute(select(Duel).where(Duel.id == duel_id)).scalar_one_or_none()
    if not duel or duel.status != STATUS_ACTIVE:
        return None

    # Определяем, чей ход: если last_kick отсутствует или round_num > 10 → sudden death
    # Простая логика: раунды 1..10 чередуются: A shoots → B defends → B shoots → A defends
    # Подсчитаем kicks per player
    kicks_a = db.execute(
        select(DuelKick).where(
            DuelKick.duel_id == duel_id, DuelKick.shooter_id == duel.player_a_id
        )
    ).count()
    kicks_b = db.execute(
        select(DuelKick).where(
            DuelKick.duel_id == duel_id, DuelKick.shooter_id == duel.player_b_id
        )
    ).count()

    # Ход: если kicks_a == kicks_b → shoots A, иначе shoots B
    if kicks_a <= kicks_b:
        current_shooter = duel.player_a_id
        current_defender = duel.player_b_id
    else:
        current_shooter = duel.player_b_id
        current_defender = duel.player_a_id

    if current_shooter != shooter_id:
        # Неверный игрок пытается ходить
        return None

    # Сохраняем выбор
    aim_x = choice.get("aim_x")
    aim_y = choice.get("aim_y")
    power = choice.get("power")  # для shooter
    defender_dive = choice.get("defender_dive")  # для defender

    kick = DuelKick(
        duel_id=duel.id,
        round_num=max(kicks_a, kicks_b) + 1,  # naïve round numbering
        shooter_id=current_shooter,
        defender_id=current_defender,
        aim_x=aim_x if shooter_id == duel.player_a_id else defender_dive,
        aim_y=aim_y if shooter_id == duel.player_a_id else defender_dive,
        power=power if shooter_id == duel.player_a_id else 3,  # default power
        defender_dive=defender_dive if shooter_id == duel.player_b_id else aim_x,
        result="save",  # placeholder, will be resolved by server
        decided_at=datetime.utcnow(),
    )
    db.add(kick)
    db.commit()
    db.refresh(kick)
