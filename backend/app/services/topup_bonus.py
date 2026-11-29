"""
🎁 БОНУСИ ПУР КАРДАНИ БАЛАНС (Top-up Bonus).

Қоидаи соҳиб (27.11.2026):
  100 sm → +10 sm · 300 sm → +30 sm · 500 sm → +50 sm  (10%)

Ҷадвалҳо:
  • `topup_bonus_tiers`     — сатҳҳо (аз админ иваз мешаванд, Redis cache)
  • `topup_bonus_grants`    — дафтари бонус (UNIQUE(balance_request_id))
  • `topup_bonus_settings`  — танзимоти умумӣ (як сатр, id=1)
  • `topup_bonus_freezes`   — манъи бонус барои корбар

Қоидаҳои амниятӣ:
  ✅ Бонус ТАНҲО ҳангоми тасдиқи пардохт (`approve_topup`) дода мешавад
  ✅ Пуркунӣ + бонус ДАР ЯК transaction бо қулфи сатри корбар
  ✅ UNIQUE(balance_request_id) → такрори callback дубл пардохт намекунад
  ✅ Ҳамаи маблағҳо Decimal (на float) — сервер ҳисоб мекунад, фронт танҳо
    нишон медиҳад
"""
from __future__ import annotations

import json
import logging
import threading
import time
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    BalanceRequest,
    BalanceRequestStatus,
    BalanceTransaction,
    BalanceTransactionKind,
    TopupBonusFreeze,
    TopupBonusGrant,
    TopupBonusSettings,
    TopupBonusTier,
    User,
)
from app.services import wallet

# Танҳо барои илова кардани сатри танзимот (идемпотент, session-и алоҳида)
_SETTINGS_ID = 1

logger = logging.getLogger("topup_bonus")

# Калидҳои Redis (TTL60s — баъди ивазкунии админ фавран нав мешаванд)
_CACHE_TIERS = "topupbonus:tiers:v1"
_CACHE_SETTINGS = "topupbonus:settings:v1"
_CACHE_TTL = 60

_local_lock = threading.Lock()
_local_cache: dict[str, tuple[float, str]] = {}


class TopupBonusError(Exception):
    """Хатогии бонуси пур кардан (HTTP 4xx)."""

    status = 400

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        if status is not None:
            self.status = status


# =====================================================================
# 🗄️ КЭШ (Redis → fallback: хотираи маҳаллӣ)
# =====================================================================
def _redis():
    try:
        from app.ratelimit_redis import _redis as _get

        return _get()
    except Exception:  # noqa: BLE001
        return None


def _cache_get(key: str) -> str | None:
    client = _redis()
    if client is not None:
        try:
            value = client.get(key)  # type: ignore[attr-defined]
            return str(value) if value is not None else None
        except Exception:  # noqa: BLE001
            logger.debug("Redis GET ноком", exc_info=True)
    now = time.monotonic()
    with _local_lock:
        item = _local_cache.get(key)
        if item and item[0] > now:
            return item[1]
        _local_cache.pop(key, None)
    return None


def _cache_set(key: str, value: str, ttl: int = _CACHE_TTL) -> None:
    client = _redis()
    if client is not None:
        try:
            client.set(key, value, ex=ttl)  # type: ignore[attr-defined]
            return
        except Exception:  # noqa: BLE001
            logger.debug("Redis SET ноком", exc_info=True)
    with _local_lock:
        _local_cache[key] = (time.monotonic() + ttl, value)


def _cache_drop(*keys: str) -> None:
    for key in keys:
        client = _redis()
        if client is not None:
            try:
                client.delete(key)  # type: ignore[attr-defined]
            except Exception:  # noqa: BLE001
                logger.debug("Redis DEL ноком", exc_info=True)
        with _local_lock:
            _local_cache.pop(key, None)


# =====================================================================
# 🧮 ЁРИМЧӢҲО
# =====================================================================
def _dec(value) -> Decimal:
    if isinstance(value, Decimal):
        d = value
    else:
        try:
            d = Decimal(str(value))
        except (InvalidOperation, ValueError, TypeError) as exc:
            raise TopupBonusError("Маблағ нодуруст аст", 422) from exc
    return d.quantize(Decimal("0.01"))


def _positive(value) -> Decimal:
    d = _dec(value)
    if d <= Decimal("0.00"):
        raise TopupBonusError("Маблағ бояд аз сифат зиёд бошад", 422)
    if d > Decimal("999999999.99"):
        raise TopupBonusError("Маблағ аз ҳад зиёд аст", 422)
    return d


