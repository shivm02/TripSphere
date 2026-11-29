import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db';
import { authenticate } from '../../middleware/auth';
import { idempotencyMiddleware } from '../../middleware/idempotency';
import { rateLimit } from '../../middleware/rateLimit';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { cancelReservation, confirmHoldToReservation, previewCancellation } from './service';

export const reservationsRouter = Router();

const createReservationSchema = z.object({
  holdId: z.string().uuid(),
  primaryGuest: z.object({ firstName: z.string().min(1).max(80), lastName: z.string().min(1).max(80), email: z.string().email().max(180), phone: z.string().max(32).optional() }),
  additionalGuests: z.array(z.object({ firstName: z.string().min(1).max(80), lastName: z.string().min(1).max(80), email: z.string().email().max(180) })).max(10).optional(),
  specialRequests: z.string().max(500).optional(),
  payment: z.object({ cardLast4: z.string().regex(/^\d{4}$/), cardBrand: z.string().max(30).optional(), simulateOutcome: z.enum(['succeed', 'decline', 'delayed_webhook']).default('succeed') }),
});
const lookupSchema = z.object({ bookingReference: z.string().min(6).max(32), guestEmail: z.string().email() });
const cancelSchema = z.object({ reason: z.string().max(300).optional() });

reservationsRouter.post('/', authenticate, idempotencyMiddleware, validateBody(createReservationSchema), async (req, res, next) => {
  try {
    const outcome = await confirmHoldToReservation({ ...req.body, userId: req.user!.id, userRole: req.user!.role, idempotencyKey: req.header('Idempotency-Key') ?? undefined, requestId: req.requestId });
    res.status(201).json({ reservation: outcome.reservation, payment: outcome.payment });
  } catch (err) { next(err); }
});

