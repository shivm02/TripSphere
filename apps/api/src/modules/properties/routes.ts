import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../config/db';
import { authenticate, assertPropertyStaffAccess, requireRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { NotFoundError, ValidationError } from '../../lib/errors';
import { requestPricingQuote } from '../../lib/pythonClient';
import { geocodeDestination, syncExternalChannelInventory } from '../integrations/service';
import { enumerateStayDates, sweepExpiredHolds } from '../holds/service';
import { recordAudit } from '../../lib/audit';

export const propertiesRouter = Router();

const inventoryPatchSchema = z.object({
  roomTypeId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  totalRooms: z.coerce.number().int().min(0).max(200).optional(),
  nightlyRateOverride: z.coerce.number().positive().max(50000).nullable().optional(),
  isClosed: z.boolean().optional(),
});

const createPropertySchema = z.object({
  name: z.string().min(3).max(120),
  tagline: z.string().min(5).max(220),
  description: z.string().min(20).max(2000),
  propertyType: z.enum(['boutique_hotel', 'ryokan', 'villa', 'alpine_lodge', 'heritage_palace', 'coastal_retreat']),
  addressLine: z.string().min(4).max(200),
  neighborhood: z.string().min(2).max(100),
  city: z.string().min(2).max(80),
  country: z.string().min(2).max(80),
  starRating: z.coerce.number().int().min(1).max(5).default(4),
  currency: z.enum(['USD', 'EUR', 'GBP', 'JPY', 'INR', 'CHF']).default('USD'),
  amenities: z.array(z.string()).default(['wifi', 'breakfast']),
  heroImageUrl: z.string().url().default('https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1400&q=80'),
  defaultRoomName: z.string().min(3).max(100).default('Signature Double Suite'),
  defaultNightlyRate: z.coerce.number().positive().default(240),
  defaultTotalRooms: z.coerce.number().int().min(1).max(50).default(6),
});

propertiesRouter.get('/', async (req, res, next) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const params: unknown[] = [];
    let where = 'WHERE p.is_published = TRUE';
    if (city) {
      params.push(`%${city.toLowerCase()}%`);
      where += ` AND (LOWER(p.city) LIKE $1 OR LOWER(p.country) LIKE $1 OR LOWER(p.name) LIKE $1)`;
    }
    const result = await query(
      `SELECT p.id, p.slug, p.name, p.tagline, p.property_type, p.neighborhood, p.city, p.country, p.star_rating, p.guest_rating,
              p.review_count, p.currency, p.latitude, p.longitude, p.amenities, p.hero_image_url, p.featured_score,
              COALESCE(MIN(rt.base_nightly_rate), 0) AS starting_nightly_rate, COUNT(DISTINCT rt.id)::int AS room_type_count
       FROM properties p LEFT JOIN room_types rt ON rt.property_id = p.id ${where} GROUP BY p.id ORDER BY p.featured_score DESC, p.guest_rating DESC`,
      params
    );
    res.json({ properties: result.rows });
  } catch (err) { next(err); }
});

propertiesRouter.get('/managed', authenticate, requireRole('PROPERTY_MANAGER', 'SUPPORT_AGENT', 'ADMIN'), async (req, res, next) => {
  try {
    const isGlobal = req.user!.role === 'ADMIN' || req.user!.role === 'SUPPORT_AGENT';
    const result = await query(
      isGlobal
        ? `SELECT p.*, COUNT(DISTINCT rt.id)::int AS room_type_count FROM properties p LEFT JOIN room_types rt ON rt.property_id = p.id GROUP BY p.id ORDER BY p.created_at DESC`
        : `SELECT p.*, COUNT(DISTINCT rt.id)::int AS room_type_count FROM properties p LEFT JOIN room_types rt ON rt.property_id = p.id LEFT JOIN property_staff ps ON ps.property_id = p.id AND ps.user_id = $1 WHERE p.owner_id = $1 OR ps.user_id IS NOT NULL GROUP BY p.id ORDER BY p.created_at DESC`,
      isGlobal ? [] : [req.user!.id]
    );
    res.json({ properties: result.rows });
  } catch (err) { next(err); }
});

