from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Dict, List, Optional

from pydantic import BaseModel, Field, model_validator


class CurrencyCode(str, Enum):
    USD = "USD"
    EUR = "EUR"
    GBP = "GBP"
    JPY = "JPY"
    INR = "INR"
    CHF = "CHF"


CURRENCY_EXPONENTS: Dict[str, int] = {
    "USD": 2,
    "EUR": 2,
    "GBP": 2,
    "JPY": 0,
    "INR": 2,
    "CHF": 2,
}


class CancellationPolicyType(str, Enum):
    FLEXIBLE = "FLEXIBLE"
    MODERATE = "MODERATE"
    STRICT = "STRICT"
    NON_REFUNDABLE = "NON_REFUNDABLE"


class SeasonalRule(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    start_month_day: str = Field(..., pattern=r"^\d{2}-\d{2}$")
    end_month_day: str = Field(..., pattern=r"^\d{2}-\d{2}$")
    multiplier: Decimal = Field(..., gt=Decimal("0.2"), le=Decimal("4.0"))


class PricingQuoteRequest(BaseModel):
    property_id: str = Field(..., min_length=1)
    room_type_id: str = Field(..., min_length=1)
    check_in: date
    check_out: date
    rooms: int = Field(default=1, ge=1, le=20)
    adults: int = Field(default=2, ge=1, le=40)
    children: int = Field(default=0, ge=0, le=20)
    base_nightly_rate: Decimal = Field(..., gt=Decimal("0"))
    currency: CurrencyCode = CurrencyCode.USD
    included_occupancy: int = Field(default=2, ge=1, le=12)
    extra_adult_fee: Decimal = Field(default=Decimal("35.00"), ge=Decimal("0"))
    extra_child_fee: Decimal = Field(default=Decimal("15.00"), ge=Decimal("0"))
    weekend_multiplier: Decimal = Field(default=Decimal("1.15"), ge=Decimal("1.0"), le=Decimal("2.5"))
    rate_plan_modifier: Decimal = Field(default=Decimal("1.00"), gt=Decimal("0.3"), le=Decimal("2.0"))
    promo_code: Optional[str] = Field(default=None, max_length=32)
    tax_rate_pct: Decimal = Field(default=Decimal("12.00"), ge=Decimal("0"), le=Decimal("40"))
    city_fee_per_night: Decimal = Field(default=Decimal("4.50"), ge=Decimal("0"), le=Decimal("50000"))
    seasonal_rules: List[SeasonalRule] = Field(default_factory=list)
    nightly_overrides: Dict[str, Decimal] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_dates_and_guests(self) -> "PricingQuoteRequest":
        nights = (self.check_out - self.check_in).days
        if nights < 1:
            raise ValueError("check_out must be at least 1 night after check_in")
        if nights > 60:
            raise ValueError("Maximum single reservation stay is 60 nights")
        if self.adults < self.rooms:
            raise ValueError("At least 1 adult is required per booked room")
        return self


class NightlyBreakdown(BaseModel):
    stay_date: date
    base_rate: Decimal
    season_label: str
    season_multiplier: Decimal
    weekend_applied: bool
    rate_plan_modifier: Decimal
    extra_guest_fee: Decimal
    room_subtotal: Decimal


class PricingQuoteResponse(BaseModel):
    property_id: str
    room_type_id: str
    currency: CurrencyCode
    currency_exponent: int
    nights: int
    rooms: int
    subtotal: Decimal
    length_of_stay_discount: Decimal
    promo_discount: Decimal
    promo_code_applied: Optional[str]
    taxable_amount: Decimal
    taxes: Decimal
    city_fees: Decimal
    grand_total: Decimal
    grand_total_minor: int
    average_nightly_total: Decimal
    nightly_breakdown: List[NightlyBreakdown]


class CancellationFeeRequest(BaseModel):
    policy_type: CancellationPolicyType
    currency: CurrencyCode = CurrencyCode.USD
    check_in: date
    cancelled_at: datetime
    grand_total: Decimal = Field(..., ge=Decimal("0"))
    first_night_total: Decimal = Field(..., ge=Decimal("0"))
    free_cancel_hours: int = Field(default=48, ge=0, le=720)


class CancellationFeeResponse(BaseModel):
    policy_type: CancellationPolicyType
    currency: CurrencyCode
    hours_before_checkin: Decimal
    cancellation_fee: Decimal
    refund_amount: Decimal
    cancellation_fee_minor: int
    refund_amount_minor: int
    rule_applied: str


class PropertyCandidate(BaseModel):
    id: str
    slug: str
    name: str
    city: str
    country: str
    property_type: str
    star_rating: int = Field(ge=1, le=5)
    guest_rating: float = Field(ge=0.0, le=5.0)
    review_count: int = Field(ge=0)
    latitude: float
    longitude: float
    min_available_rooms: int = Field(ge=0)
    nightly_price: Decimal = Field(gt=Decimal("0"))
    currency: CurrencyCode = CurrencyCode.USD
    free_cancellation: bool = True
    amenities: List[str] = Field(default_factory=list)
    featured_score: float = Field(default=0.5, ge=0.0, le=1.0)


class SearchRankRequest(BaseModel):
    destination: Optional[str] = None
    target_lat: Optional[float] = None
    target_lng: Optional[float] = None
    max_price: Optional[Decimal] = Field(default=None, gt=Decimal("0"))
    min_guest_rating: Optional[float] = Field(default=None, ge=0.0, le=5.0)
    property_types: List[str] = Field(default_factory=list)
    required_amenities: List[str] = Field(default_factory=list)
    free_cancellation_only: bool = False
    rooms_needed: int = Field(default=1, ge=1, le=20)
    sort_by: str = Field(default="recommended", pattern=r"^(recommended|price_asc|price_desc|rating_desc)$")
    candidates: List[PropertyCandidate] = Field(default_factory=list)


class RankedProperty(BaseModel):
    id: str
    slug: str
    name: str
    city: str
    country: str
    property_type: str
    nightly_price: Decimal
    currency: CurrencyCode
    guest_rating: float
    review_count: int
    min_available_rooms: int
    free_cancellation: bool
    distance_km: Optional[float]
    rank_score: float
    score_components: Dict[str, float]


class DestinationStat(BaseModel):
    city: str
    country: str
    available_properties: int
    total_available_rooms: int
    avg_nightly_price: Decimal
    min_nightly_price: Decimal
    max_nightly_price: Decimal
    avg_guest_rating: float


class SearchRankResponse(BaseModel):
    total_matched: int
    sort_by: str
    ranking_weights: Dict[str, float]
    ranking_assumptions: List[str]
    results: List[RankedProperty]
    destination_analytics: List[DestinationStat]
