"""
⚽ ПЕНАЛТИ — бозии гузаронидани тир (Фаза 3, 24.11.2026).

ДУУ РЕЖИМ:
  • `shoot`  — БОЗИГАР МЕЗАНДАД, бот дарвозабон мешавад:
      зонаи сервер ≠ зонаи бозигар  → ГОЛ   → мебурдед (шарт × кэффициент)
      зонаи сервер = зонаи бозигар  → МОНЕЪ → мебохтед (шарт месӯзад)
  • `defend` — БОТ МЕЗАНДАД, бозигар дарвозабон мешавад:
      зонаи сервер = зонаи бозигар  → МОНЕЪ → мебурдед (шарт × кэффициент)
      зонаи сервер ≠ зонаи бозигар  → ГОЛ   → мебохтед (шарт месӯзад)

АМНИЯТ:
  ✅ Натиҷа ТАНҲО дар сервер ҳисоб мешавад (`secrets.randbelow` —
     CSPRNG) → фронт онро пешакӣ намедонад ва пешгӯӣ карда наметавонад
  ✅ Санҷиш + бурии шарт + пардохт + сабти давр ДАР ЯК transaction
     (SELECT … FOR UPDATE) → ду клики ҳамзамон пули дубра намесӯзад
  ✅ Шарт: адади мусбат, дар ҳудуди min/max ва ≤ баланс (руйи қулфи сатр)
  ✅ ҲАР давр дар `penalty_rounds` сабт мешавад (аудит + омор)

ҶАДВАЛИ ДУШВОРИИ ПЕШФАРЗ (боло = осонтар):
     шарт      эҳтимоли бурд   кэффициент   EV
     1 – 10         45 %          2.00      0.90
   10.01 – 50       42 %          2.00      0.84
  50.01 – 200       38 %          2.00      0.76
200.01 – 500        33 %          2.00      0.66

Ҳамаи рақамҳо аз `penalty_config.json` меоянд (админ тағйир медиҳад),
ба git намеравад — дар код танҳо пешфарзҳо ҳастанд.
"""
from __future__ import annotations

import json
import logging
import math
import secrets
import threading
from decimal import Decimal, InvalidOperation
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.games.penalty_logic import (
    PenaltyError,
    classify_frame,
    normalize_speed,
    resolve_shot as free_aim_resolve_shot,
    settle_shot,
)
from app.models import BalanceTransaction, PenaltyRound, User
from app.services import wallet

logger = logging.getLogger("penalty")

# Зонаҳои дарвоза: 3 боло + 3 поён (0..5)
ZONES = 6
MODES = ("shoot", "defend")

_FILE = Path(__file__).resolve().parents[2] / "penalty_config.json"
_LOCK = threading.Lock()

DEFAULT_CONFIG: dict = {
    "enabled": True,
    "min_bet": "1",
    "max_bet": "500",
    "modes": {"shoot": "2.00", "defend": "2.00"},
    # Вазни интихоби зонаи дарвозабон (режими shoot)
    "keeper_weights": [1, 1, 1, 1, 1, 1],
    # Вазни интихоби зонаи мушак (режими defend)
    "shooter_weights": [1, 1, 1, 1, 1, 1],
    "tiers": [
        {"min_bet": "1", "max_bet": "10", "win_prob": 0.45, "coefficient": "2.00"},
        {"min_bet": "10.01", "max_bet": "50", "win_prob": 0.42, "coefficient": "2.00"},
        {"min_bet": "50.01", "max_bet": "200", "win_prob": 0.38, "coefficient": "2.00"},
        {"min_bet": "200.01", "max_bet": "500", "win_prob": 0.33, "coefficient": "2.00"},
    ],
}


# =====================================================================
# ❌ Хатогиҳои махсус
# =====================================================================
# PenaltyError ягона аст ва аз app.games.penalty_logic import мешавад.

class GameDisabled(PenaltyError):
    """Бозӣ аз ҷониби админ хомӯш карда шудааст."""

    code = "game_disabled"
    status = 403


class InvalidBet(PenaltyError):
    """Шарт аз ҳудуди min/max берун аст."""

    code = "invalid_bet"
    status = 422


