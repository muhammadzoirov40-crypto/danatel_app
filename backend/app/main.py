"""Оғози FastAPI барои лоиҳаи danatel."""
from __future__ import annotations

import asyncio
import hmac
import logging
import os

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import SessionLocal, init_db
from app.models import User
from app.routers import (
    admin,
    admin_details,
    admin_extra,
    apk,
    auth,
    bonus,
    coins,
    duel,
    errors,
    game_ids,
    games,
    lookup,
    orders,
    penalty,
    pricing,
    reviews,
    topups,
    topup_bonus,
    user_prices,
    webhook,
    ws,
)
from app.security import get_current_user_optional, require_admin

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("danatel")

# ========================== Роҳи React build ==========================
# Муштарак барои SPA fallback ва Mount("/")
_dist = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "frontend", "dist"
)
if not os.path.isdir(_dist):
    _dist = ""

app = FastAPI(
    title="danatel.tj — Донати бозиҳо",
    description="Сайти фурӯши кредитҳои бозӣ (FastAPI + React + PostgreSQL)",
    version="1.0.0",
    # 📄 Дар production хомӯш (ENABLE_DOCS=false) → бе ифшои схемаи API
    docs_url="/api/docs" if settings.ENABLE_DOCS else None,
    openapi_url="/api/openapi.json" if settings.ENABLE_DOCS else None,
    redoc_url="/api/redoc" if settings.ENABLE_DOCS else None,
)

# ========================== CORS ==========================
_origins = [
    settings.FRONTEND_URL,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://danatel.tj",
    "https://www.danatel.tj",
    # 🔍 Эмуляторҳо/превьюерҳои дастгоҳ (iframe бо sandbox БЕ allow-same-origin)
    # → opaque origin бо номи «null» → бе ин саҳифа дар онҳо дар splash мемонад.
    # Амният: auth танҳо Bearer-токен (cookie нест) → «null» чизи шахсиро намегирад.
    "null",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in _origins if o],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    # 🔓 Браузер бояд сонияҳои блокро аз header хонад (JSON- низ ҳаст)
    expose_headers=["Retry-After", "X-Remaining-Attempts"],
)