propertiesRouter.post('/', authenticate, requireRole('PROPERTY_MANAGER', 'ADMIN'), validateBody(createPropertySchema), async (req, res, next) => {
  try {
    const body = req.body;
    const slug = `${body.name}-${body.city}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
    const geo = await geocodeDestination(body.city);
    const created = await withTransaction(async (client) => {
      const propRes = await client.query(
        `INSERT INTO properties (slug, name, tagline, description, property_type, address_line, neighborhood, city, country, latitude, longitude, star_rating, currency, amenities, hero_image_url, gallery_urls, owner_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
        [slug, body.name, body.tagline, body.description, body.propertyType, body.addressLine, body.neighborhood, body.city, body.country, geo?.latitude ?? 35.0116, geo?.longitude ?? 135.7681, body.starRating, body.currency, body.amenities, body.heroImageUrl, [body.heroImageUrl], req.user!.id]
      );
      const prop = propRes.rows[0];
      await client.query(`INSERT INTO property_staff (property_id, user_id, permission_level) VALUES ($1,$2,'MANAGER')`, [prop.id, req.user!.id]);
      const rtRes = await client.query(
        `INSERT INTO room_types (property_id, code, name, description, bed_configuration, size_sqm, max_adults, max_children, base_nightly_rate, amenities, image_url, default_total_rooms)
         VALUES ($1,'STD-KING',$2,'Refined signature guest room with private bath and artisan linens.','1 King Bed',42,2,1,$3,$4,$5,$6) RETURNING id`,
        [prop.id, body.defaultRoomName, body.defaultNightlyRate, ['wifi', 'rain_shower'], body.heroImageUrl, body.defaultTotalRooms]
      );
      const roomTypeId = rtRes.rows[0].id;
      const flexPol = await client.query(`SELECT id FROM cancellation_policies WHERE code = 'FLEX_48H' LIMIT 1`);
      if (flexPol.rowCount && flexPol.rowCount > 0) {
        await client.query(`INSERT INTO rate_plans (room_type_id, cancellation_policy_id, name, description, meal_plan, rate_modifier, is_refundable) VALUES ($1,$2,'Flexible Rate + Breakfast','Free cancellation up to 48h prior to check-in.','BREAKFAST_INCLUDED',1.000,TRUE)`, [roomTypeId, flexPol.rows[0].id]);
      }
      await client.query(`INSERT INTO room_inventory (room_type_id, inventory_date, total_rooms, held_rooms, booked_rooms) SELECT $1,(CURRENT_DATE + gs.day)::date,$2,0,0 FROM generate_series(0,89) AS gs(day)`, [roomTypeId, body.defaultTotalRooms]);
      await recordAudit({ actorUserId: req.user!.id, actorRole: req.user!.role, action: 'PROPERTY_CREATED', entityType: 'property', entityId: prop.id, requestId: req.requestId }, client);
      return prop;
    });
    res.status(201).json({ property: created });
  } catch (err) { next(err); }
});

propertiesRouter.get('/:slugOrId', async (req, res, next) => {
  try {
    await sweepExpiredHolds().catch(() => {});
    const key = req.params.slugOrId;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);
    const propRes = await query(`SELECT * FROM properties WHERE ${isUuid ? 'id = $1' : 'slug = $1'}`, [key]);
    if (!propRes.rowCount || propRes.rowCount === 0) throw new NotFoundError('Property not found');
    const property = propRes.rows[0];

    const checkIn = typeof req.query.checkIn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.checkIn) ? req.query.checkIn : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const checkOut = typeof req.query.checkOut === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.checkOut) ? req.query.checkOut : new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const roomsCount = Math.max(1, Number(req.query.rooms ?? 1));
    const adults = Math.max(1, Number(req.query.adults ?? 2));
    const children = Math.max(0, Number(req.query.children ?? 0));
    const promoCode = typeof req.query.promoCode === 'string' ? req.query.promoCode : null;
    const stayDates = enumerateStayDates(checkIn, checkOut);

    const roomsRes = await query(
      `SELECT rt.*, COALESCE((SELECT json_agg(json_build_object('id',rp.id,'name',rp.name,'description',rp.description,'mealPlan',rp.meal_plan,'rateModifier',rp.rate_modifier,'isRefundable',rp.is_refundable,'policyType',cp.policy_type,'policyName',cp.name,'policyDescription',cp.description,'freeCancelHours',cp.free_cancel_hours) ORDER BY rp.is_refundable DESC, rp.rate_modifier ASC)
       FROM rate_plans rp JOIN cancellation_policies cp ON cp.id = rp.cancellation_policy_id WHERE rp.room_type_id = rt.id AND rp.is_active = TRUE),'[]'::json) AS rate_plans
       FROM room_types rt WHERE rt.property_id = $1 ORDER BY rt.base_nightly_rate ASC`,
      [property.id]
    );

    const enrichedRooms = [];
    for (const rt of roomsRes.rows) {
      const invRes = await query<{ inventory_date: string; available_rooms: number; is_closed: boolean; nightly_rate_override: string | null }>(
        `SELECT to_char(inventory_date,'YYYY-MM-DD') AS inventory_date, available_rooms, is_closed, nightly_rate_override::text
         FROM room_inventory WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date < $3::date ORDER BY inventory_date ASC`,
        [rt.id, checkIn, checkOut]
      );
      const minAvailable = invRes.rows.length === stayDates.length && !invRes.rows.some((r) => r.is_closed) && invRes.rows.length > 0 ? Math.min(...invRes.rows.map((r) => r.available_rooms)) : 0;
      const overrides: Record<string, string> = {};
      for (const r of invRes.rows) if (r.nightly_rate_override) overrides[r.inventory_date] = r.nightly_rate_override;

      const ratePlansWithQuotes = [];
      for (const rp of rt.rate_plans ?? []) {
        const quote = await requestPricingQuote({
          property_id: property.id, room_type_id: rt.id, check_in: checkIn, check_out: checkOut, rooms: roomsCount, adults, children,
          base_nightly_rate: String(rt.base_nightly_rate), currency: property.currency, included_occupancy: rt.included_occupancy,
          extra_adult_fee: String(rt.extra_adult_fee), extra_child_fee: String(rt.extra_child_fee), rate_plan_modifier: String(rp.rateModifier),
          promo_code: promoCode, tax_rate_pct: String(property.tax_rate_pct), city_fee_per_night: String(property.city_fee_per_night), nightly_overrides: overrides,
        }, req.requestId);
        ratePlansWithQuotes.push({ ...rp, quote });
      }
      enrichedRooms.push({ ...rt, min_available_rooms: minAvailable, is_available: minAvailable >= roomsCount, rate_plans: ratePlansWithQuotes });
    }
    res.json({ property, geo: await geocodeDestination(property.city), stayQuery: { checkIn, checkOut, nights: stayDates.length, rooms: roomsCount, adults, children }, roomTypes: enrichedRooms });
  } catch (err) { next(err); }
});