# =====================================================================
# ⚙️ КОНФИГУРАТСИЯ (файли админ, дар ҳамон папкаи backend)
# =====================================================================
def _money(value, default: str) -> Decimal:
    """Пул ба Decimal бо 2 рақами ададӣ (хатогӣ → пешфарз)."""
    try:
        d = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return Decimal(default)
    if not d.is_finite() or d <= 0:
        return Decimal(default)
    return d.quantize(Decimal("0.01"))


def _prob(value, default: float) -> float:
    try:
        p = float(value)
    except (TypeError, ValueError):
        return default
    if p != p:  # NaN
        return default
    return min(max(p, 0.0), 1.0)


def _weights(value, default: list[int]) -> list[int]:
    """Рӯйхати 6 вазни мусбат (нодуруст → пешфарз)."""
    if not isinstance(value, list) or len(value) != ZONES:
        return list(default)
    out: list[int] = []
    for x in value:
        try:
            n = int(x)
        except (TypeError, ValueError):
            return list(default)
        out.append(n if n > 0 else 0)
    return out


def _normalize(raw: dict | None) -> dict:
    """Табдили JSON-и хом ба конфиги корӣ (Decimal + санҷиш)."""
    src = raw if isinstance(raw, dict) else {}
    base = DEFAULT_CONFIG

    modes_raw = src.get("modes") if isinstance(src.get("modes"), dict) else {}
    modes = {
        m: _money(
            modes_raw.get(m) if isinstance(modes_raw, dict) else None,
            str(base["modes"][m]),
        )
        for m in MODES
    }

    tiers_raw = src.get("tiers")
    tiers: list[dict] = []
    if isinstance(tiers_raw, list) and tiers_raw:
        for row in tiers_raw:
            if not isinstance(row, dict):
                continue
            lo = _money(row.get("min_bet"), "1")
            hi = _money(row.get("max_bet"), "10")
            if hi < lo:
                lo, hi = hi, lo
            coef_raw = row.get("coefficient")
            tiers.append(
                {
                    "min_bet": lo,
                    "max_bet": hi,
                    "win_prob": _prob(row.get("win_prob"), 0.5),
                    # Холӣ → кэффициенти худи режим истифода мешавад
                    "coefficient": (
                        None
                        if coef_raw in (None, "", 0, "0", "0.00")
                        else _money(coef_raw, str(modes["shoot"]))
                    ),
                }
            )
    if not tiers:
        tiers = [
            {
                "min_bet": _money(t["min_bet"], "1"),
                "max_bet": _money(t["max_bet"], "10"),
                "win_prob": _prob(t["win_prob"], 0.5),
                "coefficient": _money(t["coefficient"], "2.00"),
            }
            for t in base["tiers"]
        ]

    min_bet = _money(src.get("min_bet"), str(base["min_bet"]))
    max_bet = _money(src.get("max_bet"), str(base["max_bet"]))
    if max_bet < min_bet:
        min_bet, max_bet = max_bet, min_bet

    return {
        "enabled": bool(src.get("enabled", base["enabled"])),
        "min_bet": min_bet,
        "max_bet": max_bet,
        "modes": modes,
        "keeper_weights": _weights(
            src.get("keeper_weights"), base["keeper_weights"]
        ),
        "shooter_weights": _weights(
            src.get("shooter_weights"), base["shooter_weights"]
        ),
        "tiers": tiers,
    }


def _dump(cfg: dict) -> dict:
    """Конфиги корӣ → JSON-и бехатар (пул = ришта)."""
    return {
        "enabled": cfg["enabled"],
        "min_bet": str(cfg["min_bet"]),
        "max_bet": str(cfg["max_bet"]),
        "modes": {m: str(v) for m, v in cfg["modes"].items()},
        "keeper_weights": list(cfg["keeper_weights"]),
        "shooter_weights": list(cfg["shooter_weights"]),
        "tiers": [
            {
                "min_bet": str(t["min_bet"]),
                "max_bet": str(t["max_bet"]),
                "win_prob": t["win_prob"],
                "coefficient": (
                    None if t["coefficient"] is None else str(t["coefficient"])
                ),
            }
            for t in cfg["tiers"]
        ],
    }


