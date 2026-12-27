from decimal import Decimal

from app.services.pricing_engine import calculate_price


def test_markup_percent_and_fixed_are_applied():
    result = calculate_price(purchase="10", rate="11", markup_percent="10", markup_fixed_tjs="2")
    assert result.ok
    assert result.price_tjs == Decimal("123.00")
    assert result.purchase_tjs == Decimal("110.00")


def test_missing_rate_or_purchase_never_calculates():
    assert calculate_price(purchase="10", rate=None).error == "missing_exchange_rate"
    assert calculate_price(purchase=None, rate="11").error == "missing_purchase_price"


def test_minimum_margin_survives_rounding_down():
    result = calculate_price(
        purchase="10", rate="1", markup_percent="0", rounding="1", rounding_mode="down",
        min_margin_percent="15",
    )
    assert result.ok
    assert result.price_tjs == Decimal("12.00")
    assert result.margin_percent >= Decimal("15.00")


def test_manual_override_is_not_recalculated():
    result = calculate_price(purchase="10", rate="11", markup_percent="100", manual_price_tjs="42.35")
    assert result.ok and result.overridden
    assert result.price_tjs == Decimal("42.35")
    assert "override" in result.formula


def test_rounding_and_beautiful_ending():
    result = calculate_price(purchase="10", rate="1", markup_percent="0", rounding="1", beautiful_ending="0.90")
    assert result.price_tjs == Decimal("10.90")
