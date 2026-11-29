# Changelog

## [v1.0.0] - 2026-11-30
### Added
- Complete TripSphere travel search, hotel inventory, and reservation platform across all 15 mandatory assessments.
- Next.js 15 editorial hospitality frontend (`apps/web`) with search, property detail, live checkout timer, traveler itineraries, property manager portal, and admin operations console.
- Express 4 + PostgreSQL 16 transactional booking API (`apps/api`) with deadlock-free inventory holds, RBAC, HMAC-SHA256 webhooks, Mailpit email adapter, and BullMQ expired-hold sweeper.
- Python 3.12 FastAPI Decimal pricing, cancellation fee, Bayesian+Haversine ranking, and destination analytics engine (`services/pricing-search`).
- Full Docker Compose local/staging/prod topology, Caddy HTTPS reverse proxy, backup/restore scripts, CI/CD workflows, OpenAPI 3.1 spec, Postman collection, and incident RCA regression tests.
