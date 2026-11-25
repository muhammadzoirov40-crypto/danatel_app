"""⚙️ Celery (ихтиёрӣ).

`CELERY_BROKER_URL` танзим шуда бошад → вазифаҳо ба broker фиristода мешаванд.
Набошад → ҳамон вазифаҳо дар ҳамон process бо `asyncio.create_task` иҷро
мешаванд (рафтори пешинаи лоиҳа нигоҳ дошта мешавад).
"""
from __future__ import annotations

from typing import Any

from app.config import settings

celery_app: Any | None = None

if settings.CELERY_BROKER_URL:
    try:
        from celery import Celery

        celery_app = Celery(
            "danatel",
            broker=settings.CELERY_BROKER_URL,
            backend=settings.CELERY_RESULT_BACKEND or None,
        )
        celery_app.conf.update(
            task_ignore_result=not bool(settings.CELERY_RESULT_BACKEND),
            task_acks_late=True,
            worker_prefetch_multiplier=1,
            task_default_queue="default",
            imports=("app.tasks.traffic",),
        )
    except Exception:  # noqa: BLE001 — celery насб нашудааст
        celery_app = None


def configured() -> bool:
    return celery_app is not None
