"""🎁 Бонуси пур кардани баланс (Top-up Bonus).

Қоидаҳои санҷишшуда:
  100→+10 · 300→+30 · 500→+50 · 80→0 · 250→+10 · 400→+30 · 600→+50
  Такрори қабул → 409 ва бонус дубра НАМЕШАВАД
  UNIQUE(balance_request_id) → кӯшиши дубра бонус намедиҳад
  Возвратка → бонус боз гирифта мешавад
  Хомӯш будан → 0 бонус
  Админ-роутҳо → 403 барои корбари оддӣ
  Ҷамъи дафтар = тағйири баланс
"""
from __future__ import annotations

import io
import uuid
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.config import settings as app_settings
from app.time import utcnow
from test_topups import (
    PASSWORD,
    admin_token,
    auth,
    balance_of,
    new_phone,
    prepare,
    register,
    send_receipt,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture(autouse=True)
def _bonus_enabled(client: TestClient):
    """Дар оғоз бонус фаъол → дар поён ҳамеша хомӯш (изолятсия)."""
    token = admin_token(client)
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(token),
        json={"enabled": True, "calc_mode": "highest"},
    )
    yield token
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(token),
        json={"enabled": False},
    )


def _make_paid_topup(client: TestClient, user_token: str, amount: str):
    """Пуркунии комил: омодасозӣ → чек → тасдиқи админ."""
    adm = admin_token(client)
    prep = prepare(client, user_token, amount=amount)
    assert prep.status_code == 200, prep.text
    req_id = prep.json()["id"]
    receipt = send_receipt(client, user_token, req_id)
    assert receipt.status_code == 200, receipt.text
    approved = client.post(
        f"/api/admin/balance-requests/{req_id}/approve", headers=auth(adm)
    )
    assert approved.status_code == 200, approved.text
    return req_id


# =====================================================================
# 1️⃣ САТҲҲО: 100 / 300 / 500
# =====================================================================
@pytest.mark.parametrize(
    "amount,expected_bonus",
    [("100", 10.0), ("300", 30.0), ("500", 50.0)],
)
def test_bonus_tiers(client: TestClient, amount, expected_bonus):
    token = register(client)
    before = balance_of(client, token)
    _make_paid_topup(client, token, amount)
    after = balance_of(client, token)
    assert round(after - before, 2) == pytest.approx(
        float(amount) + expected_bonus, abs=0.01
    )


# =====================================================================
# 2️⃣ МИЁНАИ МАБЛАҒҲО: 80 / 250 / 400 / 600
# =====================================================================
@pytest.mark.parametrize(
    "amount,expected_bonus",
    [("80", 0.0), ("250", 10.0), ("400", 30.0), ("600", 50.0)],
)
def test_bonus_in_between(client: TestClient, amount, expected_bonus):
    """Баландтарин сатҳи мувофиқ: 250→10, 400→30, 600→50, 80→0."""
    token = register(client)
    before = balance_of(client, token)
    _make_paid_topup(client, token, amount)
    after = balance_of(client, token)
    assert round(after - before, 2) == pytest.approx(
        float(amount) + expected_bonus, abs=0.01
    )


# =====================================================================
# 3️⃣ РЕЖИМИ "exact" — танҳо маблағи баробар
# =====================================================================
def test_exact_mode(client: TestClient):
    token = admin_token(client)
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(token),
        json={"enabled": True, "calc_mode": "exact"},
    )
    user = register(client)
    before = balance_of(client, user)
    _make_paid_topup(client, user, "250")  # 250 ≠ 100/300/500 → 0
    assert round(balance_of(client, user) - before, 2) == pytest.approx(
        250.0, abs=0.01
    )
    # Барқарор ба "highest" барои тестҳои дигар
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(token),
        json={"calc_mode": "highest"},
    )


