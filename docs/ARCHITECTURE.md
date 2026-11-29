# TripSphere Architecture, ER Schema & Data Flow

## 1. System Architecture & Service Boundaries

```mermaid
flowchart TB
  Browser[Traveler / Hotelier / Admin Browser] -->|HTTPS :443| Caddy[Caddy TLS Reverse Proxy]
  Caddy --> Web[Next.js 15 App Router UI :3000]
  Caddy -->|/api/* /docs /health| API[Express 4 Core Booking API :4000]
  Web -->|TanStack Query REST + JWT| API
  API -->|SQL Transactions & Row Locks| PG[(PostgreSQL 16 System of Record)]
  API -->|Decimal Pricing & Bayesian Ranking| PY[FastAPI Pricing & Search :8000]
  API -->|BullMQ Jobs / Cache| Redis[(Redis 7 AOF)]
  Worker[BullMQ Async Worker] -->|30s Expired Hold Sweep| PG
  Worker --> Redis
  API -->|SMTP Confirmation & Cancellation| Mailpit[Mailpit SMTP Sandbox :8025]
```

### Authoritative Ownership Rules
- **PostgreSQL (`apps/api`)**: Single system of record for users, RBAC, properties, room types, date-based `room_inventory`, `inventory_holds`, `reservations`, `payments`, `refunds`, `webhook_events`, and `audit_logs`.
- **FastAPI (`services/pricing-search`)**: Stateless, deterministic computation engine for multi-currency `Decimal` quotes, cancellation fee evaluation, Bayesian + Haversine property ranking, and destination analytics. Never duplicates persistent booking records.
- **Next.js (`apps/web`)**: Strictly presentation and UX validation; all security, authorization, inventory locking, and monetary totals are enforced server-side.

## 2. Database Entity-Relationship Diagram (PostgreSQL 16)

```mermaid
erDiagram
  USERS ||--o{ REFRESH_TOKENS : owns
  USERS ||--o{ PROPERTIES : manages
  USERS ||--o{ INVENTORY_HOLDS : creates
  USERS ||--o{ RESERVATIONS : books
  PROPERTIES ||--o{ ROOM_TYPES : contains
  PROPERTIES ||--o{ PROPERTY_STAFF : assigns
  ROOM_TYPES ||--o{ RATE_PLANS : offers
  CANCELLATION_POLICIES ||--o{ RATE_PLANS : governs
  ROOM_TYPES ||--o{ ROOM_INVENTORY : tracks_by_date
  INVENTORY_HOLDS ||--o| RESERVATIONS : converts_to
  RESERVATIONS ||--o{ RESERVATION_GUESTS : lists
  RESERVATIONS ||--o{ PAYMENTS : settles
  PAYMENTS ||--o{ REFUNDS : issues
  RESERVATIONS ||--o{ NOTIFICATIONS : triggers
```

## 3. Concurrency-Safe Checkout Data Flow (Browser → DB → Back)

```mermaid
sequenceDiagram
  participant U as Traveler Browser
  participant A as Express API
  participant P as FastAPI Pricing
  participant DB as PostgreSQL 16
  participant M as Mailpit SMTP

  U->>A: POST /api/v1/holds (Idempotency-Key)
  A->>DB: BEGIN + sweepExpiredHolds(FOR UPDATE SKIP LOCKED)
  A->>DB: SELECT room_inventory ORDER BY inventory_date ASC FOR UPDATE
  A->>P: POST /v1/pricing/quote (Decimal math)
  P-->>A: Exact nightly breakdown + grand_total_minor
  A->>DB: UPDATE held_rooms = held_rooms + N; INSERT inventory_holds (15m TTL)
  A->>DB: COMMIT
  A-->>U: 201 Created { holdId, expiresAt }

  U->>A: POST /api/v1/reservations (Idempotency-Key, cardLast4)
  A->>DB: BEGIN + SELECT hold FOR UPDATE + SELECT room_inventory ASC FOR UPDATE
  A->>A: Verify sandbox payment
  alt Payment Captured
    A->>DB: held_rooms - N, booked_rooms + N, status = CONFIRMED
    A->>DB: COMMIT
    A->>M: Send confirmation email
    A-->>U: 201 Confirmed { booking_reference }
  else Payment Declined
    A->>DB: held_rooms - N, hold = RELEASED, reservation = PAYMENT_FAILED
    A->>DB: COMMIT
    A-->>U: 402 PAYMENT_FAILED (Inventory restored)
  end
```
