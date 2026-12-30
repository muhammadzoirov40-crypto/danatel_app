"""Оғози FastAPI барои лоиҳаи danatel."""
from __future__ import annotations

import asyncio
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.database import init_db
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
    winter,
    ws,
)
from app.routers import admin_alu
from app.routers import markup_admin
from app.routers import auth_unified
from app.routers import provider_health
from app.routers import admin_toplane
from app.security import require_admin

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
)
logger = logging.getLogger("danatel")

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,64}$")

# ========================== Роҳи React build ==========================
# Муштарак барои SPA fallback ва Mount("/")
_dist = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "frontend", "dist"
)
if not os.path.isdir(_dist):
    _dist = ""

@asynccontextmanager
async def lifespan(_app: FastAPI):
    await on_startup()
    try:
        yield
    finally:
        await on_shutdown()


app = FastAPI(
    title="danatel.tj — Донати бозиҳо",
    description="Сайти фурӯши кредитҳои бозӣ (FastAPI + React + PostgreSQL)",
    version="1.0.0",
    # 📄 Дар production хомӯш (ENABLE_DOCS=false) → бе ифшои схемаи API
    docs_url="/api/docs" if settings.ENABLE_DOCS else None,
    openapi_url="/api/openapi.json" if settings.ENABLE_DOCS else None,
    redoc_url="/api/redoc" if settings.ENABLE_DOCS else None,
    lifespan=lifespan,
)

# ========================== CORS ==========================
_origins = [
    settings.FRONTEND_URL,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://danatel.tj",
    "https://www.danatel.tj",
]
if (settings.ENVIRONMENT or "").strip().lower() in {"dev", "development", "test", "local"}:
    # Origin-и null танҳо барои preview-и sandbox-и development лозим аст.
    # Дар production он бо credentials хавфи cross-origin дорад.
    _origins.append("null")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in _origins if o],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept",
        "X-Requested-With",
        "Idempotency-Key",
        "X-Idempotency-Key",
    ],
    # 🔓 Браузер бояд сонияҳои блокро аз header хонад (JSON- низ ҳаст)
    expose_headers=["Retry-After", "X-Remaining-Attempts"],
)


@app.middleware("http")
async def request_id_middleware(request, call_next):
    """Ба ҳар ҷавоб ID-и пайгирии бехатар медиҳад.

    ID маълумоти шахсӣ ё token нест. Агар мизоҷ ID-и дуруст фиристад, ҳамон
    ID нигоҳ дошта мешавад; қиматҳои дароз/бо аломатҳои хатарнок иваз мешаванд.
    """
    supplied = (request.headers.get("X-Request-ID") or "").strip()
    request_id = supplied if _REQUEST_ID_RE.fullmatch(supplied) else secrets.token_hex(8)
    request.state.request_id = request_id
    try:
        response = await call_next(request)
    except Exception:  # noqa: BLE001
        # Ба лог танҳо method/path ва ID мераванд; query ва body қасдан сабт намешаванд.
        logger.exception(
            "Дархости коркарднашуда request_id=%s method=%s path=%s",
            request_id,
            request.method,
            request.url.path,
        )
        raise
    response.headers.setdefault("X-Request-ID", request_id)
    return response


