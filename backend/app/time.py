"""Вақти UTC бо формати naive барои мутобиқат бо сутунҳои мавҷудаи DB."""

from datetime import datetime, timezone
def utcnow() -> datetime:
    """UTC-и ҳозираро бе timezone бармегардонад.

    Схемаи ҳозира datetime-и naive нигоҳ медорад. Ин wrapper истифодаи
    ``utcnow()``-и deprecated-ро нест мекунад ва маънои қаблиро нигоҳ медорад.
    """

    return datetime.now(timezone.utc).replace(tzinfo=None)
