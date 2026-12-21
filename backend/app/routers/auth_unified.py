"""Аутентификатсияи ягона: email-code, Google, GitHub ва Telegram."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from datetime import timedelta
from urllib.parse import parse_qsl, urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from jose import JWTError, jwt
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AuthIdentity, EmailLoginChallenge, TelegramAuthReplay, User
from app.schemas import EmailLoginRequest, EmailVerifyRequest, Token
from app.security import create_access_token
from app.services.email_service import send_login_code_email
from app.time import utcnow

router = APIRouter(prefix="/api/auth", tags=["auth-unified"])

CODE_TTL = timedelta(minutes=10)
LOCK_TTL = timedelta(minutes=15)
RATE_WINDOW = timedelta(hours=1)
MAX_REQUESTS = 5
MAX_ATTEMPTS = 5


def _email(value: str) -> str:
    normalized = (value or "").strip().lower()
    if "@" not in normalized or len(normalized) > 255 or normalized.startswith("@"):
        raise HTTPException(status_code=422, detail="email_invalid")
    return normalized


def _hash(value: str) -> str:
    secret = settings.AUTH_EMAIL_CODE_SECRET or settings.SECRET_KEY
    return hmac.new(secret.encode(), value.encode(), hashlib.sha256).hexdigest()


def _ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
    return forwarded or (request.client.host if request.client else "unknown")


def _token(user: User) -> str:
    return create_access_token({"sub": str(user.id), "admin": bool(user.is_admin), "tv": int(user.token_version or 0)})


def _link(db: Session, user: User, provider: str, provider_id: str, email: str | None) -> None:
    identity = db.scalar(select(AuthIdentity).where(
        AuthIdentity.provider == provider,
        AuthIdentity.provider_user_id == provider_id,
    ))
    if identity is None:
        db.add(AuthIdentity(user_id=user.id, provider=provider, provider_user_id=provider_id, email=email))
    elif identity.user_id != user.id:
        raise HTTPException(status_code=409, detail="identity_already_linked")


def _provider_user(db: Session, provider: str, provider_id: str, email: str | None, *, verified: bool, name: str | None = None) -> User:
    if not verified:
        raise HTTPException(status_code=403, detail="provider_email_not_verified")
    identity = db.scalar(select(AuthIdentity).where(
        AuthIdentity.provider == provider,
        AuthIdentity.provider_user_id == provider_id,
    ))
    if identity:
        user = db.get(User, identity.user_id)
        if not user:
            raise HTTPException(status_code=409, detail="identity_user_missing")
        return user
    user = db.scalar(select(User).where(User.email == email)) if email else None
    if user is None:
        user = User(email=email, email_verified=True, full_name=(name or "").strip()[:128] or None, language="tj")
        db.add(user)
        db.flush()
    user.email_verified = True
    _link(db, user, provider, provider_id, email)
    db.commit()
    db.refresh(user)
    return user


@router.post("/email/request")
def request_email_code(payload: EmailLoginRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, object]:
    email = _email(payload.email)
    now = utcnow()
    eh, ih = _hash(email), _hash(_ip(request))
    since = now - RATE_WINDOW
    recent = db.scalar(select(func.count(EmailLoginChallenge.id)).where(
        EmailLoginChallenge.created_at >= since,
        ((EmailLoginChallenge.email_hash == eh) | (EmailLoginChallenge.ip_hash == ih)),
    )) or 0
    # Ҷавоб яксон аст; мавҷудияти email ошкор карда намешавад.
    if recent >= MAX_REQUESTS:
        return {"ok": True, "message": "Агар email дуруст бошад, код фиристода шуд."}
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(EmailLoginChallenge(email_hash=eh, code_hash=_hash(email + ":" + code), ip_hash=ih, expires_at=now + CODE_TTL))
    db.commit()
    if not send_login_code_email(email, code):
        # Тафсилоти SMTP ба client дода намешавад.
        raise HTTPException(status_code=503, detail="email_delivery_unavailable")
    return {"ok": True, "message": "Агар email дуруст бошад, код фиристода шуд."}


@router.post("/email/verify", response_model=Token)
def verify_email_code(payload: EmailVerifyRequest, request: Request, db: Session = Depends(get_db)) -> Token:
    email = _email(payload.email)
    now = utcnow()
    row = db.scalar(select(EmailLoginChallenge).where(
        EmailLoginChallenge.email_hash == _hash(email),
        EmailLoginChallenge.used.is_(False),
    ).order_by(EmailLoginChallenge.created_at.desc()))
    if row is None or row.expires_at < now:
        raise HTTPException(status_code=400, detail="code_invalid_or_expired")
    if row.locked_until and row.locked_until > now:
        raise HTTPException(status_code=429, detail="code_locked")
    if row.attempts >= MAX_ATTEMPTS:
        row.locked_until = now + LOCK_TTL
        db.commit()
        raise HTTPException(status_code=429, detail="code_locked")
    if not hmac.compare_digest(row.code_hash, _hash(email + ":" + payload.code)):
        row.attempts += 1
        if row.attempts >= MAX_ATTEMPTS:
            row.locked_until = now + LOCK_TTL
        db.commit()
        raise HTTPException(status_code=400, detail="code_invalid_or_expired")
    row.used = True
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        # Агар email-и admin дар env бошад, role-и admin-и мавҷударо нигоҳ медорем.
        admin = db.scalar(select(User).where(User.is_admin.is_(True))) if settings.ADMIN_EMAIL and email == _email(settings.ADMIN_EMAIL) else None
        user = admin or User(email=email, language="tj")
        if user.id is None:
            db.add(user)
            db.flush()
    user.email = email
    user.email_verified = True
    _link(db, user, "email", email, email)
    db.commit()
    db.refresh(user)
    return Token(access_token=_token(user), is_admin=bool(user.is_admin))


def _state(provider: str, redirect_uri: str, verifier: str) -> str:
    payload = {"provider": provider, "redirect_uri": redirect_uri, "verifier": verifier, "exp": int(time.time()) + 600}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def _decode_state(value: str, provider: str) -> dict[str, str]:
    try:
        data = jwt.decode(value, settings.SECRET_KEY, algorithms=["HS256"])
    except JWTError as exc:
        raise HTTPException(status_code=400, detail="oauth_state_invalid") from exc
    if data.get("provider") != provider:
        raise HTTPException(status_code=400, detail="oauth_state_invalid")
    return {k: str(data[k]) for k in ("redirect_uri", "verifier")}


@router.get("/{provider}/start")
def oauth_start(provider: str):
    # Route-и параметрӣ пеш аз route-и махсуси Telegram сабт мешавад.
    # Telegram-ро ба handler-и имзошудаи худ равона мекунем, то 404 нашавад.
    if provider == "telegram":
        return telegram_start()
    if provider not in {"google", "github"}:
        raise HTTPException(status_code=404, detail="provider_not_found")
    if provider == "google":
        cid, redirect_uri = settings.GOOGLE_CLIENT_ID, settings.GOOGLE_REDIRECT_URI
        auth = "https://accounts.google.com/o/oauth2/v2/auth"
        scope = "openid email profile"
    else:
        cid, redirect_uri = settings.GITHUB_CLIENT_ID, settings.GITHUB_REDIRECT_URI
        auth, scope = "https://github.com/login/oauth/authorize", "user:email"
    if not cid or not redirect_uri:
        raise HTTPException(status_code=503, detail="oauth_not_configured")
    verifier = secrets.token_urlsafe(48)
    challenge = hashlib.sha256(verifier.encode()).digest()
    import base64
    challenge_b64 = base64.urlsafe_b64encode(challenge).rstrip(b"=").decode()
    params = {"client_id": cid, "redirect_uri": redirect_uri, "response_type": "code", "scope": scope, "state": _state(provider, redirect_uri, verifier), "code_challenge": challenge_b64, "code_challenge_method": "S256"}
    return RedirectResponse(f"{auth}?{urlencode(params)}")


@router.get("/telegram/callback")
def telegram_callback():
    # Widget натиҷаро дар URL fragment мефиристад; fragment ба server намерасад.
    # Callback-и асосӣ дар frontend онро мехонад ва ба POST /telegram мефиристад.
    target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login?error=telegram"
    return RedirectResponse(target)


@router.get("/{provider}/callback")
async def oauth_callback(provider: str, code: str, state: str, db: Session = Depends(get_db)):
    if provider not in {"google", "github"}:
        raise HTTPException(status_code=404, detail="provider_not_found")
    data = _decode_state(state, provider)
    if provider == "google":
        token_url, cid, secret = "https://oauth2.googleapis.com/token", settings.GOOGLE_CLIENT_ID, settings.GOOGLE_CLIENT_SECRET
        user_url = "https://openidconnect.googleapis.com/v1/userinfo"
    else:
        token_url, cid, secret = "https://github.com/login/oauth/access_token", settings.GITHUB_CLIENT_ID, settings.GITHUB_CLIENT_SECRET
        user_url = "https://api.github.com/user"
    async with httpx.AsyncClient(timeout=15) as client:
        token_res = await client.post(token_url, data={"client_id": cid, "client_secret": secret, "code": code, "redirect_uri": data["redirect_uri"], "grant_type": "authorization_code", "code_verifier": data["verifier"]}, headers={"Accept": "application/json"})
        if token_res.status_code >= 400:
            raise HTTPException(status_code=400, detail="oauth_exchange_failed")
        access = token_res.json().get("access_token")
        if not access:
            raise HTTPException(status_code=400, detail="oauth_exchange_failed")
        profile = (await client.get(user_url, headers={"Authorization": f"Bearer {access}", "Accept": "application/json"})).json()
        if provider == "github":
            emails = (await client.get("https://api.github.com/user/emails", headers={"Authorization": f"Bearer {access}", "Accept": "application/json"})).json()
            verified = next((e for e in emails if e.get("primary") and e.get("verified")), None)
            email, is_verified = (verified or {}).get("email"), bool(verified)
        else:
            email, is_verified = profile.get("email"), bool(profile.get("email_verified"))
    if not email:
        raise HTTPException(status_code=403, detail="provider_email_missing")
    user = _provider_user(db, provider, str(profile.get("sub") or profile.get("id")), str(email).lower(), verified=is_verified, name=profile.get("name") or profile.get("login"))
    target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login"
    return RedirectResponse(target + "#token=" + _token(user))


@router.get("/telegram/start")
def telegram_start():
    if not settings.TELEGRAM_LOGIN_BOT_ID or not settings.TELEGRAM_LOGIN_REDIRECT_URI:
        raise HTTPException(status_code=503, detail="telegram_login_not_configured")
    origin = settings.AUTH_PUBLIC_BASE_URL or ""
    state = secrets.token_urlsafe(32)
    separator = "&" if "?" in settings.TELEGRAM_LOGIN_REDIRECT_URI else "?"
    return_to = f"{settings.TELEGRAM_LOGIN_REDIRECT_URI}{separator}{urlencode({'state': state})}"
    params = {"bot_id": settings.TELEGRAM_LOGIN_BOT_ID, "origin": origin, "embed": "0", "return_to": return_to}
    response = RedirectResponse("https://oauth.telegram.org/auth?" + urlencode(params))
    response.set_cookie(
        "telegram_login_state",
        state,
        max_age=600,
        httponly=True,
        secure=origin.startswith("https://"),
        samesite="lax",
    )
    return response


@router.post("/telegram")
def telegram_login(payload: dict, request: Request, response: Response, db: Session = Depends(get_db)) -> Token:
    """Telegram Login Widget: hash аз data-check-string санҷида мешавад."""
    bot_token = (settings.TELEGRAM_BOT_TOKEN or "").strip()
    is_mini_app = bool(payload.get("init_data"))
    callback_state = str(payload.get("state") or "")
    expected_state = request.cookies.get("telegram_login_state")
    if not is_mini_app:
        response.delete_cookie("telegram_login_state")
        if not expected_state or not callback_state or not hmac.compare_digest(expected_state, callback_state):
            raise HTTPException(status_code=403, detail="telegram_state_invalid")
    if is_mini_app:
        payload = dict(parse_qsl(str(payload["init_data"]), keep_blank_values=True))
    data = {str(k): str(v) for k, v in payload.items() if k not in {"hash", "state"}}
    received = str(payload.get("hash") or "")
    try:
        auth_date = int(data.get("auth_date") or 0)
    except (TypeError, ValueError):
        raise HTTPException(status_code=403, detail="telegram_auth_invalid")
    if not bot_token or not received or time.time() - auth_date > 300:
        raise HTTPException(status_code=403, detail="telegram_auth_invalid")
    check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
    secret = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest() if is_mini_app else hashlib.sha256(bot_token.encode()).digest()
    expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(received, expected):
        raise HTTPException(status_code=403, detail="telegram_auth_invalid")
    replay_key = _hash(received + ":" + data.get("auth_date", ""))
    replay = db.scalar(select(TelegramAuthReplay).where(TelegramAuthReplay.payload_hash == replay_key))
    if replay and replay.expires_at > utcnow():
        raise HTTPException(status_code=403, detail="telegram_auth_replayed")
    db.add(TelegramAuthReplay(payload_hash=replay_key, expires_at=utcnow() + timedelta(minutes=5)))
    db.flush()
    import json
    tg_user = {}
    if data.get("user"):
        try:
            tg_user = json.loads(data["user"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=403, detail="telegram_auth_invalid")
    tid = str(tg_user.get("id") if is_mini_app else data.get("id") or "")
    if not tid:
        raise HTTPException(status_code=403, detail="telegram_auth_invalid")
    user = db.scalar(select(User).where(User.telegram_id == tid))
    if user is None:
        source = tg_user if is_mini_app else data
        user = User(telegram_id=tid, username=source.get("username"), full_name=(source.get("first_name", "") + " " + source.get("last_name", "")).strip()[:128], language="tj")
        db.add(user); db.flush()
    _link(db, user, "telegram", tid, None)
    db.commit(); db.refresh(user)
    return Token(access_token=_token(user), is_admin=bool(user.is_admin))
