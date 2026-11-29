# Assessment 13 — Travel API Documentation

## Scope & Implementation Location
- **Primary modules**: `docs/API_SPEC.yaml`
- **Summary**: OpenAPI 3.1 specification mounted interactively at `/docs` via Swagger UI plus importable Postman v2.1 collection (`docs/TripSphere.postman_collection.json`).

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
curl -I http://localhost:4000/docs/
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
