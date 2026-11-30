"""🔁 Идемпотентсияи /api/penalty/play (Марҳилаи D).

Сенарияҳо:
  1  Ҳамон калид ду маротиба → ЯК буриш, як сатр, ҷавоби БАРОБАР
  2  Калиди гуногун → ДУ буриш, ду сатр
  3  Ҳамон калид + шарти дигар → 400 (на натиҷаи кӯҳна)
  4  Ҳамон калид + режим/зонаи дигар → 400
  5  Калид = NULL → рафтори пешин (ҳар даъват = як давр нав)

⚠️ Танҳо SQLite-и муваққатӣ (tests/conftest.py) + баланс аз тугмаи админ.
   Ҳеҷ дархост ба сервери воқеӣ намеравад, базаи PostgreSQL дастрас нест.
"""
from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.models import BalanceTransaction, PenaltyRound
from app.services import penalty

PASSWORD = "TestPassw0rd!"


# =====================================================================
# 🧰 Ёрӣ (ҳамон шакли tests/test_penalty.py)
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


def set_config(client: TestClient, *, win_prob: float, coefficient: str = "2.00") -> None:
    adm = admin_token(client)
    payload = {
        "enabled": True,
        "min_bet": "1",
        "max_bet": "500",
        "modes": {"shoot": "2.00", "defend": "3.00"},
        "keeper_weights": [1, 1, 1, 1, 1, 1],
        "shooter_weights": [1, 1, 1, 1, 1, 1],
        "tiers": [
            {
                "min_bet": "1",
                "max_bet": "500",
                "win_prob": win_prob,
                "coefficient": coefficient,
            }
        ],
    }
    r = client.put("/api/admin/penalty/settings", headers=auth(adm), json=payload)
    assert r.status_code == 200, r.text


def _fresh_file(tmp_path, monkeypatch) -> None:
    """Конфиг дар тест ТАНҲО ба tmp_path навишта шавад (на ба repo)."""
    monkeypatch.setattr(penalty, "_FILE", tmp_path / "penalty_config.json")


def rounds_of(user_id: int) -> list[PenaltyRound]:
    db = SessionLocal()
    try:
        return (
            db.query(PenaltyRound)
            .filter(PenaltyRound.user_id == user_id)
            .order_by(PenaltyRound.id.desc())
            .all()
        )
    finally:
        db.close()


def penalty_entries(user_id: int) -> list[tuple[str, float]]:
    db = SessionLocal()
    try:
        rows = (
            db.query(BalanceTransaction)
            .filter(BalanceTransaction.user_id == user_id)
            .order_by(BalanceTransaction.id.desc())
            .all()
        )
    finally:
        db.close()
    return [
        (e.kind, float(e.amount))
        for e in rows
        if (e.reason or "").startswith("Пеналти")
    ]


def shoot_payload(key: str | None, *, bet: float = 10, zone: int = 2) -> dict:
    p: dict = {"mode": "shoot", "bet": bet, "zone": zone, "speed_level": "yellow"}
    if key is not None:
        p["idempotency_key"] = key
    return p


def play(client: TestClient, token: str, payload: dict):
    return client.post("/api/penalty/play", headers=auth(token), json=payload)


# =====================================================================
# 1. ҲАМОН КАЛИД → ЯК БУРИШ, ҶАВОБИ БАРОБАР
# =====================================================================
def test_same_key_single_charge_same_response(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=1.0)
    uid = user_id_of(client, token)

    payload = shoot_payload("key-A")

    r1 = play(client, token, payload)
    assert r1.status_code == 200, r1.text
    out1 = r1.json()

    r2 = play(client, token, payload)
    assert r2.status_code == 200, r2.text
    out2 = r2.json()

    # Ҷавоби такрорӣ = ҷавоби аввал, ҳамаи майдонҳо баробар
    assert out1 == out2
    assert out1["round_id"] == out2["round_id"]
    # x / y / speed_level аз сатр омадаанд, на аз пешфарз
    assert out1["x"] == 0.5 and out1["y"] == 0.5
    assert out1["speed_level"] == 1  # "yellow" → 1

    # Як буриш, як сатр, як пардохт
    assert float(out2["balance"]) == 110.0
    assert balance_of(client, token) == 110.0
    assert len(rounds_of(uid)) == 1
    entries = penalty_entries(uid)
    assert entries.count(("debit", -10.0)) == 1
    assert entries.count(("credit", 20.0)) == 1

    # Калид дар сатр нигоҳ дошта шуд
    assert rounds_of(uid)[0].idempotency_key == "key-A"


