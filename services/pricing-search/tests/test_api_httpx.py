import pytest
from httpx import ASGITransport, AsyncClient
from app.main import app


@pytest.mark.asyncio
async def test_health_and_quote_endpoint():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        h = await client.get("/health")
        assert h.status_code == 200
        q = await client.post(
            "/v1/pricing/quote",
            json={
                "property_id": "prop-1",
                "room_type_id": "rt-1",
                "check_in": "2026-06-18",
                "check_out": "2026-06-21",
                "rooms": 1,
                "adults": 2,
                "base_nightly_rate": "260.00",
                "currency": "USD",
            },
        )
        assert q.status_code == 200
        assert q.json()["nights"] == 3
        assert "X-Request-ID" in q.headers
