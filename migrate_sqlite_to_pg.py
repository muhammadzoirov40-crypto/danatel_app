# -*- coding: utf-8 -*-
"""Кучонидани маълумот аз SQLite (backend/danatel.db) ба PostgreSQL.

Иҷро:  cd danatel && backend/venv/Scripts/python.exe migrate_sqlite_to_pg.py
- Boolean-ҳои SQLite (0/1) → true/false
- Тартиби FK-ҳо риоя мешавад (аввал parents)
- Сутунҳои id танҳо агар дар ҳар ду ҷониб мавҷуд бошад
"""
import os
import sys
from datetime import date, datetime

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "backend"))
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "backend"))

from dotenv import load_dotenv

load_dotenv(".env")

from sqlalchemy import create_engine, inspect, text  # noqa: E402

from app.database import Base  # noqa: E402
import app.models  # noqa: F401,E402

PG_URL = os.environ["DATABASE_URL"]
SQ_URL = "sqlite:///./danatel.db"

pg = create_engine(PG_URL)
sq = create_engine(SQ_URL)

print("1) Сохтани ҷадвалҳо дар PostgreSQL ...")
Base.metadata.create_all(bind=pg, checkfirst=True)

sq_ins = inspect(sq)
pg_ins = inspect(pg)
sq_tables = set(sq_ins.get_table_names())
common = sorted(sq_tables & set(pg_ins.get_table_names()))

# --- Тартиби FK: аввал он ҷадвалҳое, ки ба касе вобаста НЕСТАНД ---
fk_map = {}
for t in common:
    # Номи ҷадвалҳои волид (на номи сутун!)
    fk_map[t] = {fk["referred_table"]
                 for fk in pg_ins.get_foreign_keys(t)
                 if fk["referred_table"] != t and fk["referred_table"] in common}

ordered, placed = [], set()
pending = set(common)
while pending:
    ready = [t for t in sorted(pending)
             if not (fk_map[t] & pending)]  # ҳамаи parents аллакай ҷой даранд
    if not ready:  # circle → боқимондаҳоро танҳо мегузорем
        ready = sorted(pending)
    for t in ready:
        ordered.append(t)
        placed.add(t)
        pending.discard(t)

print(f"   Тартиб: {ordered}")


def convert(value, pg_type, col_name):
    """Табдили қимат аз SQLite ба навъи PostgreSQL."""
    if value is None:
        return None
    tn = str(pg_type).lower()
    if "boolean" in tn or "bool" == tn:
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return bool(value)
        if isinstance(value, str):
            return value.strip().lower() in ("1", "true", "t", "yes", "y")
        return bool(value)
    if isinstance(value, str) and ("timestamp" in tn or "datetime" in tn or "date" in tn):
        s = value.strip()
        if not s:
            return None
        for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S",
                    "%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
            try:
                dt = datetime.strptime(s, fmt)
                return dt.date() if "date" in tn and "timestamp" not in tn else dt
            except ValueError:
                continue
        return value
    return value


total = 0
with sq.connect() as sqc, pg.connect() as pgc:
    for table in ordered:
        pg_cols = pg_ins.get_columns(table)
        pg_colnames = [c["name"] for c in pg_cols]
        type_by_col = {c["name"]: c["type"] for c in pg_cols}

        sq_cols = [c["name"] for c in sq_ins.get_columns(table)]
        # Фақат сутунҳое, ки дар ҳар ду ҷониб ҳастанд
        common_cols = [c for c in sq_cols if c in pg_colnames]
        if not common_cols:
            print(f"   {table}: сутунҳои муштарак нест — SKIP")
            continue

        rows = sqc.execute(text(f'SELECT * FROM "{table}"')).mappings().all()
        if not rows:
            print(f"   {table}: 0 (холӣ)")
            continue

        existing = pgc.execute(text(f'SELECT COUNT(*) FROM "{table}"')).scalar()
        if existing:
            print(f"   {table}: SKIP ({existing} мавҷуд дар PG)")
            continue

        col_list = ", ".join(f'"{c}"' for c in common_cols)
        placeholders = ", ".join(f":{c}" for c in common_cols)
        insert_sql = f'INSERT INTO "{table}" ({col_list}) VALUES ({placeholders})'

        inserted, failed = 0, 0
        for r in rows:
            params = {c: convert(r[c], type_by_col[c], c) for c in common_cols}
            # id-и холӣ → PG-ро мегузорад худаш (sequence)
            drop = [c for c, v in params.items() if v is None and c == "id"]
            for c in drop:
                del params[c]
            cols_used = [c for c in common_cols if c not in drop]
            if not cols_used:
                continue
            sql = (f'INSERT INTO "{table}" ('
                   + ", ".join(f'"{c}"' for c in cols_used)
                   + ") VALUES ("
                   + ", ".join(f":{c}" for c in cols_used) + ")")
            try:
                pgc.execute(text(sql), params)
                inserted += 1
            except Exception as e:  # noqa: BLE001
                failed += 1
                if failed <= 2:
                    print(f"   ⚠️ {table}: {type(e).__name__}: {str(e)[:180]}")
                pgc.rollback()
        if inserted:
            pgc.commit()
            total += inserted
        mark = "✅" if not failed else "⚠️"
        print(f"   {mark} {table}: {inserted} кучонида" +
              (f", {failed} хато" if failed else ""))

    # --- Синхрони sequences ---
    print("2) Синхрони sequences ...")
    for table in ordered:
        try:
            if "id" not in [c["name"] for c in pg_ins.get_columns(table)]:
                continue
            seq = pgc.execute(
                text("SELECT pg_get_serial_sequence(:t, 'id')"), {"t": table}
            ).scalar()
            if not seq:
                continue
            max_id = pgc.execute(text(f'SELECT MAX("id") FROM "{table}"')).scalar()
            pgc.execute(text("SELECT setval(:s, :v)"),
                        {"s": seq, "v": max_id if max_id else 1})
            pgc.commit()
        except Exception as e:  # noqa: BLE001
            pgc.rollback()
            print(f"   ⚠️ {table}: {str(e)[:120]}")

print(f"\n✅ ТАМОМ — {total} сатр кучонида шуд.")
