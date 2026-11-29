# Assessment 03 — Reservation Database

## Scope & Implementation Location
- **Primary modules**: `apps/api/src/db`
- **Summary**: Normalized PostgreSQL 16 schema with generated `available_rooms >= 0`, `CHECK (held_rooms + booked_rooms <= total_rooms)`, triggers, indexes, idempotent migrations, and 6-property / 90-day inventory seed.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
docker compose exec api node dist/db/migrate.js && docker compose exec api node dist/db/seed.js
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
