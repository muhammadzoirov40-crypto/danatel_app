"""РОУТЕРҲОИ ХАТОГҲОИ КЛИЕНТ (лог тавамта ба backend-и боргирӣ).

  • POST /api/errors — хатоги клиент (бо path/method/status/message)
    → дар `audit_logs` (action="client_error") лог мекунад.

⚠️ Ин endpoint фаъол бе token нест (барои аноним корбар ҳам) — фаъол
   шумо бо status + message қабул мекунад, technical-и дарак (stack trace)
   фаъол намешавад (xss/и cookie-фрийз-ҳо бе кор кардан).
"""
from __future__ import annotations

import json as _json

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuditLog

router = APIRouter(prefix="/api/errors", tags=["errors"])


class ClientErrorIn(BaseModel):
    """Хатогӣи клиент — маълумоти боргирӣ/танзим."""

    path: str = "/api/games"
    method: str = "GET"
    status: int = 0
    message: str = ""


@router.post("")
def client_error(payload: ClientErrorIn, db: Session = Depends(get_db)) -> dict:
    """Хатоги клиент → лог дар `audit_logs` (бо status + message)."""
    try:
        db.add(
            AuditLog(
                action="client_error",
                entity="client",
                entity_id=(payload.path or "")[:64],
                details=_json.dumps(
                    {
                        "path": payload.path,
                        "method": payload.method,
                        "status": payload.status,
                        "message": (payload.message or "")[:300],
                    },
                    default=str,
                ),
            )
        )
        db.commit()
    except Exception:  # noqa: BLE001 — хатоги логговор шумо бекор мекунад
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
    return {"ok": True}
