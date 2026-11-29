# TripSphere — Travel Search, Hotel Inventory & Reservation Platform

TripSphere is a full-stack hospitality search, date-based room inventory, and transactional reservation platform built across Next.js 15, Express 4, Python 3.12 FastAPI, PostgreSQL 16, Redis 7, BullMQ, and Docker Compose.

## Architecture Overview
- **Frontend (`apps/web`)**: Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, Zod.
- **Core Booking API (`apps/api`)**: Node.js 22, Express 4, TypeScript, PostgreSQL (`pg`), JWT + refresh rotation, RBAC, BullMQ async worker.
- **Pricing & Search Intelligence (`services/pricing-search`)**: Python 3.12, FastAPI, Pydantic v2, exact `Decimal` currency math, Bayesian + Haversine property ranking, destination analytics.
- **Infrastructure (`docker-compose*.yml`, `infra/`)**: PostgreSQL 16, Redis 7, Mailpit SMTP sandbox, Caddy 2.8 HTTPS reverse proxy (prod), backup/restore scripts, Prometheus metrics, GitHub Actions CI/CD.

## Quick Start (Docker Compose — Windows PowerShell / macOS / Linux)

1. **Copy environment template**:
   ```powershell
   Copy-Item .env.example .env
   ```
   *(If ports `3000` or `4000` are busy on your machine, edit `WEB_PORT`, `API_PORT`, and `NEXT_PUBLIC_API_URL` inside `.env`.)*

2. **Build and launch all 7 containers**:
   ```powershell
   docker compose up -d --build
   ```
   The API entrypoint automatically runs idempotent SQL migrations and seeds 6 properties, 12 room types, 90 days of date-based inventory, and 4 role accounts.

3. **Access the running services**:
   - **Web App**: `http://localhost:3000`
   - **Booking API & Swagger UI**: `http://localhost:4000/docs`
   - **FastAPI Pricing & Search OpenAPI**: `http://localhost:8000/docs`
   - **Mailpit Email Inbox**: `http://localhost:8025`

## Seeded Evaluation Accounts (Password: `TripSphere2026!`)

| Role | Email | Capabilities |
| :--- | :--- | :--- |
| **Traveler** | `traveler@tripsphere.io` | Search, hold rooms, checkout (succeed/decline/webhook), view itineraries, cancel & refund |
| **Property Manager** | `manager@tripsphere.io` | Manage room inventory allotments, rate overrides, blackout dates, channel sync, property bookings |
| **Support Agent** | `support@tripsphere.io` | Cross-booking assistance, lookup, cancellation support, operational health view |
| **Platform Admin** | `admin@tripsphere.io` | Full RBAC, system health, webhook reconciliation logs, failed-job retries, audit trail |

Demo lookup reference: `TRP-2026-KYOTO1` with email `traveler@tripsphere.io`.

## Running Automated Test Suites

```bash
# 1. Python Pricing Engine, Search Ranking & Benchmarks (Assessments 05 & 06)
docker compose exec pricing-search pytest -v
docker compose exec pricing-search python -m app.benchmarks

# 2. Core API Unit, Integration, Concurrency & Incident Regression Tests (Assessments 02, 04, 07, 08, 12, 15)
cd apps/api && npm install && npm test

# 3. Frontend Component & Utility Tests (Assessment 01)
cd apps/web && npm install && npm test

# 4. Full Stack Smoke Test (Assessment 09 & 14)
bash infra/scripts/smoke-test.sh
```

## Documentation & Submission Artifacts
- **Architecture, ER & Data-Flow Diagrams**: `docs/ARCHITECTURE.md`
- **OpenAPI 3.1 Specification**: `docs/API_SPEC.yaml` (live at `/docs`)
- **Postman Collection v2.1**: `docs/TripSphere.postman_collection.json`
- **Production Deployment & Backup Runbook**: `docs/DEPLOYMENT.md`
- **Incident Simulation RCAs (Assessment 15)**: `docs/INCIDENT_SIMULATION_RCA.md`
- **All 15 Assessment Checklists**: `docs/assessments/ASSESSMENT_01.md` through `ASSESSMENT_15.md`

## Known Limitations & Mocked Integrations
- **Payments**: Runs in deterministic sandbox mode (`cardLast4: 0002` or `simulateOutcome: decline` triggers failure; `delayed_webhook` awaits signed HMAC callback). No real card data is stored or processed.
- **Email**: Delivered to local Mailpit SMTP container (`localhost:8025`) rather than a live commercial SMTP relay.
- **Geocoding & Channel Manager**: Implemented via deterministic sandbox adapters with circuit-breaker fault simulation so the stack runs 100% offline/locally without third-party API keys.
