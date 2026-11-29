## Summary
<!-- Link Assessment ID and summarize architectural or domain changes -->

## Booking-State & Data-Integrity Review Checklist
- [ ] State transitions (`HELD -> CONFIRMED -> CANCELLED`, `REFUNDED`) run inside PostgreSQL transactions.
- [ ] `room_inventory` locks acquired in `inventory_date ASC` order (`FOR UPDATE`) to prevent deadlocks.
- [ ] Mutating endpoints support `Idempotency-Key` or safe retry semantics.
- [ ] Server-side Zod / Pydantic v2 validation enforced; zero PII or stack trace leaks.
- [ ] Currency precision uses integer minor units or Python `Decimal`.
- [ ] Automated unit, integration, concurrency, or regression tests pass.
- [ ] OpenAPI spec and assessment documentation updated.
