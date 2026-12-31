"""Номҳои ягонаи таъминкунандагон барои намоиши панели админ."""
from __future__ import annotations

from collections.abc import Iterable


PROVIDER_NAMES: dict[str, str] = {
    "fireloot": "FireLoot",
    "alu": "ALU",
    "leakstudio": "Leak Studio",
    "toplane": "Toplane B2B",
}
PROVIDER_ORDER = ("fireloot", "alu", "leakstudio", "toplane")


def normalise_provider(value: str | None) -> str:
    """Қимати кӯҳнаи холиро ҳамчун FireLoot нигоҳ медорад."""
    raw = (value or "").strip().lower()
    if raw in {"", "fireloot", "fire-loot"}:
        return "fireloot"
    if raw in {"alu", "aluu"}:
        return "alu"
    return raw


def provider_name(value: str | None) -> str:
    provider = normalise_provider(value)
    if provider in PROVIDER_NAMES:
        return PROVIDER_NAMES[provider]
    return provider.replace("_", " ").replace("-", " ").title()


def provider_labels(products: Iterable[object]) -> list[str]:
    """Манбаъҳоро бо тартиби устувор барои як бозӣ бармегардонад."""
    ids: set[str] = set()
    for product in products:
        ids.add(normalise_provider(getattr(product, "provider", None)))
    return [provider_name(provider) for provider in sorted(
        ids,
        key=lambda value: (PROVIDER_ORDER.index(value) if value in PROVIDER_ORDER else 999, value),
    )]
