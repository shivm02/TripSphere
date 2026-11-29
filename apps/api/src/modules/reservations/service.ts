import crypto from 'crypto';
import { withTransaction, query } from '../../config/db';
import { AppError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { incMetric } from '../../lib/metrics';
import { recordAudit } from '../../lib/audit';
import { requestCancellationFee } from '../../lib/pythonClient';
import { processSandboxPayment, processSandboxRefund, sendTransactionalEmail } from '../integrations/service';
import { sweepExpiredHolds } from '../holds/service';
import { UserRole } from '../../middleware/auth';

export interface ConfirmReservationInput {
  holdId: string; userId: string; userRole: UserRole;
  primaryGuest: { firstName: string; lastName: string; email: string; phone?: string };
  additionalGuests?: Array<{ firstName: string; lastName: string; email: string }>;
  specialRequests?: string;
  payment: { cardLast4: string; cardBrand?: string; simulateOutcome?: 'succeed' | 'decline' | 'delayed_webhook' };
  idempotencyKey?: string; requestId?: string;
}

function generateBookingReference(): string {
  return `TRP-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function confirmHoldToReservation(input: ConfirmReservationInput) {
  const result = await withTransaction(async (client) => {
    const holdRes = await client.query<{
      id: string; user_id: string; property_id: string; room_type_id: string; rate_plan_id: string; cancellation_policy_id: string;
      check_in: string; check_out: string; rooms_count: number; adults: number; children: number; currency: string;
      quoted_total: string; quoted_total_minor: string; quote_snapshot: any; status: string; expires_at: string; property_name: string; room_type_name: string;
    }>(
      `SELECT h.id, h.user_id, h.property_id, h.room_type_id, h.rate_plan_id, rp.cancellation_policy_id,
              to_char(h.check_in,'YYYY-MM-DD') AS check_in, to_char(h.check_out,'YYYY-MM-DD') AS check_out,
              h.rooms_count, h.adults, h.children, h.currency, h.quoted_total::text, h.quoted_total_minor::text,
              h.quote_snapshot, h.status, h.expires_at, p.name AS property_name, rt.name AS room_type_name
       FROM inventory_holds h JOIN rate_plans rp ON rp.id = h.rate_plan_id JOIN properties p ON p.id = h.property_id JOIN room_types rt ON rt.id = h.room_type_id
       WHERE h.id = $1 FOR UPDATE OF h`,
      [input.holdId]
    );
    if (!holdRes.rowCount || holdRes.rowCount === 0) throw new NotFoundError('Inventory hold not found');
    const hold = holdRes.rows[0];
    if (hold.user_id !== input.userId && input.userRole !== 'ADMIN' && input.userRole !== 'SUPPORT_AGENT') {
      throw new ForbiddenError('You are not authorized to confirm another traveler’s hold');
    }
    if (hold.status === 'CONVERTED') {
      const existing = await client.query('SELECT * FROM reservations WHERE hold_id = $1', [hold.id]);
      if (existing.rowCount && existing.rowCount > 0) return { paymentFailed: false, reservation: existing.rows[0], payment: null };
    }
    if (hold.status !== 'ACTIVE') throw new ConflictError(`Hold cannot be confirmed because its status is ${hold.status}`);

    if (new Date(hold.expires_at).getTime() <= Date.now()) {
      await client.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [hold.room_type_id, hold.check_in, hold.check_out]);
      await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [hold.room_type_id, hold.check_in, hold.check_out, hold.rooms_count]);
      await client.query(`UPDATE inventory_holds SET status = 'EXPIRED' WHERE id = $1`, [hold.id]);
      incMetric('holds_expired_total');
      throw new ConflictError('Inventory hold has expired and rooms were released. Please re-select your dates.');
    }

    await client.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [hold.room_type_id, hold.check_in, hold.check_out]);

    const charge = await processSandboxPayment({
      amountMinor: Number(hold.quoted_total_minor), currency: hold.currency, cardLast4: input.payment.cardLast4,
      cardBrand: input.payment.cardBrand ?? 'Visa', idempotencyKey: input.idempotencyKey ?? hold.id, simulateOutcome: input.payment.simulateOutcome ?? 'succeed',
    });

    const quote = hold.quote_snapshot ?? {};
    const nights = Number(quote.nights ?? 1);
    const subtotal = Number(quote.subtotal ?? hold.quoted_total);
    const discountsTotal = Number(quote.length_of_stay_discount ?? 0) + Number(quote.promo_discount ?? 0);
    const taxesTotal = Number(quote.taxes ?? 0);
    const cityFeesTotal = Number(quote.city_fees ?? 0);
    const bookingRef = generateBookingReference();
    const accessTokenHash = crypto.createHash('sha256').update(crypto.randomBytes(24).toString('hex')).digest('hex');

    if (charge.status === 'FAILED') {
      await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [hold.room_type_id, hold.check_in, hold.check_out, hold.rooms_count]);
      await client.query(`UPDATE inventory_holds SET status = 'RELEASED' WHERE id = $1`, [hold.id]);
      const failedRes = await client.query(
        `INSERT INTO reservations (booking_reference, access_token_hash, hold_id, user_id, property_id, room_type_id, rate_plan_id, cancellation_policy_id, check_in, check_out, nights, rooms_count, adults, children, currency, subtotal, discounts_total, taxes_total, city_fees_total, grand_total, grand_total_minor, pricing_snapshot, status, special_requests)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10::date,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,'PAYMENT_FAILED',$23) RETURNING id`,
        [bookingRef, accessTokenHash, hold.id, hold.user_id, hold.property_id, hold.room_type_id, hold.rate_plan_id, hold.cancellation_policy_id, hold.check_in, hold.check_out, nights, hold.rooms_count, hold.adults, hold.children, hold.currency, subtotal, discountsTotal, taxesTotal, cityFeesTotal, hold.quoted_total, hold.quoted_total_minor, JSON.stringify(quote), input.specialRequests ?? null]
      );
      await client.query(
        `INSERT INTO payments (reservation_id, provider, provider_intent_id, amount, amount_minor, currency, status, card_last4, card_brand, failure_code, failure_message, idempotency_key)
         VALUES ($1,'tripsphere_sandbox',$2,$3,$4,$5,'FAILED',$6,$7,$8,$9,$10)`,
        [failedRes.rows[0].id, charge.providerIntentId, hold.quoted_total, hold.quoted_total_minor, hold.currency, input.payment.cardLast4, input.payment.cardBrand ?? 'Visa', charge.failureCode ?? 'card_declined', charge.failureMessage ?? 'Payment declined', input.idempotencyKey ?? null]
      );
      await recordAudit({ actorUserId: input.userId, actorRole: input.userRole, action: 'PAYMENT_FAILED_INVENTORY_RELEASED', entityType: 'reservation', entityId: failedRes.rows[0].id, requestId: input.requestId, metadata: { bookingReference: bookingRef } }, client);
      incMetric('payments_failed_total');
      return { paymentFailed: true, failureCode: charge.failureCode, failureMessage: charge.failureMessage, bookingReference: bookingRef };
    }

    const reservationStatus = charge.status === 'CAPTURED' ? 'CONFIRMED' : 'PENDING_PAYMENT';
    if (charge.status === 'CAPTURED') {
      await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), booked_rooms = booked_rooms + $4, version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [hold.room_type_id, hold.check_in, hold.check_out, hold.rooms_count]);
      await client.query(`UPDATE inventory_holds SET status = 'CONVERTED' WHERE id = $1`, [hold.id]);
    }

    const resInsert = await client.query(
      `INSERT INTO reservations (booking_reference, access_token_hash, hold_id, user_id, property_id, room_type_id, rate_plan_id, cancellation_policy_id, check_in, check_out, nights, rooms_count, adults, children, currency, subtotal, discounts_total, taxes_total, city_fees_total, grand_total, grand_total_minor, pricing_snapshot, status, special_requests)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10::date,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,$23,$24)
       RETURNING id, booking_reference, user_id, property_id, room_type_id, rate_plan_id, to_char(check_in,'YYYY-MM-DD') AS check_in, to_char(check_out,'YYYY-MM-DD') AS check_out, nights, rooms_count, adults, children, currency, subtotal, discounts_total, taxes_total, city_fees_total, grand_total, grand_total_minor, status, special_requests, created_at`,
      [bookingRef, accessTokenHash, hold.id, hold.user_id, hold.property_id, hold.room_type_id, hold.rate_plan_id, hold.cancellation_policy_id, hold.check_in, hold.check_out, nights, hold.rooms_count, hold.adults, hold.children, hold.currency, subtotal, discountsTotal, taxesTotal, cityFeesTotal, hold.quoted_total, hold.quoted_total_minor, JSON.stringify(quote), reservationStatus, input.specialRequests ?? null]
    );
    const reservation = resInsert.rows[0];

    await client.query(`INSERT INTO reservation_guests (reservation_id, first_name, last_name, email, phone, is_primary) VALUES ($1,$2,$3,$4,$5,TRUE)`, [reservation.id, input.primaryGuest.firstName.trim(), input.primaryGuest.lastName.trim(), input.primaryGuest.email.trim().toLowerCase(), input.primaryGuest.phone ?? null]);
    for (const g of input.additionalGuests ?? []) {
      await client.query(`INSERT INTO reservation_guests (reservation_id, first_name, last_name, email, is_primary) VALUES ($1,$2,$3,$4,FALSE)`, [reservation.id, g.firstName.trim(), g.lastName.trim(), g.email.trim().toLowerCase()]);
    }

    const paymentInsert = await client.query(
      `INSERT INTO payments (reservation_id, provider, provider_intent_id, amount, amount_minor, currency, status, card_last4, card_brand, reconciled_at, idempotency_key)
       VALUES ($1,'tripsphere_sandbox',$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, provider, provider_intent_id, amount, amount_minor, currency, status, card_last4, card_brand`,
      [reservation.id, charge.providerIntentId, hold.quoted_total, hold.quoted_total_minor, hold.currency, charge.status, input.payment.cardLast4, input.payment.cardBrand ?? 'Visa', charge.status === 'CAPTURED' ? new Date().toISOString() : null, input.idempotencyKey ?? null]
    );

    await recordAudit({ actorUserId: input.userId, actorRole: input.userRole, action: reservationStatus === 'CONFIRMED' ? 'RESERVATION_CONFIRMED' : 'RESERVATION_PENDING_PAYMENT', entityType: 'reservation', entityId: reservation.id, requestId: input.requestId, metadata: { bookingReference: bookingRef, providerIntentId: charge.providerIntentId } }, client);
    if (reservationStatus === 'CONFIRMED') incMetric('reservations_confirmed_total');

    return { paymentFailed: false, reservation, payment: paymentInsert.rows[0], propertyName: hold.property_name, roomTypeName: hold.room_type_name, guestEmail: input.primaryGuest.email.trim().toLowerCase(), guestName: `${input.primaryGuest.firstName} ${input.primaryGuest.lastName}` };
  });

  if ('paymentFailed' in result && result.paymentFailed) {
    throw new AppError(402, 'PAYMENT_FAILED', result.failureMessage ?? 'Payment declined. Held rooms released.', { failureCode: result.failureCode, bookingReference: result.bookingReference });
  }

  if ('guestEmail' in result && result.guestEmail && result.reservation?.status === 'CONFIRMED') {
    await sendTransactionalEmail({
      to: result.guestEmail,
      subject: `TripSphere Itinerary Confirmed — ${result.reservation.booking_reference}`,
      text: `Hello ${result.guestName}, your reservation ${result.reservation.booking_reference} at ${result.propertyName} (${result.roomTypeName}) from ${result.reservation.check_in} to ${result.reservation.check_out} is confirmed.`,
      html: `<h2>Reservation Confirmed</h2><p>Reference: <strong>${result.reservation.booking_reference}</strong></p><p>${result.propertyName} — ${result.roomTypeName}</p><p>${result.reservation.check_in} to ${result.reservation.check_out}</p>`,
      userId: input.userId, reservationId: result.reservation.id, eventType: 'RESERVATION_CONFIRMED',
    });
  }
  return result;
}

export async function previewCancellation(reservationId: string, actor: { id: string; role: UserRole }, requestId?: string) {
  const res = await query<{ id: string; user_id: string; owner_id: string; status: string; currency: string; check_in: string; grand_total: string; nights: number; policy_type: 'FLEXIBLE' | 'MODERATE' | 'STRICT' | 'NON_REFUNDABLE'; free_cancel_hours: number; policy_name: string; pricing_snapshot: any }>(
    `SELECT r.id, r.user_id, p.owner_id, r.status, r.currency, to_char(r.check_in,'YYYY-MM-DD') AS check_in, r.grand_total::text, r.nights, cp.policy_type, cp.free_cancel_hours, cp.name AS policy_name, r.pricing_snapshot
     FROM reservations r JOIN properties p ON p.id = r.property_id JOIN cancellation_policies cp ON cp.id = r.cancellation_policy_id WHERE r.id = $1`,
    [reservationId]
  );
  if (!res.rowCount || res.rowCount === 0) throw new NotFoundError('Reservation not found');
  const r = res.rows[0];
  if (r.user_id !== actor.id && actor.role !== 'ADMIN' && actor.role !== 'SUPPORT_AGENT' && !(actor.role === 'PROPERTY_MANAGER' && r.owner_id === actor.id)) {
    throw new ForbiddenError('Not authorized to access this reservation');
  }
  const firstNight = r.pricing_snapshot?.nightly_breakdown?.[0]?.room_subtotal ?? (Number(r.grand_total) / Math.max(1, r.nights)).toFixed(2);
  const feeQuote = await requestCancellationFee({
    policy_type: r.policy_type, currency: r.currency, check_in: r.check_in, cancelled_at: new Date().toISOString(),
    grand_total: r.grand_total, first_night_total: String(firstNight), free_cancel_hours: r.free_cancel_hours,
  }, requestId);
  return { reservationId: r.id, status: r.status, policyName: r.policy_name, ...feeQuote };
}

export async function cancelReservation(reservationId: string, actor: { id: string; role: UserRole }, reason?: string, requestId?: string) {
  const preview = await previewCancellation(reservationId, actor, requestId);

  const outcome = await withTransaction(async (client) => {
    const res = await client.query<{ id: string; booking_reference: string; user_id: string; room_type_id: string; check_in: string; check_out: string; rooms_count: number; currency: string; status: string; property_name: string; guest_email: string | null }>(
      `SELECT r.id, r.booking_reference, r.user_id, r.room_type_id, to_char(r.check_in,'YYYY-MM-DD') AS check_in, to_char(r.check_out,'YYYY-MM-DD') AS check_out,
              r.rooms_count, r.currency, r.status, p.name AS property_name,
              (SELECT email FROM reservation_guests WHERE reservation_id = r.id AND is_primary = TRUE LIMIT 1) AS guest_email
       FROM reservations r JOIN properties p ON p.id = r.property_id WHERE r.id = $1 FOR UPDATE OF r`,
      [reservationId]
    );
    if (!res.rowCount || res.rowCount === 0) throw new NotFoundError('Reservation not found');
    const r = res.rows[0];
    if (r.status === 'CANCELLED' || r.status === 'REFUNDED') throw new ConflictError('Reservation is already cancelled');
    if (r.status === 'PAYMENT_FAILED') throw new ConflictError('Failed payment reservations cannot be cancelled');

    await client.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [r.room_type_id, r.check_in, r.check_out]);
    if (r.status === 'CONFIRMED') {
      await client.query(`UPDATE room_inventory SET booked_rooms = GREATEST(0, booked_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [r.room_type_id, r.check_in, r.check_out, r.rooms_count]);
    } else if (r.status === 'PENDING_PAYMENT') {
      await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [r.room_type_id, r.check_in, r.check_out, r.rooms_count]);
    }

    let refundRow = null;
    let nextStatus: 'CANCELLED' | 'REFUNDED' = 'CANCELLED';
    if (preview.refund_amount_minor > 0 && r.status === 'CONFIRMED') {
      const payRes = await client.query<{ id: string; provider_intent_id: string; amount_minor: string }>(
        `SELECT id, provider_intent_id, amount_minor::text FROM payments WHERE reservation_id = $1 AND status = 'CAPTURED' LIMIT 1`, [r.id]
      );
      if (payRes.rowCount && payRes.rowCount > 0) {
        const pay = payRes.rows[0];
        const sbxRefund = await processSandboxRefund({ providerIntentId: pay.provider_intent_id, amountMinor: preview.refund_amount_minor, currency: r.currency, reason });
        const refInsert = await client.query(
          `INSERT INTO refunds (payment_id, reservation_id, provider_refund_id, amount, amount_minor, currency, status, reason)
           VALUES ($1,$2,$3,$4,$5,$6,'SUCCEEDED',$7) RETURNING id, provider_refund_id, amount, amount_minor, currency, status, created_at`,
          [pay.id, r.id, sbxRefund.providerRefundId, preview.refund_amount, preview.refund_amount_minor, r.currency, reason ?? preview.rule_applied]
        );
        refundRow = refInsert.rows[0];
        await client.query(`UPDATE payments SET status = $2 WHERE id = $1`, [pay.id, preview.refund_amount_minor >= Number(pay.amount_minor) ? 'REFUNDED' : 'PARTIALLY_REFUNDED']);
        nextStatus = 'REFUNDED';
      }
    }

    const updatedRes = await client.query(
      `UPDATE reservations SET status = $2, cancelled_at = NOW(), cancellation_reason = $3, cancellation_fee = $4, refund_amount = $5
       WHERE id = $1 RETURNING id, booking_reference, status, cancelled_at, cancellation_fee, refund_amount, currency`,
      [r.id, nextStatus, reason ?? 'Guest requested cancellation', preview.cancellation_fee, preview.refund_amount]
    );
    await recordAudit({ actorUserId: actor.id, actorRole: actor.role, action: 'RESERVATION_CANCELLED', entityType: 'reservation', entityId: r.id, requestId, metadata: { bookingReference: r.booking_reference, refundAmount: preview.refund_amount } }, client);
    incMetric('reservations_cancelled_total');
    return { reservation: updatedRes.rows[0], refund: refundRow, policyApplied: preview.rule_applied, guestEmail: r.guest_email, propertyName: r.property_name, userId: r.user_id };
  });

  if (outcome.guestEmail) {
    await sendTransactionalEmail({
      to: outcome.guestEmail,
      subject: `TripSphere Cancellation Confirmed — ${outcome.reservation.booking_reference}`,
      text: `Reservation ${outcome.reservation.booking_reference} cancelled. Refund: ${outcome.reservation.currency} ${outcome.reservation.refund_amount}.`,
      html: `<h2>Reservation Cancelled</h2><p>Reference: <strong>${outcome.reservation.booking_reference}</strong></p><p>Refund: ${outcome.reservation.currency} ${outcome.reservation.refund_amount}</p>`,
      userId: outcome.userId, reservationId: outcome.reservation.id, eventType: 'RESERVATION_CANCELLED',
    });
  }
  await sweepExpiredHolds().catch(() => {});
  return { reservation: outcome.reservation, refund: outcome.refund, policyApplied: outcome.policyApplied };
}
