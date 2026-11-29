# Assessment 15 — Production Incident Simulations & Root Cause Analyses (RCAs)

All 5 mandatory incidents are reproducible and covered by automated regression tests in `apps/api/tests/integration/concurrency.test.ts`.

## Incident 1: Double Booking on Overlapping Dates
- **Symptom**: Two travelers submit concurrent holds for the final remaining room across overlapping dates.
- **Root Cause**: Non-transactional check-then-update patterns allow both requests to read `available_rooms = 1` before either writes.
- **Resolution**:
  1. PostgreSQL `CHECK (held_rooms + booked_rooms <= total_rooms)` + generated column `available_rooms >= 0`.
  2. `SELECT ... FROM room_inventory WHERE ... ORDER BY inventory_date ASC FOR UPDATE` locks nights deterministically in ascending order to prevent both races and deadlocks.
- **Regression Test**: `INCIDENT 1 (Double Booking)` in `concurrency.test.ts` asserts parallel `Promise.all` requests return `[201, 409]`.

## Incident 2: Stale Inventory from Abandoned / Expired Holds
- **Symptom**: A traveler abandons checkout; rooms remain stuck in `held_rooms` past the 15-minute TTL.
- **Root Cause**: Relying solely on client-side release calls fails when browsers close or network drops.
- **Resolution**: Dual sweeper architecture — BullMQ repeatable job (`sweep-expired-holds` every 30s) plus on-demand transactional `sweepExpiredHolds(client, roomTypeId)` using `FOR UPDATE SKIP LOCKED` before every hold attempt.
- **Regression Test**: `INCIDENT 2 (Stale Inventory)` sets `expires_at` in the past, runs sweeper, and confirms next traveler succeeds (`201`).

## Incident 3: Payment Failure & Webhook Mismatch
- **Symptom**: Declined card or duplicate asynchronous payment webhook leaves an unpaid booking confirmed or double-decrements inventory.
- **Root Cause**: Confirming reservations before payment authorization or trusting unverified/non-idempotent webhooks.
- **Resolution**:
  1. Declined sandbox charges (`cardLast4: '0002'` or `simulateOutcome: 'decline'`) immediately release `held_rooms`, record `PAYMENT_FAILED`, and return HTTP `402`.
  2. Webhook endpoint validates HMAC-SHA256 (`X-TripSphere-Signature`), rejects timestamps outside 300s replay window, and deduplicates on unique `webhook_events.event_id`.
- **Regression Test**: `INCIDENT 3` & `INCIDENT 4` verify `402` restores `available_rooms` and duplicate signed webhooks return `duplicate: true`.

## Incident 4: Cancellation Failure & Double Refund
- **Symptom**: Rapid double-click on Cancel triggers two refund calls or negative `booked_rooms`.
- **Root Cause**: Unsynchronized state transitions on the reservation row.
- **Resolution**: `SELECT ... FROM reservations WHERE id = $1 FOR UPDATE OF r` rejects any already `CANCELLED`/`REFUNDED` booking with `409 Conflict`, plus `Idempotency-Key` middleware support.
- **Regression Test**: Second cancel request returns `409`.

## Incident 5: External Hotel Channel Manager Outage
- **Symptom**: Upstream channel sync endpoint times out or fails during peak traffic.
- **Root Cause**: Tight synchronous coupling to third-party channel APIs blocks core bookings.
- **Resolution**: `syncExternalChannelInventory()` implements a 30-second circuit breaker returning `circuitState: 'OPEN', status: 'DEGRADED_FALLBACK'` while PostgreSQL remains authoritative for direct reservations.
- **Regression Test**: Simulated outage triggers circuit open state cleanly (`200 DEGRADED_FALLBACK`).
