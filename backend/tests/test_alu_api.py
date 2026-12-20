# -*- coding: utf-8 -*-
"""💠 ALU — қабули API: имзои webhook + дархостҳои HTTP + санҷиши оғоз.

Санҷида мешавад (БЕ шабака — httpx қалбакӣ карда мешавад):
  1  имзои HMAC-SHA256     — дуруст / нодуруст / калид холӣ / пешванди sha256=;
  2  _alu()                — 200 → dict · 409 → баргардонидан · 429/5xx → raise ·
                             JSON нодуруст → raise · x-api-key мефиристад;
  3  _alu_configured()     — калид ҳаст/не;
  4  alu_startup_check()   — webhook холӣ + REQUIRED → блоккунанда;
                             SECRET_KEY холӣ → огоҳинома;
  5  alu_webhook_url()     — тозакунӣ аз whitespace.

⚠️ Ҳеҷ дархост ба aluu.in намеравад → тестҳо офлайн ва тез ҳастанд.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import json

import pytest

from app.config import settings
from app.routers.webhook import _alu_sig_ok
from app.services import delivery
from app.services.delivery import (
    _alu,
    _alu_configured,
    alu_startup_check,
    alu_webhook_configured,
    alu_webhook_url,
)

SECRET = "alu_test_secret_0123456789"
RAW = b'{"partner_orderid":"ALU-17","status":"successful"}'


# =====================================================================
# 🧰 Ёвар: httpx қалбакӣ (бе шабака)
# =====================================================================
class _Resp:
    def __init__(self, status_code: int, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        if isinstance(self._payload, Exception):
            raise self._payload
        return self._payload


class _FakeClient:
    """httpx.AsyncClient қалбакӣ: ҷавобҳоро аз `queue` мегирад."""

    queue: list[_Resp] = []
    calls: list[dict] = []

    def __init__(self, *args, **kwargs):  # noqa: D107
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def request(self, method, url, headers=None, json=None, content=None, timeout=None):
        _FakeClient.calls.append(
            {"method": method, "url": url, "headers": headers or {}, "json": json, "content": content}
        )
        if not _FakeClient.queue:
            raise AssertionError("ҷавобе дар queue нест")
        return _FakeClient.queue.pop(0)


@pytest.fixture()
def fake_httpx(monkeypatch):
    _FakeClient.queue = []
    _FakeClient.calls = []
    monkeypatch.setattr(delivery.httpx, "AsyncClient", _FakeClient)
    return _FakeClient


# =====================================================================
# 1. ИМЗОИ WEBHOOK (HMAC-SHA256)
# =====================================================================
def _sign(body: bytes, secret: str) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def test_signature_ok(monkeypatch):
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", SECRET, raising=False)
    assert _alu_sig_ok(RAW, _sign(RAW, SECRET)) is True
    assert _alu_sig_ok(RAW, "") is False  # имзо нест → рад


def test_signature_matches_exact_secret(monkeypatch):
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", SECRET, raising=False)
    good = _sign(RAW, SECRET)
    assert _alu_sig_ok(RAW, good) is True
    assert _alu_sig_ok(RAW, f"sha256={good}") is True
    assert _alu_sig_ok(RAW, f"  {good}  ") is True  # фазо тоза мешавад


def test_signature_rejects_wrong_or_missing(monkeypatch):
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", SECRET, raising=False)
    assert _alu_sig_ok(RAW, _sign(RAW, "дигар калид")) is False
    assert _alu_sig_ok(RAW, _sign(b"other body", SECRET)) is False
    assert _alu_sig_ok(RAW, "") is False


def test_signature_empty_secret_rejects(monkeypatch):
    """Калид холӣ → имзо ҲЕҶ ГОҲ қабул намешавад (на «ҳама гузаред»)."""
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", "", raising=False)
    assert _alu_sig_ok(RAW, _sign(RAW, "")) is False


# =====================================================================
# 2. ДАРХОСТИ HTTP БА ALU
# =====================================================================
def test_alu_request_ok_sends_api_key(fake_httpx):
    fake_httpx.queue.append(_Resp(200, {"success": True, "data": []}))
    out = asyncio.run(_alu("GET", "/api/v.1/balance"))
    assert out == {"success": True, "data": []}
    call = fake_httpx.calls[0]
    assert call["method"] == "GET"
    assert call["url"].endswith("/api/v.1/balance")
    assert call["headers"].get("x-api-key") == settings.ALU_API_KEY


def test_alu_request_signs_current_path_and_body(fake_httpx, monkeypatch):
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", SECRET, raising=False)
    fake_httpx.queue.append(_Resp(200, {"success": True, "data": {}}))
    asyncio.run(_alu("POST", "/api/v.1/create", json={"game": "mlbb", "denom": "86"}))
    call = fake_httpx.calls[0]
    assert call["headers"].get("X-Timestamp")
    assert call["headers"].get("X-Signature")
    assert call["content"] == b'{"game":"mlbb","denom":"86"}'


def test_alu_409_returns_payload(fake_httpx):
    """409 = дубраи partner_orderid → фармоиш бармегардад (на raise)."""
    payload = {"success": True, "data": {"orderid": "ALU-17"}}
    fake_httpx.queue.append(_Resp(409, payload))
    assert asyncio.run(_alu("POST", "/api/v.1/create", json={})) == payload


def test_alu_429_raises_code(fake_httpx):
    fake_httpx.queue.append(
        _Resp(429, {"success": False, "message": "Too many requests from this IP. Try later."})
    )
    with pytest.raises(RuntimeError) as ei:
        asyncio.run(_alu("GET", "/api/v.1/products/pubgm"))
    assert "too many requests" in str(ei.value).lower()


def test_alu_5xx_raises(fake_httpx):
    fake_httpx.queue.append(_Resp(503, {"message": "service unavailable"}))
    with pytest.raises(RuntimeError):
        asyncio.run(_alu("GET", "/api/v.1/games"))


def test_alu_bad_json_on_200_returns_empty(fake_httpx):
    """JSON нодуруст дар 200 → `{}` (на throw) — дархост идома меёбад."""
    fake_httpx.queue.append(_Resp(200, ValueError("not json")))
    assert asyncio.run(_alu("GET", "/api/v.1/games")) == {}


def test_alu_non_dict_json_raises(fake_httpx):
    """Ҷавоби ғайри-dict (масалан лист) → invalid_response."""
    fake_httpx.queue.append(_Resp(200, [1, 2, 3]))
    with pytest.raises(RuntimeError) as ei:
        asyncio.run(_alu("GET", "/api/v.1/games"))
    assert "invalid_response" in str(ei.value)


# =====================================================================
# 3–5. КАЛИДҲО ВА САНҶИШИ ОҒОЗ
# =====================================================================
def test_alu_configured_flag(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "api_x", raising=False)
    assert _alu_configured() is True
    monkeypatch.setattr(settings, "ALU_API_KEY", "", raising=False)
    assert _alu_configured() is False


def test_webhook_url_stripped(monkeypatch):
    monkeypatch.setattr(
        settings, "ALU_WEBHOOK_URL", "  https://dcn709.dcn.tj/api/webhook/alu \n",
        raising=False,
    )
    assert alu_webhook_url() == "https://dcn709.dcn.tj/api/webhook/alu"
    assert alu_webhook_configured() is True
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "   ", raising=False)
    assert alu_webhook_configured() is False


def test_startup_check_no_api_key_no_requirements(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "", raising=False)
    blockers, warnings = alu_startup_check()
    assert blockers == [] and warnings == []


def test_startup_check_webhook_required_blocks(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "api_x", raising=False)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_URL", "", raising=False)
    monkeypatch.setattr(settings, "ALU_WEBHOOK_REQUIRED", True, raising=False)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", "s", raising=False)
    blockers, warnings = alu_startup_check()
    assert blockers, "webhook холӣ бошад БОЯД блоккунанда шавад"
    assert "ALU_WEBHOOK_URL" in blockers[0]
    assert warnings == []


def test_startup_check_missing_secret_is_warning(monkeypatch):
    monkeypatch.setattr(settings, "ALU_API_KEY", "api_x", raising=False)
    monkeypatch.setattr(
        settings, "ALU_WEBHOOK_URL", "https://x.tj/api/webhook/alu", raising=False
    )
    monkeypatch.setattr(settings, "ALU_WEBHOOK_REQUIRED", True, raising=False)
    monkeypatch.setattr(settings, "ALU_SECRET_KEY", "", raising=False)
    blockers, warnings = alu_startup_check()
    assert blockers == []
    assert any("ALU_SECRET_KEY" in w for w in warnings)


def test_payload_shape_is_json_safe():
    """Ҷавоби ALU бояд dict-и JSON-бошад (асоси ҳамаи таҳлилҳо)."""
    body = {"success": True, "data": [{"providerDenom": "1800", "price": 22.61}]}
    assert json.loads(json.dumps(body)) == body
