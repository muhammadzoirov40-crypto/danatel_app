# -*- coding: utf-8 -*-
"""💠 ALU — ҳамоҳангсозии каталог: қоидаҳои нарх + танзимот + роутҳо.

Санҷида мешавад (БЕ шабака, БЕ пардохт, БЕ сервери production):
  1  price_for()  — preserve (база / тағйир / бетағйир), rate, markup;
  2  cost_for()   — хариди холӣ пур мешавад, мавҷуд ҳифз мешавад;
  3  amount_of()  — миқдор аз denom;
  4  танзимот     — як сатр (id=1), қоидаи нодуруст → 400;
  5  роутҳо       — танҳо админ (401/403 барои дигарон), sync без калид → 400.
"""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import settings
from app.database import SessionLocal
from app.models import AluSettings
from app.services.alu_sync import amount_of, cost_for, get_settings, price_for


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def admin_token(client: TestClient) -> str:
    r = client.post(
        "/api/auth/login",
        json={"phone": settings.ADMIN_PHONE, "password": settings.ADMIN_PASSWORD},
    )
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


def _restore_settings(**changes) -> None:
    """Баргардонидани танзимоти тестӣ (то дигар тестҳо вайрон нашаванд)."""
    db = SessionLocal()
    try:
        row = get_settings(db)
        for k, v in changes.items():
            setattr(row, k, v)
        db.commit()
    finally:
        db.close()


# =====================================================================
# 1. НАРХИ ФУРӮШ — preserve (пешфарз, ҳифзи нархи дастӣ)
# =====================================================================


def test_preserve_baseline_does_not_touch_price():
    """Синхрони АВВАЛ: база гузошта мешавад, вале нархи дастӣ ҒАЙР НАМЕШАВАД."""
    assert price_for(
        mode="preserve", usd=10.0, old_usd=None, current_price=390.0,
        cost=0.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=0.0, markup_fixed=0.0,
    ) is None


def test_preserve_scales_when_alu_price_changes():
    """Нархи ALU 10 → 11 ($): нархи мо 390 → 429 (ҳамон нисбат ҳифз)."""
    out = price_for(
        mode="preserve", usd=11.0, old_usd=10.0, current_price=390.0,
        cost=0.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=0.0, markup_fixed=0.0,
    )
    assert out == 429.0  # 390 × 11/10


def test_preserve_untouched_when_alu_price_same():
    """Нархи ALU тағйир нодод → мо ҳам намесозем (нархи дастӣ ҳифз)."""
    assert price_for(
        mode="preserve", usd=10.0, old_usd=10.0, current_price=999.0,
        cost=0.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=0.0, markup_fixed=0.0,
    ) is None


# =====================================================================
# 2. НАРХИ ФУРӮШ — rate / markup
# =====================================================================


def test_rate_mode_uses_retail_rate():
    assert price_for(
        mode="rate", usd=10.0, old_usd=None, current_price=1.0,
        cost=0.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=0.0, markup_fixed=0.0,
    ) == 420.0


def test_markup_mode_percent_and_fixed():
    """Харид 110 $-TJS → +25% = 137.5 → +2.5 фикс = 140.00."""
    out = price_for(
        mode="markup", usd=10.0, old_usd=None, current_price=1.0,
        cost=110.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=25.0, markup_fixed=2.5,
    )
    assert out == 140.0


def test_markup_mode_falls_back_to_cost_rate_when_cost_empty():
    """Харид холӣ → аз ALU$ × курс ҳисоб мешавад (10 × 11 = 110 → +10% = 121)."""
    out = price_for(
        mode="markup", usd=10.0, old_usd=None, current_price=1.0,
        cost=0.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=10.0, markup_fixed=0.0,
    )
    assert out == 121.0


def test_price_is_rounded_to_two_decimals():
    out = price_for(
        mode="rate", usd=1.365, old_usd=None, current_price=1.0,
        cost=0.0, cost_rate=11.0, retail_rate=42.0,
        markup_percent=0.0, markup_fixed=0.0,
    )
    assert out == 57.33  # 1.365 × 42 = 57.33


# =====================================================================
# 3. НАРХИ ХАРИД
# =====================================================================


def test_cost_filled_when_empty():
    assert cost_for(
        mode="preserve", usd=10.0, old_usd=None, current_cost=0.0, cost_rate=11.0
    ) == 110.0


def test_cost_kept_when_unchanged_preserve():
    assert cost_for(
        mode="preserve", usd=10.0, old_usd=10.0, current_cost=110.0, cost_rate=11.0
    ) is None


def test_cost_scales_when_alu_changes_preserve():
    assert cost_for(
        mode="preserve", usd=11.0, old_usd=10.0, current_cost=110.0, cost_rate=11.0
    ) == 121.0


def test_cost_rate_mode_always_recalculates():
    # rate/markup: ҳамеша аз курси воқеии ALU (бе дрифт)
    assert cost_for(
        mode="rate", usd=10.0, old_usd=10.0, current_cost=999.0, cost_rate=11.0
    ) == 110.0


