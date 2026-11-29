import { Router } from 'express';
import { checkDbHealth } from '../../config/db';
import { checkRedisHealth } from '../../config/redis';
import { checkPythonEngineHealth } from '../../lib/pythonClient';
import { renderPrometheusMetrics } from '../../lib/metrics';

export const healthRouter = Router();
healthRouter.get('/health/live', (_req, res) => { res.json({ status: 'ok', service: 'tripsphere-api', timestamp: new Date().toISOString() }); });
healthRouter.get('/health/ready', async (_req, res) => {
  const [db, redis, pricingSearch] = await Promise.all([checkDbHealth(), checkRedisHealth(), checkPythonEngineHealth()]);
  const ready = db && redis;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'degraded', dependencies: { postgres: db, redis, pricingSearch }, timestamp: new Date().toISOString() });
});
healthRouter.get('/metrics', (_req, res) => { res.setHeader('Content-Type', 'text/plain; version=0.0.4'); res.send(renderPrometheusMetrics()); });
