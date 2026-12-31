"""Ҳолати умумии API-таъминкунандагони бозӣ.

Ин ҳолат аз `GameSupplier.enabled` ҷудо аст: он пайвасти як бозӣ ба манбаъро
идора мекунад, дар ҳоле ки ин ҷадвал фаъол/хомӯш будани худи API-ро нигоҳ медорад.
Агар барои таъминкунанда сатре ҳанӯз вуҷуд надошта бошад, рафтори пешина нигоҳ
дошта мешавад ва API фаъол ҳисоб мешавад.
"""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import OperationalError, ProgrammingError
from sqlalchemy.orm import Session

from app.models import ProviderSetting


PROVIDER_IDS: tuple[str, ...] = ("fireloot", "alu", "leakstudio", "toplane")


def normalize_provider(value: str | None) -> str:
    """Номи провайдерро ба ID-и ягона табдил медиҳад."""
    normalized = (value or "").strip().lower()
    if normalized in {"", "fireloot", "fire-loot"}:
        return "fireloot"
    if normalized in {"alu", "aluu"}:
        return "alu"
    return normalized


def is_known_provider(value: str | None) -> bool:
    return normalize_provider(value) in PROVIDER_IDS


def provider_is_enabled(db: Session, value: str | None) -> bool:
    """Фаъол будани API-ро аз база мехонад.

    Таъминкунандаҳои номаълум барои мутобиқати қафо фаъол ҳисоб мешаванд. Натиҷа
    барои ҳар Session кэш мешавад, то каталоги калон барои ҳар маҳсулот query-и
    такрорӣ накунад.
    """
    provider_id = normalize_provider(value)
    if provider_id not in PROVIDER_IDS:
        return True

    cache = db.info.setdefault("provider_enabled_cache", {})
    if provider_id in cache:
        return bool(cache[provider_id])

    try:
        row = db.scalar(
            select(ProviderSetting).where(ProviderSetting.provider_id == provider_id)
        )
    except (OperationalError, ProgrammingError):
        db.rollback()
        # Насбҳои кӯҳна метавонанд то оғози навбатии барнома ҷадвали навро
        # надошта бошанд. Дар ин ҳолат рафтори пешина нигоҳ дошта мешавад;
        # `init_db()` ҷадвалро пеш аз дархостҳои воқеӣ месозад.
        enabled = True
        cache[provider_id] = enabled
        return enabled
    enabled = True if row is None else bool(row.enabled)
    cache[provider_id] = enabled
    return enabled


def set_provider_enabled(db: Session, value: str, enabled: bool) -> ProviderSetting:
    """Сатри ҳолатро месозад ё нав мекунад; commit-ро даъваткунанда мекунад."""
    provider_id = normalize_provider(value)
    if provider_id not in PROVIDER_IDS:
        raise ValueError(f"Unknown provider: {value}")

    row = db.scalar(
        select(ProviderSetting).where(ProviderSetting.provider_id == provider_id)
    )
    if row is None:
        row = ProviderSetting(provider_id=provider_id, enabled=bool(enabled))
        db.add(row)
    else:
        row.enabled = bool(enabled)

    db.info.setdefault("provider_enabled_cache", {})[provider_id] = bool(enabled)
    return row
