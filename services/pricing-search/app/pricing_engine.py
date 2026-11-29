from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, List, Optional, Tuple

from app.models import (
    CURRENCY_EXPONENTS,
    CancellationFeeRequest,
    CancellationFeeResponse,
    CancellationPolicyType,
    NightlyBreakdown,
    PricingQuoteRequest,
    PricingQuoteResponse,
    SeasonalRule,
)

DEFAULT_SEASONAL_RULES: List[SeasonalRule] = [
    SeasonalRule(name="Spring Blossom Peak", start_month_day="03-20", end_month_day="04-25", multiplier=Decimal("1.28")),
    SeasonalRule(name="Summer High Season", start_month_day="06-15", end_month_day="08-31", multiplier=Decimal("1.22")),
    SeasonalRule(name="Autumn Foliage Peak", start_month_day="10-15", end_month_day="11-20", multiplier=Decimal("1.18")),
    SeasonalRule(name="Festive Holiday Peak", start_month_day="12-20", end_month_day="01-05", multiplier=Decimal("1.35")),
    SeasonalRule(name="Winter Value Season", start_month_day="01-10", end_month_day="02-28", multiplier=Decimal("0.90")),
]

PROMO_CATALOG: Dict[str, Tuple[Decimal, int]] = {
    "WELCOME10": (Decimal("0.10"), 1),
    "SPRING10": (Decimal("0.10"), 2),
    "EXTENDED15": (Decimal("0.15"), 5),
    "CORPORATE12": (Decimal("0.12"), 1),
}


def quantize_money(amount: Decimal, currency: str) -> Decimal:
    exponent = CURRENCY_EXPONENTS.get(currency, 2)
    quantum = Decimal("1") if exponent == 0 else Decimal("10") ** (-exponent)
    return amount.quantize(quantum, rounding=ROUND_HALF_UP)


def to_minor_units(amount: Decimal, currency: str) -> int:
    exponent = CURRENCY_EXPONENTS.get(currency, 2)
    factor = Decimal("10") ** exponent
    return int((quantize_money(amount, currency) * factor).to_integral_value(rounding=ROUND_HALF_UP))


def _match_seasonal_rule(stay_date: date, rules: List[SeasonalRule]) -> Tuple[str, Decimal]:
    md = stay_date.strftime("%m-%d")
    for rule in rules:
        if rule.start_month_day <= rule.end_month_day:
            if rule.start_month_day <= md <= rule.end_month_day:
                return rule.name, rule.multiplier
        else:
            if md >= rule.start_month_day or md <= rule.end_month_day:
                return rule.name, rule.multiplier
    return "Standard Season", Decimal("1.00")


def _length_of_stay_discount_pct(nights: int) -> Decimal:
    if nights >= 14:
        return Decimal("0.15")
    if nights >= 7:
        return Decimal("0.10")
    if nights >= 4:
        return Decimal("0.05")
    return Decimal("0.00")


def calculate_quote(req: PricingQuoteRequest) -> PricingQuoteResponse:
    currency = req.currency.value
    exponent = CURRENCY_EXPONENTS.get(currency, 2)
    rules = req.seasonal_rules if req.seasonal_rules else DEFAULT_SEASONAL_RULES
    nights = (req.check_out - req.check_in).days

    included_total_guests = req.included_occupancy * req.rooms
    total_guests = req.adults + req.children
    extra_guests = max(0, total_guests - included_total_guests)
    extra_adults = min(extra_guests, max(0, req.adults - included_total_guests))
    extra_children = max(0, extra_guests - extra_adults)
    nightly_extra_guest_fee = quantize_money(
        (Decimal(extra_adults) * req.extra_adult_fee) + (Decimal(extra_children) * req.extra_child_fee),
        currency,
    )

    breakdown: List[NightlyBreakdown] = []
    subtotal = Decimal("0")

    for offset in range(nights):
        stay_date = req.check_in + timedelta(days=offset)
        iso_key = stay_date.isoformat()
        base_rate = req.nightly_overrides.get(iso_key, req.base_nightly_rate)
        season_label, season_mult = _match_seasonal_rule(stay_date, rules)
        is_weekend = stay_date.weekday() in (4, 5)
        wknd_mult = req.weekend_multiplier if is_weekend else Decimal("1.00")

        per_room_night = base_rate * season_mult * wknd_mult * req.rate_plan_modifier
        night_total = quantize_money(
            (per_room_night * Decimal(req.rooms)) + nightly_extra_guest_fee,
            currency,
        )
        subtotal += night_total
        breakdown.append(
            NightlyBreakdown(
                stay_date=stay_date,
                base_rate=quantize_money(base_rate, currency),
                season_label=season_label,
                season_multiplier=season_mult,
                weekend_applied=is_weekend,
                rate_plan_modifier=req.rate_plan_modifier,
                extra_guest_fee=nightly_extra_guest_fee,
                room_subtotal=night_total,
            )
        )

    subtotal = quantize_money(subtotal, currency)
    los_pct = _length_of_stay_discount_pct(nights)
    los_discount = quantize_money(subtotal * los_pct, currency)

    promo_discount = Decimal("0")
    promo_applied: Optional[str] = None
    if req.promo_code:
        code = req.promo_code.strip().upper()
        if code in PROMO_CATALOG:
            pct, min_nights = PROMO_CATALOG[code]
            if nights >= min_nights:
                promo_discount = quantize_money((subtotal - los_discount) * pct, currency)
                promo_applied = code

    promo_discount = quantize_money(promo_discount, currency)
    taxable_amount = quantize_money(max(Decimal("0"), subtotal - los_discount - promo_discount), currency)
    taxes = quantize_money(taxable_amount * (req.tax_rate_pct / Decimal("100")), currency)
    city_fees = quantize_money(req.city_fee_per_night * Decimal(nights) * Decimal(req.rooms), currency)
    grand_total = quantize_money(taxable_amount + taxes + city_fees, currency)
    avg_nightly = quantize_money(grand_total / Decimal(nights), currency)

    return PricingQuoteResponse(
        property_id=req.property_id,
        room_type_id=req.room_type_id,
        currency=req.currency,
        currency_exponent=exponent,
        nights=nights,
        rooms=req.rooms,
        subtotal=subtotal,
        length_of_stay_discount=los_discount,
        promo_discount=promo_discount,
        promo_code_applied=promo_applied,
        taxable_amount=taxable_amount,
        taxes=taxes,
        city_fees=city_fees,
        grand_total=grand_total,
        grand_total_minor=to_minor_units(grand_total, currency),
        average_nightly_total=avg_nightly,
        nightly_breakdown=breakdown,
    )