# =====================================================================
# ⚙️ ТАНЗИМОТ
# =====================================================================
def get_settings(db: Session) -> TopupBonusSettings:
    """Як сатри танзимот (id=1) — бо кэши Redis."""
    cached = _cache_get(_CACHE_SETTINGS)
    if cached:
        try:
            return _settings_from_dict(json.loads(cached))
        except Exception:  # noqa: BLE001
            _cache_drop(_CACHE_SETTINGS)

    row = db.get(TopupBonusSettings, _SETTINGS_ID)
    if row is None:
        # ⚠️ БО SESSION-И АЛОҲИДА — то commit-и ҷорӣ (масалан дар
        # `approve_topup`) қисман навсозишударо гум накунад.
        _ensure_settings_row()
        row = db.get(TopupBonusSettings, _SETTINGS_ID)
        if row is None:  # pragma: no cover — ҳолати фавқулода
            raise TopupBonusError("Танзимоти бонус ёфт нашуд", 500)
    _cache_set(_CACHE_SETTINGS, json.dumps(_settings_to_dict(row), default=str))
    return row


def _ensure_settings_row() -> None:
    """Сатри танзимотро дар як session-и алоҳида месозад (идемпотент)."""
    from app.database import SessionLocal

    try:
        with SessionLocal() as session:
            if session.get(TopupBonusSettings, _SETTINGS_ID) is None:
                session.add(TopupBonusSettings(id=_SETTINGS_ID))
                session.commit()
    except Exception:  # noqa: BLE001
        logger.warning("Сохтани сатри танзимоти бонус ноком шуд", exc_info=True)


def _parse_quick_amounts(raw: str | None) -> list[int]:
    """JSON-и маблағҳои зуд → рӯйхати ададҳо (бо пешфарз)."""
    default = [10, 20, 50, 100, 300, 500]
    if not raw:
        return default
    try:
        parsed = json.loads(raw)
        values = [
            int(x)
            for x in (parsed if isinstance(parsed, list) else [])
            if isinstance(x, (int, float)) and int(x) > 0
        ]
        return sorted(set(values))[:12] or default
    except Exception:  # noqa: BLE001
        return default


def _dump_quick_amounts(value) -> str:
    """Аз рӯйхат / JSON-string → JSON-string барои DB."""
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except Exception:  # noqa: BLE001
            value = []
    if not isinstance(value, list):
        value = []
    values = sorted(
        {
            int(x)
            for x in value
            if isinstance(x, (int, float)) and int(x) > 0
        }
    )[:12]
    return json.dumps(values or [10, 20, 50, 100, 300, 500])


def _settings_to_dict(row: TopupBonusSettings) -> dict:
    def _num(value) -> float | None:
        return float(value) if value is not None else None

    return {
        "enabled": bool(row.enabled),
        "calc_mode": row.calc_mode or "highest",
        "first_topup_only": bool(row.first_topup_only),
        "daily_limit": _num(row.daily_limit),
        "monthly_limit": _num(row.monthly_limit),
        "min_wager": _num(row.min_wager),
        "promo_start": row.promo_start.isoformat() if row.promo_start else None,
        "promo_end": row.promo_end.isoformat() if row.promo_end else None,
        "reverse_on_refund": bool(row.reverse_on_refund),
        "summary_days": int(getattr(row, "summary_days", None) or 3),
        "quick_amounts": _parse_quick_amounts(getattr(row, "quick_amounts", None)),
    }


def _settings_from_dict(data: dict) -> TopupBonusSettings:
    """Барои кэш — танҳо read-only (commit НАМЕКУНАД)."""
    row = TopupBonusSettings(
        id=1,
        enabled=bool(data.get("enabled", False)),
        calc_mode=str(data.get("calc_mode") or "highest"),
        first_topup_only=bool(data.get("first_topup_only", False)),
        daily_limit=_opt_decimal(data.get("daily_limit")),
        monthly_limit=_opt_decimal(data.get("monthly_limit")),
        min_wager=_opt_decimal(data.get("min_wager")),
        promo_start=_opt_dt(data.get("promo_start")),
        promo_end=_opt_dt(data.get("promo_end")),
        reverse_on_refund=bool(data.get("reverse_on_refund", True)),
        summary_days=int(data.get("summary_days") or 3),
        quick_amounts=_dump_quick_amounts(data.get("quick_amounts")),
    )
    return row


def _opt_decimal(value) -> Decimal | None:
    if value in (None, "", "null"):
        return None
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):  # pragma: no cover
        return None


def _opt_dt(value) -> datetime | None:
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    try:
        text = str(value).replace("Z", "+00:00")
        parsed = datetime.fromisoformat(text)
        if parsed.tzinfo is not None:
            parsed = parsed.replace(tzinfo=None)
        return parsed
    except ValueError:  # pragma: no cover
        return None


