import { PoolClient } from 'pg';
import { env } from '../../config/env';
import { withTransaction } from '../../config/db';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';
import { incMetric } from '../../lib/metrics';
import { requestPricingQuote } from '../../lib/pythonClient';
import { recordAudit } from '../../lib/audit';

export interface CreateHoldInput {
  userId: string; userRole: string; propertyId: string; roomTypeId: string; ratePlanId: string;
  checkIn: string; checkOut: string; roomsCount: number; adults: number; children: number;
  promoCode?: string | null; idempotencyKey?: string; requestId?: string; ttlMinutesOverride?: number;
}

export function enumerateStayDates(checkIn: string, checkOut: string): string[] {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new ValidationError('Invalid ISO date format (expected YYYY-MM-DD)');
  const nights = Math.round((end.getTime() - start.getTime()) / 86400000);
  if (nights < 1 || nights > 60) throw new ValidationError('Stay must be between 1 and 60 nights');
  const dates: string[] = [];
  for (let i = 0; i < nights; i++) dates.push(new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10));
  return dates;
}

export async function sweepExpiredHolds(client?: PoolClient, roomTypeId?: string): Promise<number> {
  const exec = async (c: PoolClient): Promise<number> => {
    const expiredRes = await c.query<{ id: string; room_type_id: string; check_in: string; check_out: string; rooms_count: number }>(
      roomTypeId
        ? `SELECT id, room_type_id, to_char(check_in,'YYYY-MM-DD') AS check_in, to_char(check_out,'YYYY-MM-DD') AS check_out, rooms_count
           FROM inventory_holds WHERE status = 'ACTIVE' AND expires_at <= NOW() AND room_type_id = $1 ORDER BY id ASC FOR UPDATE SKIP LOCKED`
        : `SELECT id, room_type_id, to_char(check_in,'YYYY-MM-DD') AS check_in, to_char(check_out,'YYYY-MM-DD') AS check_out, rooms_count
           FROM inventory_holds WHERE status = 'ACTIVE' AND expires_at <= NOW() ORDER BY id ASC LIMIT 100 FOR UPDATE SKIP LOCKED`,
      roomTypeId ? [roomTypeId] : []
    );
    let releasedCount = 0;
    for (const hold of expiredRes.rows) {
      await c.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [hold.room_type_id, hold.check_in, hold.check_out]);
      await c.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [hold.room_type_id, hold.check_in, hold.check_out, hold.rooms_count]);
      await c.query(`UPDATE inventory_holds SET status = 'EXPIRED' WHERE id = $1`, [hold.id]);
      releasedCount += 1;
    }
    if (releasedCount > 0) incMetric('holds_expired_total', releasedCount);
    return releasedCount;
  };
  return client ? exec(client) : withTransaction(exec);
}

