'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { defaultDates, formatMoney } from '@/lib/format';
import { SearchHero, SearchFormValues } from '@/components/SearchHero';
import { PropertyCard, SearchPropertyItem } from '@/components/PropertyCard';

interface SearchResponse {
  query: { destination: string; checkIn: string; checkOut: string; nights: number; rooms: number; sortBy: string };
  totalMatched: number;
  engine: string;
  rankingAssumptions?: string[];
  destinationAnalytics: Array<{
    city: string;
    country: string;
    available_properties: number;
    total_available_rooms: number;
    avg_nightly_price: string;
    avg_guest_rating: number;
  }>;
  properties: SearchPropertyItem[];
}

export default function HomePage() {
  const initial = defaultDates();
  const [form, setForm] = useState<SearchFormValues>({
    destination: '',
    checkIn: initial.checkIn,
    checkOut: initial.checkOut,
    rooms: 1,
    adults: 2,
  });

  const [propertyType, setPropertyType] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [freeCancelOnly, setFreeCancelOnly] = useState(false);
  const [sortBy, setSortBy] = useState('recommended');
  const [searchTrigger, setSearchTrigger] = useState(0);

  const queryParams = new URLSearchParams({
    checkIn: form.checkIn,
    checkOut: form.checkOut,
    rooms: String(form.rooms),
    sortBy,
    ...(form.destination ? { destination: form.destination } : {}),
    ...(propertyType ? { propertyType } : {}),
    ...(maxPrice ? { maxPrice } : {}),
    ...(freeCancelOnly ? { freeCancellation: 'true' } : {}),
  }).toString();

  const { data, isLoading, isError, error } = useQuery<SearchResponse>({
    queryKey: ['search', queryParams, searchTrigger],
    queryFn: () => apiFetch<SearchResponse>(`/search?${queryParams}`),
  });

  return (
    <div>
      <SearchHero
        values={form}
        onChange={setForm}
        onSubmit={() => setSearchTrigger((n) => n + 1)}
        loading={isLoading}
      />

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Compact Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slatewarm">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Refine
            </span>

            <select
              aria-label="Property style"
              value={propertyType}
              onChange={(e) => setPropertyType(e.target.value)}
              className="rounded-md border border-hairline bg-white px-3 py-1.5 text-xs font-medium text-espresso focus:border-espresso focus:outline-none"
            >
              <option value="">All stay styles</option>
              <option value="ryokan">Ryokan</option>
              <option value="boutique_hotel">Boutique Hotel</option>
              <option value="heritage_palace">Heritage Palace</option>
              <option value="coastal_retreat">Coastal Retreat</option>
              <option value="alpine_lodge">Alpine Lodge</option>
            </select>

            <select
              aria-label="Max nightly rate"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="rounded-md border border-hairline bg-white px-3 py-1.5 text-xs font-medium text-espresso focus:border-espresso focus:outline-none"
            >
              <option value="">Any nightly rate</option>
              <option value="250">Up to $250 / night</option>
              <option value="350">Up to $350 / night</option>
              <option value="500">Up to $500 / night</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-hairline bg-white px-3 py-1.5 text-xs font-medium text-espresso">
              <input
                type="checkbox"
                checked={freeCancelOnly}
                onChange={(e) => setFreeCancelOnly(e.target.checked)}
                className="accent-forest"
              />
              Free cancellation
            </label>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="text-slatewarm tabular-nums">
              {data ? `${data.totalMatched} ${data.totalMatched === 1 ? 'stay' : 'stays'} available` : 'Loading…'}
            </span>
            <select
              aria-label="Sort results"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-md border border-hairline bg-white px-3 py-1.5 text-xs font-medium text-espresso focus:border-espresso focus:outline-none"
            >
              <option value="recommended">Recommended ranking</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
              <option value="rating_desc">Highest guest rating</option>
            </select>
          </div>
        </div>

        {/* Destination Availability Strip */}
        {data?.destinationAnalytics && data.destinationAnalytics.length > 0 && (
          <div className="mt-6 flex gap-3 overflow-x-auto pb-2">
            {data.destinationAnalytics.map((d) => (
              <button
                key={`${d.city}-${d.country}`}
                type="button"
                onClick={() => setForm((f) => ({ ...f, destination: d.city }))}
                className="flex shrink-0 items-center gap-3 rounded-lg border border-hairline bg-white px-4 py-2.5 text-left transition-colors hover:border-espresso"
              >
                <div>
                  <p className="text-xs font-semibold text-espresso">{d.city}, {d.country}</p>
                  <p className="text-[11px] text-slatewarm tabular-nums">
                    {d.total_available_rooms} rooms open · avg {formatMoney(d.avg_nightly_price)}/n
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Loading, Error, Empty, and Results Grid */}
        {isLoading && (
          <div className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-96 animate-pulse rounded-xl border border-hairline bg-stonewell/60" />
            ))}
          </div>
        )}

        {isError && (
          <div role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            Unable to load stays: {error instanceof Error ? error.message : 'Service unavailable'}. Ensure the API container is running.
          </div>
        )}

        {!isLoading && !isError && data && data.properties.length === 0 && (
          <div className="mt-10 rounded-xl border border-hairline bg-white p-10 text-center">
            <h2 className="font-editorial text-2xl text-espresso">No rooms match those filters</h2>
            <p className="mt-2 text-sm text-slatewarm">Try broadening your destination, dates, or maximum nightly rate.</p>
            <button
              type="button"
              onClick={() => {
                setForm((f) => ({ ...f, destination: '' }));
                setPropertyType('');
                setMaxPrice('');
                setFreeCancelOnly(false);
              }}
              className="mt-5 rounded-md border border-espresso px-4 py-2 text-xs font-semibold text-espresso hover:bg-stonewell"
            >
              Reset all filters
            </button>
          </div>
        )}

        {!isLoading && data && data.properties.length > 0 && (
          <div className="mt-8 grid gap-7 md:grid-cols-2 lg:grid-cols-3">
            {data.properties.map((prop) => (
              <PropertyCard
                key={prop.id}
                property={prop}
                checkIn={form.checkIn}
                checkOut={form.checkOut}
                rooms={form.rooms}
                adults={form.adults}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
