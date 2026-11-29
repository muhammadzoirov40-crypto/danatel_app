"""
🎁 РОУТЕРҲОИ БОНУСИ ПУР КАРДАНИ БАЛАНС.

  • Корбар:  GET /api/topup-bonus/tiers      — сатҳҳои фаъол (барои UI)
             GET /api/topup-bonus/preview     — ҳисоби бонус барои маблағ
             GET /api/topup-bonus/history     — таърихи бонусҳои худаш
  • Админ:   /api/admin/topup-bonus/*         — сатҳҳо, танзимот, омор,
             дафтари бонусҳо, боз гирифтан, фриз (require_admin)

⚠️ Маблағи бонус ҲЕҘ ГОҲ аз фронт қабул намешавад — сервер худаш
   тибқи сатҳҳои база ҳисоб мекунад.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import get_current_user, require_admin
from app.services import topup_bonus as svc
from app.services.topup_bonus import TopupBonusError

# =====================================================================
# 🌐 КОРБАР — /api/topup-bonus
# =====================================================================
router = APIRouter(prefix="/api/topup-bonus", tags=["topup-bonus"])


def _err(exc: TopupBonusError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=str(exc))


@router.get("/tiers")
def public_tiers(db: Session = Depends(get_db)):
    """Сатҳҳои фаъол + ҳолати умумии бонус (барои картти «Пур кардан»)."""
    settings = svc.get_settings(db)
    tiers = svc.list_tiers(db, active_only=True)
    return {
        "enabled": bool(settings.enabled),
        "calc_mode": settings.calc_mode or "highest",
        "tiers": [svc._tier_to_dict(t) for t in tiers],
        "quick_amounts": svc._parse_quick_amounts(
            getattr(settings, "quick_amounts", None)
        ),
    }


@router.get("/preview")
def preview(
    amount: float = Query(..., description="Маблағи пуркуни (sm)"),
    db: Session = Depends(get_db),
):
    """Пешниҳоди бонус барои як маблағ — сервер ҳисоб мекунад."""
    try:
        return svc.preview(db, amount)
    except TopupBonusError as exc:
        raise _err(exc) from exc


@router.get("/history")
def history(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Таърихи бонусҳои ТАНҲО ин корбар (сahифабандӣ)."""
    items, total = svc.user_history(db, user.id, limit=limit, offset=offset)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.get("/summary")
def summary(
    days: int | None = Query(
        None, ge=1, le=90, description="Танҳо рӯзи ҳамоёби tracker"
    ),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """📊 Ҷамъбад: 3-рӯзи пур кардан (Имрӯз / Дирӯз / 2 рӯз пеш).

    ТОЛУ approved top-upҳо ба рӯзи Душанбе агрегат мекунанд.
    Агар `days` дода нашавад → аз танзими админ (`summary_days`, default=3).
    """
    try:
        data = svc.summary(db, user.id, days=days)
    except TopupBonusError as exc:
        raise _err(exc) from exc
    return data


# =====================================================================
# 🛠️ АДМИН — /api/admin/topup-bonus (танҳо админ)
# =====================================================================
admin_router = APIRouter(
    prefix="/api/admin/topup-bonus",
    tags=["admin-topup-bonus"],
    dependencies=[Depends(require_admin)],
)

_MAX_TIERS = 10


# ---------- Сатҳҳо ----------
@admin_router.get("/tiers")
def admin_tiers(db: Session = Depends(get_db)):
    return [svc._tier_to_dict(t) for t in svc.list_tiers(db)]


@admin_router.post("/tiers", status_code=201)
def admin_create_tier(payload: dict, db: Session = Depends(get_db)):
    total = len(svc.list_tiers(db))
    if total >= _MAX_TIERS:
        raise HTTPException(
            status_code=422, detail=f"Ҳадди ақал {_MAX_TIERS} сатҳ"
        )
    try:
        tier = svc.create_tier(
            db,
            min_amount=payload.get("min_amount"),
            bonus_amount=payload.get("bonus_amount"),
            is_active=payload.get("is_active", True),
            sort_order=payload.get("sort_order", 0),
        )
    except TopupBonusError as exc:
        raise _err(exc) from exc
    return svc._tier_to_dict(tier)


@admin_router.patch("/tiers/{tier_id}")
def admin_update_tier(tier_id: int, payload: dict, db: Session = Depends(get_db)):
    try:
        tier = svc.update_tier(db, tier_id, payload)
    except TopupBonusError as exc:
        raise _err(exc) from exc
    return svc._tier_to_dict(tier)


@admin_router.delete("/tiers/{tier_id}")
def admin_delete_tier(tier_id: int, db: Session = Depends(get_db)):
    try:
        svc.delete_tier(db, tier_id)
    except TopupBonusError as exc:
        raise _err(exc) from exc
    return {"detail": "Сатҳ ҳузф шуд"}


# ---------- Танзимот ----------
@admin_router.get("/settings")
def admin_settings(db: Session = Depends(get_db)):
    return svc._settings_to_dict(svc.get_settings(db))


@admin_router.patch("/settings")
def admin_update_settings(payload: dict, db: Session = Depends(get_db)):
    try:
        row = svc.update_settings(db, payload)
    except TopupBonusError as exc:
        raise _err(exc) from exc
    return svc._settings_to_dict(row)


# ---------- Омор + дафтар ----------
@admin_router.get("/stats")
def admin_stats(db: Session = Depends(get_db)):
    return svc.stats(db)


@admin_router.get("/grants")
def admin_grants(
    limit: int = Query(30, ge=1, le=100),
    offset: int = Query(0, ge=0),
    user_id: int | None = Query(None),
    db: Session = Depends(get_db),
):
    items, total = svc.admin_grants(
        db, limit=limit, offset=offset, user_id=user_id
    )
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@admin_router.post("/grants/{grant_id}/reverse")
def admin_reverse(grant_id: int, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    try:
        grant = svc.reverse_grant_manually(db, grant_id, admin_id=admin.id)
    except TopupBonusError as exc:
        raise _err(exc) from exc
    return svc._grant_out(grant)


# ---------- Фриз / омори корбар ----------
@admin_router.post("/freeze/{user_id}")
def admin_freeze(user_id: int, db: Session = Depends(get_db)):
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд")
    row = svc.set_freeze(db, user_id, frozen=True)
    return {"user_id": row.user_id, "frozen": bool(row.frozen)}


@admin_router.delete("/freeze/{user_id}")
def admin_unfreeze(user_id: int, db: Session = Depends(get_db)):
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд")
    row = svc.set_freeze(db, user_id, frozen=False)
    return {"user_id": row.user_id, "frozen": bool(row.frozen)}


@admin_router.get("/freeze/{user_id}")
def admin_freeze_state(user_id: int, db: Session = Depends(get_db)):
    from app.models import TopupBonusFreeze

    row = db.get(TopupBonusFreeze, user_id)
    return {"user_id": user_id, "frozen": bool(row and row.frozen)}


@admin_router.get("/user-total/{user_id}")
def admin_user_total(user_id: int, db: Session = Depends(get_db)):
    """Ҷамъи бонусҳои гирифтаи корбар (барои корти «Корбарон»)."""
    return {
        "user_id": user_id,
        "total_bonus": svc.user_total_bonus(db, user_id),
    }
