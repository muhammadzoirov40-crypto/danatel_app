"""Сервис Дуэл 1v1 Penalty — Фаза 1 (логика, бе HTTP).

Қоидаҳо:
  * Стейк: 5/10/50/100/500 сомонӣ. Комиссияи хона: 10% аз банк (пот).
  * Қабул: танҳо як нафар аввалин; зидди худ = хатогӣ; инвайт 10 дақиқа;
    барои ҳар корбар танҳо ЯК дуэли фаъол; эскроу = 1 транзаксия (як commit).
  * 10 лагг бо навбат (раунд 1 = A мезанад, 2 = B, ... 10 = B).
    Ҳарду ҳамзамон ПИНҲОН интихоб мекунанд: тирифтари = aim+power,
    дарвозабон = dive. Интихоби қаблан воридшуда ҳеҷ гоҳ дар state
    нишон дода намешавад то он ки ҳарду ворид кунанд.
  * 15 с нододан → интихоби тасодуфӣ пур мешавад (random/miss) ва ҳал мешавад.
  * Натиҷа = ГЕОМЕТРИЯИ ВОҚЕӢ аз solo penalty: classify_frame() + ҳудудҳои
    тӯри (GOAL_X0..GOAL_Y1) + KEEPER_REACH. Ҳеҷ 50/50 нест.
  * Баробарӣ пас аз 10 лагг → sudden death (раунд 11, 12, ...).
  * Пардохт ровно 1 маротиба: қуфли сатр (FOR UPDATE) + `payout_paid` + status.
  * 30 с набудан → forfeit (тағйирёфтаи дигар мебарад).
"""
from __future__ import annotations

import math
import secrets
import string
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP, InvalidOperation
from typing import Any

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.games.penalty_logic import (
    GOAL_X0,
    GOAL_X1,
    GOAL_Y0,
    GOAL_Y1,
    GREEN,
    KEEPER_REACH,
    POST_W,
    RED,
    YELLOW,
    classify_frame,
)
from app.models import (
    BalanceTransaction,
    BalanceTransactionKind,
    Duel,
    DuelKick,
    DuelStateSnapshot,
    User,
)


class DuelError(ValueError):
    """Ҳар гуна хатогии дуэль → дар API ба 4xx табдил дода мешавад."""


# =====================================================================
# Константаҳо
# =====================================================================
STATUS_CREATED = "created"
STATUS_ACTIVE = "active"
STATUS_FINISHED = "finished"
STATUS_EXPIRED = "expired"
ACTIVE_STATUSES = (STATUS_CREATED, STATUS_ACTIVE)

STAKES_ALLOWED = (5, 10, 50, 100, 500)
COMMISSION_RATE = Decimal("0.10")          # 10% комиссия (admin-пешфарз)
MAX_KICKS = 10                             # 5×2 = 10 лагг, баъд sudden death
CHOICE_TIMEOUT_SEC = 15                    # вақти интихоб
RECONNECT_TIMEOUT_SEC = 30                 # вақти реконнект → forfeit
INVITE_TTL_MIN = 10                        # мӯҳлати инвайт

# Қувва (power) 1..5 → суръати solo penalty (сигмаи разброс + reach)
POWER_SPEED = {1: "green", 2: "green", 3: "yellow", 4: "yellow", 5: "red"}
SPEED_CFG = {"green": GREEN, "yellow": YELLOW, "red": RED}
# Қувваи баланд = разброси бештар (хатари мимо шудан), вале дарвозабон
# доираи камтарро фаро мегирад → тавозуни воқеӣ, на 50/50.
REACH_BY_SPEED = {"green": 1.369, "yellow": 1.104, "red": 0.816}

_RAND = secrets.SystemRandom()

RESULT_GOAL = "goal"
RESULT_SAVED = "saved"
MISS_REASONS = ("wide", "over", "post", "bar")


# =====================================================================
# Тасодуфӣ (дар тест бо monkeypatch ҷуброн мешавад)
# =====================================================================
def _ball_noise(sigma: float) -> float:
    """Разброси тӯр аз қувваи удар (SystemRandom — ғайрипешгӯ)."""
    return _RAND.gauss(0.0, sigma)


