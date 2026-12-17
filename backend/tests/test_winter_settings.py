# -*- coding: utf-8 -*-
"""❄️ Тестҳои мавзӯи ЗИМИСТОН (winter theme).

Санҷишҳо:
 • PUBLIC  /api/public/theme  — бе иҷозат, танҳо маълумоти ороишӣ
 • ADMIN   /api/admin/winter-settings — 401 бе токен, 403 барои оддӣ
           (санҷиши иҷозат ДАР СЕРВЕР, на танҳо дар frontend)
 • PUT     — 422 барои маълумоти нодуруст (intensity / сана / start>end)
 • ҚАБЛ→БАЪД — тағйирот дар DB нигоҳ дошта мешавад ва PUBLIC мебинад
 • autoStart дар ОЯНДА → enabled=False ҳатто агар configured=True
 • «Хомӯш» → PUBLIC enabled=False (ҳамаи эффектҳо нест мешавад)

⚠️ `client` SESSION-SCOPED аст → як DB барои ҳамаи тестҳо.
   Ҳар тести вобаста ба ҳолат аввал танзимоти маълумро мегузорад.
"""
from __future__ import annotations

from datetime import date, timedelta

from fastapi.testclient import TestClient

from test_topups import admin_token, auth, register


def _public(client: TestClient) -> dict:
    r = client.get("/api/public/theme")
    assert r.status_code == 200, r.text
    return r.json()


def _admin(client: TestClient, token: str) -> dict:
    r = client.get("/api/admin/winter-settings", headers=auth(token))
    assert r.status_code == 200, r.text
    return r.json()


def _valid(**over) -> dict:
    """Ҷисми дурусти барои PUT (хомӯш + ҳамаи майдонҳо)."""
    body: dict = {
        "enabled": False,
        "snowIntensity": "medium",
        "snowCaps": True,
        "icyStyle": True,
        "mobileSnow": True,
        "autoStart": None,
        "autoEnd": None,
    }
    body.update(over)
    return body


def _put(client: TestClient, token: str, **over) -> dict:
    r = client.put(
        "/api/admin/winter-settings",
        headers=auth(token),
        json=_valid(**over),
    )
    assert r.status_code == 200, r.text
    return r.json()


# =====================================================================
# 1. PUBLIC — пешфарзҳо, бе иҷозат
# =====================================================================
def test_public_theme_defaults_without_auth(client: TestClient):
    token = admin_token(client)
    _put(client, token)  # баъди хомӯш кардан → пешфарзҳо
    body = _public(client)
    assert body["enabled"] is False, "хомӯш = барф набояд ояд"
    assert body["configured"] is False
    assert body["snowIntensity"] == "medium"
    assert body["snowCaps"] is True
    assert body["icyStyle"] is True
    assert body["mobileSnow"] is True
    assert body["autoStart"] is None
    assert body["autoEnd"] is None


def test_public_theme_exposes_no_admin_fields(client: TestClient):
    """Ба мизоқ маълумоти идораӣ намерасад."""
    body = _public(client)
    for key in ("updatedAt", "updatedBy", "id", "updated_by"):
        assert key not in body, f"{key} набояд дар PUBLIC бошад"


def test_public_theme_requires_no_permission(client: TestClient):
    """Танзими мавзӯи ороишӣ барои ҳама (мизоқи бе ҳисоб) дастрас аст."""
    assert _public(client)["snowIntensity"] in ("low", "medium", "high")


# =====================================================================
# 2. ИҶОЗАТ — санҷиши ДАР СЕРВЕР
# =====================================================================
def test_admin_get_requires_auth(client: TestClient):
    assert client.get("/api/admin/winter-settings").status_code == 401


def test_admin_get_forbidden_for_regular_user(client: TestClient):
    token = register(client)  # корбари оддӣ
    r = client.get("/api/admin/winter-settings", headers=auth(token))
    assert r.status_code == 403, "корбари оддӣ набояд танзимоти идораро бинад"


def test_admin_put_forbidden_for_regular_user(client: TestClient):
    token = register(client)  # корбари оддӣ
    r = client.put(
        "/api/admin/winter-settings",
        headers=auth(token),
        json=_valid(enabled=True),
    )
    assert r.status_code == 403, "PUT бояд дар СЕРВЕР низ санҷида шавад"
    # ва танзимот воқеан ТАҒЙИР НАКАРД
    assert _public(client)["enabled"] is False, "403 набояд тағйирот гузорад"


