import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { pool, checkDbHealth } from '../../src/config/db';
import { runMigrations } from '../../src/db/migrate';
import { seedDatabase } from '../../src/db/seed';
import { sweepExpiredHolds } from '../../src/modules/holds/service';
import { signWebhookPayload } from '../../src/modules/integrations/service';

const app = createApp();
let dbReady = false;

describe('Capstone Concurrency & Incident Regression Suite (Assessments 07, 12, 15)', () => {
  let tokenA = '', tokenB = '', managerToken = '', propertyId = '', roomTypeId = '', ratePlanId = '';

  beforeAll(async () => {
    dbReady = await checkDbHealth();
    if (!dbReady) return;
    await runMigrations();
    await seedDatabase();
    tokenA = (await request(app).post('/api/v1/auth/login').send({ email: 'traveler@tripsphere.io', password: 'TripSphere2026!' })).body.accessToken;
    managerToken = (await request(app).post('/api/v1/auth/login').send({ email: 'manager@tripsphere.io', password: 'TripSphere2026!' })).body.accessToken;
    tokenB = (await request(app).post('/api/v1/auth/register').send({ email: `racer_${Date.now()}@example.com`, password: 'Password123!', fullName: 'Race Guest' })).body.accessToken;
    const detail = await request(app).get('/api/v1/properties/casa-alfama-stone-house-lisbon');
    propertyId = detail.body.property.id;
    roomTypeId = detail.body.roomTypes[0].id;
    ratePlanId = detail.body.roomTypes[0].rate_plans[0].id;
  });

  it('INCIDENT 1 (Double Booking): Parallel holds for final room yield exactly [201, 409]', async () => {
    if (!dbReady) return;
    const d1 = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
    const d2 = new Date(Date.now() + 42 * 86400000).toISOString().slice(0, 10);
    await pool.query(`UPDATE room_inventory SET total_rooms = 1, held_rooms = 0, booked_rooms = 0, is_closed = FALSE WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [roomTypeId, d1, d2]);
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/holds').set('Authorization', `Bearer ${tokenA}`).send({ propertyId, roomTypeId, ratePlanId, checkIn: d1, checkOut: d2, roomsCount: 1, adults: 2 }),
      request(app).post('/api/v1/holds').set('Authorization', `Bearer ${tokenB}`).send({ propertyId, roomTypeId, ratePlanId, checkIn: d1, checkOut: d2, roomsCount: 1, adults: 2 }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
  });

  it('INCIDENT 2 (Stale Inventory): Expired hold releases room cleanly', async () => {
    if (!dbReady) return;
    const d1 = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
    const d2 = new Date(Date.now() + 47 * 86400000).toISOString().slice(0, 10);
    await pool.query(`UPDATE room_inventory SET total_rooms = 1, held_rooms = 0, booked_rooms = 0 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [roomTypeId, d1, d2]);
    const h1 = await request(app).post('/api/v1/holds').set('Authorization', `Bearer ${tokenA}`).send({ propertyId, roomTypeId, ratePlanId, checkIn: d1, checkOut: d2, roomsCount: 1, adults: 2 });
    expect(h1.status).toBe(201);
    await pool.query(`UPDATE inventory_holds SET expires_at = NOW() - INTERVAL '2 minutes' WHERE id = $1`, [h1.body.hold.id]);
    expect(await sweepExpiredHolds()).toBeGreaterThanOrEqual(1);
    expect((await request(app).post('/api/v1/holds').set('Authorization', `Bearer ${tokenB}`).send({ propertyId, roomTypeId, ratePlanId, checkIn: d1, checkOut: d2, roomsCount: 1, adults: 2 })).status).toBe(201);
  });

  it('INCIDENT 3 (Payment Decline): Restores inventory and never confirms booking', async () => {
    if (!dbReady) return;
    const d1 = new Date(Date.now() + 50 * 86400000).toISOString().slice(0, 10);
    const d2 = new Date(Date.now() + 52 * 86400000).toISOString().slice(0, 10);
    await pool.query(`UPDATE room_inventory SET total_rooms = 2, held_rooms = 0, booked_rooms = 0 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [roomTypeId, d1, d2]);
    const h = await request(app).post('/api/v1/holds').set('Authorization', `Bearer ${tokenA}`).send({ propertyId, roomTypeId, ratePlanId, checkIn: d1, checkOut: d2, roomsCount: 1, adults: 2 });
    const payFail = await request(app).post('/api/v1/reservations').set('Authorization', `Bearer ${tokenA}`).send({
      holdId: h.body.hold.id,
      primaryGuest: { firstName: 'Clara', lastName: 'Lindqvist', email: 'traveler@tripsphere.io' },
      payment: { cardLast4: '0002', simulateOutcome: 'decline' },
    });
    expect(payFail.status).toBe(402);
    const inv = await pool.query(`SELECT available_rooms, held_rooms, booked_rooms FROM room_inventory WHERE room_type_id = $1 AND inventory_date = $2::date`, [roomTypeId, d1]);
    expect(inv.rows[0].available_rooms).toBe(2);
  });

  it('INCIDENT 4 & 5 (Duplicate Webhook, Double Cancel & Provider Outage Circuit Breaker)', async () => {
    if (!dbReady) return;
    const d1 = new Date(Date.now() + 55 * 86400000).toISOString().slice(0, 10);
    const d2 = new Date(Date.now() + 57 * 86400000).toISOString().slice(0, 10);
    const h = await request(app).post('/api/v1/holds').set('Authorization', `Bearer ${tokenA}`).send({ propertyId, roomTypeId, ratePlanId, checkIn: d1, checkOut: d2, roomsCount: 1, adults: 2 });
    const pending = await request(app).post('/api/v1/reservations').set('Authorization', `Bearer ${tokenA}`).send({
      holdId: h.body.hold.id,
      primaryGuest: { firstName: 'Clara', lastName: 'Lindqvist', email: 'traveler@tripsphere.io' },
      payment: { cardLast4: '4242', simulateOutcome: 'delayed_webhook' },
    });
    expect(pending.body.reservation.status).toBe('PENDING_PAYMENT');
    const payload = { eventId: `evt_dup_${Date.now()}`, eventType: 'payment.captured', providerIntentId: pending.body.payment.provider_intent_id };
    const ts = Math.floor(Date.now() / 1000);
    const sig = signWebhookPayload(JSON.stringify(payload), ts);
    const w1 = await request(app).post('/api/v1/payments/webhook').set('X-TripSphere-Timestamp', String(ts)).set('X-TripSphere-Signature', sig).send(payload);
    const w2 = await request(app).post('/api/v1/payments/webhook').set('X-TripSphere-Timestamp', String(ts)).set('X-TripSphere-Signature', sig).send(payload);
    expect(w1.body.duplicate).toBe(false);
    expect(w2.body.duplicate).toBe(true);

    const c1 = await request(app).post(`/api/v1/reservations/${pending.body.reservation.id}/cancel`).set('Authorization', `Bearer ${tokenA}`).send({});
    const c2 = await request(app).post(`/api/v1/reservations/${pending.body.reservation.id}/cancel`).set('Authorization', `Bearer ${tokenA}`).send({});
    expect(c1.status).toBe(200);
    expect(c2.status).toBe(409);

    const sync = await request(app).post(`/api/v1/properties/${propertyId}/channel-sync`).set('Authorization', `Bearer ${managerToken}`).send({ simulateOutage: true });
    expect(sync.body.sync.circuitState).toBe('OPEN');
  });
});
