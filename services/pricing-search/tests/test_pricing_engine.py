from datetime import date, datetime, timezone
from decimal import Decimal
import pytest
from pydantic import ValidationError

from app.models import CancellationFeeRequest, CancellationPolicyType, CurrencyCode, PricingQuoteRequest
from app.pricing_engine import calculate_cancellation_fee, calculate_quote


def test_pricing_quote_seasonal_weekend_los_promo_and_taxes():
    req = PricingQuoteRequest(
        property_id="prop-1",
        room_type_id="rt-1",
        check_in=date(2026, 4, 2),
        check_out=date(2026, 4, 7),
        rooms=1,
        adults=3,
        children=0,
        base_nightly_rate=Decimal("200.00"),
        currency=CurrencyCode.USD,
        promo_code="SPRING10",
    )
    res = calculate_quote(req)
    assert res.nights == 5
    assert res.promo_code_applied == "SPRING10"
    assert res.length_of_stay_discount > Decimal("0")
    assert res.promo_discount > Decimal("0")
    assert res.grand_total == res.taxable_amount + res.taxes + res.city_fees
    assert res.grand_total_minor == int(res.grand_total * 100)


def test_jpy_zero_decimal_currency_precision():
    req = PricingQuoteRequest(
        property_id="prop-jp",
        room_type_id="rt-jp",
        check_in=date(2026, 5, 11),
        check_out=date(2026, 5, 13),
        rooms=1,
        adults=2,
        base_nightly_rate=Decimal("42500"),
        currency=CurrencyCode.JPY,
        tax_rate_pct=Decimal("10"),
        city_fee_per_night=Decimal("500"),
    )
    res = calculate_quote(req)
    assert res.currency_exponent == 0
    assert res.grand_total == res.grand_total.to_integral_value()
    assert res.grand_total_minor == int(res.grand_total)


def test_invalid_date_range_rejected():
    with pytest.raises(ValidationError):
        PricingQuoteRequest(
            property_id="prop-1",
            room_type_id="rt-1",
            check_in=date(2026, 6, 10),
            check_out=date(2026, 6, 10),
            base_nightly_rate=Decimal("150.00"),
        )


def test_cancellation_policies():
    free = calculate_cancellation_fee(
        CancellationFeeRequest(
            policy_type=CancellationPolicyType.FLEXIBLE,
            check_in=date(2026, 8, 20),
            cancelled_at=datetime(2026, 8, 17, 10, 0, tzinfo=timezone.utc),
            grand_total=Decimal("900.00"),
            first_night_total=Decimal("300.00"),
            free_cancel_hours=48,
        )
    )
    assert free.cancellation_fee == Decimal("0.00")
    assert free.refund_amount == Decimal("900.00")

    late = calculate_cancellation_fee(
        CancellationFeeRequest(
            policy_type=CancellationPolicyType.FLEXIBLE,
            check_in=date(2026, 8, 20),
            cancelled_at=datetime(2026, 8, 19, 12, 0, tzinfo=timezone.utc),
            grand_total=Decimal("900.00"),
            first_night_total=Decimal("300.00"),
            free_cancel_hours=48,
        )
    )
    assert late.cancellation_fee == Decimal("300.00")
    assert late.refund_amount == Decimal("600.00")
