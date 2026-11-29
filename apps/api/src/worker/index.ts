import { Queue, Worker } from 'bullmq';
import { env } from '../config/env';
import { getBullMQConnection } from '../config/redis';
import { pool, query } from '../config/db';
import { logger } from '../lib/logger';
import { sweepExpiredHolds } from '../modules/holds/service';
import { sendTransactionalEmail } from '../modules/integrations/service';

const QUEUE_NAME = 'tripsphere-jobs';
const connection = getBullMQConnection();

export const jobQueue = new Queue(QUEUE_NAME, {
  connection,
  defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: 200, removeOnFail: 200 },
});

const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    if (job.name === 'sweep-expired-holds') return { released: await sweepExpiredHolds() };
    if (job.name === 'send-email') return sendTransactionalEmail(job.data);
    return { ignored: true };
  },
  { connection, concurrency: 5 }
);

worker.on('failed', async (job, err) => {
  logger.error('worker_job_failed', { jobId: job?.id, name: job?.name, error: err.message });
  if (job) {
    await query(
      `INSERT INTO failed_jobs (queue_name, job_name, job_id, payload, error_message, attempts, status) VALUES ($1,$2,$3,$4::jsonb,$5,$6,'FAILED')`,
      [QUEUE_NAME, job.name, String(job.id ?? ''), JSON.stringify(job.data ?? {}), err.message, job.attemptsMade]
    ).catch(() => {});
  }
});

jobQueue.add('sweep-expired-holds', {}, { repeat: { every: env.HOLD_SWEEP_INTERVAL_MS }, jobId: 'repeat-sweep-expired-holds' })
  .then(() => logger.info('worker_started', { queue: QUEUE_NAME }))
  .catch((err) => { logger.error('worker_boot_failed', { error: err instanceof Error ? err.message : String(err) }); process.exit(1); });

async function shutdown(signal: string) {
  logger.info('worker_shutdown_initiated', { signal });
  await worker.close().catch(() => {});
  await jobQueue.close().catch(() => {});
  await pool.end().catch(() => {});
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
