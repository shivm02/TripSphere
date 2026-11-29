const REDACT_KEYS = new Set(['password', 'password_hash', 'token', 'accessToken', 'refreshToken', 'authorization', 'cardNumber', 'cvv', 'secret']);

function sanitize(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitize);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_KEYS.has(k) ? '[REDACTED]' : sanitize(v);
    }
    return out;
  }
  return value;
}

function log(level: 'INFO' | 'WARN' | 'ERROR', event: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, service: 'tripsphere-api', event, ...(meta ? (sanitize(meta) as Record<string, unknown>) : {}) });
  if (level === 'ERROR') console.error(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => log('INFO', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => log('WARN', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => log('ERROR', event, meta),
};
