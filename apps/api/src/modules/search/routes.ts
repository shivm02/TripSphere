import { Router } from 'express';
import { query } from '../../config/db';
import { requestSearchRanking } from '../../lib/pythonClient';
import { geocodeDestination } from '../integrations/service';
import { enumerateStayDates, sweepExpiredHolds } from '../holds/service';

export const searchRouter = Router();

searchRouter.get('/', async (req, res, next) => {
  try {
    await sweepExpiredHolds().catch(() => {});
    const destination = typeof req.query.destination === 'string' ? req.query.destination.trim() : '';
    const checkIn = typeof req.query.checkIn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.checkIn) ? req.query.checkIn : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const checkOut = typeof req.query.checkOut === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.checkOut) ? req.query.checkOut : new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const rooms = Math.max(1, Number(req.query.rooms ?? 1));
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const minRating = req.query.minRating ? Number(req.query.minRating) : undefined;
    const propertyTypes = typeof req.query.propertyType === 'string' && req.query.propertyType ? req.query.propertyType.split(',').filter(Boolean) : [];
    const requiredAmenities = typeof req.query.amenities === 'string' && req.query.amenities ? req.query.amenities.split(',').filter(Boolean) : [];
    const freeCancelOnly = req.query.freeCancellation === 'true';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'recommended';
    const nights = enumerateStayDates(checkIn, checkOut).length;

    const aggRes = await query<{
      id: string; slug: string; name: string; tagline: string; city: string; country: string; neighborhood: string; property_type: string;
      star_rating: number; guest_rating: string; review_count: number; latitude: string; longitude: string; currency: string;
      amenities: string[]; hero_image_url: string; featured_score: string; nightly_price: string; min_available_rooms: number; free_cancellation: boolean;
    }>(
      `WITH room_avail AS (
         SELECT rt.id AS room_type_id, rt.property_id, rt.base_nightly_rate,
                CASE WHEN COUNT(ri.id) = $3 AND BOOL_AND(NOT ri.is_closed) THEN COALESCE(MIN(ri.available_rooms), 0) ELSE 0 END AS min_avail,
                EXISTS (SELECT 1 FROM rate_plans rp WHERE rp.room_type_id = rt.id AND rp.is_active = TRUE AND rp.is_refundable = TRUE) AS has_free_cancel
         FROM room_types rt
         LEFT JOIN room_inventory ri ON ri.room_type_id = rt.id AND ri.inventory_date >= $1::date AND ri.inventory_date < $2::date
         GROUP BY rt.id
       )
       SELECT p.id, p.slug, p.name, p.tagline, p.city, p.country, p.neighborhood, p.property_type, p.star_rating, p.guest_rating::text,
              p.review_count, p.latitude::text, p.longitude::text, p.currency, p.amenities, p.hero_image_url, p.featured_score::text,
              MIN(ra.base_nightly_rate)::text AS nightly_price, COALESCE(MAX(ra.min_avail), 0)::int AS min_available_rooms, BOOL_OR(ra.has_free_cancel) AS free_cancellation
       FROM properties p JOIN room_avail ra ON ra.property_id = p.id WHERE p.is_published = TRUE GROUP BY p.id`,
      [checkIn, checkOut, nights]
    );

    const geo = destination ? await geocodeDestination(destination) : null;
    const byId = new Map(aggRes.rows.map((r) => [r.id, r]));
    const candidates = aggRes.rows.map((r) => ({
      id: r.id, slug: r.slug, name: r.name, city: r.city, country: r.country, property_type: r.property_type,
      star_rating: r.star_rating, guest_rating: Number(r.guest_rating), review_count: r.review_count,
      latitude: Number(r.latitude), longitude: Number(r.longitude), min_available_rooms: r.min_available_rooms,
      nightly_price: r.nightly_price, currency: r.currency, free_cancellation: r.free_cancellation, amenities: r.amenities, featured_score: Number(r.featured_score),
    }));

    const ranked = await requestSearchRanking({
      destination: destination || null, target_lat: geo?.latitude ?? null, target_lng: geo?.longitude ?? null,
      max_price: maxPrice ?? null, min_guest_rating: minRating ?? null, property_types: propertyTypes,
      required_amenities: requiredAmenities, free_cancellation_only: freeCancelOnly, rooms_needed: rooms, sort_by: sortBy, candidates,
    }, req.requestId);

    if (ranked) {
      const enriched = ranked.results.map((item: any) => {
        const meta = byId.get(item.id);
        return { ...item, tagline: meta?.tagline, neighborhood: meta?.neighborhood, star_rating: meta?.star_rating, amenities: meta?.amenities ?? [], hero_image_url: meta?.hero_image_url, estimated_stay_total: (Number(item.nightly_price) * nights * rooms).toFixed(2) };
      });
      res.json({ query: { destination, checkIn, checkOut, nights, rooms, sortBy }, geo, totalMatched: ranked.total_matched, rankingWeights: ranked.ranking_weights, rankingAssumptions: ranked.ranking_assumptions, destinationAnalytics: ranked.destination_analytics, properties: enriched, engine: 'fastapi_ranking' });
      return;
    }

    const filtered = aggRes.rows
      .filter((r) => r.min_available_rooms >= rooms)
      .filter((r) => !destination || `${r.city} ${r.country} ${r.name}`.toLowerCase().includes(destination.toLowerCase()))
      .filter((r) => !maxPrice || Number(r.nightly_price) <= maxPrice)
      .filter((r) => !minRating || Number(r.guest_rating) >= minRating)
      .filter((r) => propertyTypes.length === 0 || propertyTypes.includes(r.property_type))
      .filter((r) => !freeCancelOnly || r.free_cancellation)
      .map((r) => ({ id: r.id, slug: r.slug, name: r.name, tagline: r.tagline, city: r.city, country: r.country, neighborhood: r.neighborhood, property_type: r.property_type, star_rating: r.star_rating, guest_rating: Number(r.guest_rating), review_count: r.review_count, nightly_price: r.nightly_price, currency: r.currency, min_available_rooms: r.min_available_rooms, free_cancellation: r.free_cancellation, amenities: r.amenities, hero_image_url: r.hero_image_url, estimated_stay_total: (Number(r.nightly_price) * nights * rooms).toFixed(2), rank_score: Number(r.featured_score) }));
    res.json({ query: { destination, checkIn, checkOut, nights, rooms, sortBy }, geo, totalMatched: filtered.length, destinationAnalytics: [], properties: filtered, engine: 'sql_fallback' });
  } catch (err) { next(err); }
});
