"""🤺 Тестҳои API-и «ДУЭЛ 1v1» (Фаза 2).

Сенарияҳо:
  1  Ҳамаи 5 роут бе токен → 401 (НА 404 = роутҳо сабт шудаанд)
  2  Эълон: стейк, инвайт-код, баланс ҲАНУЗ бетағйир
  3  Стейки нодуруст → 422 (schema) / 400 (сервис)
  4  Қабул: эскроу барои ҲАРДУ, status=active, раунд 1 = A мезанад
  5  Баланс нокифоя → 422 + ҳеҷ пул ҳаракат накард
  6  Қабули худ / коди номаълум → 400
  7  Интихоби ПИНҲОН: қаблан воридшуда дар state-и рақиб НЕСТ
  8  idempotency_key: такрор = 200 бе тағйир; калиди дигар пас аз
     воридкунии аввал → 400
  9  Бозии пурраи 10 лагг → бурд + пардохт (пул = 100% тавозун)
 10  Баробарӣ → sudden death (раундҳои 11, 12) → финиш
 11  Тарк кардан = forfeit → тағйирёфта мебарад
 12  Корбари сеюм ба state даст намезанад → 400
 13  Интихоб қабли қабул → 400; майдонҳои нодуруст → 422/400

⚠️ Натиҷаи геометрӣ бо monkeypatch ба `duel_service._ball_noise = 0`
   ва тирҳои мушаххас (гол = марказ, мимо = x=0.05) қатъӣ мешавад.
"""
from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.services import duel_service

PASSWORD = "TestPassw0rd!"

# Гол: маркази тӯр; мимо: x=0.05 (x < GOAL_X0-POST_W = 0.138 → "wide")
AIM_GOAL = (0.5, 0.5)
AIM_WIDE = (0.05, 0.5)
DIVE_FAR = (0.05, 0.05)  # баъди clamp → (0.15, 0.22): масофа ≈0.45 > reach


