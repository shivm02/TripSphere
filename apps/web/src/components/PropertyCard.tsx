import Link from 'next/link';
import { Check, MapPin, Star } from 'lucide-react';
import { formatMoney, formatPropertyType } from '@/lib/format';

export interface SearchPropertyItem {
  id: string;
  slug: string;
  name: string;
  tagline?: string;
  neighborhood?: string;
  city: string;
  country: string;
  property_type: string;
  guest_rating: number;
  review_count: number;
  nightly_price: string;
  currency: string;
  min_available_rooms: number;
  free_cancellation: boolean;
  hero_image_url?: string;
  estimated_stay_total?: string;
  distance_km?: number | null;
  rank_score?: number;
}

export function PropertyCard({
  property,
  checkIn,
  checkOut,
  rooms,
  adults,
}: {
  property: SearchPropertyItem;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
}) {
  const qs = new URLSearchParams({
    checkIn,
    checkOut,
    rooms: String(rooms),
    adults: String(adults),
  }).toString();

  const lowStock = property.min_available_rooms > 0 && property.min_available_rooms <= 3;

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-hairline bg-white transition-shadow hover:shadow-md">
      <Link href={`/properties/${property.slug}?${qs}`} className="relative block aspect-[16/10] overflow-hidden bg-stonewell">
        <img
          src={property.hero_image_url || 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1000&q=80'}
          alt={property.name}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute left-3 top-3 flex items-center gap-1.5">
          <span className="rounded bg-white/95 px-2.5 py-1 text-[11px] font-medium tracking-wide text-espresso">
            {formatPropertyType(property.property_type)}
          </span>
          {lowStock && (
            <span className="rounded bg-ochre-soft px-2.5 py-1 text-[11px] font-semibold text-ochre">
              {property.min_available_rooms} {property.min_available_rooms === 1 ? 'room' : 'rooms'} left
            </span>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-1 text-xs text-slatewarm">
              <MapPin className="h-3.5 w-3.5 text-terracotta" />
              {property.neighborhood ? `${property.neighborhood} · ` : ''}
              {property.city}, {property.country}
              {property.distance_km != null ? ` · ${property.distance_km} km` : ''}
            </p>
            <Link href={`/properties/${property.slug}?${qs}`}>
              <h2 className="mt-1 font-editorial text-2xl leading-snug text-espresso group-hover:text-terracotta">
                {property.name}
              </h2>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1 rounded border border-hairline bg-alabaster px-2 py-1 text-xs font-semibold tabular-nums text-espresso">
            <Star className="h-3.5 w-3.5 fill-espresso text-espresso" />
            {Number(property.guest_rating).toFixed(2)}
            <span className="font-normal text-slatewarm">({property.review_count})</span>
          </div>
        </div>

        {property.tagline && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slatewarm">{property.tagline}</p>
        )}

        <div className="mt-auto pt-5">
          <div className="flex items-end justify-between border-t border-hairline pt-4">
            <div className="space-y-1">
              {property.free_cancellation && (
                <p className="flex items-center gap-1 text-xs font-medium text-forest">
                  <Check className="h-3.5 w-3.5" /> Free cancellation available
                </p>
              )}
              <p className="text-xs text-slatewarm tabular-nums">
                {property.min_available_rooms} rooms open for your dates
              </p>
            </div>

            <div className="text-right">
              <p className="text-xs text-slatewarm">From</p>
              <p className="text-lg font-semibold tabular-nums text-espresso">
                {formatMoney(property.nightly_price, property.currency)}
                <span className="text-xs font-normal text-slatewarm"> / night</span>
              </p>
              <Link
                href={`/properties/${property.slug}?${qs}`}
                className="mt-2 inline-block text-xs font-semibold text-terracotta underline-offset-4 hover:underline"
              >
                Compare rooms &amp; rates →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
