import { PoolClient } from 'pg';
import { query } from '../config/db';

export interface AuditEntry {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAudit(entry: AuditEntry, client?: PoolClient): Promise<void> {
  const sql = `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, entity_id, request_id, metadata) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`;
  const params = [entry.actorUserId ?? null, entry.actorRole ?? null, entry.action, entry.entityType, entry.entityId, entry.requestId ?? null, JSON.stringify(entry.metadata ?? {})];
  if (client) await client.query(sql, params);
  else await query(sql, params);
}
