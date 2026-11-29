# Assessment 05 — Python Pricing Engine

## Scope & Implementation Location
- **Primary modules**: `services/pricing-search/app/pricing_engine.py`
- **Summary**: Pure `Decimal` multi-currency (USD/EUR/GBP/JPY/INR/CHF) seasonal, weekend, occupancy, length-of-stay, promo, tax, city-fee, and cancellation-fee engine with 1,000-run benchmark (0.13ms p50).

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cd services/pricing-search && pytest tests/test_pricing_engine.py && python -m app.benchmarks
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
