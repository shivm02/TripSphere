const counters: Record<string, number> = {
  http_requests_total: 0,
  holds_created_total: 0,
  holds_expired_total: 0,
  reservations_confirmed_total: 0,
  reservations_cancelled_total: 0,
  inventory_conflicts_total: 0,
  payments_failed_total: 0,
  webhooks_processed_total: 0,
};
export function incMetric(name: keyof typeof counters, amount = 1): void { counters[name] = (counters[name] ?? 0) + amount; }
export function getMetricsSnapshot(): Record<string, number> { return { ...counters }; }
export function renderPrometheusMetrics(): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(counters)) {
    lines.push(`# TYPE tripsphere_${k} counter`);
    lines.push(`tripsphere_${k} ${v}`);
  }
  return lines.join('\n') + '\n';
}
