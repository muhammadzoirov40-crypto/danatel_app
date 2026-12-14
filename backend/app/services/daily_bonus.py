"""
🎁 БОНУСИ РӮЗОНАИ ХАРИД (Daily Purchase Bonus).

Қоидаҳо:
  • Ҳисоби рӯз = ҷамъи фармоишҳои ``status="paid"`` дар як рӯзи
    тақвимии Asia/Dushanbe (UTC+5): аз 00:00 то 23:59:59.
  • Ҳар сатҳ (tier) танҳо ЯК ДАФЪА дар як рӯз дода мешавад —
    қулфи UNIQUE(user_id, tier_id, bonus_date) дублро ғайримумкин мекунад.
  • Ҳамаи амалҳо ДАР ЯК transaction бо қулфи сатри User (SELECT ... FOR UPDATE)
    → ду фармоиши ҳамзамон "paid" бонусро дубл намедиҳанд.
  • Ҳар бонус ҳамчун тағйири оддии баланс (kind="bonus") сабт мешавад.

⚠️ Агар фармоиш БАЪДТАР бекор шавад, бонусҳои аллакай додашуда
   БАРҚАРОР НАМЕШАВАНД — таърихи бонусҳо таърихӣ мемонад (содда нигаҳ
   доштан; ислоҳи дастӣ лозим аст).
"""
from __future__ import annotations

import logging
from datetime import date, datetime, time, timedelta, timezone
from app.time import utcnow
from decimal import Decimal

from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    BalanceTransactionKind,
    BalanceRequest,
    BalanceRequestStatus,
    BonusTier,
    DailyBonusClaim,
    Order,
    OrderStatus,
    User,
)
from app.services.wallet import _load_user_for_update, _to_decimal, _write_entry

logger = logging.getLogger("daily_bonus")

# Asia/Dushanbe — UTC+5, БЕ тағйири тобистона (Душанбе DST надорад)
DUSHANBE_TZ = timezone(timedelta(hours=5))


# =====================================================================
# 📅 ЮРИШИ РӮЗ
# =====================================================================
def get_dushanbe_day_range(now: datetime | None = None) -> tuple[datetime, datetime]:
    """
    (start_utc, end_utc) барои «имрӯз» дар Asia/Dushanbe.

    • ``now`` = aware datetime дар UTC (агар naive бошад → ҳамчун UTC).
    • Баргардон: naive UTC datetime — ҳамон услуби ``utcnow()``
      дар саросари барнома (муқоиса бо ``Order.created_at``).
    • end = 23:59:59.999999 Душанбе → фармоиши охирини рӯз низ дохил мешавад.
    """
    if now is None:
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    local = now.astimezone(DUSHANBE_TZ)
    start_local = datetime.combine(local.date(), time.min, tzinfo=DUSHANBE_TZ)
    end_local = datetime.combine(local.date(), time.max, tzinfo=DUSHANBE_TZ)
    return (
        start_local.astimezone(timezone.utc).replace(tzinfo=None),
        end_local.astimezone(timezone.utc).replace(tzinfo=None),
    )


def dushanbe_today(now: datetime | None = None) -> date:
    """Санаи ҷорӣ дар Душанбе (YYYY-MM-DD)."""
    if now is None:
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    return now.astimezone(DUSHANBE_TZ).date()


def next_dushanbe_midnight_iso(now: datetime | None = None) -> str:
    """Вақти барқарорсозии ҳисоб: оғози рӯзи нави Душанбе (ISO, aware)."""
    if now is None:
        now = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    local = now.astimezone(DUSHANBE_TZ)
    nxt = datetime.combine(local.date() + timedelta(days=1), time.min, tzinfo=DUSHANBE_TZ)
    return nxt.isoformat()


def _money_str(value: Decimal) -> str:
    """100.00 → "100", 100.50 → "100.5" (барои сабаби таърихӣ)."""
    s = f"{value:.2f}"
    return s.rstrip("0").rstrip(".") if "." in s else s