def _random_aim() -> tuple[float, float]:
    """Тасодуфӣ барои тирифтари (маъмулан беруни тӯр → мимо)."""
    return (_RAND.random(), _RAND.random())


def _random_dive() -> tuple[float, float]:
    """Тасодуфӣ барои дарвозабон."""
    return (_RAND.random(), _RAND.random())


# =====================================================================
# Ёригарон
# =====================================================================
def _dec(value: Any) -> Decimal:
    if value is None:
        return Decimal("0")
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _make_invite_code(db: Session) -> str:
    while True:
        code = "".join(_RAND.choice(string.ascii_uppercase) for _ in range(4)) + "".join(
            _RAND.choice(string.digits) for _ in range(4)
        )
        exists = db.execute(
            select(Duel.id).where(Duel.invite_code == code)
        ).scalar_one_or_none()
        if exists is None:
            return code


def _f01(name: str, value: Any) -> float:
    if value is None:
        raise DuelError(f"{name} лозим аст")
    try:
        v = float(value)
    except (TypeError, ValueError) as exc:
        raise DuelError(f"{name} нодуруст аст") from exc
    if not math.isfinite(v) or not 0.0 <= v <= 1.0:
        raise DuelError(f"{name} аз ҳудуд берун аст (0..1)")
    return v


def _power(value: Any) -> int:
    if isinstance(value, bool) or value is None:
        raise DuelError("power бояд аз 1 то 5 бошад")
    try:
        p = int(value)
    except (TypeError, ValueError) as exc:
        raise DuelError("power бояд аз 1 то 5 бошад") from exc
    if p not in POWER_SPEED:
        raise DuelError("power бояд аз 1 то 5 бошад")
    return p


def _locked_duel(db: Session, duel_id: int) -> Duel | None:
    return db.execute(
        select(Duel).where(Duel.id == int(duel_id)).with_for_update()
    ).scalar_one_or_none()


def _pending_snapshot(db: Session, duel_id: int) -> DuelStateSnapshot | None:
    return db.execute(
        select(DuelStateSnapshot)
        .where(
            DuelStateSnapshot.duel_id == duel_id,
            DuelStateSnapshot.status == "pending",
        )
        .with_for_update()
    ).scalar_one_or_none()


def _count_kicks(db: Session, duel_id: int) -> int:
    return int(
        db.execute(
            select(func.count()).select_from(DuelKick).where(DuelKick.duel_id == duel_id)
        ).scalar_one()
    )


def _all_kicks(db: Session, duel_id: int) -> list[DuelKick]:
    return list(
        db.execute(
            select(DuelKick)
            .where(DuelKick.duel_id == duel_id)
            .order_by(DuelKick.round_num)
        ).scalars()
    )


def _shooter_for_index(duel: Duel, index: int) -> int:
    """Раунд 1 (index 0) = A мезанад, 2 = B, ... ҳамеша навбатан."""
    return duel.player_a_id if index % 2 == 0 else duel.player_b_id


def _touch(duel: Duel, user_id: int, now: datetime) -> None:
    """Ҳар хониш/интихоб соати охирини буданро нав мекунад (30 c)."""
    if user_id == duel.player_a_id:
        duel.player_a_seen_at = now
    elif user_id == duel.player_b_id:
        duel.player_b_seen_at = now


def _scores(db: Session, duel: Duel) -> tuple[int, int]:
    """Голҳои A ва B (танҳо натиҷаи қаблан ҳалшуда)."""
    rows = db.execute(
        select(DuelKick.shooter_id, DuelKick.result).where(DuelKick.duel_id == duel.id)
    ).all()
    goals_a = sum(1 for shooter, res in rows if shooter == duel.player_a_id and res == RESULT_GOAL)
    goals_b = sum(1 for shooter, res in rows if shooter == duel.player_b_id and res == RESULT_GOAL)
    return goals_a, goals_b