# =====================================================================
# 🧰 Ёригарон (ҳамон услуби test_penalty)
# =====================================================================
def new_phone() -> str:
    return "992" + str(uuid.uuid4().int % 1_000_000_000).zfill(9)


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register(client: TestClient) -> str:
    r = client.post(
        "/api/auth/register",
        json={"phone": new_phone(), "password": PASSWORD, "language": "tj"},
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


def balance_of(client: TestClient, token: str) -> float:
    r = client.get("/api/auth/me", headers=auth(token))
    assert r.status_code == 200, r.text
    return float(r.json()["balance"])


def grant_balance(client: TestClient, token: str, amount: float) -> None:
    adm = admin_token(client)
    uid = user_id_of(client, token)
    r = client.post(
        f"/api/admin/users/{uid}/balance",
        headers=auth(adm),
        json={"user_id": uid, "amount": amount, "reason": "тест"},
    )
    assert r.status_code == 200, r.text


def make_players(client: TestClient, balance: float = 100.0) -> tuple[str, str]:
    """Ду бозигар бо баланс."""
    ta, tb = register(client), register(client)
    grant_balance(client, ta, balance)
    grant_balance(client, tb, balance)
    return ta, tb


def create_duel(client: TestClient, token: str, stake: int = 5) -> dict:
    r = client.post(
        "/api/duel/create", json={"stake_tjs": stake}, headers=auth(token)
    )
    assert r.status_code == 200, r.text
    return r.json()


def accept_duel(client: TestClient, token: str, code: str) -> dict:
    r = client.post(f"/api/duel/{code}/accept", headers=auth(token))
    assert r.status_code == 200, r.text
    return r.json()


def start_duel(client: TestClient, ta: str, tb: str, stake: int = 5) -> int:
    st = create_duel(client, ta, stake)
    st2 = accept_duel(client, tb, st["invite_code"])
    assert st2["status"] == "active"
    return st2["duel_id"]


def choose(client: TestClient, token: str, duel_id: int, **kw):
    return client.post(
        f"/api/duel/{duel_id}/choose", json=kw, headers=auth(token)
    )


def get_state(client: TestClient, token: str, duel_id: int) -> dict:
    r = client.get(f"/api/duel/{duel_id}/state", headers=auth(token))
    assert r.status_code == 200, r.text
    return r.json()


def play_round(
    client: TestClient, duel_id: int, ta: str, tb: str,
    *, round_num: int, aim, dive,
) -> tuple[dict, dict]:
    """Як раунд: навбати мезананда аз раунд (1 = A, 2 = B, ...)."""
    shooter_a = round_num % 2 == 1
    if shooter_a:
        ra = choose(client, ta, duel_id, aim_x=aim[0], aim_y=aim[1], power=1)
        rb = choose(client, tb, duel_id, dive_x=dive[0], dive_y=dive[1])
    else:
        rb = choose(client, tb, duel_id, aim_x=aim[0], aim_y=aim[1], power=1)
        ra = choose(client, ta, duel_id, dive_x=dive[0], dive_y=dive[1])
    assert ra.status_code == 200, ra.text
    assert rb.status_code == 200, rb.text
    return ra.json(), rb.json()


# =====================================================================
# 1. Ҳамаи роутҳо бе токен → 401 (НА 404)
# =====================================================================
def test_routes_require_auth(client: TestClient):
    checks = [
        ("POST", "/api/duel/create", {"stake_tjs": 5}),
        ("POST", "/api/duel/ABCD1234/accept", None),
        ("GET", "/api/duel/1/state", None),
        ("POST", "/api/duel/1/choose", {"aim_x": 0.5, "aim_y": 0.5, "power": 1}),
        ("POST", "/api/duel/1/leave", None),
    ]
    for method, url, body in checks:
        r = client.request(method, url, json=body) if body is not None else client.request(method, url)
        assert r.status_code == 401, f"{method} {url} → {r.status_code}: {r.text}"
        assert r.status_code != 404


# =====================================================================
# 2-3. Эълон + санҷиши стейк
# =====================================================================
def test_create_returns_invite_and_freezes_nothing(client: TestClient):
    ta, _tb = make_players(client)
    bal = balance_of(client, ta)
    st = create_duel(client, ta, 5)

    assert st["status"] == "created"
    assert len(st["invite_code"]) == 8  # 4 ҳарф + 4 рақам
    assert float(st["stake_tjs"]) == 5.0
    assert st["player_b_id"] is None
    assert st["score"] == {"a": 0, "b": 0}
    # Стейк ҲАНУЗ бурида нашудааст (эскроу дар вақти қабул)
    assert balance_of(client, ta) == bal


def test_create_invalid_stakes(client: TestClient):
    ta, _tb = make_players(client)
    # 0 / манфӣ → 422 (Pydantic gt=0)
    r = client.post("/api/duel/create", json={"stake_tjs": 0}, headers=auth(ta))
    assert r.status_code == 422, r.text
    r = client.post("/api/duel/create", json={"stake_tjs": -5}, headers=auth(ta))
    assert r.status_code == 422, r.text
    # 7 → аз ҳудуди STAKES_ALLOWED берун → 400 (DuelError)
    r = client.post("/api/duel/create", json={"stake_tjs": 7}, headers=auth(ta))
    assert r.status_code == 400, r.text
    # Дуюм дуэли ҳамзамон → 400
    create_duel(client, ta, 5)
    r = client.post("/api/duel/create", json={"stake_tjs": 10}, headers=auth(ta))
    assert r.status_code == 400, r.text


# =====================================================================
# 4-6. Қабул + эскроу
# =====================================================================
def test_accept_escrow_both_balances(client: TestClient):
    ta, tb = make_players(client, 100.0)
    st = create_duel(client, ta, 10)
    st2 = accept_duel(client, tb, st["invite_code"])

    assert st2["status"] == "active"
    assert st2["player_b_id"] == user_id_of(client, tb)
    assert float(st2["stake_tjs"]) == 10.0
    # Раунд 1: A мезанад
    assert st2["shooter_id"] == user_id_of(client, ta)
    assert st2["defender_id"] == user_id_of(client, tb)
    assert st2["my_role"] == "defender"  # ин state барои B аст
    assert balance_of(client, ta) == 90.0
    assert balance_of(client, tb) == 90.0


def test_accept_insufficient_balance(client: TestClient):
    ta, tb = make_players(client, 100.0)
    # Баланси B = 0
    from app.database import SessionLocal
    from app.models import User

    with SessionLocal() as db:
        u = db.get(User, user_id_of(client, tb))
        u.balance = 0
        db.commit()

    st = create_duel(client, ta, 50)
    r = client.post(f"/api/duel/{st['invite_code']}/accept", headers=auth(tb))
    assert r.status_code == 422, r.text
    assert "Баланс нокифоя" in r.json()["detail"]

    # Ҳеҷ пул ҳаракат накард + дуэл ҳанӯр created
    assert balance_of(client, ta) == 100.0
    state = get_state(client, ta, st["duel_id"])
    assert state["status"] == "created"
    assert state["player_b_id"] is None


def test_accept_self_and_unknown_code(client: TestClient):
    ta, _tb = make_players(client)
    st = create_duel(client, ta, 5)

    # Зидди худ
    r = client.post(f"/api/duel/{st['invite_code']}/accept", headers=auth(ta))
    assert r.status_code == 400, r.text

    # Коди номаълум
    r = client.post("/api/duel/ZZZZ9999/accept", headers=auth(ta))
    assert r.status_code == 400, r.text
    assert "ёфт нашуд" in r.json()["detail"]

    # Дуюм нафар → 400 (аллакай қабул шуд)
    tb = register(client)
    grant_balance(client, tb, 100)
    accept_duel(client, tb, st["invite_code"])
    tc = register(client)
    grant_balance(client, tc, 100)
    r = client.post(f"/api/duel/{st['invite_code']}/accept", headers=auth(tc))
    assert r.status_code == 400, r.text


# =====================================================================
# 7. Интихоби пинҳон
# =====================================================================
def test_hidden_choice_not_leaked(client: TestClient, monkeypatch):
    monkeypatch.setattr(duel_service, "_ball_noise", lambda sigma: 0.0)
    ta, tb = make_players(client)
    duel_id = start_duel(client, ta, tb, 5)
    uid_a = user_id_of(client, ta)

    # A (тирифтари) интихоб мекунад
    r = choose(client, ta, duel_id, aim_x=0.42, aim_y=0.63, power=3)
    assert r.status_code == 200, r.text
    mine = r.json()
    assert mine["my_choice_submitted"] is True
    assert mine["my_choice"] == {"aim_x": 0.42, "aim_y": 0.63, "power": 3}

    # State-и B: ҲЕҶ ГОҲ интихоби A намерасад
    state_b = get_state(client, tb, duel_id)
    assert state_b["opponent_choice_submitted"] is True
    assert state_b["my_choice"] is None
    assert state_b["my_choice_submitted"] is False
    assert state_b["last_kick"] is None  # раунд ҳанӯр ҳал нашудааст
    # Ҳисоб → 0 ва ҳеҷ маълумоти тир дар ҷои дигар нест
    assert state_b["score"] == {"a": 0, "b": 0}
    assert "0.42" not in str(state_b)

    # State-и худи A: хоиши худаш ҳаст (ин ғайритағйирёбанда аст)
    state_a = get_state(client, ta, duel_id)
    assert state_a["my_choice"] == {"aim_x": 0.42, "aim_y": 0.63, "power": 3}
    assert state_a["shooter_id"] == uid_a

    # B див мезанад → раунд ҳал мешавад → ҳарду last_kick мебинанд
    r = choose(client, tb, duel_id, dive_x=0.15, dive_y=0.22)
    assert r.status_code == 200, r.text
    state_b = get_state(client, tb, duel_id)
    assert state_b["last_kick"] is not None
    assert state_b["last_kick"]["round_num"] == 1
    assert state_b["score"] == {"a": 1, "b": 0}  # марказ > масофаи clamp → ГОЛ


# =====================================================================
# 8. idempotency_key
# =====================================================================
def test_choose_idempotency_key(client: TestClient):
    ta, tb = make_players(client)
    duel_id = start_duel(client, ta, tb, 5)

    r1 = choose(client, ta, duel_id, aim_x=0.5, aim_y=0.5, power=2,
                idempotency_key="key-1")
    assert r1.status_code == 200, r1.text

    # Такрори ҳамон калид → 200, бе хатогӣ, ҳамон ҳолат
    r2 = choose(client, ta, duel_id, aim_x=0.5, aim_y=0.5, power=2,
                idempotency_key="key-1")
    assert r2.status_code == 200, r2.text
    assert r2.json()["my_choice"] == r1.json()["my_choice"]

    # Калиди ДИГАР пас аз воридкунии аввал → 400 (аллакай қабул шуд)
    r3 = choose(client, ta, duel_id, aim_x=0.1, aim_y=0.1, power=5,
                idempotency_key="key-2")
    assert r3.status_code == 400, r3.text

    # Бе калид ҳам кор мекунад (idempotency optional)
    r4 = choose(client, tb, duel_id, dive_x=0.5, dive_y=0.5)
    assert r4.status_code == 200, r4.text


# =====================================================================
# 9. Бозии пурраи 10 лагг → пардохт
# =====================================================================
def test_full_duel_payout_conserves_money(client: TestClient, monkeypatch):
    monkeypatch.setattr(duel_service, "_ball_noise", lambda sigma: 0.0)
    ta, tb = make_players(client, 100.0)
    duel_id = start_duel(client, ta, tb, 5)

    for n in range(1, 11):
        if n % 2 == 1:
            # A мезанад → ГОЛ (B дур мезанад)
            play_round(client, duel_id, ta, tb,
                       round_num=n, aim=AIM_GOAL, dive=DIVE_FAR)
        else:
            # B мезанад → МИМО (A дар марказ)
            play_round(client, duel_id, ta, tb,
                       round_num=n, aim=AIM_WIDE, dive=AIM_GOAL)
        st = get_state(client, ta, duel_id)
        goals_a = (n + 1) // 2
        assert st["score"]["a"] == goals_a, f"раунд {n}: {st['score']}"
        assert st["score"]["b"] == 0

    st = get_state(client, ta, duel_id)
    assert st["finished"] is True
    assert st["status"] == "finished"
    assert st["winner_id"] == user_id_of(client, ta)
    assert st["payout_paid"] is True
    assert st["kicks_taken"] == 10
    assert st["last_kick"]["result"] == "wide"

    # Тавозуни пул: 100+100 → пардохт 10-1=9 барои A, комиссия 1
    assert balance_of(client, ta) == 104.0
    assert balance_of(client, tb) == 95.0
    assert 104.0 + 95.0 == 199.0  # 200 - 1 комиссия

    # Такрори state → ҳамон натиҷа (пардохт ровно як маротиба)
    st2 = get_state(client, tb, duel_id)
    assert st2["payout_paid"] is True
    assert balance_of(client, ta) == 104.0


# =====================================================================
# 10. Баробарӣ → sudden death
# =====================================================================
def test_sudden_death_via_api(client: TestClient, monkeypatch):
    monkeypatch.setattr(duel_service, "_ball_noise", lambda sigma: 0.0)
    ta, tb = make_players(client, 100.0)
    duel_id = start_duel(client, ta, tb, 5)

    # Раундҳои 1..10: ҲАРДУ мезананд → ҳама ГОЛ → 5-5
    for n in range(1, 11):
        play_round(client, duel_id, ta, tb, round_num=n, aim=AIM_GOAL, dive=DIVE_FAR)
    st = get_state(client, ta, duel_id)
    assert st["score"] == {"a": 5, "b": 5}
    assert st["finished"] is False
    assert st["round_num"] == 11
    assert st["sudden_death"] is True

    # Раунд 11 (A) → ГОЛ → 6-5, ҳанӯр давом дорад (то ҷуфт)
    play_round(client, duel_id, ta, tb, round_num=11, aim=AIM_GOAL, dive=DIVE_FAR)
    st = get_state(client, ta, duel_id)
    assert st["score"] == {"a": 6, "b": 5}
    assert st["finished"] is False

    # Раунд 12 (B) → МИМО → 6-5 дар ҷуфт → FINISH
    play_round(client, duel_id, ta, tb, round_num=12, aim=AIM_WIDE, dive=AIM_GOAL)
    st = get_state(client, ta, duel_id)
    assert st["finished"] is True
    assert st["winner_id"] == user_id_of(client, ta)
    assert st["kicks_taken"] == 12


# =====================================================================
# 11. Тарк кардан = forfeit
# =====================================================================
def test_leave_forfeit_pays_opponent(client: TestClient):
    ta, tb = make_players(client, 100.0)
    duel_id = start_duel(client, ta, tb, 10)

    r = client.post(f"/api/duel/{duel_id}/leave", headers=auth(ta))
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["forfeit"] is True
    assert res["loser_id"] == user_id_of(client, ta)
    assert res["winner_id"] == user_id_of(client, tb)
    assert float(res["pot"]) == 20.0
    assert float(res["commission"]) == 2.0
    assert float(res["payout"]) == 18.0

    # B мебарад: 100-10+18 = 108; A 100-10 = 90
    assert balance_of(client, tb) == 108.0
    assert balance_of(client, ta) == 90.0

    st = get_state(client, tb, duel_id)
    assert st["finished"] is True
    assert st["winner_id"] == user_id_of(client, tb)

    # Такрори leave → 400 (фаъол нест) + пул боз ҳаракат накард
    r = client.post(f"/api/duel/{duel_id}/leave", headers=auth(ta))
    assert r.status_code == 400, r.text
    assert balance_of(client, tb) == 108.0


# =====================================================================
# 12. Корбари сеюм
# =====================================================================
def test_third_user_cannot_touch_duel(client: TestClient):
    ta, tb = make_players(client)
    duel_id = start_duel(client, ta, tb, 5)
    tc = register(client)
    grant_balance(client, tc, 100)

    r = client.get(f"/api/duel/{duel_id}/state", headers=auth(tc))
    assert r.status_code == 400, r.text
    r = choose(client, tc, duel_id, aim_x=0.5, aim_y=0.5, power=1)
    assert r.status_code == 400, r.text
    r = client.post(f"/api/duel/{duel_id}/leave", headers=auth(tc))
    assert r.status_code == 400, r.text
    # Ҳанӯз ҳамон 2 бозигар
    assert balance_of(client, ta) == 95.0
    assert balance_of(client, tb) == 95.0


# =====================================================================
# 13. Санҷишҳои вуруд
# =====================================================================
def test_choose_validation(client: TestClient):
    ta, tb = make_players(client)

    # Қабли қабул (status=created) → 400
    st = create_duel(client, ta, 5)
    r = choose(client, ta, st["duel_id"], aim_x=0.5, aim_y=0.5, power=1)
    assert r.status_code == 400, r.text
    assert "фаъол нест" in r.json()["detail"]

    # Ҳамон дуэлро қабул мекунем → active (як дуэли фаъол = 1)
    duel_id = accept_duel(client, tb, st["invite_code"])["duel_id"]

    # Ҳудуди schema → 422
    for bad in ({"aim_x": 1.5, "aim_y": 0.5, "power": 1},
                {"aim_x": 0.5, "aim_y": -0.1, "power": 1},
                {"aim_x": 0.5, "aim_y": 0.5, "power": 9},
                {"aim_x": 0.5, "aim_y": 0.5, "power": 0}):
        r = choose(client, ta, duel_id, **bad)
        assert r.status_code == 422, (bad, r.text)

    # Тирифтари бе aim → 400 (DuelError: aim_x лозим аст)
    r = choose(client, ta, duel_id, dive_x=0.5, dive_y=0.5)
    assert r.status_code == 400, r.text
    assert "aim_x" in r.json()["detail"]

    # Дарвозабон бе dive → 400
    r = choose(client, tb, duel_id, aim_x=0.5, aim_y=0.5, power=1)
    assert r.status_code == 400, r.text
    assert "dive_x" in r.json()["detail"]

    # Роҳи номаълум → 404 (SPA fallback / роут нест)
    r = client.get(f"/api/duel/{duel_id}/nope", headers=auth(ta))
    assert r.status_code == 404, r.text


# =====================================================================
# 14. Дуэл дигар фаъол нест → 400
# =====================================================================
def test_one_active_duel_per_user(client: TestClient):
    ta, tb = make_players(client)
    start_duel(client, ta, tb, 5)
    # A дигар дуэл сохта наметавонад
    r = client.post("/api/duel/create", json={"stake_tjs": 5}, headers=auth(ta))
    assert r.status_code == 400, r.text
    assert "фаъол" in r.json()["detail"]
    # B ҳам
    r = client.post("/api/duel/create", json={"stake_tjs": 5}, headers=auth(tb))
    assert r.status_code == 400, r.text


# =====================================================================
# 15. Бекор кардани эълони беқабул (пули банд нашудааст)
# =====================================================================
def test_cancel_unaccepted_invite(client: TestClient):
    ta, tb = make_players(client)
    st = create_duel(client, ta, 5)

    # Эълонкунанда метавонад фавран бекор кунад → бе forfeit, бе пардохт
    r = client.post(f"/api/duel/{st['duel_id']}/leave", headers=auth(ta))
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["cancelled"] is True
    assert res["forfeit"] is False
    assert float(res["payout"]) == 0.0
    # Пул ҳеҷ ҷо набуд (эскроу дар вақти қабул)
    assert balance_of(client, ta) == 100.0

    # Ҷои дуэли нав ФАВРАН кушода мешавад (бе интизории 10 дақиқа)
    st2 = create_duel(client, ta, 10)
    assert st2["duel_id"] != st["duel_id"]

    # Ғайриэълонкунанда бекор карда наметавонад
    r = client.post(f"/api/duel/{st2['duel_id']}/leave", headers=auth(tb))
    assert r.status_code == 400, r.text

    # Эълони кӯҳнаи беқабул дар сохтани нав БЕКОР НАМЕГАРДАД (10 дақиқа)
    # → ин ҷо: st2 ҳанӯр created аст → эълони дуввум 400
    r = client.post("/api/duel/create", json={"stake_tjs": 5}, headers=auth(ta))
    assert r.status_code == 400, r.text


def test_stale_created_invite_auto_expires(client: TestClient):
    """Эълони беқабул пас аз 10 дақиқа худаш expired мешавад → ҷои дуэли нав."""
    from datetime import datetime, timedelta

    from app.database import SessionLocal
    from app.models import Duel
    from app.services import duel_service
    from app.time import utcnow

    ta, _tb = make_players(client)
    st = create_duel(client, ta, 5)
    uid = user_id_of(client, ta)

    with SessionLocal() as db:
        # 11 дақиқа гузашт → эълони кӯҳна аз роҳ бардошта мешавад
        fresh = duel_service.create_duel(
            db, player_a_id=uid, stake_tjs=10,
            now=utcnow() + timedelta(minutes=11),
        )
        assert fresh.id != st["duel_id"]
        db.refresh(fresh)
        old = db.get(Duel, st["duel_id"])
        assert old is not None
        assert old.status == "expired"
