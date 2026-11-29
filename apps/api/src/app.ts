import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { env } from './config/env';
import { requestIdMiddleware } from './middleware/requestId';
import { errorHandler } from './middleware/errorHandler';
import { healthRouter } from './modules/health/routes';
import { authRouter } from './modules/auth/routes';
import { propertiesRouter } from './modules/properties/routes';
import { searchRouter } from './modules/search/routes';
import { holdsRouter } from './modules/holds/routes';
import { reservationsRouter } from './modules/reservations/routes';
import { paymentsRouter } from './modules/payments/routes';
import { notificationsRouter } from './modules/notifications/routes';
import { adminRouter } from './modules/admin/routes';
import { NotFoundError } from './lib/errors';

export function createApp() {
  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const allowedOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: (origin, cb) => (!origin || allowedOrigins.includes(origin) || env.NODE_ENV !== 'production' ? cb(null, true) : cb(new Error('Origin not permitted'))), credentials: true }));
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8'); } }));
  app.use(requestIdMiddleware);
  app.use('/', healthRouter);

  const specPath = [path.resolve(process.cwd(), 'docs/API_SPEC.yaml'), path.resolve(process.cwd(), '../../docs/API_SPEC.yaml')].find((p) => fs.existsSync(p));
  if (specPath) {
    try { app.use('/docs', swaggerUi.serve, swaggerUi.setup(YAML.parse(fs.readFileSync(specPath, 'utf8')))); } catch {}
  }

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/properties', propertiesRouter);
  app.use('/api/v1/search', searchRouter);
  app.use('/api/v1/holds', holdsRouter);
  app.use('/api/v1/reservations', reservationsRouter);
  app.use('/api/v1/payments', paymentsRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/admin', adminRouter);

  app.use((_req, _res, next) => next(new NotFoundError('API endpoint not found')));
  app.use(errorHandler);
  return app;
}