# =====================================================================
# 1. ҲАЛКУНИ ЛАГГ — геометрияи воқеӣ аз solo penalty
# =====================================================================
def resolve_kick(
    *, aim_x: float, aim_y: float, power: int, dive_x: float, dive_y: float
) -> dict:
    """Ҳалли як лагг БЕ тасодуфии 50/50:

      1) classify_frame(aim)  → беруни тӯр = мимо (wide/over/post/bar)
      2) разброс аз қувваи удар → баъдан ҳамон classify_frame = хатри қувва
      3) масофаи тӯр то нуқтаи див + KEEPER_REACH*reach(суръат) → save/goal
    """
    speed = POWER_SPEED[power]
    cfg = SPEED_CFG[speed]

    keeper_x = min(max(float(dive_x), GOAL_X0), GOAL_X1)
    keeper_y = min(max(float(dive_y), GOAL_Y0), GOAL_Y1)

    miss = classify_frame(float(aim_x), float(aim_y))
    if miss is not None:
        return _kick_result(miss, False, float(aim_x), float(aim_y), keeper_x, keeper_y, speed)

    ball_x = float(aim_x) + _ball_noise(cfg.aim_noise)
    ball_y = float(aim_y) + _ball_noise(cfg.aim_noise)

    miss2 = classify_frame(ball_x, ball_y)
    if miss2 is not None:
        return _kick_result(miss2, False, ball_x, ball_y, keeper_x, keeper_y, speed)

    dist = math.hypot(ball_x - keeper_x, ball_y - keeper_y)
    reach = KEEPER_REACH * REACH_BY_SPEED[speed]
    if dist > reach:
        return _kick_result(RESULT_GOAL, True, ball_x, ball_y, keeper_x, keeper_y, speed)
    return _kick_result(RESULT_SAVED, False, ball_x, ball_y, keeper_x, keeper_y, speed)


def _kick_result(
    result: str, goal: bool, ball_x: float, ball_y: float,
    keeper_x: float, keeper_y: float, speed: str,
) -> dict:
    return {
        "result": result,
        "goal": goal,
        "miss_reason": result if result in MISS_REASONS else None,
        "ball_x": ball_x,
        "ball_y": ball_y,
        "keeper_x": keeper_x,
        "keeper_y": keeper_y,
        "speed": speed,
    }


# =====================================================================
# 2. ЭСКРОУ (як транзаксия, як commit)
# =====================================================================
def _escrow(db: Session, duel: Duel, player_b_id: int, now: datetime) -> None:
    ids = sorted({duel.player_a_id, player_b_id})
    users = {
        u.id: u
        for u in db.execute(
            select(User).where(User.id.in_(ids)).with_for_update()
        ).scalars()
    }
    if len(users) != 2:
        raise DuelError("Бозигар ёфт нашуд")
    player_a = users[duel.player_a_id]
    player_b = users[player_b_id]

    stake = _money(_dec(duel.stake_tjs))
    for u in (player_a, player_b):
        if _dec(u.balance) < stake:
            raise DuelError(
                f"Баланс нокифоя аст (лёзим {stake} сомонӣ)"
            )

    # Ҳама тағйирот → як commit: ё ҳама, ё ҳеҷ
    for u in (player_a, player_b):
        new_balance = _dec(u.balance) - stake
        u.balance = new_balance
        db.add(
            BalanceTransaction(
                user_id=u.id,
                kind=BalanceTransactionKind.DEBIT,
                amount=-stake,
                balance_after=new_balance,
                reason=f"Дуэль ставка: {duel.invite_code}",
            )
        )

    duel.player_b_id = player_b_id
    duel.status = STATUS_ACTIVE
    duel.player_a_seen_at = now
    duel.player_b_seen_at = now
    db.add(
        DuelStateSnapshot(
            duel_id=duel.id,
            round_num=1,
            shooter_id=duel.player_a_id,
            defender_id=player_b_id,
            status="pending",
            sudden_death=False,
            created_at=now,
        )
    )


