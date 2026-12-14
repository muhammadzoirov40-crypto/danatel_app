"""Тестҳои Дуэли 1v1 Penalty — Фаза 1 (backend, SQLite, бе stub).

Муҳити тест: DB = SQLite муваққатӣ, Telegram хомӯш, ҳеҷ дархост ба сервер.
Ҳамаи натиҷаҳои геометрӣ бо `_ball_noise = 0` детерминизм мешаванд.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.time import utcnow
from app.database import SessionLocal
from app.models import BalanceTransaction, Duel, DuelKick, DuelStateSnapshot, User
from app.services import duel_service
from app.services.duel_service import (
    CHOICE_TIMEOUT_SEC,
    MAX_KICKS,
    RECONNECT_TIMEOUT_SEC,
    DuelError,
    accept_duel,
    apply_timeouts,
    check_forfeit,
    create_duel,
    get_duel_state,
    leave_duel,
    payout,
    resolve_kick,
    submit_choice,
)

PASSWORD = "TestPassw0rd!"
T0 = utcnow().replace(microsecond=0)  # вақти дохили тест, доимӣ


# =====================================================================
# 🧰 Ёрӣ
# =====================================================================
def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register(client: TestClient) -> str:
    r = client.post(
        "/api/auth/register",
        json={
            "phone": "992" + str(uuid.uuid4().int % 1_000_000_000).zfill(9),
            "password": PASSWORD,
            "language": "tj",
        },
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def admin_token(client: TestClient) -> str:
    from app.config import settings

    r = client.post(
        "/api/auth/login",
        json={"phone": settings.ADMIN_PHONE, "password": settings.ADMIN_PASSWORD},
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def user_id_of(client: TestClient, token: str) -> int:
    r = client.get("/api/auth/me", headers=auth(token))
    assert r.status_code == 200, r.text
    return r.json()["id"]


def grant_balance(client: TestClient, token: str, amount: float) -> None:
    adm = admin_token(client)
    uid = user_id_of(client, token)
    r = client.post(
        f"/api/admin/users/{uid}/balance",
        headers=auth(adm),
        json={"user_id": uid, "amount": amount, "reason": "тест"},
    )
    assert r.status_code == 200, r.text


def make_user(client: TestClient, balance: float = 0.0) -> tuple[str, int]:
    token = register(client)
    uid = user_id_of(client, token)
    if balance:
        grant_balance(client, token, balance)
    return token, uid


@pytest.fixture()
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(autouse=True)
def _deterministic(monkeypatch):
    """Геометрия бе садо: натиҷа танҳо аз интихобҳо вобаста аст."""
    monkeypatch.setattr(duel_service, "_ball_noise", lambda sigma: 0.0)
    monkeypatch.setattr(duel_service, "_random_aim", lambda: (0.5, 0.5))
    monkeypatch.setattr(duel_service, "_random_dive", lambda: (0.1, 0.1))


def make_duel(
    client: TestClient,
    db,
    *,
    a_bal: float = 100.0,
    b_bal: float = 100.0,
    stake: int = 10,
    now: datetime = T0,
):
    _, ida = make_user(client, a_bal)
    _, idb = make_user(client, b_bal)
    duel = create_duel(db, player_a_id=ida, stake_tjs=stake, now=now)
    duel = accept_duel(db, code=duel.invite_code, player_b_id=idb, now=now)
    return duel, ida, idb


def refetch(db, duel_id: int) -> Duel:
    db.expire_all()
    return db.get(Duel, duel_id)


def bal(db, user_id: int) -> float:
    db.expire_all()
    return float(db.get(User, user_id).balance or 0)


def kicks_of(db, duel_id: int) -> list[DuelKick]:
    return (
        db.query(DuelKick)
        .filter(DuelKick.duel_id == duel_id)
        .order_by(DuelKick.round_num)
        .all()
    )


def escrow_rows(db, invite_code: str) -> list[BalanceTransaction]:
    return (
        db.query(BalanceTransaction)
        .filter(BalanceTransaction.reason == f"Дуэль ставка: {invite_code}")
        .all()
    )


def choice_paths(obj, path="$") -> list[str]:
    """Ҳамаи калидҳои интихоб (aim_*/dive_*/power) дар ҳар қисмати state."""
    found: list[str] = []
    if isinstance(obj, dict):
        for key, value in obj.items():
            if key in ("aim_x", "aim_y", "dive_x", "dive_y", "power"):
                found.append(f"{path}.{key}")
            found.extend(choice_paths(value, f"{path}.{key}"))
    elif isinstance(obj, list):
        for i, value in enumerate(obj):
            found.extend(choice_paths(value, f"{path}[{i}]"))
    return found


def play_round(db, duel, *, shooter_id, defender_id, aim, dive, now, power=1):
    submit_choice(
        db, duel_id=duel.id, user_id=shooter_id,
        aim_x=aim[0], aim_y=aim[1], power=power, now=now,
        idempotency_key=f"s{duel.id}-{now}-s",
    )
    submit_choice(
        db, duel_id=duel.id, user_id=defender_id,
        dive_x=dive[0], dive_y=dive[1], now=now,
        idempotency_key=f"d{duel.id}-{now}-d",
    )


def play_decisive(db, duel, ida: int, idb: int) -> datetime:
    """10 лагг: A ҳамеша гол мезанад, B ҳамеша мимо → A мебарад."""
    now = T0
    for i in range(MAX_KICKS):
        now = now + timedelta(seconds=2)
        if i % 2 == 0:  # A мезанад
            play_round(
                db, duel, shooter_id=ida, defender_id=idb,
                aim=(0.5, 0.5), dive=(0.1, 0.1), now=now,
            )
        else:  # B мезанад → беруни тӯр
            play_round(
                db, duel, shooter_id=idb, defender_id=ida,
                aim=(0.02, 0.5), dive=(0.1, 0.1), now=now,
            )
    return now


# =====================================================================
# 1. Сохтан + санҷишҳо
# =====================================================================
def test_create_duel_validation(db, client: TestClient):
    _, uid = make_user(client, 100)
    duel = create_duel(db, player_a_id=uid, stake_tjs=10, now=T0)

    assert duel.status == "created"
    assert float(duel.stake_tjs) == 10.0
    assert len(duel.invite_code) == 8
    assert duel.expires_at == T0 + timedelta(minutes=10)
    assert duel.player_b_id is None
    assert duel.winner_id is None
    assert duel.payout_paid is False
    assert duel.player_a_seen_at == T0

    # стейкҳои нодуруст
    for bad in (999, 7, 0, -5, "abc", None):
        with pytest.raises(DuelError):
            create_duel(db, player_a_id=uid, stake_tjs=bad, now=T0)

    # ЯК дуэли фаъол барои ҳар корбар
    with pytest.raises(DuelError):
        create_duel(db, player_a_id=uid, stake_tjs=50, now=T0)

    # ҳамаи стейкҳои дуруст қабул мешаванд (дуэли нав пас аз барӯхт)
    duel.status = "finished"
    db.commit()
    for stake in (5, 10, 50, 100, 500):
        d = create_duel(db, player_a_id=uid, stake_tjs=stake, now=T0)
        assert float(d.stake_tjs) == float(stake)
        d.status = "finished"
        db.commit()


# =====================================================================
# 2. Қабул: танҳо аввалин, зидди худ, мӯҳлати 10 дақиқа
# =====================================================================
def test_accept_first_accepter_only(db, client: TestClient):
    _, ida = make_user(client, 100)
    _, idb = make_user(client, 100)
    _, idc = make_user(client, 100)
    duel = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)

    duel = accept_duel(db, code=duel.invite_code, player_b_id=idb, now=T0)
    assert duel.status == "active"
    assert duel.player_b_id == idb

    # сеюм нафар → хатогӣ (танҳо як қабулкунанда)
    with pytest.raises(DuelError):
        accept_duel(db, code=duel.invite_code, player_b_id=idc, now=T0)
    assert refetch(db, duel.id).player_b_id == idb


def test_cannot_join_own_duel(db, client: TestClient):
    _, ida = make_user(client, 100)
    duel = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)
    with pytest.raises(DuelError, match="худ"):
        accept_duel(db, code=duel.invite_code, player_b_id=ida, now=T0)
    d = refetch(db, duel.id)
    assert d.status == "created"
    assert d.player_b_id is None


def test_invite_expires_after_10_minutes(db, client: TestClient):
    _, ida = make_user(client, 100)
    _, idb = make_user(client, 100)
    duel = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)

    with pytest.raises(DuelError):
        accept_duel(
            db, code=duel.invite_code, player_b_id=idb,
            now=T0 + timedelta(minutes=10, seconds=1),
        )
    assert refetch(db, duel.id).status == "expired"

    # қабул дар доираи 10 дақиқа → кор мекунад
    d2 = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)
    ok = accept_duel(db, code=d2.invite_code, player_b_id=idb, now=T0 + timedelta(minutes=9))
    assert ok.status == "active"


# =====================================================================
# 3. Эскроу: ЯК транзаксия, баланс нокифоя = ҳеҷ тағйирот
# =====================================================================
def test_escrow_low_balance_is_atomic(db, client: TestClient):
    _, ida = make_user(client, 100)   # кофӣ
    _, idb = make_user(client, 5)     # камтар аз стейк 10
    duel = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)

    with pytest.raises(DuelError, match="окифоя"):
        accept_duel(db, code=duel.invite_code, player_b_id=idb, now=T0)

    # ЯК транзаксия: ҳеҷ буриш, ҳеҷ сатр, ҳеҷ тағйири статус
    assert bal(db, ida) == 100.0
    assert bal(db, idb) == 5.0
    assert escrow_rows(db, duel.invite_code) == []
    d = refetch(db, duel.id)
    assert d.status == "created"
    assert d.player_b_id is None


def test_escrow_moves_both_stakes_and_starts_round(db, client: TestClient):
    _, ida = make_user(client, 100)
    _, idb = make_user(client, 50)
    duel = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)
    duel = accept_duel(db, code=duel.invite_code, player_b_id=idb, now=T0)

    assert bal(db, ida) == 90.0
    assert bal(db, idb) == 40.0

    rows = escrow_rows(db, duel.invite_code)
    assert len(rows) == 2
    assert {r.user_id for r in rows} == {ida, idb}
    assert all(float(r.amount) == -10.0 for r in rows)
    assert all(r.kind == "debit" for r in rows)

    # раунди 1: A мезанад, B дарвозабон
    snap = (
        db.query(DuelStateSnapshot)
        .filter(DuelStateSnapshot.duel_id == duel.id)
        .one()
    )
    assert snap.round_num == 1
    assert snap.shooter_id == ida
    assert snap.defender_id == idb
    assert snap.status == "pending"
    assert snap.sudden_death is False


def test_one_active_duel_per_user(db, client: TestClient):
    _, ida = make_user(client, 100)
    _, idb = make_user(client, 100)
    _, idc = make_user(client, 100)

    d1 = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)
    with pytest.raises(DuelError):
        create_duel(db, player_a_id=ida, stake_tjs=50, now=T0)

    # B қабул кард → B низ дигар дуэли нав сохта наметавонад
    accept_duel(db, code=d1.invite_code, player_b_id=idb, now=T0)
    with pytest.raises(DuelError):
        create_duel(db, player_a_id=idb, stake_tjs=5, now=T0)

    # C дуэли худро месозад, вале A аллакай дар бозӣ аст → қабул номумкин
    d3 = create_duel(db, player_a_id=idc, stake_tjs=5, now=T0)
    with pytest.raises(DuelError):
        accept_duel(db, code=d3.invite_code, player_b_id=ida, now=T0)


# =====================================================================
# 4. Интихобҳои ПИНҲОН + ошкор шудан танҳо баъди ҳарду
# =====================================================================
def test_state_never_leaks_opponent_choice(db, client: TestClient):
    duel, ida, idb = make_duel(client, db)

    # A (тирифтари) интихоб мекунад
    submit_choice(
        db, duel_id=duel.id, user_id=ida,
        aim_x=0.5, aim_y=0.5, power=1, now=T0, idempotency_key="a1",
    )

    st_b = get_duel_state(db, duel_id=duel.id, viewer_id=idb, now=T0)
    assert st_b["opponent_choice_submitted"] is True   # мегӯяд, ки ворид шуд
    assert st_b["my_choice_submitted"] is False
    assert st_b["my_choice"] is None
    assert st_b["last_kick"] is None
    # ҲЕҶ ГОҲ калиди интихоб (aim/dive/power) дар state-и B вуҷуд надорад
    assert choice_paths(st_b) == []

    # A танҳо интихоби ХУДИ ӯро мебинад
    st_a = get_duel_state(db, duel_id=duel.id, viewer_id=ida, now=T0)
    assert st_a["my_choice"] == {"aim_x": 0.5, "aim_y": 0.5, "power": 1}
    assert choice_paths(st_a) == ["$.my_choice.aim_x", "$.my_choice.aim_y", "$.my_choice.power"]
    assert st_a["last_kick"] is None

    # B ҷавоб медиҳад → ҳал шуд → ҳарду ошкор мешаванд
    submit_choice(
        db, duel_id=duel.id, user_id=idb,
        dive_x=0.1, dive_y=0.1, now=T0, idempotency_key="b1",
    )
    st_b2 = get_duel_state(db, duel_id=duel.id, viewer_id=idb, now=T0)
    assert st_b2["kicks_taken"] == 1
    # раунди нав (2) оғоз шуд: ҳанӯз ҳеҷ интихоби нав нест
    assert st_b2["my_choice"] is None
    assert st_b2["opponent_choice_submitted"] is False
    lk = st_b2["last_kick"]
    assert lk["aim_x"] == 0.5 and lk["aim_y"] == 0.5 and lk["power"] == 1
    assert lk["dive_x"] == 0.1
    assert lk["result"] == "goal"          # див дур аз марказ → гол
    assert st_b2["score"] == {"a": 1, "b": 0}


# =====================================================================
# 5. 10 лагг бо навбат → финиш
# =====================================================================
def test_full_10_kick_flow_alternating(db, client: TestClient):
    duel, ida, idb = make_duel(client, db, stake=10)
    now = T0

    for i in range(MAX_KICKS):
        now = now + timedelta(seconds=2)
        if i % 2 == 0:
            play_round(
                db, duel, shooter_id=ida, defender_id=idb,
                aim=(0.5, 0.5), dive=(0.1, 0.1), now=now,
            )
        else:
            play_round(
                db, duel, shooter_id=idb, defender_id=ida,
                aim=(0.02, 0.5), dive=(0.1, 0.1), now=now,
            )
        if i == 1:
            # пас аз 2 лагг ҳанӯз бозӣ идома дорад
            assert refetch(db, duel.id).status == "active"

    d = refetch(db, duel.id)
    assert d.status == "finished"
    assert d.winner_id == ida
    assert d.payout_paid is True
    assert d.finished_at is not None

    kicks = kicks_of(db, duel.id)
    assert len(kicks) == MAX_KICKS
    for idx, k in enumerate(kicks):
        assert k.round_num == idx + 1
        assert k.shooter_id == (ida if idx % 2 == 0 else idb)
        assert k.defender_id == (idb if idx % 2 == 0 else ida)
    assert [k.result for k in kicks][0::2] == ["goal"] * 5   # A: 5 гол
    assert [k.result for k in kicks][1::2] == ["wide"] * 5    # B: мимо

    st = get_duel_state(db, duel_id=duel.id, viewer_id=idb, now=now)
    assert st["kicks_taken"] == 10
    assert st["score"] == {"a": 5, "b": 0}
    assert st["finished"] is True
    assert st["winner_id"] == ida

    # баъди финиш ҳеҷ лагги нав қабул намешавад
    with pytest.raises(DuelError):
        submit_choice(
            db, duel_id=duel.id, user_id=ida,
            aim_x=0.5, aim_y=0.5, power=1, now=now + timedelta(seconds=2),
        )


# =====================================================================
# 6. Баробарӣ → sudden death
# =====================================================================
def test_tie_goes_to_sudden_death(db, client: TestClient):
    duel, ida, idb = make_duel(client, db, stake=50)
    now = T0

    # ҳарду ҳамеша гол → 5:5 пас аз 10 лагг
    for i in range(MAX_KICKS):
        now = now + timedelta(seconds=2)
        shooter, defender = (ida, idb) if i % 2 == 0 else (idb, ida)
        play_round(
            db, duel, shooter_id=shooter, defender_id=defender,
            aim=(0.5, 0.5), dive=(0.1, 0.1), now=now,
        )

    st = get_duel_state(db, duel_id=duel.id, viewer_id=ida, now=now)
    assert refetch(db, duel.id).status == "active"
    assert st["kicks_taken"] == MAX_KICKS
    assert st["score"] == {"a": 5, "b": 5}
    assert st["sudden_death"] is True

    # раунди 11: A мезанад, B дарвозаашро мегирад → сейв (ҳисоб намешавад)
    now = now + timedelta(seconds=2)
    play_round(
        db, duel, shooter_id=ida, defender_id=idb,
        aim=(0.5, 0.5), dive=(0.5, 0.5), now=now,
    )
    st = get_duel_state(db, duel_id=duel.id, viewer_id=idb, now=now)
    assert st["kicks_taken"] == MAX_KICKS + 1
    assert st["score"] == {"a": 5, "b": 5}
    assert refetch(db, duel.id).status == "active"
    assert st["sudden_death"] is True

    # раунди 12: B мезанад, A мегузорад → гол → 5:6 → B мебарад
    now = now + timedelta(seconds=2)
    play_round(
        db, duel, shooter_id=idb, defender_id=ida,
        aim=(0.5, 0.5), dive=(0.1, 0.1), now=now,
    )
    d = refetch(db, duel.id)
    assert d.status == "finished"
    assert d.winner_id == idb
    assert d.payout_paid is True

    sd = [k for k in kicks_of(db, duel.id) if k.round_num > MAX_KICKS]
    assert sorted(k.round_num for k in sd) == [11, 12]
    st = get_duel_state(db, duel_id=duel.id, viewer_id=idb, now=now)
    assert st["score"] == {"a": 5, "b": 6}


# =====================================================================
# 7. Пардохт ровно 1 маротиба + нигоҳ доштани пул
# =====================================================================
def test_payout_exactly_once_money_conserved(db, client: TestClient):
    _, ida = make_user(client, 100)
    _, idb = make_user(client, 100)
    before = bal(db, ida) + bal(db, idb)     # ПЕШ аз эскроу
    assert before == 200.0

    duel = create_duel(db, player_a_id=ida, stake_tjs=10, now=T0)
    duel = accept_duel(db, code=duel.invite_code, player_b_id=idb, now=T0)

    # ҳанӯз тамом нашуда → пардохт мумкин нест
    with pytest.raises(DuelError):
        payout(db, duel_id=duel.id, now=T0)

    now = play_decisive(db, duel, ida, idb)

    # аввалин вызов ҳам already_paid: дар вақти финиш пардохт шуд
    r1 = payout(db, duel_id=duel.id, now=now)
    assert r1["already_paid"] is True
    assert r1["winner_id"] == ida
    assert float(r1["pot"]) == 20.0
    assert float(r1["commission"]) == 2.0
    assert float(r1["payout"]) == 18.0

    # такрори такрорӣ → ҳеҷ credit-и дуюм
    for _ in range(3):
        r = payout(db, duel_id=duel.id, now=now)
        assert r["already_paid"] is True

    credits = [
        r
        for r in db.query(BalanceTransaction).filter(
            BalanceTransaction.user_id == ida,
            BalanceTransaction.kind == "credit",
            BalanceTransaction.reason.like("Дуэль бурд%"),
        ).all()
    ]
    assert len(credits) == 1
    assert float(credits[0].amount) == 18.0

    after_a, after_b = bal(db, ida), bal(db, idb)
    assert after_a == 100.0 - 10 + 18   # 108 — ғолиб
    assert after_b == 100.0 - 10        # 90 — бохт

    # ПУЛ ҲЕҶ ГОҲ нобуд намешавад: sum + комиссия = sum
    commission = 2.0
    assert after_a + after_b + commission == before

    d = refetch(db, duel.id)
    assert d.payout_paid is True
    assert float(d.commission_tjs) == 2.0
    assert d.status == "finished"


# =====================================================================
# 8. Покидан (forfeit): тарк кардан + 30 с набудан
# =====================================================================
def test_forfeit_on_leave(db, client: TestClient):
    duel, ida, idb = make_duel(client, db, a_bal=100, b_bal=100, stake=10)
    res = leave_duel(db, duel_id=duel.id, user_id=ida, now=T0)

    assert res["forfeit"] is True
    assert res["loser_id"] == ida
    assert res["winner_id"] == idb
    assert res["already_paid"] is False
    assert float(res["payout"]) == 18.0

    d = refetch(db, duel.id)
    assert d.status == "finished"
    assert d.winner_id == idb
    assert d.payout_paid is True
    assert bal(db, ida) == 90.0          # ставка гум шуд
    assert bal(db, idb) == 90.0 + 18.0   # 90 + 18


def test_forfeit_after_30_seconds_absence(db, client: TestClient):
    duel, ida, idb = make_duel(client, db)

    # ҳанӯз 30 с нагузашта → ҳеҷ чиз
    assert check_forfeit(db, duel_id=duel.id, now=T0 + timedelta(seconds=RECONNECT_TIMEOUT_SEC)) is None
    assert refetch(db, duel.id).status == "active"

    # A 31 с пеш охирин буд
    d = refetch(db, duel.id)
    d.player_a_seen_at = T0 - timedelta(seconds=RECONNECT_TIMEOUT_SEC + 1)
    db.commit()

    out = check_forfeit(db, duel_id=duel.id, now=T0)
    assert out is not None
    assert out["forfeit"] is True
    assert out["loser_id"] == ida
    assert out["winner_id"] == idb

    d = refetch(db, duel.id)
    assert d.status == "finished"
    assert d.winner_id == idb
    assert d.payout_paid is True

    # дубора санҷидан → ҳеҷ тағйироти нав (идемпотент)
    assert check_forfeit(db, duel_id=duel.id, now=T0) is None
    credits = [
        r
        for r in db.query(BalanceTransaction).filter(
            BalanceTransaction.user_id == idb,
            BalanceTransaction.reason.like("Дуэль бурд%"),
        ).all()
    ]
    assert len(credits) == 1


# =====================================================================
# 9. Тайм-аути 15 с → интихоби тасодуфӣ
# =====================================================================
def test_choice_timeout_fills_missing_choice(db, client: TestClient):
    duel, ida, idb = make_duel(client, db)

    # A танҳо интихоб мекунад (тирифтари)
    submit_choice(
        db, duel_id=duel.id, user_id=ida,
        aim_x=0.5, aim_y=0.5, power=1, now=T0, idempotency_key="t1",
    )

    at_limit = T0 + timedelta(seconds=CHOICE_TIMEOUT_SEC)
    # маҳдудият = 15 с: дар 15 с ҳанӯз ҳеҷ чиз
    assert apply_timeouts(db, duel_id=duel.id, now=at_limit) == 0
    st = get_duel_state(db, duel_id=duel.id, viewer_id=idb, now=at_limit)
    assert st["kicks_taken"] == 0
    assert st["deadline"] == at_limit.isoformat()
    assert st["opponent_choice_submitted"] is True
    assert st["my_choice_submitted"] is False

    # 16 с → дарвозабон бо тасодуфӣ пур мешавад ва ҳал мешавад
    late = at_limit + timedelta(seconds=1)
    assert apply_timeouts(db, duel_id=duel.id, now=late) == 1
    st = get_duel_state(db, duel_id=duel.id, viewer_id=ida, now=late)
    assert st["kicks_taken"] == 1
    lk = st["last_kick"]
    assert lk["dive_x"] == 0.1 and lk["dive_y"] == 0.1   # _random_dive (patch)
    assert lk["result"] == "goal"
    assert refetch(db, duel.id).status == "active"

    # такроран → ҳеҷ чиз нодорад
    assert apply_timeouts(db, duel_id=duel.id, now=late) == 0


# =====================================================================
# 10. Идемпотентсияи интихоб
# =====================================================================
def test_submit_idempotency_key(db, client: TestClient):
    duel, ida, idb = make_duel(client, db)

    submit_choice(
        db, duel_id=duel.id, user_id=ida,
        aim_x=0.5, aim_y=0.5, power=1, now=T0, idempotency_key="same",
    )
    # ҳамон калид → бе хатогӣ, бе тағйир
    submit_choice(
        db, duel_id=duel.id, user_id=ida,
        aim_x=0.9, aim_y=0.9, power=5, now=T0, idempotency_key="same",
    )
    st = get_duel_state(db, duel_id=duel.id, viewer_id=ida, now=T0)
    assert st["kicks_taken"] == 0
    assert st["my_choice"] == {"aim_x": 0.5, "aim_y": 0.5, "power": 1}  # тағйир накард

    # калиди дигар → хатогӣ (аллакай ворид шудааст)
    with pytest.raises(DuelError):
        submit_choice(
            db, duel_id=duel.id, user_id=ida,
            aim_x=0.7, aim_y=0.7, power=2, now=T0, idempotency_key="other",
        )

    # B ҷавоб медиҳад → як лагг
    submit_choice(
        db, duel_id=duel.id, user_id=idb,
        dive_x=0.1, dive_y=0.1, now=T0, idempotency_key="def1",
    )
    assert get_duel_state(db, duel_id=duel.id, viewer_id=ida, now=T0)["kicks_taken"] == 1
    assert len(kicks_of(db, duel.id)) == 1


# =====================================================================
# 11. Сеюм нафар → ҳеҷ дастрасӣ
# =====================================================================
def test_third_person_cannot_see_or_play(db, client: TestClient):
    duel, ida, idb = make_duel(client, db)
    _, idc = make_user(client, 100)

    with pytest.raises(DuelError, match="бозӣ намекунед"):
        get_duel_state(db, duel_id=duel.id, viewer_id=idc, now=T0)
    with pytest.raises(DuelError, match="бозӣ намекунед"):
        submit_choice(
            db, duel_id=duel.id, user_id=idc,
            aim_x=0.5, aim_y=0.5, power=1, now=T0,
        )
    with pytest.raises(DuelError):
        leave_duel(db, duel_id=duel.id, user_id=idc, now=T0)

    # ҳеҷ тағйирот
    d = refetch(db, duel.id)
    assert d.status == "active"
    assert d.winner_id is None
    assert len(kicks_of(db, duel.id)) == 0
    assert bal(db, idc) == 100.0


# =====================================================================
# 12. Санҷиши интихобҳои нодуруст
# =====================================================================
def test_invalid_choice_values_rejected(db, client: TestClient):
    duel, ida, idb = make_duel(client, db)

    bad_shots = [
        dict(aim_x=2, aim_y=0.5, power=1),
        dict(aim_x=0.5, aim_y=-0.1, power=1),
        dict(aim_x="abc", aim_y=0.5, power=1),
        dict(aim_x=0.5, aim_y=0.5, power=9),
        dict(aim_x=0.5, aim_y=0.5, power=0),
        dict(aim_x=0.5, aim_y=0.5),          # power нодорад
        dict(),                               # ҳеҷ маълумот
    ]
    for kwargs in bad_shots:
        with pytest.raises(DuelError):
            submit_choice(db, duel_id=duel.id, user_id=ida, now=T0, **kwargs)

    # дарвозабон бояд dive бидиҳад, на aim
    with pytest.raises(DuelError):
        submit_choice(db, duel_id=duel.id, user_id=idb, dive_x=5, dive_y=0.5, now=T0)
    with pytest.raises(DuelError):
        submit_choice(db, duel_id=duel.id, user_id=idb, dive_x=0.5, now=T0)

    # ҳеҷ лагг сабт нашуд
    assert len(kicks_of(db, duel.id)) == 0
    assert refetch(db, duel.id).status == "active"


# =====================================================================
# 13. Натиҷа = ГЕОМЕТРИЯИ ВОҚЕӢ (духта ба 50/50 нест)
# =====================================================================
def test_real_goal_geometry_replaces_coin_flip():
    from app.games.penalty_logic import GOAL_X0, GOAL_X1, GOAL_Y0, GOAL_Y1

    assert (GOAL_X0, GOAL_X1, GOAL_Y0, GOAL_Y1) == (0.15, 0.85, 0.22, 0.80)

    # беруни тӯр → ҳатман мимо, ҳатман бо ҳамон сабаби solo penalty
    assert resolve_kick(aim_x=0.02, aim_y=0.5, power=3, dive_x=0.9, dive_y=0.5)["result"] == "wide"
    assert resolve_kick(aim_x=0.98, aim_y=0.5, power=3, dive_x=0.1, dive_y=0.5)["result"] == "wide"
    assert resolve_kick(aim_x=0.5, aim_y=0.05, power=3, dive_x=0.9, dive_y=0.5)["result"] == "over"
    assert resolve_kick(aim_x=0.15, aim_y=0.5, power=3, dive_x=0.9, dive_y=0.5)["result"] == "post"
    assert resolve_kick(aim_x=0.5, aim_y=0.22, power=3, dive_x=0.9, dive_y=0.5)["result"] == "bar"

    # дарозии дастрасӣ = KEEPER_REACH × суръат (аз penalty_logic)
    # масофа 0.15: green → 0.205 (сейв), red → 0.122 (гол)
    assert resolve_kick(aim_x=0.5, aim_y=0.5, power=1, dive_x=0.65, dive_y=0.5)["result"] == "saved"
    assert resolve_kick(aim_x=0.5, aim_y=0.5, power=5, dive_x=0.65, dive_y=0.5)["result"] == "goal"

    # дарвозабон дуруст мегирад → ҳатман сейв
    assert resolve_kick(aim_x=0.7, aim_y=0.6, power=2, dive_x=0.7, dive_y=0.6)["result"] == "saved"
    # дарвозабон хато мегирад → ҳатман гол
    assert resolve_kick(aim_x=0.7, aim_y=0.6, power=2, dive_x=0.2, dive_y=0.3)["result"] == "goal"


# =====================================================================
# 14. py_compile (фақлат .py — .sql не)
# =====================================================================
def test_sources_compile():
    import py_compile

    root = Path(__file__).resolve().parents[2]
    py_compile.compile(str(root / "backend/app/services/duel_service.py"), doraise=True)
    py_compile.compile(str(root / "backend/app/models/duel_models.py"), doraise=True)
