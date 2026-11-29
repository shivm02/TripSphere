import { Router } from 'express';
import { query } from '../../config/db';
import { authenticate } from '../../middleware/auth';

export const notificationsRouter = Router();
notificationsRouter.get('/', authenticate, async (req, res, next) => {
  try {
    const result = await query(`SELECT id, reservation_id, channel, event_type, subject, body, status, sent_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.user!.id]);
    res.json({ notifications: result.rows });
  } catch (err) { next(err); }
});
