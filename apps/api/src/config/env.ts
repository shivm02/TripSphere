import dotenv from 'dotenv';
import { z } from 'zod';
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.string().default('local'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(10).default('postgresql://tripsphere:tripsphere_dev_password_change_me@localhost:5432/tripsphere'),
  REDIS_URL: z.string().min(6).default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: z.string().min(16).default('tripsphere_dev_access_secret_key_change_in_prod_001'),
  JWT_REFRESH_SECRET: z.string().min(16).default('tripsphere_dev_refresh_secret_key_change_in_prod_002'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14).default(10),
  PRICING_SEARCH_URL: z.string().url().default('http://localhost:8000'),
  PRICING_SEARCH_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(4000),
  PAYMENT_WEBHOOK_SECRET: z.string().min(12).default('whsec_tripsphere_sandbox_signing_secret_change_me'),
  PAYMENT_SANDBOX_MODE: z.string().default('sandbox'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_FROM: z.string().default('concierge@tripsphere.local'),
  HOLD_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  HOLD_SWEEP_INTERVAL_MS: z.coerce.number().int().min(5000).max(300000).default(30000),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://127.0.0.1:3000'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
