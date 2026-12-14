"""
💳 Дархостҳои пур кардани баланс: қабул / радкунӣ / возвратка.

ЯК хидмат барои ҳам веб (админ-панел) ва ҳам боти Telegram —
дархост танҳо ЯК дафъа ҳал мешавад (бо қулфи сатр), пас аз қабул
баланс дар як transaction бо сабти таърих зиёд мешавад,
вазифаи возвратка маблағро боз мегирад (ҳолат: reverted).
"""
from __future__ import annotations

import logging
from datetime import datetime
from app.time import utcnow
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    AuditLog,
    BalanceRequest,
    BalanceRequestStatus,
    User,
)
from app.services import realtime, wallet
from app.services import topup_bonus

logger = logging.getLogger("topups")


def _notify(db, req: BalanceRequest) -> None:
    """Ҳам мизоҷ, ҳам панели админ огоҳ мешаванд (бе reload)."""
    realtime.publish(
        db,
        user_id=req.user_id,
        event="topup_updated",
        data={"request_id": req.id, "status": req.status},
    )
    try:
        realtime.publish_admin(
            db,
            event="topup_updated",
            data={
                "request_id": req.id,
                "status": req.status,
                "user_id": req.user_id,
                "amount": float(req.amount_tjs),
            },
        )
    except Exception:  # noqa: BLE001
        logger.debug("topup admin event ноком", exc_info=True)


# =====================================================================
# ❌ Хатогиҳо
# =====================================================================
class TopupError(Exception):
    """Пайдавии қабул/радкунии дархост."""

    status = 400

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        if status is not None:
            self.status = status


class TopupNotFound(TopupError):
    status = 404


class TopupAlreadyDecided(TopupError):
    status = 409


# =====================================================================
# 🔍 ЯРДАМЧӢҲО
# =====================================================================
def parse_amount(value) -> Decimal:
    """Санҷиши маблағи пардохти DC City: 10 … 1000 сомонӣ (маҳдудияти UI).

    Ҳамон маҳдудият дар фронт ҳам ҳаст (тугмаи пардохт ғайрифаъол мешавад),
    ин ҷо ҳамонро ҳимояи дуюм (server-side validation).
    """
    try:
        amount = Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError) as exc:
        raise TopupError("Маблағ нодуруст аст", 422) from exc
    if amount < Decimal("10"):
        raise TopupError("Маблағ бояд аз 10 сомонӣ кам набошад", 422)
    if amount > Decimal("1000"):
        raise TopupError("Маблағ аз 1000 сомонӣ зиёд набошад", 422)
    return amount


def _admin_for(db: Session, admin_user_id: int | None) -> int | None:
    """ID-и админ барои сабти таърих (аз Telegram — аккаунти пайвастшуда)."""
    if admin_user_id:
        return admin_user_id
    fallback = db.scalar(
        select(User).where(User.is_admin.is_(True)).order_by(User.id)
    )
    return fallback.id if fallback else None


def admin_id_for_chat(db: Session, chat_id: int | str) -> int | None:
    """Админ аз ID-и чати Telegram: аккаунти пайвастшуда → аввалин админ."""
    user = db.scalar(select(User).where(User.telegram_id == str(chat_id)))
    if user is not None and user.is_admin:
        return user.id
    return _admin_for(db, None)


def _load_locked(db: Session, request_id: int) -> BalanceRequest:
    """Дархост бо қулфи сатр (муқоисаи ҳамзамон аз веб ё Telegram)."""
    req = db.execute(
        select(BalanceRequest)
        .where(BalanceRequest.id == request_id)
        .with_for_update()
    ).scalar_one_or_none()
    if req is None:
        raise TopupNotFound("Дархост ёфт нашуд")
    return req


# =====================================================================
# ✅ ҚАБУЛ — баланс + маблағ
# =====================================================================
def approve_topup(
    db: Session,
    request_id: int,
    *,
    admin_user_id: int | None = None,
    via: str = "web",
) -> tuple[BalanceRequest, User]:
    """Ҷойгузинии ҳолат → approved + иловаи баланс дар ЯК transaction.

    Агар барнома аз веб ва ҳам аз Telegram ҳамзамон қабул кунад —
    яке TopupAlreadyDecided (409) мегирад, баланс ЯК бор зиёд мешавад.
    """
    req = _load_locked(db, request_id)
    if req.status == BalanceRequestStatus.AWAITING:
        raise TopupError("Корбари ҳанӯз чек навастодааст", 409)
    if req.status != BalanceRequestStatus.PENDING:
        raise TopupAlreadyDecided("Дархост аллакай ҳал шудааст")
    if req.user_id is None:
        raise TopupError("Корбари дархост ёфт нашуд", 404)

    admin_id = _admin_for(db, admin_user_id)

    # 💰 Пуркунӣ + бонус + ҳолати APPROVED + audit ДАР ЯК transaction.
    #    `credit_topup` ҳолатро аз PENDING → APPROVED мегузарад → дахолати
    #    такрорӣ (web/Telegram/пуш DC ҳамзамон) 409 мегирад ва баланс
    #    ЯК БОР зиёд мешавад.
    try:
        user, _grant = topup_bonus.credit_topup(
            db,
            req=req,
            admin_id=admin_id or 0,
            via=via,
        )
    except topup_bonus.TopupBonusError as exc:
        if exc.status == 409:
            raise TopupAlreadyDecided(str(exc)) from exc
        raise TopupError(str(exc), exc.status) from exc

    # 📧 Email-и огоҳинома (агар SMTP танзим бошад) — ҳеҷ гоҳ хатогӣ نакунад
    # 📡 Зиндаи обновит: мизоҷ (модал/таби дигар) фавран рӯйхат +
    #    баланси навро бе refresh мегирад (баъди commit ✓)
    _notify(db, req)

    if user.email:
        try:
            from app.services.email_service import send_balance_topup_email

            send_balance_topup_email(
                to_email=user.email,
                user_id=user.id,
                amount_added=float(req.amount_tjs),
                new_balance=float(user.balance),
                date_str=utcnow().strftime("%Y-%m-%d %H:%M"),
            )
        except Exception:  # noqa: BLE001
            logger.warning("Email-и огоҳинома ноком шуд (topup #%s)", req.id)

    logger.info(
        "💳 Дархости #%s қабул шуд (%s): +%s → %s",
        req.id, via, req.amount_tjs, user.balance,
    )
    db.refresh(req)
    return req, user


