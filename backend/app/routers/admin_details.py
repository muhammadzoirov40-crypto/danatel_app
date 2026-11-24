"""🕵️ Тафсилоти корбар / маҳсулот ва логҳои амният — ТАНҲО БАРОИ АДМИН.

Ҳамаи рӯйхатҳо саҳифабандӣ мешаванд ва бо `select`/`join` як дафъа
гирифта мешаванд (бе N+1). Маълумоти ҳассос (IP, телефони пурра)
ҳеҷ гоҳ баргардонида намешавад.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Game, LoginBlockLog, Order, Product, User, UserTraffic
from app.schemas import (
    LoginBlockOut,
    ProductBuyerOut,
    ProductBuyersOut,
    TrafficOut,
    UserDetailsOut,
    UserPurchaseOut,
)
from app.security import require_admin
from app.services.privacy import mask_phone

router = APIRouter(
    prefix="/api/admin",
    tags=["admin-details"],
    dependencies=[Depends(require_admin)],
)

_MAX_LIMIT = 100


def _page(limit: int, offset: int) -> tuple[int, int]:
    return max(1, min(limit, _MAX_LIMIT)), max(0, offset)


@router.get("/users/{user_id}/details", response_model=UserDetailsOut)
def user_details(
    user_id: int,
    limit: int = Query(default=20, ge=1, le=_MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> UserDetailsOut:
    """Корти кушодашудаи корбар: омор + манбаъ + харидҳо (саҳифабандӣ)."""
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="Корбар ёфт нашуд")

    limit, offset = _page(limit, offset)
    total = int(
        db.scalar(select(func.count(Order.id)).where(Order.user_id == user_id)) or 0
    )
    total_sum = db.scalar(
        select(func.coalesce(func.sum(Order.amount_tjs), 0)).where(
            Order.user_id == user_id
        )
    )

    # Як запрос бо ду join — бе N+1 барои номи бозӣ/маҳсулот
    rows = db.execute(
        select(Order, Product.name_tj, Game.name_tj)
        .join(Product, Product.id == Order.product_id)
        .join(Game, Game.id == Order.game_id)
        .where(Order.user_id == user_id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    purchases = [
        UserPurchaseOut(
            id=order.id,
            product_name=f"{game_name} · {product_name}".strip(" ·"),
            game_name=game_name,
            price_tjs=order.amount_tjs,
            created_at=order.created_at,
            status=order.status,
        )
        for order, product_name, game_name in rows
    ]

    traffic_row = db.scalar(
        select(UserTraffic).where(UserTraffic.user_id == user_id)
    )
    return UserDetailsOut(
        total_sum_tjs=total_sum or 0,
        purchases_total=total,
        purchases=purchases,
        traffic=TrafficOut.model_validate(traffic_row) if traffic_row else None,
    )


@router.get("/products/{product_id}/buyers", response_model=ProductBuyersOut)
def product_buyers(
    product_id: int,
    limit: int = Query(default=20, ge=1, le=_MAX_LIMIT),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> ProductBuyersOut:
    """Ки ин маҳсулотро харид кардааст (телефон пинҳон, саҳифабандӣ)."""
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Маҳсулот ёфт нашуд")

    limit, offset = _page(limit, offset)
    total = int(
        db.scalar(
            select(func.count(Order.id)).where(Order.product_id == product_id)
        )
        or 0
    )
    rows = db.execute(
        select(Order, User)
        .outerjoin(User, User.id == Order.user_id)
        .where(Order.product_id == product_id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    buyers: list[ProductBuyerOut] = []
    for order, user in rows:
        buyers.append(
            ProductBuyerOut(
                user_id=order.user_id or 0,
                name=(user.full_name or user.username if user else "") or "Меҳмон",
                phone_masked=mask_phone(user.phone) if user and user.phone else "—",
                phone=user.phone if user else None,
                created_at=order.created_at,
                price_tjs=order.amount_tjs,
                status=order.status,
            )
        )
    return ProductBuyersOut(buyers_total=total, buyers=buyers)


@router.get("/security/login-blocks", response_model=list[LoginBlockOut])
def login_blocks(
    limit: int = Query(default=30, ge=1, le=_MAX_LIMIT),
    db: Session = Depends(get_db),
) -> list[LoginBlockOut]:
    """Кӯшишҳои басташуда (барои панели админ)."""
    limit, _ = _page(limit, 0)
    rows = db.scalars(
        select(LoginBlockLog)
        .order_by(LoginBlockLog.created_at.desc(), LoginBlockLog.id.desc())
        .limit(limit)
    ).all()
    return [LoginBlockOut.model_validate(row) for row in rows]
