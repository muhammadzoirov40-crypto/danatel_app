"""📍 Коркарди манбаи корбар дар замина.

Корҳои «валин» (GeoIP, таҳлили User-Agent, сабт ба DB) ин ҷо иҷро
мешаванд — қайд/вуруди корбар интизори онҳо намешавад.
"""
from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models import User, UserTraffic
from app.services.privacy import detect_channel, mask_ip
from app.tasks.celery_app import celery_app

logger = logging.getLogger("traffic")


def _parse_device(user_agent: str) -> str:
    ua = (user_agent or "").lower()
    if any(x in ua for x in ("ipad", "tablet")):
        return "Планшет"
    if any(x in ua for x in ("iphone", "android", "mobile")):
        return "Мобилӣ"
    if "bot" in ua:
        return "Бот"
    if ua:
        return "Компютер"
    return "—"


def _parse_browser(user_agent: str) -> str:
    ua = (user_agent or "").lower()
    for needle, label in (
        ("edg/", "Edge"),
        ("opr/", "Opera"),
        ("firefox/", "Firefox"),
        ("chrome/", "Chrome"),
        ("safari/", "Safari"),
    ):
        if needle in ua:
            return label
    return "Дигар" if ua else "—"


def _geoip(ip: str, country_hint: str) -> tuple[str | None, str | None]:
    """Кишвар/шаҳр. Файли .mmdb бошад → GeoIP, вагарна танҳо сарлавҳа."""
    path = settings.GEOIP_DB_PATH
    if path and ip and Path(path).is_file():
        try:  # ихтиёрӣ: geoip2 насб нашуда метавонад
            import geoip2.database  # type: ignore[import-not-found]

            with geoip2.database.Reader(path) as reader:
                country = reader.country(ip).country.name
                try:
                    city = reader.city(ip).city.name
                except Exception:  # noqa: BLE001
                    city = None
                return country or None, city or None
        except Exception:  # noqa: BLE001
            logger.debug("GeoIP хонда нашуд", exc_info=True)
    country = (country_hint or "").strip()[:64] or None
    return country, None


def _write_traffic(
    db: Session,
    user_id: int,
    meta: dict[str, Any],
    referral_code: str | None = None,
) -> bool:
    """Як маротиба навиштан. `IntegrityError` аз берун партофта мешавад."""
    user = db.scalar(select(User).where(User.id == int(user_id)))
    if user is None:
        return False

    raw_ip = str(meta.get("ip") or "")
    ip_masked = mask_ip(raw_ip) if raw_ip else "—"
    country, city = _geoip(raw_ip, str(meta.get("country_hint") or ""))
    ua = str(meta.get("user_agent") or "")
    channel = detect_channel(meta, referral_code)

    row = db.scalar(select(UserTraffic).where(UserTraffic.user_id == user.id))
    if row is None:
        row = UserTraffic(user_id=user.id)
        db.add(row)

    # Танҳо майдонҳои холӣ навсозӣ мешаванд (маълумоти қаблӣ гум намешавад)
    if not row.referral_code and referral_code:
        row.referral_code = referral_code[:16]
    # Такрори даъват / UTM-и воқеӣ «мустақим»-и пешинаро ислоҳ мекунад
    if not row.channel or row.channel in ("other", "direct") or referral_code:
        if channel != "direct" or referral_code:
            row.channel = channel
    if not row.country and country:
        row.country = country
    if not row.city and city:
        row.city = city
    # Агар қайди кӯҳна «Компютер»/«Дигар» гузошта бошад, маълумоти
    # дақиқтари воридшавӣ онро ислоҳ мекунад (бе гум кардани дигар соҳаҳо).
    if not row.device or row.device in ("Компютер", "—"):
        row.device = _parse_device(ua)
    if not row.browser or row.browser in ("Дигар", "—"):
        row.browser = _parse_browser(ua)
    if not row.ip_masked or row.ip_masked in ("—", "testclient", "unknown"):
        row.ip_masked = ip_masked
    db.commit()
    return True


def process_traffic(user_id: int, meta: dict[str, Any], referral_code: str | None = None) -> bool:
    """Сабт/навсозии маълумоти манбаъ. Ҳеҷ гоҳ IP-и хомро намегузорад.

    `user_traffic` UNIQUE(user_id) дорад → ду login-и ҳамзамон метавонад
    ҳамон сатрро дубора созад (race condition). Азҳамин лиҳоз бо такрори
    кӯтоҳ ислоҳ мешавад, на бо хатогии 500 дар экран.
    """
    db: Session = SessionLocal()
    try:
        for attempt in range(3):
            try:
                return _write_traffic(db, user_id, meta, referral_code)
            except IntegrityError:
                db.rollback()
                if attempt == 2:
                    raise
                logger.debug(
                    "user_traffic рақобат буд — такрор #%d (user=%s)",
                    attempt + 1, user_id,
                )
        return False
    except Exception:  # noqa: BLE001
        db.rollback()
        logger.warning("Трафики корбар %s сабт нашуд", user_id, exc_info=True)
        return False
    finally:
        db.close()


if celery_app is not None:
    traffic_task = celery_app.task(name="danatel.traffic")(process_traffic)
else:
    traffic_task = process_traffic  # type: ignore[assignment]


def enqueue_traffic(
    user_id: int, meta: dict[str, Any], referral_code: str | None = None
) -> None:
    """Ҷадвалбандӣ: Celery (агар ҳаст) ё asyncio дар ҳамон process."""
    if celery_app is not None:
        try:
            traffic_task.delay(int(user_id), dict(meta), referral_code)
            return
        except Exception:  # noqa: BLE001
            logger.warning("Celery дастрас нест → asyncio fallback", exc_info=True)

    async def _run() -> None:
        await asyncio.to_thread(process_traffic, int(user_id), dict(meta), referral_code)

    try:
        loop = asyncio.get_running_loop()
        loop.create_task(_run())
    except RuntimeError:
        # Ҳолати синхронӣ (тестҳо) — мустақим, вале бе блоки URI дар production
        process_traffic(int(user_id), dict(meta), referral_code)
