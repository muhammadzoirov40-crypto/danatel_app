"""Санҷиши ҷудо будани каталоги Free Fire ва нусхаи B2B."""
from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select
from types import SimpleNamespace

from app.database import SessionLocal
from app.models import Game, Product
from app.services.provider_catalog import provider_labels


def test_provider_labels_are_stable_and_normalised():
    products = [
        SimpleNamespace(provider="toplane"),
        SimpleNamespace(provider="aluu"),
        SimpleNamespace(provider=""),
        SimpleNamespace(provider="fire-loot"),
    ]
    assert provider_labels(products) == ["FireLoot", "ALU", "Toplane B2B"]


def test_free_fire_and_b2b_are_separate_catalogs(client: TestClient):
    db = SessionLocal()
    game = db.scalar(select(Game).where(Game.slug == "free-fire"))
    assert game is not None
    probe = Product(
        game_id=game.id,
        name_tj="B2B test offer",
        name_ru="B2B test offer",
        name_en="B2B test offer",
        name_uz="B2B test offer",
        price_tjs=9.99,
        cost_tjs=8.99,
        amount=100,
        is_active=True,
        region="free-fire",
        sku="test-b2b|100",
        provider="toplane",
    )
    db.add(probe)
    db.commit()
    try:
        entries = client.get("/api/games?lang=tj").json()
        firelot = next(item for item in entries if item["slug"] == "free-fire")
        b2b = next(item for item in entries if item["slug"] == "free-fire-b2b")
        assert firelot["catalog_label"] == "Firelot"
        assert b2b["catalog_label"] == "B2B"
        assert firelot["image_url"] == b2b["image_url"]
        assert b2b["products_count"] == 1
        assert float(b2b["min_price_tjs"]) == 9.99

        firelot_detail = client.get("/api/games/free-fire?lang=tj")
        b2b_detail = client.get("/api/games/free-fire-b2b?lang=tj")
        assert firelot_detail.status_code == 200
        assert b2b_detail.status_code == 200
        assert all(p["provider"] != "toplane" for p in firelot_detail.json()["products"])
        assert [p["id"] for p in b2b_detail.json()["products"]] == [probe.id]
        assert b2b_detail.json()["slug"] == "free-fire-b2b"
        assert b2b_detail.json()["catalog_label"] == "B2B"
    finally:
        db.delete(probe)
        db.commit()
        db.close()
