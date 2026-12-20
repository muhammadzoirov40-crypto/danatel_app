"""Roblox lookup — API-и расмии Roblox (09.12.2026).

Сабаб: rubolx/roblox дар FireLoot/ALU нест, wzapi 500 медод → ҳамеша
«Ник ёфт нашуд». Ҳоло `_lookup_roblox` аз `users.roblox.com` истифода мебарад.

Ҳеҷ дархости воқеӣ нест — танҳо monkeypatch ба `_roblox_call`.
"""
from __future__ import annotations

import asyncio

import pytest

from app.routers import lookup


def _patch(monkeypatch: pytest.MonkeyPatch, status: int, payload: dict) -> list[tuple[str, str]]:
    """`_roblox_call`-и бардурӯғ → (status, payload); бармегардонад рӯйхати дархостҳо."""
    calls: list[tuple[str, str]] = []

    async def _fake(method: str, url: str, **kwargs: object) -> tuple[int, dict]:
        calls.append((method, url))
        return status, payload

    monkeypatch.setattr(lookup, "_roblox_call", _fake)
    return calls


def test_rubolx_username_found(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _patch(monkeypatch, 200, {
        "data": [{"requestedUsername": "Magabek389", "id": 11717787887,
                  "name": "Magabek389", "displayName": "Magabek389"}],
    })
    out = asyncio.run(lookup._lookup_roblox("rubolx", "Magabek389"))
    assert out.found is True
    assert out.nickname == "Magabek389"
    assert out.region == ""            # Roblox минтақаҳо надорад
    assert out.game == "Roblox Via Username"
    assert calls and calls[0][0] == "POST"
    assert calls[0][1].endswith("/v1/usernames/users")


def test_rubolx_unknown_username_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch(monkeypatch, 200, {"data": []})
    out = asyncio.run(lookup._lookup_roblox("rubolx", "zzznonexistentuser999zzz"))
    assert out.found is False
    assert out.message == "Ник ёфт нашуд"


def test_roblox_id_found(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _patch(monkeypatch, 200, {"id": 11717787887, "name": "Magabek389",
                                      "displayName": "Magabek389", "isBanned": False})
    out = asyncio.run(lookup._lookup_roblox("roblox", "11717787887"))
    assert out.found is True
    assert out.nickname == "Magabek389"
    assert out.game == "Roblox"
    assert calls[0][0] == "GET"
    assert calls[0][1].endswith("/v1/users/11717787887")


def test_roblox_unknown_id_not_found(monkeypatch: pytest.MonkeyPatch) -> None:
    _patch(monkeypatch, 404, {"errors": [{"code": 3, "message": "The user id is invalid."}]})
    out = asyncio.run(lookup._lookup_roblox("roblox", "999999999999999"))
    assert out.found is False
    assert out.message == "Ник ёфт нашуд"


def test_roblox_api_down_is_not_silent_notfound(monkeypatch: pytest.MonkeyPatch) -> None:
    """500 аз API → хатогии сервер, на «ном вуҷуд надорад» (фарқ барои корбар)."""
    _patch(monkeypatch, 500, {"errors": [{"code": 0, "message": "boom"}]})
    out = asyncio.run(lookup._lookup_roblox("rubolx", "Magabek389"))
    assert out.found is False
    assert "сервер" in out.message


def test_roblox_username_found(monkeypatch: pytest.MonkeyPatch) -> None:
    """Slug-и нави `roblox` низ username қабул мекунад (на танҳо User ID)."""
    calls = _patch(monkeypatch, 200, {
        "data": [{"requestedUsername": "Builderman", "id": 156,
                  "name": "Builderman", "displayName": "builderman"}],
    })
    out = asyncio.run(lookup._lookup_roblox("roblox", "Builderman"))
    assert out.found is True
    assert out.nickname == "Builderman"
    assert calls and calls[0][0] == "POST"
    assert calls[0][1].endswith("/v1/usernames/users")


def test_roblox_non_numeric_username_is_not_rejected_before_lookup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Проверкаи умумӣ барои `roblox` бояд username-ро ҳамчун матн қабул кунад."""
    _patch(monkeypatch, 200, {"data": []})
    out = asyncio.run(lookup._lookup_impl("roblox", "notanumber", "", None))
    assert out.found is False


def test_lookup_impl_routes_roblox_before_fireloot(monkeypatch: pytest.MonkeyPatch) -> None:
    """`_lookup_impl` барои rubolx/roblox ПЕШ аз роҳи умумӣ (FireLoot) бармегардад."""
    seen: list[str] = []

    async def _fake_roblox(slug: str, uid: str) -> lookup.PlayerLookupResponse:
        seen.append(slug)
        return lookup.PlayerLookupResponse(found=True, uid=uid, game=slug,
                                           nickname="n", region="")

    async def _boom_fireloot(slug: str, uid: str, region: str = "") -> None:
        raise AssertionError("FireLoot бояд барои Roblox набаромад")

    monkeypatch.setattr(lookup, "_lookup_roblox", _fake_roblox)
    monkeypatch.setattr(lookup, "_lookup_fireloot", _boom_fireloot)

    for slug, uid in (("rubolx", "Magabek389"), ("roblox", "11717787887")):
        out = asyncio.run(lookup._lookup_impl(slug, uid, "", None))
        assert out.found is True
    assert seen == ["rubolx", "roblox"]


def test_rubolx_echo_name_is_not_dropped() -> None:
    """Сабаби асосии баг (09.12.2026): номи корбар ҲАМЧУНОН баробари
    username аст → echo-check бояд барои Roblox ғайрифаъол бошад."""
    resp = lookup.PlayerLookupResponse(found=True, uid="Magabek389",
                                       game="Roblox Via Username",
                                       nickname="Magabek389", region="")
    out = lookup._drop_echo(resp, "Magabek389", "rubolx")
    assert out.found is True
    assert out.nickname == "Magabek389"


def test_numeric_echo_still_dropped_for_other_games() -> None:
    """Рақамҳо: ном = худи ID → ҳамчун echo (ҳамон рафтори кӯҳна)."""
    resp = lookup.PlayerLookupResponse(found=True, uid="1234567890",
                                       game="Free Fire", nickname="1234567890",
                                       region="")
    out = lookup._drop_echo(resp, "1234567890", "free-fire")
    assert out.found is False
    assert out.message == "Ник ёфт нашуд"
