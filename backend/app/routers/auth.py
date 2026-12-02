"""Роутери вуруд, қайд, хуруҷ ва ивазкунии парол."""
from __future__ import annotations

import hmac
import logging
import re
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import ratelimit_redis
from app.config import settings
from app.database import get_db
from app.models import LoginBlockLog, User
from app.schemas import (
    BalanceOut,
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    Token,
    UserOut,
)
from app.security import (
    bump_token_version,
    create_access_token,
    get_current_user,
    get_token_payload,
    hash_password,
    needs_rehash,
    revoke_token,
    verify_password,
)
from app.services import coins as coins_service, privacy, realtime
from app.tasks.traffic import enqueue_traffic

router = APIRouter(prefix="/api/auth", tags=["auth"])

logger = logging.getLogger("auth")


def _issue_token(user: User) -> str:
    """🎫 Сохтани токен барои корбар (бо `tv` — насби ҷорӣ)."""
    return create_access_token(
        {
            "sub": str(user.id),
            "admin": bool(user.is_admin),
            "tv": int(user.token_version or 0),
        }
    )

# 🚦 Маҳдудсозии дархост (муҳофизат аз brute-force)
REGISTER_LIMIT = 8
REGISTER_WINDOW = 600     # 10 дақиқа
CHPWD_LIMIT = 5
CHPWD_WINDOW = 900        # 15 дақиқа

_PHONE_RE = re.compile(r"^\d{10,15}$")
MIN_PASSWORD = 8

# 📵 Паёми ягона барои ҳамаи нокомиҳои вуруд — бе ифшои сабаб
LOGIN_FAILED = "Парол нодуруст аст"


def _normalize_phone(phone: str) -> str:
    """Ягона шакл барои калидҳои Redis ва ҷустуҷӯи корбар."""
    return privacy.normalize_phone(phone)


def _weak_password(password: str, phone: str) -> str | None:
    """Санҷиши сиёсати парол. Бармегардонад: сабаб ё None."""
    if len(password or "") < MIN_PASSWORD:
        return f"Парол бояд аз {MIN_PASSWORD} ҳарф зиёд бошад"
    if password.isdigit():
        return "Парол набояд танҳо рақам бошад"
    if password.lower() in {phone, phone[-9:], "password", "12345678", "qwertyui"}:
        return "Пароли интихобшуда хеле суст аст"
    return None


# =====================================================================
# 🚦 МУҲОФИЗАТИ BRUTE-FORCE (Redis Lua, 3 кӯшиш / 5 дақиқа)
# =====================================================================
def _limits() -> tuple[int, int]:
    attempts = max(1, settings.LOGIN_MAX_ATTEMPTS or settings.LOGIN_FAIL_LIMIT)
    lock_seconds = max(1, settings.LOGIN_LOCK_SECONDS or settings.LOGIN_BLOCK_SECONDS)
    return attempts, lock_seconds


def _strict_hit(
    request: Request, phone: str, endpoint: str = "login"
) -> tuple[list[str], list[str], int, int]:
    """`(counter_keys, lock_keys, боқимонда, қулф_бо_сония)`.

    ⚠️ Қулф ПЕШ аз тафтиши парол ва ПЕШ аз ҳисоб кардани кӯшиш санҷида
    мешавад → ҳатто пароли дуруст ҳангоми қулф 429 мегирад.
    """
    ip = privacy.client_ip(request)
    counters = ratelimit_redis.keys_for(endpoint, phone, ip)
    locks = ratelimit_redis.lock_keys_for(endpoint, phone, ip)

    already = ratelimit_redis.lock_ttl(locks)
    if already:
        return counters, locks, 0, already

    attempts, lock_seconds = _limits()
    results = ratelimit_redis.hit(counters, attempts, lock_seconds)
    remaining = min((r[1] for r in results), default=attempts)
    blocked = [r for r in results if not r[0]]
    retry = max((r[2] for r in blocked), default=0)
    if retry:
        retry = ratelimit_redis.set_locks(locks, lock_seconds)
    return counters, locks, remaining, retry


