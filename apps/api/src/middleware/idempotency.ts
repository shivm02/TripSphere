import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { query } from '../config/db';
import { ConflictError } from '../lib/errors';

export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): void {
  const key = req.header('Idempotency-Key');
  if (!key || key.trim().length < 6) return next();

  const normalizedKey = `${req.user?.id || 'anon'}:${req.method}:${req.baseUrl}${req.path}:${key.trim()}`;
  const requestHash = crypto.createHash('sha256').update(JSON.stringify(req.body ?? {})).digest('hex');

  query<{ request_hash: string; response_status: number; response_body: unknown }>(
    `SELECT request_hash, response_status, response_body FROM idempotency_keys WHERE key = $1 AND expires_at > NOW()`,
    [normalizedKey]
  )
    .then((existing) => {
      if (existing.rowCount && existing.rowCount > 0) {
        const row = existing.rows[0];
        if (row.request_hash !== requestHash) return next(new ConflictError('Idempotency-Key already used with a different request payload'));
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(row.response_status).json(row.response_body);
        return;
      }

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (res.statusCode < 500) {
          query(
            `INSERT INTO idempotency_keys (key, user_id, method, path, request_hash, response_status, response_body)
             VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) ON CONFLICT (key) DO NOTHING`,
            [normalizedKey, req.user?.id ?? null, req.method, `${req.baseUrl}${req.path}`, requestHash, res.statusCode, JSON.stringify(body ?? {})]
          ).catch(() => {});
        }
        return originalJson(body);
      }) as Response['json'];
      next();
    })
    .catch(next);
}
