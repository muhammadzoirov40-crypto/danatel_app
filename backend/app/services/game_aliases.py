"""Номҳои алтернативии каталоги оммавӣ барои як бозӣ.

Ин aliasҳо сабти нав дар ҷадвали ``games`` намесозанд. Онҳо танҳо роҳҳои
оммавии ҷудогонаанд, то маҳсулоти таъминкунандагон дар интерфейс омехта
нашаванд ва фармоишҳо ҳамоно ба ҳамон ``game_id``-и мавҷуда навишта шаванд.
"""
from __future__ import annotations

from dataclasses import dataclass


FREE_FIRE_SLUG = "free-fire"
FREE_FIRE_B2B_SLUG = "free-fire-b2b"


@dataclass(frozen=True)
class GameAlias:
    slug: str
    canonical_slug: str
    label: str
    provider: str | None = None


FREE_FIRE_B2B = GameAlias(
    slug=FREE_FIRE_B2B_SLUG,
    canonical_slug=FREE_FIRE_SLUG,
    label="B2B",
    provider="toplane",
)


ALIASES: dict[str, GameAlias] = {FREE_FIRE_B2B_SLUG: FREE_FIRE_B2B}


def alias_for(slug: str) -> GameAlias | None:
    return ALIASES.get(slug)


def canonical_slug(slug: str) -> str:
    alias = alias_for(slug)
    return alias.canonical_slug if alias else slug


def catalog_label(slug: str) -> str | None:
    if slug == FREE_FIRE_SLUG:
        return "Firelot"
    alias = alias_for(slug)
    return alias.label if alias else None


def product_visible(slug: str, provider: str | None) -> bool:
    """Санҷиши сарчашмаи маҳсулот барои роҳи оммавӣ.

    Free Fire-и асосӣ ҳама маҳсулоти қаблии ғайри-B2B-ро нигоҳ медорад
    (аз ҷумла гурӯҳи махсуси likes). Роҳи B2B танҳо Toplane-ро мебинад.
    Бозиҳои дигар бетағйир мемонанд.
    """
    provider_id = (provider or "").strip().lower()
    alias = alias_for(slug)
    if alias is not None:
        return provider_id == alias.provider
    if slug == FREE_FIRE_SLUG:
        return provider_id != FREE_FIRE_B2B.provider
    return True
