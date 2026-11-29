# Assessment 06 — FastAPI Search & Recommendation

## Scope & Implementation Location
- **Primary modules**: `services/pricing-search/app/search_engine.py`
- **Summary**: Availability aggregation, transparent 6-factor weighted ranking (Bayesian guest rating, median price value, log availability, Haversine geo proximity, flexibility, curation) and destination analytics.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cd services/pricing-search && pytest tests/test_search_ranking.py tests/test_api_httpx.py
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
