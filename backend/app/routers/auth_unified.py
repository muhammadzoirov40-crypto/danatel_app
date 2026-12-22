"""Аутентификатсияи ягона: email-code, Google, GitHub ва Telegram."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import re
import secrets
import time
from datetime import timedelta
from urllib.parse import parse_qsl, urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool
from jose.constants import Algorithms
from jose import JWTError, jwt
from jose.utils import calculate_at_hash
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AuthIdentity, EmailLoginChallenge, TelegramAuthReplay, User
from app.schemas import EmailLoginRequest, EmailVerifyRequest, Token
from app.security import create_access_token
from app.services.email_service import render_login_code_email_preview, send_login_code_email
from app.time import utcnow

router = APIRouter(prefix="/api/auth", tags=["auth-unified"])
logger = logging.getLogger("auth-unified")

CODE_TTL = timedelta(minutes=10)
LOCK_TTL = timedelta(minutes=15)
RATE_WINDOW = timedelta(hours=1)
MAX_REQUESTS = 5
# Лимити email ва IP ҷудоанд, то як шабакаи умумӣ email-ҳои дигарро набандад.
MAX_IP_REQUESTS = 30
MAX_ATTEMPTS = 5
RESEND_INTERVAL = timedelta(seconds=60)
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")


@router.get("/dev/email/otp-preview", include_in_schema=False, response_class=HTMLResponse)
def otp_email_preview(language: str = "tj") -> HTMLResponse:
    """Пешнамоиши email танҳо дар development/test дастрас аст."""
    if (settings.ENVIRONMENT or "").strip().lower() not in {"dev", "development", "test", "local"}:
        raise HTTPException(status_code=404, detail="not_found")
    return HTMLResponse(render_login_code_email_preview("123456", language))


def _email(value: str) -> str:
    normalized = (value or "").strip().lower()
    if len(normalized) > 255 or not EMAIL_PATTERN.fullmatch(normalized):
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
    identity = db.scalar(select(AuthIdentity).where(
        AuthIdentity.provider == provider,
        AuthIdentity.provider_user_id == provider_id,
    ))
    if identity:
        user = db.get(User, identity.user_id)
        if not user:
            raise HTTPException(status_code=409, detail="identity_user_missing")
        return user
    if not verified:
        raise HTTPException(status_code=403, detail="provider_email_not_verified")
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
async def request_email_code(payload: EmailLoginRequest, request: Request, response: Response, db: Session = Depends(get_db)) -> dict[str, object]:
    email = _email(payload.email)
    now = utcnow()
    eh, ih = _hash(email), _hash(_ip(request))
    since = now - RATE_WINDOW
    latest = db.scalar(select(EmailLoginChallenge).where(
        EmailLoginChallenge.email_hash == eh,
    ).order_by(EmailLoginChallenge.created_at.desc(), EmailLoginChallenge.id.desc()))
    if latest and latest.locked_until and latest.locked_until > now:
        retry_after = max(1, int((latest.locked_until - now).total_seconds()))
        raise HTTPException(
            status_code=429,
            detail="code_locked",
            headers={"Retry-After": str(retry_after)},
        )
    if latest and latest.created_at and now - latest.created_at < RESEND_INTERVAL:
        retry_after = max(1, int((RESEND_INTERVAL - (now - latest.created_at)).total_seconds()))
        raise HTTPException(
            status_code=429,
            detail="resend_too_soon",
            headers={"Retry-After": str(retry_after)},
        )
    recent_email = db.scalar(select(func.count(EmailLoginChallenge.id)).where(
        EmailLoginChallenge.created_at >= since,
        EmailLoginChallenge.email_hash == eh,
    )) or 0
    recent_ip = db.scalar(select(func.count(EmailLoginChallenge.id)).where(
        EmailLoginChallenge.created_at >= since,
        EmailLoginChallenge.ip_hash == ih,
    )) or 0
    # Ҷавоб яксон аст; мавҷудияти email ошкор карда намешавад.
    if recent_email >= MAX_REQUESTS or recent_ip >= MAX_IP_REQUESTS:
        raise HTTPException(
            status_code=429,
            detail="rate_limited",
            headers={"Retry-After": str(int(RATE_WINDOW.total_seconds()))},
        )
    code = f"{secrets.randbelow(1_000_000):06d}"
    previous_challenges = db.scalars(select(EmailLoginChallenge).where(
        EmailLoginChallenge.email_hash == eh,
        EmailLoginChallenge.used.is_(False),
    )).all()
    for previous in previous_challenges:
        previous.used = True
    challenge = EmailLoginChallenge(email_hash=eh, code_hash=_hash(email + ":" + code), ip_hash=ih, expires_at=now + CODE_TTL)
    db.add(challenge)
    db.flush()
    db.commit()
    response.set_cookie(
        "email_login_challenge",
        str(challenge.id),
        max_age=int(CODE_TTL.total_seconds()),
        httponly=True,
        secure=(settings.AUTH_PUBLIC_BASE_URL or "").startswith("https://"),
        samesite="lax",
    )
    language = payload.language or request.headers.get("accept-language", "").split(",", 1)[0]
    delivered = await run_in_threadpool(send_login_code_email, email, code, language)
    if not delivered:
        # Агар SMTP фиристода натавонад, challenge бояд лимитро беҳуда пур накунад.
        # Дархости баъдӣ барои ҳамин ё email-и дигар бояд фавран retry карда шавад.
        db.delete(challenge)
        db.commit()
        response.delete_cookie("email_login_challenge")
        raise HTTPException(status_code=503, detail="email_delivery_unavailable")
    return {"ok": True, "message": "Агар email дуруст бошад, код фиристода шуд."}


@router.post("/email/verify", response_model=Token)
def verify_email_code(payload: EmailVerifyRequest, request: Request, response: Response, db: Session = Depends(get_db)) -> Token:
    email = _email(payload.email)
    now = utcnow()
    row = db.scalar(select(EmailLoginChallenge).where(
        EmailLoginChallenge.email_hash == _hash(email),
        EmailLoginChallenge.used.is_(False),
    ).order_by(EmailLoginChallenge.created_at.desc(), EmailLoginChallenge.id.desc()))
    if row is None or row.expires_at < now:
        raise HTTPException(status_code=400, detail="code_invalid_or_expired")
    challenge_cookie = request.cookies.get("email_login_challenge", "")
    if not challenge_cookie.isdigit() or int(challenge_cookie) != row.id:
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
    response.delete_cookie("email_login_challenge")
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


def _safe_next(value: str | None) -> str:
    value = (value or "").strip()
    return value if value.startswith("/") and not value.startswith("//") else "/profile"


def _apple_client_secret() -> str:
    if settings.APPLE_CLIENT_SECRET.strip():
        return settings.APPLE_CLIENT_SECRET.strip()
    if not all((settings.APPLE_CLIENT_ID, settings.APPLE_TEAM_ID, settings.APPLE_KEY_ID, settings.APPLE_PRIVATE_KEY)):
        raise RuntimeError("apple_credentials_missing")
    private_key = settings.APPLE_PRIVATE_KEY.replace("\\n", "\n")
    now = int(time.time())
    return jwt.encode(
        {
            "iss": settings.APPLE_TEAM_ID,
            "iat": now,
            "exp": now + 15777000,
            "aud": "https://appleid.apple.com",
            "sub": settings.APPLE_CLIENT_ID,
        },
        private_key,
        algorithm="ES256",
        headers={"kid": settings.APPLE_KEY_ID},
    )


def _apple_error_redirect() -> RedirectResponse:
    target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login?error=apple"
    redirect = RedirectResponse(target, status_code=303)
    redirect.delete_cookie("apple_login_state")
    return redirect


def _github_error_redirect() -> RedirectResponse:
    target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login?error=github"
    redirect = RedirectResponse(target, status_code=303)
    redirect.delete_cookie("github_oauth_state")
    return redirect


def _google_error_redirect() -> RedirectResponse:
    target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login?error=google"
    redirect = RedirectResponse(target, status_code=303)
    redirect.delete_cookie("google_oauth_state")
    return redirect


def _decode_apple_state(value: str) -> dict[str, str]:
    try:
        data = jwt.decode(value, settings.SECRET_KEY, algorithms=["HS256"])
    except JWTError as exc:
        raise ValueError("apple_state_invalid") from exc
    if data.get("provider") != "apple":
        raise ValueError("apple_state_invalid")
    return {
        "redirect_uri": str(data.get("redirect_uri") or ""),
        "verifier": str(data.get("verifier") or ""),
        "nonce": str(data.get("nonce") or ""),
        "next": _safe_next(str(data.get("next") or "/profile")),
    }


@router.get("/apple/start")
def apple_start(request: Request):
    required = (settings.APPLE_CLIENT_ID, settings.APPLE_REDIRECT_URI)
    if not all(required):
        return _apple_error_redirect()
    verifier = secrets.token_urlsafe(48)
    challenge = hashlib.sha256(verifier.encode()).digest()
    import base64
    challenge_b64 = base64.urlsafe_b64encode(challenge).rstrip(b"=").decode()
    nonce = secrets.token_urlsafe(32)
    state = jwt.encode(
        {
            "provider": "apple",
            "redirect_uri": settings.APPLE_REDIRECT_URI,
            "verifier": verifier,
            "nonce": nonce,
            "next": _safe_next(request.query_params.get("next")),
            "exp": int(time.time()) + 600,
        },
        settings.SECRET_KEY,
        algorithm="HS256",
    )
    params = {
        "client_id": settings.APPLE_CLIENT_ID,
        "redirect_uri": settings.APPLE_REDIRECT_URI,
        "response_type": "code id_token",
        "response_mode": "form_post",
        "scope": "name email",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge_b64,
        "code_challenge_method": "S256",
    }
    response = RedirectResponse("https://appleid.apple.com/auth/authorize?" + urlencode(params))
    response.set_cookie(
        "apple_login_state",
        state,
        max_age=600,
        httponly=True,
        secure=(settings.AUTH_PUBLIC_BASE_URL or "").startswith("https://"),
        samesite="lax",
    )
    return response


@router.get("/github/start")
def github_start():
    if not settings.GITHUB_CLIENT_ID or not settings.GITHUB_REDIRECT_URI:
        return _github_error_redirect()
    verifier = secrets.token_urlsafe(48)
    challenge = hashlib.sha256(verifier.encode()).digest()
    import base64
    challenge_b64 = base64.urlsafe_b64encode(challenge).rstrip(b"=").decode()
    state = _state("github", settings.GITHUB_REDIRECT_URI, verifier)
    params = {
        "client_id": settings.GITHUB_CLIENT_ID,
        "redirect_uri": settings.GITHUB_REDIRECT_URI,
        "response_type": "code",
        "scope": "read:user user:email",
        "state": state,
        "code_challenge": challenge_b64,
        "code_challenge_method": "S256",
    }
    response = RedirectResponse("https://github.com/login/oauth/authorize?" + urlencode(params))
    response.set_cookie(
        "github_oauth_state",
        state,
        max_age=600,
        httponly=True,
        secure=(settings.AUTH_PUBLIC_BASE_URL or "").startswith("https://"),
        samesite="lax",
    )
    return response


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
    state = _state(provider, redirect_uri, verifier)
    params = {"client_id": cid, "redirect_uri": redirect_uri, "response_type": "code", "scope": scope, "state": state, "code_challenge": challenge_b64, "code_challenge_method": "S256"}
    if provider == "google":
        # Дар mobile ҳам интихоби аккаунтро нишон медиҳад ва session-и кӯҳнаро
        # бе иҷозати корбар истифода намекунад.
        params["prompt"] = "select_account"
    response = RedirectResponse(f"{auth}?{urlencode(params)}")
    if provider == "google":
        response.set_cookie(
            "google_oauth_state",
            state,
            max_age=600,
            httponly=True,
            secure=(settings.AUTH_PUBLIC_BASE_URL or "").startswith("https://"),
            samesite="lax",
        )
    return response


@router.get("/telegram/callback")
def telegram_callback():
    # Widget натиҷаро дар URL fragment мефиристад; fragment ба server намерасад.
    # Callback-и асосӣ дар frontend онро мехонад ва ба POST /telegram мефиристад.
    target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login?error=telegram"
    return RedirectResponse(target)


@router.api_route("/apple/callback", methods=["GET", "POST"])
async def apple_callback(request: Request, db: Session = Depends(get_db)):
    try:
        if request.method == "POST":
            body = (await request.body()).decode("utf-8")
            payload = dict(parse_qsl(body, keep_blank_values=True))
        else:
            payload = dict(request.query_params)
        if payload.get("error"):
            logger.info("Apple login cancelled or rejected: %s", payload.get("error"))
            return _apple_error_redirect()

        state = str(payload.get("state") or "")
        expected_state = request.cookies.get("apple_login_state")
        if not state or not expected_state or not hmac.compare_digest(state, expected_state):
            logger.warning("Apple login state mismatch")
            return _apple_error_redirect()
        state_data = _decode_apple_state(state)
        code = str(payload.get("code") or "")
        if not code:
            logger.warning("Apple callback did not contain an authorization code")
            return _apple_error_redirect()

        client_secret = _apple_client_secret()
        async with httpx.AsyncClient(timeout=15) as client:
            token_res = await client.post(
                "https://appleid.apple.com/auth/token",
                data={
                    "client_id": settings.APPLE_CLIENT_ID,
                    "client_secret": client_secret,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": state_data["redirect_uri"],
                    "code_verifier": state_data["verifier"],
                },
                headers={"Accept": "application/json"},
            )
            if token_res.status_code >= 400:
                logger.warning("Apple token exchange failed with status %s", token_res.status_code)
                return _apple_error_redirect()
            token_data = token_res.json()
            id_token = str(token_data.get("id_token") or payload.get("id_token") or "")
            if not id_token:
                logger.warning("Apple token response did not contain an id_token")
                return _apple_error_redirect()
            header = jwt.get_unverified_header(id_token)
            keys_res = await client.get("https://appleid.apple.com/auth/keys")
            keys_res.raise_for_status()
            jwk = next((key for key in keys_res.json().get("keys", []) if key.get("kid") == header.get("kid")), None)
            if jwk is None:
                logger.warning("Apple signing key was not found")
                return _apple_error_redirect()
        claims = jwt.decode(
            id_token,
            jwk,
            algorithms=["RS256"],
            audience=settings.APPLE_CLIENT_ID,
            issuer="https://appleid.apple.com",
        )
        if not state_data["nonce"] or claims.get("nonce") != state_data["nonce"]:
            logger.warning("Apple nonce mismatch")
            return _apple_error_redirect()
        provider_id = str(claims.get("sub") or "")
        email = str(claims.get("email") or "").strip().lower() or None
        email_verified = str(claims.get("email_verified", "")).lower() == "true" or claims.get("email_verified") is True
        display_name = ""
        if payload.get("user"):
            try:
                user_data = json.loads(payload["user"])
                name_data = user_data.get("name") or {}
                display_name = f"{name_data.get('firstName', '')} {name_data.get('lastName', '')}".strip()
            except (TypeError, ValueError):
                display_name = ""
        if not provider_id:
            logger.warning("Apple ID token did not contain a subject")
            return _apple_error_redirect()
        user = _provider_user(db, "apple", provider_id, email, verified=email_verified, name=display_name)
        target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login"
        if state_data["next"] != "/profile":
            target += "?" + urlencode({"next": state_data["next"]})
        redirect = RedirectResponse(target + "#token=" + _token(user), status_code=303)
        redirect.delete_cookie("apple_login_state")
        return redirect
    except (JWTError, ValueError, KeyError, httpx.HTTPError) as exc:
        logger.warning("Apple callback validation failed: %s", type(exc).__name__)
        return _apple_error_redirect()
    except Exception:
        logger.exception("Apple callback failed unexpectedly")
        return _apple_error_redirect()


@router.get("/github/callback")
async def github_callback(request: Request, db: Session = Depends(get_db)):
    try:
        payload = dict(request.query_params)
        if payload.get("error"):
            logger.info("GitHub login cancelled or rejected: %s", payload.get("error"))
            return _github_error_redirect()
        state = str(payload.get("state") or "")
        expected_state = request.cookies.get("github_oauth_state")
        if not state or not expected_state or not hmac.compare_digest(state, expected_state):
            logger.warning("GitHub login state mismatch")
            return _github_error_redirect()
        state_data = _decode_state(state, "github")
        code = str(payload.get("code") or "")
        if not code or not settings.GITHUB_CLIENT_ID or not settings.GITHUB_CLIENT_SECRET:
            logger.warning("GitHub callback missing code or backend credentials")
            return _github_error_redirect()
        async with httpx.AsyncClient(timeout=15) as client:
            token_res = await client.post(
                "https://github.com/login/oauth/access_token",
                data={
                    "client_id": settings.GITHUB_CLIENT_ID,
                    "client_secret": settings.GITHUB_CLIENT_SECRET,
                    "code": code,
                    "redirect_uri": state_data["redirect_uri"],
                    "code_verifier": state_data["verifier"],
                },
                headers={"Accept": "application/json"},
            )
            if token_res.status_code >= 400:
                logger.warning("GitHub token exchange failed with status %s", token_res.status_code)
                return _github_error_redirect()
            token_data = token_res.json()
            access = str(token_data.get("access_token") or "")
            if not access:
                logger.warning("GitHub token response did not contain access_token")
                return _github_error_redirect()
            auth_headers = {"Authorization": f"Bearer {access}", "Accept": "application/vnd.github+json"}
            profile_res = await client.get("https://api.github.com/user", headers=auth_headers)
            profile_res.raise_for_status()
            profile = profile_res.json()
            emails_res = await client.get("https://api.github.com/user/emails", headers=auth_headers)
            emails_res.raise_for_status()
            emails = emails_res.json()
        verified = next((item for item in emails if item.get("primary") and item.get("verified")), None)
        email = str((verified or {}).get("email") or "").strip().lower()
        if not email:
            logger.warning("GitHub account has no confirmed primary email")
            return _github_error_redirect()
        github_id = str(profile.get("id") or "")
        if not github_id:
            logger.warning("GitHub profile did not contain an id")
            return _github_error_redirect()
        # GitHub profile data are read only from the verified API response. The stable
        # GitHub ID is stored in AuthIdentity; name/login remain in the user profile.
        user = _provider_user(
            db,
            "github",
            github_id,
            email,
            verified=True,
            name=profile.get("name") or profile.get("login"),
        )
        changed = False
        if profile.get("login") and user.username != str(profile["login"])[:64]:
            user.username = str(profile["login"])[:64]
            changed = True
        avatar_url = str(profile.get("avatar_url") or "").strip()[:512] or None
        if user.avatar_url != avatar_url:
            user.avatar_url = avatar_url
            changed = True
        if changed:
            db.commit()
        target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login"
        redirect = RedirectResponse(target + "#token=" + _token(user), status_code=303)
        redirect.delete_cookie("github_oauth_state")
        return redirect
    except (JWTError, ValueError, KeyError, httpx.HTTPError) as exc:
        logger.warning("GitHub callback validation failed: %s", type(exc).__name__)
        return _github_error_redirect()
    except Exception:
        logger.exception("GitHub callback failed unexpectedly")
        return _github_error_redirect()


@router.get("/google/callback")
async def google_callback(request: Request, db: Session = Depends(get_db)):
    """Google OIDC callback with one-time state cookie and ID-token validation."""
    try:
        payload = dict(request.query_params)
        if payload.get("error"):
            logger.info("Google login cancelled or rejected: %s", payload.get("error"))
            return _google_error_redirect()
        state = str(payload.get("state") or "")
        expected_state = request.cookies.get("google_oauth_state")
        if not state or not expected_state or not hmac.compare_digest(state, expected_state):
            logger.warning("Google login state mismatch")
            return _google_error_redirect()
        state_data = _decode_state(state, "google")
        code = str(payload.get("code") or "")
        if not code or not settings.GOOGLE_CLIENT_ID or not settings.GOOGLE_CLIENT_SECRET:
            logger.warning("Google callback missing code or backend credentials")
            return _google_error_redirect()

        async with httpx.AsyncClient(timeout=15) as client:
            token_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "code": code,
                    "redirect_uri": state_data["redirect_uri"],
                    "grant_type": "authorization_code",
                    "code_verifier": state_data["verifier"],
                },
                headers={"Accept": "application/json"},
            )
            if token_res.status_code >= 400:
                logger.warning("Google token exchange failed with status %s", token_res.status_code)
                return _google_error_redirect()
            token_data = token_res.json()
            id_token = str(token_data.get("id_token") or "")
            access_token = str(token_data.get("access_token") or "")
            if not id_token:
                logger.warning("Google token response did not contain id_token")
                return _google_error_redirect()
            header = jwt.get_unverified_header(id_token)
            keys_res = await client.get("https://www.googleapis.com/oauth2/v3/certs")
            keys_res.raise_for_status()
            jwk = next((key for key in keys_res.json().get("keys", []) if key.get("kid") == header.get("kid")), None)
            if jwk is None:
                logger.warning("Google signing key was not found")
                return _google_error_redirect()

        # python-jose барои баъзе ID token-ҳои Google, ки aud-ро ҳамчун list
        # меоранд, JWTClaimsError медиҳад. Аввал signature/expiry-ро бо китобхона
        # месанҷем, aud-ро баъд бо қоидаи OIDC-и худ муқоиса мекунем.
        claims = jwt.decode(
            id_token,
            jwk,
            algorithms=["RS256"],
            options={"verify_aud": False, "verify_at_hash": False, "leeway": 60},
            issuer=("https://accounts.google.com", "accounts.google.com"),
        )
        if claims.get("at_hash"):
            try:
                hash_algorithm = Algorithms.HASHES.get(str(header.get("alg") or ""))
                if hash_algorithm is None:
                    logger.warning("Google at_hash algorithm is unsupported")
                    return _google_error_redirect()
                expected_at_hash = calculate_at_hash(access_token, hash_algorithm)
            except (KeyError, TypeError, ValueError):
                logger.warning("Google at_hash calculation failed")
                return _google_error_redirect()
            if not access_token or not hmac.compare_digest(str(claims["at_hash"]), expected_at_hash):
                logger.warning("Google at_hash validation failed")
                return _google_error_redirect()
        aud = claims.get("aud")
        audiences = aud if isinstance(aud, list) else [aud]
        if settings.GOOGLE_CLIENT_ID not in audiences:
            logger.warning("Google audience validation failed")
            return _google_error_redirect()
        azp = claims.get("azp")
        if azp and azp != settings.GOOGLE_CLIENT_ID:
            logger.warning("Google authorized-party validation failed")
            return _google_error_redirect()
        if claims.get("iss") not in {"https://accounts.google.com", "accounts.google.com"}:
            logger.warning("Google issuer validation failed")
            return _google_error_redirect()
        if claims.get("email_verified") is not True:
            logger.warning("Google email is not verified")
            return _google_error_redirect()
        provider_id = str(claims.get("sub") or "")
        email = str(claims.get("email") or "").strip().lower()
        if not provider_id or not email:
            logger.warning("Google ID token did not contain subject or email")
            return _google_error_redirect()

        user = _provider_user(
            db,
            "google",
            provider_id,
            email,
            verified=True,
            name=str(claims.get("name") or ""),
        )
        picture = str(claims.get("picture") or "").strip()[:512] or None
        changed = False
        if picture and user.avatar_url != picture:
            user.avatar_url = picture
            changed = True
        if changed:
            db.commit()
        target = (settings.AUTH_PUBLIC_BASE_URL.rstrip("/") if settings.AUTH_PUBLIC_BASE_URL else "") + "/login"
        redirect = RedirectResponse(target + "#token=" + _token(user), status_code=303)
        redirect.delete_cookie("google_oauth_state")
        return redirect
    except (JWTError, ValueError, KeyError, httpx.HTTPError) as exc:
        logger.warning("Google callback validation failed: %s: %s", type(exc).__name__, str(exc))
        return _google_error_redirect()
    except Exception:
        logger.exception("Google callback failed unexpectedly")
        return _google_error_redirect()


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
