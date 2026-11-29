from __future__ import annotations

import math
from collections import defaultdict
from decimal import Decimal
from typing import Dict, List, Optional

from app.models import (
    DestinationStat,
    PropertyCandidate,
    RankedProperty,
    SearchRankRequest,
    SearchRankResponse,
)
from app.pricing_engine import quantize_money

RANKING_WEIGHTS: Dict[str, float] = {
    "guest_rating_bayesian": 0.34,
    "price_value_index": 0.24,
    "availability_confidence": 0.16,
    "geo_proximity": 0.14,
    "cancellation_flexibility": 0.07,
    "editorial_curation": 0.05,
}

RANKING_ASSUMPTIONS: List[str] = [
    "Bayesian-smoothed guest ratings (prior mean=4.2, prior weight=15 reviews) prevent low-review properties from dominating proven stays.",
    "Price value index normalizes each candidate's nightly rate against the matched result set median, rewarding fair pricing without hiding luxury options.",
    "Availability confidence scales log-smoothly with remaining room inventory so properties with >=4 rooms score highest and avoid checkout contention.",
    "Geo proximity uses Haversine great-circle distance when target coordinates are supplied, decaying smoothly over a 25km radius.",
    "Deterministic tie-breaking uses (rank_score DESC, guest_rating DESC, review_count DESC, slug ASC) so pagination never flickers.",
]


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(min(1.0, math.sqrt(a))), 2)


def _bayesian_rating_score(rating: float, reviews: int) -> float:
    prior_mean = 4.2
    prior_weight = 15.0
    smoothed = ((rating * reviews) + (prior_mean * prior_weight)) / (reviews + prior_weight)
    return max(0.0, min(1.0, smoothed / 5.0))


def _filter_candidates(req: SearchRankRequest) -> List[PropertyCandidate]:
    dest_q = req.destination.strip().lower() if req.destination else None
    type_set = {t.strip().lower() for t in req.property_types if t.strip()}
    req_amenities = {a.strip().lower() for a in req.required_amenities if a.strip()}

    matched: List[PropertyCandidate] = []
    for c in req.candidates:
        if c.min_available_rooms < req.rooms_needed:
            continue
        if dest_q:
            haystack = f"{c.city} {c.country} {c.name}".lower()
            if dest_q not in haystack:
                continue
        if req.max_price is not None and c.nightly_price > req.max_price:
            continue
        if req.min_guest_rating is not None and c.guest_rating < req.min_guest_rating:
            continue
        if type_set and c.property_type.lower() not in type_set:
            continue
        if req.free_cancellation_only and not c.free_cancellation:
            continue
        if req_amenities:
            cand_amenities = {a.lower() for a in c.amenities}
            if not req_amenities.issubset(cand_amenities):
                continue
        matched.append(c)
    return matched


def _compute_destination_analytics(candidates: List[PropertyCandidate]) -> List[DestinationStat]:
    grouped: Dict[tuple[str, str], List[PropertyCandidate]] = defaultdict(list)
    for c in candidates:
        grouped[(c.city, c.country)].append(c)

    stats: List[DestinationStat] = []
    for (city, country), items in sorted(grouped.items()):
        prices = [i.nightly_price for i in items]
        avg_price = quantize_money(sum(prices, Decimal("0")) / Decimal(len(prices)), "USD")
        avg_rating = round(sum(i.guest_rating for i in items) / len(items), 2)
        stats.append(
            DestinationStat(
                city=city,
                country=country,
                available_properties=len(items),
                total_available_rooms=sum(i.min_available_rooms for i in items),
                avg_nightly_price=avg_price,
                min_nightly_price=min(prices),
                max_nightly_price=max(prices),
                avg_guest_rating=avg_rating,
            )
        )
    stats.sort(key=lambda s: (-s.available_properties, -s.avg_guest_rating, s.city))
    return stats


def rank_and_aggregate(req: SearchRankRequest) -> SearchRankResponse:
    matched = _filter_candidates(req)
    analytics = _compute_destination_analytics(matched)

    if not matched:
        return SearchRankResponse(
            total_matched=0,
            sort_by=req.sort_by,
            ranking_weights=RANKING_WEIGHTS,
            ranking_assumptions=RANKING_ASSUMPTIONS,
            results=[],
            destination_analytics=[],
        )

    prices_float = sorted(float(c.nightly_price) for c in matched)
    mid = len(prices_float) // 2
    median_price = prices_float[mid] if len(prices_float) % 2 == 1 else (prices_float[mid - 1] + prices_float[mid]) / 2.0
    median_price = max(median_price, 1.0)

    ranked: List[RankedProperty] = []
    for c in matched:
        rating_comp = _bayesian_rating_score(c.guest_rating, c.review_count)
        ratio = median_price / max(float(c.nightly_price), 1.0)
        value_comp = max(0.35, min(1.0, 0.5 + 0.35 * min(ratio, 1.6)))
        avail_comp = min(1.0, math.log1p(c.min_available_rooms) / math.log1p(5))

        dist_km: Optional[float] = None
        if req.target_lat is not None and req.target_lng is not None:
            dist_km = haversine_km(req.target_lat, req.target_lng, c.latitude, c.longitude)
            geo_comp = max(0.0, 1.0 - (dist_km / 25.0))
        else:
            geo_comp = 0.75

        flex_comp = 1.0 if c.free_cancellation else 0.35
        editorial_comp = c.featured_score

        components = {
            "guest_rating_bayesian": round(rating_comp, 4),
            "price_value_index": round(value_comp, 4),
            "availability_confidence": round(avail_comp, 4),
            "geo_proximity": round(geo_comp, 4),
            "cancellation_flexibility": round(flex_comp, 4),
            "editorial_curation": round(editorial_comp, 4),
        }

        total_score = sum(components[k] * RANKING_WEIGHTS[k] for k in RANKING_WEIGHTS)
        ranked.append(
            RankedProperty(
                id=c.id,
                slug=c.slug,
                name=c.name,
                city=c.city,
                country=c.country,
                property_type=c.property_type,
                nightly_price=c.nightly_price,
                currency=c.currency,
                guest_rating=c.guest_rating,
                review_count=c.review_count,
                min_available_rooms=c.min_available_rooms,
                free_cancellation=c.free_cancellation,
                distance_km=dist_km,
                rank_score=round(total_score, 4),
                score_components=components,
            )
        )

    if req.sort_by == "price_asc":
        ranked.sort(key=lambda r: (r.nightly_price, -r.rank_score, r.slug))
    elif req.sort_by == "price_desc":
        ranked.sort(key=lambda r: (-r.nightly_price, -r.rank_score, r.slug))
    elif req.sort_by == "rating_desc":
        ranked.sort(key=lambda r: (-r.guest_rating, -r.review_count, r.slug))
    else:
        ranked.sort(key=lambda r: (-r.rank_score, -r.guest_rating, -r.review_count, r.slug))

    return SearchRankResponse(
        total_matched=len(ranked),
        sort_by=req.sort_by,
        ranking_weights=RANKING_WEIGHTS,
        ranking_assumptions=RANKING_ASSUMPTIONS,
        results=ranked,
        destination_analytics=analytics,
    )
