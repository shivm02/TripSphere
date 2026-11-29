import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { env } from '../../config/env';
import { query } from '../../config/db';
import { logger } from '../../lib/logger';

const transporter = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: false, ignoreTLS: true });

export async function sendTransactionalEmail(params: {
  to: string; subject: string; html: string; text: string; userId?: string; reservationId?: string; eventType: string;
}): Promise<{ delivered: boolean; messageId?: string }> {
  let delivered = false;
  let messageId: string | undefined;
  if (env.NODE_ENV !== 'test') {
    try {
      const info = await transporter.sendMail({ from: env.SMTP_FROM, to: params.to, subject: params.subject, text: params.text, html: params.html });
      delivered = true;
      messageId = info.messageId;
    } catch (err) {
      logger.warn('smtp_delivery_failed', { eventType: params.eventType, error: err instanceof Error ? err.message : String(err) });
    }
  } else {
    delivered = true;
    messageId = `test-msg-${crypto.randomUUID()}`;
  }
  if (params.userId) {
    await query(
      `INSERT INTO notifications (user_id, reservation_id, channel, event_type, subject, body, status, sent_at) VALUES ($1,$2,'EMAIL',$3,$4,$5,$6,$7)`,
      [params.userId, params.reservationId ?? null, params.eventType, params.subject, params.text, delivered ? 'SENT' : 'FAILED', delivered ? new Date().toISOString() : null]
    ).catch(() => {});
  }
  return { delivered, messageId };
}

const CITY_COORDS: Record<string, { lat: number; lng: number; country: string; airport: string; distanceNote: string }> = {
  kyoto: { lat: 35.0116, lng: 135.7681, country: 'Japan', airport: 'KIX (75 min Haruka Express)', distanceNote: 'Central Nakagyo & Kamo River' },
  lisbon: { lat: 38.7223, lng: -9.1393, country: 'Portugal', airport: 'LIS (20 min drive)', distanceNote: 'Historic Alfama & Graça hillside' },
  jaipur: { lat: 26.9124, lng: 75.7873, country: 'India', airport: 'JAI (25 min drive)', distanceNote: 'Civil Lines & Pink City heritage district' },
  amalfi: { lat: 40.634, lng: 14.6027, country: 'Italy', airport: 'NAP (65 min coastal transfer)', distanceNote: 'Ravello & Amalfi cliffside' },
  'st. moritz': { lat: 46.4908, lng: 9.8355, country: 'Switzerland', airport: 'SMV / ZRH scenic rail', distanceNote: 'Upper Engadin Lake Valley' },
  bengaluru: { lat: 12.9716, lng: 77.5946, country: 'India', airport: 'BLR (45 min drive)', distanceNote: 'Indiranagar leafy avenue' },
};

export async function geocodeDestination(destination: string) {
  const key = destination.trim().toLowerCase();
  for (const [city, info] of Object.entries(CITY_COORDS)) {
    if (key.includes(city) || city.includes(key)) {
      return { query: destination, latitude: info.lat, longitude: info.lng, country: info.country, airport: info.airport, distanceNote: info.distanceNote, provider: 'tripsphere_geo_sandbox' };
    }
  }
  return null;
}

export async function processSandboxPayment(input: {
  amountMinor: number; currency: string; cardLast4: string; cardBrand?: string; idempotencyKey: string;
  simulateOutcome?: 'succeed' | 'decline' | 'delayed_webhook' | 'timeout';
}): Promise<{ providerIntentId: string; status: 'CAPTURED' | 'AUTHORIZED' | 'FAILED'; failureCode?: string; failureMessage?: string }> {
  const intentId = `pi_sbx_${crypto.randomBytes(10).toString('hex')}`;
  const outcome = input.simulateOutcome ?? 'succeed';
  if (outcome === 'timeout') throw new Error('SANDBOX_PAYMENT_TIMEOUT: Payment processor timed out');
  if (outcome === 'decline' || input.cardLast4 === '0002') {
    return { providerIntentId: intentId, status: 'FAILED', failureCode: 'card_declined', failureMessage: 'Sandbox issuer declined the transaction.' };
  }
  if (outcome === 'delayed_webhook') return { providerIntentId: intentId, status: 'AUTHORIZED' };
  return { providerIntentId: intentId, status: 'CAPTURED' };
}

export async function processSandboxRefund(_params: { providerIntentId: string; amountMinor: number; currency: string; reason?: string }) {
  return { providerRefundId: `re_sbx_${crypto.randomBytes(10).toString('hex')}`, status: 'SUCCEEDED' as const };
}

export function signWebhookPayload(rawPayload: string, timestampSec: number): string {
  return crypto.createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET).update(`${timestampSec}.${rawPayload}`).digest('hex');
}

export function verifyWebhookSignature(rawPayload: string, signatureHeader: string | undefined, timestampHeader: string | undefined, toleranceSec = 300) {
  if (!signatureHeader || !timestampHeader) return { valid: false, reason: 'Missing signature or timestamp header' };
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) return { valid: false, reason: 'Malformed webhook timestamp' };
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > toleranceSec) return { valid: false, reason: 'Webhook timestamp outside replay window' };
  const expectedBuf = Buffer.from(signWebhookPayload(rawPayload, ts), 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return { valid: false, reason: 'Signature length mismatch' };
  return crypto.timingSafeEqual(expectedBuf, providedBuf) ? { valid: true } : { valid: false, reason: 'HMAC signature mismatch' };
}

let channelCircuitOpenUntil = 0;

export async function syncExternalChannelInventory(propertyId: string, simulateOutage = false) {
  const now = Date.now();
  if (simulateOutage) channelCircuitOpenUntil = now + 30000;
  if (now < channelCircuitOpenUntil) {
    return { provider: 'mock_channel_manager_v1', propertyId, syncedAt: new Date().toISOString(), driftDetected: 0, circuitState: 'OPEN' as const, status: 'DEGRADED_FALLBACK' as const };
  }
  const invRes = await query<{ drift_rows: string }>(
    `SELECT COUNT(*)::text AS drift_rows FROM room_inventory ri JOIN room_types rt ON rt.id = ri.room_type_id
     WHERE rt.property_id = $1 AND ri.inventory_date >= CURRENT_DATE AND ri.available_rooms < 0`,
    [propertyId]
  );
  return { provider: 'mock_channel_manager_v1', propertyId, syncedAt: new Date().toISOString(), driftDetected: Number(invRes.rows[0]?.drift_rows ?? 0), circuitState: 'CLOSED' as const, status: 'SYNCED' as const };
}
