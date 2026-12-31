from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import AuditLog, Game, GameSupplier, Product, User
from app.routers.provider_health import PrimarySupplierIn, game_supplier_sources, provider_overview, set_game_primary_supplier


def _game(slug: str = "free-fire") -> Game:
    return Game(
        slug=slug,
        name_tj="Free Fire",
        name_ru="Free Fire",
        name_en="Free Fire",
        name_uz="Free Fire",
        emoji="🎮",
        currency_tj="алмос",
        currency_ru="алмазы",
        currency_en="diamonds",
        currency_uz="olmos",
        requires_player_id=True,
        player_id_label_tj="Player ID",
        player_id_label_ru="Player ID",
        player_id_label_en="Player ID",
        player_id_label_uz="Player ID",
        is_active=True,
        sort_order=1,
        image_pad=0,
    )


def _product(game_id: int, provider: str, sku: str) -> Product:
    return Product(
        game_id=game_id,
        name_tj=sku,
        name_ru=sku,
        name_en=sku,
        name_uz=sku,
        price_tjs=1,
        amount=1,
        is_active=True,
        is_popular=False,
        sort_order=1,
        sku=sku,
        provider=provider,
    )


def test_provider_overview_normalises_legacy_alu_and_empty_fireloot(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'supplier.db'}")
    Base.metadata.create_all(engine, tables=[Game.__table__, Product.__table__, GameSupplier.__table__])
    with Session(engine) as db:
        game = _game()
        db.add(game)
        db.flush()
        db.add_all([_product(game.id, "", "fl-1"), _product(game.id, "aluu", "alu-1")])
        db.commit()

        result = provider_overview(db)

    suppliers = {row["id"]: row for row in result["suppliers"]}
    assert suppliers["fireloot"]["product_count"] == 1
    assert suppliers["alu"]["product_count"] == 1
    assert suppliers["fireloot"]["games"][0]["providers"] == ["fireloot", "alu"]
    assert result["games_without_supplier"] == []


def test_primary_supplier_can_be_changed_without_touching_products(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'supplier-primary.db'}")
    Base.metadata.create_all(engine, tables=[Game.__table__, Product.__table__, GameSupplier.__table__, User.__table__, AuditLog.__table__])
    with Session(engine) as db:
        game = _game("pubg")
        admin = User(full_name="Admin", is_admin=True)
        db.add_all([game, admin])
        db.flush()
        first = _product(game.id, "", "fl-1")
        second = _product(game.id, "toplane", "tl-1")
        db.add_all([first, second])
        db.commit()
        before = (first.price_tjs, first.sku, first.name_tj, second.price_tjs, second.sku)

        result = set_game_primary_supplier("pubg", PrimarySupplierIn(supplier_id="toplane", confirm=True), db, admin)
        db.expire_all()
        first_after = db.get(Product, first.id)
        second_after = db.get(Product, second.id)
        sources = game_supplier_sources("pubg", db)

    assert result["primary_provider"] == "toplane"
    assert sources["primary_provider"] == "toplane"
    assert [(row["provider"], row["priority"]) for row in sources["sources"]] == [("toplane", 1), ("fireloot", 2)]
    assert (first_after.price_tjs, first_after.sku, first_after.name_tj, second_after.price_tjs, second_after.sku) == before

