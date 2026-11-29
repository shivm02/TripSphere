'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { Activity, ShieldCheck, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';

export default function AdminOperationsPage() {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();
  const allowed = user && (user.role === 'ADMIN' || user.role === 'SUPPORT_AGENT');

  const { data, isLoading } = useQuery<any>({
    queryKey: ['admin-overview'],
    enabled: Boolean(allowed && accessToken),
    queryFn: () => apiFetch('/admin/overview', { token: accessToken }),
  });

  const sweepMutation = useMutation({
    mutationFn: () => apiFetch('/admin/sweep-expired-holds', { method: 'POST', token: accessToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
  });

  if (!allowed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-editorial text-3xl text-espresso">Admin or Support Access Required</h1>
        <Link href="/login?next=/admin" className="mt-5 inline-block rounded-lg bg-espresso px-5 py-2.5 text-xs font-semibold text-white">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">Platform Operations</p>
          <h1 className="mt-1 font-editorial text-4xl text-espresso">System Health, Webhooks &amp; Audit Ledger</h1>
        </div>
        <button
          type="button"
          onClick={() => sweepMutation.mutate()}
          className="inline-flex items-center gap-1.5 rounded-md border border-espresso bg-white px-4 py-2 text-xs font-semibold text-espresso hover:bg-stonewell"
        >
          <Trash2 className="h-3.5 w-3.5" /> Sweep Expired Holds
        </button>
      </div>

      {isLoading || !data ? (
        <div className="mt-8 h-64 animate-pulse rounded-xl bg-stonewell" />
      ) : (
        <div className="mt-8 space-y-8">
          {/* Health & Key Figures */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-hairline bg-white p-5">
              <p className="text-xs text-slatewarm">Confirmed Stays</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-espresso">{data.summary.confirmed_reservations}</p>
            </div>
            <div className="rounded-xl border border-hairline bg-white p-5">
              <p className="text-xs text-slatewarm">Gross Booking Volume</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-espresso">{formatMoney(data.summary.gross_booking_value)}</p>
            </div>
            <div className="rounded-xl border border-hairline bg-white p-5">
              <p className="text-xs text-slatewarm">Active Room Holds</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-ochre">{data.summary.active_holds}</p>
            </div>
            <div className="rounded-xl border border-hairline bg-white p-5">
              <p className="flex items-center gap-1.5 text-xs text-slatewarm"><Activity className="h-3.5 w-3.5" /> Service Health</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span className={`rounded px-2 py-0.5 ${data.health.postgres ? 'bg-forest-soft text-forest' : 'bg-red-100 text-red-700'}`}>PostgreSQL</span>
                <span className={`rounded px-2 py-0.5 ${data.health.redis ? 'bg-forest-soft text-forest' : 'bg-red-100 text-red-700'}`}>Redis</span>
                <span className={`rounded px-2 py-0.5 ${data.health.pricingSearchPython ? 'bg-forest-soft text-forest' : 'bg-ochre-soft text-ochre'}`}>FastAPI</span>
              </div>
            </div>
          </div>

          {/* Audit Trail */}
          <div className="rounded-xl border border-hairline bg-white p-6">
            <h2 className="flex items-center gap-2 font-editorial text-2xl text-espresso">
              <ShieldCheck className="h-5 w-5 text-forest" /> Immutable Security &amp; Booking Audit Trail
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-slatewarm">
                    <th className="py-2 pr-4">Timestamp</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Actor</th>
                    <th className="py-2 pr-4">Entity</th>
                    <th className="py-2">Request ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {data.auditLogs.map((a: any) => (
                    <tr key={a.id}>
                      <td className="py-2 pr-4 text-slatewarm">{new Date(a.created_at).toLocaleString()}</td>
                      <td className="py-2 pr-4 font-semibold text-espresso">{a.action}</td>
                      <td className="py-2 pr-4">{a.actor_email || 'system'} ({a.actor_role || 'webhook'})</td>
                      <td className="py-2 pr-4 font-mono">{a.entity_type}</td>
                      <td className="py-2 font-mono text-[11px] text-slatewarm">{a.request_id?.slice(0, 12) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
