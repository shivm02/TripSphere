import fs from 'fs';
import path from 'path';
import { pool } from '../config/db';
import { logger } from '../lib/logger';

export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.resolve(__dirname, 'migrations');
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      const existing = await client.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
      if (existing.rowCount && existing.rowCount > 0) {
        logger.info('migration_skipped', { file });
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        logger.info('migration_applied', { file });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then(async () => {
      logger.info('migrations_complete');
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('migrations_failed', { error: err instanceof Error ? err.message : String(err) });
      await pool.end();
      process.exit(1);
    });
}
