"""💠 Алокаи slug (+ минтақа) → ALU gamecode (aluu.in).

ALU кодҳои худашро дорад: `freefire_bd`, `pubgm`, `mlbb_ru` …
Коди мо (`free-fire`, `pubg-mobile`) бевосита фиристода намешавад →
ин модул онҳоро ба кодҳои ALU табдил медиҳад.

Истифода:
    from app.services.alu_codes import alu_gamecode
    alu_gamecode("free-fire", "BANGLADESH")  -> "freefire_bd"
    alu_gamecode("pubg-mobile")              -> "pubgm"
    alu_gamecode("unknown-game")             -> ""   # ALU кор намекунад
"""

from __future__ import annotations

# 🌍 Free Fire: минтақаи маҳсулот → ALU gamecode
_FF_REGION: dict[str, str] = {
    "BANGLADESH": "freefire_bd",
    "PAKISTAN": "freefire_bd",       # ALU барои PK коди алоҳида надорад
    "INDONESIA": "freefire_id",
    "BRAZIL": "freefire_br",
    "EU": "freefire_eu",
    "EUROPE": "freefire_eu",
    "LATAM": "freefire_latam",
    "MENA": "freefire_me",
    "MIDDLE EAST": "freefire_me",
    "TAIWAN": "freefire_tw",
    "VIETNAM": "freefire_vn",
    "SG": "freefire_sg",
    "SINGAPORE": "freefire_sg",
    "CIS": "freefire_global",
    "GLOBAL": "freefire_global",
}

# 🎮 Бозиҳои ғайри-Free-Fire: slug → gamecode (минтақа лозим нест)
_SLUG: dict[str, str] = {
    "pubg-mobile": "pubgm",
    "blood-strike": "bloodstrike",
    "arena-breakout": "arena_breakout",
    "arena-breakout-infinite": "arena_breakout_infinite",
    "honor-of-kings": "hok",
    "marvel-rivals": "marvelrivals",
    "mobile-legends": "mlbb",
}

# 🎯 Mobile Legends: минтақа → коди алоҳида (ALU mlbb_ru / mlbb_id / …)
_MLBB_REGION: dict[str, str] = {
    "MLBB RUSSIA": "mlbb_ru",
    "RUSSIA": "mlbb_ru",
    "INDONESIA": "mlbb_id",
    "BRAZIL": "mlbb_br",
}

# ⚠️ Пешфарз барои Free Fire вақте ки минтақа маълум нест
_FF_DEFAULT = "freefire_bd"


def alu_gamecode(slug: str, region: str = "") -> str:
    """slug (+ минтақа) → ALU gamecode. Номаълум → '' (ALU истифода бурда намешавад)."""
    s = (slug or "").strip().lower()
    if not s:
        return ""

    if s == "free-fire":
        r = (region or "").strip().upper()
        return _FF_REGION.get(r) or _FF_DEFAULT

    if s == "mobile-legends":
        r = (region or "").strip().upper()
        return _MLBB_REGION.get(r) or _SLUG[s]

    return _SLUG.get(s, "")


def is_alu_slug(slug: str) -> bool:
    """Оё ин slug аз ҷониби ALU дастгирӣ мешавад?"""
    return bool(alu_gamecode(slug))
