"""Пайваст ба PostgreSQL бо SQLAlchemy.

Агар PostgreSQL дастрас набошад → ба SQLite фолбэк мекунад,
то лоиҳа бе танзими иловагӣ ҳам кор кунад (барои санҷиш).
"""
from __future__ import annotations

import logging
import time

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

logger = logging.getLogger("db")

SQLITE_URL = "sqlite:///./danatel.db"

engine = None
_using_sqlite = False


def _make_sqlite_engine(url: str):
    """Engine барои SQLite.

    ВАЖЕМ: StaticPool-ро истифода НАМЕБАРЕМ. Барои SQLite-и файлӣ
    ҳар дархост бояд пайвасти худро дошта бошад, вагарна дар ҳамзамонӣ
    (await-и Telegram ҳангоми нигоҳ доштани сессия) пайваст вайрон мешавад
    → "bad parameter or other API misuse".
    """
    eng = create_engine(
        url,
        connect_args={"check_same_thread": False, "timeout": 30},
        future=True,
    )

    @event.listens_for(eng, "connect")
    def _set_pragmas(dbapi_conn, _record):  # noqa: ANN001
        cur = dbapi_conn.cursor()
        # WAL = хондан ва навиштан дар як вақт + эътимоднокӣ
        cur.execute("PRAGMA journal_mode=WAL")
        # Мунтазир шудан ҳангоми қулф ба ҷои хатогӣ
        cur.execute("PRAGMA busy_timeout=30000")
        cur.execute("PRAGMA synchronous=NORMAL")
        cur.close()

    return eng


def _build_engine():
    """Сохтани engine — аввал PostgreSQL, агар ноком → SQLite."""
    global _using_sqlite
    url = settings.DATABASE_URL

    if url.startswith("sqlite"):
        _using_sqlite = True
        return _make_sqlite_engine(url)

    try:
        eng = create_engine(url, pool_pre_ping=True, pool_size=10, max_overflow=20, future=True)
        with eng.connect():
            pass  # санҷиши пайваст
        logger.info("✅ Пайваст ба PostgreSQL: муваффақ")
        return eng
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "⚠️ PostgreSQL дастрас нест (%s)\n"
            "   → Фолбэк ба SQLite: %s",
            exc.__class__.__name__,
            SQLITE_URL,
        )
        _using_sqlite = True
        return _make_sqlite_engine(SQLITE_URL)


engine = _build_engine()

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


class Base(DeclarativeBase):
    """Синфҳои моделии ҳамаи ҷадвалҳо."""


def get_db():
    """Сессияи DB барои ҳар дархост."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Сохтани ҷадвалҳо (дар вақти оғоз)."""
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_missing_columns()
    _fix_serial_pk_tables()  # 🔧 «SERIAL»-и PG дар SQLite → PK ҳама NULL
    logger.info("Ҷадвалҳо тайёр (DB: %s)", "SQLite" if _using_sqlite else "PostgreSQL")


