"""Як бор барои ба база ворид кардани маҳсулоти мавҷудаи Toplane.

Ин скрипт калидро аз ``backend/.env`` мехонад ва танҳо категорияҳоеро ҳамоҳанг
мекунад, ки бозии мувофиқашон аллакай дар база ҳаст. Нархҳои фурӯши маҳсулоти
мавҷуда тағйир намеёбанд.
"""
from __future__ import annotations

import asyncio
import json

from app.database import SessionLocal
from app.services.toplane_sync import sync_catalog


async def main() -> None:
    with SessionLocal() as db:
        result = await sync_catalog(db)
    print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    asyncio.run(main())
