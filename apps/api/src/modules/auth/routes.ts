import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env';
import { query } from '../../config/db';
import { authenticate, UserRole } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { rateLimit } from '../../middleware/rateLimit';
import { ConflictError, UnauthorizedError } from '../../lib/errors';
import { recordAudit } from '../../lib/audit';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(120),
  phone: z.string().max(32).optional(),
  role: z.enum(['TRAVELER', 'PROPERTY_MANAGER']).default('TRAVELER'),
});
const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1) });
const refreshSchema = z.object({ refreshToken: z.string().min(20) });

function signAccessToken(user: { id: string; email: string; role: UserRole; full_name: string }): string {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, fullName: user.full_name, jti: crypto.randomUUID() },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'] }
  );
}

async function issueRefreshToken(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(48).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  await query(`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '7 days')`, [userId, tokenHash]);
  return rawToken;
}

authRouter.post('/register', rateLimit(60000, 20), validateBody(registerSchema), async (req, res, next) => {
  try {
    const { email, password, fullName, phone, role } = req.body;
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rowCount && existing.rowCount > 0) throw new ConflictError('An account with this email already exists');

    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    const created = await query<{ id: string; email: string; role: UserRole; full_name: string; phone: string | null }>(
      `INSERT INTO users (email, password_hash, full_name, phone, role) VALUES ($1,$2,$3,$4,$5) RETURNING id, email, role, full_name, phone`,
      [normalizedEmail, passwordHash, fullName.trim(), phone ?? null, role]
    );
    const user = created.rows[0];
    const accessToken = signAccessToken(user);
    const refreshToken = await issueRefreshToken(user.id);
    await recordAudit({ actorUserId: user.id, actorRole: user.role, action: 'USER_REGISTERED', entityType: 'user', entityId: user.id, requestId: req.requestId });
    res.status(201).json({ user: { id: user.id, email: user.email, fullName: user.full_name, phone: user.phone, role: user.role }, accessToken, refreshToken });
  } catch (err) { next(err); }
});

authRouter.post('/login', rateLimit(60000, 30), validateBody(loginSchema), async (req, res, next) => {
  try {
    const normalizedEmail = req.body.email.trim().toLowerCase();
    const result = await query<{ id: string; email: string; password_hash: string; full_name: string; phone: string | null; role: UserRole; is_active: boolean }>(
      'SELECT id, email, password_hash, full_name, phone, role, is_active FROM users WHERE email = $1',
      [normalizedEmail]
    );
    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedError('Invalid email or password');
    if (!(await bcrypt.compare(req.body.password, user.password_hash))) throw new UnauthorizedError('Invalid email or password');

    const accessToken = signAccessToken(user);
    const refreshToken = await issueRefreshToken(user.id);
    await recordAudit({ actorUserId: user.id, actorRole: user.role, action: 'USER_LOGIN', entityType: 'user', entityId: user.id, requestId: req.requestId });
    res.json({ user: { id: user.id, email: user.email, fullName: user.full_name, phone: user.phone, role: user.role }, accessToken, refreshToken });
  } catch (err) { next(err); }
});

authRouter.post('/refresh', validateBody(refreshSchema), async (req, res, next) => {
  try {
    const tokenHash = crypto.createHash('sha256').update(req.body.refreshToken).digest('hex');
    const found = await query<{ id: string; user_id: string; email: string; full_name: string; role: UserRole }>(
      `SELECT rt.id, rt.user_id, u.email, u.full_name, u.role FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1 AND rt.revoked_at IS NULL AND rt.expires_at > NOW() AND u.is_active = TRUE`,
      [tokenHash]
    );
    if (!found.rowCount || found.rowCount === 0) throw new UnauthorizedError('Refresh token is invalid, expired, or revoked');
    const row = found.rows[0];
    await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1', [row.id]);
    const accessToken = signAccessToken({ id: row.user_id, email: row.email, role: row.role, full_name: row.full_name });
    const newRefreshToken = await issueRefreshToken(row.user_id);
    res.json({ accessToken, refreshToken: newRefreshToken });
  } catch (err) { next(err); }
});

authRouter.post('/logout', authenticate, async (req, res, next) => {
  try {
    const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : null;
    if (refreshToken) {
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1', [tokenHash]);
    } else if (req.user) {
      await query('UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [req.user.id]);
    }
    res.json({ message: 'Logged out successfully' });
  } catch (err) { next(err); }
});

authRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const result = await query('SELECT id, email, full_name, phone, role, created_at FROM users WHERE id = $1', [req.user!.id]);
    const u = result.rows[0];
    res.json({ user: { id: u.id, email: u.email, fullName: u.full_name, phone: u.phone, role: u.role, createdAt: u.created_at } });
  } catch (err) { next(err); }
});