# =====================================================================
# 🔄 МИГРАТСИЯИ САБУК — илова кардани сутунҳои нав ба ҷадвалҳои кӯҳна
# =====================================================================
#
# `create_all` сутунҳои нав ба ҷадвали мавҷуда илова НАМЕКАРДААД.
# Ин функсия ҳангоми оғоз сутунҳои нопурраро меёбад ва илова мекунад,
# то лоиҳаи кӯҳна бе дастдодан нав шавад.
def _ensure_missing_columns() -> None:
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    # 1) Ҷадвалҳои нав (масалан: balance_transactions, revoked_tokens)
    #    ⚠️ uvicorn бо 2 worker ҳамзамон оғоз мешавад → ҳар ду як ҷадвалро
    #       сохтан мехоҳанд → яке «already exists» мегирад. Ин НАБОЯД
    #       оғози барномаро ноком созад (дар як лаҳза як бор retry мекунем).
    for attempt in (1, 2, 3):
        try:
            Base.metadata.create_all(bind=engine, checkfirst=True)
            break
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "⚠️ create_all (дафъаи %s, ҳамзамонӣ): %s",
                attempt,
                exc.__class__.__name__,
            )
            if attempt == 3:
                raise
            time.sleep(0.4)

    # 2) Сутунҳои нав дар ҷадвалҳои мавҷуда
    wanted: dict[str, list[str]] = {
        "users": [
            "phone",
            "password_hash",
            "balance",
            "token_version",
            # 🪙 Pers Coins + 🔗 даъват
            "coins",
            "referral_code",
            "referred_by_id",
            # 🎮 Бозии интихобшуда (саҳифаи Чарх)
            "favorite_game",
            # 📧 Email (коммити 961d092) — дар PostgreSQL-и сервер набуд
            #    → /api/auth/me = 500 ва site барои корбарони вурудшуда
            #    кор мекард. Ҳамин ҷо илова шуд + поён роҳи худкор ҳаст.
            "email",
            "email_verified",
        ],
        "orders": [
            "client_token",
            "payment_method",
            "user_id",
            "player_nickname",
            "receipt_file",
            "receipt_text",
            "receipt_at",
            "access_token",
            # 🔢 Миқдори зиёда → ҳисоби қисмҳои расида (09.12.2026)
            "parts_done",
        ],
        "penalty_rounds": ["outcome","miss_reason","aim_x","aim_y","ball_x","ball_y","keeper_x","keeper_y","save_prob","speed_level","idempotency_key"],
        "game_ids": ["nickname"],
        "games": ["image_pad", "markup_percent"],
        "products": ["markup_percent"],
    }

    #    ⚠️ ҲАР ALTER дар транзаксияи КУТОҲИ ХУД мешинад:
    #    калиди ACCESS EXCLUSIVE дар транзаксияи кушод нигоҳ доштан
    #    → inspector-и ҳамон хидмат (пайвасти дигар) беохири мунтазир
    #    мемонад → хидмат портро накушодад (хатогии 26.10.2026).
    for table, cols in wanted.items():
        if table not in existing_tables:
            continue
        have = {c["name"] for c in inspector.get_columns(table)}
        for col in cols:
            if col in have:
                continue
            ddl = _column_ddl(table, col)
            if ddl:
                _run_alter(table, col, ddl)

    # 🩺 ХУДКОР: ҳар сутуни моделе, ки дар ҷадвали мавҷуда нест.
    #    Рӯйхати боло (wanted) ягона роҳи илова кардани сутун НЕСТ:
    #    коммити 961d092 users.email-ро ба модель илова кард, вале ба
    #    ин рӯйхат — на. Натиҷа: /api/auth/me = 500 барои ҳамаи
    #    корбарони вурудшуда. Ин баст ҳамаи сутунҳои нороҳатро меёбад.
    #    Аввал ҳамаи муқоисаҳо → баъд ALTER-ҳо (калид дароз намемонад).
    missing: list[tuple[str, str, str]] = []
    fresh = inspect(engine)
    for table in Base.metadata.tables.values():
        if table.name not in existing_tables:
            continue
        have = {c["name"] for c in fresh.get_columns(table.name)}
        for col in table.columns:
            if col.name in have:
                continue
            ddl = _auto_column_ddl(table.name, col)
            if ddl:
                missing.append((table.name, col.name, ddl))

    for tname, cname, ddl in missing:
        _run_alter(tname, cname, ddl)


def _run_alter(table: str, col: str, ddl: str) -> None:
    """Як ALTER-и алоҳида дар транзаксияи кӯтоҳ (калидҳо фавран озод мешаванд)."""
    from sqlalchemy import text

    try:
        with engine.begin() as conn:
            conn.execute(text(ddl))
        logger.info("🔄 Миграция: илова шуд %s.%s", table, col)
    except Exception as exc:  # noqa: BLE001
        logger.error("❌ Миграция ноком %s.%s: %s", table, col, exc.__class__.__name__)


