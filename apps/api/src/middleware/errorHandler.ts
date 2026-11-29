import { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}), requestId: req.requestId },
    });
    return;
  }
  const pgErr = err as { code?: string; constraint?: string; message?: string };
  if (pgErr?.code === '23514' || pgErr?.code === '23505') {
    const isInventory = pgErr.constraint?.includes('room_inventory') || pgErr.message?.includes('available_rooms');
    res.status(409).json({
      error: {
        code: isInventory ? 'INVENTORY_UNAVAILABLE' : 'DUPLICATE_RESOURCE',
        message: isInventory ? 'Requested room inventory is no longer available for the selected dates.' : 'A conflicting resource already exists.',
        requestId: req.requestId,
      },
    });
    return;
  }
  logger.error('unhandled_api_error', { requestId: req.requestId, path: req.originalUrl, error: err instanceof Error ? err.message : String(err) });
  res.status(500).json({ error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.', requestId: req.requestId } });
}