def update_settings(db: Session, data: dict) -> TopupBonusSettings:
    """Навсозии танзимот аз ҷониби админ (як commit)."""
    # ⚠️ Аз база (на аз кэш) — кэш detached-ро навсозӣ намекунад
    row = db.get(TopupBonusSettings, _SETTINGS_ID)
    if row is None:
        _ensure_settings_row()
        row = db.get(TopupBonusSettings, _SETTINGS_ID)
        if row is None:  # pragma: no cover
            raise TopupBonusError("Танзимоти бонус ёфт нашуд", 500)
    if "enabled" in data:
        row.enabled = bool(data["enabled"])
    if "calc_mode" in data:
        mode = str(data["calc_mode"])
        if mode not in ("highest", "exact"):
            raise TopupBonusError("Режими ҳисоб нодуруст аст", 422)
        row.calc_mode = mode
    if "first_topup_only" in data:
        row.first_topup_only = bool(data["first_topup_only"])
    if "daily_limit" in data:
        row.daily_limit = _opt_decimal(data["daily_limit"])
    if "monthly_limit" in data:
        row.monthly_limit = _opt_decimal(data["monthly_limit"])
    if "min_wager" in data:
        row.min_wager = _opt_decimal(data["min_wager"])
    if "promo_start" in data:
        row.promo_start = _opt_dt(data["promo_start"])
    if "promo_end" in data:
        row.promo_end = _opt_dt(data["promo_end"])
    if "reverse_on_refund" in data:
        row.reverse_on_refund = bool(data["reverse_on_refund"])
    if "summary_days" in data:
        try:
            days_val = int(data["summary_days"])
        except (TypeError, ValueError):  # noqa: BLE001
            days_val = 3
        row.summary_days = max(1, min(90, days_val))
    if "quick_amounts" in data:
        row.quick_amounts = _dump_quick_amounts(data["quick_amounts"])
    db.commit()
    db.refresh(row)
    _cache_drop(_CACHE_SETTINGS)
    logger.info("⚙️ Танзимоти бонуси пур кардан нав шуд: %s", _settings_to_dict(row))
    return row


# =====================================================================
# 📊 САТҲҲО
# =====================================================================
def list_tiers(db: Session, *, active_only: bool = False) -> list[TopupBonusTier]:
    """Сатҳҳо бо кэши Redis (TTL 60s)."""
    if not active_only:
        return list(
            db.scalars(
                select(TopupBonusTier).order_by(
                    TopupBonusTier.min_amount.asc(), TopupBonusTier.id.asc()
                )
            ).all()
        )

    cached = _cache_get(_CACHE_TIERS)
    if cached:
        try:
            return [_tier_from_dict(d) for d in json.loads(cached)]
        except Exception:  # noqa: BLE001
            _cache_drop(_CACHE_TIERS)

    rows = list(
        db.scalars(
            select(TopupBonusTier)
            .where(TopupBonusTier.is_active.is_(True))
            .order_by(TopupBonusTier.min_amount.asc(), TopupBonusTier.id.asc())
        ).all()
    )
    _cache_set(
        _CACHE_TIERS,
        json.dumps([_tier_to_dict(t) for t in rows], default=str),
    )
    return rows


def _tier_to_dict(tier: TopupBonusTier) -> dict:
    # float барои JSON (FastAPI) — ҳисоби воқеӣ ҳамеша дар Decimal аст
    return {
        "id": tier.id,
        "min_amount": float(tier.min_amount),
        "bonus_amount": float(tier.bonus_amount),
        "is_active": bool(tier.is_active),
        "sort_order": tier.sort_order or 0,
    }


def _tier_from_dict(data: dict) -> TopupBonusTier:
    return TopupBonusTier(
        id=int(data["id"]),
        min_amount=_dec(data["min_amount"]),
        bonus_amount=_dec(data["bonus_amount"]),
        is_active=bool(data.get("is_active", True)),
        sort_order=int(data.get("sort_order") or 0),
    )


def create_tier(db: Session, *, min_amount, bonus_amount, is_active=True, sort_order=0) -> TopupBonusTier:
    minimum = _positive(min_amount)
    bonus = _positive(bonus_amount)
    exists = db.scalar(
        select(TopupBonusTier.id).where(TopupBonusTier.min_amount == minimum)
    )
    if exists is not None:
        raise TopupBonusError("Чунин сатҳ аллакай мавҷуд аст", 409)
    tier = TopupBonusTier(
        min_amount=minimum,
        bonus_amount=bonus,
        is_active=bool(is_active),
        sort_order=int(sort_order or 0),
    )
    db.add(tier)
    db.commit()
    db.refresh(tier)
    _cache_drop(_CACHE_TIERS)
    return tier


