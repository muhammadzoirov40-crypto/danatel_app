"""Client-и Toplane B2B API.

Калид танҳо аз settings гирифта мешавад ва ҳеҷ гоҳ ба log ё response бароварда намешавад.
"""
from __future__ import annotations

import hashlib
import hmac
import time
from typing import Any

import httpx

from app.config import settings

_TIMEOUT = httpx.Timeout(30.0, connect=10.0)

# Муносибати slug-и дохилии Donatshop ба category id-и Toplane.
GAME_CATEGORY_IDS: dict[str, str] = {
    "free-fire": "free-fire",
    "mobile-legends": "mobile-legends",
    "pubg-mobile": "pubg-uc",
    "blood-strike": "topup_blood_strike",
    "arena-breakout": "topup_arena_breakout",
    "arena-breakout-infinite": "topup_arena_breakout_infinite",
    "honor-of-kings": "topup_honor_of_kings",
    "roblox": "roblox",
    "rubolx": "roblox-username",
}


def category_id_for_game(slug: str) -> str:
    return GAME_CATEGORY_IDS.get((slug or "").strip(), (slug or "").strip())


class ToplaneError(RuntimeError):
    def __init__(self, code: str, message: str = "") -> None:
        self.code = (code or "toplane_error")[:64]
        self.message = message[:200]
        super().__init__(self.code)


def configured() -> bool:
    return bool((settings.TOPLANE_API_URL or "").strip() and (settings.TOPLANE_API_KEY or "").strip())


def _headers() -> dict[str, str]:
    return {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.TOPLANE_API_KEY}",
        "User-Agent": "Donatshop/Toplane",
    }


async def request(method: str, path: str, *, payload: dict[str, Any] | None = None,
                  params: dict[str, Any] | None = None, idempotency_key: str | None = None,
                  timeout: httpx.Timeout | float | None = None) -> dict[str, Any]:
    if not configured():
        raise ToplaneError("not_configured")
    headers = _headers()
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key[:128]
    url = f"{settings.TOPLANE_API_URL.rstrip('/')}/{path.lstrip('/')}"
    try:
        async with httpx.AsyncClient(timeout=timeout or _TIMEOUT) as client:
            response = await client.request(method.upper(), url, headers=headers, json=payload, params=params)
    except httpx.HTTPError as exc:
        raise ToplaneError("network_error", str(exc)) from exc
    try:
        data = response.json()
    except ValueError as exc:
        raise ToplaneError(f"http_{response.status_code}", "invalid_json") from exc
    if not isinstance(data, dict):
        raise ToplaneError("invalid_response")
    if response.status_code >= 400 or data.get("ok") is False:
        error = data.get("error") if isinstance(data.get("error"), dict) else {}
        code = str(error.get("code") or f"http_{response.status_code}")
        message = str(error.get("message") or "")
        raise ToplaneError(code, message)
    return data


async def me() -> dict[str, Any]:
    return await request("GET", "/me")


async def balance() -> dict[str, Any]:
    return await request("GET", "/balance")


async def catalog(*, query: str | None = None, kind: str | None = None,
                  limit: int = 100, offset: int = 0) -> dict[str, Any]:
    params: dict[str, Any] = {"limit": max(1, min(100, limit)), "offset": max(0, offset)}
    if query:
        params["q"] = query
    if kind:
        params["kind"] = kind
    return await request("GET", "/catalog", params=params)


async def category(category_id: str, *, stars: int | None = None) -> dict[str, Any]:
    params = {"stars": stars} if stars is not None else None
    return await request("GET", f"/catalog/{category_id}", params=params)


async def prices(ids: list[str]) -> dict[str, Any]:
    return await request("GET", "/prices", params={"ids": ",".join(ids[:50])})


async def check_id(category_id: str, fields: dict[str, str]) -> dict[str, Any]:
    return await request("POST", "/check-id", payload={"categoryId": category_id, "fields": fields})


async def create_order(category_id: str, offer_id: str, fields: dict[str, str], *, idempotency_key: str) -> dict[str, Any]:
    return await request(
        "POST", "/orders",
        payload={"categoryId": category_id, "offerId": offer_id, "fields": fields},
        idempotency_key=idempotency_key,
        timeout=httpx.Timeout(45.0, connect=10.0),
    )


async def order(order_id: str) -> dict[str, Any]:
    return await request("GET", f"/orders/{order_id}")


def verify_webhook(raw_body: bytes, signature: str, secret: str | None = None, *, now: int | None = None) -> bool:
    """Санҷиши x-toplane-signature: t=<unix>,v1=<hex HMAC(secret, t+'.'+body)>."""
    secret_value = (secret if secret is not None else settings.TOPLANE_WEBHOOK_SECRET or "").strip()
    if not secret_value or not signature:
        return False
    values: dict[str, str] = {}
    for part in signature.split(","):
        key, sep, value = part.strip().partition("=")
        if sep and key in {"t", "v1"}:
            values[key] = value
    try:
        timestamp = int(values.get("t", "0"))
    except ValueError:
        return False
    current = int(time.time()) if now is None else now
    if timestamp <= 0 or abs(current - timestamp) > 300:
        return False
    expected = hmac.new(
        secret_value.encode("utf-8"),
        f"{timestamp}.".encode("ascii") + raw_body,
        hashlib.sha256,
    ).hexdigest()
    return bool(values.get("v1")) and hmac.compare_digest(values["v1"], expected)
