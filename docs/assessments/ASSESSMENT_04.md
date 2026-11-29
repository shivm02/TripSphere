# Assessment 04 — Booking Security

## Scope & Implementation Location
- **Primary modules**: `apps/api/src/middleware`
- **Summary**: JWT access tokens + rotated/revoked refresh tokens, 4-role RBAC, property staff ownership enforcement, timing-safe booking reference + email lookup, rate limiting, Helmet headers, and log secret redaction.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cd apps/api && npx vitest run tests/integration/api.integration.test.ts
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