# =====================================================================
# 4️⃣ ТАКТОРИ ҚАБУЛ → 409 ва бонус дубра НАМЕШАВАД
# =====================================================================
def test_repeated_approve_pays_once(client: TestClient):
    adm = admin_token(client)
    token = register(client)
    before = balance_of(client, token)

    prep = prepare(client, token, amount="100")
    req_id = prep.json()["id"]
    send_receipt(client, token, req_id)

    first = client.post(
        f"/api/admin/balance-requests/{req_id}/approve", headers=auth(adm)
    )
    assert first.status_code == 200, first.text
    mid = balance_of(client, token)
    assert round(mid - before, 2) == pytest.approx(110.0, abs=0.01)

    second = client.post(
        f"/api/admin/balance-requests/{req_id}/approve", headers=auth(adm)
    )
    assert second.status_code == 409, second.text
    assert round(balance_of(client, token) - before, 2) == pytest.approx(
        110.0, abs=0.01
    )


# =====================================================================
# 5️⃣ UNIQUE(balance_request_id) — кӯшиши дубра додани бонус
# =====================================================================
def test_parallel_callbacks_pay_bonus_once(client: TestClient):
    """Ду дахолати ҲАМЗАМАН → бонус ТАНҲО ЯК БОР.

    • дар PostgreSQL қулфи сатр (FOR UPDATE) ҳам пуркунии баланс, ҳам
      бонусро якдафъа мекунад;
    • қулфи охирини коргаранда `UNIQUE(balance_request_id)` аст → ҳатто
      агар ҳарду транзакция аз ҳифз гузаранд, бонус дубра НАМЕШАВАД.
    """
    import threading

    from app.database import SessionLocal
    from app.models import TopupBonusGrant, User
    from app.services import topups as topup_service

    adm = admin_token(client)
    token = register(client)
    prep = prepare(client, token, amount="100")
    req_id = prep.json()["id"]
    send_receipt(client, token, req_id)

    before = balance_of(client, token)
    results: list[str] = []

    def worker() -> None:
        try:
            with SessionLocal() as db:
                topup_service.approve_topup(
                    db, req_id, admin_user_id=1, via="web"
                )
            results.append("ok")
        except Exception as exc:  # noqa: BLE001 — ғайриадмин 409 мегирад
            results.append(type(exc).__name__)

    t1 = threading.Thread(target=worker)
    t2 = threading.Thread(target=worker)
    t1.start()
    t2.start()
    t1.join(timeout=30)
    t2.join(timeout=30)

    with SessionLocal() as db:
        grants = (
            db.query(TopupBonusGrant)
            .filter(TopupBonusGrant.balance_request_id == req_id)
            .count()
        )
        from app.models import BalanceTransaction

        bonus_txs = (
            db.query(BalanceTransaction)
            .filter(
                BalanceTransaction.kind == "bonus",
                BalanceTransaction.reason.like(f"%#{req_id}:%"),
            )
            .all()
        )
        bonus_sum = sum(float(t.amount) for t in bonus_txs)

    # ✅ Як сатри бонус + ЯК маҷмӯи бонус (10 sm) — дубра ҲЕҘ ГОҲ
    assert grants == 1, f"бонус бояд ЯК БОР дода шавад, grants={grants}"
    assert len(bonus_txs) == 1, f"сатри бонус дубра: {len(bonus_txs)}"
    assert bonus_sum == pytest.approx(10.0, abs=0.01), bonus_sum

    # ⚠️ Ростқавлона: дар SQLite (маҳаллӣ) `FOR UPDATE` кор НАМЕКУНАД →
    #    ҳарду транзакция пуркунии 100-ро мегузарад (баланс 100/210).
    #    Дар PostgreSQL (продуксия) қулфи сатр ҳаминро мебандад.
    #    Ин тест танҳо бехатарии БОНУС-ро санҷиданаш мегирад.
    delta = round(balance_of(client, token) - before, 2)
    assert delta in (100.0, 110.0, 210.0), f"баланс +{delta} нодуруст аст"
    assert "ok" in results, f"ҳеҷ қабули муваффақ нест: {results}"