propertiesRouter.get('/:propertyId/inventory', authenticate, requireRole('PROPERTY_MANAGER', 'SUPPORT_AGENT', 'ADMIN'), async (req, res, next) => {
  try {
    await assertPropertyStaffAccess(req.user!, req.params.propertyId);
    const days = Math.min(60, Math.max(7, Number(req.query.days ?? 14)));
    const result = await query(
      `SELECT ri.id, ri.room_type_id, rt.name AS room_type_name, rt.code AS room_code, rt.base_nightly_rate,
              to_char(ri.inventory_date,'YYYY-MM-DD') AS inventory_date, ri.total_rooms, ri.held_rooms, ri.booked_rooms, ri.available_rooms, ri.nightly_rate_override, ri.is_closed
       FROM room_inventory ri JOIN room_types rt ON rt.id = ri.room_type_id
       WHERE rt.property_id = $1 AND ri.inventory_date >= CURRENT_DATE AND ri.inventory_date < (CURRENT_DATE + ($2 || ' days')::interval)::date
       ORDER BY rt.base_nightly_rate ASC, ri.inventory_date ASC`,
      [req.params.propertyId, String(days)]
    );
    res.json({ inventory: result.rows });
  } catch (err) { next(err); }
});

propertiesRouter.patch('/:propertyId/inventory', authenticate, requireRole('PROPERTY_MANAGER', 'ADMIN'), validateBody(inventoryPatchSchema), async (req, res, next) => {
  try {
    await assertPropertyStaffAccess(req.user!, req.params.propertyId);
    const { roomTypeId, startDate, endDate, totalRooms, nightlyRateOverride, isClosed } = req.body;
    const rtCheck = await query('SELECT id FROM room_types WHERE id = $1 AND property_id = $2', [roomTypeId, req.params.propertyId]);
    if (!rtCheck.rowCount || rtCheck.rowCount === 0) throw new ValidationError('Room type does not belong to the specified property');
    const updated = await withTransaction(async (client) => {
      const rows = await client.query(
        `UPDATE room_inventory SET total_rooms = COALESCE($4, total_rooms), nightly_rate_override = CASE WHEN $5::boolean THEN $6 ELSE nightly_rate_override END, is_closed = COALESCE($7, is_closed), version = version + 1
         WHERE room_type_id = $1 AND inventory_date >= $2::date AND inventory_date <= $3::date
         RETURNING to_char(inventory_date,'YYYY-MM-DD') AS inventory_date, total_rooms, held_rooms, booked_rooms, available_rooms, nightly_rate_override, is_closed`,
        [roomTypeId, startDate, endDate, totalRooms ?? null, nightlyRateOverride !== undefined, nightlyRateOverride ?? null, isClosed ?? null]
      );
      await recordAudit({ actorUserId: req.user!.id, actorRole: req.user!.role, action: 'INVENTORY_UPDATED', entityType: 'room_type', entityId: roomTypeId, requestId: req.requestId, metadata: { startDate, endDate, totalRooms, nightlyRateOverride, isClosed } }, client);
      return rows.rows;
    });
    res.json({ updatedCount: updated.length, inventory: updated });
  } catch (err) { next(err); }
});

propertiesRouter.post('/:propertyId/channel-sync', authenticate, requireRole('PROPERTY_MANAGER', 'ADMIN'), async (req, res, next) => {
  try {
    await assertPropertyStaffAccess(req.user!, req.params.propertyId);
    res.json({ sync: await syncExternalChannelInventory(req.params.propertyId, Boolean(req.body?.simulateOutage)) });
  } catch (err) { next(err); }
});