def update_tier(db: Session, tier_id: int, data: dict) -> TopupBonusTier:
    tier = db.get(TopupBonusTier, tier_id)
    if tier is None:
        raise TopupBonusError("Сатҳ ёфт нашуд", 404)
    if "min_amount" in data and data["min_amount"] is not None:
        tier.min_amount = _positive(data["min_amount"])
    if "bonus_amount" in data and data["bonus_amount"] is not None:
        tier.bonus_amount = _positive(data["bonus_amount"])
    if "is_active" in data and data["is_active"] is not None:
        tier.is_active = bool(data["is_active"])
    if "sort_order" in data and data["sort_order"] is not None:
        tier.sort_order = int(data["sort_order"])
    db.commit()
    db.refresh(tier)
    _cache_drop(_CACHE_TIERS)
    return tier


def delete_tier(db: Session, tier_id: int) -> None:
    tier = db.get(TopupBonusTier, tier_id)
    if tier is None:
        raise TopupBonusError("Сатҳ ёфт нашуд", 404)
    db.delete(tier)
    db.commit()
    _cache_drop(_CACHE_TIERS)


# =====================================================================
# 🧮 ҲИСОБИ БОНУС (сервер ҳисоб мекунад — фронт танҳо нишон медиҳад)
# =====================================================================
def compute_bonus(
    amount, tiers: list[TopupBonusTier], calc_mode: str = "highest"
) -> tuple[TopupBonusTier | None, Decimal]:
    """Баландтарин сатҳи мувофиқ (ё танҳо баробарӣ дар режими `exact`)."""
    value = _dec(amount)
    candidates = [t for t in tiers if _dec(t.min_amount) <= value]
    if calc_mode == "exact":
        candidates = [t for t in candidates if _dec(t.min_amount) == value]
    if not candidates:
        return None, Decimal("0.00")
    tier = max(candidates, key=lambda t: (_dec(t.min_amount), t.id or 0))
    return tier, _dec(tier.bonus_amount)


def preview(db: Session, amount) -> dict:
    """Пешниҳод барои фронт: {enabled, bonus, tier_id, total}."""
    value = _dec(amount)
    settings = get_settings(db)
    tiers = list_tiers(db, active_only=True)
    tier, bonus = compute_bonus(value, tiers, settings.calc_mode)
    if not settings.enabled:
        bonus = Decimal("0.00")
        tier = None
    return {
        "amount": value,
        "enabled": bool(settings.enabled),
        "tier_id": tier.id if tier else None,
        "bonus": bonus,
        "total": value + bonus,
    }


# =====================================================================
# 🛡️ САНҶИШҲО ПЕШ АЗ ДОДАНИ БОНУС
# =====================================================================
def _is_frozen(db: Session, user_id: int) -> bool:
    frozen = db.get(TopupBonusFreeze, user_id)
    return bool(frozen and frozen.frozen)


def _approved_count(db: Session, user_id: int, exclude_id: int | None = None) -> int:
    stmt = select(func.count(BalanceRequest.id)).where(
        BalanceRequest.user_id == user_id,
        BalanceRequest.status == BalanceRequestStatus.APPROVED,
    )
    if exclude_id is not None:
        stmt = stmt.where(BalanceRequest.id != exclude_id)
    return int(db.scalar(stmt) or 0)


def _bonus_sum_since(db: Session, user_id: int, since: datetime) -> Decimal:
    total = db.scalar(
        select(func.coalesce(func.sum(TopupBonusGrant.bonus_amount), 0)).where(
            TopupBonusGrant.user_id == user_id,
            TopupBonusGrant.status == "credited",
            TopupBonusGrant.created_at >= since,
        )
    )
    return _dec(total or 0)


def _dushanbe_day_start(now: datetime) -> datetime:
    """Оғози рӯз ба вақти Душанбе (UTC+5) → баргардани UTC."""
    try:
        from app.services.daily_bonus import get_dushanbe_day_range

        start, _end = get_dushanbe_day_range(now)
        return start
    except Exception:  # noqa: BLE001 — fallback: нимишаби UTC
        logger.debug("get_dushanbe_day_range ноком", exc_info=True)
        return now.replace(hour=0, minute=0, second=0, microsecond=0)