# =====================================================================
# 2. КАЛИДИ ГУНОГУН → ДУ БУРИШ
# =====================================================================
def test_different_keys_two_charges(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=1.0)
    uid = user_id_of(client, token)

    r1 = play(client, token, shoot_payload("key-B1"))
    assert r1.status_code == 200, r1.text
    r2 = play(client, token, shoot_payload("key-B2"))
    assert r2.status_code == 200, r2.text

    out1, out2 = r1.json(), r2.json()
    assert out1["round_id"] != out2["round_id"]
    assert float(out1["balance"]) == 110.0
    assert float(out2["balance"]) == 120.0
    assert balance_of(client, token) == 120.0

    assert len(rounds_of(uid)) == 2
    entries = penalty_entries(uid)
    assert entries.count(("debit", -10.0)) == 2
    assert entries.count(("credit", 20.0)) == 2


# =====================================================================
# 3. ҲАМОН КАЛИД + ШАРТИ ДИГАР → 400
# =====================================================================
def test_same_key_different_bet_rejected(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=1.0)
    uid = user_id_of(client, token)

    r1 = play(client, token, shoot_payload("key-C", bet=10))
    assert r1.status_code == 200, r1.text

    r2 = play(client, token, shoot_payload("key-C", bet=20))
    assert r2.status_code == 400, r2.text

    # Ҳеҷ буриши дуввум, ҳеҷ сатри нав
    assert balance_of(client, token) == 110.0
    assert len(rounds_of(uid)) == 1
    assert penalty_entries(uid).count(("debit", -10.0)) == 1


# =====================================================================
# 4. ҲАМОН КАЛИД + РЕЖИМ/ЗОНАИ ДИГАР → 400
# =====================================================================
def test_same_key_different_mode_or_zone_rejected(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=1.0)
    uid = user_id_of(client, token)

    r1 = play(client, token, shoot_payload("key-D", zone=2))
    assert r1.status_code == 200, r1.text

    # Дигар зона
    r2 = play(client, token, shoot_payload("key-D", zone=4))
    assert r2.status_code == 400, r2.text

    # Дигар режим (defend — speed_level лозим нест)
    r3 = play(
        client,
        token,
        {"mode": "defend", "bet": 10, "zone": 2, "idempotency_key": "key-D"},
    )
    assert r3.status_code == 400, r3.text

    assert balance_of(client, token) == 110.0
    assert len(rounds_of(uid)) == 1


# =====================================================================
# 5. КАЛИД = NULL → РАФТОРИ ПЕШИН (ҳар даъват = як давр)
# =====================================================================
def test_no_key_keeps_old_behaviour(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=1.0)
    uid = user_id_of(client, token)

    r1 = play(client, token, shoot_payload(None))
    assert r1.status_code == 200, r1.text
    r2 = play(client, token, shoot_payload(None))
    assert r2.status_code == 200, r1.text

    assert float(r1.json()["balance"]) == 110.0
    assert float(r2.json()["balance"]) == 120.0
    assert balance_of(client, token) == 120.0

    rounds = rounds_of(uid)
    assert len(rounds) == 2
    assert all(r.idempotency_key is None for r in rounds)
    entries = penalty_entries(uid)
    assert entries.count(("debit", -10.0)) == 2
    assert entries.count(("credit", 20.0)) == 2
