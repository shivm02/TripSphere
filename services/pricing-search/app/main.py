from __future__ import annotations

import json
import logging
import time
import uuid
from typing import Dict

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse, PlainTextResponse

from app.models import (
    CancellationFeeRequest,
    CancellationFeeResponse,
    PricingQuoteRequest,
    PricingQuoteResponse,
    SearchRankRequest,
    SearchRankResponse,
)
from app.pricing_engine import calculate_cancellation_fee, calculate_quote
from app.search_engine import RANKING_ASSUMPTIONS, RANKING_WEIGHTS, rank_and_aggregate

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("tripsphere.pricing_search")

app = FastAPI(
    title="TripSphere Pricing & Search Intelligence Service",
    version="1.0.0",
    description="Decimal-precision hospitality pricing, cancellation fee engine, property ranking, and destination analytics.",
)

METRICS: Dict[str, int] = {
    "quotes_computed": 0,
    "cancellations_computed": 0,
    "search_ranks_computed": 0,
    "errors_total": 0,
}


@app.middleware("http")
async def request_context_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    started = time.perf_counter()
    try:
        response: Response = await call_next(request)
    except Exception as exc:
        METRICS["errors_total"] += 1
        logger.error(json.dumps({"event": "unhandled_exception", "request_id": request_id, "path": request.url.path, "error_type": type(exc).__name__}))
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "INTERNAL_PRICING_ERROR", "message": "An unexpected processing error occurred.", "requestId": request_id}},
            headers={"X-Request-ID": request_id},
        )
    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    response.headers["X-Request-ID"] = request_id
    logger.info(json.dumps({"event": "http_request", "request_id": request_id, "method": request.method, "path": request.url.path, "status": response.status_code, "duration_ms": elapsed_ms}))
    return response


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "pricing-search", "version": "1.0.0"}


@app.get("/ready")
async def ready() -> dict:
    return {"status": "ready", "service": "pricing-search"}


@app.get("/metrics", response_class=PlainTextResponse)
async def metrics() -> str:
    lines = [
        "# TYPE tripsphere_pricing_quotes_total counter",
        f'tripsphere_pricing_quotes_total {METRICS["quotes_computed"]}',
        "# TYPE tripsphere_cancellation_quotes_total counter",
        f'tripsphere_cancellation_quotes_total {METRICS["cancellations_computed"]}',
        "# TYPE tripsphere_search_ranks_total counter",
        f'tripsphere_search_ranks_total {METRICS["search_ranks_computed"]}',
        "# TYPE tripsphere_pricing_errors_total counter",
        f'tripsphere_pricing_errors_total {METRICS["errors_total"]}',
    ]
    return "\n".join(lines) + "\n"


@app.post("/v1/pricing/quote", response_model=PricingQuoteResponse)
async def pricing_quote(payload: PricingQuoteRequest) -> PricingQuoteResponse:
    result = calculate_quote(payload)
    METRICS["quotes_computed"] += 1
    return result


@app.post("/v1/pricing/cancellation-fee", response_model=CancellationFeeResponse)
async def cancellation_fee(payload: CancellationFeeRequest) -> CancellationFeeResponse:
    result = calculate_cancellation_fee(payload)
    METRICS["cancellations_computed"] += 1
    return result


@app.post("/v1/search/rank", response_model=SearchRankResponse)
async def search_rank(payload: SearchRankRequest) -> SearchRankResponse:
    result = rank_and_aggregate(payload)
    METRICS["search_ranks_computed"] += 1
    return result


@app.get("/v1/search/assumptions")
async def ranking_assumptions() -> dict:
    return {"weights": RANKING_WEIGHTS, "assumptions": RANKING_ASSUMPTIONS}