def create_duel(db: Session, *, player_a_id: int, stake_tjs: Any,
                now: datetime | None = None) -> Duel:
    """Сохтани дуэль: стейк + коди инвайт + 10 дақиқа мӯҳлат."""
    now = now or datetime.utcnow()
    try:
        stake = _money(_dec(stake_tjs))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise DuelError("Стейк нодуруст аст") from exc
    if stake not in [Decimal(str(s)) for s in STAKES_ALLOWED]:
        raise DuelError(f"Стейк бояд яке аз {STAKES_ALLOWED} сомонӣ бошад")

    existing = db.execute(
        select(Duel)
        .where(
            or_(Duel.player_a_id == player_a_id, Duel.player_b_id == player_a_id),
            Duel.status.in_(ACTIVE_STATUSES),
        )
        .limit(1)
    ).scalar_one_or_none()
    # Эълони кӯҳнаи қабулнамуда (мӯҳлат гузашт) → expired → ҷои дуэли нав мешавад
    if (
        existing is not None
        and existing.status == STATUS_CREATED
        and existing.expires_at is not None
        and existing.expires_at <= now
    ):
        existing.status = STATUS_EXPIRED
        db.commit()
        existing = None
    if existing is not None:
        raise DuelError("Шумо аллакай дар як дуэли фаъол ҳастед")

    try:
        duel = Duel(
            player_a_id=player_a_id,
            stake_tjs=stake,
            status=STATUS_CREATED,
            invite_code=_make_invite_code(db),
            expires_at=now + timedelta(minutes=INVITE_TTL_MIN),
            player_a_seen_at=now,
        )
        db.add(duel)
        db.commit()
        db.refresh(duel)
        return duel
    except Exception:
        db.rollback()
        raise


def accept_duel(db: Session, *, code: str, player_b_id: int,
                now: datetime | None = None) -> Duel:
    """Игрок Б қабул мекунад: ҳамаи санҷишҳо + эскроу ДАР ЯК транзаксия."""
    now = now or datetime.utcnow()
    try:
        duel = db.execute(
            select(Duel).where(Duel.invite_code == str(code)).with_for_update()
        ).scalar_one_or_none()
        if duel is None:
            raise DuelError("Инвайт-код ёфт нашуд")
        if duel.status == STATUS_FINISHED:
            raise DuelError("Ин дуэль аллакай ба охир расидааст")
        if duel.status == STATUS_EXPIRED:
            raise DuelError("Инвайт мӯҳлаташ гузашт")
        if duel.status != STATUS_CREATED:
            raise DuelError("Дуэль аллакай қабул шудааст — танҳо як нафар")
        if duel.expires_at is not None and duel.expires_at <= now:
            duel.status = STATUS_EXPIRED
            db.commit()
            raise DuelError(f"Инвайт мӯҳлаташ гузашт ({INVITE_TTL_MIN} дақиқа)")
        if duel.player_a_id == player_b_id:
            raise DuelError("Бар зидди худ бозӣ кардан мумкин нест")

        other = db.execute(
            select(Duel)
            .where(
                or_(Duel.player_a_id == player_b_id, Duel.player_b_id == player_b_id),
                Duel.status.in_(ACTIVE_STATUSES),
            )
            .limit(1)
        ).scalar_one_or_none()
        if other is not None:
            raise DuelError("Ин корбар аллакай дар дуэли дигар аст")

        _escrow(db, duel, player_b_id, now)
        db.commit()
        db.refresh(duel)
        return duel
    except DuelError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


# =====================================================================
# 3. ИНТИХОБИ ПИНҲОН + 15 c + ҲАЛКУНИ РАУНД
# =====================================================================
def _fill_shooter(snap: DuelStateSnapshot, *, aim_x, aim_y, power,
                  idempotency_key, now) -> None:
    if snap.shooter_submitted_at is not None:
        if idempotency_key is not None and idempotency_key == snap.shooter_idem:
            return  # такрори якхела → бе тағйир (идемпотентӣ)
        raise DuelError("Интихоби шумо аллакай қабул шудааст")
    snap.shooter_aim_x = _f01("aim_x", aim_x)
    snap.shooter_aim_y = _f01("aim_y", aim_y)
    snap.shooter_power = _power(power)
    snap.shooter_submitted_at = now
    snap.shooter_idem = idempotency_key