# =====================================================================
# 3. PUT — нигоҳдорӣ ва бозхонд
# =====================================================================
def test_admin_put_saves_and_public_reads_back(client: TestClient):
    token = admin_token(client)
    saved = _put(
        client,
        token,
        enabled=True,
        snowIntensity="high",
        snowCaps=False,
        icyStyle=False,
        mobileSnow=False,
    )
    assert saved["enabled"] is True
    assert saved["snowIntensity"] == "high"
    assert saved["snowCaps"] is False
    assert saved["mobileSnow"] is False
    assert saved["updatedAt"], "updatedAt бояд гузошта шавад"
    assert saved["updatedBy"], "updatedBy бояд админро нишон диҳад"

    # PUBLIC ҳамон чизро мебинад (БЕ reload)
    pub = _public(client)
    assert pub["enabled"] is True
    assert pub["snowIntensity"] == "high"
    assert pub["mobileSnow"] is False

    # бозхонд аз нав = ҳамон
    assert _admin(client, token)["snowIntensity"] == "high"

    _put(client, token)  # баргардондан ба хомӯш


def test_intensity_variants_accepted(client: TestClient):
    token = admin_token(client)
    for v in ("low", "medium", "high"):
        out = _put(client, token, enabled=True, snowIntensity=v)
        assert out["snowIntensity"] == v
    _put(client, token)


# =====================================================================
# 4. ВАЛИДАТСИЯ — 422
# =====================================================================
def test_put_rejects_unknown_intensity(client: TestClient):
    token = admin_token(client)
    r = client.put(
        "/api/admin/winter-settings",
        headers=auth(token),
        json=_valid(snowIntensity="torrential"),
    )
    assert r.status_code == 422, r.text


def test_put_rejects_bad_date_format(client: TestClient):
    token = admin_token(client)
    r = client.put(
        "/api/admin/winter-settings",
        headers=auth(token),
        json=_valid(autoStart="not-a-date"),
    )
    assert r.status_code == 422, r.text


def test_put_rejects_start_after_end(client: TestClient):
    token = admin_token(client)
    today = date.today()
    r = client.put(
        "/api/admin/winter-settings",
        headers=auth(token),
        json=_valid(
            autoStart=(today + timedelta(days=10)).isoformat(),
            autoEnd=today.isoformat(),
        ),
    )
    assert r.status_code == 422, r.text


def test_put_rejects_unknown_field(client: TestClient):
    """strict model — майдони номаълум → 422 (бе тағйироти нолозим)."""
    token = admin_token(client)
    body = _valid()
    body["hack"] = True
    r = client.put(
        "/api/admin/winter-settings",
        headers=auth(token),
        json=body,
    )
    assert r.status_code == 422, r.text


# =====================================================================
# 5. САНАҲОИ ХУДКОР
# =====================================================================
def test_auto_start_in_future_means_disabled(client: TestClient):
    token = admin_token(client)
    today = date.today()
    _put(
        client,
        token,
        enabled=True,
        autoStart=(today + timedelta(days=5)).isoformat(),
    )
    pub = _public(client)
    assert pub["configured"] is True, "админ фаъол кардааст"
    assert pub["enabled"] is False, "вале сана ҳанӯз нарасидааст → барф нест"
    _put(client, token)


def test_auto_end_in_past_means_disabled(client: TestClient):
    token = admin_token(client)
    today = date.today()
    _put(
        client,
        token,
        enabled=True,
        autoEnd=(today - timedelta(days=1)).isoformat(),
    )
    pub = _public(client)
    assert pub["configured"] is True
    assert pub["enabled"] is False, "санаи охир гузашта → барф нест"
    _put(client, token)


def test_auto_window_currently_open(client: TestClient):
    token = admin_token(client)
    today = date.today()
    _put(
        client,
        token,
        enabled=True,
        autoStart=(today - timedelta(days=1)).isoformat(),
        autoEnd=(today + timedelta(days=1)).isoformat(),
    )
    assert _public(client)["enabled"] is True, "дар доираи сана → барф фаъол"
    _put(client, token)


def test_turning_off_removes_everything(client: TestClient):
    """«Хомӯш» → ҲАМАИ нишонаҳо false, ҳатто шохаи барф ва ях."""
    token = admin_token(client)
    _put(
        client,
        token,
        enabled=True,
        snowIntensity="high",
        snowCaps=True,
        icyStyle=True,
    )
    assert _public(client)["enabled"] is True

    _put(client, token, enabled=False, snowCaps=False, icyStyle=False)
    pub = _public(client)
    assert pub["enabled"] is False
    assert pub["configured"] is False
    assert pub["snowCaps"] is False
    assert pub["icyStyle"] is False
    _put(client, token)