def _month_start(now: datetime) -> datetime:
    return now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def evaluate_bonus(db: Session, req: BalanceRequest) -> dict | None:
    """Оё барои ин пуркунии бонус ҳаст? → {"tier", "bonus"} ё None.

    ҲЕҘ ГОҲ хатогӣ намедиҳад — танҳо None бармегардонад (бонус
    ғайрифаъол шуданаш бояд пуркуниро вайрон накунад).
    """
    try:
        if req.user_id is None:
            return None
        settings = get_settings(db)
        if not settings.enabled:
            return None
        if _is_frozen(db, req.user_id):
            logger.info("🧊 Бонуси пур кардан барои user=%s манъ аст", req.user_id)
            return None

        now = datetime.utcnow()
        if settings.promo_start and now < settings.promo_start:
            return None
        if settings.promo_end and now > settings.promo_end:
            return None

        if settings.first_topup_only and _approved_count(
            db, req.user_id, exclude_id=req.id
        ) > 0:
            return None

        tiers = list_tiers(db, active_only=True)
        tier, bonus = compute_bonus(req.amount_tjs, tiers, settings.calc_mode)
        if tier is None or bonus <= Decimal("0.00"):
            return None

        if settings.daily_limit is not None:
            used = _bonus_sum_since(db, req.user_id, _dushanbe_day_start(now))
            if used + bonus > _dec(settings.daily_limit):
                logger.info(
                    "⏳ Лимити рӯзонаи бонус (user=%s): %s + %s > %s",
                    req.user_id, used, bonus, settings.daily_limit,
                )
                return None

        if settings.monthly_limit is not None:
            used = _bonus_sum_since(db, req.user_id, _month_start(now))
            if used + bonus > _dec(settings.monthly_limit):
                logger.info(
                    "⏳ Лимити моҳонаи бонус (user=%s): %s + %s > %s",
                    req.user_id, used, bonus, settings.monthly_limit,
                )
                return None

        return {"tier": tier, "bonus": bonus}
    except Exception:  # noqa: BLE001 — бонус ҳеҷ гоҳ пуркуниро вайрон намекунад
        logger.exception("Ҳисоби бонуси пур кардан ноком шуд (req=%s)", req.id)
        return None


# =====================================================================
# ➕ ДОДАНИ БОНУС — ДАР ЯК TRANSACTION бо пуркунии баланс
# =====================================================================
def credit_topup(
    db: Session,
    *,
    req: BalanceRequest,
    admin_id: int,
    via: str = "web",
) -> tuple[User, TopupBonusGrant | None]:
    """Пуркунӣ (+ бонус) ДАР ЯК transaction бо қулфи сатри корбар.

    • Қулфи сатри User (SELECT ... FOR UPDATE) → ҳамзамонӣ бехатар
    • Агар бонус аз сабаби такрор (UNIQUE) нодуруст шавад → танҳо
      SAVEPOINT бармегардад, пуркуниро вайрон НАМЕКУНАД
    • Як commit → ё ҳама, ё ҳеҷ
    """
    amount = _dec(req.amount_tjs)
    if req.user_id is None:
        raise TopupBonusError("Корбари дархост ёфт нашуд", 404)

    # 🛡️ Идемпотентӣ: ҳолат ПЕШ аз пул — дахолати такрорӣ 409 мегирад
    if req.status != BalanceRequestStatus.PENDING:
        raise TopupBonusError("Дархост аллакай ҳал шудааст", 409)

    decision = evaluate_bonus(db, req)

    # Қабл аз сабти бонус — pending-ҳои берунӣ flush
    db.flush()

    user = wallet._load_user_for_update(db, req.user_id)
    old_balance = wallet._to_decimal(user.balance or 0)

    grant: TopupBonusGrant | None = None
    bonus = Decimal("0.00")
    if decision is not None:
        bonus = decision["bonus"]
        settings = get_settings(db)
        wager_required = (
            _dec(settings.min_wager) if settings.min_wager is not None else None
        )
        grant = TopupBonusGrant(
            user_id=req.user_id,
            balance_request_id=req.id,
            tier_id=decision["tier"].id,
            topup_amount=amount,
            bonus_amount=bonus,
            balance_after=old_balance + amount + bonus,
            status="credited",
            wager_required=wager_required,
            admin_id=admin_id,
        )
        try:
            with db.begin_nested():  # SAVEPOINT
                db.add(grant)
                db.flush()
        except IntegrityError:
            # Такрори callback / ду дархости ҳамзамон → бонус додан НАМЕШАВАД
            logger.warning(
                "⚠️ Бонуси дубра барои дархости #%s — нодида гирифта шуд", req.id
            )
            grant = None
            bonus = Decimal("0.00")

    user.balance = old_balance + amount + bonus

    wallet._write_entry(
        db,
        user=user,
        kind=BalanceTransactionKind.CREDIT,
        amount=amount,
        reason=f"Дархости пур кардан #{req.id} ({via})",
        admin_id=admin_id,
    )

    if grant is not None:
        grant.balance_after = user.balance
        wallet._write_entry(
            db,
            user=user,
            kind=BalanceTransactionKind.BONUS,
            amount=bonus,
            reason=f"Бонус барои пур кардан #{req.id}: +{bonus} sm",
            admin_id=admin_id,
        )

    # 🔄 Ҳолати дархост + audit — ДАР ҲАМИН transaction (бо пул)
    req.status = BalanceRequestStatus.APPROVED
    req.decided_by_id = admin_id
    req.decided_at = datetime.utcnow()
    from app.models import AuditLog

    db.add(
        AuditLog(
            admin_id=admin_id,
            action="topup_approve",
            entity="balance_request",
            entity_id=str(req.id),
            details=f"+{amount} TJS | user={req.user_id} | {via}",
        )
    )

    db.commit()
    db.refresh(user)

    # 📊 Кэши summary-и ин корбар → трекер дар саҳифа ФАВРӢ нав мешавад
    _drop_user_summary_cache(req.user_id)

    if grant is not None:
        logger.info(
            "🎁 Пуркунии #%s: +%s + бонус %s → %s (user=%s)",
            req.id, amount, bonus, user.balance, req.user_id,
        )
    else:
        logger.info(
            "💳 Пуркунии #%s: +%s → %s (user=%s, бе бонус)",
            req.id, amount, user.balance, req.user_id,
        )
    return user, grant


