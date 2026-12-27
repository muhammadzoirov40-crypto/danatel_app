# -*- coding: utf-8 -*-
"""Муҳаррики бехатари ҳисобкунии нарх барои пешнамоиш.

Ин модул қасдан бе SQLAlchemy ва бе дастрасӣ ба API-и таъминкунандагон аст.
Он танҳо ҳисоб мекунад ва ҳеҷ нархи маҳсулотро худкор тағйир намедиҳад.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_CEILING, ROUND_FLOOR, ROUND_HALF_UP


_ZERO = Decimal("0")
_CENT = Decimal("0.01")
_STEPS = {"0.01": Decimal("0.01"), "0.10": Decimal("0.10"), "0.50": Decimal("0.50"), "1": Decimal("1")}


@dataclass(frozen=True)
class PriceCalculation:
    """Натиҷаи ҳисоб бе ягон тағйири ҳолати система."""

    price_tjs: Decimal | None
    purchase_tjs: Decimal | None
    margin_tjs: Decimal | None
    margin_percent: Decimal | None
    formula: str
    error: str | None = None
    overridden: bool = False

    @property
    def ok(self) -> bool:
        return self.error is None and self.price_tjs is not None


def _decimal(value: object | None) -> Decimal | None:
    if value is None or value == "":
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return None


def _money(value: Decimal) -> Decimal:
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def _round_price(value: Decimal, step: Decimal, mode: str) -> Decimal:
    units = value / step
    if mode == "up":
        rounded_units = units.to_integral_value(rounding=ROUND_CEILING)
    elif mode == "down":
        rounded_units = units.to_integral_value(rounding=ROUND_FLOOR)
    else:
        rounded_units = units.to_integral_value(rounding=ROUND_HALF_UP)
    return rounded_units * step


def calculate_price(
    *,
    purchase: object | None,
    rate: object | None,
    markup_percent: object = 0,
    markup_fixed_tjs: object = 0,
    rounding: str = "0.01",
    rounding_mode: str = "nearest",
    min_price_tjs: object | None = None,
    min_margin_percent: object | None = None,
    manual_price_tjs: object | None = None,
    beautiful_ending: object | None = None,
) -> PriceCalculation:
    """Ҳисоби нархи фурӯш.

    `manual_price_tjs` override-и фаъол аст: дар ин ҳолат автоматика ба нарх
    даст намерасонад. Курс ҳатмист; бе курс ё нархи харид натиҷа хатогӣ аст.
    """
    cost = _decimal(purchase)
    fx = _decimal(rate)
    if cost is None or cost <= _ZERO:
        return PriceCalculation(None, cost, None, None, "", "missing_purchase_price")

    manual = _decimal(manual_price_tjs)
    if manual is not None:
        if manual <= _ZERO:
            return PriceCalculation(None, None, None, None, "", "invalid_manual_price")
        if fx is None or fx <= _ZERO:
            return PriceCalculation(
                _money(manual), None, None, None,
                "нархи дастӣ (override)", overridden=True,
            )
        purchase_tjs = _money(cost * fx)
        margin = _money(manual - purchase_tjs)
        margin_pct = (margin / purchase_tjs * Decimal("100")).quantize(_CENT, ROUND_HALF_UP)
        return PriceCalculation(
            _money(manual), purchase_tjs, margin, margin_pct,
            "нархи дастӣ (override)", overridden=True,
        )

    if fx is None or fx <= _ZERO:
        return PriceCalculation(None, None, None, None, "", "missing_exchange_rate")

    pct = _decimal(markup_percent) or _ZERO
    fixed = _decimal(markup_fixed_tjs) or _ZERO
    purchase_tjs = cost * fx
    before_round = purchase_tjs + (purchase_tjs * pct / Decimal("100")) + fixed
    minimum = _decimal(min_price_tjs) or _ZERO
    min_margin = _decimal(min_margin_percent)
    if min_margin is not None:
        minimum = max(minimum, purchase_tjs * (Decimal("1") + min_margin / Decimal("100")))
    candidate = max(before_round, minimum, _ZERO)

    step = _STEPS.get(str(rounding))
    if step is None:
        return PriceCalculation(None, _money(purchase_tjs), None, None, "", "invalid_rounding")
    if rounding_mode not in {"up", "down", "nearest"}:
        return PriceCalculation(None, _money(purchase_tjs), None, None, "", "invalid_rounding_mode")
    result = _round_price(candidate, step, rounding_mode)
    # «Ба поён» ҳам набояд ҳадди минималии маржаро вайрон кунад.
    if result < minimum:
        result = _round_price(minimum, step, "up")

    ending = _decimal(beautiful_ending)
    if ending is not None and Decimal("0") <= ending < Decimal("1"):
        whole = result.to_integral_value(rounding=ROUND_FLOOR)
        result = whole + ending
        if result < minimum:
            result += Decimal("1")

    result = _money(result)
    margin = _money(result - purchase_tjs)
    margin_pct = (margin / purchase_tjs * Decimal("100")).quantize(_CENT, ROUND_HALF_UP)
    formula = (
        f"{_money(purchase_tjs)} сомонӣ → {pct}% + {fixed} сомонӣ "
        f"→ округление {step} ({rounding_mode}) → {_money(result)} сомонӣ"
    )
    return PriceCalculation(result, _money(purchase_tjs), margin, margin_pct, formula)