# =====================================================================
# 🎁 САНҶИШ ВА ДОДАНИ БОНУС
# =====================================================================
def check_and_grant_daily_bonus(
    user_id: int,
    db: Session,
    *,
    now: datetime | None = None,
) -> dict:
    """
    Ҷамъи хариди имрӯза → додани бонусҳои расида (идемпотент).

    ДАР ЯК transaction:
      1. Қулфи сатри User (SELECT ... FOR UPDATE)
      2. Ҷамъи фармоишҳои "paid" барои рӯзи Душанбе
      3. Сатҳҳои актив → ҳар сатҳе, ки расидааст ва ҳанӯз гирифта
         нашудааст → INSERT claim + БАЛАНС + сабти таърих (kind="bonus")

    Идемпотентӣ/муҳофизат аз ҳамзамонӣ:
      • аввал сатҳҳои аллакай додашуда санҷида мешаванд;
      • ҳамин тавр UNIQUE(user_id, tier_id, bonus_date) + SAVEPOINT →
        агар ду дархост ҳамзамон кӯшиш кунанд, танҳо ЯКЕ мегузарад,
        дигаре IntegrityError мегирад ва БЕ баланс мемонад.

    Баргардонидан: агар фармоиш баъдтар бекор шавад, бонусҳои додашуда
    барқарор намешаванд (содда нигаҳ доштан — таърихи бонусҳо таърихӣ).

    Баргардон:
      {
        "spent_today": Decimal,
        "today_date": "YYYY-MM-DD",
        "claimed_tier_ids": {int, ...},      # ҳамаи сатҳҳои имрӯз додашуда
        "granted": [                         # танҳо ДОДАШУДАИ ҲАМИН ДАРХОСТ
            {"tier_id", "threshold", "bonus", "amount"},
        ],
      }
    """
    start_utc, end_utc = get_dushanbe_day_range(now)
    today = dushanbe_today(now)

    # 1️⃣ Қулфи сатри User — ҳамзамонҳо пай дар пай мегузаранд
    user = _load_user_for_update(db, user_id)

    # 2️⃣ Ҷамъи хариди имрӯза (танҳо "paid", дар диапазони рӯз)
    # Ҷамъи хариди имрӯза (Order "paid") БАРОБАР бо топ-апи баланси имрӯза
    # (balance_requests "approved"). Ҳолатҳои pending/awaiting/rejected/
    # reverted/expired БАШМОР намешаванд. Рӯз = Asia/Dushanbe. Нарх натағифта.
    order_spent = db.scalar(
        select(func.coalesce(func.sum(Order.amount_tjs), 0)).where(
            Order.user_id == user_id,
            Order.status == OrderStatus.PAID,
            Order.created_at >= start_utc,
            Order.created_at <= end_utc,
        )
    )
    # топ-апи approved имрӯза: created_at Ё decided_at (approved_at) дар рӯз
    topup_spent = db.scalar(
        select(func.coalesce(func.sum(BalanceRequest.amount_tjs), 0)).where(
            BalanceRequest.user_id == user_id,
            BalanceRequest.status == BalanceRequestStatus.APPROVED,
            or_(
                and_(
                    BalanceRequest.created_at >= start_utc,
                    BalanceRequest.created_at <= end_utc,
                ),
                and_(
                    BalanceRequest.decided_at.isnot(None),
                    BalanceRequest.decided_at >= start_utc,
                    BalanceRequest.decided_at <= end_utc,
                ),
            ),
        )
    )
    spent_today = _to_decimal(order_spent or 0) + _to_decimal(topup_spent or 0)

    # 3️⃣ Сатҳҳои актив (аз хурд → калон)
    tiers = list(
        db.scalars(
            select(BonusTier)
            .where(BonusTier.is_active.is_(True))
            .order_by(BonusTier.threshold_amount.asc(), BonusTier.id.asc())
        ).all()
    )

    # Сатҳҳои аллакай додашудаи имрӯз
    claimed_ids = set(
        db.scalars(
            select(DailyBonusClaim.tier_id).where(
                DailyBonusClaim.user_id == user_id,
                DailyBonusClaim.bonus_date == today,
            )
        ).all()
    )

    granted: list[dict] = []

    # 4️⃣ Ҳар сатҳе, ки расидааст ва ҳанӯз дода нашудааст
    for tier in tiers:
        threshold = _to_decimal(tier.threshold_amount)
        bonus = _to_decimal(tier.bonus_amount)

        if spent_today < threshold:
            continue  # 99 < 100 → ҲЕҘ чиз намедиҳад
        if tier.id in claimed_ids:
            continue  # аллакай имрӯз дода шуд

        claim = DailyBonusClaim(
            user_id=user_id,
            tier_id=tier.id,
            bonus_date=today,
            amount_given=bonus,  # 📸 snapshot — тағйири минбаъдаи сатҳ
        )
        reason = f"Бонуси рӯзона: {_money_str(threshold)} сомонӣ"

        try:
            # SAVEPOINT → танҳо ин амалиёт бармегардад, агар дубл шавад
            with db.begin_nested():
                db.add(claim)
                db.flush()

                old_balance = _to_decimal(user.balance or 0)
                user.balance = old_balance + bonus
                # 📜 Таърихи баланс бо навъи "bonus" (ҳамон паттерни wallet)
                _write_entry(
                    db,
                    user=user,
                    kind=BalanceTransactionKind.BONUS,
                    amount=bonus,
                    reason=reason,
                )
                db.flush()
        except IntegrityError:
            # Дубл (ҳамзамонӣ) → ҳеҷ чиз навишта нашуд, гузарем
            logger.info(
                "Бонус дубл накарда шуд (user=%s tier=%s)", user_id, tier.id
            )
            claimed_ids.add(tier.id)
            continue

        claimed_ids.add(tier.id)
        granted.append(
            {
                "tier_id": tier.id,
                "threshold": threshold,
                "bonus": bonus,
                "amount": bonus,
            }
        )

    # 5️⃣ ЯК commit барои ҲАМАИ амалҳо
    db.commit()
    db.refresh(user)

    if granted:
        total = sum((g["amount"] for g in granted), Decimal("0.00"))
        logger.info(
            "🎁 Бонуси рӯзона + %s → %s (user=%s, рӯз=%s)",
            total, user.balance, user_id, today,
        )

    return {
        "spent_today": spent_today,
        "today_date": today.isoformat(),
        "claimed_tier_ids": claimed_ids,
        "granted": granted,
    }


# =====================================================================
# 🪝 ЁРИРАСОН БАРОИ ҶОЙГИРКУНӢ ДАР ҶОИ ТАБДЛИ СТАТУС → "paid"
# =====================================================================
def safe_grant_daily_bonus(
    user_id: int | None,
    db: Session,
    *,
    order_id: int | None = None,
) -> None:
    """
    Додани бонуси рӯзона бо мӯҳри бехатар.

    • Корбари меҳмон (user_id=None) → чизе намекунад.
    • ҲЕҘ ГОҲ хатогиро ба ҷараёни пардохт намегузаронад:
      бонус ноком шуд → ROLLBACK + лог, статуси фармоиш аллакай
      commit шудааст ва бетағйир мемонад.
    """
    if not user_id:
        return
    try:
        check_and_grant_daily_bonus(user_id, db)
    except Exception:
        logger.exception(
            "Бонуси рӯзона додан ноком шуд (user=%s order=%s)",
            user_id,
            order_id,
        )
        try:
            db.rollback()
        except Exception:  # noqa: BLE001 — ҳолати вайрон аз худаш
            logger.exception("ROLLBACK ҳам ноком шуд (user=%s)", user_id)