def _fill_defender(snap: DuelStateSnapshot, *, dive_x, dive_y,
                   idempotency_key, now) -> None:
    if snap.defender_submitted_at is not None:
        if idempotency_key is not None and idempotency_key == snap.defender_idem:
            return  # такрори якхела → бе тағйир (идемпотентӣ)
        raise DuelError("Интихоби шумо аллакай қабул шудааст")
    snap.defender_dive_x = _f01("dive_x", dive_x)
    snap.defender_dive_y = _f01("dive_y", dive_y)
    snap.defender_submitted_at = now
    snap.defender_idem = idempotency_key


def _ensure_snapshot(db: Session, duel: Duel, now: datetime) -> DuelStateSnapshot:
    snap = _pending_snapshot(db, duel.id)
    if snap is not None:
        return snap
    index = _count_kicks(db, duel.id)
    shooter = _shooter_for_index(duel, index)
    defender = duel.opponent_id(shooter)
    if defender is None:
        raise DuelError("Бозигари дуюм ҳанӯз қабул накардааст")
    snap = DuelStateSnapshot(
        duel_id=duel.id,
        round_num=index + 1,
        shooter_id=shooter,
        defender_id=defender,
        status="pending",
        sudden_death=(index + 1) > MAX_KICKS,
        created_at=now,
    )
    db.add(snap)
    db.flush()
    return snap


def _resolve_round(db: Session, duel: Duel, snap: DuelStateSnapshot, now: datetime) -> None:
    """Ҳарду интихоб ҳузур дорад → натиҷаи воқеӣ → раунд нав / финиш."""
    outcome = resolve_kick(
        aim_x=snap.shooter_aim_x,
        aim_y=snap.shooter_aim_y,
        power=snap.shooter_power,
        dive_x=snap.defender_dive_x,
        dive_y=snap.defender_dive_y,
    )
    db.add(
        DuelKick(
            duel_id=duel.id,
            round_num=snap.round_num,
            shooter_id=snap.shooter_id,
            defender_id=snap.defender_id,
            aim_x=snap.shooter_aim_x,
            aim_y=snap.shooter_aim_y,
            power=snap.shooter_power,
            defender_dive_x=snap.defender_dive_x,
            defender_dive_y=snap.defender_dive_y,
            result=outcome["result"],
            decided_at=now,
        )
    )
    snap.status = "resolved"
    snap.resolved_at = now
    db.flush()

    taken = _count_kicks(db, duel.id)
    goals_a, goals_b = _scores(db, duel)

    finished = False
    if taken == MAX_KICKS and goals_a != goals_b:
        _finish(db, duel, duel.player_a_id if goals_a > goals_b else duel.player_b_id, now)
        finished = True
    elif taken > MAX_KICKS and taken % 2 == 0 and goals_a != goals_b:
        # sudden death: ҳарду баробар заданд ва ҳисоб фарқ мекунад
        _finish(db, duel, duel.player_a_id if goals_a > goals_b else duel.player_b_id, now)
        finished = True

    if not finished:
        _ensure_snapshot(db, duel, now)


def forfeit_duel(db: Session, *, duel_id: int, loser_id: int,
                 now: datetime | None = None) -> dict:
    """Бозигар бозиро тарк кард → тағйирёфта мебарад (ҳамон leave_duel)."""
    return leave_duel(db, duel_id=duel_id, user_id=loser_id, now=now)


