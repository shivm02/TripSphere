# Assessment 08 — Travel Integrations

## Scope & Implementation Location
- **Primary modules**: `apps/api/src/modules/integrations`
- **Summary**: Sandbox payment gateway with outcome simulation, HMAC-SHA256 webhook verification + 300s replay guard + deduplication, Mailpit SMTP adapter, deterministic geocoding adapter, and circuit-broken channel sync.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cd apps/api && npx vitest run tests/unit/webhookSignature.test.ts
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
