import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { query } from '../config/db';
import { ForbiddenError, UnauthorizedError } from '../lib/errors';

export type UserRole = 'TRAVELER' | 'PROPERTY_MANAGER' | 'SUPPORT_AGENT' | 'ADMIN';

interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  fullName: string;
  jti?: string;
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or malformed Authorization header'));
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload;
    req.user = { id: decoded.sub, email: decoded.email, role: decoded.role, fullName: decoded.fullName };
    return next();
  } catch {
    return next(new UnauthorizedError('Invalid or expired access token'));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(new UnauthorizedError());
    if (!roles.includes(req.user.role)) return next(new ForbiddenError(`Requires one of roles: ${roles.join(', ')}`));
    return next();
  };
}

export async function assertPropertyStaffAccess(user: { id: string; role: UserRole }, propertyId: string): Promise<void> {
  if (user.role === 'ADMIN' || user.role === 'SUPPORT_AGENT') return;
  if (user.role !== 'PROPERTY_MANAGER') throw new ForbiddenError('Insufficient permissions for property management');
  const res = await query(
    `SELECT 1 FROM properties p LEFT JOIN property_staff ps ON ps.property_id = p.id AND ps.user_id = $2
     WHERE p.id = $1 AND (p.owner_id = $2 OR ps.user_id IS NOT NULL)`,
    [propertyId, user.id]
  );
  if (!res.rowCount || res.rowCount === 0) throw new ForbiddenError('You are not assigned to manage this property');
}
