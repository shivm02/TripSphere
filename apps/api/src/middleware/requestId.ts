import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { incMetric } from '../lib/metrics';
import { logger } from '../lib/logger';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: {
        id: string;
        email: string;
        role: 'TRAVELER' | 'PROPERTY_MANAGER' | 'SUPPORT_AGENT' | 'ADMIN';
        fullName: string;
      };
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('X-Request-ID');
  req.requestId = incoming && incoming.length <= 128 ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-ID', req.requestId);
  incMetric('http_requests_total');

  const start = Date.now();
  res.on('finish', () => {
    logger.info('http_request', {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
      userId: req.user?.id,
    });
  });
  next();
}