# ========================== 🛡️ Сарлавияҳои амниятӣ ==========================
@app.middleware("http")
async def security_headers(request, call_next):
    """Сарлавияҳои бехатарии браузер (ба CORS таъсир намерасонад)."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    return response


# ========================== 🔐 Ҳифзи Swagger / OpenAPI ==========================
_DOCS_PATHS = ("/api/docs", "/api/redoc", "/api/openapi.json")


def _is_admin_credential(token: str) -> bool:
    """Оё ин токен = Bearer-токени админ? (JWT-и асосӣ ё `DOCS_TOKEN`)"""
    if not token:
        return False
    shared = settings.DOCS_TOKEN or ""
    if shared and hmac.compare_digest(token, shared):
        return True
    cred = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    db = SessionLocal()
    try:
        user = get_current_user_optional(cred, db)
        return user is not None and user.is_admin
    finally:
        db.close()


def _docs_denied_reason(request: Request) -> str | None:
    """
    Ҳуқуқи дидани docs. `None` = иҷозат, вагарна сабаб (барои 403/404).

    `DOCS_ACCESS` (пешфарз: `admin`):
      - `off`    → ҳамеша 404 (ҳатто агар ENABLE_DOCS=true бошад)
      - `public` → барои ҳама
      - `admin`  → дар dev/test кушода; дар production танҳо админ:
                   ① `?docs_token=<DOCS_TOKEN ё JWT-и админ>` (браузер →
                      cookie мегузорад → openapi.json ҳам кор мекунад),
                   ② `Authorization: Bearer <JWT-и админ>`,
                   ③ cookie-и қаблан гузошташудаи `docs_token`.
    """
    if not settings.ENABLE_DOCS:
        return "disabled"
    mode = (settings.DOCS_ACCESS or "admin").strip().lower()
    if mode == "off":
        return "off"
    if mode == "public":
        return None
    if settings.ENVIRONMENT != "production":
        return None  # dev/test — ҳамчун «dev role»
    # production → танҳо админ
    if _is_admin_credential(request.query_params.get("docs_token") or ""):
        return None
    if _is_admin_credential(request.cookies.get("docs_token") or ""):
        return None
    auth = request.headers.get("Authorization") or ""
    if auth[:7].lower() == "bearer " and _is_admin_credential(auth[7:].strip()):
        return None
    return "admin_only"


@app.middleware("http")
async def docs_guard(request: Request, call_next):
    """🔒 /api/docs + /api/openapi.json: танҳо админ дар production (пешфарз)."""
    path = request.url.path
    if path in _DOCS_PATHS:
        reason = _docs_denied_reason(request)
        if reason in ("disabled", "off"):
            # docs ғайрифаъол → мисли ноҷавобдиҳӣ
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        if reason:
            return JSONResponse(
                {"detail": "Дидани docs танҳо барои админ (DOCS_ACCESS=admin)"},
                status_code=403,
            )
        response = await call_next(request)
        # 🍪 `?docs_token=` барои браузер → cookie барои openapi.json-и навбатӣ
        tok = request.query_params.get("docs_token") or ""
        if tok and _is_admin_credential(tok):
            response.set_cookie(
                "docs_token",
                tok,
                httponly=True,
                samesite="lax",
                max_age=3600,
                secure=settings.ENVIRONMENT == "production",
            )
        return response
    return await call_next(request)


# ========================== Роутерҳо ==========================
app.include_router(auth.router)
app.include_router(game_ids.router)
app.include_router(games.router)
app.include_router(orders.router)
app.include_router(webhook.router)
app.include_router(lookup.router)
app.include_router(admin.router)
app.include_router(admin_details.router)
app.include_router(admin_extra.router)
app.include_router(user_prices.router)
app.include_router(apk.router)
app.include_router(pricing.router)
app.include_router(reviews.router)
app.include_router(bonus.router)
app.include_router(bonus.admin_router)
app.include_router(bonus.admin_settings_router)
app.include_router(coins.router)
app.include_router(penalty.router)
app.include_router(penalty.admin_router)
app.include_router(duel.router)
app.include_router(topups.router)
app.include_router(topup_bonus.router)
app.include_router(topup_bonus.admin_router)
app.include_router(errors.router)
app.include_router(ws.router)


# ========================== Роутҳои умумӣ ==========================
@app.get("/api/health")
def health():
    return {"ok": True, "service": "danatel-api", "version": "1.0.0"}


# ========================== 🧾 Расмҳои чеки пардохт ==========================
# Бо _RECEIPT_DIR дар orders.py бояд якхела бошад (backend/uploads/receipts).
_RECEIPTS = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "uploads",
    "receipts",
)


@app.get("/uploads/receipts/{name}", include_in_schema=False)
async def receipt_image(
    name: str,
    admin: User = Depends(require_admin),  # noqa: ARG001 — танҳо админ
):
    """Нишон додани расми чеки пардохт.

    🛑 Танҳо барои АДМИН: дар расм маълумоти корти шахсӣ (рақам, ном)
    мавҷуд аст → бе токени админ кушода намешавад.
    """
    from fastapi import HTTPException

    # Танҳо номи оддӣ (бе ../) — амният
    safe = os.path.basename(name)
    path = os.path.join(_RECEIPTS, safe)
    if not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="Расм ёфт нашуд")
    return FileResponse(path, headers={"Cache-Control": "private, no-store"})


# ========================== Оғоз ==========================
@app.on_event("startup")
async def on_startup() -> None:
    init_db()
    from app.seed import (
        seed_bonus_tiers_if_empty,
        seed_if_empty,
        seed_topup_bonus_if_empty,
    )

    seed_if_empty()
    seed_bonus_tiers_if_empty()
    seed_topup_bonus_if_empty()
    logger.info("✅ danatel API оғоз ёфт")

    # 🔄 Ҳамоҳангсозии каталоги FireLoot: минтақаҳои нав (маҳсулотҳо + нарх)
    if os.getenv("DISABLE_CATALOG_SYNC", "0") != "1":
        try:
            from app.database import SessionLocal
            from app.services.catalog_sync import sync_catalog

            with SessionLocal() as db:
                await sync_catalog(db)
        except Exception:  # noqa: BLE001
            logger.warning("🔄 Ҳамоҳангсозии каталог ноком шуд", exc_info=True)

    # 🎮 Иҷрои худкори фармоишҳои пардохтшуда (FireLoot) + сикли санҷиш.
    #    Агар FIRELOOT_API_KEY набошад — poller худаш хомӯш мемонад.
    if os.getenv("DISABLE_DELIVERY", "0") != "1":
        from app.services import delivery

        asyncio.create_task(delivery.poller_loop())

    # Оғози Telegram Bot дар ҳолати алоҳида
    if os.getenv("DISABLE_TELEGRAM", "0") != "1":
        from app.bot.bot import run_bot

        asyncio.create_task(run_bot())

    # 📡 Realtime (WebSocket + PG NOTIFY): thread-и LISTEN барои
    #    огоҳиномаи зиндаи мизоҷ (SQLite/тест → худаш хомӯш мемонад)
    from app.services import realtime

    realtime.start_listener()


@app.on_event("shutdown")
async def on_shutdown() -> None:
    from app.services import realtime

    realtime.stop_listener()


# ========================== SPA fallback (React Router) ==========================
# Роутҳои клиентӣ, мисли /login, /profile, /admin, /game/free-fire,
# дар сервер вуҷуд надоранд — бояд index.html баргардонем.
#
# ВАЖЕМ: ин бояд ПЕШ аз Mount("/") сабт шавад, вагарна Mount тамоми
# роутҳоро мегирад ва fallback ҳеҷ гоҳ кор намекунад.
@app.get("/{full_path:path}", include_in_schema=False)
async def spa_fallback(full_path: str):
    """Агар файли статикӣ набошад → index.html (React Router)."""
    # Роутҳои /api/* набояд ҳамчун SPA сабт шаванд — онҳо бояд 404 баргардонанд
    if full_path.startswith("api/"):
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="API роут ёфт нашуд")

    # 🔐 APK дар дохил токени webhook-ро дорад → танҳо /api/apk (админ).
    #    Ҳифзи дуҷониба: nginx аллакай статикӣ =403 медиҳад.
    if os.path.basename(full_path) == "AutoDonat-v1.0-debug.apk":
        from fastapi import HTTPException

        raise HTTPException(
            status_code=403, detail="Боргирӣ танҳо аз менюи админ (рӯи /api/apk)"
        )

    if not _dist:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="Файли статикӣ ёфт нашуд")

    # Агар файли воқеӣ вуҷуд дошта бошад → ҳамонро бидиҳед
    # 🛡️ Танҳо дар дохили dist — `../` (path traversal) иҷозат нест,
    #    вагарна `..%2F..%2F.env` метавонад сиррҳоро фиристад.
    if full_path:
        root = os.path.abspath(_dist)
        file_path = os.path.abspath(os.path.join(root, full_path.replace("/", os.sep)))
        inside = file_path == root or file_path.startswith(root + os.sep)
        if inside and os.path.isfile(file_path):
            return FileResponse(file_path)

    # Вагарна → index.html (SPA routing)
    index = os.path.join(_dist, "index.html")
    if os.path.isfile(index):
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    from fastapi import HTTPException

    raise HTTPException(status_code=404, detail="Файли статикӣ ёфт нашуд")


# ========================== Файли статикӣ (React build) ==========================
if _dist:
    app.mount("/", StaticFiles(directory=_dist, html=True), name="frontend")
    logger.info("Сохтани React аз %s", _dist)
