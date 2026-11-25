"""Иҷрои файли SQL-и migration (idempotent). Истифода: python scripts/apply_migration.py"""
from __future__ import annotations

import sys
from pathlib import Path

from sqlalchemy import text

HERE = Path(__file__).resolve().parent.parent
# `python scripts/apply_migration.py` → app package низ ёфт шавад
sys.path.insert(0, str(HERE))

from app.database import SessionLocal  # noqa: E402


def main() -> None:
    files = sorted((HERE / "migrations").glob("*.sql"))
    if not files:
        print("No migrations found")
        return
    for path in files:
        sql = path.read_text(encoding="utf-8")
        # COMMENT lines must not become standalone SQL statements
        sql = "\n".join(
            line for line in sql.splitlines() if not line.lstrip().startswith("--")
        )
        with SessionLocal() as db:
            for statement in [s.strip() for s in sql.split(";") if s.strip()]:
                db.execute(text(statement))
            db.commit()
        print(f"applied: {path.name}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        print(f"migration failed: {exc}", file=sys.stderr)
        raise
