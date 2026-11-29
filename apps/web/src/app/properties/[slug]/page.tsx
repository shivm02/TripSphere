'use client';

import { Suspense, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ArrowLeft, BedDouble, Check, MapPin, ShieldCheck, Star, Tag } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { defaultDates, formatMoney, formatPropertyType, formatShortDate } from '@/lib/format';

interface RatePlanQuote {
  id: string;
  name: string;
  description: string;
  mealPlan: string;
  isRefundable: boolean;
  policyName: string;
  policyDescription: string;
  quote: {
    nights: number;
    currency: string;
    subtotal: string;
    length_of_stay_discount: string;
    promo_discount: string;
    promo_code_applied: string | null;
    taxes: string;
    city_fees: string;
    grand_total: string;
    average_nightly_total: string;
  };
}

interface PropertyDetailResponse {
  property: {
    id: string;
    slug: string;
    name: string;
    tagline: string;
    description: string;
    property_type: string;
    address_line: string;
    neighborhood: string;
    city: string;
    country: string;
    guest_rating: string;
    review_count: number;
    currency: string;
    check_in_time: string;
    check_out_time: string;
    amenities: string[];
    hero_image_url: string;
    gallery_urls: string[];
  };
  geo: { airport: string; distanceNote: string; latitude: number; longitude: number } | null;
  stayQuery: { checkIn: string; checkOut: string; nights: number; rooms: number; adults: number; children: number };
  roomTypes: Array<{
    id: string;
    name: string;
    description: string;
    bed_configuration: string;
    size_sqm: number;
    max_adults: number;
    image_url: string;
    min_available_rooms: number;
    is_available: boolean;
    rate_plans: RatePlanQuote[];
  }>;
}

