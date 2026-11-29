"""⚽ Тестҳои бозии «ПЕНАЛТИ» (Фаза 3).

Сенарияҳо:
  1  /api/penalty/config оммавӣ (бе токен) → ҳудудҳо + ҷадвали душворӣ
  2  /api/penalty/play бе токен → 401
  3  Вуруди нодуруст: зона/режим/шарт → 422
  4  Шарт аз ҳудуди min/max берун → 422
  5  Баланс нокифоя → 422 + баланс бетағйир мемонад
  6  БУРД: пардохт = шарт × кэффициент, баланс +дуруст, давр сабт шуд
  7  БОХТ: пардохт = 0, баланс = баланс - шарт, таърих танҳо буриш
  8  Режими defend: бурд = зонаи баробар, бохт = зонаи дигар
  9  Ду клик: пас аз хурмо баланс сифат → 422 (пули дубра намесӯзад)
 10  /api/penalty/history → даврҳои воқеӣ
 11  /api/admin/penalty/settings: танҳо админ (403 барои оддӣ) + нигоҳдорӣ

⚠️ Натиҷаи тасодуфӣ дар тест бо `win_prob` танзим мешавад (0.0 / 1.0) —
   ҳамон тугмаи админ; файл дар роҳи repo НАМЕНАВИСАД (tmp_path).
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
# 🧰 Ёрӣ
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
    """Баланс аз ҷониби админ (ҳамон тугмаи admin panel)."""
    adm = admin_token(client)
    uid = user_id_of(client, token)
    r = client.post(
        f"/api/admin/users/{uid}/balance",
        headers=auth(adm),
        json={"user_id": uid, "amount": amount, "reason": "тест"},
    )
    assert r.status_code == 200, r.text


def set_config(
    client: TestClient,
    *,
    win_prob: float,
    coefficient: str | None = "2.00",
    min_bet: str = "1",
    max_bet: str = "500",
    shoot_coef: str = "2.00",
    defend_coef: str = "3.00",
) -> dict:
    """Ҷадвали якқатораи душворӣ + кэффициенти ҳар режим (админ)."""
    adm = admin_token(client)
    payload = {
        "enabled": True,
        "min_bet": min_bet,
        "max_bet": max_bet,
        "modes": {"shoot": shoot_coef, "defend": defend_coef},
        "keeper_weights": [1, 1, 1, 1, 1, 1],
        "shooter_weights": [1, 1, 1, 1, 1, 1],
        "tiers": [
            {
                "min_bet": min_bet,
                "max_bet": max_bet,
                "win_prob": win_prob,
                "coefficient": coefficient,
            }
        ],
    }
    r = client.put(
        "/api/admin/penalty/settings", headers=auth(adm), json=payload
    )
    assert r.status_code == 200, r.text
    return r.json()


def play(
    client: TestClient,
    token: str,
    *,
    mode: str = "shoot",
    bet: float = 10,
    zone: int = 2,
) -> dict:
    r = client.post(
        "/api/penalty/play",
        headers=auth(token),
        json={"mode": mode, "bet": bet, "zone": zone, "speed_level": ("yellow" if mode == "shoot" else None)},
    )
    assert r.status_code == 200, r.text
    return r.json()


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


def entries_of(user_id: int) -> list[BalanceTransaction]:
    db = SessionLocal()
    try:
        return (
            db.query(BalanceTransaction)
            .filter(BalanceTransaction.user_id == user_id)
            .order_by(BalanceTransaction.id.desc())
            .all()
        )
    finally:
        db.close()


# =====================================================================
# ⚙️ ФАЙЛИ КОНФИГ — ДАР ТЕСТ ТАНҲО ДАР tmp_path
# =====================================================================
def _fresh_file(tmp_path, monkeypatch):
    monkeypatch.setattr(penalty, "_FILE", tmp_path / "penalty_config.json")


# =====================================================================
# 1. КОНФИГ (оммавӣ)
# =====================================================================
def test_config_is_public(client: TestClient):
    r = client.get("/api/penalty/config")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["zones"] == 6
    assert data["enabled"] is True
    assert float(data["min_bet"]) > 0
    assert float(data["max_bet"]) >= float(data["min_bet"])
    assert data["modes"] == ["shoot", "defend"]
    assert len(data["tiers"]) >= 1
    for t in data["tiers"]:
        assert 0.0 <= t["win_prob"] <= 1.0
        assert float(t["min_bet"]) <= float(t["max_bet"])


# =====================================================================
# 2–4. ВУРУДИ НОДУРУСТ
# =====================================================================
def test_play_requires_token(client: TestClient):
    r = client.post(
        "/api/penalty/play", json={"mode": "shoot", "bet": 10, "zone": 2, "speed_level": "yellow"}
    )
    assert r.status_code == 401


def test_invalid_payload_rejected(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)

    cases = [
        {"mode": "shoot", "bet": 10, "zone": 6},      # зона аз ҳудуд
        {"mode": "shoot", "bet": 10, "zone": -1},
        {"mode": "fly", "bet": 10, "zone": 2},        # режим нодуруст
        {"mode": "shoot", "bet": 0, "zone": 2},       # шарт сифат
        {"mode": "shoot", "bet": -5, "zone": 2},      # шарт манфӣ
    ]
    for payload in cases:
        r = client.post("/api/penalty/play", headers=auth(token), json=payload)
        assert r.status_code == 422, (payload, r.status_code, r.text)

    # Ҳеҷ давр ва ҳеҷ тағйироти баланс
    assert balance_of(client, token) == 100.0
    assert rounds_of(user_id_of(client, token)) == []


def test_bet_out_of_limits(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 1000)
    set_config(client, win_prob=1.0, min_bet="10", max_bet="50")

    for bet in (5, 100):
        r = client.post(
            "/api/penalty/play",
            headers=auth(token),
            json={"mode": "shoot", "bet": bet, "zone": 1, "speed_level": "yellow"},
        )
        assert r.status_code == 422, bet

    # Дар ҳудуд → кор мекунад
    r = client.post(
        "/api/penalty/play",
        headers=auth(token),
        json={"mode": "shoot", "bet": 20, "zone": 1, "speed_level": "yellow"},
    )
    assert r.status_code == 200, r.text


# =====================================================================
# 5. БАЛАНС НОКИФОЯ
# =====================================================================
def test_insufficient_balance(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    set_config(client, win_prob=1.0)

    r = client.post(
        "/api/penalty/play",
        headers=auth(token),
        json={"mode": "shoot", "bet": 10, "zone": 3, "speed_level": "yellow"},
    )
    assert r.status_code == 422
    assert "баланс" in r.json()["detail"].lower()

    assert balance_of(client, token) == 0.0
    assert rounds_of(user_id_of(client, token)) == []

    # Баланси камтар аз шарт → ҳамон натиҷа
    grant_balance(client, token, 5)
    r = client.post(
        "/api/penalty/play",
        headers=auth(token),
        json={"mode": "shoot", "bet": 10, "zone": 3},
    )
    assert r.status_code == 422
    assert balance_of(client, token) == 5.0


# =====================================================================
# 6. БУРД (эҳтимол = 100%)
# =====================================================================
def test_win_pays_coefficient(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=1.0, coefficient="2.00")
    uid = user_id_of(client, token)
    monkeypatch.setattr("app.services.penalty.free_aim_resolve_shot", lambda x,y,speed: __import__("app.games.penalty_logic", fromlist=["ShotResult"]).ShotResult("goal", None, 0.5,0.5,0.5,0.5,0.5,speed))

    out = play(client, token, mode="shoot", bet=10, zone=2)

    assert out["result"] == "win"
    assert out["goal"] is True
    assert out["zone"] == 2
    assert out["bot_zone"] == 2          # free-aim no longer uses zone for shoot
    assert float(out["payout"]) == 20.0  # 10 × 2.00
    assert float(out["balance"]) == 110.0
    assert balance_of(client, token) == 110.0

    rounds = rounds_of(uid)
    assert len(rounds) == 1
    r0 = rounds[0]
    assert r0.mode == "shoot"
    assert r0.result == "win"
    assert float(r0.bet) == 10.0
    assert r0.zone == 2  # free-aim shoot no longer asserts bot_zone != zone
    assert float(r0.payout) == 20.0
    assert float(r0.coefficient) == 2.0
    assert float(r0.balance_after) == 110.0
    assert r0.created_at is not None

    # Таърихи баланс: бурии шарт + пардохти бурд (танҳо сатрҳои Пеналти)
    kinds = [
        (e.kind, float(e.amount))
        for e in entries_of(uid)
        if (e.reason or "").startswith("Пеналти")
    ]
    assert ("debit", -10.0) in kinds
    assert ("credit", 20.0) in kinds


# =====================================================================
# 7. БОХТ (эҳтимол = 0%)
# =====================================================================
def test_loss_keeps_bet(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    set_config(client, win_prob=0.0, coefficient="2.00")
    uid = user_id_of(client, token)
    monkeypatch.setattr("app.services.penalty.free_aim_resolve_shot", lambda x,y,speed: __import__("app.games.penalty_logic", fromlist=["ShotResult"]).ShotResult("saved", None, 0.5,0.5,0.5,0.5,0.5,speed))

    out = play(client, token, mode="shoot", bet=10, zone=4)

    assert out["result"] == "loss"
    assert out["goal"] is False
    assert out["bot_zone"] == 4          # дарвозабон ҲЕМ Зона гирифт
    assert float(out["payout"]) == 0.0
    assert float(out["balance"]) == 90.0
    assert balance_of(client, token) == 90.0

    rounds = rounds_of(uid)
    assert len(rounds) == 1
    assert rounds[0].result == "loss"
    assert float(rounds[0].payout) == 0.0
    assert float(rounds[0].balance_after) == 90.0

    kinds = [
        (e.kind, float(e.amount))
        for e in entries_of(uid)
        if (e.reason or "").startswith("Пеналти")
    ]
    assert ("debit", -10.0) in kinds
    assert not any(k == "credit" for k, _ in kinds)


# =====================================================================
# 8. РЕЖИМИ DEFEND (ман дарвозабон)
# =====================================================================
def test_defend_mode_zones(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)
    uid = user_id_of(client, token)

    # Бурд → бот ҲЕМ зона мезанад (ман монеъ шудам)
    set_config(client, win_prob=1.0, coefficient="2.00")
    out = play(client, token, mode="defend", bet=10, zone=1)
    assert out["result"] == "win"
    assert out["bot_zone"] == 1
    assert out["goal"] is False
    assert float(out["balance"]) == 110.0

    # Бохт → бот зонаи ДИГАР мезанад (гол шуд)
    set_config(client, win_prob=0.0, coefficient="2.00")
    out2 = play(client, token, mode="defend", bet=10, zone=1)
    assert out2["result"] == "loss"
    assert out2["bot_zone"] != 1
    assert out2["goal"] is True
    assert float(out2["balance"]) == 100.0

    rounds = rounds_of(uid)
    assert len(rounds) == 2
    assert {r.mode for r in rounds} == {"defend"}


# =====================================================================
# 9. ДУ КЛИК — ПУЛИ ДУБРА НАМЕСЎЗАД
# =====================================================================
def test_no_double_spend(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 10)   # баланси ПАҲТ = шарт
    set_config(client, win_prob=0.0)   # бохт → баланс 0 мешавад
    uid = user_id_of(client, token)
    monkeypatch.setattr("app.services.penalty.free_aim_resolve_shot", lambda x,y,speed: __import__("app.games.penalty_logic", fromlist=["ShotResult"]).ShotResult("saved", None, 0.5,0.5,0.5,0.5,0.5,speed))

    out = play(client, token, bet=10, zone=0)
    assert float(out["balance"]) == 0.0
    assert balance_of(client, token) == 0.0

    # Клики дуввум → 422, баланс 0 мемонад, даври дуюм НАМЕОМАД
    r = client.post(
        "/api/penalty/play",
        headers=auth(token),
        json={"mode": "shoot", "bet": 10, "zone": 0, "speed_level": "yellow"},
    )
    assert r.status_code == 422
    assert balance_of(client, token) == 0.0
    assert len(rounds_of(uid)) == 1


# =====================================================================
# 10. ТАЪРИХ
# =====================================================================
def test_history_returns_own_rounds(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 50)
    set_config(client, win_prob=1.0)
    monkeypatch.setattr("app.services.penalty.free_aim_resolve_shot", lambda x,y,speed: __import__("app.games.penalty_logic", fromlist=["ShotResult"]).ShotResult("goal", None, 0.5,0.5,0.5,0.5,0.5,speed))
    play(client, token, bet=10, zone=5)

    r = client.get("/api/penalty/history", headers=auth(token))
    assert r.status_code == 200, r.text
    rows = r.json()
    assert len(rows) == 1
    assert rows[0]["mode"] == "shoot"
    assert rows[0]["result"] == "win"
    assert float(rows[0]["bet"]) == 10.0
    assert "created_at" in rows[0]

    # Корбари дигар таърихи дигарро мебинад
    other = register(client)
    assert client.get(
        "/api/penalty/history", headers=auth(other)
    ).json() == []


# =====================================================================
# 11. АДМИН — ТАНЗИМОТ
# =====================================================================
def test_admin_settings_require_admin(client: TestClient):
    token = register(client)
    assert client.get(
        "/api/admin/penalty/settings", headers=auth(token)
    ).status_code == 403
    assert client.put(
        "/api/admin/penalty/settings",
        headers=auth(token),
        json={"enabled": False},
    ).status_code == 403
    assert client.get("/api/admin/penalty/settings").status_code == 401


def test_admin_settings_roundtrip(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    saved = set_config(
        client,
        win_prob=0.33,
        coefficient="2.50",
        min_bet="5",
        max_bet="300",
        shoot_coef="2.10",
        defend_coef="3.40",
    )
    assert saved["enabled"] is True
    assert float(saved["min_bet"]) == 5.0
    assert float(saved["max_bet"]) == 300.0
    assert saved["modes"]["shoot"] == "2.10"
    assert saved["modes"]["defend"] == "3.40"
    assert saved["tiers"][0]["win_prob"] == 0.33
    assert saved["tiers"][0]["coefficient"] == "2.50"

    # Файл воқеӣ навишта шуд ва аз он хонда мешавад
    assert penalty._FILE.exists()

    r = client.get(
        "/api/admin/penalty/settings", headers=auth(admin_token(client))
    )
    assert r.status_code == 200
    got = r.json()
    assert got["tiers"][0]["win_prob"] == 0.33
    assert got["keeper_weights"] == [1, 1, 1, 1, 1, 1]


def test_admin_can_disable_game(client: TestClient, tmp_path, monkeypatch):
    _fresh_file(tmp_path, monkeypatch)
    token = register(client)
    grant_balance(client, token, 100)

    adm = admin_token(client)
    r = client.put(
        "/api/admin/penalty/settings",
        headers=auth(adm),
        json={"enabled": False},
    )
    assert r.status_code == 200
    assert r.json()["enabled"] is False

    r = client.post(
        "/api/penalty/play",
        headers=auth(token),
        json={"mode": "shoot", "bet": 10, "zone": 0, "speed_level": "yellow"},
    )
    assert r.status_code == 403
    assert balance_of(client, token) == 100.0

    # Конфиги оммавӣ ҳам хомӯшро нишон медиҳад
    assert client.get("/api/penalty/config").json()["enabled"] is False
