"""🎁 Тестҳои бонуси рӯзонаи харид (Daily Purchase Bonus).

Сенарияҳо:
  1  /api/bonus/* бе токен → 401
  2  Корбари оддӣ → /api/admin/bonus-tiers → 403
  3  Админ CRUD + санҷишҳои тоҷикӣ (>0, сатҳи дубр, ҳадди 10)
  4  Границаи сатҳ: 99 → 0; 100 → +10 ЯКДАФЪА (дубр → 0)
  5  Ҷамъ: 300 → ҳам 100 (+10) ҳам 300 (+30)
  6  Рӯзгузаронӣ: пас аз 00:00 Душанбе ҳисоб аз нав + бонуси нав
  7  Тағйири сатҳ дар админ → қоидаи нав барои хариди нав;
     claim-и кӯҳна snapshot (маблағи кӯҳна) мемонад
  8  /bonus/today + /bonus/history (танҳо маълумоти худи корбар)
  9  Қулфи DB: UNIQUE(user_id, tier_id, bonus_date) дубрро манъ мекунад
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app.config import settings
from app.database import SessionLocal
from app.models import (
    BalanceTransaction,
    BonusTier,
    DailyBonusClaim,
    Game,
    Order,
    OrderStatus,
    Product,
)
from app.services.daily_bonus import (
    check_and_grant_daily_bonus,
    dushanbe_today,
    get_dushanbe_day_range,
)

PASSWORD = "TestPassw0rd!"


# =====================================================================
# 🧰 Ёрӣ (ҳамон паттерни test_coins)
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


def user_id_of(client: TestClient, token: str) -> int:
    r = client.get("/api/auth/me", headers=auth(token))
    assert r.status_code == 200, r.text
    return r.json()["id"]


def admin_token(client: TestClient) -> str:
    r = client.post(
        "/api/auth/login",
        json={"phone": settings.ADMIN_PHONE, "password": settings.ADMIN_PASSWORD},
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def balance_of(client: TestClient, token: str) -> float:
    r = client.get("/api/auth/me", headers=auth(token))
    assert r.status_code == 200, r.text
    return float(r.json()["balance"])


def make_paid_order(
    user_id: int, amount: float, when: datetime | None = None
) -> int:
    """Фармоиши "paid"-и бевосита дар DB (барои санҷиши бонус)."""
    db = SessionLocal()
    try:
        game = db.query(Game).filter(Game.slug == "free-fire").first()
        assert game is not None, "бозии seed ёфт нашуд"
        product = (
            db.query(Product)
            .filter(Product.game_id == game.id, Product.is_active.is_(True))
            .order_by(Product.id.asc())
            .first()
        )
        assert product is not None
        order = Order(
            user_id=user_id,
            game_id=game.id,
            product_id=product.id,
            player_id="123456789",
            quantity=1,
            amount_tjs=amount,
            payment_method="dc_wallet",
            status=OrderStatus.PAID,
            language="tj",
        )
        if when is not None:
            order.created_at = when  # naive UTC
        db.add(order)
        db.commit()
        return order.id
    finally:
        db.close()


def grant(user_id: int, now: datetime | None = None) -> dict:
    """Иҷрои check_and_grant_daily_bonus дар сессияи нав."""
    db = SessionLocal()
    try:
        return check_and_grant_daily_bonus(user_id, db, now=now)
    finally:
        db.close()


def claims_of(user_id: int) -> list[DailyBonusClaim]:
    db = SessionLocal()
    try:
        return (
            db.query(DailyBonusClaim)
            .filter(DailyBonusClaim.user_id == user_id)
            .all()
        )
    finally:
        db.close()


# =====================================================================
# 1. АУТЕНТИФИКАТСИЯ
# =====================================================================
def test_bonus_endpoints_require_token(client: TestClient):
    assert client.get("/api/bonus/today").status_code == 401
    assert client.get("/api/bonus/history").status_code == 401


# =====================================================================
# 2. 403 БАРОИ КОРБАРИ ОДДӢ
# =====================================================================
def test_normal_user_gets_403_on_admin_tiers(client: TestClient):
    token = register(client)

    r = client.get("/api/admin/bonus-tiers", headers=auth(token))
    assert r.status_code == 403

    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(token),
        json={"threshold_amount": "77", "bonus_amount": "7"},
    )
    assert r.status_code == 403

    r = client.patch(
        "/api/admin/bonus-tiers/1",
        headers=auth(token),
        json={"bonus_amount": "1"},
    )
    assert r.status_code == 403

    r = client.delete("/api/admin/bonus-tiers/1", headers=auth(token))
    assert r.status_code == 403


# =====================================================================
# 3. АДМИН CRUD + ВАЛИДАТСИЯ
# =====================================================================
def test_admin_tier_crud_and_validation(client: TestClient):
    adm = admin_token(client)

    # Сатҳҳои ибтидоӣ (100/300/500) ҷойгиранд
    r = client.get("/api/admin/bonus-tiers", headers=auth(adm))
    assert r.status_code == 200, r.text
    thresholds = {float(t["threshold_amount"]) for t in r.json()}
    assert {100.0, 300.0, 500.0} <= thresholds

    # > 0 — бо паёми тоҷикӣ
    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(adm),
        json={"threshold_amount": "0", "bonus_amount": "5"},
    )
    assert r.status_code == 422
    assert "зиёд" in r.json()["detail"]

    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(adm),
        json={"threshold_amount": "50", "bonus_amount": "-1"},
    )
    assert r.status_code == 422
    assert "зиёд" in r.json()["detail"]

    # Ду сатҳи фаъол бо як сатҳ → манъ
    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(adm),
        json={"threshold_amount": "100", "bonus_amount": "5"},
    )
    assert r.status_code == 422
    assert "аллакай" in r.json()["detail"]

    # Илова → 201
    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(adm),
        json={"threshold_amount": "9999", "bonus_amount": "999"},
    )
    assert r.status_code == 201, r.text
    tid = r.json()["id"]
    assert float(r.json()["bonus_amount"]) == 999.0

    # Тағйир (PATCH)
    r = client.patch(
        f"/api/admin/bonus-tiers/{tid}",
        headers=auth(adm),
        json={"bonus_amount": "888", "is_active": False},
    )
    assert r.status_code == 200, r.text
    assert float(r.json()["bonus_amount"]) == 888.0
    assert r.json()["is_active"] is False

    # Ғайрифаъол → сатҳи дигар бо ҳамон сатҳ ҷойгир шуданаш мумкин
    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(adm),
        json={"threshold_amount": "9999", "bonus_amount": "1"},
    )
    assert r.status_code == 201, r.text
    tid2 = r.json()["id"]

    # Ҳузф
    for t in (tid, tid2):
        r = client.delete(f"/api/admin/bonus-tiers/{t}", headers=auth(adm))
        assert r.status_code == 200, r.text
    r = client.get("/api/admin/bonus-tiers", headers=auth(adm))
    ids = [t["id"] for t in r.json()]
    assert tid not in ids and tid2 not in ids

    # Ҳузфи номаҷуд → 404
    r = client.delete(f"/api/admin/bonus-tiers/{tid}", headers=auth(adm))
    assert r.status_code == 404


def test_admin_max_10_tiers(client: TestClient):
    adm = admin_token(client)
    r = client.get("/api/admin/bonus-tiers", headers=auth(adm))
    have = len(r.json())
    created: list[int] = []
    try:
        while have < 10:
            r = client.post(
                "/api/admin/bonus-tiers",
                headers=auth(adm),
                json={
                    "threshold_amount": str(100000 + have * 10),
                    "bonus_amount": "1",
                },
            )
            assert r.status_code == 201, r.text
            created.append(r.json()["id"])
            have += 1

        # 11-ум → манъ
        r = client.post(
            "/api/admin/bonus-tiers",
            headers=auth(adm),
            json={"threshold_amount": "999999", "bonus_amount": "1"},
        )
        assert r.status_code == 422
        assert "10" in r.json()["detail"]
    finally:
        for t in created:
            client.delete(f"/api/admin/bonus-tiers/{t}", headers=auth(adm))


# =====================================================================
# 4. ГРАНИЦАИ САТҲ: 99 → 0; 100 → +10 ЯКДАФЪА
# =====================================================================
def test_threshold_edge_99_nothing_100_grants_once(client: TestClient):
    token = register(client)
    uid = user_id_of(client, token)
    bal0 = balance_of(client, token)

    # 99 → ҲЕҘ чиз (100 сатҳ нодастрас)
    make_paid_order(uid, 99)
    res = grant(uid)
    assert res["granted"] == []
    assert res["spent_today"] == Decimal("99.00")
    assert balance_of(client, token) == bal0

    # +1 → 100 → +10
    make_paid_order(uid, 1)
    res = grant(uid)
    assert len(res["granted"]) == 1
    assert float(res["granted"][0]["bonus"]) == 10.0
    assert balance_of(client, token) == bal0 + 10.0

    # Такрор → ҲЕҘ чиз (идемпотент)
    res = grant(uid)
    assert res["granted"] == []
    assert balance_of(client, token) == bal0 + 10.0

    # Дар DB: як claim + як сабти таърихи бонус
    claims = claims_of(uid)
    assert len(claims) == 1
    assert float(claims[0].amount_given) == 10.0
    assert claims[0].bonus_date == dushanbe_today()

    db = SessionLocal()
    try:
        tx = (
            db.query(BalanceTransaction)
            .filter(
                BalanceTransaction.user_id == uid,
                BalanceTransaction.kind == "bonus",
            )
            .all()
        )
        assert len(tx) == 1
        assert float(tx[0].amount) == 10.0
        assert "Бонуси рӯзона" in (tx[0].reason or "")
        assert float(tx[0].balance_after) == bal0 + 10.0
    finally:
        db.close()


# =====================================================================
# 5. ҶАМЪ: 300 → ҲАМ 100 (+10) ҲАМ 300 (+30)
# =====================================================================
def test_cumulative_300_gives_both_100_and_300(client: TestClient):
    token = register(client)
    uid = user_id_of(client, token)
    bal0 = balance_of(client, token)

    make_paid_order(uid, 300)
    res = grant(uid)
    bonuses = sorted(float(g["bonus"]) for g in res["granted"])
    assert bonuses == [10.0, 30.0]
    assert balance_of(client, token) == bal0 + 40.0
    assert len(claims_of(uid)) == 2

    # 500 ҳанӯз намонда → чизи иловагӣ нест
    res = grant(uid)
    assert res["granted"] == []
    assert balance_of(client, token) == bal0 + 40.0


# =====================================================================
# 6. РӮЗГУЗАРОНӢ: ПАС АЗ 00:00 ДУШАНБЕ ҲИСОБ АЗ НАВ
# =====================================================================
def test_day_rollover_resets_and_grants_again(client: TestClient):
    token = register(client)
    uid = user_id_of(client, token)
    bal0 = balance_of(client, token)

    now1 = datetime(2026, 11, 27, 10, 0, 0)  # naive UTC → 15:00 Душанбе
    make_paid_order(uid, 100, when=now1)
    res = grant(uid, now=now1)
    assert len(res["granted"]) == 1
    assert res["today_date"] == "2026-11-27"
    assert balance_of(client, token) == bal0 + 10.0

    # Ҳамон рӯз → дубр не
    res = grant(uid, now=now1)
    assert res["granted"] == []

    # Рӯзи нав → ҳисоб аз нав (100) + бонуси нав барои ҳамон сатҳ
    now2 = now1 + timedelta(days=1)
    make_paid_order(uid, 100, when=now2)
    res = grant(uid, now=now2)
    assert res["today_date"] == "2026-11-28"
    assert len(res["granted"]) == 1
    assert balance_of(client, token) == bal0 + 20.0
    assert len(claims_of(uid)) == 2  # як claim барои ҳар рӯз

    # Диапазони рӯз: фармоиши рӯзи 1 дар рӯзи 2 ҲЕҘ ҳисоб намешавад
    start2, end2 = get_dushanbe_day_range(now2)
    db = SessionLocal()
    try:
        total = sum(
            float(o.amount_tjs)
            for o in db.query(Order)
            .filter(
                Order.user_id == uid,
                Order.status == OrderStatus.PAID,
                Order.created_at >= start2,
                Order.created_at <= end2,
            )
            .all()
        )
        assert total == 100.0  # танҳо фармоиши рӯзи 2
    finally:
        db.close()


# =====================================================================
# 7. ТАҒЙИРИ САТҲ → ҚОИДАИ НОВ; CLAIM-И КӮҲНА SNAPSHOT МЕМОНАД
# =====================================================================
def test_tier_change_applies_next_purchase_old_claims_keep_amount(
    client: TestClient,
):
    adm = admin_token(client)

    # Сатҳи махсус: 70 → 7
    r = client.post(
        "/api/admin/bonus-tiers",
        headers=auth(adm),
        json={"threshold_amount": "70", "bonus_amount": "7"},
    )
    assert r.status_code == 201, r.text
    tid = r.json()["id"]

    try:
        # Корбари 1: хариди 70 → қоидаи КӮҲНА → +7
        t1 = register(client)
        u1 = user_id_of(client, t1)
        make_paid_order(u1, 70)
        res = grant(u1)
        assert any(g["tier_id"] == tid for g in res["granted"])
        assert balance_of(client, t1) == 7.0

        # Админ сатҳро иваз мекунад: 70→7 ба 40→4
        r = client.patch(
            f"/api/admin/bonus-tiers/{tid}",
            headers=auth(adm),
            json={"threshold_amount": "40", "bonus_amount": "4"},
        )
        assert r.status_code == 200, r.text

        # Корбари 2: хариди 50 → қоидаи НОВ (50 ≥ 40, 50 < 70) → +4
        t2 = register(client)
        u2 = user_id_of(client, t2)
        make_paid_order(u2, 50)
        res = grant(u2)
        assert any(
            g["tier_id"] == tid and float(g["bonus"]) == 4.0
            for g in res["granted"]
        )
        assert balance_of(client, t2) == 4.0

        # Claim-и корбари 1 snapshot мемонад: 7, на 4
        db = SessionLocal()
        try:
            claim = (
                db.query(DailyBonusClaim)
                .filter(
                    DailyBonusClaim.user_id == u1,
                    DailyBonusClaim.tier_id == tid,
                )
                .first()
            )
            assert claim is not None
            assert float(claim.amount_given) == 7.0
        finally:
            db.close()
    finally:
        # Тоза → тестҳои дигар тоза мемонанд
        client.delete(f"/api/admin/bonus-tiers/{tid}", headers=auth(adm))


# =====================================================================
# 8. /bonus/today + /bonus/history
# =====================================================================
def test_today_endpoint_progress_and_history(client: TestClient):
    token = register(client)
    uid = user_id_of(client, token)

    # 85 → 100 сатҳ ҳанӯз нодастрас
    make_paid_order(uid, 85)
    r = client.get("/api/bonus/today", headers=auth(token))
    assert r.status_code == 200, r.text
    data = r.json()
    assert float(data["spent_today"]) == 85.0
    assert data["resets_at"]  # ISO: оғози рӯзи нави Душанбе
    t100 = next(
        t for t in data["tiers"] if float(t["threshold"]) == 100.0
    )
    assert t100["reached"] is False
    assert t100["claimed"] is False
    assert float(t100["remaining"]) == 15.0

    # +15 → 100 → дар ҲАМИН дархост дода мешавад (идемпотент)
    make_paid_order(uid, 15)
    r = client.get("/api/bonus/today", headers=auth(token))
    assert r.status_code == 200, r.text
    data = r.json()
    assert float(data["spent_today"]) == 100.0
    t100 = next(
        t for t in data["tiers"] if float(t["threshold"]) == 100.0
    )
    assert t100["reached"] is True
    assert t100["claimed"] is True
    assert float(t100["remaining"]) == 0.0
    assert balance_of(client, token) == 10.0

    # Таърих: як сабти бонус (танҳо маълумоти худи корбар)
    r = client.get("/api/bonus/history", headers=auth(token))
    assert r.status_code == 200, r.text
    hist = r.json()
    assert len(hist) == 1
    assert float(hist[0]["threshold"]) == 100.0
    assert float(hist[0]["amount"]) == 10.0
    assert hist[0]["date"] == dushanbe_today().isoformat()

    # Корбари дигар таърихи корбари 1-ро намебинад
    other = register(client)
    r = client.get("/api/bonus/history", headers=auth(other))
    assert r.status_code == 200
    assert r.json() == []


# =====================================================================
# 9. ҚУЛФИ DB: UNIQUE(user_id, tier_id, bonus_date)
# =====================================================================
def test_unique_constraint_blocks_double_claim(client: TestClient):
    token = register(client)
    uid = user_id_of(client, token)
    make_paid_order(uid, 100)
    grant(uid)  # claim #1
    assert len(claims_of(uid)) == 1

    db = SessionLocal()
    try:
        tier = (
            db.query(BonusTier)
            .filter(BonusTier.threshold_amount == Decimal("100.00"))
            .first()
        )
        assert tier is not None
        db.add(
            DailyBonusClaim(
                user_id=uid,
                tier_id=tier.id,
                bonus_date=dushanbe_today(),
                amount_given=Decimal("10.00"),
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    finally:
        db.close()

    # Ҷамъи бонуси дубр ҳам ғайримумкин: баланс тағйир наёфт
    assert balance_of(client, token) == 10.0
