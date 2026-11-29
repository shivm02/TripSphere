import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db';
import { authenticate } from '../../middleware/auth';
import { idempotencyMiddleware } from '../../middleware/idempotency';
import { validateBody } from '../../middleware/validate';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { createInventoryHold, releaseHoldById, sweepExpiredHolds } from './service';

export const holdsRouter = Router();

const createHoldSchema = z.object({
  propertyId: z.string().uuid(),
  roomTypeId: z.string().uuid(),
  ratePlanId: z.string().uuid(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  roomsCount: z.coerce.number().int().min(1).max(20).default(1),
  adults: z.coerce.number().int().min(1).max(40).default(2),
  children: z.coerce.number().int().min(0).max(20).default(0),
  promoCode: z.string().max(32).optional().nullable(),
});

holdsRouter.post('/', authenticate, idempotencyMiddleware, validateBody(createHoldSchema), async (req, res, next) => {
  try {
    const hold = await createInventoryHold({
      userId: req.user!.id, userRole: req.user!.role, ...req.body,
      idempotencyKey: req.header('Idempotency-Key') ?? undefined, requestId: req.requestId,
    });
    res.status(201).json({ hold });
  } catch (err) { next(err); }
});

holdsRouter.get('/:id', authenticate, async (req, res, next) => {
  try {
    await sweepExpiredHolds();
    const result = await query(
      `SELECT h.id, h.user_id, h.property_id, h.room_type_id, h.rate_plan_id,
              to_char(h.check_in,'YYYY-MM-DD') AS check_in, to_char(h.check_out,'YYYY-MM-DD') AS check_out,
              h.rooms_count, h.adults, h.children, h.promo_code, h.currency, h.quoted_total, h.quoted_total_minor, h.quote_snapshot, h.status, h.expires_at,
              p.name AS property_name, p.slug AS property_slug, p.city, p.country, p.hero_image_url,
              rt.name AS room_type_name, rt.bed_configuration, rp.name AS rate_plan_name, rp.is_refundable,
              cp.name AS cancellation_policy_name, cp.description AS cancellation_policy_description
       FROM inventory_holds h JOIN properties p ON p.id = h.property_id JOIN room_types rt ON rt.id = h.room_type_id
       JOIN rate_plans rp ON rp.id = h.rate_plan_id JOIN cancellation_policies cp ON cp.id = rp.cancellation_policy_id
       WHERE h.id = $1`,
      [req.params.id]
    );
    if (!result.rowCount || result.rowCount === 0) throw new NotFoundError('Hold not found');
    const hold = result.rows[0];
    if (hold.user_id !== req.user!.id && req.user!.role !== 'ADMIN' && req.user!.role !== 'SUPPORT_AGENT') {
      throw new ForbiddenError('Cannot access another traveler’s inventory hold');
    }
    res.json({ hold });
  } catch (err) { next(err); }
});

holdsRouter.delete('/:id', authenticate, async (req, res, next) => {
  try {
    res.json({ hold: await releaseHoldById(req.params.id, req.user!.id, req.user!.role) });
  } catch (err) { next(err); }
});