# =====================================================================
# 4. ПАРДОХТ — ровно 1 маротиба (қуфли сатр + payout_paid + status)
# =====================================================================
def _payout_locked(db: Session, duel: Duel, *, now: datetime | None = None) -> dict:
    """Пардохти ғолиб. Сатр аллакай қулфлуда (FOR UPDATE)."""
    stake = _money(_dec(duel.stake_tjs))
    pot = stake * 2

    if duel.payout_paid:
        commission = _money(_dec(duel.commission_tjs))
        return {
            "already_paid": True,
            "winner_id": duel.winner_id,
            "pot": pot,
            "commission": commission,
            "payout": pot - commission,
        }

    if duel.status != STATUS_FINISHED or duel.winner_id is None:
        raise DuelError("Дуэль ҳанӯз ба охир расидааст")

    commission = _money(pot * COMMISSION_RATE)
    amount = pot - commission

    winner = db.execute(
        select(User).where(User.id == duel.winner_id).with_for_update()
    ).scalar_one_or_none()
    if winner is None:
        raise DuelError("Ғолиб ёфт нашуд")

    new_balance = _dec(winner.balance) + amount
    winner.balance = new_balance
    db.add(
        BalanceTransaction(
            user_id=winner.id,
            kind=BalanceTransactionKind.CREDIT,
            amount=amount,
            balance_after=new_balance,
            reason=f"Дуэль бурд: {duel.invite_code}",
        )
    )
    duel.payout_paid = True
    duel.commission_tjs = commission
    if now is not None and duel.finished_at is None:
        duel.finished_at = now

    return {
        "already_paid": False,
        "winner_id": duel.winner_id,
        "pot": pot,
        "commission": commission,
        "payout": amount,
    }


def _finish(db: Session, duel: Duel, winner_id: int, now: datetime) -> dict:
    duel.status = STATUS_FINISHED
    duel.winner_id = winner_id
    duel.finished_at = now
    return _payout_locked(db, duel, now=now)


def payout(db: Session, *, duel_id: int, now: datetime | None = None) -> dict:
    """Публичный вызов: ровно один credit (идемпотентен)."""
    now = now or datetime.utcnow()
    try:
        duel = _locked_duel(db, duel_id)
        if duel is None:
            raise DuelError("Дуэль ёфт нашуд")
        result = _payout_locked(db, duel, now=now)
        db.commit()
        return result
    except DuelError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


# =====================================================================
# 5. ПОКИДАН (forfeit)
# =====================================================================
def _forfeit_locked(db: Session, duel: Duel, loser_id: int, now: datetime) -> dict:
    if duel.status != STATUS_ACTIVE:
        raise DuelError("Дуэль фаъол нест")
    winner_id = duel.opponent_id(loser_id)
    if winner_id is None:
        raise DuelError("Ин корбар дар ин дуэль бозӣ намекунад")
    result = _finish(db, duel, winner_id, now)
    return {"forfeit": True, "loser_id": loser_id, **result}


def leave_duel(db: Session, *, duel_id: int, user_id: int,
               now: datetime | None = None) -> dict:
    """Баромадан аз дуэль = қатъи бозӣ → тағйирёфта мебарад.

    Агар дуэл ҲАНУР дар ҳолати `created` бошад (ҳанӯр қабул нашуда →
    ҳеҷ пул банд нашудааст) → эълонкунанда метавонад БЕКОР кунад:
    бе тағйирёфта, бе пардохт, фавран ҷои дуэли нав кушода мешавад.
    """
    now = now or datetime.utcnow()
    try:
        duel = _locked_duel(db, duel_id)
        if duel is None:
            raise DuelError("Дуэль ёфт нашуд")
        if duel.status == STATUS_CREATED:
            if duel.player_a_id != user_id:
                raise DuelError("Дуэль фаъол нест")
            duel.status = STATUS_EXPIRED
            db.commit()
            return {
                "cancelled": True,
                "forfeit": False,
                "loser_id": None,
                "already_paid": False,
                "winner_id": None,
                "pot": Decimal("0.00"),
                "commission": Decimal("0.00"),
                "payout": Decimal("0.00"),
            }
        result = _forfeit_locked(db, duel, user_id, now)
        db.commit()
        return result
    except DuelError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def check_forfeit(db: Session, *, duel_id: int, now: datetime | None = None) -> dict | None:
    """30 с набудан (на бозӣ, на хониш) → forfeit."""
    now = now or datetime.utcnow()
    duel = _locked_duel(db, duel_id)
    if duel is None or duel.status != STATUS_ACTIVE:
        return None
    for player_id, seen_at in (
        (duel.player_a_id, duel.player_a_seen_at),
        (duel.player_b_id, duel.player_b_seen_at),
    ):
        if seen_at is None:
            continue
        if now - seen_at > timedelta(seconds=RECONNECT_TIMEOUT_SEC):
            result = _forfeit_locked(db, duel, player_id, now)
            db.commit()
            return result
    return None


