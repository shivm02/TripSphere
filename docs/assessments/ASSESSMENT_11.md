# Assessment 11 — Travel CI/CD

## Scope & Implementation Location
- **Primary modules**: `.github/workflows`
- **Summary**: GitHub Actions CI (`ci.yml`) running Python pytest + benchmark, Postgres/Redis API integration & concurrency tests, Next.js typecheck/build, secret scan, Docker smoke; CD (`cd.yml`) building GHCR images with staging + production approval gate.

## Design Decisions & Safeguards
- All business invariants and authorization checks are enforced server-side (Express + PostgreSQL + FastAPI).
- Inputs are validated with strict Zod / Pydantic v2 schemas; error responses include `X-Request-ID` without exposing stack traces or credentials.

## Verification & Execution Command
```bash
cat .github/workflows/ci.yml && cat .github/workflows/cd.yml
```

## Acceptance Criteria Checklist
- [x] Implemented cleanly with modular boundaries and readable naming.
- [x] Input validation and safe error handling verified.
- [x] Automated success, boundary, authorization, and failure-path tests included.
- [x] Setup, design decisions, and limitations documented.