def _block_login(
    db,
    request: Request,
    phone: str,
    endpoint: str,
    retry: int,
) -> None:
    """429 + сабти лог + огоҳинома ба админҳо."""
    meta = privacy.collect_request_meta(request)
    log = LoginBlockLog(
        phone_masked=privacy.mask_phone(phone),
        ip_masked=meta["ip_masked"],
        endpoint=endpoint,
        retry_after=int(retry),
    )
    db.add(log)
    db.commit()
    try:
        realtime.publish_admin(
            db,
            event="login_blocked",
            data={
                "phone": log.phone_masked,
                "ip": log.ip_masked,
                "retry_after": log.retry_after,
            },
        )
    except Exception:  # noqa: BLE001 — realtime набояд вурудро шиканад
        logger.debug("login_blocked publish ноком", exc_info=True)
    message = f"Кӯшишҳо аз ҳад зиёд шуданд. Баъд аз {retry} сония боз кӯшиш кунед."
    raise HTTPException(
        status_code=429,
        detail={
            "message": message,
            "retry_after": int(retry),
            "remaining_attempts": 0,
        },
        headers={
            "Retry-After": str(retry),
            "X-Remaining-Attempts": "0",
        },
    )


def _failed_login(remaining: int) -> None:
    """401 — ҳамон паём барои ҳама; танҳо кӯшишҳои боқимонда фарқ мекунад."""
    left = max(0, remaining)
    raise HTTPException(
        status_code=401,
        detail={
            "message": f"{LOGIN_FAILED}. Кӯшишҳои боқимонда: {left}",
            "remaining_attempts": left,
        },
        headers={"X-Remaining-Attempts": str(left)},
    )


