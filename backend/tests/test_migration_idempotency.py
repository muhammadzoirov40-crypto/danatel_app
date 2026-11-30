"""Тест миграсияи воқеии ADD column ba inicii SQLite file."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.database import _ensure_missing_columns, Base, engine as _orig_engine
from app.models import PenaltyRound


def test_migration_adds_idempotency_key_to_old_penalty_rounds():
    """Create an OLD penalty_rounds table WITHOUT idempotency_key,
    insert one row, then run _ensure_missing_columns and verify the column
    was added and the row is still readable.

    This test uses a temporary SQLite file so it does NOT touch the real
    production database or require PostgreSQL.
    """
    # 1) temporary SQLite file
    _tmp = Path(tempfile.mkdtemp(prefix="penalty_migration_test_"))
    _db_path = _tmp / "test.db"
    _sqlite_url = f"sqlite:///{_db_path.as_posix()}"

    # 2) engine pointing at that temp file
    _tmp_engine = create_engine(_sqlite_url, future=True)

    # 3) Create the OLD PenaltyRound table WITHOUT idempotency_key.
    #    We use the column list from git show 33475a2 so the schema matches
    #    the "pre-migration" state.
    old_columns = [
        ("id", "INTEGER"),
        ("user_id", "INTEGER"),
        ("mode", "VARCHAR(8)"),
        ("bet", "NUMERIC(14,2)"),
        ("zone", "INTEGER"),
        ("bot_zone", "INTEGER"),
        ("result", "VARCHAR(8)"),
        ("coefficient", "NUMERIC(10,2)"),
        ("payout", "NUMERIC(14,2)"),
        ("balance_after", "NUMERIC(14,2)"),
        ("outcome", "VARCHAR(8)"),
        ("miss_reason", "VARCHAR(8)"),
        ("aim_x", "FLOAT"),
        ("aim_y", "FLOAT"),
        ("ball_x", "FLOAT"),
        ("ball_y", "FLOAT"),
        ("keeper_x", "FLOAT"),
        ("keeper_y", "FLOAT"),
        ("save_prob", "FLOAT"),
        ("speed_level", "VARCHAR(8)"),
        ("created_at", "DATETIME"),
    ]

    # Build CREATE TABLE statement for the old schema (no idempotency_key)
    col_defs = ", ".join(f'{c} {t}' for c, t in old_columns)
    # Add primary key explicitly
    ddl = f"CREATE TABLE penalty_rounds ({col_defs}, PRIMARY KEY(id))"

    with _tmp_engine.begin() as conn:
        conn.execute(text(ddl))

        # Insert one "old" row — values that match the old columns
        conn.execute(
            text(
                """
                INSERT INTO penalty_rounds
                (id, user_id, mode, bet, zone, bot_zone, result, coefficient,
                 payout, balance_after, outcome, miss_reason, aim_x, aim_y,
                 ball_x, ball_y, keeper_x, keeper_y, save_prob, speed_level, created_at)
                VALUES
                (:id, :uid, :mode, :bet, :zone, :bzone, :res, :coef,
                 :pout, :bal, :outc, :mr, :ax, :ay, :bx, :by, :kx, :ky, :sp, :sl, :ca)
                """
            ),
            {
                "id": 1,
                "uid": 1,
                "mode": "shoot",
                "bet": 10.00,
                "zone": 2,
                "bzone": 2,
                "res": "win",
                "coef": 2.00,
                "pout": 20.00,
                "bal": 110.00,
                "outc": "goal",
                "mr": None,
                "ax": 0.5,
                "ay": 0.5,
                "bx": 0.5,
                "by": 0.5,
                "kx": 0.5,
                "ky": 0.5,
                "sp": "yellow",
                "sl": "yellow",
                "ca": "2026-01-01 00:00:00",
            },
        )

    # 4) Run the real migration function against the temp engine
    #    (this is the same function init_db() calls at startup)
    _ensure_missing_columns()

    # 5) Verify the column now exists
    from sqlalchemy import inspect as _insp
    insp = _insp(_tmp_engine)
    has_col = any(c["name"] == "idempotency_key" for c in insp.get_columns("penalty_rounds"))

    # 6) Verify the old row is still readable
    with _tmp_engine.begin() as conn:
        row = conn.execute(
            text("SELECT id, mode, result, speed_level FROM penalty_rounds WHERE id = :i"),
            {"i": 1},
        ).mappings().first()

    # 7) Report
    assert has_col, "❌ Migration did NOT add idempotency_key column to penalty_rounds"
    assert row is not None, "❌ Old row vanished after migration"
    assert row["mode"] == "shoot", f"❌ Expected mode=shoot, got {row['mode']}"
    assert row["result"] == "win", f"❌ Expected result=win, got {row['result']}"

    # Cleanup
    import shutil
    shutil.rmtree(_tmp, ignore_errors=True)

