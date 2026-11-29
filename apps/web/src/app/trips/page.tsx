'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { CheckCircle2, FileText, Search, XCircle } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatMoney, formatShortDate } from '@/lib/format';

interface ReservationItem {
  id: string;
  booking_reference: string;
  status: string;
  check_in: string;
  check_out: string;
  nights: number;
  rooms_count: number;
  adults: number;
  currency: string;
  grand_total: string;
  cancellation_fee: string | null;
  refund_amount: string | null;
  property_name: string;
  city: string;
  country: string;
  address_line: string;
  room_type_name: string;
  rate_plan_name: string;
  cancellation_policy_name: string;
  hero_image_url: string;
}

function TripsInner() {
  const searchParams = useSearchParams();
  const confirmedRef = searchParams.get('confirmed');
  const { user, accessToken } = useAuth();
  const queryClient = useQueryClient();

  const [lookupRef, setLookupRef] = useState('TRP-2026-KYOTO1');
  const [lookupEmail, setLookupEmail] = useState('traveler@tripsphere.io');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [cancelPreview, setCancelPreview] = useState<{ id: string; fee: string; refund: string; currency: string; rule: string } | null>(null);

  const { data, isLoading } = useQuery<{ reservations: ReservationItem[] }>({
    queryKey: ['my-reservations', accessToken],
    enabled: Boolean(accessToken),
    queryFn: () => apiFetch<{ reservations: ReservationItem[] }>('/reservations?scope=mine', { token: accessToken }),
  });

  const lookupMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ itinerary: any }>('/reservations/lookup', {
        method: 'POST',
        body: JSON.stringify({ bookingReference: lookupRef, guestEmail: lookupEmail }),
      }),
    onSuccess: (res) => {
      setLookupError(null);
      setLookupResult(res.itinerary);
    },
    onError: (err) => {
      setLookupResult(null);
      setLookupError(err instanceof ApiError ? err.message : 'Booking lookup failed');
    },
  });

  const previewMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ preview: { cancellation_fee: string; refund_amount: string; currency: string; rule_applied: string } }>(
        `/reservations/${id}/cancellation-preview`,
        { token: accessToken }
      ),
    onSuccess: (res, id) => {
      setCancelPreview({
        id,
        fee: res.preview.cancellation_fee,
        refund: res.preview.refund_amount,
        currency: res.preview.currency,
        rule: res.preview.rule_applied,
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/reservations/${id}/cancel`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ reason: 'Traveler self-service cancellation' }),
      }),
    onSuccess: () => {
      setCancelPreview(null);
      queryClient.invalidateQueries({ queryKey: ['my-reservations'] });
    },
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">Traveler Ledger</p>
        <h1 className="mt-1 font-editorial text-4xl text-espresso">Itineraries &amp; Booking Reference Lookup</h1>
      </div>

      {confirmedRef && (
        <div className="mt-6 flex items-center gap-3 rounded-xl border border-forest/30 bg-forest-soft p-4 text-sm text-forest">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <div>
            Reservation <span className="font-mono font-semibold">{confirmedRef}</span> has been recorded. Confirmation email dispatched to Mailpit.
          </div>
        </div>
      )}

      {/* Safe Public Reference Lookup (Assessment 04) */}
      <section className="mt-8 rounded-xl border border-hairline bg-white p-6">
        <h2 className="font-editorial text-2xl text-espresso">Look up a booking by reference</h2>
        <p className="mt-1 text-xs text-slatewarm">
          Protected by exact reference + primary guest email verification and rate limiting.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookupMutation.mutate();
          }}
          className="mt-4 grid gap-3 sm:grid-cols-[1fr_1.2fr_auto]"
        >
          <input
            value={lookupRef}
            onChange={(e) => setLookupRef(e.target.value.toUpperCase())}
            placeholder="TRP-2026-KYOTO1"
            className="rounded-md border border-hairline px-3 py-2 font-mono text-sm text-espresso"
          />
          <input
            type="email"
            value={lookupEmail}
            onChange={(e) => setLookupEmail(e.target.value)}
            placeholder="guest@example.com"
            className="rounded-md border border-hairline px-3 py-2 text-sm text-espresso"
          />
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-md bg-espresso px-5 py-2 text-xs font-semibold text-white hover:bg-espresso/90">
            <Search className="h-3.5 w-3.5" /> Retrieve
          </button>
        </form>

        {lookupError && <p className="mt-3 text-xs font-medium text-red-700">{lookupError}</p>}
        {lookupResult && (
          <div className="mt-4 rounded-lg border border-hairline bg-alabaster p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono font-semibold text-espresso">{lookupResult.bookingReference}</p>
              <span className="rounded bg-forest-soft px-2.5 py-0.5 text-xs font-semibold text-forest">{lookupResult.status}</span>
            </div>
            <p className="mt-2 font-editorial text-xl text-espresso">{lookupResult.propertyName} — {lookupResult.roomType}</p>
            <p className="text-xs text-slatewarm">{lookupResult.address}</p>
            <p className="mt-2 text-xs tabular-nums text-espresso">
              Guest: {lookupResult.guestName} · {formatShortDate(lookupResult.checkIn)} → {formatShortDate(lookupResult.checkOut)} ({lookupResult.nights} nights) · Total {formatMoney(lookupResult.grandTotal, lookupResult.currency)}
            </p>
          </div>
        )}
      </section>

      {/* Signed-in Traveler Account Reservations */}
      <section className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-3xl text-espresso">My Account Stays</h2>
          {!user && (
            <Link href="/login?next=/trips" className="text-xs font-semibold text-terracotta underline">
              Sign in to view all bookings
            </Link>
          )}
        </div>

        {user && isLoading && <div className="mt-4 h-40 animate-pulse rounded-xl bg-stonewell" />}

        {user && !isLoading && data && data.reservations.length === 0 && (
          <div className="mt-4 rounded-xl border border-hairline bg-white p-8 text-center text-sm text-slatewarm">
            No reservations yet. <Link href="/" className="font-semibold text-terracotta underline">Explore destinations</Link>
          </div>
        )}

        {user && data && data.reservations.length > 0 && (
          <div className="mt-5 space-y-5">
            {data.reservations.map((r) => (
              <div key={r.id} className="overflow-hidden rounded-xl border border-hairline bg-white">
                <div className="grid gap-5 p-5 md:grid-cols-[200px_1fr_auto]">
                  <img src={r.hero_image_url} alt={r.property_name} className="h-36 w-full rounded-lg object-cover" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-espresso">{r.booking_reference}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          r.status === 'CONFIRMED'
                            ? 'bg-forest-soft text-forest'
                            : r.status === 'PENDING_PAYMENT'
                            ? 'bg-ochre-soft text-ochre'
                            : 'bg-stonewell text-slatewarm'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-editorial text-2xl text-espresso">{r.property_name}</h3>
                    <p className="text-xs text-slatewarm">{r.room_type_name} · {r.rate_plan_name} · {r.city}, {r.country}</p>
                    <p className="mt-2 text-xs tabular-nums text-espresso">
                      {formatShortDate(r.check_in)} → {formatShortDate(r.check_out)} ({r.nights} nights · {r.rooms_count} room · {r.adults} guests)
                    </p>
                    {r.refund_amount && Number(r.refund_amount) > 0 && (
                      <p className="mt-1.5 text-xs font-medium text-forest">
                        Refund processed: {formatMoney(r.refund_amount, r.currency)} (fee: {formatMoney(r.cancellation_fee || 0, r.currency)})
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end justify-between text-right tabular-nums">
                    <div>
                      <p className="text-xs text-slatewarm">Total</p>
                      <p className="text-xl font-semibold text-espresso">{formatMoney(r.grand_total, r.currency)}</p>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1 rounded border border-hairline px-3 py-1.5 text-xs font-medium text-espresso hover:bg-stonewell"
                      >
                        <FileText className="h-3.5 w-3.5" /> Voucher
                      </button>
                      {(r.status === 'CONFIRMED' || r.status === 'PENDING_PAYMENT') && (
                        <button
                          type="button"
                          onClick={() => previewMutation.mutate(r.id)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {cancelPreview?.id === r.id && (
                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline bg-alabaster px-5 py-4 text-xs">
                    <div>
                      <p className="font-semibold text-espresso">{cancelPreview.rule}</p>
                      <p className="mt-0.5 text-slatewarm tabular-nums">
                        Cancellation fee: <strong>{formatMoney(cancelPreview.fee, cancelPreview.currency)}</strong> · Estimated refund: <strong className="text-forest">{formatMoney(cancelPreview.refund, cancelPreview.currency)}</strong>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setCancelPreview(null)} className="rounded border border-hairline bg-white px-3 py-1.5 font-medium text-espresso">
                        Keep booking
                      </button>
                      <button
                        type="button"
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(r.id)}
                        className="rounded bg-red-700 px-4 py-1.5 font-semibold text-white hover:bg-red-800"
                      >
                        {cancelMutation.isPending ? 'Cancelling…' : 'Confirm cancellation'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function TripsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-10"><div className="h-60 animate-pulse rounded-xl bg-stonewell" /></div>}>
      <TripsInner />
    </Suspense>
  );
}
