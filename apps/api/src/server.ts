import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { pool } from './config/db';
import { redis } from './config/redis';
import { logger } from './lib/logger';
import { sweepExpiredHolds } from './modules/holds/service';

const app = createApp();
const server = http.createServer(app);
const sweepInterval = setInterval(() => {
  sweepExpiredHolds().catch((err) => logger.warn('hold_sweep_tick_error', { error: err instanceof Error ? err.message : String(err) }));
}, env.HOLD_SWEEP_INTERVAL_MS);

server.listen(env.PORT, () => logger.info('api_server_started', { port: env.PORT, env: env.APP_ENV }));

async function shutdown(signal: string) {
  logger.info('api_shutdown_initiated', { signal });
  clearInterval(sweepInterval);
  server.close(async () => {
    await pool.end().catch(() => {});
    await redis.quit().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
