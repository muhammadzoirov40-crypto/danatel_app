"""🕵️ Санҷишҳо: тафсилоти корбар/маҳсулот, иҷозатҳо, rate-limiter.

Ҳамаи endpointҳои нав ТАНҲО ба админ нигоҳ дошта мешаванд; корбари
оддӣ ва дархости бе токен бояд 401/403 гиранд.
"""
from __future__ import annotations

from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import ratelimit_redis
from app.config import settings
from app.database import SessionLocal
from app.models import Game, LoginBlockLog, Order, OrderStatus, PaymentMethod, Product, User
from app.services.privacy import mask_ip, mask_phone
from test_topups import admin_token, auth, new_phone, register

PASSWORD = "TestPassw0rd!"


def _make_order(db: Session, user_id: int, product: Product, amount: str = "2.50") -> Order:
    order = Order(
        user_id=user_id,
        game_id=product.game_id,
        product_id=product.id,
        player_id="123456789",
        amount_tjs=Decimal(amount),
        payment_method=PaymentMethod.DC,
        status=OrderStatus.PAID,
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


# =====================================================================
# 1. ИҶОЗАТҲО
# =====================================================================
def test_details_require_admin(client: TestClient):
    token = register(client)
    r = client.get("/api/admin/users/1/details", headers=auth(token))
    assert r.status_code == 403

    r2 = client.get("/api/admin/users/1/details")
    assert r2.status_code in (401, 403)


def test_buyers_require_admin(client: TestClient):
    token = register(client)
    r = client.get("/api/admin/products/1/buyers", headers=auth(token))
    assert r.status_code == 403
    assert client.get("/api/admin/products/1/buyers").status_code in (401, 403)


def test_login_blocks_require_admin(client: TestClient):
    token = register(client)
    assert client.get("/api/admin/security/login-blocks", headers=auth(token)).status_code == 403


# =====================================================================
# 2. ХАРИДҲОИ КОРБАР (саҳифабандӣ, бе N+1)
# =====================================================================
def test_user_details_orders_and_pagination(client: TestClient):
    token = register(client)
    admin = admin_token(client)
    with SessionLocal() as db:
        user = db.scalar(select(User).order_by(User.id.desc()).limit(1))
        product = db.scalar(select(Product).join(Game).limit(1))
        assert user is not None and product is not None
        for _ in range(3):
            _make_order(db, user.id, product, "2.50")
        uid = user.id

    r = client.get(f"/api/admin/users/{uid}/details", headers=auth(admin))
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["purchases_total"] == 3
    assert Decimal(str(data["total_sum_tjs"])) == Decimal("7.50")
    assert len(data["purchases"]) == 3
    name = data["purchases"][0]["product_name"]
    assert "·" in name  # «Free Fire · 341 алмос»
    assert data["purchases"][0]["status"] in OrderStatus.ALL

    r2 = client.get(
        f"/api/admin/users/{uid}/details?limit=2&offset=2", headers=auth(admin)
    )
    assert r2.status_code == 200
    assert len(r2.json()["purchases"]) == 1
    assert r2.json()["purchases_total"] == 3  # ҳаҷм ҳамеша пурра аст

    r3 = client.get("/api/admin/users/999999/details", headers=auth(admin))
    assert r3.status_code == 404


def test_user_details_without_orders(client: TestClient):
    token = register(client)  # noqa: F841
    admin = admin_token(client)
    with SessionLocal() as db:
        user = db.scalar(select(User).order_by(User.id.desc()).limit(1))
        assert user is not None
        uid = user.id
    r = client.get(f"/api/admin/users/{uid}/details", headers=auth(admin))
    assert r.status_code == 200
    assert r.json()["purchases"] == []
    assert r.json()["purchases_total"] == 0
    assert Decimal(str(r.json()["total_sum_tjs"])) == Decimal("0")


# =====================================================================
# 3. КИ ХАРИД КАРДААСТ
# =====================================================================
def test_product_buyers_masked_phone(client: TestClient):
    register(client)
    admin = admin_token(client)
    with SessionLocal() as db:
        user = db.scalar(select(User).order_by(User.id.desc()).limit(1))
        product = db.scalar(select(Product).join(Game).limit(1))
        assert user is not None and product is not None
        _make_order(db, user.id, product, "81.50")
        full_phone = user.phone
        uid = user.id
        pid = product.id

    r = client.get(f"/api/admin/products/{pid}/buyers", headers=auth(admin))
    assert r.status_code == 200, r.text
    data = r.json()
    # Дар DB харидҳои дигар низ ҳаст — танҳо хариди моро меҷӯем
    buyer = next((b for b in data["buyers"] if b["user_id"] == uid), None)
    assert buyer is not None
    assert data["buyers_total"] >= 1
    assert buyer["phone_masked"] == mask_phone(full_phone)
    # Танҳо админ (ин endpoint бо require_admin ҳифз шудааст) рақами пурраро мебинад
    assert buyer["phone"] == full_phone
    assert Decimal(str(buyer["price_tjs"])) == Decimal("81.50")

    r2 = client.get(f"/api/admin/products/{pid}/buyers?limit=1&offset=1", headers=auth(admin))
    assert r2.status_code == 200
    assert len(r2.json()["buyers"]) <= 1
    assert r2.json()["buyers_total"] >= 1
    assert client.get("/api/admin/products/999999/buyers", headers=auth(admin)).status_code == 404


# =====================================================================
# 4. РATE LIMITER (fallback + Redis Lua mapping)
# =====================================================================
def test_rate_limiter_three_attempts_then_block():
    keys = ["login_fail:t:phone", "login_fail_ip:t:1.2.3.4"]
    locks = ["login_lock:t:phone", "login_lock_ip:t:1.2.3.4"]
    ratelimit_redis.clear_all()
    limit, window = settings.LOGIN_MAX_ATTEMPTS, settings.LOGIN_LOCK_SECONDS

    a1 = ratelimit_redis.hit(keys, limit, window)
    a2 = ratelimit_redis.hit(keys, limit, window)
    assert all(ok for ok, _, _ in a1) and all(left == 2 for _, left, _ in a1)
    assert all(ok for ok, _, _ in a2) and all(left == 1 for _, left, _ in a2)

    # Кӯшиши 3-юм → блок + қулф бо TTL
    blocked = ratelimit_redis.hit(keys, limit, window)
    assert all(not ok for ok, _, _ in blocked)
    assert all(retry > 0 for _, _, retry in blocked)
    ratelimit_redis.set_locks(locks, window)
    assert ratelimit_redis.lock_ttl(locks) > 0

    # Пок кардан → дубора иҷозат
    ratelimit_redis.reset([*keys, *locks])
    assert ratelimit_redis.lock_ttl(locks) == 0
    assert all(ok for ok, _, _ in ratelimit_redis.hit(keys, limit, window))


def test_rate_limiter_uses_atomic_lua(monkeypatch):
    """Ҳангоми мавҷуд будани Redis INCR+EXPIRE дар як Lua иҷро мешавад."""
    calls: dict = {}

    class FakeRedis:
        def eval(self, script, numkeys, *args):
            calls["script"] = script
            calls["args"] = args
            # [[allowed, left, retry], ...]
            return [[1, 2, 0], [1, 2, 0]]

        def delete(self, *keys):
            calls["deleted"] = keys

    client = FakeRedis()
    monkeypatch.setattr(ratelimit_redis, "_redis", lambda: client)
    keys = ["login_fail:phone", "login_fail_ip:1.1.1.1"]
    out = ratelimit_redis.hit(keys, 3, 300)
    assert out == [(True, 2, 0), (True, 2, 0)]
    assert "INCR" in calls["script"] and "EXPIRE" in calls["script"]
    assert list(calls["args"]) == keys + [3, 300]
    ratelimit_redis.reset(keys)
    assert calls["deleted"] == tuple(keys)


def test_block_expires_after_window(monkeypatch):
    """Пас аз TTL қулф худкор кушода мешавад (бе дахолати админ)."""
    monkeypatch.setattr(settings, "LOGIN_LOCK_SECONDS", 1)
    keys = ["login_fail:ttl:phone", "login_fail_ip:ttl:1.2.3.4"]
    locks = ["login_lock:ttl:phone", "login_lock_ip:ttl:1.2.3.4"]
    ratelimit_redis.clear_all()
    for _ in range(settings.LOGIN_MAX_ATTEMPTS):
        ratelimit_redis.hit(keys, settings.LOGIN_MAX_ATTEMPTS, 1)
    ratelimit_redis.set_locks(locks, 1)
    assert ratelimit_redis.lock_ttl(locks) > 0
    import time

    time.sleep(1.15)
    assert ratelimit_redis.lock_ttl(locks) == 0
    assert all(ok for ok, _, _ in ratelimit_redis.hit(keys, settings.LOGIN_MAX_ATTEMPTS, 1))
    ratelimit_redis.clear_all()


def test_failed_login_reports_remaining(client: TestClient):
    phone = new_phone()
    r1 = client.post("/api/auth/login", json={"phone": phone, "password": "WrongPass1!"})
    r2 = client.post("/api/auth/login", json={"phone": phone, "password": "WrongPass1!"})
    assert (r1.status_code, r1.json()["detail"]["remaining_attempts"]) == (401, 2)
    assert (r2.status_code, r2.json()["detail"]["remaining_attempts"]) == (401, 1)
    assert "2" in r1.json()["detail"]["message"] and "1" in r2.json()["detail"]["message"]

    # кӯшиши 3-юм → 429 + JSON field
    r3 = client.post("/api/auth/login", json={"phone": phone, "password": "WrongPass1!"})
    assert r3.status_code == 429
    assert int(r3.headers["retry-after"]) > 0
    assert r3.json()["detail"]["retry_after"] > 0
    assert r3.json()["detail"]["remaining_attempts"] == 0

    # ✅ вуруди дуруст пас аз анҷоми блок (fallback TTL-ро пок мекунем)
    ratelimit_redis.clear_all()
    client.post("/api/auth/register", json={"phone": phone, "password": PASSWORD})
    ok = client.post("/api/auth/login", json={"phone": phone, "password": PASSWORD})
    assert ok.status_code == 200


def test_locked_login_rejects_correct_password_too(client: TestClient):
    """Қулф пеш аз тафтиши парол → ҳатто пароли дуруст 429 мегирад."""
    phone = new_phone()
    client.post("/api/auth/register", json={"phone": phone, "password": PASSWORD})
    for _ in range(settings.LOGIN_MAX_ATTEMPTS):
        r = client.post("/api/auth/login", json={"phone": phone, "password": "WrongPass1!"})
    assert r.status_code == 429
    ok = client.post("/api/auth/login", json={"phone": phone, "password": PASSWORD})
    assert ok.status_code == 429
    st = client.get("/api/auth/login-status", params={"phone": phone})
    assert st.status_code == 200
    assert st.json()["locked"] is True and st.json()["retry_after"] > 0


def test_phone_formats_share_one_lock(client: TestClient):
    """Форматҳои гуногуни як рақам як калид доранд."""
    from app.services.privacy import normalize_phone

    national = "901234567"
    variants = [f"+992{national}", national, f"992{national}"]
    assert len({normalize_phone(v) for v in variants}) == 1

    for v in variants[:2]:
        r = client.post("/api/auth/login", json={"phone": v, "password": "WrongPass1!"})
        assert r.status_code == 401
    r3 = client.post(
        "/api/auth/login", json={"phone": variants[2], "password": "WrongPass1!"}
    )
    assert r3.status_code == 429


def test_traffic_task_saves_only_minimal_data(client: TestClient):
    """🧵 GeoIP/UA-коркард дар вазифаи заминави́: IP-и хом сабт намешавад."""
    from app.models import UserTraffic
    from app.tasks.traffic import process_traffic

    register(client)
    with SessionLocal() as db:
        user = db.scalar(select(User).order_by(User.id.desc()).limit(1))
        assert user is not None
        uid = user.id
    meta = {
        "ip": "37.27.245.216",
        "ip_masked": "37.27.245.xxx",
        "user_agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
        "AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
        "referrer": "https://t.me/donatshop_bot",
        "utm_source": "",
        "country_hint": "TJ",
    }
    assert process_traffic(uid, meta, None) is True
    with SessionLocal() as db:
        row = db.scalar(select(UserTraffic).where(UserTraffic.user_id == uid))
        assert row is not None
        assert row.channel == "telegram"
        assert row.referral_code is None
        assert row.device == "Мобилӣ"
        assert row.browser == "Safari"
        assert row.country == "TJ"
        assert row.ip_masked == "37.27.245.xxx"
        assert "37.27.245.216" not in str(row.ip_masked)


def test_parallel_requests_never_exceed_limit(client: TestClient):
    """24 дархости ҳамзамон — на бештар аз 2-то 401 (бе race)."""
    from concurrent.futures import ThreadPoolExecutor

    phone = new_phone()
    def attempt(_: int) -> int:
        r = client.post("/api/auth/login", json={"phone": phone, "password": "WrongPass1!"})
        return r.status_code

    with ThreadPoolExecutor(max_workers=12) as pool:
        statuses = list(pool.map(attempt, range(24)))
    assert statuses.count(401) <= settings.LOGIN_MAX_ATTEMPTS - 1
    assert statuses.count(429) >= 22


def test_login_block_logged_with_masked_values(client: TestClient):
    admin = admin_token(client)
    phone = new_phone()
    for _ in range(settings.LOGIN_FAIL_LIMIT + 1):
        r = client.post("/api/auth/login", json={"phone": phone, "password": "BadPass123!"})
    assert r.status_code == 429

    rows = client.get("/api/admin/security/login-blocks", headers=auth(admin)).json()
    assert rows
    assert rows[0]["phone_masked"] == mask_phone(phone)
    assert phone not in str(rows)
    assert rows[0]["ip_masked"]  # IP-и хом ҳеҷ гоҳ нест, вале сатр ҳаст
    with SessionLocal() as db:
        assert db.scalar(select(LoginBlockLog).order_by(LoginBlockLog.id.desc()).limit(1))


# =====================================================================
# 5. РАЗДЕЛИ ГУРӮҲИ АДМИН ДАР WS
# =====================================================================
def test_ws_admin_group_only_for_admins(client: TestClient):
    """Танҳо токени админ ба гурӯҳи `admin` пайваст мешавад."""
    from app.services import realtime

    user_token = register(client)
    admin = admin_token(client)

    with client.websocket_connect(f"/api/ws?token={admin}") as ws:
        assert ws.receive_json()["admin"] is True
        with SessionLocal() as db:
            realtime.publish_admin(db, event="admin_group_test", data={"x": 1})
        assert ws.receive_json()["type"] == "admin_group_test"

    with client.websocket_connect(f"/api/ws?token={user_token}") as ws:
        assert ws.receive_json()["admin"] is False
