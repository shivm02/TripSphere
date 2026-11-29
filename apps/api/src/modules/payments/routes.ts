import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../config/db';
import { authenticate, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { UnauthorizedError } from '../../lib/errors';
import { incMetric } from '../../lib/metrics';
import { recordAudit } from '../../lib/audit';
import { signWebhookPayload, verifyWebhookSignature } from '../integrations/service';

export const paymentsRouter = Router();

const webhookEventSchema = z.object({
  eventId: z.string().min(6),
  eventType: z.enum(['payment.captured', 'payment.failed', 'refund.succeeded']),
  providerIntentId: z.string().min(4),
  amountMinor: z.coerce.number().int().min(0).optional(),
  failureMessage: z.string().optional(),
});

paymentsRouter.post('/webhook', validateBody(webhookEventSchema), async (req, res, next) => {
  try {
    const rawBody = (req as unknown as { rawBody?: string }).rawBody ?? JSON.stringify(req.body);
    const check = verifyWebhookSignature(rawBody, req.header('X-TripSphere-Signature'), req.header('X-TripSphere-Timestamp'));
    if (!check.valid) {
      await query(`INSERT INTO webhook_events (provider, event_id, event_type, signature_valid, payload, processing_status, error_message) VALUES ('tripsphere_sandbox',$1,$2,FALSE,$3::jsonb,'REJECTED',$4) ON CONFLICT (event_id) DO NOTHING`, [req.body.eventId, req.body.eventType, JSON.stringify(req.body), check.reason ?? 'Invalid signature']);
      throw new UnauthorizedError(`Webhook signature verification failed: ${check.reason}`);
    }

    const outcome = await withTransaction(async (client) => {
      const dupCheck = await client.query('SELECT id FROM webhook_events WHERE event_id = $1', [req.body.eventId]);
      if (dupCheck.rowCount && dupCheck.rowCount > 0) return { duplicate: true, status: 'DUPLICATE_IGNORED' };

      const payRes = await client.query<{ id: string; reservation_id: string; res_status: string; hold_id: string | null; room_type_id: string; check_in: string; check_out: string; rooms_count: number }>(
        `SELECT p.id, p.reservation_id, r.status AS res_status, r.hold_id, r.room_type_id, to_char(r.check_in,'YYYY-MM-DD') AS check_in, to_char(r.check_out,'YYYY-MM-DD') AS check_out, r.rooms_count
         FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE p.provider_intent_id = $1 FOR UPDATE OF p, r`,
        [req.body.providerIntentId]
      );
      if (!payRes.rowCount || payRes.rowCount === 0) {
        await client.query(`INSERT INTO webhook_events (provider, event_id, event_type, signature_valid, payload, processing_status, error_message, processed_at) VALUES ('tripsphere_sandbox',$1,$2,TRUE,$3::jsonb,'FAILED','Unknown providerIntentId',NOW())`, [req.body.eventId, req.body.eventType, JSON.stringify(req.body)]);
        return { duplicate: false, status: 'ORPHAN_PAYMENT_INTENT' };
      }

      const pay = payRes.rows[0];
      if (req.body.eventType === 'payment.captured' && pay.res_status === 'PENDING_PAYMENT') {
        await client.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [pay.room_type_id, pay.check_in, pay.check_out]);
        await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), booked_rooms = booked_rooms + $4, version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [pay.room_type_id, pay.check_in, pay.check_out, pay.rooms_count]);
        if (pay.hold_id) await client.query(`UPDATE inventory_holds SET status = 'CONVERTED' WHERE id = $1`, [pay.hold_id]);
        await client.query(`UPDATE payments SET status = 'CAPTURED', reconciled_at = NOW() WHERE id = $1`, [pay.id]);
        await client.query(`UPDATE reservations SET status = 'CONFIRMED' WHERE id = $1`, [pay.reservation_id]);
        incMetric('reservations_confirmed_total');
      } else if (req.body.eventType === 'payment.failed' && pay.res_status === 'PENDING_PAYMENT') {
        await client.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [pay.room_type_id, pay.check_in, pay.check_out]);
        await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [pay.room_type_id, pay.check_in, pay.check_out, pay.rooms_count]);
        if (pay.hold_id) await client.query(`UPDATE inventory_holds SET status = 'RELEASED' WHERE id = $1`, [pay.hold_id]);
        await client.query(`UPDATE payments SET status = 'FAILED', failure_message = $2, reconciled_at = NOW() WHERE id = $1`, [pay.id, req.body.failureMessage ?? 'Webhook reported payment failure']);
        await client.query(`UPDATE reservations SET status = 'PAYMENT_FAILED' WHERE id = $1`, [pay.reservation_id]);
        incMetric('payments_failed_total');
      }

      await client.query(`INSERT INTO webhook_events (provider, event_id, event_type, signature_valid, payload, processing_status, processed_at) VALUES ('tripsphere_sandbox',$1,$2,TRUE,$3::jsonb,'PROCESSED',NOW())`, [req.body.eventId, req.body.eventType, JSON.stringify(req.body)]);
      await recordAudit({ action: `WEBHOOK_${req.body.eventType.toUpperCase()}`, entityType: 'payment', entityId: pay.id, requestId: req.requestId, metadata: { eventId: req.body.eventId } }, client);
      incMetric('webhooks_processed_total');
      return { duplicate: false, status: 'PROCESSED', reservationId: pay.reservation_id };
    });
    res.status(200).json({ received: true, ...outcome });
  } catch (err) { next(err); }
});

paymentsRouter.post('/sandbox/reconcile/:providerIntentId', authenticate, requireRole('ADMIN', 'SUPPORT_AGENT'), async (req, res) => {
  const payload = { eventId: `evt_reconcile_${Date.now()}`, eventType: req.body?.eventType === 'payment.failed' ? 'payment.failed' : 'payment.captured', providerIntentId: req.params.providerIntentId };
  const ts = Math.floor(Date.now() / 1000);
  res.json({ headers: { 'X-TripSphere-Timestamp': String(ts), 'X-TripSphere-Signature': signWebhookPayload(JSON.stringify(payload), ts) }, payload });
});