# =====================================================================
# 🔄 БОЗ ГИРИФТАНИ БОНУС (возвраткаи пуркуни)
# =====================================================================
def reverse_bonus(
    db: Session,
    *,
    req: BalanceRequest,
    admin_id: int | None = None,
    via: str = "web",
) -> TopupBonusGrant | None:
    """Боз гирифти бонус ҳангоми возвраткаи пуркуни.

    ⚠️ БЕ commit — commit-ро `revert_topup` (ҳамон transaction) мекунад,
    то баланс + бонус + ҳолат ҳамзамон тағйир ёбанд.
    """
    grant = db.execute(
        select(TopupBonusGrant)
        .where(TopupBonusGrant.balance_request_id == req.id)
        .with_for_update()
    ).scalar_one_or_none()
    if grant is None or grant.status != "credited":
        return None

    settings = get_settings(db)
    if not settings.reverse_on_refund:
        logger.info(
            "ℹ️ Боз гирифтани бонус барои #%s хомӯш аст (танзими админ)", req.id
        )
        return None

    value = _dec(grant.bonus_amount)
    if value <= Decimal("0.00"):
        return None

    user = wallet._load_user_for_update(db, grant.user_id)
    new_balance = wallet._to_decimal(user.balance or 0) - value
    user.balance = new_balance

    wallet._write_entry(
        db,
        user=user,
        kind=BalanceTransactionKind.BONUS,
        amount=-value,
        reason=f"Боз гирифтани бонуси пур кардан #{req.id} ({via})",
        admin_id=admin_id,
    )

    grant.status = "reversed"
    grant.reversed_at = datetime.utcnow()
    grant.reversed_by_id = admin_id
    db.flush()

    logger.info(
        "🔄 Бонуси #%s боз гирифта шуд: −%s → %s (user=%s)",
        req.id, value, new_balance, grant.user_id,
    )
    return grant


# =====================================================================
# 🔒 ПУЛҲОИ БОНУСИ ҚУФЛШУДА (min_wager)
# =====================================================================
def held_bonus(db: Session, user_id: int) -> Decimal:
    """Маблағи бонусе, ки ҳанӯз шарти вагерро иҷро накардааст.

    Агар `min_wager` хомӯш бошад (пешфарз) → 0 → ҳеҷ тағйир дар
    рафтори фармоишҳо.
    """
    try:
        settings = get_settings(db)
        if settings.min_wager is None or _dec(settings.min_wager) <= 0:
            return Decimal("0.00")
        required = _dec(settings.min_wager)

        grants = db.scalars(
            select(TopupBonusGrant).where(
                TopupBonusGrant.user_id == user_id,
                TopupBonusGrant.status == "credited",
            )
        ).all()
        total = Decimal("0.00")
        for grant in grants:
            since = grant.created_at or datetime.utcnow()
            wagered = db.scalar(
                select(func.coalesce(func.sum(func.abs(BalanceTransaction.amount)), 0)).where(
                    BalanceTransaction.user_id == user_id,
                    BalanceTransaction.kind == BalanceTransactionKind.DEBIT,
                    BalanceTransaction.created_at >= since,
                )
            )
            wagered_dec = _dec(wagered or 0)
            if wagered_dec < required:
                total += _dec(grant.bonus_amount)
        return total
    except Exception:  # noqa: BLE001 — ҲЕҘ ГОҲ фармоишро банд накунад
        logger.exception("held_bonus ноком шуд (user=%s)", user_id)
        return Decimal("0.00")


