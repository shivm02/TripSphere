from decimal import Decimal
from app.models import PropertyCandidate, SearchRankRequest
from app.search_engine import RANKING_WEIGHTS, rank_and_aggregate


def test_ranking_weights_and_filtering():
    assert round(sum(RANKING_WEIGHTS.values()), 6) == 1.0
    res = rank_and_aggregate(
        SearchRankRequest(
            destination="Kyoto",
            rooms_needed=1,
            candidates=[
                PropertyCandidate(
                    id="p1", slug="kamo-cedar", name="Kamo Cedar Ryokan", city="Kyoto", country="Japan",
                    property_type="ryokan", star_rating=5, guest_rating=4.9, review_count=180,
                    latitude=35.012, longitude=135.676, min_available_rooms=4, nightly_price=Decimal("420.00"),
                    free_cancellation=True, amenities=["wifi", "onsen"], featured_score=0.95,
                ),
                PropertyCandidate(
                    id="p2", slug="sold-out", name="Sold Out Inn", city="Kyoto", country="Japan",
                    property_type="boutique_hotel", star_rating=4, guest_rating=5.0, review_count=100,
                    latitude=35.010, longitude=135.768, min_available_rooms=0, nightly_price=Decimal("150.00"),
                    free_cancellation=True, amenities=["wifi"],
                ),
            ],
        )
    )
    assert res.total_matched == 1
    assert res.results[0].slug == "kamo-cedar"