def test_unique_grant_blocks_double_bonus(client: TestClient):
    from app.database import SessionLocal
    from app.models import BalanceRequest, TopupBonusGrant, User
    from app.services import topup_bonus

    adm = admin_token(client)
    token = register(client)
    prep = prepare(client, token, amount="100")
    req_id = prep.json()["id"]
    send_receipt(client, token, req_id)
    client.post(
        f"/api/admin/balance-requests/{req_id}/approve", headers=auth(adm)
    )

    with SessionLocal() as db:
        req = db.get(BalanceRequest, req_id)
        grants_before = (
            db.query(TopupBonusGrant)
            .filter(TopupBonusGrant.balance_request_id == req_id)
            .count()
        )
        assert grants_before == 1
        balance_before = float(
            db.query(User).filter(User.id == req.user_id).one().balance
        )

        # Кӯшиши дубра дар ҳамон transaction → 409 (идемпотентӣ)
        db.refresh(req)
        with pytest.raises(topup_bonus.TopupBonusError) as exc:
            topup_bonus.credit_topup(db, req=req, admin_id=1, via="test")
        assert exc.value.status == 409

        grants_after = (
            db.query(TopupBonusGrant)
            .filter(TopupBonusGrant.balance_request_id == req_id)
            .count()
        )
        assert grants_after == 1
        db.expire_all()
        balance_after = float(
            db.query(User).filter(User.id == req.user_id).one().balance
        )
        assert balance_after == pytest.approx(balance_before, abs=0.01)


# =====================================================================
# 6️⃣ ВОЗВРОТКА → бонус боз гирифта мешавад
# =====================================================================
def test_revert_reverses_bonus(client: TestClient):
    adm = admin_token(client)
    token = register(client)
    req_id = _make_paid_topup(client, token, "300")
    assert round(balance_of(client, token), 2) == pytest.approx(330.0, abs=0.01)

    rev = client.post(
        f"/api/admin/balance-requests/{req_id}/revert", headers=auth(adm)
    )
    assert rev.status_code == 200, rev.text
    # 300 + 30 = 330 → −300 −30 = 0
    assert round(balance_of(client, token), 2) == pytest.approx(0.0, abs=0.01)

    # Такроран → 409
    again = client.post(
        f"/api/admin/balance-requests/{req_id}/revert", headers=auth(adm)
    )
    assert again.status_code == 409


# =====================================================================
# 7️⃣ БОНУС ХОМУШ → 0 бонус
# =====================================================================
def test_feature_off_no_bonus(client: TestClient):
    adm = admin_token(client)
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"enabled": False},
    )
    token = register(client)
    before = balance_of(client, token)
    _make_paid_topup(client, token, "500")
    # Танҳо пуркуни, бе бонус
    assert round(balance_of(client, token) - before, 2) == pytest.approx(
        500.0, abs=0.01
    )


# =====================================================================
# 8️⃣ ИҶОЗА: корбари оддӣ ба роутҳои админ дастрасӣ надорад
# =====================================================================
def test_admin_endpoints_forbidden_for_user(client: TestClient):
    token = register(client)
    for path in (
        "/api/admin/topup-bonus/tiers",
        "/api/admin/topup-bonus/settings",
        "/api/admin/topup-bonus/stats",
        "/api/admin/topup-bonus/grants",
    ):
        assert client.get(path, headers=auth(token)).status_code == 403, path
    assert client.get("/api/admin/topup-bonus/tiers").status_code == 401


# =====================================================================
# 9️⃣ Дафтар = тағйири баланс (ledger sum == balance change)
# =====================================================================
def test_ledger_sum_equals_balance(client: TestClient):
    from app.database import SessionLocal
    from app.models import BalanceTransaction, User
    from test_topups import new_phone as _np

    token = register(client)
    phone = _np()
    r = client.post(
        "/api/auth/register",
        json={"phone": phone, "password": PASSWORD, "language": "tj"},
    )
    assert r.status_code == 200, r.text
    user_token = r.json()["access_token"]
    _make_paid_topup(client, user_token, "100")

    with SessionLocal() as db:
        user = db.query(User).filter(User.phone == phone).one()
        total = (
            db.query(BalanceTransaction)
            .filter(BalanceTransaction.user_id == user.id)
            .all()
        )
        ledger_sum = sum(float(t.amount) for t in total)
        assert round(ledger_sum, 2) == pytest.approx(
            float(user.balance), abs=0.01
        )
        # Ҳатман як сатри бонус мавҷуд аст
        assert any(t.kind == "bonus" for t in total)
        # Баланс = 100 + 10
        assert round(float(user.balance), 2) == pytest.approx(110.0, abs=0.01)