export async function createInventoryHold(input: CreateHoldInput) {
  const stayDates = enumerateStayDates(input.checkIn, input.checkOut);
  const ttlMinutes = input.ttlMinutesOverride ?? env.HOLD_TTL_MINUTES;

  return withTransaction(async (client) => {
    if (input.idempotencyKey) {
      const existing = await client.query('SELECT * FROM inventory_holds WHERE idempotency_key = $1', [input.idempotencyKey]);
      if (existing.rowCount && existing.rowCount > 0) return existing.rows[0];
    }

    const metaRes = await client.query<{
      property_id: string; currency: string; tax_rate_pct: string; city_fee_per_night: string;
      room_type_id: string; base_nightly_rate: string; included_occupancy: number; max_adults: number; max_children: number;
      extra_adult_fee: string; extra_child_fee: string; rate_plan_id: string; rate_modifier: string;
    }>(
      `SELECT p.id AS property_id, p.currency, p.tax_rate_pct::text, p.city_fee_per_night::text,
              rt.id AS room_type_id, rt.base_nightly_rate::text, rt.included_occupancy, rt.max_adults, rt.max_children,
              rt.extra_adult_fee::text, rt.extra_child_fee::text, rp.id AS rate_plan_id, rp.rate_modifier::text
       FROM properties p JOIN room_types rt ON rt.property_id = p.id JOIN rate_plans rp ON rp.room_type_id = rt.id
       WHERE p.id = $1 AND rt.id = $2 AND rp.id = $3 AND p.is_published = TRUE AND rp.is_active = TRUE`,
      [input.propertyId, input.roomTypeId, input.ratePlanId]
    );
    if (!metaRes.rowCount || metaRes.rowCount === 0) throw new NotFoundError('Selected property, room type, or rate plan was not found');
    const meta = metaRes.rows[0];

    if (input.adults > meta.max_adults * input.roomsCount) throw new ValidationError(`Maximum adult capacity for ${input.roomsCount} room(s) is ${meta.max_adults * input.roomsCount}`);
    if (input.children > meta.max_children * input.roomsCount) throw new ValidationError(`Maximum child capacity for ${input.roomsCount} room(s) is ${meta.max_children * input.roomsCount}`);

    await sweepExpiredHolds(client, input.roomTypeId);

    const invRes = await client.query<{ id: string; inventory_date: string; available_rooms: number; is_closed: boolean; nightly_rate_override: string | null }>(
      `SELECT id, to_char(inventory_date,'YYYY-MM-DD') AS inventory_date, available_rooms, is_closed, nightly_rate_override::text
       FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`,
      [input.roomTypeId, input.checkIn, input.checkOut]
    );
    if (invRes.rows.length !== stayDates.length) {
      incMetric('inventory_conflicts_total');
      throw new ConflictError('Inventory is not yet published for all requested dates');
    }

    const nightlyOverrides: Record<string, string> = {};
    for (const row of invRes.rows) {
      if (row.is_closed || row.available_rooms < input.roomsCount) {
        incMetric('inventory_conflicts_total');
        throw new ConflictError(`Insufficient room availability on ${row.inventory_date} (${row.available_rooms} left, ${input.roomsCount} requested)`, { unavailableDate: row.inventory_date, availableRooms: row.available_rooms });
      }
      if (row.nightly_rate_override) nightlyOverrides[row.inventory_date] = row.nightly_rate_override;
    }

    const quote = await requestPricingQuote({
      property_id: meta.property_id, room_type_id: meta.room_type_id, check_in: input.checkIn, check_out: input.checkOut,
      rooms: input.roomsCount, adults: input.adults, children: input.children, base_nightly_rate: meta.base_nightly_rate,
      currency: meta.currency, included_occupancy: meta.included_occupancy, extra_adult_fee: meta.extra_adult_fee,
      extra_child_fee: meta.extra_child_fee, rate_plan_modifier: meta.rate_modifier, promo_code: input.promoCode ?? null,
      tax_rate_pct: meta.tax_rate_pct, city_fee_per_night: meta.city_fee_per_night, nightly_overrides: nightlyOverrides,
    }, input.requestId);

    await client.query(
      `UPDATE room_inventory SET held_rooms = held_rooms + $4, version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`,
      [input.roomTypeId, input.checkIn, input.checkOut, input.roomsCount]
    );

    const holdInsert = await client.query(
      `INSERT INTO inventory_holds (user_id, property_id, room_type_id, rate_plan_id, check_in, check_out, rooms_count, adults, children, promo_code, currency, quoted_total, quoted_total_minor, quote_snapshot, status, expires_at, idempotency_key)
       VALUES ($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,'ACTIVE', NOW() + ($15 || ' minutes')::interval, $16)
       RETURNING id, user_id, property_id, room_type_id, rate_plan_id, to_char(check_in,'YYYY-MM-DD') AS check_in, to_char(check_out,'YYYY-MM-DD') AS check_out, rooms_count, adults, children, promo_code, currency, quoted_total, quoted_total_minor, quote_snapshot, status, expires_at, created_at`,
      [input.userId, input.propertyId, input.roomTypeId, input.ratePlanId, input.checkIn, input.checkOut, input.roomsCount, input.adults, input.children, quote.promo_code_applied, quote.currency, quote.grand_total, quote.grand_total_minor, JSON.stringify(quote), String(ttlMinutes), input.idempotencyKey ?? null]
    );
    const hold = holdInsert.rows[0];
    incMetric('holds_created_total');

    await recordAudit({ actorUserId: input.userId, actorRole: input.userRole, action: 'INVENTORY_HOLD_CREATED', entityType: 'inventory_hold', entityId: hold.id, requestId: input.requestId, metadata: { roomTypeId: input.roomTypeId, checkIn: input.checkIn, checkOut: input.checkOut, roomsCount: input.roomsCount } }, client);
    return hold;
  });
}

export async function releaseHoldById(holdId: string, actorUserId: string, actorRole: string) {
  return withTransaction(async (client) => {
    const res = await client.query<{ id: string; user_id: string; room_type_id: string; check_in: string; check_out: string; rooms_count: number; status: string }>(
      `SELECT id, user_id, room_type_id, to_char(check_in,'YYYY-MM-DD') AS check_in, to_char(check_out,'YYYY-MM-DD') AS check_out, rooms_count, status FROM inventory_holds WHERE id = $1 FOR UPDATE`,
      [holdId]
    );
    if (!res.rowCount || res.rowCount === 0) throw new NotFoundError('Inventory hold not found');
    const hold = res.rows[0];
    if (hold.user_id !== actorUserId && actorRole !== 'ADMIN' && actorRole !== 'SUPPORT_AGENT') throw new ConflictError('Cannot release a hold owned by another traveler');
    if (hold.status !== 'ACTIVE') return { id: hold.id, status: hold.status };

    await client.query(`SELECT id FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC FOR UPDATE`, [hold.room_type_id, hold.check_in, hold.check_out]);
    await client.query(`UPDATE room_inventory SET held_rooms = GREATEST(0, held_rooms - $4), version = version + 1 WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date`, [hold.room_type_id, hold.check_in, hold.check_out, hold.rooms_count]);
    await client.query(`UPDATE inventory_holds SET status = 'RELEASED' WHERE id = $1`, [hold.id]);
    return { id: hold.id, status: 'RELEASED' };
  });
}