# =====================================================================
# 📜 ТАЪРИХ / ОМОР / ФРИЗ
# =====================================================================
def user_history(
    db: Session, user_id: int, *, limit: int = 20, offset: int = 0
) -> tuple[list[dict], int]:
    limit = max(1, min(limit, 100))
    offset = max(0, offset)
    total = int(
        db.scalar(
            select(func.count(TopupBonusGrant.id)).where(
                TopupBonusGrant.user_id == user_id
            )
        )
        or 0
    )
    rows = db.scalars(
        select(TopupBonusGrant)
        .where(TopupBonusGrant.user_id == user_id)
        .order_by(TopupBonusGrant.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [_grant_out(g) for g in rows], total


def _grant_out(grant: TopupBonusGrant) -> dict:
    return {
        "id": grant.id,
        "user_id": grant.user_id,
        "balance_request_id": grant.balance_request_id,
        "topup_amount": grant.topup_amount,
        "bonus_amount": grant.bonus_amount,
        "balance_after": grant.balance_after,
        "status": grant.status,
        "created_at": grant.created_at.isoformat() if grant.created_at else None,
        "reversed_at": (
            grant.reversed_at.isoformat() if grant.reversed_at else None
        ),
    }


def admin_grants(
    db: Session, *, limit: int = 30, offset: int = 0, user_id: int | None = None
) -> tuple[list[dict], int]:
    limit = max(1, min(limit, 100))
    offset = max(0, offset)
    conditions = []
    if user_id is not None:
        conditions.append(TopupBonusGrant.user_id == user_id)
    total = int(
        db.scalar(select(func.count(TopupBonusGrant.id)).where(*conditions)) or 0
    )
    rows = db.scalars(
        select(TopupBonusGrant)
        .where(*conditions)
        .order_by(TopupBonusGrant.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    user_ids = {g.user_id for g in rows}
    users = {}
    if user_ids:
        for u in db.scalars(select(User).where(User.id.in_(user_ids))).all():
            users[u.id] = u

    items = []
    for g in rows:
        item = _grant_out(g)
        u = users.get(g.user_id)
        item["user_label"] = (
            (u.phone or u.username or u.full_name or f"#{u.id}") if u else f"#{g.user_id}"
        )
        items.append(item)
    return items, total


# =====================================================================
# 📊 3-РӮЗИ ПУР КАРДАН (UI tracker: Home BonusCard + Profile)
# =====================================================================
def _drop_user_summary_cache(user_id: int | None) -> None:
    """Кэши summary-и корбарро пок мекунад → трекер ФАВРӢ нав мешавад."""
    if user_id is None:
        return
    keys = [f"topupbonus:summary:{user_id}:{n}" for n in range(1, 91)]
    client = _redis()
    if client is not None:
        try:
            client.delete(*keys)  # type: ignore[attr-defined]
            return
        except Exception:  # noqa: BLE001
            logger.debug("Redis DEL (summary) ноком", exc_info=True)
    with _local_lock:
        for key in keys:
            _local_cache.pop(key, None)


_SUMMARY_TTL = 10  # «чанд сония» — трекер бояд зуд нав шавад

def summary(db: Session, user_id: int, *, days: int | None = None) -> dict:
    """📊 Ҳамоёби 3-рӯзи пур кардан (Имрӯз / Дирӯз / 2 рӯз пеш).

    ТАНҲО approved top-upҳо (user + status=approved) ба рӯзи Душанбе
    (Asia/Dushanbe, UTC+5:30) агрегат мекунанд. Фронт ДАР ҶОДДА МЕҲНА
    БА SERVER-И ХИСОБ МЕКУНАД.
    """
    settings = get_settings(db)
    n = int(days if days is not None else (getattr(settings, "summary_days", None) or 3))
    n = max(1, min(90, n))

    cache_key = f"topupbonus:summary:{user_id}:{n}"
    cached = _cache_get(cache_key)
    if cached:
        try:
            return json.loads(cached)
        except Exception:  # noqa: BLE001
            _cache_drop(cache_key)

    now = datetime.utcnow()
    day_start = _dushanbe_day_start(now)
    start = day_start - timedelta(days=(n - 1))
    rows = db.scalars(
        select(BalanceRequest)
        .where(
            BalanceRequest.user_id == user_id,
            BalanceRequest.status == BalanceRequestStatus.APPROVED,
            BalanceRequest.created_at >= start,
        )
        .order_by(BalanceRequest.created_at.asc())
    ).all()

    tiers = list_tiers(db, active_only=True)
    series: list[dict] = []
    total_amount = Decimal("0.00")
    total_bonus = Decimal("0.00")
    for i in range(n):
        day_begin = start + timedelta(days=i)
        day_end = day_begin + timedelta(days=1)
        day_reqs = [
            r
            for r in rows
            if (r.created_at or day_end) >= day_begin and (r.created_at or day_end) < day_end
        ]
        day_amount = Decimal("0.00")
        day_bonus = Decimal("0.00")
        for r in day_reqs:
            amt = _dec(r.amount_tjs)
            tier, bonus = compute_bonus(amt, tiers, settings.calc_mode)
            bonus_dec = _dec(bonus) if (tier is not None and _dec(bonus) > Decimal("0.00")) else Decimal("0.00")
            if not settings.enabled:
                bonus_dec = Decimal("0.00")
            day_amount += amt
            day_bonus += bonus_dec
        total_amount += day_amount
        total_bonus += day_bonus
        series.append(
            {
                "index": i,
                "label": ("Имрӯз" if i == n - 1 else "Дирӯз" if i == n - 2 else f"{n - 1 - i} рӯз пеш"),
                "amount": float(day_amount),
                "bonus": float(day_bonus),
                "count": len(day_reqs),
                "topped_up": len(day_reqs) > 0,
            }
        )

    payload = {
        "days": n,
        "total_amount": float(total_amount),
        "total_bonus": float(total_bonus),
        "series": series,
    }
    _cache_set(cache_key, json.dumps(payload, default=str), ttl=_SUMMARY_TTL)
    return payload


def stats(db: Session) -> dict:
    """Омор: умумӣ + бонусҳои рӯзона (14 рӯзи охир)."""
    total_granted = db.scalar(
        select(func.count(TopupBonusGrant.id)).where(
            TopupBonusGrant.status == "credited"
        )
    )
    total_amount = db.scalar(
        select(func.coalesce(func.sum(TopupBonusGrant.bonus_amount), 0)).where(
            TopupBonusGrant.status == "credited"
        )
    )
    total_topups = db.scalar(
        select(func.coalesce(func.sum(BalanceRequest.amount_tjs), 0)).where(
            BalanceRequest.status == BalanceRequestStatus.APPROVED
        )
    )
    topups_count = db.scalar(
        select(func.count(BalanceRequest.id)).where(
            BalanceRequest.status == BalanceRequestStatus.APPROVED
        )
    )

    since = datetime.utcnow() - timedelta(days=13)
    by_day_rows = db.execute(
        select(
            func.date(TopupBonusGrant.created_at),
            func.count(TopupBonusGrant.id),
            func.coalesce(func.sum(TopupBonusGrant.bonus_amount), 0),
        )
        .where(TopupBonusGrant.created_at >= since)
        .group_by(func.date(TopupBonusGrant.created_at))
        .order_by(func.date(TopupBonusGrant.created_at))
    ).all()

    return {
        "grants_count": int(total_granted or 0),
        "bonus_paid": _dec(total_amount or 0),
        "topups_amount": _dec(total_topups or 0),
        "topups_count": int(topups_count or 0),
        "by_day": [
            {"day": str(day), "count": int(cnt), "amount": _dec(amount or 0)}
            for day, cnt, amount in by_day_rows
        ],
    }


def user_total_bonus(db: Session, user_id: int) -> Decimal:
    total = db.scalar(
        select(func.coalesce(func.sum(TopupBonusGrant.bonus_amount), 0)).where(
            TopupBonusGrant.user_id == user_id,
            TopupBonusGrant.status == "credited",
        )
    )
    return _dec(total or 0)


def set_freeze(
    db: Session, user_id: int, *, frozen: bool, reason: str | None = None
) -> TopupBonusFreeze:
    row = db.get(TopupBonusFreeze, user_id)
    if row is None:
        row = TopupBonusFreeze(user_id=user_id, frozen=frozen, reason=reason)
        db.add(row)
    else:
        row.frozen = frozen
        row.reason = reason
    db.commit()
    db.refresh(row)
    logger.info(
        "%s бонуси пур кардан барои user=%s",
        "🧊 Манъ" if frozen else "✅ Барқарор",
        user_id,
    )
    return row


def reverse_grant_manually(
    db: Session, grant_id: int, *, admin_id: int
) -> TopupBonusGrant:
    """Боз гирифти дастии бонус аз ҷониби админ (идемпотент)."""
    grant = db.execute(
        select(TopupBonusGrant)
        .where(TopupBonusGrant.id == grant_id)
        .with_for_update()
    ).scalar_one_or_none()
    if grant is None:
        raise TopupBonusError("Сабти бонус ёфт нашуд", 404)
    if grant.status != "credited":
        raise TopupBonusError("Бонус аллакай боз гирифта шудааст", 409)

    value = _dec(grant.bonus_amount)
    user = wallet._load_user_for_update(db, grant.user_id)
    user.balance = wallet._to_decimal(user.balance or 0) - value
    wallet._write_entry(
        db,
        user=user,
        kind=BalanceTransactionKind.BONUS,
        amount=-value,
        reason=f"Боз гирифтани дастии бонус (сабт #{grant.id})",
        admin_id=admin_id,
    )
    grant.status = "reversed"
    grant.reversed_at = datetime.utcnow()
    grant.reversed_by_id = admin_id
    db.commit()
    db.refresh(grant)
    _drop_user_summary_cache(grant.user_id)
    logger.info("🗑️ Бонуси #%s дастӣ боз гирифта шуд (админ=%s)", grant.id, admin_id)
    return grant
