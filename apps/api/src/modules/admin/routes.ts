import { Router } from 'express';
import { query, checkDbHealth } from '../../config/db';
import { checkRedisHealth } from '../../config/redis';
import { authenticate, requireRole } from '../../middleware/auth';
import { checkPythonEngineHealth } from '../../lib/pythonClient';
import { getMetricsSnapshot } from '../../lib/metrics';
import { sweepExpiredHolds } from '../holds/service';

export const adminRouter = Router();
adminRouter.use(authenticate, requireRole('ADMIN', 'SUPPORT_AGENT'));

adminRouter.get('/overview', async (_req, res, next) => {
  try {
    const [dbOk, redisOk, pyOk, countsRes, webhooksRes, auditRes, failedJobsRes, destRes] = await Promise.all([
      checkDbHealth(), checkRedisHealth(), checkPythonEngineHealth(),
      query(`SELECT (SELECT COUNT(*)::int FROM properties) AS properties_count,
                    (SELECT COUNT(*)::int FROM reservations WHERE status = 'CONFIRMED') AS confirmed_reservations,
                    (SELECT COUNT(*)::int FROM reservations WHERE status IN ('CANCELLED','REFUNDED')) AS cancelled_reservations,
                    (SELECT COUNT(*)::int FROM inventory_holds WHERE status = 'ACTIVE' AND expires_at > NOW()) AS active_holds,
                    (SELECT COALESCE(SUM(grand_total),0)::numeric(12,2)::text FROM reservations WHERE status = 'CONFIRMED') AS gross_booking_value`),
      query(`SELECT id, provider, event_id, event_type, signature_valid, processing_status, error_message, received_at FROM webhook_events ORDER BY received_at DESC LIMIT 20`),
      query(`SELECT a.id, a.actor_role, a.action, a.entity_type, a.entity_id, a.request_id, a.metadata, a.created_at, u.email AS actor_email FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.created_at DESC LIMIT 30`),
      query(`SELECT id, queue_name, job_name, job_id, error_message, attempts, status, failed_at FROM failed_jobs ORDER BY failed_at DESC LIMIT 20`),
      query(`SELECT p.city, p.country, COUNT(DISTINCT p.id)::int AS properties, COUNT(DISTINCT r.id) FILTER (WHERE r.status = 'CONFIRMED')::int AS confirmed_bookings, COALESCE(SUM(r.grand_total) FILTER (WHERE r.status = 'CONFIRMED'),0)::numeric(12,2)::text AS revenue FROM properties p LEFT JOIN reservations r ON r.property_id = p.id GROUP BY p.city, p.country ORDER BY confirmed_bookings DESC, p.city ASC`),
    ]);
    res.json({ health: { postgres: dbOk, redis: redisOk, pricingSearchPython: pyOk }, summary: countsRes.rows[0], metrics: getMetricsSnapshot(), destinationAnalytics: destRes.rows, recentWebhooks: webhooksRes.rows, auditLogs: auditRes.rows, failedJobs: failedJobsRes.rows });
  } catch (err) { next(err); }
});

adminRouter.post('/sweep-expired-holds', async (_req, res, next) => {
  try { res.json({ releasedHolds: await sweepExpiredHolds() }); } catch (err) { next(err); }
});

adminRouter.post('/failed-jobs/:id/retry', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const updated = await query(`UPDATE failed_jobs SET status = 'RETRIED', attempts = attempts + 1, resolved_at = NOW() WHERE id = $1 RETURNING *`, [req.params.id]);
    res.json({ job: updated.rows[0] ?? null });
  } catch (err) { next(err); }
});
