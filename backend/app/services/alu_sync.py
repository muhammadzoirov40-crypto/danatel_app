# -*- coding: utf-8 -*-
"""💠 Ҳамоҳангсозии худкори каталоги ALU (aluu.in) — бе дубликат.

Чӣ мекунад:
  1) ҳамаи маҳсулотҳои `provider='aluu'`-ро меёбад → коди ALU аз sku
     (`pubgm|1800` → `pubgm`) ва минтақа аз маҳсулотҳои ҳамон код;
  2) барои ҳар код бастаҳои ЗИНДАи ALU-ро мегирад:
     `GET /api/store/products/<code>` (ройгон) бо пейсинг (0.6s),
     нахи кам (3) ва интизори умумӣ ҳангоми 429 — IP-ро мепазад;
  3) НАРХИ ХАРИД  cost_tjs = ALU$ × cost_rate;
  4) НАРХИ ФУРӮШ аз рӯи pricing_mode:
       · "preserve" — танҳо вақте ки нархи ALU воқеан иваз шуд.
         Синхрони АВВАЛ = база (alu_usd пур мешавад, вале нархи дастӣ
         ҲЕҶ ГОҲ тағйир намеёбад) → мавҷудияти шумо ҳифз мешавад;
       · "rate"     — price = ALU$ × retail_rate;
       · "markup"   — price = харид × (1 + markup_percent/100) + markup_fixed
         (наценкаи ФОИЗӢ + ФИКСИРАВИДА);
  5) бастаҳои НАВ аз ALU → илова мешаванд; UNIQUE(game_id, sku) →
     дубликат фавран номумкин аст;
  6) сутуни `alu_usd` ҳамеша нав мешавад → дар синхрони баъдӣ танҳо
     фарқияти воқеӣ кор карда мешавад;
  7) ҳамаи тағйирот → ЯК хулоса дар AuditLog (на ҳазор сатр).

Хатогӣ ҲЕҶ ГОҲ оғози барнамаро вайрон намекунад: log + stats["errors"].
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime
from app.time import utcnow
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import AluSettings, AuditLog, Game, Product
from app.services.delivery import _alu, _alu_configured

logger = logging.getLogger("alu_sync")

# ── Хатҳои ALU бо минтақа/режими гуногун ( porównaӣ нест, вале барои
#    харидор бояд аз ҳам фарқ кунанд → ба ном иловакарда мешавад) ──────
# ⚠️ `mlbb_ru` дигар дар ин рӯйхат НЕСТ: 14.12.2026 хати `mlbb` ба минтақаи
#    «MLBB Кыргызстан, Беларусь» бурда шуд → ҳар ду хат минтақаи ХУДИ доранд
#    ва ба иловакаи «(Russia)» ниёз нест (дар «MLBB RUSSIA» танҳо mlbb_ru мемонад).
VARIANT_QUAL: dict[str, str] = {
    "bloodstrikeme": "MENA",
    "genshin_un": "USA",
    "reverse_1999_jp": "Japan",
    "garena_undawn": "SEA",
}


def bare_name(name: str | None) -> str:
    """Номи «холис» барои муқоисаи дубликат байни ХАТҲОИ ГУНУНГИ таъминот.

    «110 алмос», «FF 110 Diamonds», «110 Diamonds» → ҳамон калид.
    Сифатҳои (MENA)/(USA)/… низ бароварда мешаванд.
    """
    s = (name or "").strip()
    s = re.sub(r"\s*\((?:MENA|USA|Japan|SEA|Russia|Global)\)\s*$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"^ff\s+", "", s, flags=re.IGNORECASE)
    return re.sub(r"[\W_]+", " ", s.lower(), flags=re.UNICODE).strip()

# ── Пейсинг барои 429 (муҳофизати IP дар ALU) ─────────────────────
# ALU барои IP-и мо «Too many requests» медиҳад. Аз ин рӯ:
#   · нахи кам (_SEM) + тафовут байни дархостҳо (_PACE);
#   · 429 → ВАҚТИ ИНТИЗОРИ УМУМӢ (_penalize) — ҳамаи кодҳо сабр мекунанд;
#   · маҳдудияти вақт (deadline) — синхрон ҲЕҶ ГОҲ бемаҳдуд намеравад.
_SEM = 3
_PACE = 0.6  # минимум байни дархостҳо (сония) → ~100 дархост/дақиқа
_COOLDOWN_FIRST = 20.0  # интизори аввал ҳангоми 429 (сония)
_COOLDOWN_MAX = 90.0  # баландтарин интизор

_pace_lock = asyncio.Lock()
_next_slot = 0.0  # вақти (monotonic) барои дархости нав
_cooldown_until = 0.0  # вақти (monotonic) то он ҷо 429 идома дорад
_sync_lock = asyncio.Lock()  # танҳо ЯК синхрон ҳамзамон (дастӣ + банақша)

# Охирин натиҷаи синхрон барои панели админ (зинда, дар хотира)
LAST_SYNC: dict = {"running": False}


async def _pace() -> None:
    """Сабр то вақти дархости нав (пейсинги умумӣ барои ҳамаи кодҳо)."""
    global _next_slot, _cooldown_until
    async with _pace_lock:
        now = time.monotonic()
        slot = max(_next_slot, _cooldown_until, now)
        _next_slot = slot + _PACE
    wait = slot - now
    if wait > 0:
        await asyncio.sleep(wait)


def _penalize(seconds: float) -> None:
    """429 → вақти интизори УМУМӢ (на танҳо барои ҳамон код)."""
    global _cooldown_until
    _cooldown_until = max(
        _cooldown_until, time.monotonic() + min(seconds, _COOLDOWN_MAX)
    )


# =====================================================================
# ⚙️ ТАНЗИМОТ
# =====================================================================


def get_settings(db: Session) -> AluSettings:
    """Як сатри танзимот (id=1). Аввалан сохта мешавад — бе дубликат."""
    row = db.get(AluSettings, 1)
    if row is None:
        row = AluSettings(id=1)
        db.add(row)
        try:
            db.commit()
        except Exception:  # noqa: BLE001 — ҳамзамонӣ: яке пештар сохт
            db.rollback()
            row = db.get(AluSettings, 1)
            if row is None:  # noqa: SIM114
                raise
    return row


def save_settings(db: Session, data: dict, *, admin_id: int | None = None) -> AluSettings:
    """Навсозии танзимот + AuditLog (кадом маълумот иваз шуд)."""
    row = get_settings(db)
    changes: list[str] = []
    for key in (
        "cost_rate",
        "retail_rate",
        "markup_percent",
        "markup_fixed",
        "pricing_mode",
        "auto_sync_hours",
        "add_new_packs",
    ):
        if key not in data or data[key] is None:
            continue
        new = data[key]
        if key == "pricing_mode":
            new = str(new)
            if new not in ("preserve", "rate", "markup"):
                raise ValueError("pricing_mode бояд preserve | rate | markup бошад")
        old = getattr(row, key)
        if key in ("pricing_mode", "add_new_packs"):
            changed = str(old) != str(new)
        else:
            # 11.0 vs 11 = якхела; танҳо воқеан ивазшуда нав мешавад
            changed = Decimal(str(old)) != Decimal(str(new))
        if changed:
            setattr(row, key, new)
            changes.append(f"{key}: {old} → {new}")
    row.updated_at = utcnow()
    if changes:
        db.add(
            AuditLog(
                admin_id=admin_id,
                action="alu_settings_changed",
                entity="alu_settings",
                entity_id="1",
                details="; ".join(changes)[:500],
            )
        )
    db.commit()
    db.refresh(row)
    return row


# =====================================================================
# 📥 ГИРИФТИ НАРХҲОИ ЗИНДАИ ALU
# =====================================================================


def _pack_row(item: dict) -> tuple[str, float]:
    """«providerDenom» + нархи $ аз як сатри /api/store/products/*."""
    denom = str(item.get("Pack") or item.get("providerDenom") or "").strip()
    try:
        usd = float(item.get("price") or 0)
    except (TypeError, ValueError):
        usd = 0.0
    return denom, usd


async def _get_store(
    code: str, *, tries: int = 2, deadline: float = 0.0
) -> dict | None:
    """GET /api/store/products/<code>. 429 → интизори умумӣ; дигар → None."""
    for attempt in range(tries):
        if deadline and time.monotonic() > deadline:
            return None  # вақт тӯл кашид → дигар кодҳо муҳимтаранд
        await _pace()  # пейсинг: як дархост дар як вақт
        try:
            return await _alu("GET", f"/api/v.1/products/{code}", timeout=25.0)
        except Exception as exc:  # noqa: BLE001
            msg = str(exc).lower()
            if "too many requests" in msg or "429" in msg:
                # 429 → ҳамаи кодҳо якҷо сабр мекунанд (на танҳо ҳамин)
                _penalize(_COOLDOWN_FIRST * (attempt + 1))
                continue
            logger.debug("alu_sync: %s → %s", code, str(exc)[:80])
            return None
    return None


async def fetch_alu_packs(
    codes: list[str], *, max_seconds: float = 600.0
) -> tuple[dict[tuple[str, str], float], set[str]]:
    """Нархи ҳамаи бастаҳо: {(code, denom): USD}. Натиҷа: (маълумот, ноком).

    `max_seconds` — сарфи вақти умумӣ: пас аз он кодҳои боқимонда ҳамчун
    ноком бармегарданд (синхрон ҲЕҶ ГОҲ бемаҳдуд намемонад).
    """
    started = time.monotonic()
    deadline = started + max_seconds
    prices: dict[tuple[str, str], float] = {}
    failed: set[str] = set()
    sem = asyncio.Semaphore(_SEM)

    def _fill(code: str, data: dict | None) -> None:
        if not data:
            return
        for it in data.get("data") or []:
            if not isinstance(it, dict):
                continue
            denom, usd = _pack_row(it)
            if denom and usd > 0:
                prices[(code, denom)] = usd

    async def one(code: str, *, tries: int = 2) -> None:
        async with sem:
            data = await _get_store(code, tries=tries, deadline=deadline)
        if not data:
            failed.add(code)
            return
        _fill(code, data)

    await asyncio.gather(*(one(c) for c in codes))

    # Гузариши дуюм: танҳо номуваффақҳо — як-ба-як, бо пейсинги умумӣ
    if failed:
        await asyncio.sleep(10)
        todo = sorted(failed)
        failed.clear()
        for i, code in enumerate(todo):
            if time.monotonic() > deadline - 5:
                failed.update(todo[i:])  # вақт тамом → боқимонда ноком
                break
            await one(code, tries=1)
    return prices, failed


# =====================================================================
# 🧮 ҲИСОБИ НАРХ (функцияи холис — бе шабака, бе БД → санҷиш осон)
# =====================================================================


def _q(value: Decimal) -> float:
    """Мудаввар то 2 рақам (пул дақиқ, бе хатогии float)."""
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def price_for(
    *,
    mode: str,
    usd: float,
    old_usd: float | None,
    current_price: float,
    cost: float,
    cost_rate: float,
    retail_rate: float,
    markup_percent: float,
    markup_fixed: float,
) -> float | None:
    """Нархи нави фурӯш. `None` = чизе иваз НАМЕШАВАД (ҳифзи нархи дастӣ).

    preserve + базаи аввал (old_usd is None) → None: синхрони аввал ҳеҷ
    нархи мавҷударо намесӯзад; танҳо сутуни alu_usd пур мешавад.
    """
    if mode == "rate":
        return _q(Decimal(str(usd)) * Decimal(str(retail_rate)))
    if mode == "markup":
        base = Decimal(str(cost)) if cost and cost > 0 else (
            Decimal(str(usd)) * Decimal(str(cost_rate))
        )
        return _q(
            base * (Decimal("1") + Decimal(str(markup_percent)) / Decimal("100"))
            + Decimal(str(markup_fixed))
        )
    # preserve
    if not old_usd or old_usd <= 0:
        return None
    if abs(usd - old_usd) < 1e-9:
        return None  # нархи ALU тағйир нодод → нархи мо низ намеравад
    return _q(
        Decimal(str(current_price)) * Decimal(str(usd)) / Decimal(str(old_usd))
    )


def cost_for(
    *,
    mode: str,
    usd: float,
    old_usd: float | None,
    current_cost: float,
    cost_rate: float,
) -> float | None:
    """Нархи харид. None = иваз намешавад.

    rate/markup: ҳамеша аз курси воқеии ALU$ → TJS (як табдил, бе наценкаи дукарата).
    preserve:    агар ALU$ тағйир наёфт → нигоҳ дошта мешавад; агар тағйир ёфт
                 → мутаносиб; агар холӣ буд → аз ALU пур мешавад.
    """
    fresh = _q(Decimal(str(usd)) * Decimal(str(cost_rate)))
    if mode in ("rate", "markup"):
        # Курси админ ягона манбаи ҳақиқат аст → ҳамеша аз ALU ҳисоб мекунем
        return fresh
    # preserve
    if current_cost and current_cost > 0:
        if old_usd and old_usd > 0 and abs(usd - old_usd) >= 1e-9:
            # хариди мавҷуд → ҳамон нисбат ҳифз мешавад (нархи дастӣ низ)
            return _q(
                Decimal(str(current_cost)) * Decimal(str(usd)) / Decimal(str(old_usd))
            )
        return None  # тағйире нест
    return fresh  # харид холӣ буд → аз ALU пур мешавад


def amount_of(denom: str) -> int:
    """Миқдор аз denom: «1800» → 1800, «10080» → 10080, «10+2» → 10."""
    m = re.search(r"(\d[\d,.]*)", str(denom or ""))
    if not m:
        return 0
    try:
        return int(re.sub(r"[^\d]", "", m.group(1)) or 0)
    except ValueError:
        return 0


# =====================================================================
# 🔄 СИНХРОНИЗАТСИЯ
# =====================================================================


def sync_running() -> bool:
    """Оё синхрон ҳозир иҷро дорад? (барои тугмаи «Синхрон» + /status)"""
    return _sync_lock.locked()


async def sync_catalog(
    db: Session,
    *,
    admin_id: int | None = None,
    actor: str = "auto",
) -> dict:
    """Синхрони пурраи каталоги ALU. Ҳамеша dict бармегардонад (ҳеҷ raise).

    Танҳо ЯК синхрон ҳамзамон иҷро мешавад (дастӣ + банақша → 429 нанисозад).
    """
    if _sync_lock.locked():
        return {
            "ok": False,
            "actor": actor,
            "errors": 1,
            "error": "ALU синхрон аллакай иҷро дорад — дертар аз нав кӯшиш кунед",
            "seconds": 0.0,
        }
    LAST_SYNC.clear()
    LAST_SYNC.update(
        {"running": True, "actor": actor, "started_at": utcnow().isoformat()}
    )
    res: dict = {"ok": False, "error": "натиҷа дастрас нест"}
    try:
        async with _sync_lock:
            res = await _sync_impl(db, admin_id=admin_id, actor=actor)
        return res
    finally:
        # охирин натиҷа барои /status (админ мебинад, ки чӣ шуд)
        LAST_SYNC.clear()
        LAST_SYNC.update(res)
        LAST_SYNC["running"] = False
        LAST_SYNC["finished_at"] = utcnow().isoformat()


async def _sync_impl(
    db: Session,
    *,
    admin_id: int | None = None,
    actor: str = "auto",
    max_seconds: float = 600.0,
) -> dict:
    started = time.time()
    stats: dict = {
        "ok": False,
        "actor": actor,
        "games": 0,
        "products": 0,
        "prices_updated": 0,
        "costs_updated": 0,
        "packs_added": 0,
        "missing": 0,
        "failed_games": 0,
        "errors": 0,
        "seconds": 0.0,
    }

    if not _alu_configured():
        stats["errors"] = 1
        stats["error"] = "ALU_API_KEY танзим нашудааст"
        return stats

    try:
        st = get_settings(db)
    except Exception as exc:  # noqa: BLE001
        stats["errors"] = 1
        stats["error"] = f"settings: {exc.__class__.__name__}"
        return stats

    # 1) кодҳои ALU + минтақаҳо аз маҳсулотҳои мавҷуда
    rows = db.execute(
        select(Product, Game)
        .join(Game, Game.id == Product.game_id)
        .where(Product.provider == "aluu", Product.sku != "")
    ).all()
    if not rows:
        stats["error"] = "provider='aluu' маҳсулот надорад"
        return stats

    codes: set[str] = set()
    region_by_code: dict[str, str] = {}
    # code → (game_id, sort_max)
    game_by_code: dict[str, tuple[int, int]] = {}
    for pr, game in rows:
        code, _, denom = (pr.sku or "").partition("|")
        if not code or not denom:
            continue
        codes.add(code)
        if pr.region and code not in region_by_code:
            region_by_code[code] = pr.region
        cur = game_by_code.get(code)
        game_by_code[code] = (game.id, max(cur[1], pr.sort_order or 0) if cur else (pr.sort_order or 0))

    # 2) нархи зиндаи ALU
    try:
        prices, failed = await fetch_alu_packs(sorted(codes), max_seconds=max_seconds)
    except Exception as exc:  # noqa: BLE001
        stats["errors"] = 1
        stats["error"] = f"fetch: {exc.__class__.__name__}"
        return stats
    stats["failed_games"] = len(failed)
    stats["games"] = len(codes)
    if not prices:
        stats["errors"] = 1
        stats["error"] = "ALU ҳеҷ нарх барнагардонд (429 / IP / quota)"
        return stats

    cost_rate = float(st.cost_rate)
    retail_rate = float(st.retail_rate)
    markup_percent = float(st.markup_percent)
    markup_fixed = float(st.markup_fixed)
    mode = str(st.pricing_mode or "preserve")

    def _effective_markup(pr: Product, game: Game | None) -> float:
        # приоритет: product -> game -> global
        if pr.markup_percent is not None:
            return float(pr.markup_percent)
        if game is not None and game.markup_percent is not None:
            return float(game.markup_percent)
        return float(markup_percent or 0)

    # 3) навсозии маҳсулотҳои мавҷуда
    seen: set[tuple[int, str]] = set()
    seen_name: set[tuple[int, str, str, int]] = set()  # (game_id, sku_code, normalized_name, amount)
    for pr, game in rows:
        code, _, denom = (pr.sku or "").partition("|")
        if not code or not denom:
            continue
        usd = prices.get((code, denom))
        if usd is None:
            stats["missing"] += 1
            continue
        seen.add((game.id, (pr.sku or "").lower()))
        seen_name.add((game.id, code.lower(), bare_name(pr.name_tj), int(pr.amount or 0)))
        stats["products"] += 1
        old_usd = float(pr.alu_usd) if pr.alu_usd is not None else None

        new_cost = cost_for(
            mode=mode,
            usd=usd,
            old_usd=old_usd,
            current_cost=float(pr.cost_tjs or 0),
            cost_rate=cost_rate,
        )
        if new_cost is not None and abs(new_cost - float(pr.cost_tjs or 0)) >= 0.01:
            pr.cost_tjs = new_cost
            stats["costs_updated"] += 1

        if mode == "markup":
            # Формулаи талабшуда: retail = cost_tjs * (1 + markup/100)
            pct = _effective_markup(pr, game)
            new_price = _q(Decimal(str(float(pr.cost_tjs or 0))) * (Decimal("1") + (Decimal(str(pct)) / Decimal("100"))))
        else:
            new_price = price_for(
                mode=mode,
                usd=usd,
                old_usd=old_usd,
                current_price=float(pr.price_tjs or 0),
                cost=float(pr.cost_tjs or 0),
                cost_rate=cost_rate,
                retail_rate=retail_rate,
                markup_percent=markup_percent,
                markup_fixed=markup_fixed,
            )
        if new_price is not None and abs(new_price - float(pr.price_tjs or 0)) >= 0.01:
            pr.price_tjs = new_price
            stats["prices_updated"] += 1

        pr.alu_usd = usd

    # 4) бастаҳои НАВ (бе дубликат — UNIQUE(game_id, sku) ҳифз мекунад)
    #    + анти-дубликат байни ХАТҲОИ ГУНУНГИ таъминот (aluu/fireloot/…):
    #    (game_id, минтақа, номи холис, amount) яккабор ягона мешавад.
    seen_any: set[tuple[int, str, str, int]] = set()
    gids = {info[0] for info in game_by_code.values()}
    if gids:
        for pr2 in db.scalars(
            select(Product).where(Product.is_active.is_(True), Product.game_id.in_(gids))
        ):
            seen_any.add((
                pr2.game_id,
                (pr2.region or "").strip().lower(),
                bare_name(pr2.name_tj),
                int(pr2.amount or 0),
            ))

    if st.add_new_packs:
        for (code, denom), usd in prices.items():
            info = game_by_code.get(code)
            if not info:
                continue  # бозӣ дар мо нест → танҳо дар импорт
            gid, sort_max = info
            sku_new = f"{code}|{denom}"
            if (gid, sku_new.lower()) in seen:
                continue
            game = db.get(Game, gid)
            unit = (game.currency_tj if game else "") or ""
            base_name = (
                f"{denom} {unit}".strip()
                if unit and re.fullmatch(r"\d+", denom)
                else denom
            )[:100]
            # хати variant (MENA/USA/…) → минтақа дар ном, то харидор фарқ кунад
            qual = VARIANT_QUAL.get(code.lower())
            name = f"{base_name} ({qual})" if qual else base_name
            amount = amount_of(denom)
            region = (region_by_code.get(code, "") or "").strip()
            norm_name = bare_name(name)
            # 1) ҳамон код + ҳамон ном + ҳамон amount → такрори баста
            if (gid, code.lower(), norm_name, amount) in seen_name:
                continue
            # 2) ҳамон бозӣ + ҳамон минтақа + ҳамон ном + amount (ҲАМАИ хатҳо)
            if (gid, region.lower(), norm_name, amount) in seen_any:
                stats["dup_blocked"] = stats.get("dup_blocked", 0) + 1
                continue
            cost_val = _q(Decimal(str(usd)) * Decimal(str(cost_rate)))
            price = _q(Decimal(str(usd)) * Decimal(str(retail_rate)))
            if mode == "markup":
                pct = float(game.markup_percent) if (game is not None and game.markup_percent is not None) else float(markup_percent or 0)
                price = _q(Decimal(str(cost_val)) * (Decimal("1") + Decimal(str(pct)) / Decimal("100")))
            sort_max += 1
            game_by_code[code] = (gid, sort_max)
            db.add(
                Product(
                    game_id=gid,
                    name_tj=name,
                    name_ru=name,
                    name_en=name,
                    name_uz=name,
                    price_tjs=price,
                    cost_tjs=cost_val,
                    amount=amount,
                    is_active=True,
                    is_popular=False,
                    sort_order=sort_max,
                    region=region,
                    sku=f"{code}|{denom}",
                    provider="aluu",
                    alu_usd=usd,
                )
            )
            seen.add((gid, sku_new.lower()))
            seen_name.add((gid, code.lower(), norm_name, amount))
            seen_any.add((gid, region.lower(), norm_name, amount))
            stats["packs_added"] += 1

    # 5) як хулоса ба журнал (ҳамаи тағйирот)
    changed = (
        stats["prices_updated"]
        + stats["costs_updated"]
        + stats["packs_added"]
    )
    if changed:
        try:
            db.add(
                AuditLog(
                    admin_id=admin_id,
                    action="alu_synced",
                    entity="catalog",
                    entity_id="aluu",
                    details=(
                        f"{actor}: {stats['products']} маҳсулот, "
                        f"{stats['prices_updated']} нарх, "
                        f"{stats['costs_updated']} харид, "
                        f"{stats['packs_added']} бастаи нав, "
                        f"{stats['missing']} наёфт, "
                        f"{stats['failed_games']} коди ноком (mode={mode})"
                    )[:500],
                )
            )
            db.commit()
        except Exception:  # noqa: BLE001
            db.rollback()
            logger.warning("alu_sync: AuditLog ноком", exc_info=True)

    stats["ok"] = stats["errors"] == 0
    stats["seconds"] = round(time.time() - started, 1)
    logger.info(
        "💠 ALU sync (%s): %s", actor,
        ", ".join(f"{k}={v}" for k, v in stats.items() if k not in ("ok", "actor")),
    )
    return stats


# =====================================================================
# 🕐 ҶАДВАЛИ ХУДКОР
# =====================================================================


async def alu_sync_loop() -> None:
    """Ҳар N соат (аз танзимот) синхрони худкор. ҲЕҶ ГОҲ намемурад."""
    from app.database import SessionLocal

    # аввал:90 сония сабр — иҷозат диҳед барнома барқарор шавад
    await asyncio.sleep(90)
    while True:
        hours = 6
        try:
            with SessionLocal() as db:
                hours = int(get_settings(db).auto_sync_hours or 0)
        except Exception:  # noqa: BLE001
            logger.warning("alu_sync: хондани танзимот ноком", exc_info=True)

        if hours <= 0:
            await asyncio.sleep(300)  # хомӯш → ҳар 5 дақиқа аз нав санҷ
            continue

        try:
            with SessionLocal() as db:
                res = await sync_catalog(db, actor="schedule")
            if not res.get("ok") and "аллакай иҷро" in str(res.get("error") or ""):
                await asyncio.sleep(300)  # синхрони дастӣ иҷро дорад → дертар
                continue
        except Exception:  # noqa: BLE001
            logger.warning("alu_sync: синхрони банақша ноком", exc_info=True)

        await asyncio.sleep(max(hours, 1) * 3600)
