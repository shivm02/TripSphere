'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { z } from 'zod';
import { CreditCard, Lock, ShieldAlert } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatMoney, formatShortDate } from '@/lib/format';
import { HoldCountdown } from '@/components/HoldCountdown';

const guestSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email('Valid email is required'),
  phone: z.string().optional(),
  cardLast4: z.string().regex(/^\d{4}$/, 'Enter 4 sandbox digits (e.g., 4242)'),
});

interface HoldDetail {
  hold: {
    id: string;
    property_name: string;
    property_slug: string;
    city: string;
    country: string;
    hero_image_url: string;
    room_type_name: string;
    bed_configuration: string;
    rate_plan_name: string;
    cancellation_policy_name: string;
    cancellation_policy_description: string;
    check_in: string;
    check_out: string;
    rooms_count: number;
    adults: number;
    currency: string;
    quoted_total: string;
    status: string;
    expires_at: string;
    quote_snapshot: {
      nights: number;
      subtotal: string;
      length_of_stay_discount: string;
      promo_discount: string;
      taxes: string;
      city_fees: string;
      grand_total: string;
    };
  };
}

export default function CheckoutPage() {
  const params = useParams<{ holdId: string }>();
  const router = useRouter();
  const { user, accessToken } = useAuth();

  const [firstName, setFirstName] = useState(user?.fullName.split(' ')[0] || '');
  const [lastName, setLastName] = useState(user?.fullName.split(' ').slice(1).join(' ') || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');
  const [cardLast4, setCardLast4] = useState('4242');
  const [simulateOutcome, setSimulateOutcome] = useState<'succeed' | 'decline' | 'delayed_webhook'>('succeed');
  const [formError, setFormError] = useState<string | null>(null);
  const [holdExpired, setHoldExpired] = useState(false);

  const { data, isLoading, isError } = useQuery<HoldDetail>({
    queryKey: ['hold', params.holdId],
    enabled: Boolean(accessToken),
    queryFn: () => apiFetch<HoldDetail>(`/holds/${params.holdId}`, { token: accessToken }),
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      const check = guestSchema.safeParse({ firstName, lastName, email, phone, cardLast4 });
      if (!check.success) {
        const firstIssue = check.error.issues[0]?.message || 'Please complete required guest fields';
        throw new Error(firstIssue);
      }
      return apiFetch<{ reservation: { id: string; booking_reference: string; status: string } }>('/reservations', {
        method: 'POST',
        token: accessToken,
        idempotencyKey: `confirm-${params.holdId}-${simulateOutcome}`,
        body: JSON.stringify({
          holdId: params.holdId,
          primaryGuest: { firstName, lastName, email, phone: phone || undefined },
          specialRequests: specialRequests || undefined,
          payment: {
            cardLast4,
            cardBrand: 'Visa',
            simulateOutcome,
          },
        }),
      });
    },
    onSuccess: (res) => {
      router.push(`/trips?confirmed=${encodeURIComponent(res.reservation.booking_reference)}`);
    },
    onError: (err) => {
      setFormError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Checkout failed');
    },
  });

  if (!accessToken) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-editorial text-3xl text-espresso">Sign in to complete checkout</h1>
        <Link href={`/login?next=/checkout/${params.holdId}`} className="mt-5 inline-block rounded-lg bg-espresso px-5 py-2.5 text-xs font-semibold text-white">
          Sign in
        </Link>
      </div>
    );
  }

  if (isLoading) return <div className="mx-auto max-w-5xl px-4 py-14"><div className="h-80 animate-pulse rounded-xl bg-stonewell" /></div>;
  if (isError || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-editorial text-3xl text-espresso">Hold not found</h1>
        <Link href="/" className="mt-4 inline-block text-sm text-terracotta underline">Search available stays</Link>
      </div>
    );
  }

  const { hold } = data;
  const q = hold.quote_snapshot;
  const inactive = holdExpired || hold.status !== 'ACTIVE';

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">Secure Reservation Checkout</p>
          <h1 className="mt-1 font-editorial text-4xl text-espresso">Confirm your stay</h1>
        </div>
        <HoldCountdown expiresAt={hold.expires_at} onExpire={() => setHoldExpired(true)} />
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError(null);
            confirmMutation.mutate();
          }}
          className="space-y-6"
        >
          {/* Guest Information */}
          <div className="rounded-xl border border-hairline bg-white p-6">
            <h2 className="font-editorial text-2xl text-espresso">Primary Guest Details</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slatewarm">
                First name *
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
              </label>
              <label className="text-xs font-medium text-slatewarm">
                Last name *
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} required className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
              </label>
              <label className="text-xs font-medium text-slatewarm">
                Email for itinerary *
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
              </label>
              <label className="text-xs font-medium text-slatewarm">
                Mobile phone
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 415 555 0192" className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
              </label>
            </div>
            <label className="mt-4 block text-xs font-medium text-slatewarm">
              Special arrival requests (optional)
              <textarea value={specialRequests} onChange={(e) => setSpecialRequests(e.target.value)} rows={2} placeholder="Late check-in, dietary preferences, quiet floor..." className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso" />
            </label>
          </div>

          {/* Sandbox Payment */}
          <div className="rounded-xl border border-hairline bg-white p-6">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-editorial text-2xl text-espresso">
                <CreditCard className="h-5 w-5 text-terracotta" /> Sandbox Payment
              </h2>
              <span className="rounded bg-stonewell px-2.5 py-1 text-[11px] font-semibold text-slatewarm">
                TEST MODE — NO REAL CHARGE
              </span>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slatewarm">
                Test card last 4 digits
                <input
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  maxLength={4}
                  className="mt-1 w-full rounded-md border border-hairline px-3 py-2 font-mono text-sm text-espresso"
                />
              </label>
              <label className="text-xs font-medium text-slatewarm">
                Sandbox outcome simulator
                <select
                  value={simulateOutcome}
                  onChange={(e) => setSimulateOutcome(e.target.value as 'succeed' | 'decline' | 'delayed_webhook')}
                  className="mt-1 w-full rounded-md border border-hairline px-3 py-2 text-sm text-espresso"
                >
                  <option value="succeed">Capture immediately (Confirmed)</option>
                  <option value="decline">Decline card (Releases held room)</option>
                  <option value="delayed_webhook">Authorize &amp; await signed webhook</option>
                </select>
              </label>
            </div>
          </div>

          {formError && (
            <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Checkout did not confirm</p>
                <p className="mt-0.5">{formError}</p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={inactive || confirmMutation.isPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-terracotta px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-terracotta-hover disabled:opacity-45"
          >
            <Lock className="h-4 w-4" />
            {confirmMutation.isPending
              ? 'Verifying payment & confirming booking…'
              : `Confirm & Pay ${formatMoney(hold.quoted_total, hold.currency)}`}
          </button>
        </form>

        {/* Folio Receipt Sidebar */}
        <aside className="h-fit rounded-xl border border-hairline bg-white p-6">
          <div className="flex gap-4 border-b border-hairline pb-5">
            <img src={hold.hero_image_url} alt={hold.property_name} className="h-20 w-24 rounded-lg object-cover" />
            <div>
              <p className="text-xs text-slatewarm">{hold.city}, {hold.country}</p>
              <h3 className="font-editorial text-xl text-espresso">{hold.property_name}</h3>
              <p className="mt-0.5 text-xs text-slatewarm">{hold.room_type_name} · {hold.rate_plan_name}</p>
            </div>
          </div>

          <dl className="mt-5 space-y-2.5 text-sm tabular-nums">
            <div className="flex justify-between text-slatewarm">
              <dt>Dates</dt>
              <dd className="font-medium text-espresso">{formatShortDate(hold.check_in)} → {formatShortDate(hold.check_out)}</dd>
            </div>
            <div className="flex justify-between text-slatewarm">
              <dt>Allocation</dt>
              <dd className="text-espresso">{hold.rooms_count} room(s) · {hold.adults} guest(s) · {q.nights} nights</dd>
            </div>
            <div className="flex justify-between border-t border-hairline pt-3 text-slatewarm">
              <dt>Room subtotal</dt>
              <dd>{formatMoney(q.subtotal, hold.currency)}</dd>
            </div>
            {Number(q.length_of_stay_discount) > 0 && (
              <div className="flex justify-between text-forest">
                <dt>Length-of-stay savings</dt>
                <dd>-{formatMoney(q.length_of_stay_discount, hold.currency)}</dd>
              </div>
            )}
            {Number(q.promo_discount) > 0 && (
              <div className="flex justify-between text-forest">
                <dt>Promo savings</dt>
                <dd>-{formatMoney(q.promo_discount, hold.currency)}</dd>
              </div>
            )}
            <div className="flex justify-between text-slatewarm">
              <dt>Occupancy taxes</dt>
              <dd>{formatMoney(q.taxes, hold.currency)}</dd>
            </div>
            <div className="flex justify-between text-slatewarm">
              <dt>Local city fees</dt>
              <dd>{formatMoney(q.city_fees, hold.currency)}</dd>
            </div>
            <div className="flex justify-between border-t border-hairline pt-3 text-base font-semibold text-espresso">
              <dt>Total due</dt>
              <dd>{formatMoney(hold.quoted_total, hold.currency)}</dd>
            </div>
          </dl>

          <div className="mt-5 rounded-lg bg-stonewell/70 p-3.5 text-xs text-slatewarm">
            <p className="font-semibold text-espresso">{hold.cancellation_policy_name}</p>
            <p className="mt-1 leading-relaxed">{hold.cancellation_policy_description}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