# =====================================================================
# ❌ РАД — баланс тағйир намеёбад
# =====================================================================
def reject_topup(
    db: Session,
    request_id: int,
    *,
    admin_user_id: int | None = None,
    via: str = "web",
) -> BalanceRequest:
    """Радкунии дархост — баланс ҲЕҶ гуна тағйир намеёбад."""
    req = _load_locked(db, request_id)
    if req.status == BalanceRequestStatus.AWAITING:
        raise TopupError("Корбари ҳанӯз чек навастодааст", 409)
    if req.status != BalanceRequestStatus.PENDING:
        raise TopupAlreadyDecided("Дархост аллакай ҳал шудааст")

    admin_id = _admin_for(db, admin_user_id)
    req.status = BalanceRequestStatus.REJECTED
    req.decided_by_id = admin_id
    req.decided_at = utcnow()
    db.add(
        AuditLog(
            admin_id=admin_id,
            action="topup_reject",
            entity="balance_request",
            entity_id=str(req.id),
            details=f"{req.amount_tjs} TJS | user={req.user_id} | {via}",
        )
    )
    db.commit()
    db.refresh(req)
    # 📡 Зиндаи обновит барои мизоҷи дар модали «Пур кардани баланс»
    _notify(db, req)
    logger.info("💳 Дархости #%s рад шуд (%s)", req.id, via)
    return req


# =====================================================================
# 🔄 ВОЗВРОТКА — боз гирифти маблағи қабулшуда
# =====================================================================
def revert_topup(
    db: Session,
    request_id: int,
    *,
    admin_user_id: int | None = None,
    via: str = "web",
) -> tuple[BalanceRequest, User]:
    """🔄 Боз гирифтан: approved → reverted + буриши маблағ аз баланс.

    Қоидаи соҳиб (27.10.2026): админ ҳамеша метавонад маблағи
    қабулшударо боз гирад — ҳатто агар баланси корбар нокифоя бошад,
    баланс манфӣ мешавад (фармоиш то барқарорсозӣ баста мешавад).
    Такроран боз гирифтан → 409.
    """
    req = _load_locked(db, request_id)
    if req.status == BalanceRequestStatus.REVERTED:
        raise TopupAlreadyDecided("Дархост аллакай боз гирифта шудааст")
    if req.status != BalanceRequestStatus.APPROVED:
        raise TopupError(
            "Боз гирифтан танҳо аз ҳолати «қабулшуда» мумкин аст", 409
        )
    if req.user_id is None:
        raise TopupError("Корбари дархост ёфт нашуд", 404)

    admin_id = _admin_for(db, admin_user_id)

    # Ҳолат + audit ПЕШ аз debit → як commit; агар debit ноком → ROLLBACK
    req.status = BalanceRequestStatus.REVERTED
    req.decided_by_id = admin_id
    req.decided_at = utcnow()
    db.add(
        AuditLog(
            admin_id=admin_id,
            action="topup_revert",
            entity="balance_request",
            entity_id=str(req.id),
            details=f"-{req.amount_tjs} TJS | user={req.user_id} | {via}",
        )
    )

    # 🎁 Боз гирифтани бонуси ин пуркуни (бе commit — ҳамон transaction
    #    бо буриши маблағ поёнтар commit мешавад → ҳама ё ҳеҷ)
    topup_bonus.reverse_bonus(db, req=req, admin_id=admin_id, via=via)

    user, _entry = wallet.debit_balance(
        db,
        user_id=req.user_id,
        amount=req.amount_tjs,
        reason=f"Боз гирифти дархости пур кардан #{req.id} ({via})",
        admin_id=admin_id,
        allow_negative=True,   # возвратка ҳамеша иҷро мешавад
    )

    # 📡 Зиндаи обновит: ҳолат + баланси хурдаи боз гирифташуда
    _notify(db, req)

    logger.info(
        "🔄 Дархости #%s боз гирифта шуд (%s): −%s → %s",
        req.id, via, req.amount_tjs, user.balance,
    )
    db.refresh(req)
    return req, user
