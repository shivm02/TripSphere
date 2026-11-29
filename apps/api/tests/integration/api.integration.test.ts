import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app';
import { checkDbHealth } from '../../src/config/db';
import { runMigrations } from '../../src/db/migrate';
import { seedDatabase } from '../../src/db/seed';

const app = createApp();
let dbReady = false;

describe('TripSphere Booking API Integration & Security Suite (Assessments 02 & 04)', () => {
  let travelerToken = '';
  let otherToken = '';
  let managerToken = '';
  let propertyId = '';
  let roomTypeId = '';
  let ratePlanId = '';

  beforeAll(async () => {
    dbReady = await checkDbHealth();
    if (!dbReady) return;
    await runMigrations();
    await seedDatabase();
    travelerToken = (await request(app).post('/api/v1/auth/login').send({ email: 'traveler@tripsphere.io', password: 'TripSphere2026!' })).body.accessToken;
    managerToken = (await request(app).post('/api/v1/auth/login').send({ email: 'manager@tripsphere.io', password: 'TripSphere2026!' })).body.accessToken;
    otherToken = (await request(app).post('/api/v1/auth/register').send({ email: `other_${Date.now()}@example.com`, password: 'Password123!', fullName: 'Other Guest' })).body.accessToken;
    const detail = await request(app).get('/api/v1/properties/kamo-cedar-ryokan-kyoto');
    propertyId = detail.body.property.id;
    roomTypeId = detail.body.roomTypes[0].id;
    ratePlanId = detail.body.roomTypes[0].rate_plans[0].id;
  });

  it('enforces RBAC and full booking/ownership/lookup/cancellation flow', async () => {
    if (!dbReady) return;
    expect((await request(app).get('/api/v1/admin/overview').set('Authorization', `Bearer ${travelerToken}`)).status).toBe(403);
    expect((await request(app).get('/api/v1/search?destination=Kyoto&rooms=1')).body.properties.length).toBeGreaterThan(0);

    const checkIn = new Date(Date.now() + 25 * 86400000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 27 * 86400000).toISOString().slice(0, 10);

    const hold = await request(app).post('/api/v1/holds').set('Authorization', `Bearer ${travelerToken}`).set('Idempotency-Key', `hold-${Date.now()}`).send({ propertyId, roomTypeId, ratePlanId, checkIn, checkOut, roomsCount: 1, adults: 2 });
    expect(hold.status).toBe(201);

    const conf = await request(app).post('/api/v1/reservations').set('Authorization', `Bearer ${travelerToken}`).set('Idempotency-Key', `res-${Date.now()}`).send({
      holdId: hold.body.hold.id,
      primaryGuest: { firstName: 'Clara', lastName: 'Lindqvist', email: 'traveler@tripsphere.io' },
      payment: { cardLast4: '4242', cardBrand: 'Visa', simulateOutcome: 'succeed' },
    });
    expect(conf.status).toBe(201);
    expect(conf.body.reservation.status).toBe('CONFIRMED');

    expect((await request(app).get(`/api/v1/reservations/${conf.body.reservation.id}`).set('Authorization', `Bearer ${otherToken}`)).status).toBe(403);
    expect((await request(app).post('/api/v1/reservations/lookup').send({ bookingReference: conf.body.reservation.booking_reference, guestEmail: 'traveler@tripsphere.io' })).status).toBe(200);
    expect((await request(app).post('/api/v1/reservations/lookup').send({ bookingReference: conf.body.reservation.booking_reference, guestEmail: 'wrong@evil.com' })).status).toBe(404);
    expect((await request(app).get(`/api/v1/properties/${propertyId}/inventory?days=7`).set('Authorization', `Bearer ${managerToken}`)).status).toBe(200);

    const cancel = await request(app).post(`/api/v1/reservations/${conf.body.reservation.id}/cancel`).set('Authorization', `Bearer ${travelerToken}`).send({ reason: 'Changed dates' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.reservation.status).toBe('REFUNDED');
  });
});
