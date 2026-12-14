# -*- coding: utf-8 -*-
"""💠 ALU (aluu.in) — танзимот, ҳамоҳангсозӣ, фармоишҳо барои админ-панел.

Ҳамаи роутҳо танҳо барои АДМИН (require_admin). Ҳеҷ пардохти воқеӣ нест:
синхрон танҳо каталогро мехонад/навсозӣ мекунад, фармоиш соз намешавад.
"""
from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Game, Product, User
from app.security import require_admin
from app.services import alu_sync
from app.services.delivery import (
    _alu,
    _alu_configured,
    alu_startup_check,
    alu_webhook_configured,
    alu_webhook_url,
)

logger = logging.getLogger("admin_alu")

router = APIRouter(
    prefix="/api/admin/alu",
    tags=["admin-alu"],
    dependencies=[Depends(require_admin)],
)

# Задаҳои синхрони пасзамина (баъди ҷавоб низ иҷро мешаванд)
_BG_TASKS: set[asyncio.Task] = set()


# =====================================================================
# ⚙️ ТАНЗИМОТ
# =====================================================================


class AluSettingsIn(BaseModel):
    cost_rate: float | None = Field(None, gt=0, le=100000, description="ALU$ → TJS (харид)")
    retail_rate: float | None = Field(None, gt=0, le=100000, description="ALU$ → TJS (фурӯш)")
    markup_percent: float | None = Field(None, ge=-95, le=100000, description="Наценка, %")
    markup_fixed: float | None = Field(None, ge=-100000, le=100000, description="Наценка, фикс (TJS)")
    pricing_mode: str | None = Field(None, description="preserve | rate | markup")
    auto_sync_hours: int | None = Field(None, ge=0, le=720, description="0 = хомӯш")
    add_new_packs: bool | None = None


def _stats(db: Session) -> dict:
    """Омори каталоги ALU барои панел."""

    def _count(*conds) -> int:
        q = select(func.count(Product.id))
        if conds:
            q = q.where(*conds)
        return int(db.execute(q).scalar() or 0)

    is_alu = Product.provider == "aluu"
    games = db.execute(
        select(func.count(func.distinct(Product.game_id))).where(is_alu)
    ).scalar() or 0
    return {
        "products_total": _count(),
        "products_alu": _count(is_alu),
        "games_alu": int(games),
        "without_cost": _count(is_alu, Product.cost_tjs == 0),
        "never_synced": _count(is_alu, Product.alu_usd.is_(None)),
    }


@router.get("/settings")
def read_settings(db: Session = Depends(get_db)):
    """⚙️ Танзимоти синхрон + омори каталог."""
    st = alu_sync.get_settings(db)
    return {
        "cost_rate": float(st.cost_rate),
        "retail_rate": float(st.retail_rate),
        "markup_percent": float(st.markup_percent),
        "markup_fixed": float(st.markup_fixed),
        "pricing_mode": st.pricing_mode,
        "auto_sync_hours": int(st.auto_sync_hours),
        "add_new_packs": bool(st.add_new_packs),
        "updated_at": st.updated_at.isoformat() if st.updated_at else None,
        "stats": _stats(db),
    }


@router.put("/settings")
def update_settings(
    payload: AluSettingsIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """💾 Навсозии танзимот (нархи харид, фурӯш, наценка, ҷадвал)."""
    data = payload.model_dump(exclude_none=True)
    if not data:
        raise HTTPException(status_code=400, detail="Ҳеҷ тағйирот дода нашуд")
    try:
        st = alu_sync.save_settings(db, data, admin_id=admin.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=500, detail=f"Нигоҳдорӣ ноком: {exc.__class__.__name__}"
        ) from exc
    return {
        "ok": True,
        "pricing_mode": st.pricing_mode,
        "auto_sync_hours": int(st.auto_sync_hours),
        "stats": _stats(db),
    }


# =====================================================================
# 🔄 СИНХРОНИЗАТСИЯ
# =====================================================================


async def _sync_in_background(admin_id: int) -> None:
    """Синхрони пасзамина: баъди ҷавоб низ иҷро мешавад (нархи nginx 60s)."""
    from app.database import SessionLocal

    try:
        with SessionLocal() as db:
            res = await alu_sync.sync_catalog(db, admin_id=admin_id, actor="admin")
        logger.info("alu sync (admin): %s", res)
    except Exception:  # noqa: BLE001
        logger.warning("alu sync (admin) ноком", exc_info=True)


@router.post("/sync")
async def run_sync(admin: User = Depends(require_admin)):
    """🔄 Синхрони дастӣ — ДАР ПАСЗАМИНА (маҳдудияти вақти nginx надорад).

    Ҷавоб ФАВРАН бармегардад; натиҷа дар `GET /status` → `last_sync`.
    БЕ пардохт: танҳо каталог. Аввалан база гузошта мешавад → нархи
    мавҷудаи шумо дар синхрони аввал ҒАЙР НАМЕШАВАД.
    """
    if not _alu_configured():
        raise HTTPException(status_code=400, detail="ALU API танзим нашудааст")
    if alu_sync.sync_running():
        return {
            "started": False,
            "error": "Синхрон аллакай иҷро дорад",
            "last_sync": alu_sync.LAST_SYNC,
        }
    task = asyncio.create_task(_sync_in_background(admin.id))
    _BG_TASKS.add(task)
    task.add_done_callback(_BG_TASKS.discard)
    return {
        "started": True,
        "message": "Синхрон оғоз ёфт — натиҷа дар «Вазъи ALU» пайдо мешавад",
        "last_sync": alu_sync.LAST_SYNC,
    }


@router.get("/status")
async def alu_status(db: Session = Depends(get_db)):
    """🩺 Вазъи пурраи интеграсия: калидҳо, webhook, IP, омор + синхрон."""
    blockers, warnings = alu_startup_check()
    return {
        "api_configured": _alu_configured(),
        "webhook_configured": alu_webhook_configured(),
        "webhook_url": alu_webhook_url(),
        "blockers": blockers,
        "warnings": warnings,
        "sync_running": alu_sync.sync_running(),
        "last_sync": alu_sync.LAST_SYNC,
        "stats": _stats(db),
    }


# =====================================================================
# 🧾 ФАРМОИШҲОИ ALU (хониш — бе пардохт)
# =====================================================================


@router.get("/orders")
async def alu_orders(limit: int = Query(20, ge=1, le=100)):
    """🧾 Охирин фармоишҳои ALU (зинда аз API) + омор аз рӯи статус."""
    if not _alu_configured():
        raise HTTPException(status_code=400, detail="ALU API танзим нашудааст")
    try:
        data = await _alu("GET", "/api/v.1/orders", timeout=30.0)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"ALU дастрас нест ({exc})") from exc
    raw = data.get("data") if isinstance(data.get("data"), list) else []
    summary: dict[str, int] = {}
    for it in raw:
        if isinstance(it, dict):
            key = str(it.get("status") or "unknown")
            summary[key] = summary.get(key, 0) + 1
    return {
        "total": len(raw),
        "summary": summary,
        "orders": raw[:limit],
    }