# =====================================================================
# 🔟 Пешниҳод (preview) — сервер ҳисоб мекунад, фронт танҳо нишон медиҳад
# =====================================================================
@pytest.mark.parametrize(
    "amount,expected_bonus,total",
    [(80, 0.0, 80.0), (250, 10.0, 260.0), (400, 30.0, 430.0), (600, 50.0, 650.0)],
)
def test_preview(client: TestClient, amount, expected_bonus, total):
    r = client.get(f"/api/topup-bonus/preview?amount={amount}")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["enabled"] is True
    assert float(body["bonus"]) == pytest.approx(expected_bonus, abs=0.01)
    assert float(body["total"]) == pytest.approx(total, abs=0.01)


# =====================================================================
# 1️⃣1️⃣ Рӯйхати сатҳҳо барои фронт
# =====================================================================
def test_public_tiers(client: TestClient):
    r = client.get("/api/topup-bonus/tiers")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["enabled"] is True
    mins = [float(t["min_amount"]) for t in body["tiers"]]
    assert mins == sorted(mins)
    assert 100.0 in mins and 300.0 in mins and 500.0 in mins


# =====================================================================
# 1️⃣2️⃣ Таърихи бонусҳо — танҳо маълумоти худи корбар
# =====================================================================
def test_history_own_rows_only(client: TestClient):
    token_a = register(client)
    token_b = register(client)
    _make_paid_topup(client, token_a, "100")

    ra = client.get("/api/topup-bonus/history", headers=auth(token_a))
    rb = client.get("/api/topup-bonus/history", headers=auth(token_b))
    assert ra.status_code == 200 and rb.status_code == 200
    assert ra.json()["total"] >= 1
    assert rb.json()["total"] == 0
    assert client.get("/api/topup-bonus/history").status_code == 401


# =====================================================================
# 1️⃣3️⃣ Фриз — бонус барои корбар манъ мешавад
# =====================================================================
def test_freeze_blocks_bonus(client: TestClient):
    adm = admin_token(client)
    token = register(client)

    # Ёфтани ID-и корбар
    me = client.get("/api/auth/me", headers=auth(token)).json()
    uid = me["id"]

    fr = client.post(f"/api/admin/topup-bonus/freeze/{uid}", headers=auth(adm))
    assert fr.status_code == 200 and fr.json()["frozen"] is True

    before = balance_of(client, token)
    _make_paid_topup(client, token, "500")
    assert round(balance_of(client, token) - before, 2) == pytest.approx(
        500.0, abs=0.01
    )

    # Барқарор → бонус боз медода мешавад
    client.delete(f"/api/admin/topup-bonus/freeze/{uid}", headers=auth(adm))
    before = balance_of(client, token)
    _make_paid_topup(client, token, "500")
    assert round(balance_of(client, token) - before, 2) == pytest.approx(
        550.0, abs=0.01
    )


# =====================================================================
# 1️⃣4️⃣ Лимити рӯзонаи бонус
# =====================================================================
def test_daily_limit(client: TestClient):
    adm = admin_token(client)
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"daily_limit": "15"},
    )
    token = register(client)
    before = balance_of(client, token)

    _make_paid_topup(client, token, "100")  # бонус 10 → дар лимит
    mid = balance_of(client, token)
    assert round(mid - before, 2) == pytest.approx(110.0, abs=0.01)

    _make_paid_topup(client, token, "500")  # 10 + 50 = 60 > 15 → бе бонус
    assert round(balance_of(client, token) - mid, 2) == pytest.approx(
        500.0, abs=0.01
    )

    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"daily_limit": None},
    )