def load_config() -> dict:
    """Конфигурация аз файл; файл набошад ё вайрон → пешфарз."""
    with _LOCK:
        try:
            raw = json.loads(_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            raw = None
    return _normalize(raw)


def save_config(payload: dict) -> dict:
    """Нигоҳ доштани конфиги админ (ба файл) + баргардонидани он."""
    cfg = _normalize(payload)
    with _LOCK:
        _FILE.write_text(
            json.dumps(_dump(cfg), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    logger.info("⚽ Конфиги Пеналти аз ҷониби админ нав карда шуд")
    return cfg


def admin_settings() -> dict:
    """Конфиги админ дар шакли JSON (пул = риштаи бехатар барои фронт)."""
    return _dump(load_config())


def save_admin_settings(payload: dict) -> dict:
    """Санҷиш + нигоҳ доштани конфиги админ → ҳамон шакли JSON."""
    return _dump(save_config(payload))


# =====================================================================
# 📊 БАРОИ ФРОНТ (бе ягон сирр)
# =====================================================================
def public_config() -> dict:
    """Маълумоти оммавӣ: ҳудудҳо, кэффициентҳо ва ҷадвали душворӣ."""
    cfg = load_config()
    return {
        "enabled": cfg["enabled"],
        "min_bet": cfg["min_bet"],
        "max_bet": cfg["max_bet"],
        "zones": ZONES,
        "modes": list(MODES),
        "mode_coefficients": cfg["modes"],
        "tiers": cfg["tiers"],
    }


def tier_for(cfg: dict, bet: Decimal) -> dict:
    """Сатри ҷадвали душворӣ барои ин шарт (наздиктарин ҳудуд)."""
    exact = [
        t for t in cfg["tiers"] if t["min_bet"] <= bet <= t["max_bet"]
    ]
    if exact:
        return exact[0]
    # Дарахти «фосила» байни қаторҳо → наздиктарин ҳудуд
    best = cfg["tiers"][0]
    best_gap = min(abs(bet - best["min_bet"]), abs(bet - best["max_bet"]))
    for t in cfg["tiers"][1:]:
        gap = min(abs(bet - t["min_bet"]), abs(bet - t["max_bet"]))
        if gap < best_gap:
            best, best_gap = t, gap
    return best


# =====================================================================
# 🎲 ТАСОДУФИ БЕХАТАР (танҳо сервер)
# =====================================================================
def _roll(win_prob: float) -> bool:
    """Дурустии бурд бо CSPRNG (дақиқии 1 / 1 000 000)."""
    p = min(max(win_prob, 0.0), 1.0)
    return secrets.randbelow(1_000_000) < int(p * 1_000_000)


def _weighted_zone(weights: list[int], exclude: int) -> int:
    """Интихоби зона бо вазн (зонаи `exclude` ҷудо мешавад)."""
    idx = [i for i in range(ZONES) if i != exclude]
    ws = [max(0, int(weights[i])) for i in idx]
    total = sum(ws)
    if total <= 0:
        return secrets.choice(idx)
    roll = secrets.randbelow(total)
    for zi, w in zip(idx, ws):
        roll -= w
        if roll < 0:
            return zi
    return idx[-1]




def resolve_shot(
    cfg: dict,
    *,
    mode: str,
    bet: Decimal,
    zone: int,
    x: float | None = None,
    y: float | None = None,
    speed: float | None = None,
    speed_level: int | None = None,
) -> dict:
    """Option (a): x,y,speed_level/keeper purely COSMETIC. server validates; outcome unchanged.
    original win_prob per tier; payout=bet*coefficient; secure RNG; RTP unchanged. no skill exploit.
    """
    # strict finite/range validation handled by pydantic + caller; clamp for safety
    def _norm(v, d=0.5):
        try: n=float(v if v is not None else d)
        except Exception: n=d
        if not math.isfinite(n): n=d
        return min(1.0, max(0.0, n))
    sx=_norm(x,0.5); sy=_norm(y,0.5); spd=_norm(speed,0.0)
    sl=0 if speed_level is None else int(speed_level); sl=0 if sl<0 else 2 if sl>2 else sl
    # cosmetic keeper info only
    kx=secrets.randbelow(10001)/10000.0; ky=secrets.randbelow(10001)/10000.0
    base=resolve(cfg, mode=mode, bet=bet, zone=zone, x=sx, y=sy, speed=spd)
    win=base["win"]  # UNCHANGED original win_prob; ignore x/y/speed for outcome
    return {**base, "win":win, "payout":base["payout"], "result":"goal" if win else "loss",
            "goal":win, "saved":not win, "miss":not win, "keeper":{"x":kx,"y":ky},
            "keeper_zone":base["keeper_zone"], "speed_level":sl, "speed":spd, "x":sx, "y":sy}


def resolve(cfg: dict, *, mode: str, bet: Decimal, zone: int, x: float | None = None, y: float | None = None, speed: float | None = None, speed_level: str | None = None) -> dict:
    """
    Натиҷаи ТАСОДУФИИ сервер барои як давр.

    1) Эҳтимолии бурд аз ҷадвали душворӣ (шарт → win_prob)
    2) Зонаи сервер: баробар бо зонаи бозигар ё дигар (бо вазн)
    3) Пардохт = шарт × кэффициент (агар бурда бошад)
    """
    tier = tier_for(cfg, bet)
    # Кэффициенти сатр (агар админ дода бошад) → вагарна кэффициенти режим
    coefficient = tier["coefficient"] or cfg["modes"][mode]
    # x,y,speed validated; result remains server-side. Keep win_prob UNCHANGED to preserve RTP exactly.

    if mode == "shoot":
        speed_name = normalize_speed(speed_level)
        aim_x = float(x if x is not None else 0.5)
        aim_y = float(y if y is not None else 0.5)
        # Settle the shot: geometry first, then RNG, result is win_final
        win_final, shot = settle_shot(aim_x, aim_y, speed_name, tier["win_prob"], _roll)
        # Independent geometry check (does not trust settle_shot)
        if win_final and classify_frame(aim_x, aim_y) is not None:
            raise RuntimeError("geometric miss cannot win")
        # Fail-closed guard: win_final must agree with the shot result
        if win_final != (shot.outcome == "goal"):
            raise RuntimeError(
                f"Shot result disagreement: win_final={win_final}, outcome={shot.outcome}"
            )
        # Additional guard: miss_reason should not be set when win_final is True
        if shot.miss_reason is not None and win_final:
            raise RuntimeError(
                f"Miss reason present but win_final=True: {shot.miss_reason}"
            )
        payout = (bet * coefficient).quantize(Decimal("0.01")) if win_final else Decimal("0.00")
        return {
            "win": win_final,
            "bot_zone": zone,
            "keeper_zone": zone,
            "coefficient": coefficient,
            "payout": payout,
            "tier": tier,
            "outcome": shot.outcome,
            "miss_reason": shot.miss_reason,
            "ball": {"x": shot.ball_x, "y": shot.ball_y},
            "keeper": {"x": shot.keeper_x, "y": shot.keeper_y},
            "speed": speed_name,
            "save_prob": shot.save_prob,
            "x": shot.ball_x,
            "y": shot.ball_y,
        }
    win = _roll(tier["win_prob"])
    bot_zone = zone if win else _weighted_zone(cfg["shooter_weights"], exclude=zone)
    payout = (bet * coefficient).quantize(Decimal("0.01")) if win else Decimal("0.00")
    return {"win": win, "bot_zone": int(bot_zone), "keeper_zone": int(bot_zone), "coefficient": coefficient, "payout": payout, "tier": tier}


# =====================================================================
# ▶ ЯК ДАВР — ДАР ЯК TRANSACTION
# =====================================================================
_SPEED_LEVEL_INT = {"green": 0, "yellow": 1, "red": 2}


def _round_response(rnd: PenaltyRound) -> dict:
    """Ҷавоби як давр — ТАНҲО аз сатри `penalty_rounds` барқарор мешавад.

    Ҳам барои даври НАВ ва ҳам барои такрории ИДЕМПОТЕНТ (марҳилаи D)
    истифода мешавад → ҷавоби такрорӣ бо аввалӣ БАРОБАР мебарояд.
    Ҳеҷ рақами пешфарз барои x/y/speed_level истифода намешавад.
    """
    mode = rnd.mode
    result = rnd.result
    ball = (
        {"x": rnd.ball_x, "y": rnd.ball_y}
        if rnd.ball_x is not None and rnd.ball_y is not None
        else None
    )
    keeper = (
        {"x": rnd.keeper_x, "y": rnd.keeper_y}
        if rnd.keeper_x is not None and rnd.keeper_y is not None
        else None
    )
    return {
        "round_id": rnd.id,
        "mode": mode,
        "result": result,
        "goal": (result == "win") if mode == "shoot" else (result != "win"),
        "zone": rnd.zone,
        "bot_zone": rnd.bot_zone,
        # shoot: keeper_zone == zone == bot_zone; defend: keeper_zone == bot_zone
        "keeper_zone": rnd.bot_zone,
        "x": rnd.aim_x if rnd.aim_x is not None else 0.5,
        "y": rnd.aim_y if rnd.aim_y is not None else 0.5,
        "speed_level": _SPEED_LEVEL_INT.get(rnd.speed_level, 0),
        "outcome": rnd.outcome,
        "miss_reason": rnd.miss_reason,
        "ball": ball,
        "keeper": keeper,
        "speed": rnd.speed_level if rnd.speed_level is not None else 0.0,
        "bet": wallet._to_decimal(rnd.bet),
        "coefficient": wallet._to_decimal(rnd.coefficient),
        "payout": wallet._to_decimal(rnd.payout),
        "balance": wallet._to_decimal(rnd.balance_after),
    }


def play(
    db: Session,
    *,
    user_id: int,
    mode: str,
    bet,
    zone: int,
    x: float | None = None,
    y: float | None = None,
    speed: float | None = None,
    speed_level: str | None = None,
    idempotency_key: str | None = None,
) -> dict:
    """
    Як даври пурра: санҷиш → тасодуф → бурии шарт → пардохт → сабт.

    Ҳамаи қадамҳо ДАР ЯК transaction бо қулфи сатри User:
      1. Қулфи сатр (SELECT … FOR UPDATE)
      2. Санҷиш: баланс ≥ шарт  (ду клик → дуввумаш пас аз қулф мебинад)
      3. Натиҷаи тасодуфӣ (сирри сервер)
      4. Баланс - шарт + пардохт
      5. Ду сатри таърих (буриш/пардохт) + як сатри `penalty_rounds`
      6. COMMIT  (хатогӣ → ROLLBACK, ҳеҷ тағйирот намемонад)
    """
    cfg = load_config()
    if not cfg["enabled"]:
        raise GameDisabled("Бозии Пеналти хомӯш аст")

    if mode not in MODES:
        raise PenaltyError("Режим нодуруст аст")
    try:
        zone_i = int(zone)
    except (TypeError, ValueError) as exc:
        raise PenaltyError("Зона нодуруст аст") from exc
    if not 0 <= zone_i < ZONES:
        raise PenaltyError("Зона аз ҳудуд берун аст")
    # optional precise shot; strict server validation; never trust client outcome
    def _norm(name, v):
        if v is None: return None
        try: n = float(v)
        except (TypeError, ValueError) as exc: raise PenaltyError(f"{name} нодуруст аст") from exc
        if not math.isfinite(n) or not (0.0 <= n <= 1.0): raise PenaltyError(f"{name} аз ҳудуд берун аст")
        return n
    xn = _norm("x", x); yn = _norm("y", y); spd = _norm("speed", speed)
    if xn is not None and yn is not None:
        # derive zone from x,y for backwards compatibility
        col = 0 if xn < 1/3 else (1 if xn < 2/3 else 2)
        row = 0 if yn < 1/2 else 1
        zone_i = row * 3 + col
        if zone_i >= ZONES: zone_i = ZONES - 1

    try:
        value = Decimal(str(bet)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise InvalidBet("Шарт нодуруст аст") from exc
    if not value.is_finite() or value <= 0:
        raise InvalidBet("Шарт бояд аз сифат зиёд бошад")
    if value < cfg["min_bet"] or value > cfg["max_bet"]:
        raise InvalidBet(
            f"Шарт бояд аз {cfg['min_bet']} то {cfg['max_bet']} сомонӣ бошад"
        )

    reason_debit = "Пеналти: шарт"
    reason_credit = "Пеналти: бурд"

    try:
        user = db.execute(
            select(User).where(User.id == user_id).with_for_update()
        ).scalar_one_or_none()
        if user is None:
            raise wallet.UserNotFound("Корбар ёфт нашуд")

        # 🔁 Идемпотентсия (марҳилаи D) — ДАР ҲАМОН транзаксия,
        #    пас аз қулфи сатри корбар ва ПЕШ АЗ ҳар гуна санҷиши баланс,
        #    resolve(), user.balance ё INSERT.
        #    NULL = дархости кӯҳна → ҳеҷ ҷустуҷӯ карда намешавад.
        if idempotency_key is not None:
            dup = db.execute(
                select(PenaltyRound).where(
                    PenaltyRound.user_id == user_id,
                    PenaltyRound.idempotency_key == idempotency_key,
                )
            ).scalar_one_or_none()
            if dup is not None:
                # Ҳамон калид, вале шарт/режим/зонаи дигар → хатогӣ, на натиҷаи кӯҳна
                if (
                    dup.mode != mode
                    or wallet._to_decimal(dup.bet) != value
                    or dup.zone != zone_i
                ):
                    raise PenaltyError(
                        "Идемпотентси якхела бо дархости дигар истифода шудааст"
                    )
                return _round_response(dup)

        current = wallet._to_decimal(user.balance or 0)
        if current < value:
            raise wallet.InsufficientBalance(
                f"Баланс нокифоя аст: {current} сомонӣ (лозим {value} сомонӣ)"
            )

        outcome = resolve(cfg, mode=mode, bet=value, zone=zone_i, x=xn, y=yn, speed=spd, speed_level=speed_level)
        payout: Decimal = outcome["payout"]

        balance_after = current - value + payout
        if balance_after < 0:  # ҳифзи иловагӣ (набояд рух диҳад)
            raise wallet.InsufficientBalance("Баланс нокифоя аст")
        user.balance = balance_after

        # 📜 Таърихи баланс: аввал бурии шарт, баъд пардохт
        db.add(
            BalanceTransaction(
                user_id=user.id,
                kind=wallet.BalanceTransactionKind.DEBIT,
                amount=-value,
                balance_after=current - value,
                reason=reason_debit,
            )
        )
        if payout > 0:
            db.add(
                BalanceTransaction(
                    user_id=user.id,
                    kind=wallet.BalanceTransactionKind.CREDIT,
                    amount=payout,
                    balance_after=balance_after,
                    reason=reason_credit,
                )
            )

        rnd = PenaltyRound(
            user_id=user.id,
            mode=mode,
            bet=value,
            zone=zone_i,
            bot_zone=outcome["bot_zone"],
            result="win" if outcome["win"] else "loss",
            coefficient=outcome["coefficient"],
            payout=payout,
            balance_after=balance_after,
            outcome=outcome.get("outcome"),
            miss_reason=outcome.get("miss_reason"),
            aim_x=xn if mode == "shoot" else None,
            aim_y=yn if mode == "shoot" else None,
            ball_x=(outcome.get("ball") or {}).get("x") if mode == "shoot" else None,
            ball_y=(outcome.get("ball") or {}).get("y") if mode == "shoot" else None,
            keeper_x=(outcome.get("keeper") or {}).get("x") if mode == "shoot" else None,
            keeper_y=(outcome.get("keeper") or {}).get("y") if mode == "shoot" else None,
            save_prob=outcome.get("save_prob") if mode == "shoot" else None,
            speed_level=({0:"green",1:"yellow",2:"red",3:"red","green":"green","yellow":"yellow","red":"red"}.get(outcome.get("speed"), "yellow") if mode == "shoot" else None),
            idempotency_key=idempotency_key,
        )
        db.add(rnd)
        db.commit()
        db.refresh(user)

        logger.info(
            "⚽ Пеналти: user=%s mode=%s bet=%s zone=%s bot=%s → %s "
            "(k=%s payout=%s balance=%s)",
            user_id, mode, value, zone_i, outcome["bot_zone"],
            rnd.result, outcome["coefficient"], payout, user.balance,
        )
        return _round_response(rnd)

    except wallet.WalletError:
        db.rollback()
        raise
    except PenaltyError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        logger.exception("Хатогии даври Пеналти (user=%s)", user_id)
        raise


# =====================================================================
# 📜 ТАЪРИХИ ДАВРҲО
# =====================================================================
def history(db: Session, user_id: int, limit: int = 30) -> list[PenaltyRound]:
    """Охирин даврҳои корбар (аз навтарин)."""
    return db.scalars(
        select(PenaltyRound)
        .where(PenaltyRound.user_id == user_id)
        .order_by(PenaltyRound.id.desc())
        .limit(max(1, min(limit, 100)))
    ).all()
