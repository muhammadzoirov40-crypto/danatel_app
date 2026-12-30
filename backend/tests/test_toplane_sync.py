from __future__ import annotations

import asyncio

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Game, Product
from app.services import toplane
from app.services.toplane_sync import sync_catalog


def _session() -> Session:
    engine = create_engine("sqlite:///:memory:", future=True)
    Base.metadata.create_all(bind=engine, tables=[Game.__table__, Product.__table__])
    return Session(engine)


def test_toplane_sync_is_idempotent_and_preserves_sale_price(monkeypatch):
    db = _session()
    db.add(Game(slug="free-fire", name_tj="Free Fire"))
    db.commit()

    async def fake_category(_category_id: str):
        return {"category": {"offers": [{"offerId": "coins_100", "title": "100 Coins", "priceTjs": "8.10"}]}}

    monkeypatch.setattr(toplane, "configured", lambda: True)
    monkeypatch.setattr(toplane, "GAME_CATEGORY_IDS", {"free-fire": "free-fire"})
    monkeypatch.setattr(toplane, "category", fake_category)

    first = asyncio.run(sync_catalog(db))
    product = db.scalar(select(Product).where(Product.sku == "free-fire|coins_100"))
    assert first["created"] == 1
    assert product is not None
    assert product.provider == "toplane"
    assert float(product.price_tjs) == 8.10

    product.price_tjs = 12.34
    db.commit()
    second = asyncio.run(sync_catalog(db))
    db.refresh(product)
    assert second["created"] == 0
    assert second["unchanged"] == 1
    assert float(product.price_tjs) == 12.34

    db.close()
