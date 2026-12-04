# -*- coding: utf-8 -*-
"""
🖼️ Санҷишҳо: thumbnail-ҳои бозиҳо + кэши `/api/games` (соҳиб 03.12.2026).

Талаби соҳиб: «айконҳои бозиҳо дар мобилӣ дароз холӣ мемонанд».

Сабаб: 159 расм аз `aluu.in` бо PNG-ҳои пурра меомаданд — то **530 KB**
барои айкони 72px, **38.48 MB** дар ҷамъ; `/api/games` ҳам **48.5 KB бе
кэш** ҳар бор аз нав.

Ин ҷо санҷида мешавад:
  · ҳар бозӣ → `thumb` = `/thumbs/{slug}-144.webp`
  · ҳар бозӣ → `thumb_srcset` бо `144w` ва `288w`
  · `/api/games` → `Cache-Control` + `ETag`
  · `If-None-Match` баробари ETag → **304** (бе body)
  · мазмун иваз шуд → ETag дигар мешавад (кэш кӯҳна намемонад)
  · `/api/games/{slug}` (тафсилот) ҳам thumbnail дорад
"""
from __future__ import annotations

from fastapi.testclient import TestClient


def test_every_game_has_thumb_and_srcset(client: TestClient):
    r = client.get("/api/games")
    assert r.status_code == 200, r.text
    games = r.json()
    assert games, "рӯйхати бозиҳо холӣ аст"

    for g in games:
        assert g.get("thumb") == f"/thumbs/{g['slug']}-144.webp", (
            f"{g['slug']}: thumb нодуруст: {g.get('thumb')}"
        )
        ss = g.get("thumb_srcset") or ""
        assert f"/thumbs/{g['slug']}-144.webp 144w" in ss, f"{g['slug']}: 144w нест"
        assert f"/thumbs/{g['slug']}-288.webp 288w" in ss, f"{g['slug']}: 288w нест"


def test_thumb_uses_same_origin_not_aluu(client: TestClient):
    """Thumbnail бояд ҲЕЧ гоҳ ба домени беруна накунад → preconnect лозим нест."""
    r = client.get("/api/games")
    assert r.status_code == 200
    for g in r.json():
        assert g["thumb"].startswith("/thumbs/"), g["thumb"]
        assert not g["thumb"].startswith("http"), g["thumb"]


def test_games_list_has_cache_headers(client: TestClient):
    r = client.get("/api/games")
    assert r.status_code == 200, r.text
    cc = r.headers.get("cache-control", "")
    assert "max-age" in cc, f"Cache-Control нест: {cc!r}"
    # нархи шахсӣ дорад → КАШИ ГУМРУХОҒАР манъ аст
    assert "private" in cc, f"бояд private бошад, гирифт: {cc!r}"
    assert r.headers.get("etag"), "ETag нест"


def test_if_none_match_returns_304(client: TestClient):
    first = client.get("/api/games")
    assert first.status_code == 200
    etag = first.headers.get("etag")
    assert etag, "ETag нест"

    second = client.get("/api/games", headers={"If-None-Match": etag})
    assert second.status_code == 304, (
        f"бо ҳамон ETag бояд 304 биёяд, гирифт {second.status_code}"
    )
    assert second.content == b"", "304 бояд бе body бошад"
    assert second.headers.get("etag") == etag


def test_etag_changes_when_content_changes(client: TestClient):
    """Агар ETag ҳамеша як бошад → браузер мазмуни КУҲНАРО мегирад."""
    r1 = client.get("/api/games")
    assert r1.status_code == 200
    etag = r1.headers.get("etag")

    # тағйири забон = мазмуни дигар = ETag бояд дигар шавад
    r2 = client.get("/api/games", params={"lang": "ru"})
    assert r2.status_code == 200
    assert r2.headers.get("etag") != etag, "барои мазмуни гуногун ETag як аст!"


def test_wrong_etag_returns_full_body(client: TestClient):
    """ETag-и баробар НЕБУД → бояд 200 + body биёяд (на 304-и бардурӯғ)."""
    r = client.get("/api/games", headers={"If-None-Match": '"deadbeef"'})
    assert r.status_code == 200, r.text
    assert r.json()


def test_game_detail_has_thumbs(client: TestClient):
    r = client.get("/api/games")
    assert r.status_code == 200
    slug = r.json()[0]["slug"]

    d = client.get(f"/api/games/{slug}")
    assert d.status_code == 200, d.text
    body = d.json()
    assert body["thumb"] == f"/thumbs/{slug}-144.webp"
    assert "288w" in (body["thumb_srcset"] or "")


def test_schema_derives_thumbs_from_slug():
    """Ҳатто ҷои дигаре, ки `GameOut` месозад (admin, содирот) → thumbnail дорад."""
    from app.schemas import GameOut

    g = GameOut(
        id=1, slug="free-fire", name="Free Fire", emoji="🔥", currency="алмос"
    )
    assert g.thumb == "/thumbs/free-fire-144.webp"
    assert g.thumb_srcset == (
        "/thumbs/free-fire-144.webp 144w, /thumbs/free-fire-288.webp 288w"
    )


def test_schema_thumb_not_overwritten_when_given():
    """Explicit thumb given by the server must not be overwritten."""
    from app.schemas import GameOut

    g = GameOut(
        id=1,
        slug="x",
        name="X",
        emoji="",
        currency="",
        thumb="/custom/a.webp",
        thumb_srcset="/custom/a.webp 144w",
    )
    assert g.thumb == "/custom/a.webp"