def test_cost_markup_mode_always_recalculates():
    assert cost_for(
        mode="markup", usd=2.0, old_usd=2.0, current_cost=50.0, cost_rate=11.0
    ) == 22.0


# =====================================================================
# 4. МИҚДОР
# =====================================================================


def test_amount_of_variants():
    assert amount_of("1800") == 1800
    assert amount_of("10+2") == 10
    assert amount_of("10080") == 10080
    assert amount_of("") == 0
    assert amount_of("ABC") == 0


# =====================================================================
# 5. ТАНЗИМОТ — як сатр, қоидаи нодуруст
# =====================================================================


def test_settings_single_row_idempotent(client: TestClient):
    # ⚠️ `client` лозим аст → startup (init_db) ҷадвалҳоро месозад
    db = SessionLocal()
    try:
        a = get_settings(db)
        b = get_settings(db)
        assert a.id == 1 and b.id == 1
        assert db.query(AluSettings).count() == 1
        assert float(a.cost_rate) == 11.0
        assert float(a.retail_rate) == 42.0
        assert a.pricing_mode == "preserve"
        assert int(a.auto_sync_hours) == 6
    finally:
        db.close()


def test_admin_endpoints_require_admin(client: TestClient):
    for method, url in (
        ("get", "/api/admin/alu/settings"),
        ("post", "/api/admin/alu/sync"),
        ("get", "/api/admin/alu/orders"),
        ("get", "/api/admin/alu/status"),
    ):
        r = getattr(client, method)(url)
        assert r.status_code in (401, 403), (url, r.status_code, r.text)


def test_get_settings_roundtrip(client: TestClient):
    token = admin_token(client)
    r = client.get("/api/admin/alu/settings", headers=auth(token))
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["pricing_mode"] in ("preserve", "rate", "markup")
    assert "stats" in body
    stats = body["stats"]
    for key in ("products_total", "products_alu", "games_alu", "without_cost", "never_synced"):
        assert key in stats, key
    assert stats["products_total"] >= 0


def test_put_settings_rejects_bad_mode(client: TestClient):
    token = admin_token(client)
    r = client.put(
        "/api/admin/alu/settings",
        headers=auth(token),
        json={"pricing_mode": "quantum"},
    )
    assert r.status_code == 400, r.text


def test_put_settings_empty_body_400(client: TestClient):
    token = admin_token(client)
    r = client.put("/api/admin/alu/settings", headers=auth(token), json={})
    assert r.status_code == 400, r.text


def test_put_settings_updates_and_restores(client: TestClient):
    token = admin_token(client)
    before = client.get("/api/admin/alu/settings", headers=auth(token)).json()
    try:
        r = client.put(
            "/api/admin/alu/settings",
            headers=auth(token),
            json={"markup_percent": 15.0, "markup_fixed": 2.0, "pricing_mode": "markup"},
        )
        assert r.status_code == 200, r.text
        after = client.get("/api/admin/alu/settings", headers=auth(token)).json()
        assert after["markup_percent"] == 15.0
        assert after["markup_fixed"] == 2.0
        assert after["pricing_mode"] == "markup"
    finally:
        _restore_settings(
            markup_percent=before["markup_percent"],
            markup_fixed=before["markup_fixed"],
            pricing_mode=before["pricing_mode"],
        )


# =====================================================================
# 6. ВАЗЪИ ИНТЕГРАСИЯ + СИНХРОН БЕ КАЛИД
# =====================================================================


def test_status_reports_config(client: TestClient):
    token = admin_token(client)
    r = client.get("/api/admin/alu/status", headers=auth(token))
    assert r.status_code == 200, r.text
    body = r.json()
    # мувофиқи .env-и ҷорӣ (калидҳо дар тест низ аз он хонда мешаванд)
    assert body["api_configured"] is bool(settings.ALU_API_KEY)
    assert isinstance(body["blockers"], list)
    assert isinstance(body["warnings"], list)
    assert isinstance(body["webhook_configured"], bool)


def test_status_exposes_sync_state(client: TestClient):
    """/status → sync_running (bool) + last_sync (dict) барои панели админ."""
    token = admin_token(client)
    body = client.get("/api/admin/alu/status", headers=auth(token)).json()
    assert body["sync_running"] is False  # ҳеҷ синхрони ҳамзамон нест
    assert isinstance(body["last_sync"], dict)
    assert "running" in body["last_sync"]


def test_sync_without_api_key_400(client: TestClient, monkeypatch):
    """Бе калид → 400 (ҲЕҶ ГОҲ дархост ба ALU намеравад)."""
    monkeypatch.setattr(settings, "ALU_API_KEY", "")
    token = admin_token(client)
    r = client.post("/api/admin/alu/sync", headers=auth(token))
    assert r.status_code == 400, r.text


def test_orders_without_api_key_400(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "")
    token = admin_token(client)
    r = client.get("/api/admin/alu/orders", headers=auth(token))
    assert r.status_code == 400, r.text
