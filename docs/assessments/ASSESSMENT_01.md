# Assessment 01 — Travel Frontend

## Scope & Implementation Location
- **Primary modules**: `apps/web`
- **Summary**: Editorial Next.js 15 App Router UI covering search, filters, property detail, room/rate comparison, 15-min checkout hold timer, traveler itineraries, property portal, and admin console.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cd apps/web && npm test
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