reservationsRouter.post('/lookup', rateLimit(60000, 15), validateBody(lookupSchema), async (req, res, next) => {
  try {
    const refCode = req.body.bookingReference.trim().toUpperCase();
    const email = req.body.guestEmail.trim().toLowerCase();
    const found = await query<{ booking_reference: string; status: string; check_in: string; check_out: string; nights: number; rooms_count: number; adults: number; children: number; currency: string; grand_total: string; property_name: string; city: string; country: string; address_line: string; check_in_time: string; check_out_time: string; room_type_name: string; primary_email: string; primary_guest_name: string }>(
      `SELECT r.booking_reference, r.status, to_char(r.check_in,'YYYY-MM-DD') AS check_in, to_char(r.check_out,'YYYY-MM-DD') AS check_out,
              r.nights, r.rooms_count, r.adults, r.children, r.currency, r.grand_total::text,
              p.name AS property_name, p.city, p.country, p.address_line, p.check_in_time, p.check_out_time, rt.name AS room_type_name,
              g.email AS primary_email, (g.first_name || ' ' || g.last_name) AS primary_guest_name
       FROM reservations r JOIN properties p ON p.id = r.property_id JOIN room_types rt ON rt.id = r.room_type_id
       JOIN reservation_guests g ON g.reservation_id = r.id AND g.is_primary = TRUE WHERE r.booking_reference = $1`,
      [refCode]
    );
    const row = found.rows[0];
    if (!row) throw new NotFoundError('No booking matches that reference and email combination');
    const a = Buffer.from(row.primary_email.toLowerCase(), 'utf8');
    const b = Buffer.from(email, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new NotFoundError('No booking matches that reference and email combination');

    res.json({
      itinerary: {
        bookingReference: row.booking_reference, status: row.status, guestName: row.primary_guest_name, propertyName: row.property_name,
        address: `${row.address_line}, ${row.city}, ${row.country}`, roomType: row.room_type_name, checkIn: row.check_in, checkOut: row.check_out,
        checkInTime: row.check_in_time, checkOutTime: row.check_out_time, nights: row.nights, roomsCount: row.rooms_count,
        guests: { adults: row.adults, children: row.children }, currency: row.currency, grandTotal: row.grand_total,
      },
    });
  } catch (err) { next(err); }
});

reservationsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'mine';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : null;
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (scope === 'managed' && req.user!.role === 'PROPERTY_MANAGER') {
      params.push(req.user!.id);
      conditions.push(`(p.owner_id = $${params.length} OR EXISTS (SELECT 1 FROM property_staff ps WHERE ps.property_id = p.id AND ps.user_id = $${params.length}))`);
    } else if (scope === 'all' && (req.user!.role === 'ADMIN' || req.user!.role === 'SUPPORT_AGENT')) {
      // global scope
    } else {
      params.push(req.user!.id);
      conditions.push(`r.user_id = $${params.length}`);
    }
    if (statusFilter) { params.push(statusFilter); conditions.push(`r.status = $${params.length}`); }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT r.id, r.booking_reference, r.status, to_char(r.check_in,'YYYY-MM-DD') AS check_in, to_char(r.check_out,'YYYY-MM-DD') AS check_out,
              r.nights, r.rooms_count, r.adults, r.children, r.currency, r.subtotal, r.discounts_total, r.taxes_total, r.city_fees_total,
              r.grand_total, r.cancellation_fee, r.refund_amount, r.special_requests, r.cancelled_at, r.created_at,
              p.id AS property_id, p.slug AS property_slug, p.name AS property_name, p.city, p.country, p.address_line, p.hero_image_url, p.check_in_time, p.check_out_time,
              rt.name AS room_type_name, rp.name AS rate_plan_name, cp.name AS cancellation_policy_name, cp.policy_type,
              (SELECT json_agg(json_build_object('firstName', g.first_name, 'lastName', g.last_name, 'email', g.email, 'isPrimary', g.is_primary)) FROM reservation_guests g WHERE g.reservation_id = r.id) AS guests,
              (SELECT json_build_object('id', pay.id, 'status', pay.status, 'providerIntentId', pay.provider_intent_id, 'cardLast4', pay.card_last4, 'cardBrand', pay.card_brand) FROM payments pay WHERE pay.reservation_id = r.id ORDER BY pay.created_at DESC LIMIT 1) AS payment
       FROM reservations r JOIN properties p ON p.id = r.property_id JOIN room_types rt ON rt.id = r.room_type_id
       JOIN rate_plans rp ON rp.id = r.rate_plan_id JOIN cancellation_policies cp ON cp.id = r.cancellation_policy_id
       ${whereClause} ORDER BY r.created_at DESC LIMIT 100`,
      params
    );
    res.json({ reservations: result.rows });
  } catch (err) { next(err); }
});

reservationsRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT r.*, to_char(r.check_in,'YYYY-MM-DD') AS check_in, to_char(r.check_out,'YYYY-MM-DD') AS check_out,
              p.name AS property_name, p.slug AS property_slug, p.city, p.country, p.address_line, p.hero_image_url, p.check_in_time, p.check_out_time, p.owner_id,
              rt.name AS room_type_name, rp.name AS rate_plan_name, cp.name AS cancellation_policy_name,
              (SELECT json_agg(json_build_object('firstName', g.first_name, 'lastName', g.last_name, 'email', g.email, 'phone', g.phone, 'isPrimary', g.is_primary)) FROM reservation_guests g WHERE g.reservation_id = r.id) AS guests,
              (SELECT json_agg(json_build_object('id', pay.id, 'status', pay.status, 'amount', pay.amount, 'providerIntentId', pay.provider_intent_id, 'cardLast4', pay.card_last4, 'cardBrand', pay.card_brand)) FROM payments pay WHERE pay.reservation_id = r.id) AS payments,
              (SELECT json_agg(json_build_object('id', ref.id, 'amount', ref.amount, 'status', ref.status, 'providerRefundId', ref.provider_refund_id, 'createdAt', ref.created_at)) FROM refunds ref WHERE ref.reservation_id = r.id) AS refunds
       FROM reservations r JOIN properties p ON p.id = r.property_id JOIN room_types rt ON rt.id = r.room_type_id
       JOIN rate_plans rp ON rp.id = r.rate_plan_id JOIN cancellation_policies cp ON cp.id = r.cancellation_policy_id WHERE r.id = $1`,
      [req.params.id]
    );
    if (!result.rowCount || result.rowCount === 0) throw new NotFoundError('Reservation not found');
    const row = result.rows[0];
    if (row.user_id !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPPORT_AGENT' && !(req.user!.role === 'PROPERTY_MANAGER' && row.owner_id === req.user!.id)) {
      throw new ForbiddenError('Cannot view another traveler’s reservation');
    }
    const { access_token_hash: _h, ...safeReservation } = row;
    res.json({ reservation: safeReservation });
  } catch (err) { next(err); }
});

reservationsRouter.get('/:id/cancellation-preview', authenticate, async (req, res, next) => {
  try { res.json({ preview: await previewCancellation(req.params.id, req.user!, req.requestId) }); } catch (err) { next(err); }
});

reservationsRouter.post('/:id/cancel', authenticate, idempotencyMiddleware, validateBody(cancelSchema), async (req, res, next) => {
  try { res.json(await cancelReservation(req.params.id, req.user!, req.body.reason, req.requestId)); } catch (err) { next(err); }
});