def calculate_cancellation_fee(req: CancellationFeeRequest) -> CancellationFeeResponse:
    currency = req.currency.value
    checkin_dt = datetime(
        req.check_in.year, req.check_in.month, req.check_in.day, 15, 0, 0, tzinfo=timezone.utc
    )
    cancelled_utc = (
        req.cancelled_at.astimezone(timezone.utc)
        if req.cancelled_at.tzinfo is not None
        else req.cancelled_at.replace(tzinfo=timezone.utc)
    )
    delta_hours = Decimal(str((checkin_dt - cancelled_utc).total_seconds())) / Decimal("3600")
    hours_before = delta_hours.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    grand_total = quantize_money(req.grand_total, currency)
    first_night = min(grand_total, quantize_money(req.first_night_total, currency))

    if req.policy_type == CancellationPolicyType.NON_REFUNDABLE:
        fee = grand_total
        rule = "Non-refundable rate plan: 100% penalty"
    elif req.policy_type == CancellationPolicyType.FLEXIBLE:
        if hours_before >= Decimal(req.free_cancel_hours):
            fee = Decimal("0")
            rule = f"Flexible policy: cancelled >= {req.free_cancel_hours}h before check-in (full refund)"
        elif hours_before >= Decimal("0"):
            fee = first_night
            rule = "Flexible policy late cancellation: first night charged"
        else:
            fee = grand_total
            rule = "No-show / post-check-in cancellation: 100% charged"
    elif req.policy_type == CancellationPolicyType.MODERATE:
        if hours_before >= Decimal("120"):
            fee = Decimal("0")
            rule = "Moderate policy: cancelled >= 5 days before check-in (full refund)"
        elif hours_before >= Decimal("48"):
            fee = max(first_night, quantize_money(grand_total * Decimal("0.50"), currency))
            rule = "Moderate policy (48h-120h window): 50% or first night charged"
        else:
            fee = grand_total
            rule = "Moderate policy (<48h before check-in): 100% charged"
    else:
        if hours_before >= Decimal("336"):
            fee = quantize_money(grand_total * Decimal("0.10"), currency)
            rule = "Strict policy (>=14 days): 10% administrative fee"
        elif hours_before >= Decimal("168"):
            fee = quantize_money(grand_total * Decimal("0.50"), currency)
            rule = "Strict policy (7-14 days): 50% fee"
        else:
            fee = grand_total
            rule = "Strict policy (<7 days): 100% charged"

    fee = quantize_money(min(grand_total, max(Decimal("0"), fee)), currency)
    refund = quantize_money(grand_total - fee, currency)

    return CancellationFeeResponse(
        policy_type=req.policy_type,
        currency=req.currency,
        hours_before_checkin=hours_before,
        cancellation_fee=fee,
        refund_amount=refund,
        cancellation_fee_minor=to_minor_units(fee, currency),
        refund_amount_minor=to_minor_units(refund, currency),
        rule_applied=rule,
    )
