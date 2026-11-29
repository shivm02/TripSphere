# Assessment 07 — Reservation Consistency Engine

## Scope & Implementation Location
- **Primary modules**: `apps/api/src/modules/holds`
- **Summary**: Deadlock-free ascending `inventory_date` `FOR UPDATE` row locks, on-demand + BullMQ expired-hold sweeping (`FOR UPDATE SKIP LOCKED`), atomic `held -> booked` conversion, and `Idempotency-Key` replay safety.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cd apps/api && npx vitest run tests/integration/concurrency.test.ts
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
