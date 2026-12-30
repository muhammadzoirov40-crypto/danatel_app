"""Ҳолати танзимоти провайдерҳо барои панели админ.

Ин endpoint танҳо конфигуратсияи маҳаллиро мехонад ва ба ягон API-и воқеӣ
дархост намефиристад. Аз ин рӯ онро метавон дар dev/test бе таъсири пулӣ истифода бурд.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends

from app.config import settings
from app.security import require_admin
from app.time import utcnow

router = APIRouter(
    prefix="/api/admin/providers",
    tags=["admin-provider-health"],
    dependencies=[Depends(require_admin)],
)


def _provider(
    provider_id: str,
    name: str,
    *,
    configured: bool,
    enabled: bool,
    reason: str | None = None,
) -> dict[str, object]:
    result: dict[str, object] = {
        "id": provider_id,
        "name": name,
        "configured": configured,
        "enabled": enabled,
        # Ин endpoint probe-и шабакавиро иҷро намекунад.
        "probe": "not_run",
    }
    if reason:
        result["reason"] = reason
    return result


@router.get("/health")
def provider_health() -> dict[str, object]:
    """Намоиши ҳолати бехатари конфигуратсияи провайдерҳо.

    Калидҳо ё ҷавоби API баргардонда намешаванд. Барои probe-и воқеӣ
    бояд алоҳида иҷозат ва муҳити санҷишӣ дода шавад.
    """
    fireloot_configured = bool(
        (settings.FIRELOOT_API_URL or "").strip()
        and (settings.FIRELOOT_API_KEY or "").strip()
    )
    alu_configured = bool((settings.ALU_API_KEY or "").strip())
    leakstudio_configured = bool((settings.LEAKSTUDIO_API_KEY or "").strip())
    toplane_configured = bool(
        (settings.TOPLANE_API_URL or "").strip() and (settings.TOPLANE_API_KEY or "").strip()
    )
    dc_configured = bool(
        (settings.PAYDC_ENABLED and (settings.PAYDC_ACCOUNT or "").strip())
        or ((settings.DC_MERCHANT_ID or "").strip() and (settings.DC_SECRET_KEY or "").strip())
    )

    return {
        "checked_at": utcnow().isoformat() + "Z",
        "mode": "configuration_only",
        "providers": [
            _provider(
                "fireloot",
                "FireLoot",
                configured=fireloot_configured,
                enabled=not settings.DISABLE_DELIVERY,
                reason=None if fireloot_configured else "FIRELOOT_API_KEY танзим нашудааст",
            ),
            _provider(
                "alu",
                "ALU",
                configured=alu_configured,
                enabled=not settings.DISABLE_ALU_SYNC,
                reason=None if alu_configured else "ALU_API_KEY танзим нашудааст",
            ),
            _provider(
                "leakstudio",
                "Leak Studio",
                configured=leakstudio_configured,
                enabled=not settings.DISABLE_DELIVERY,
                reason=None if leakstudio_configured else "LEAKSTUDIO_API_KEY танзим нашудааст",
            ),
            _provider(
                "toplane",
                "Toplane B2B",
                configured=toplane_configured,
                enabled=not settings.DISABLE_DELIVERY,
                reason=None if toplane_configured else "TOPLANE_API_KEY танзим нашудааст",
            ),
            _provider(
                "dc_wallet",
                "DC Wallet",
                configured=dc_configured,
                enabled=bool(settings.PAYDC_ENABLED),
                reason=None if dc_configured else "танзимоти DC Wallet нопурра аст",
            ),
        ],
    }
