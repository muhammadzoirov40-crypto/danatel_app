"""Endpoint-ҳои танҳо барои санҷиш ва хондани Toplane B2B дар панели админ."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.security import require_admin
from app.services import toplane

router = APIRouter(
    prefix="/api/admin/toplane",
    tags=["admin-toplane"],
    dependencies=[Depends(require_admin)],
)


def _error(exc: toplane.ToplaneError) -> HTTPException:
    status = 429 if exc.code == "rate_limited" else 502
    if exc.code == "unauthorized":
        status = 502
    return HTTPException(status_code=status, detail={"code": exc.code, "message": exc.message})


def _ensure_configured() -> None:
    if not toplane.configured():
        raise HTTPException(status_code=503, detail="Toplane API танзим нашудааст")


@router.get("/me")
async def top_lane_me() -> dict:
    """Кабинет ва балансро мехонад; калиди махфӣ ба ҷавоб баргардонда намешавад."""
    _ensure_configured()
    try:
        data = await toplane.me()
        balance = await toplane.balance()
    except toplane.ToplaneError as exc:
        raise _error(exc) from exc
    # API метавонад id-и калидро баргардонад; мо онро ба браузер намефиристем.
    safe = dict(data)
    key = safe.get("key")
    if isinstance(key, dict):
        safe["key"] = {
            "name": key.get("name"),
            "webhookUrl": key.get("webhookUrl"),
            "configured": bool(key.get("id")),
        }
    return {"ok": True, "me": safe, "balance": balance}


@router.get("/catalog")
async def top_lane_catalog(
    q: str | None = Query(None, max_length=120),
    kind: str | None = Query(None, max_length=40),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> dict:
    """Каталоги Toplane-ро мехонад, бе илова кардани мол ба базаи Donatshop."""
    _ensure_configured()
    try:
        return await toplane.catalog(query=q, kind=kind, limit=limit, offset=offset)
    except toplane.ToplaneError as exc:
        raise _error(exc) from exc


@router.get("/catalog/{category_id}")
async def top_lane_category(category_id: str, stars: int | None = Query(None, ge=1, le=1000000)) -> dict:
    _ensure_configured()
    if not category_id or len(category_id) > 100:
        raise HTTPException(status_code=400, detail="category_id нодуруст аст")
    try:
        return await toplane.category(category_id, stars=stars)
    except toplane.ToplaneError as exc:
        raise _error(exc) from exc


@router.get("/prices")
async def top_lane_prices(ids: str = Query(..., min_length=1, max_length=2000)) -> dict:
    _ensure_configured()
    values = [item.strip() for item in ids.split(",") if item.strip()]
    if not values or len(values) > 50:
        raise HTTPException(status_code=400, detail="То 1 то 50 id иҷозат аст")
    try:
        return await toplane.prices(values)
    except toplane.ToplaneError as exc:
        raise _error(exc) from exc


@router.post("/sync")
async def top_lane_sync(db: Session = Depends(get_db)) -> dict:
    """Синхронизировать mapped категории Toplane с товарами Donatshop."""
    from app.services.toplane_sync import sync_catalog

    return await sync_catalog(db)