# ========================== 🛡️ Сарлавияҳои амниятӣ ==========================
@app.middleware("http")
async def security_headers(request, call_next):
    """Сарлавияҳои бехатарии браузер (ба CORS таъсир намерасонад)."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; "
        # index.html ҳоло барои splash ва JSON-LD script-и inline дорад. Барои
        # вайрон нашудани splash дар deployment-и FastAPI онро иҷозат медиҳем;
        # манбаи script ҳамоно танҳо self аст.
        "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://aluu.in https://toplaneb2b.com; "
        "connect-src 'self' https://aluu.in https://partner.firelootshop.com https://leakstudiobd.com "
        "https://toplaneb2b.com "
        "https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com "
        "https://github.com https://api.github.com https://oauth.telegram.org wss:; "
        "form-action 'self' https://accounts.google.com https://github.com https://oauth.telegram.org",
    )
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


# ========================== 🚀 304 (бозгашт БЕ маълумот) ==========================
@app.middleware("http")
async def normalize_if_none_match(request, call_next):
    """Ислоҳи 304 барои ҲАМАИ роҳҳо (ҳам HTML, ҳам API).

    🔴 Масъала: nginx ҳангоми gzip ETag-и қавиро ба ифтилоӣ мебарад
       (`"abc..."` → `W/"abc..."`), вале барнома муқоисаро ДАҚИҚАН
       иҷро мекунад → `W/"abc"` != `"abc"` → **304 ҲЕҶ ГОҲ
       барнамегардад** → ҳар бор ҷавоби пурра меомад:
         · `index.html` ≈ 9.7 KB
         · `GET /api/games` ≈ 9.2 KB
       (чунин санҷиш шуд: дархост бо ҳамон ETag → 200 + 9189B).

    ✅ Ин middleware сари роҳ префикси `W/`-ро аз `If-None-Match` мебурад.
       Мувофиқи RFC 7232 барои `If-None-Match` **муқоисаи ифтилоӣ**
       дуруст аст → 304 бармегардад → **0 байт**.
       Мазмун ва ҷавоб ҲЕҶ ГОҲ тағйир намеёбанд; танҳо сари роҳ.
    """
    headers = request.scope.get("headers")
    if headers:
        for i, (k, v) in enumerate(headers):
            if k == b"if-none-match":
                parts: list[bytes] = []
                for p in v.split(b","):
                    p = p.strip()
                    if p.startswith(b"W/"):
                        p = p[2:]
                    if p:
                        parts.append(p)
                if parts:
                    headers[i] = (k, b", ".join(parts))
                break
    return await call_next(request)


# ========================== Роутерҳо ==========================
app.include_router(auth.router)
app.include_router(auth_unified.router)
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
app.include_router(admin_alu.router)
app.include_router(markup_admin.router)
app.include_router(provider_health.router)
app.include_router(admin_toplane.router)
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
# ❄️ Мавзӯи зимистон: PUBLIC (/api/public/theme) + ADMIN (/api/admin/winter-settings)
app.include_router(winter.router)
app.include_router(winter.admin_router)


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


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    """Favicon-ро ҳамчун image баргардонад, на index.html-и SPA."""
    from fastapi import HTTPException

    path = os.path.join(_dist, "icons", "favicon-32.png") if _dist else ""
    if not path or not os.path.isfile(path):
        raise HTTPException(status_code=404, detail="favicon_not_found")
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


# ========================== Оғоз ==========================
def _validate_runtime_security() -> None:
    """Production бо secret-и намунавӣ ё пароли пешфарз оғоз нашавад."""
    if (settings.ENVIRONMENT or "").strip().lower() not in {"prod", "production"}:
        return
    weak: list[str] = []
    if settings.SECRET_KEY in {"", "dev_secret_change_me"} or len(settings.SECRET_KEY) < 32:
        weak.append("SECRET_KEY")
    if (settings.ADMIN_PASSWORD or "").strip().lower() in {"", "admin", "password"}:
        weak.append("ADMIN_PASSWORD")
    public_base = (settings.AUTH_PUBLIC_BASE_URL or "").strip()
    if not public_base.startswith("https://"):
        weak.append("AUTH_PUBLIC_BASE_URL(HTTPS)")
    if weak:
        raise RuntimeError(f"Танзимоти production заиф аст: {', '.join(weak)}")
    if settings.ENABLE_DOCS:
        logger.warning("ENABLE_DOCS=true дар production аст; docs беҳтараш хомӯш бошад")


async def on_startup() -> None:
    _validate_runtime_security()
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
    if not settings.DISABLE_CATALOG_SYNC:
        try:
            from app.database import SessionLocal
            from app.services.catalog_sync import sync_catalog

            with SessionLocal() as db:
                await sync_catalog(db)
        except Exception:  # noqa: BLE001
            logger.warning("🔄 Ҳамоҳангсозии каталог ноком шуд", exc_info=True)

    # 💠 Ҷадвалбандии синхрони ALU: ҳар N соат (alu_settings.auto_sync_hours)
    #    нархи харид/фурӯш аз рӯи нархи зиндаи ALU нав мешавад + бастаҳои нав
    #    бе дубликат илова мешаванд. Аввал 90 сония сабр → барнома месозад.
    if not settings.DISABLE_ALU_SYNC and (settings.ALU_API_KEY or "").strip():
        from app.services import alu_sync

        asyncio.create_task(alu_sync.alu_sync_loop())
        logger.info("💠 Ҷадвали синхрони ALU оғоз ёфт")

    # 💲 Ҷадвали pricing engine танҳо бо PRICING_AUTO_ENABLED=true.
    #    Пешфарз хомӯш аст; provider-и off нархро ҳеҷ гоҳ иваз намекунад.
    if getattr(settings, "PRICING_AUTO_ENABLED", False):
        from app.routers.markup_admin import pricing_auto_loop

        asyncio.create_task(pricing_auto_loop())
        logger.info("💲 Ҷадвали auto-update-и нархҳо оғоз ёфт")

    # 🎮 Иҷрои худкори фармоишҳои пардохтшуда (FireLoot) + сикли санҷиш.
    #    Агар FIRELOOT_API_KEY набошад — poller худаш хомӯш мемонад.
    if not settings.DISABLE_DELIVERY:
        from app.services import delivery

        asyncio.create_task(delivery.poller_loop())

    # 🪝 Талаби соҳиб №3: пеш аз оғози бот конфиги ALU санҷида мешавад.
    #    ALU_WEBHOOK_URL холӣ → ALU сифоро рад мекунад
    #    («alu_partner_webhook_url is required») → бот ОҒОЗ НАМЕШАВАД.
    alu_blockers: list[str] = []
    try:
        from app.services import delivery as _delivery
        from app.services import telegram_service as _tg

        alu_blockers, alu_warnings = _delivery.alu_startup_check()
        for w in alu_warnings:
            logger.warning("⚠️ ALU: %s", w)
        for b in alu_blockers:
            logger.critical("❌ ALU: %s", b)
        if alu_blockers:
            try:
                await _tg.notify_admin(
                    "❌ ALU танзим нашудааст — сифатҳои ALU (Roblox ва ғайра) "
                    "кор намекунанд:\n\n"
                    + "\n".join(f"• {b}" for b in alu_blockers)
                    + "\n\nБот то танзими ALU_WEBHOOK_URL дар .env оғоз намешавад."
                )
            except Exception:  # noqa: BLE001
                logger.warning("ALU: хабар ба админ ноком шуд", exc_info=True)
    except Exception:  # noqa: BLE001
        logger.warning("ALU: санҷиши конфиг ноком шуд", exc_info=True)

    # Оғози Telegram Bot дар ҳолати алоҳида
    if not settings.DISABLE_TELEGRAM:
        if alu_blockers:
            logger.critical(
                "🚫 Telegram bot ОҒОЗ НАКУРД (talabi №3): %s",
                " | ".join(alu_blockers),
            )
        else:
            from app.bot.bot import run_bot

            asyncio.create_task(run_bot())

    # 📡 Realtime (WebSocket + PG NOTIFY): thread-и LISTEN барои
    #    огоҳиномаи зиндаи мизоҷ (SQLite/тест → худаш хомӯш мемонад)
    from app.services import realtime

    realtime.start_listener()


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