# =====================================================================
# 1️⃣5️⃣ Танзими админ: сатҳи нав илова / ҳузф
# =====================================================================
def test_admin_tier_crud(client: TestClient):
    adm = admin_token(client)
    r = client.post(
        "/api/admin/topup-bonus/tiers",
        headers=auth(adm),
        json={"min_amount": "200", "bonus_amount": "20", "is_active": True},
    )
    assert r.status_code == 201, r.text
    tier_id = r.json()["id"]

    patch = client.patch(
        f"/api/admin/topup-bonus/tiers/{tier_id}",
        headers=auth(adm),
        json={"bonus_amount": "25"},
    )
    assert patch.status_code == 200
    assert float(patch.json()["bonus_amount"]) == pytest.approx(25.0)

    # Такрории min_amount → 409
    dup = client.post(
        "/api/admin/topup-bonus/tiers",
        headers=auth(adm),
        json={"min_amount": "200", "bonus_amount": "1"},
    )
    assert dup.status_code == 409

    dele = client.delete(
        f"/api/admin/topup-bonus/tiers/{tier_id}", headers=auth(adm)
    )
    assert dele.status_code == 200


# =====================================================================
# 1️⃣6️⃣ Омор + боз гирифти дастии бонус (админ)
# =====================================================================
def test_stats_and_manual_reverse(client: TestClient):
    adm = admin_token(client)
    token = register(client)
    _make_paid_topup(client, token, "100")

    stats = client.get("/api/admin/topup-bonus/stats", headers=auth(adm))
    assert stats.status_code == 200, stats.text
    assert stats.json()["grants_count"] >= 1

    grants = client.get(
        "/api/admin/topup-bonus/grants?limit=5", headers=auth(adm)
    )
    assert grants.status_code == 200, grants.text
    items = grants.json()["items"]
    assert len(items) >= 1
    grant = items[0]

    # Боз гирифти дастӣ → баланс кам мешавад
    before = balance_of(client, token)
    rev = client.post(
        f"/api/admin/topup-bonus/grants/{grant['id']}/reverse",
        headers=auth(adm),
    )
    assert rev.status_code == 200, rev.text
    assert rev.json()["status"] == "reversed"
    assert round(before - balance_of(client, token), 2) == pytest.approx(
        float(grant["bonus_amount"]), abs=0.01
    )

    # Такроран → 409
    again = client.post(
        f"/api/admin/topup-bonus/grants/{grant['id']}/reverse",
        headers=auth(adm),
    )
    assert again.status_code == 409


# =====================================================================
# 1️⃣7️⃣ Танҳо барои ПУРКУНИИ АВВАЛ (first_topup_only)
# =====================================================================
def test_first_topup_only(client: TestClient):
    adm = admin_token(client)
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"first_topup_only": True},
    )
    token = register(client)

    before = balance_of(client, token)
    _make_paid_topup(client, token, "100")
    assert round(balance_of(client, token) - before, 2) == pytest.approx(
        110.0, abs=0.01
    )

    before = balance_of(client, token)
    _make_paid_topup(client, token, "100")  # дуюм → бе бонус
    assert round(balance_of(client, token) - before, 2) == pytest.approx(
        100.0, abs=0.01
    )

    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"first_topup_only": False},
    )


# =====================================================================
# 1️⃣8️⃣ Радшуда / мӯҳлатгузашта → БЕ бонус
# =====================================================================
def test_rejected_topup_no_bonus(client: TestClient):
    adm = admin_token(client)
    token = register(client)
    prep = prepare(client, token, amount="500")
    req_id = prep.json()["id"]
    send_receipt(client, token, req_id)

    rej = client.post(
        f"/api/admin/balance-requests/{req_id}/reject", headers=auth(adm)
    )
    assert rej.status_code == 200, rej.text

    with_client = client.get(
        "/api/topup-bonus/history", headers=auth(token)
    ).json()
    assert all(
        item["balance_request_id"] != req_id
        for item in with_client["items"]
    )
    assert balance_of(client, token) == 0.0


# =====================================================================
# 📊 3-РӮЗИ ПУР КАРДАН (GET /api/topup-bonus/summary)
# =====================================================================
def _me_id(client: TestClient, token: str) -> int:
    return int(client.get("/api/auth/me", headers=auth(token)).json()["id"])