def _fix_serial_pk_tables() -> None:
    """🔧 Ислоҳи ҷадвалҳое, ки бо «SERIAL»-и PostgreSQL сохта шудаанд.

    SQLite синтаксиси `SERIAL`-ро намефаҳмад → сутуни PK **ҳамеша NULL**
    мемонад. Натиҷа: ORM сатрҳоро `None` мебинад, код фикр мекунад сатр
    вуҷуд надорад → INSERT → `UNIQUE constraint failed: …` дар ҳар login
    (2026-12-12: `user_traffic`, `game_ids`, `login_block_logs`).

    Танҳо ҳангоми зарари равшан кор мекунад: ҷадвали моделӣ бошад ва
    **ҳама** майдонҳои PK NULL бошанд. Маълумот нигоҳ дошта мешавад.
    Ҳеҷ гоҳ оғози барномаро ноком намесозад.
    """
    import re as _re

    from sqlalchemy import inspect as _inspect, text as _text

    try:
        with engine.connect() as cn:
            found = cn.execute(_text(
                "SELECT name, sql FROM sqlite_master "
                "WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            )).fetchall()
    except Exception:  # noqa: BLE001
        return

    insp = _inspect(engine)
    for name, sql in found:
        if not sql or not _re.search(r"\bSERIAL\b", str(sql), _re.I):
            continue
        if name not in Base.metadata.tables:  # танҳо онҳое, ки модел дорад
            continue
        try:
            pks = [c["name"] for c in insp.get_columns(name)
                   if c.get("primary_key")]
        except Exception:  # noqa: BLE001
            continue
        if not pks:
            continue
        pk = pks[0]
        try:
            with engine.connect() as cn:
                total, filled = cn.execute(_text(
                    f"SELECT COUNT(*), COUNT({pk}) FROM {name}"
                )).fetchone()
        except Exception:  # noqa: BLE001
            continue
        if not total or filled:  # PK пур аст → ҷадвал солим, дастназор
            continue

        logger.warning(
            "🔧 %s: PK `%s` ҳамаи %d сатр NULL (SERIAL-и PostgreSQL) → "
            "аз нав сохта мешавад", name, pk, total,
        )
        try:
            # ҲАМА дар як транзаксия: RENAME → CREATE (аз модел) → COPY → DROP.
            # SQLite DDL транзаксиялист → агар чизе ноком шавад, ҳама бармегардад
            # ва маълумот гум НАМЕШАВАД.
            from sqlalchemy.schema import CreateIndex, CreateTable

            cols = [c["name"] for c in insp.get_columns(name)]
            cols_no_pk = [c for c in cols if c != pk]
            tbl = Base.metadata.tables[name]
            create_sql = str(
                CreateTable(tbl).compile(dialect=engine.dialect)
            ).strip().rstrip(";")
            # ⚠️ `CreateTable` танҳо CONSTRAINT-ҳоро медиҳад — INDEX-ҳо
            #    (масалан `unique=True` → CREATE UNIQUE INDEX) алоҳида сохта
            #    мешаванд. Бе онҳо UNIQUE-и user_id гум мешавад.
            index_sqls = [
                str(CreateIndex(ix).compile(dialect=engine.dialect)).strip().rstrip(";")
                for ix in tbl.indexes
            ]
            old = f"{name}__serial_fix_old"

            with engine.begin() as cn:
                # аввал маълумотро мехонем (дар ҳамон транзаксия)
                rows = [tuple(r) for r in cn.execute(
                    _text(f'SELECT {", ".join(cols)} FROM "{name}"'))]
                cn.execute(_text(f'DROP TABLE IF EXISTS "{old}"'))
                cn.execute(_text(f'ALTER TABLE "{name}" RENAME TO "{old}"'))
                cn.execute(_text(create_sql))
                for idx_sql in index_sqls:
                    cn.execute(_text(idx_sql))
                # маълумотро мегузорем (бе PK — худаш пур мешавад)
                if rows and cols_no_pk:
                    ph = ", ".join(f":p{i}" for i in range(len(cols_no_pk)))
                    stmt = _text(
                        f'INSERT INTO "{name}" ({", ".join(cols_no_pk)}) '
                        f"VALUES ({ph})"
                    )
                    for row in rows:
                        data = dict(zip(cols, row))
                        cn.execute(stmt, {
                            f"p{i}": data[c]
                            for i, c in enumerate(cols_no_pk)
                        })
                cn.execute(_text(f'DROP TABLE IF EXISTS "{old}"'))

            logger.info("✅ %s аз нав сохта шуд (%d сатр нигаҳдорӣ шуд)",
                        name, len(rows))
        except Exception as exc:  # noqa: BLE001
            logger.error("❌ Ислоҳи %s ноком: %s", name, exc.__class__.__name__)


def _auto_column_ddl(table_name: str, col) -> str | None:  # noqa: ANN001
    """DDL-и иловакунии сутун аз худи модель (мутобиқ ба SQLite ва PostgreSQL)."""
    from sqlalchemy.schema import CreateColumn

    try:
        definition = str(CreateColumn(col).compile(dialect=engine.dialect))
    except Exception:  # noqa: BLE001
        return None
    return f"ALTER TABLE {table_name} ADD COLUMN {definition}"


def _column_ddl(table: str, col: str) -> str | None:
    """DDL-и иловаи сутун (мутобиқ ба SQLite ва PostgreSQL)."""
    rules = {
        ("users", "phone"): "ALTER TABLE users ADD COLUMN phone VARCHAR(32)",
        ("users", "password_hash"): "ALTER TABLE users ADD COLUMN password_hash VARCHAR(255)",
        ("users", "balance"): "ALTER TABLE users ADD COLUMN balance NUMERIC(14,2) NOT NULL DEFAULT 0",
        # 🔐 Насби токен (бекоркунии ҳамаи токенҳо ҳангоми ивазкунии парол)
        ("users", "token_version"): "ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0",
        # 🪙 Pers Coins + 🔗 даъват (UTM/реферал)
        # ⚠️ UNIQUE барои referral_code дар ин ҷо ГОЗОРИДА НАМЕШАВАД:
        #    SQLite/PG аз `ALTER TABLE ... ADD COLUMN ... UNIQUE` кор намегиранд.
        #    Ягонаӣ дар сатри код (`app/services/coins.py`) тафтиш мешавад.
        ("users", "coins"): "ALTER TABLE users ADD COLUMN coins INTEGER NOT NULL DEFAULT 0",
        ("users", "referral_code"): "ALTER TABLE users ADD COLUMN referral_code VARCHAR(12)",
        ("users", "referred_by_id"): "ALTER TABLE users ADD COLUMN referred_by_id INTEGER",
        # 🎮 Бозии интихобшудаи корбар (саҳифаи Чарх)
        ("users", "favorite_game"): "ALTER TABLE users ADD COLUMN favorite_game VARCHAR(64)",
        # 📧 Email — сабаби 500 дар /api/auth/me (26.10.2026)
    ("penalty_rounds", "idempotency_key"): "ALTER TABLE penalty_rounds ADD COLUMN idempotency_key VARCHAR(64)",
        ("users", "email"): "ALTER TABLE users ADD COLUMN email VARCHAR(255)",
        ("users", "email_verified"): "ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT 0",
        ("users", "avatar_url"): "ALTER TABLE users ADD COLUMN avatar_url VARCHAR(512)",
        ("orders", "client_token"): "ALTER TABLE orders ADD COLUMN client_token VARCHAR(64)",
        ("orders", "payment_method"): "ALTER TABLE orders ADD COLUMN payment_method VARCHAR(32) DEFAULT 'dc_wallet'",
        ("orders", "user_id"): "ALTER TABLE orders ADD COLUMN user_id INTEGER",
        ("orders", "receipt_file"): "ALTER TABLE orders ADD COLUMN receipt_file VARCHAR(512)",
        ("orders", "receipt_text"): "ALTER TABLE orders ADD COLUMN receipt_text VARCHAR(512)",
        ("orders", "receipt_at"): "ALTER TABLE orders ADD COLUMN receipt_at TIMESTAMP",
        # 🎫 Токени дастрасии мизоҷи бе вуруд (муҳофизат аз IDOR)
        ("orders", "access_token"): "ALTER TABLE orders ADD COLUMN access_token VARCHAR(64)",
        ("orders", "player_nickname"): "ALTER TABLE orders ADD COLUMN player_nickname VARCHAR(128)",
        # 🔢 Миқдори зиёда («N бор равонкун») — қисмҳои расида
        ("orders", "parts_done"): "ALTER TABLE orders ADD COLUMN parts_done INTEGER NOT NULL DEFAULT 0",
        ("game_ids", "nickname"): "ALTER TABLE game_ids ADD COLUMN nickname VARCHAR(64)",
        ("games", "image_pad"): "ALTER TABLE games ADD COLUMN image_pad INTEGER NOT NULL DEFAULT 0",
    }
    return rules.get((table, col))


def using_sqlite() -> bool:
    return _using_sqlite
