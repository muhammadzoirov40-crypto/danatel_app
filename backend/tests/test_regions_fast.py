# -*- coding: utf-8 -*-
"""
⏱️ Санҷиш: `_regions_fast` — саҳифаи бозӣ ҳангоми нодурустии FireLoot
ба 5 сония намебандад (мӯҳлат = 3s, баъд аз нокомӣ cooldown 60s).

Сабаб: аз сервери прод TCP:443 ба FireLoot маҳкам аст → ҳар дархости
`/api/games/{slug}` = 5.0s → иконкаи бозӣ «дароз холӣ» меомад.
"""
from __future__ import annotations

import asyncio
import time

from app.routers import games


def _reset(games_mod) -> None:
    games_mod._regions_retry_at = 0.0


def test_regions_fast_timeout_returns_empty_and_sets_cooldown(monkeypatch):
    """Дархости суст → мӯҳлат → [] + cooldown (даъвати дуюм фаврӣ)."""
    _reset(games)

    async def slow(slug: str) -> list[str]:
        await asyncio.sleep(5)
        return ["CIS"]

    monkeypatch.setattr(games, "regions_for_slug", slow)
    monkeypatch.setattr(games, "_REGIONS_TIMEOUT", 0.05)

    t0 = time.monotonic()
    out = asyncio.run(games._regions_fast("free-fire"))
    took = time.monotonic() - t0

    assert out == [], "ҳангоми нокомӣ бояд [] баргардад"
    assert took < 1.0, f"бояд ≤0.05s баргардад, гирифт {took:.2f}s"
    assert games._regions_retry_at > time.monotonic(), "cooldown набуд"

    # даъвати дуюм → фаврӣ (бе интизорӣ), ҳатто агар дархост суст бошад
    t1 = time.monotonic()
    out2 = asyncio.run(games._regions_fast("pubg-mobile"))
    assert out2 == [] and (time.monotonic() - t1) < 0.02, "cooldown кор накард"


def test_regions_fast_success_no_cooldown(monkeypatch):
    """Дархости муваффақ → натиҷа + БЕ cooldown (FireLoot корӣ ҳаст)."""
    _reset(games)

    async def fast(slug: str) -> list[str]:
        return ["CIS", "BR"]

    monkeypatch.setattr(games, "regions_for_slug", fast)

    out = asyncio.run(games._regions_fast("free-fire"))
    assert out == ["CIS", "BR"], "натиҷаи бояд аз гузарда бигзард"
    assert games._regions_retry_at == 0.0, "cooldown набояд гузорад"


def test_regions_fast_cooldown_expired_retries(monkeypatch):
    """ Баъд аз expiry-и cooldown аз нав дархост мешавад (натиҷаи тоза)."""
    _reset(games)
    games._regions_retry_at = time.monotonic() - 1.0  # cooldown гузашта

    async def fast(slug: str) -> list[str]:
        return ["EU"]

    monkeypatch.setattr(games, "regions_for_slug", fast)

    out = asyncio.run(games._regions_fast("codm"))
    assert out == ["EU"], "баъд аз cooldown бояд аз нав дархост кунад"
