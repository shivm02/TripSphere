'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatMoney } from '@/lib/format';

export default function PropertyPortalPage() {
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();

  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [editRoomTypeId, setEditRoomTypeId] = useState('');
  const [startDate, setStartDate] = useState(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10));
  const [totalRooms, setTotalRooms] = useState('6');
  const [rateOverride, setRateOverride] = useState('');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const allowed = user && ['PROPERTY_MANAGER', 'SUPPORT_AGENT', 'ADMIN'].includes(user.role);

  const { data: managedProps } = useQuery<{ properties: Array<{ id: string; name: string; city: string; country: string; currency: string }> }>({
    queryKey: ['managed-properties', accessToken],
    enabled: Boolean(allowed && accessToken),
    queryFn: () => apiFetch('/properties/managed', { token: accessToken }),
  });

  const activePropId = selectedPropertyId || managedProps?.properties?.[0]?.id || '';

  const { data: inventoryData } = useQuery<{ inventory: Array<any> }>({
    queryKey: ['property-inventory', activePropId],
    enabled: Boolean(allowed && accessToken && activePropId),
    queryFn: () => apiFetch(`/properties/${activePropId}/inventory?days=10`, { token: accessToken }),
  });

  const { data: managedReservations } = useQuery<{ reservations: Array<any> }>({
    queryKey: ['managed-reservations', user?.role],
    enabled: Boolean(allowed && accessToken),
    queryFn: () => apiFetch(`/reservations?scope=${user?.role === 'PROPERTY_MANAGER' ? 'managed' : 'all'}`, { token: accessToken }),
  });

  const patchInvMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/properties/${activePropId}/inventory`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({
          roomTypeId: editRoomTypeId || inventoryData?.inventory?.[0]?.room_type_id,
          startDate,
          endDate,
          totalRooms: Number(totalRooms),
          ...(rateOverride ? { nightlyRateOverride: Number(rateOverride) } : {}),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['property-inventory', activePropId] });
      setSyncMessage('Inventory allotment and rate override updated in PostgreSQL.');
    },
  });

  const channelSyncMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ sync: { status: string; circuitState: string; driftDetected: number } }>(
        `/properties/${activePropId}/channel-sync`,
        { method: 'POST', token: accessToken, body: JSON.stringify({ simulateOutage: false }) }
      ),
    onSuccess: (res) => {
      setSyncMessage(`Channel sync ${res.sync.status} (Circuit: ${res.sync.circuitState}, Drift rows: ${res.sync.driftDetected})`);
    },
  });

  if (!allowed) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-editorial text-3xl text-espresso">Property Staff Access Required</h1>
        <p className="mt-2 text-sm text-slatewarm">Sign in with a Property Manager, Support Agent, or Admin account.</p>
        <Link href="/login?next=/portal" className="mt-5 inline-block rounded-lg bg-espresso px-5 py-2.5 text-xs font-semibold text-white">
          Sign in
        </Link>
      </div>
    );
  }

  const uniqueRooms = Array.from(
    new Map((inventoryData?.inventory ?? []).map((i) => [i.room_type_id, { id: i.room_type_id, name: i.room_type_name }])).values()
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">Hotelier Desk</p>
          <h1 className="mt-1 font-editorial text-4xl text-espresso">Inventory &amp; Reservations Portal</h1>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Select managed property"
            value={activePropId}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            className="rounded-md border border-hairline bg-white px-3 py-2 text-sm font-medium text-espresso"
          >
            {managedProps?.properties.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.city})</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => channelSyncMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-md border border-espresso bg-white px-3.5 py-2 text-xs font-semibold text-espresso hover:bg-stonewell"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Sync Channel
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="mt-5 rounded-lg border border-forest/30 bg-forest-soft px-4 py-3 text-xs font-medium text-forest">
          {syncMessage}
        </div>
      )}

      {/* Quick Allotment Editor */}
      <section className="mt-8 rounded-xl border border-hairline bg-white p-6">
        <h2 className="font-editorial text-2xl text-espresso">Adjust Date Allotment &amp; Rate Override</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            patchInvMutation.mutate();
          }}
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <select value={editRoomTypeId || uniqueRooms[0]?.id || ''} onChange={(e) => setEditRoomTypeId(e.target.value)} className="rounded border border-hairline px-3 py-2 text-xs text-espresso lg:col-span-2">
            {uniqueRooms.map((rm) => <option key={rm.id} value={rm.id}>{rm.name}</option>)}
          </select>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="rounded border border-hairline px-2.5 py-2 text-xs tabular-nums" />
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="rounded border border-hairline px-2.5 py-2 text-xs tabular-nums" />
          <input type="number" min={0} max={200} value={totalRooms} onChange={(e) => setTotalRooms(e.target.value)} placeholder="Total rooms" className="rounded border border-hairline px-2.5 py-2 text-xs tabular-nums" />
          <div className="flex gap-2">
            <input type="number" min={1} value={rateOverride} onChange={(e) => setRateOverride(e.target.value)} placeholder="Rate $" className="w-24 rounded border border-hairline px-2.5 py-2 text-xs tabular-nums" />
            <button type="submit" disabled={patchInvMutation.isPending} className="flex-1 rounded bg-terracotta px-3 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover">
              Save
            </button>
          </div>
        </form>

        {/* Date Inventory Table */}
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-slatewarm">
                <th className="py-2.5 pr-4">Room Type</th>
                <th className="py-2.5 pr-4">Date</th>
                <th className="py-2.5 pr-4">Total</th>
                <th className="py-2.5 pr-4">Held</th>
                <th className="py-2.5 pr-4">Booked</th>
                <th className="py-2.5 pr-4">Available</th>
                <th className="py-2.5">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {(inventoryData?.inventory ?? []).slice(0, 16).map((row) => (
                <tr key={row.id} className="hover:bg-alabaster">
                  <td className="py-2.5 pr-4 font-medium text-espresso">{row.room_type_name}</td>
                  <td className="py-2.5 pr-4">{row.inventory_date}</td>
                  <td className="py-2.5 pr-4">{row.total_rooms}</td>
                  <td className="py-2.5 pr-4 text-ochre">{row.held_rooms}</td>
                  <td className="py-2.5 pr-4 text-forest">{row.booked_rooms}</td>
                  <td className="py-2.5 pr-4 font-semibold">{row.available_rooms}</td>
                  <td className="py-2.5">{formatMoney(row.nightly_rate_override || row.base_nightly_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Managed Property Reservations */}
      <section className="mt-8 rounded-xl border border-hairline bg-white p-6">
        <h2 className="font-editorial text-2xl text-espresso">Guest Arrivals &amp; Reservations Ledger</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-hairline text-[11px] uppercase tracking-wider text-slatewarm">
                <th className="py-2.5 pr-4">Reference</th>
                <th className="py-2.5 pr-4">Property &amp; Room</th>
                <th className="py-2.5 pr-4">Stay Dates</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {(managedReservations?.reservations ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold text-espresso">{r.booking_reference}</td>
                  <td className="py-2.5 pr-4">{r.property_name} — {r.room_type_name}</td>
                  <td className="py-2.5 pr-4">{r.check_in} → {r.check_out}</td>
                  <td className="py-2.5 pr-4">{r.status}</td>
                  <td className="py-2.5 text-right font-semibold">{formatMoney(r.grand_total, r.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