# =====================================================================
# 📱 ҚАЙДИ КОРБАР
# =====================================================================
@router.post("/register", response_model=Token)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    """
    📱 Қайди корбари нав ( телефон + парол ).

    • Маҳдудсозии дархост (муҳофизат аз эҷоди ҳисобҳои зиёд)
    • Парол ≥ 8 ҳарф, ҳосси Argon2id
    • Баланси ибтидоӣ: 0 сомонӣ
    """
    phone = _normalize_phone(payload.phone)
    keys, locks, remaining, retry = _strict_hit(request, phone, "register")
    if retry:
        _block_login(db, request, phone, "register", retry)

    if not _PHONE_RE.match(phone):
        raise HTTPException(status_code=422, detail="Рақами телефон нодуруст аст")

    weak = _weak_password(payload.password, phone)
    if weak:
        raise HTTPException(status_code=422, detail=weak)

    # Санҷиши такрорӣ — телефон бояд ягона бошад
    existing = db.scalar(select(User).where(User.phone == phone))
    if existing is not None:
        raise HTTPException(status_code=409, detail="Ин телефон аллакай қайд шудааст")

    # 🔗 Даъват: коди дӯст аз линки шахсӣ (агар нодуруст бошад — нодида мегирем,
    #    то қайд бо сабаби линки вайрон қатъ нашавад)
    inviter = coins_service.find_user_by_referral_code(db, payload.referral_code)
    referral_applied = inviter is not None
    if payload.referral_code and not referral_applied:
        logger.warning("🔗 Коди даъват нодуруст ҳангоми қайд (phone=…%s)", phone[-4:])

    user = User(
        phone=phone,
        password_hash=hash_password(payload.password),
        full_name=(payload.full_name or "").strip()[:128] or None,
        language=payload.language if payload.language in ("tj", "ru", "en", "uz") else "tj",
        is_admin=False,
        balance=Decimal("0.00"),
        coins=0,
        referred_by_id=inviter.id if inviter is not None else None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # 🪙 Бонуси даъват (як дафъа): +даъваткунанда, +дӯсти нав
    if inviter is not None:
        try:
            coins_service.grant_referral(
                db, inviter_id=inviter.id, invited_id=user.id
            )
        except Exception:  # noqa: BLE001
            # Қайд набояд ноком шавад, вале хатогӣ бояд дида шавад
            logger.exception("Хатогии бонуси даъват (inviter=%s)", inviter.id)

    # ✅ Қайди бомуваффақият — ҳисобкунак ва қулф пок мешаванд
    ratelimit_redis.reset([*keys, *locks])

    # 🧵 Корҳои вазнин (GeoIP / User-Agent / сабт) дар замина
    enqueue_traffic(user.id, privacy.collect_request_meta(request), payload.referral_code)

    # 📡 Огоҳинома ба панели админ (бе ягон маълумоти ҳассос)
    try:
        realtime.publish_admin(
            db,
            event="user_registered",
            data={"user_id": user.id, "name": user.full_name or user.phone or f"#{user.id}"},
        )
    except Exception:  # noqa: BLE001
        logger.debug("user_registered publish ноком", exc_info=True)

    token = _issue_token(user)
    return Token(access_token=token, is_admin=False, referral_applied=referral_applied)


# =====================================================================
# 🔑 ВУРУД
# =====================================================================
@router.post("/login", response_model=Token)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    """
    🔑 Вуруд.

    • Маҳдудсозӣ: 3 кӯшиш / 5 дақиқа (барои ҳар телефон ва ҳар IP); кӯшиши 3-юм → 429
    • Админ: телефон + парол аз `.env` (санҷиши вақти-доимӣ)
    • Корбар: телефон + пароли қайдшуда
    • Ҷавоби хато ЯГОНА аст → аз рӯйи он корбар вуҷуд дорад ё не фаҳмидан мумкин нест
    """
    phone = _normalize_phone(payload.phone)
    keys, locks, remaining, retry = _strict_hit(request, phone, "login")
    if retry:
        _block_login(db, request, phone, "login", retry)

    admin_phone = _normalize_phone(settings.ADMIN_PHONE)
    admin_password = settings.ADMIN_PASSWORD or ""

    # ===== 🔑 Вуруди админ аз .env (вақти-доимӣ, бе ифшои сабаб) =====
    if admin_password and hmac.compare_digest(phone, admin_phone) and hmac.compare_digest(
        payload.password or "", admin_password
    ):
        user = db.scalar(select(User).where(User.is_admin.is_(True)).limit(1))
        if user is None:
            user = User(
                full_name="Admin",
                language="tj",
                is_admin=True,
                balance=Decimal("0.00"),
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        ratelimit_redis.reset([*keys, *locks])
        enqueue_traffic(user.id, privacy.collect_request_meta(request), None)
        token = _issue_token(user)
        return Token(access_token=token, is_admin=True)

    # ===== 👤 Вуруди корбари оддӣ =====
    user = db.scalar(select(User).where(User.phone == phone))
    if user is not None and user.password_hash and verify_password(
        payload.password, user.password_hash
    ):
        # 🔄 Мигратсияи бехатар: bcrypt-и кӯҳна → Argon2id
        if needs_rehash(user.password_hash):
            user.password_hash = hash_password(payload.password)
            db.commit()
        ratelimit_redis.reset([*keys, *locks])
        # 🔄 Агар манбаъ ҳанӯз сабт нашуда бошад (қайди кӯҳна) — дар замина илова шавад
        enqueue_traffic(user.id, privacy.collect_request_meta(request), None)
        token = _issue_token(user)
        return Token(access_token=token, is_admin=bool(user.is_admin))

    _failed_login(remaining)


# =====================================================================
# 🚪 ХУРУҷ (бекор кардани токени ҷорӣ)
# =====================================================================
@router.get("/login-status")
def login_status(phone: str = Query(default=""), request: Request = None) -> dict[str, object]:
    """⏳ Ҳолати қулф бе ҳеҷ кӯшиш/ҳисоб (барои давом додани countdown)."""
    normalized = _normalize_phone(phone) if (phone or "").strip() else "unknown"
    locks = ratelimit_redis.lock_keys_for(
        "login", normalized, privacy.client_ip(request)
    )
    retry = ratelimit_redis.lock_ttl(locks)
    return {"locked": retry > 0, "retry_after": retry}


@router.post("/logout")
def logout(
    payload: dict = Depends(get_token_payload),
    db: Session = Depends(get_db),
):
    """🚪 Хуруҷ — токени ҷорӣ бекор мешавад (дигар кор намекунад)."""
    try:
        user_id: int | None = int(payload.get("sub"))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        user_id = None
    revoke_token(db, payload.get("jti"), user_id, payload.get("exp"))
    return {"ok": True}


# =====================================================================
# 🔐 ИВАЗКУНИИ ПАРОЛ
# =====================================================================
@router.post("/password/change", response_model=Token)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    🔐 Ивазкунии парол (танҳо барои корбари вурудкарда).

    • Пароли кӯҳна ҳатмист
    • Пароли нав ≥ 8 ҳарф ва набояд такрорӣ бошад
    • Баъди ивазкунӣ ҲАМАИ токенҳои кӯҳна бекор мешавад
      ва токени нав баргардонида мешавад (сеанс ҷорӣ идома меёбад)
    """
    keys, locks, remaining, retry = _strict_hit(
        request, str(user.id), "password_change"
    )
    if retry:
        _block_login(db, request, user.phone or "", "password_change", retry)

    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=403, detail="Пароли кӯҳна нодуруст аст")

    new = payload.new_password or ""
    weak = _weak_password(new, user.phone or "")
    if weak:
        raise HTTPException(status_code=422, detail=weak)
    if hmac.compare_digest(new, payload.current_password or ""):
        raise HTTPException(status_code=422, detail="Пароли нав набояд бо кӯҳна як хел бошад")

    user.password_hash = hash_password(new)
    db.commit()
    ratelimit_redis.reset([*keys, *locks])

    # 🚫 Ҳамаи токенҳои кӯҳна (аз ҷумла токени ҷорӣ) беэътибор мешавад
    bump_token_version(db, user)

    token = _issue_token(user)
    return Token(access_token=token, is_admin=bool(user.is_admin))


# =====================================================================
# 👤 МАЪЛУМОТИ КОРБАР
# =====================================================================
@router.get("/me", response_model=UserOut, summary="👤 Маълумоти корбар / Current user")
def me(user: User = Depends(get_current_user)):
    """👤 Маълумоти корбар аз ҷумла БАЛАНСИ ҶОРИИ Ӯ.

    **EN:** Current user profile including the live balance.
    """
    return user


@router.get(
    "/me/balance",
    response_model=BalanceOut,
    summary="💰 Баланси ҷорӣ / Current balance",
    responses={
        200: {
            "description": "Баланси ҷорӣ бо сомонӣ / Current balance in TJS",
            "content": {
                "application/json": {
                    "example": {"user_id": 1, "balance": "1000.00"}
                }
            },
        }
    },
)
def my_balance(user: User = Depends(get_current_user)):
    """
    💰 Баланси ҷорӣ бо сомонӣ.

    Танҳо аз backend гирифта мешавад — фронт ҳеҷ гоҳ маблағро
    тағйир дода наметавонад. Ҳамаи хароҷоти бозӣ (шарт, стейк,
    эскроу) дар ҳамон сатр бо қулф ҳисоб мешаванд.

    **EN:** Current balance in TJS. Always read from the backend —
    the client can never change the amount. Every game debit (bet,
    stake, escrow) updates this same row under a row lock.
    """
    return BalanceOut(user_id=user.id, balance=user.balance or Decimal("0.00"))
