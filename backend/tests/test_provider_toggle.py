from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.database import Base
from app.models import AuditLog, Game, Order, Product, ProviderSetting, User
from app.routers.games import _catalog_products, list_games
from app.routers.provider_health import ProviderEnabledIn, provider_health, update_provider_enabled
from app.services.provider_state import provider_is_enabled


PROVIDERS = ("fireloot", "alu", "leakstudio", "toplane")


def _game(slug: str, name: str = "Game") -> Game:
    return Game(
        slug=slug,
        name_tj=name,
        name_ru=name,
        name_en=name,
        name_uz=name,
        emoji="🎮",
        currency_tj="алмос",
        is_active=True,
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
        provider=provider,
        sku=sku,
    )


def test_each_provider_setting_persists_after_new_session(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'provider-state.db'}")
    Base.metadata.create_all(engine, tables=[ProviderSetting.__table__, User.__table__, AuditLog.__table__])

    with Session(engine) as db:
        admin = User(full_name="Admin", is_admin=True)
        db.add(admin)
        db.flush()
        for provider in PROVIDERS:
            update_provider_enabled(provider, ProviderEnabledIn(enabled=False), db, admin)

    with Session(engine) as db:
        assert all(not provider_is_enabled(db, provider) for provider in PROVIDERS)

    with Session(engine) as db:
        admin = db.get(User, 1)
        for provider in PROVIDERS:
            update_provider_enabled(provider, ProviderEnabledIn(enabled=True), db, admin)
        assert all(provider_is_enabled(db, provider) for provider in PROVIDERS)


def test_disabled_provider_products_are_hidden_but_other_provider_remains(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'provider-catalog.db'}")
    Base.metadata.create_all(engine, tables=[Game.__table__, Product.__table__, ProviderSetting.__table__])

    with Session(engine) as db:
        game = _game("shared-game")
        db.add(game)
        db.flush()
        db.add_all([
            _product(game.id, "fireloot", "fl-1"),
            _product(game.id, "alu", "alu-1"),
        ])
        db.add(ProviderSetting(provider_id="fireloot", enabled=False))
        db.commit()
        visible = _catalog_products(game, game.slug, db)
        assert [item.sku for item in visible] == ["alu-1"]

        db.add(ProviderSetting(provider_id="alu", enabled=False))
        db.commit()
        db.info.pop("provider_enabled_cache", None)
        assert _catalog_products(game, game.slug, db) == []


def test_each_provider_toggle_hides_its_own_products(tmp_path):
    """Ҳар чор API бояд яксон ба каталоги муштарӣ таъсир расонад."""
    engine = create_engine(f"sqlite:///{tmp_path / 'all-providers-catalog.db'}")
    Base.metadata.create_all(engine, tables=[Game.__table__, Product.__table__, ProviderSetting.__table__])

    with Session(engine) as db:
        for index, provider in enumerate(PROVIDERS):
            game = _game(f"{provider}-game-{index}", provider)
            db.add(game)
            db.flush()
            db.add(_product(game.id, provider, f"{provider}-sku"))
        db.commit()

        for provider in PROVIDERS:
            db.add(ProviderSetting(provider_id=provider, enabled=False))
        db.commit()
        db.info.pop("provider_enabled_cache", None)

        for provider in PROVIDERS:
            game = db.scalar(select(Game).where(Game.slug == f"{provider}-game-{PROVIDERS.index(provider)}"))
            assert game is not None
            assert _catalog_products(game, game.slug, db) == []

        # Барқарорсозӣ ҳамон сабтро бармегардонад; маълумоти маҳсулот нест намешавад.
        row = db.scalar(select(ProviderSetting).where(ProviderSetting.provider_id == "toplane"))
        assert row is not None
        row.enabled = True
        db.commit()
        db.info.pop("provider_enabled_cache", None)
        game = db.scalar(select(Game).where(Game.slug == "toplane-game-3"))
        assert game is not None
        assert [product.sku for product in _catalog_products(game, game.slug, db)] == ["toplane-sku"]


def test_toggle_writes_audit_and_health_reports_saved_state(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'provider-audit.db'}")
    Base.metadata.create_all(engine, tables=[ProviderSetting.__table__, AuditLog.__table__, User.__table__])
    with Session(engine) as db:
        admin = User(full_name="Admin", is_admin=True)
        db.add(admin)
        db.flush()
        update_provider_enabled("toplane", ProviderEnabledIn(enabled=False), db, admin)
        logs = db.scalars(select(AuditLog).where(AuditLog.action == "provider_enabled_changed")).all()
        assert len(logs) == 1
        assert logs[0].entity_id == "toplane"
        health = provider_health(db)
        toplane = next(item for item in health["providers"] if item["id"] == "toplane")
        assert toplane["enabled"] is False


def test_fireloot_toggle_hides_and_restores_eight_games(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'fireloot-catalog.db'}")
    Base.metadata.create_all(
        engine,
        tables=[Game.__table__, Product.__table__, Order.__table__, ProviderSetting.__table__],
    )

    class Request:
        headers = {}

    class Response:
        headers: dict[str, str] = {}

    with Session(engine) as db:
        for index in range(8):
            game = _game(f"fireloot-{index}", f"FireLoot {index}")
            db.add(game)
            db.flush()
            db.add(_product(game.id, "fireloot", f"fl-{index}"))
        other = _game("other-api", "Other API")
        db.add(other)
        db.flush()
        db.add(_product(other.id, "alu", "alu-other"))
        db.add(ProviderSetting(provider_id="fireloot", enabled=False))
        db.commit()

        hidden = list_games(Request(), Response(), lang="tj", db=db, current_user=None)
        assert [game.slug for game in hidden] == ["other-api"]

        setting = db.scalar(select(ProviderSetting).where(ProviderSetting.provider_id == "fireloot"))
        setting.enabled = True
        db.commit()
        db.info.pop("provider_enabled_cache", None)
        restored = list_games(Request(), Response(), lang="tj", db=db, current_user=None)
        assert {game.slug for game in restored} == {*(f"fireloot-{i}" for i in range(8)), "other-api"}