# =====================================================================
# 6. ТАЙМ-АУТҲО (15 с)
# =====================================================================
def apply_timeouts(db: Session, *, duel_id: int, now: datetime | None = None) -> int:
    """Агар раунд аз 15 с зиёд боз ҳам як интихоб надошта бошад → тасодуфӣ."""
    now = now or datetime.utcnow()
    duel = _locked_duel(db, duel_id)
    if duel is None or duel.status != STATUS_ACTIVE:
        return 0
    snap = _pending_snapshot(db, duel.id)
    if snap is None or snap.created_at is None:
        return 0
    if now <= snap.created_at + timedelta(seconds=CHOICE_TIMEOUT_SEC):
        return 0

    filled = 0
    if snap.shooter_submitted_at is None:
        x, y = _random_aim()
        snap.shooter_aim_x = x
        snap.shooter_aim_y = y
        snap.shooter_power = _RAND.randint(1, 5)
        snap.shooter_submitted_at = now
        snap.shooter_idem = "timeout"
        filled += 1
    if snap.defender_submitted_at is None:
        x, y = _random_dive()
        snap.defender_dive_x = x
        snap.defender_dive_y = y
        snap.defender_submitted_at = now
        snap.defender_idem = "timeout"
        filled += 1

    if filled and snap.shooter_submitted_at and snap.defender_submitted_at:
        _resolve_round(db, duel, snap, now)
    db.commit()
    return filled


def submit_choice(
    db: Session,
    *,
    duel_id: int,
    user_id: int,
    aim_x: Any = None,
    aim_y: Any = None,
    power: Any = None,
    dive_x: Any = None,
    dive_y: Any = None,
    idempotency_key: str | None = None,
    now: datetime | None = None,
) -> dict:
    """Ворид кардани интихоб (тирифтар ё дарвозабон) барои раунди ҷорӣ."""
    now = now or datetime.utcnow()
    try:
        apply_timeouts(db, duel_id=duel_id, now=now)

        duel = _locked_duel(db, duel_id)
        if duel is None:
            raise DuelError("Дуэль ёфт нашуд")
        if duel.status != STATUS_ACTIVE:
            raise DuelError("Дуэль фаъол нест")
        if not duel.is_participant(user_id):
            raise DuelError("Шумо дар ин дуэль бозӣ намекунед")
        _touch(duel, user_id, now)

        snap = _ensure_snapshot(db, duel, now)
        if user_id == snap.shooter_id:
            _fill_shooter(
                snap, aim_x=aim_x, aim_y=aim_y, power=power,
                idempotency_key=idempotency_key, now=now,
            )
        else:
            _fill_defender(
                snap, dive_x=dive_x, dive_y=dive_y,
                idempotency_key=idempotency_key, now=now,
            )

        if snap.shooter_submitted_at is not None and snap.defender_submitted_at is not None:
            _resolve_round(db, duel, snap, now)

        db.commit()
        return get_duel_state(db, duel_id=duel.id, viewer_id=user_id, now=now)
    except DuelError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


# =====================================================================
# 7. STATE (бо polling; ҲЕҶ ГОҲ интихоби қаблан воридшуда нишон дода намешавад)
# =====================================================================
def _kick_out(kick: DuelKick, duel: Duel) -> dict:
    return {
        "round_num": kick.round_num,
        "shooter_id": kick.shooter_id,
        "defender_id": kick.defender_id,
        "aim_x": kick.aim_x,
        "aim_y": kick.aim_y,
        "power": kick.power,
        "dive_x": kick.defender_dive_x,
        "dive_y": kick.defender_dive_y,
        "result": kick.result,
        "goal": kick.result == RESULT_GOAL,
        "decided_at": kick.decided_at.isoformat() if kick.decided_at else None,
    }


