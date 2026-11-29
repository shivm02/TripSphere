from __future__ import annotations

import statistics
import time
from datetime import date
from decimal import Decimal

from app.models import CurrencyCode, PricingQuoteRequest, PropertyCandidate, SearchRankRequest
from app.pricing_engine import calculate_quote
from app.search_engine import rank_and_aggregate


def run_benchmarks() -> dict:
    quote_req = PricingQuoteRequest(
        property_id="prop-kyoto-01",
        room_type_id="rt-garden-suite",
        check_in=date(2026, 4, 2),
        check_out=date(2026, 4, 7),
        rooms=2,
        adults=5,
        children=1,
        base_nightly_rate=Decimal("320.00"),
        currency=CurrencyCode.USD,
        promo_code="SPRING10",
    )

    quote_latencies_ms = []
    first_result = calculate_quote(quote_req)
    for _ in range(1000):
        t0 = time.perf_counter()
        res = calculate_quote(quote_req)
        quote_latencies_ms.append((time.perf_counter() - t0) * 1000)
        assert res.grand_total_minor == first_result.grand_total_minor

    candidates = [
        PropertyCandidate(
            id=f"prop-{i}",
            slug=f"boutique-stay-{i}",
            name=f"Maison Horizon {i}",
            city="Kyoto" if i % 2 == 0 else "Lisbon",
            country="Japan" if i % 2 == 0 else "Portugal",
            property_type="ryokan" if i % 3 == 0 else "boutique_hotel",
            star_rating=4 + (i % 2),
            guest_rating=round(4.1 + (i % 9) * 0.1, 2),
            review_count=12 + i * 7,
            latitude=35.0116 + (i * 0.004),
            longitude=135.7681 + (i * 0.004),
            min_available_rooms=1 + (i % 6),
            nightly_price=Decimal(str(180 + (i * 15))),
            free_cancellation=(i % 3 != 0),
            amenities=["wifi", "breakfast", "onsen" if i % 2 == 0 else "terrace"],
            featured_score=round(0.4 + (i % 6) * 0.1, 2),
        )
        for i in range(50)
    ]

    rank_req = SearchRankRequest(
        destination="Kyoto",
        target_lat=35.0116,
        target_lng=135.7681,
        rooms_needed=1,
        candidates=candidates,
    )

    rank_latencies_ms = []
    for _ in range(500):
        t0 = time.perf_counter()
        r = rank_and_aggregate(rank_req)
        rank_latencies_ms.append((time.perf_counter() - t0) * 1000)
        assert r.total_matched == 25

    quote_latencies_ms.sort()
    rank_latencies_ms.sort()
    summary = {
        "pricing_quotes_runs": 1000,
        "pricing_p50_ms": round(statistics.median(quote_latencies_ms), 4),
        "pricing_p95_ms": round(quote_latencies_ms[int(0.95 * len(quote_latencies_ms))], 4),
        "pricing_sample_grand_total": str(first_result.grand_total),
        "ranking_runs": 500,
        "ranking_candidates_per_run": 50,
        "ranking_p50_ms": round(statistics.median(rank_latencies_ms), 4),
        "ranking_p95_ms": round(rank_latencies_ms[int(0.95 * len(rank_latencies_ms))], 4),
    }
    print("Benchmark:", summary)
    return summary


if __name__ == "__main__":
    run_benchmarks()