function PropertyDetailInner() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, accessToken } = useAuth();

  const defaults = defaultDates();
  const [checkIn, setCheckIn] = useState(searchParams.get('checkIn') || defaults.checkIn);
  const [checkOut, setCheckOut] = useState(searchParams.get('checkOut') || defaults.checkOut);
  const [rooms, setRooms] = useState(Number(searchParams.get('rooms') || 1));
  const [adults, setAdults] = useState(Number(searchParams.get('adults') || 2));
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [holdError, setHoldError] = useState<string | null>(null);

  const qs = new URLSearchParams({
    checkIn,
    checkOut,
    rooms: String(rooms),
    adults: String(adults),
    ...(appliedPromo ? { promoCode: appliedPromo } : {}),
  }).toString();

  const { data, isLoading, isError } = useQuery<PropertyDetailResponse>({
    queryKey: ['property', params.slug, qs],
    queryFn: () => apiFetch<PropertyDetailResponse>(`/properties/${params.slug}?${qs}`),
  });

  const createHoldMutation = useMutation({
    mutationFn: async ({ roomTypeId, ratePlanId }: { roomTypeId: string; ratePlanId: string }) => {
      if (!accessToken || !data) throw new Error('AUTH_REQUIRED');
      const idemKey = `hold-${roomTypeId}-${checkIn}-${checkOut}-${Date.now()}`;
      return apiFetch<{ hold: { id: string } }>('/holds', {
        method: 'POST',
        token: accessToken,
        idempotencyKey: idemKey,
        body: JSON.stringify({
          propertyId: data.property.id,
          roomTypeId,
          ratePlanId,
          checkIn,
          checkOut,
          roomsCount: rooms,
          adults,
          children: 0,
          promoCode: appliedPromo || null,
        }),
      });
    },
    onSuccess: (res) => {
      router.push(`/checkout/${res.hold.id}`);
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'AUTH_REQUIRED') {
        router.push(`/login?next=${encodeURIComponent(`/properties/${params.slug}?${qs}`)}`);
        return;
      }
      setHoldError(err instanceof ApiError ? err.message : 'Unable to lock room inventory.');
    },
  });

  if (isLoading) {
    return <div className="mx-auto max-w-7xl px-4 py-14"><div className="h-96 animate-pulse rounded-xl bg-stonewell" /></div>;
  }
  if (isError || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-editorial text-3xl text-espresso">Property unavailable</h1>
        <Link href="/" className="mt-4 inline-block text-sm font-medium text-terracotta underline">Return to search</Link>
      </div>
    );
  }

  const { property, geo, roomTypes } = data;
  const gallery = property.gallery_urls?.length ? property.gallery_urls : [property.hero_image_url];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-slatewarm hover:text-espresso">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to stays
      </Link>

      {/* Editorial Header */}
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-terracotta">
            {formatPropertyType(property.property_type)} · {property.neighborhood}
          </p>
          <h1 className="mt-2 font-editorial text-4xl text-espresso sm:text-5xl">{property.name}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-slatewarm">
            <MapPin className="h-4 w-4 text-terracotta" />
            {property.address_line}, {property.city}, {property.country}
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-hairline bg-white px-4 py-2.5 text-sm">
          <Star className="h-4 w-4 fill-espresso text-espresso" />
          <span className="font-semibold tabular-nums">{Number(property.guest_rating).toFixed(2)}</span>
          <span className="text-slatewarm">({property.review_count} verified stays)</span>
        </div>
      </div>

      {/* Photography Grid */}
      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <div className="aspect-[16/10] overflow-hidden rounded-xl bg-stonewell md:col-span-2">
          <img src={gallery[0]} alt={property.name} className="h-full w-full object-cover" />
        </div>
        <div className="grid gap-3">
          {gallery.slice(1, 3).map((url, idx) => (
            <div key={idx} className="aspect-[16/10] overflow-hidden rounded-xl bg-stonewell">
              <img src={url} alt={`${property.name} view ${idx + 2}`} className="h-full w-full object-cover" />
            </div>
          ))}
        </div>
      </div>

      {/* Overview & Stay Selector */}
      <div className="mt-10 grid gap-10 lg:grid-cols-[1.6fr_1fr]">
        <div>
          <h2 className="font-editorial text-2xl text-espresso">The House</h2>
          <p className="mt-3 text-base leading-relaxed text-slatewarm">{property.description}</p>

          <div className="mt-6 flex flex-wrap gap-2">
            {property.amenities.map((a) => (
              <span key={a} className="rounded-full border border-hairline bg-white px-3 py-1 text-xs capitalize text-espresso">
                {a.replace(/_/g, ' ')}
              </span>
            ))}
          </div>

          {geo && (
            <div className="mt-6 rounded-xl border border-hairline bg-stonewell/50 p-4 text-xs text-slatewarm">
              <p className="font-semibold text-espresso">Location &amp; Arrival Notes</p>
              <p className="mt-1">{geo.distanceNote} · Airport access: {geo.airport} · Check-in {property.check_in_time} / Check-out {property.check_out_time}</p>
            </div>
          )}
        </div>

        {/* Live Dates & Promo Adjuster */}
        <aside className="rounded-xl border border-hairline bg-white p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-espresso">Your Stay Parameters</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="text-xs text-slatewarm">
              Check-in
              <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className="mt-1 w-full rounded border border-hairline px-2.5 py-2 text-sm tabular-nums text-espresso" />
            </label>
            <label className="text-xs text-slatewarm">
              Check-out
              <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className="mt-1 w-full rounded border border-hairline px-2.5 py-2 text-sm tabular-nums text-espresso" />
            </label>
            <label className="text-xs text-slatewarm">
              Rooms
              <select value={rooms} onChange={(e) => setRooms(Number(e.target.value))} className="mt-1 w-full rounded border border-hairline px-2.5 py-2 text-sm text-espresso">
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label className="text-xs text-slatewarm">
              Adults
              <select value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="mt-1 w-full rounded border border-hairline px-2.5 py-2 text-sm text-espresso">
                {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>

          <div className="mt-4 border-t border-hairline pt-4">
            <label className="flex items-center gap-1 text-xs text-slatewarm">
              <Tag className="h-3.5 w-3.5" /> Promo code (try WELCOME10 or SPRING10)
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="WELCOME10"
                className="flex-1 rounded border border-hairline px-3 py-1.5 text-xs uppercase text-espresso"
              />
              <button
                type="button"
                onClick={() => setAppliedPromo(promoCode.trim())}
                className="rounded border border-espresso px-3 py-1.5 text-xs font-medium text-espresso hover:bg-stonewell"
              >
                Apply
              </button>
            </div>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-slatewarm">
            Selecting a rate plan locks live inventory for 15 minutes while you complete guest details.
            {!user && ' You will be prompted to sign in before locking.'}
          </p>
        </aside>
      </div>

      {holdError && (
        <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {holdError}
        </div>
      )}

      {/* Room Types & Rate Plans */}
      <section className="mt-12">
        <div className="flex items-baseline justify-between border-b border-hairline pb-4">
          <h2 className="font-editorial text-3xl text-espresso">Available Rooms &amp; Rate Plans</h2>
          <p className="text-xs text-slatewarm tabular-nums">
            {formatShortDate(checkIn)} → {formatShortDate(checkOut)} · {data.stayQuery.nights} nights
          </p>
        </div>

        <div className="mt-6 space-y-6">
          {roomTypes.map((room) => (
            <div key={room.id} className="overflow-hidden rounded-xl border border-hairline bg-white">
              <div className="grid gap-6 p-6 lg:grid-cols-[280px_1fr]">
                <div>
                  <div className="aspect-[4/3] overflow-hidden rounded-lg bg-stonewell">
                    <img src={room.image_url} alt={room.name} className="h-full w-full object-cover" />
                  </div>
                  <h3 className="mt-4 font-editorial text-2xl text-espresso">{room.name}</h3>
                  <p className="mt-1 text-xs text-slatewarm">
                    <BedDouble className="mr-1 inline h-3.5 w-3.5" />
                    {room.bed_configuration} · {room.size_sqm} m² · Max {room.max_adults} adults
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slatewarm">{room.description}</p>
                  <p className={`mt-3 text-xs font-semibold tabular-nums ${room.is_available ? 'text-forest' : 'text-red-700'}`}>
                    {room.is_available ? `${room.min_available_rooms} rooms open across all nights` : 'Sold out for selected dates'}
                  </p>
                </div>

                <div className="divide-y divide-hairline">
                  {room.rate_plans.map((rp) => (
                    <div key={rp.id} className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                      <div className="max-w-md">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-espresso">{rp.name}</p>
                          {rp.isRefundable ? (
                            <span className="inline-flex items-center gap-1 rounded bg-forest-soft px-2 py-0.5 text-[11px] font-medium text-forest">
                              <ShieldCheck className="h-3 w-3" /> Refundable
                            </span>
                          ) : (
                            <span className="rounded bg-stonewell px-2 py-0.5 text-[11px] font-medium text-slatewarm">
                              Non-refundable
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slatewarm">{rp.description}</p>
                        <p className="mt-1 text-[11px] text-slatewarm/80">{rp.policyDescription}</p>
                        {rp.quote.promo_code_applied && (
                          <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-forest">
                            <Check className="h-3.5 w-3.5" /> Promo {rp.quote.promo_code_applied} saved {formatMoney(rp.quote.promo_discount, rp.quote.currency)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-5 sm:justify-end">
                        <div className="text-right tabular-nums">
                          <p className="text-xs text-slatewarm">Total incl. taxes &amp; fees</p>
                          <p className="text-2xl font-semibold text-espresso">
                            {formatMoney(rp.quote.grand_total, rp.quote.currency)}
                          </p>
                          <p className="text-[11px] text-slatewarm">
                            Base {formatMoney(rp.quote.subtotal, rp.quote.currency)} + tax {formatMoney(rp.quote.taxes, rp.quote.currency)} + city {formatMoney(rp.quote.city_fees, rp.quote.currency)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={!room.is_available || createHoldMutation.isPending}
                          onClick={() => {
                            setHoldError(null);
                            createHoldMutation.mutate({ roomTypeId: room.id, ratePlanId: rp.id });
                          }}
                          className="shrink-0 rounded-lg bg-terracotta px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-terracotta-hover disabled:opacity-40"
                        >
                          {createHoldMutation.isPending ? 'Locking…' : 'Hold & Reserve'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function PropertyDetailPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-14"><div className="h-96 animate-pulse rounded-xl bg-stonewell" /></div>}>
      <PropertyDetailInner />
    </Suspense>
  );
}