def get_duel_state(db: Session, *, duel_id: int, viewer_id: int,
                   now: datetime | None = None) -> dict:
    """Ҳолати дуэль барои як бозигар (polling 1 c)."""
    now = now or datetime.utcnow()
    apply_timeouts(db, duel_id=duel_id, now=now)

    duel = _locked_duel(db, duel_id)
    if duel is None:
        raise DuelError("Дуэль ёфт нашуд")
    if not duel.is_participant(viewer_id):
        raise DuelError("Шумо дар ин дуэль бозӣ намекунед")
    _touch(duel, viewer_id, now)
    forfeit = check_forfeit(db, duel_id=duel_id, now=now)
    db.commit()

    duel = _locked_duel(db, duel_id)
    assert duel is not None
    kicks = _all_kicks(db, duel.id)
    goals_a, goals_b = _scores(db, duel)
    snap = _pending_snapshot(db, duel.id)

    my_role: str | None = None
    my_choice: dict | None = None
    my_submitted = False
    opp_submitted = False
    shooter_id: int | None = None
    defender_id: int | None = None
    deadline: str | None = None

    if snap is not None and duel.status == STATUS_ACTIVE:
        shooter_id = snap.shooter_id
        defender_id = snap.defender_id
        if viewer_id == snap.shooter_id:
            my_role = "shooter"
            my_submitted = snap.shooter_submitted_at is not None
            if my_submitted:
                my_choice = {
                    "aim_x": snap.shooter_aim_x,
                    "aim_y": snap.shooter_aim_y,
                    "power": snap.shooter_power,
                }
            opp_submitted = snap.defender_submitted_at is not None
        elif viewer_id == snap.defender_id:
            my_role = "defender"
            my_submitted = snap.defender_submitted_at is not None
            if my_submitted:
                my_choice = {"dive_x": snap.defender_dive_x, "dive_y": snap.defender_dive_y}
            opp_submitted = snap.shooter_submitted_at is not None
        if snap.created_at is not None:
            deadline = (
                snap.created_at + timedelta(seconds=CHOICE_TIMEOUT_SEC)
            ).isoformat()

    last_kick = _kick_out(kicks[-1], duel) if kicks else None

    state: dict[str, Any] = {
        "duel_id": duel.id,
        "status": duel.status,
        "invite_code": duel.invite_code,
        "stake_tjs": _money(_dec(duel.stake_tjs)),
        "player_a_id": duel.player_a_id,
        "player_b_id": duel.player_b_id,
        "kicks_taken": len(kicks),
        "round_num": snap.round_num if snap is not None else len(kicks),
        "sudden_death": bool(snap.sudden_death) if snap is not None else len(kicks) > MAX_KICKS,
        "score": {"a": goals_a, "b": goals_b},
        "shooter_id": shooter_id,
        "defender_id": defender_id,
        "my_role": my_role,
        "my_choice_submitted": my_submitted,
        "opponent_choice_submitted": opp_submitted,
        "my_choice": my_choice,
        "deadline": deadline,
        "last_kick": last_kick,
        "winner_id": duel.winner_id,
        "finished": duel.status == STATUS_FINISHED,
        "payout_paid": bool(duel.payout_paid),
    }
    if forfeit is not None:
        state["forfeit"] = forfeit
    return state


__all__ = [
    "DuelError",
    "STATUS_CREATED",
    "STATUS_ACTIVE",
    "STATUS_FINISHED",
    "STATUS_EXPIRED",
    "STAKES_ALLOWED",
    "COMMISSION_RATE",
    "MAX_KICKS",
    "CHOICE_TIMEOUT_SEC",
    "RECONNECT_TIMEOUT_SEC",
    "INVITE_TTL_MIN",
    "create_duel",
    "accept_duel",
    "submit_choice",
    "resolve_kick",
    "get_duel_state",
    "apply_timeouts",
    "payout",
    "forfeit_duel",
    "leave_duel",
    "check_forfeit",
]