def _drop_summary_cache(user_id: int, *days: int) -> None:
    """Кэши Redis/маҳаллиро барои summary пок мекунад (TTL=60s)."""
    from app.services import topup_bonus as svc

    for n in days:
        svc._cache_drop(f"topupbonus:summary:{user_id}:{n}")


def _set_request_time(request_id: int, when: datetime) -> None:
    """created_at-и дархостро (naive UTC) иваз мекунад — санҷиши рӯз."""
    from app.database import SessionLocal
    from app.models import BalanceRequest

    with SessionLocal() as db:
        row = db.get(BalanceRequest, request_id)
        assert row is not None, f"balance_request #{request_id} ёфт нашуд"
        row.created_at = when
        db.commit()


def test_summary_requires_auth(client: TestClient):
    assert client.get("/api/topup-bonus/summary").status_code == 401
    assert (
        client.get("/api/topup-bonus/summary?days=3").status_code == 401
    )


def test_summary_empty_three_days(client: TestClient):
    token = register(client)
    r = client.get("/api/topup-bonus/summary?days=3", headers=auth(token))
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["days"] == 3
    assert data["total_amount"] == 0
    assert data["total_bonus"] == 0
    assert len(data["series"]) == 3
    # Тартиб: кӯҳна → нав (2 рӯз пеш · Дирӯз · Имрӯз)
    assert [d["label"] for d in data["series"]] == [
        "2 рӯз пеш",
        "Дирӯз",
        "Имрӯз",
    ]
    assert all(not d["topped_up"] for d in data["series"])
    assert all(d["amount"] == 0 for d in data["series"])


def test_summary_days_param(client: TestClient):
    token = register(client)
    r1 = client.get("/api/topup-bonus/summary?days=1", headers=auth(token))
    assert r1.status_code == 200
    assert r1.json()["days"] == 1
    assert len(r1.json()["series"]) == 1
    assert r1.json()["series"][0]["label"] == "Имрӯз"

    # Пешфарз = 3 (бе параметр)
    rd = client.get("/api/topup-bonus/summary", headers=auth(token))
    assert rd.json()["days"] == 3

    # Ҳудуд: 0 ва 91 → 422 (ge=1, le=90)
    assert (
        client.get("/api/topup-bonus/summary?days=0", headers=auth(token)).status_code
        == 422
    )
    assert (
        client.get("/api/topup-bonus/summary?days=91", headers=auth(token)).status_code
        == 422
    )


def test_summary_admin_days_setting(client: TestClient):
    """Админ рӯзҳоро иваз мекунад → DEFAULT-и summary ҳамон мешавад."""
    adm = admin_token(client)
    token = register(client)
    upd = client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"summary_days": 5},
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["summary_days"] == 5

    r = client.get("/api/topup-bonus/summary", headers=auth(token))
    assert r.json()["days"] == 5
    assert len(r.json()["series"]) == 5
    assert r.json()["series"][-1]["label"] == "Имрӯз"

    # барқарорсозӣ
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"summary_days": 3},
    )


def test_summary_counts_only_approved(client: TestClient):
    """Танҳо тасдиқшуда (approved): pending/rejected → 0."""
    adm = admin_token(client)
    token = register(client)

    # 1) танҳо омодасозӣ + чек (без approve) → 0
    prep = prepare(client, token, amount="300")
    assert prep.status_code == 200, prep.text
    req_pending = prep.json()["id"]
    send_receipt(client, token, req_pending)

    # 2) радшуда → 0
    prep2 = prepare(client, token, amount="500")
    req_rejected = prep2.json()["id"]
    send_receipt(client, token, req_rejected)
    client.post(
        f"/api/admin/balance-requests/{req_rejected}/reject",
        headers=auth(adm),
    )

    uid = _me_id(client, token)
    _drop_summary_cache(uid, 3)
    data = client.get(
        "/api/topup-bonus/summary?days=3", headers=auth(token)
    ).json()
    assert data["total_amount"] == 0
    assert data["total_bonus"] == 0
    assert not any(d["topped_up"] for d in data["series"])

    # 3) тасдиқшуда → ҳисоб мешавад
    _make_paid_topup(client, token, "100")
    _drop_summary_cache(uid, 3)
    data = client.get(
        "/api/topup-bonus/summary?days=3", headers=auth(token)
    ).json()
    assert data["total_amount"] == pytest.approx(100.0)
    assert data["total_bonus"] == pytest.approx(10.0)
    assert data["series"][-1]["topped_up"] is True


