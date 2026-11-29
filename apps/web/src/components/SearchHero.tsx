'use client';

import React from 'react';
import { CalendarDays, MapPin, Search, Users } from 'lucide-react';
import { countNights } from '@/lib/format';

export interface SearchFormValues {
  destination: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
}

interface SearchHeroProps {
  values: SearchFormValues;
  onChange: (next: SearchFormValues) => void;
  onSubmit: () => void;
  loading?: boolean;
}

const POPULAR_CITIES = ['Kyoto', 'Lisbon', 'Jaipur', 'Amalfi', 'St. Moritz', 'Bengaluru'];

export function SearchHero({ values, onChange, onSubmit, loading }: SearchHeroProps) {
  const nights = countNights(values.checkIn, values.checkOut);
  const invalidDates = nights < 1;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invalidDates) onSubmit();
  };

  return (
    <section className="border-b border-hairline bg-alabaster pb-10 pt-10 sm:pt-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-terracotta">
            Curated Independent Hospitality
          </p>
          <h1 className="mt-3 font-editorial text-4xl leading-[1.12] tracking-tight text-espresso sm:text-5xl">
            Quiet places to stay, backed by live room inventory.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slatewarm">
            Every rate reflects exact seasonal pricing, local occupancy taxes, and real-time room locks held exclusively for your checkout window.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="mt-8 grid gap-3 rounded-xl border border-hairline bg-white p-3 shadow-sm lg:grid-cols-[1.6fr_1fr_1fr_1.1fr_auto]"
          aria-label="Search destinations and stays"
        >
          <label className="flex flex-col rounded-lg px-3 py-2 focus-within:bg-stonewell/60">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slatewarm">
              <MapPin className="h-3.5 w-3.5 text-terracotta" /> Destination
            </span>
            <input
              type="text"
              value={values.destination}
              onChange={(e) => onChange({ ...values, destination: e.target.value })}
              placeholder="City, country, or house name"
              className="mt-1 bg-transparent text-sm font-medium text-espresso placeholder:text-slatewarm/60 focus:outline-none"
            />
          </label>

          <label className="flex flex-col rounded-lg border-t border-hairline px-3 py-2 focus-within:bg-stonewell/60 lg:border-l lg:border-t-0">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slatewarm">
              <CalendarDays className="h-3.5 w-3.5 text-terracotta" /> Check-in
            </span>
            <input
              type="date"
              value={values.checkIn}
              onChange={(e) => onChange({ ...values, checkIn: e.target.value })}
              className="mt-1 bg-transparent text-sm font-medium tabular-nums text-espresso focus:outline-none"
              required
            />
          </label>

          <label className="flex flex-col rounded-lg border-t border-hairline px-3 py-2 focus-within:bg-stonewell/60 lg:border-l lg:border-t-0">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slatewarm">
              <CalendarDays className="h-3.5 w-3.5 text-terracotta" /> Check-out {nights > 0 ? `(${nights}n)` : ''}
            </span>
            <input
              type="date"
              value={values.checkOut}
              onChange={(e) => onChange({ ...values, checkOut: e.target.value })}
              className="mt-1 bg-transparent text-sm font-medium tabular-nums text-espresso focus:outline-none"
              required
            />
          </label>

          <div className="flex items-center justify-between gap-2 rounded-lg border-t border-hairline px-3 py-2 lg:border-l lg:border-t-0">
            <div>
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slatewarm">
                <Users className="h-3.5 w-3.5 text-terracotta" /> Rooms &amp; Guests
              </span>
              <div className="mt-1 flex items-center gap-2 text-sm font-medium tabular-nums text-espresso">
                <select
                  aria-label="Rooms"
                  value={values.rooms}
                  onChange={(e) => onChange({ ...values, rooms: Number(e.target.value) })}
                  className="bg-transparent focus:outline-none"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n} {n === 1 ? 'room' : 'rooms'}</option>
                  ))}
                </select>
                <span className="text-hairline">·</span>
                <select
                  aria-label="Adults"
                  value={values.adults}
                  onChange={(e) => onChange({ ...values, adults: Number(e.target.value) })}
                  className="bg-transparent focus:outline-none"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n} {n === 1 ? 'guest' : 'guests'}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={invalidDates || loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-terracotta px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-terracotta-hover disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            {loading ? 'Searching…' : 'Search stays'}
          </button>
        </form>

        {invalidDates && (
          <p role="alert" className="mt-2 text-xs font-medium text-terracotta">
            Check-out date must be at least one night after check-in.
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slatewarm">Destinations:</span>
          <button
            type="button"
            onClick={() => onChange({ ...values, destination: '' })}
            className={`rounded-full border px-3 py-1 transition-colors ${
              values.destination === ''
                ? 'border-espresso bg-espresso text-white'
                : 'border-hairline bg-white text-slatewarm hover:border-espresso hover:text-espresso'
            }`}
          >
            All properties
          </button>
          {POPULAR_CITIES.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => onChange({ ...values, destination: city })}
              className={`rounded-full border px-3 py-1 transition-colors ${
                values.destination.toLowerCase() === city.toLowerCase()
                  ? 'border-espresso bg-espresso text-white'
                  : 'border-hairline bg-white text-slatewarm hover:border-espresso hover:text-espresso'
              }`}
            >
              {city}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