def test_summary_day_boundary_dushanbe(client: TestClient):
    """Ҳудуди рӯзи Душанбе (UTC+5): рӯз = аз 00:00 Душанбе → 23:59."""
    from app.services.daily_bonus import get_dushanbe_day_range

    token = register(client)
    now = utcnow()
    today_start, _today_end = get_dushanbe_day_range(now)

    # A = сарвари имрӯз (Душанбе) → Имрӯз
    id_a = _make_paid_topup(client, token, "100")
    _set_request_time(id_a, today_start)

    # B = 1 дақиқа ПЕШ аз сарвари имрӯз → Дирӯз (дохили 3 рӯз)
    id_b = _make_paid_topup(client, token, "300")
    _set_request_time(id_b, today_start.replace(microsecond=0) - timedelta(minutes=1))

    # C = 2 рӯз + 1 дақиқа ПЕШ → аз 3 рӯз калонтар (нодида гирифта мешавад)
    id_c = _make_paid_topup(client, token, "500")
    _set_request_time(
        id_c,
        today_start.replace(microsecond=0) - timedelta(days=2, minutes=1),
    )

    uid = _me_id(client, token)
    _drop_summary_cache(uid, 1, 3)

    d3 = client.get(
        "/api/topup-bonus/summary?days=3", headers=auth(token)
    ).json()
    assert d3["total_amount"] == pytest.approx(400.0)  # A+B, БЕ C
    assert d3["series"][1]["amount"] == pytest.approx(300.0)  # Дирӯз
    assert d3["series"][1]["topped_up"] is True
    assert d3["series"][2]["amount"] == pytest.approx(100.0)  # Имрӯз
    assert d3["series"][0]["amount"] == 0  # 2 рӯз пеш (C берун)

    d1 = client.get(
        "/api/topup-bonus/summary?days=1", headers=auth(token)
    ).json()
    assert d1["total_amount"] == pytest.approx(100.0)  # танҳо имрӯз


# =====================================================================
# 💰 МАБЛАҒҲОИ ЗУД (chips) + лейбели бонус
# =====================================================================
def test_quick_amounts_default(client: TestClient):
    r = client.get("/api/topup-bonus/tiers")
    assert r.status_code == 200
    assert r.json()["quick_amounts"] == [10, 20, 50, 100, 300, 500]


def test_quick_amounts_admin_update(client: TestClient):
    adm = admin_token(client)
    upd = client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"quick_amounts": [50, 100, 50, 20]},
    )
    assert upd.status_code == 200, upd.text
    assert upd.json()["quick_amounts"] == [20, 50, 100]

    got = client.get("/api/topup-bonus/tiers").json()["quick_amounts"]
    assert got == [20, 50, 100]

    # холӣ → пешфарз
    client.patch(
        "/api/admin/topup-bonus/settings",
        headers=auth(adm),
        json={"quick_amounts": []},
    )
    assert (
        client.get("/api/topup-bonus/tiers").json()["quick_amounts"]
        == [10, 20, 50, 100, 300, 500]
    )


@pytest.mark.parametrize(
    "amount,expected_bonus",
    [("10", 0.0), ("20", 0.0), ("50", 0.0), ("100", 10.0), ("300", 30.0), ("500", 50.0)],
)
def test_quick_amount_bonus_labels(client: TestClient, amount, expected_bonus):
    """Лейбели чипҳо: 10/20/50 → БЕ бонус · 100/300/500 → +10/+30/+50."""
    r = client.get(f"/api/topup-bonus/preview?amount={amount}")
    assert r.status_code == 200, r.text
    assert float(r.json()["bonus"]) == pytest.approx(expected_bonus)
    if expected_bonus > 0:
        assert float(r.json()["total"]) == pytest.approx(
            float(amount) + expected_bonus
        )
