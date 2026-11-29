import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { pool } from '../config/db';
import { logger } from '../lib/logger';

interface SeedProperty {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  property_type: string;
  address_line: string;
  neighborhood: string;
  city: string;
  country: string;
  timezone: string;
  latitude: number;
  longitude: number;
  star_rating: number;
  guest_rating: number;
  review_count: number;
  currency: string;
  tax_rate_pct: number;
  city_fee_per_night: number;
  amenities: string[];
  hero_image_url: string;
  gallery_urls: string[];
  featured_score: number;
  rooms: Array<{
    code: string;
    name: string;
    description: string;
    bed_configuration: string;
    size_sqm: number;
    max_adults: number;
    max_children: number;
    base_nightly_rate: number;
    default_total_rooms: number;
    amenities: string[];
    image_url: string;
  }>;
}

const PROPERTIES: SeedProperty[] = [
  {
    slug: 'kamo-cedar-ryokan-kyoto',
    name: 'Kamo Cedar Ryokan',
    tagline: 'Hinoki-scented suites overlooking quiet moss gardens along the Takase canal.',
    description: 'Restored from a 1924 merchant machiya in central Kyoto, Kamo Cedar Ryokan pairs quiet timber architecture with private cypress soaking tubs, seasonal kaiseki mornings, and direct footpath access to Pontocho and the Kamo River.',
    property_type: 'ryokan',
    address_line: '412 Kiyamachi-dori, Nakagyo Ward',
    neighborhood: 'Nakagyo & Kamo River',
    city: 'Kyoto',
    country: 'Japan',
    timezone: 'Asia/Tokyo',
    latitude: 35.0086,
    longitude: 135.7704,
    star_rating: 5,
    guest_rating: 4.92,
    review_count: 214,
    currency: 'USD',
    tax_rate_pct: 10.0,
    city_fee_per_night: 4.0,
    amenities: ['wifi', 'onsen', 'breakfast', 'garden', 'tea_lounge', 'concierge'],
    hero_image_url: 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1400&q=80',
    gallery_urls: [
      'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=1200&q=80',
    ],
    featured_score: 0.96,
    rooms: [
      {
        code: 'COURTYARD-TATAMI',
        name: 'Courtyard Tatami Suite',
        description: 'Hand-woven tatami salon opening directly onto the raked stone courtyard with private hinoki bath.',
        bed_configuration: '1 King Low Platform or 2 Futons',
        size_sqm: 48,
        max_adults: 3,
        max_children: 1,
        base_nightly_rate: 340,
        default_total_rooms: 5,
        amenities: ['hinoki_bath', 'garden_view', 'espresso_tea_bar', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1000&q=80',
      },
      {
        code: 'CANAL-PAVILION',
        name: 'Takase Canal Pavilion',
        description: 'Corner timber pavilion with wraparound engawa veranda, cedar soaking tub, and private dining alcove.',
        bed_configuration: '1 King Bed + Daybed',
        size_sqm: 72,
        max_adults: 4,
        max_children: 2,
        base_nightly_rate: 510,
        default_total_rooms: 3,
        amenities: ['hinoki_bath', 'river_view', 'private_veranda', 'breakfast'],
        image_url: 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=1000&q=80',
      },
    ],
  },
  {
    slug: 'casa-alfama-stone-house-lisbon',
    name: 'Casa da Calçada',
    tagline: 'Sun-washed limestone rooms above tiled rooftops and the Tagus estuary.',
    description: 'Set in a lovingly restored 18th-century Pombaline townhouse between Alfama and Graça, Casa da Calçada offers tall shuttered windows, handmade azulejo details, an honesty wine cellar, and a quiet citrus terrace overlooking the river.',
    property_type: 'boutique_hotel',
    address_line: 'Rua de São Vicente 28',
    neighborhood: 'Alfama & Graça',
    city: 'Lisbon',
    country: 'Portugal',
    timezone: 'Europe/Lisbon',
    latitude: 38.7139,
    longitude: -9.1286,
    star_rating: 4,
    guest_rating: 4.84,
    review_count: 168,
    currency: 'USD',
    tax_rate_pct: 6.0,
    city_fee_per_night: 4.5,
    amenities: ['wifi', 'breakfast', 'terrace', 'wine_bar', 'airport_transfer'],
    hero_image_url: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1400&q=80',
    gallery_urls: [
      'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1200&q=80',
    ],
    featured_score: 0.90,
    rooms: [
      {
        code: 'PATIO-DOUBLE',
        name: 'Citrus Patio Room',
        description: 'Quiet ground-floor double framed in lime plaster and local oak, opening toward the orange-tree courtyard.',
        bed_configuration: '1 Queen Bed',
        size_sqm: 31,
        max_adults: 2,
        max_children: 1,
        base_nightly_rate: 215,
        default_total_rooms: 7,
        amenities: ['patio_access', 'rain_shower', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1000&q=80',
      },
      {
        code: 'TAGUS-LOFT',
        name: 'Tagus Rooftop Loft',
        description: 'Top-floor attic loft with dormer river views, freestanding cast-iron tub, and private sun balcony.',
        bed_configuration: '1 King Bed',
        size_sqm: 54,
        max_adults: 3,
        max_children: 1,
        base_nightly_rate: 325,
        default_total_rooms: 4,
        amenities: ['river_view', 'balcony', 'soaking_tub', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
      },
    ],
  },
  {
    slug: 'haveli-chandra-jaipur',
    name: 'Haveli Chandra Courtyard',
    tagline: 'Hand-carved sandstone jharokhas, cool marble pools, and desert-rose hospitality.',
    description: 'Built in 1892 for a royal astronomer and reimagined with contemporary restraint, Haveli Chandra wraps 18 high-ceilinged suites around a lotus reflection pool just ten minutes from Jaipur’s walled pink bazaar.',
    property_type: 'heritage_palace',
    address_line: '14 Civil Lines Road',
    neighborhood: 'Civil Lines',
    city: 'Jaipur',
    country: 'India',
    timezone: 'Asia/Kolkata',
    latitude: 26.9048,
    longitude: 75.7873,
    star_rating: 5,
    guest_rating: 4.89,
    review_count: 142,
    currency: 'USD',
    tax_rate_pct: 12.0,
    city_fee_per_night: 3.0,
    amenities: ['wifi', 'pool', 'spa', 'breakfast', 'garden', 'restaurant'],
    hero_image_url: 'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1400&q=80',
    gallery_urls: [
      'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?auto=format&fit=crop&w=1200&q=80',
    ],
    featured_score: 0.93,
    rooms: [
      {
        code: 'VERANDA-SUITE',
        name: 'Sandstone Veranda Suite',
        description: 'Cool terrazzo floors, hand-block-printed linens, and a shaded colonnade overlooking the courtyard pool.',
        bed_configuration: '1 King Four-Poster',
        size_sqm: 56,
        max_adults: 3,
        max_children: 1,
        base_nightly_rate: 245,
        default_total_rooms: 6,
        amenities: ['pool_view', 'private_veranda', 'breakfast', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1596394516093-501ba68a0ba6?auto=format&fit=crop&w=1000&q=80',
      },
      {
        code: 'ROYAL-TERRACE',
        name: 'Chandra Terrace Suite',
        description: 'Expansive upper-story residence with private plunge pool, reading library, and sunset lantern terrace.',
        bed_configuration: '1 King Bed + Living Salon',
        size_sqm: 92,
        max_adults: 4,
        max_children: 2,
        base_nightly_rate: 430,
        default_total_rooms: 2,
        amenities: ['plunge_pool', 'butler_service', 'terrace', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1000&q=80',
      },
    ],
  },
  {
    slug: 'villa-limonaia-amalfi',
    name: 'Villa Limonaia Cliffside',
    tagline: 'Terraced lemon groves suspended directly above the Tyrrhenian Sea.',
    description: 'Carved into the limestone cliffs of Ravello and Amalfi, Villa Limonaia offers salt-water infinity swimming, wood-fired coastal dining, and airy whitewashed vaults scented with bergamot and rosemary.',
    property_type: 'coastal_retreat',
    address_line: 'Via dei Limoni 19',
    neighborhood: 'Ravello Cliffside',
    city: 'Amalfi',
    country: 'Italy',
    timezone: 'Europe/Rome',
    latitude: 40.6489,
    longitude: 14.6128,
    star_rating: 5,
    guest_rating: 4.95,
    review_count: 196,
    currency: 'USD',
    tax_rate_pct: 10.0,
    city_fee_per_night: 6.0,
    amenities: ['wifi', 'pool', 'sea_view', 'breakfast', 'restaurant', 'spa'],
    hero_image_url: 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1400&q=80',
    gallery_urls: [
      'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1200&q=80',
    ],
    featured_score: 0.97,
    rooms: [
      {
        code: 'GROVE-TERRACE',
        name: 'Lemon Grove Terrace Room',
        description: 'Vaulted terracotta suite with private sea-facing loggia shaded by pergola vines.',
        bed_configuration: '1 King Bed',
        size_sqm: 44,
        max_adults: 2,
        max_children: 1,
        base_nightly_rate: 460,
        default_total_rooms: 5,
        amenities: ['sea_view', 'balcony', 'breakfast', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1000&q=80',
      },
      {
        code: 'CLIFF-VILLA',
        name: 'Belvedere Cliffside Suite',
        description: 'Panoramic 180-degree horizon suite with heated travertine plunge pool and private stair to the sea deck.',
        bed_configuration: '1 King Bed + Sofa Salon',
        size_sqm: 78,
        max_adults: 4,
        max_children: 1,
        base_nightly_rate: 690,
        default_total_rooms: 2,
        amenities: ['plunge_pool', 'sea_view', 'private_deck', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1564501049412-61c2a3083791?auto=format&fit=crop&w=1000&q=80',
      },
    ],
  },
  {
    slug: 'berghaus-engadin-st-moritz',
    name: 'Berghaus Sils',
    tagline: 'Larch-wood alpine sanctuary with heated outdoor mineral bath and trailside hearth.',
    description: 'High in the Engadin valley overlooking frozen lakes in winter and wildflower meadows in summer, Berghaus Sils pairs Swiss architectural clarity with wood-fired sourdough breakfasts and an alpine sauna cabin.',
    property_type: 'alpine_lodge',
    address_line: 'Via da Marias 74',
    neighborhood: 'Sils Maria',
    city: 'St. Moritz',
    country: 'Switzerland',
    timezone: 'Europe/Zurich',
    latitude: 46.4288,
    longitude: 9.7641,
    star_rating: 5,
    guest_rating: 4.88,
    review_count: 119,
    currency: 'USD',
    tax_rate_pct: 3.8,
    city_fee_per_night: 5.5,
    amenities: ['wifi', 'spa', 'sauna', 'breakfast', 'fireplace', 'ski_storage'],
    hero_image_url: 'https://images.unsplash.com/photo-1518733057094-95b53143d2a7?auto=format&fit=crop&w=1400&q=80',
    gallery_urls: [
      'https://images.unsplash.com/photo-1518733057094-95b53143d2a7?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1200&q=80',
    ],
    featured_score: 0.89,
    rooms: [
      {
        code: 'LARCH-DOUBLE',
        name: 'Engadin Larch Room',
        description: 'Warm untreated pine paneling, wool throws, and south-facing balcony framing the valley peaks.',
        bed_configuration: '1 King or 2 Twin Beds',
        size_sqm: 38,
        max_adults: 2,
        max_children: 1,
        base_nightly_rate: 390,
        default_total_rooms: 6,
        amenities: ['mountain_view', 'balcony', 'sauna_access', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1000&q=80',
      },
      {
        code: 'HEARTH-CHALET',
        name: 'Valley Hearth Suite',
        description: 'Corner residence with wood-burning soapstone stove, soaking tub, and panoramic alpine glass wall.',
        bed_configuration: '1 King Bed + Bunk Alcove',
        size_sqm: 68,
        max_adults: 4,
        max_children: 2,
        base_nightly_rate: 580,
        default_total_rooms: 3,
        amenities: ['fireplace', 'mountain_view', 'soaking_tub', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1000&q=80',
      },
    ],
  },
  {
    slug: 'veranda-indiranagar-bengaluru',
    name: 'The Veranda House',
    tagline: 'Rain-tree shaded urban retreat with craft coffee roastery and quiet workspaces.',
    description: 'Tucked down a leafy lane in Indiranagar, The Veranda House blends tropical modernist concrete, warm teak millwork, and acoustic serenity for discerning business and design travelers visiting Bengaluru.',
    property_type: 'boutique_hotel',
    address_line: '88 12th Main Road, HAL 2nd Stage',
    neighborhood: 'Indiranagar',
    city: 'Bengaluru',
    country: 'India',
    timezone: 'Asia/Kolkata',
    latitude: 12.9718,
    longitude: 77.6412,
    star_rating: 4,
    guest_rating: 4.78,
    review_count: 134,
    currency: 'USD',
    tax_rate_pct: 12.0,
    city_fee_per_night: 2.5,
    amenities: ['wifi', 'breakfast', 'workspace', 'garden', 'restaurant', 'gym'],
    hero_image_url: 'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1400&q=80',
    gallery_urls: [
      'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1200&q=80',
      'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=80',
    ],
    featured_score: 0.84,
    rooms: [
      {
        code: 'CANOPY-KING',
        name: 'Canopy Studio King',
        description: 'Teak-framed studio opening to mature rain-tree foliage with ergonomic writing desk and pour-over bar.',
        bed_configuration: '1 King Bed',
        size_sqm: 36,
        max_adults: 2,
        max_children: 1,
        base_nightly_rate: 165,
        default_total_rooms: 8,
        amenities: ['workspace', 'garden_view', 'pour_over_coffee', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1000&q=80',
      },
      {
        code: 'TERRACE-ATELIER',
        name: 'Garden Terrace Atelier',
        description: 'Two-room corner suite with private planted balcony, dining table for four, and soaking bath.',
        bed_configuration: '1 King Bed + Lounge',
        size_sqm: 62,
        max_adults: 3,
        max_children: 1,
        base_nightly_rate: 255,
        default_total_rooms: 4,
        amenities: ['private_terrace', 'workspace', 'soaking_tub', 'wifi'],
        image_url: 'https://images.unsplash.com/photo-1595576508898-0ad5c879a061?auto=format&fit=crop&w=1000&q=80',
      },
    ],
  },
];

export async function seedDatabase(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash('TripSphere2026!', 10);

    const seedUsers = [
      { email: 'traveler@tripsphere.io', name: 'Clara Lindqvist', phone: '+1-415-555-0192', role: 'TRAVELER' },
      { email: 'manager@tripsphere.io', name: 'Kenji Takahashi', phone: '+81-75-555-0148', role: 'PROPERTY_MANAGER' },
      { email: 'support@tripsphere.io', name: 'Elena Morales', phone: '+351-21-555-0114', role: 'SUPPORT_AGENT' },
      { email: 'admin@tripsphere.io', name: 'Arjun Mehta', phone: '+91-80-555-0101', role: 'ADMIN' },
    ];

    const userIds: Record<string, string> = {};
    for (const u of seedUsers) {
      const res = await client.query(
        `INSERT INTO users (email, password_hash, full_name, phone, role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
         RETURNING id`,
        [u.email, passwordHash, u.name, u.phone, u.role]
      );
      userIds[u.role] = res.rows[0].id;
    }

    const policies = [
      { code: 'FLEX_48H', name: 'Flexible (48h Free Cancellation)', policy_type: 'FLEXIBLE', free_cancel_hours: 48, description: 'Free cancellation up to 48 hours prior to 15:00 UTC check-in. Later cancellations incur the first night.' },
      { code: 'MOD_5D', name: 'Moderate (5 Days Free Cancellation)', policy_type: 'MODERATE', free_cancel_hours: 120, description: 'Full refund up to 5 days before arrival. 50% penalty between 48 hours and 5 days.' },
      { code: 'NON_REF', name: 'Advance Saver (Non-Refundable)', policy_type: 'NON_REFUNDABLE', free_cancel_hours: 0, description: 'Discounted rate plan. Non-refundable once confirmed.' },
    ];

    const policyIds: Record<string, string> = {};
    for (const pol of policies) {
      const res = await client.query(
        `INSERT INTO cancellation_policies (code, name, policy_type, free_cancel_hours, description)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description
         RETURNING id`,
        [pol.code, pol.name, pol.policy_type, pol.free_cancel_hours, pol.description]
      );
      policyIds[pol.code] = res.rows[0].id;
    }

    let firstPropertyId = '';
    let firstRoomTypeId = '';
    let firstRatePlanId = '';

    for (const prop of PROPERTIES) {
      const propRes = await client.query(
        `INSERT INTO properties (
           slug, name, tagline, description, property_type, address_line, neighborhood,
           city, country, timezone, latitude, longitude, star_rating, guest_rating,
           review_count, currency, tax_rate_pct, city_fee_per_night, amenities,
           hero_image_url, gallery_urls, featured_score, owner_id
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, tagline = EXCLUDED.tagline, hero_image_url = EXCLUDED.hero_image_url
         RETURNING id`,
        [
          prop.slug, prop.name, prop.tagline, prop.description, prop.property_type,
          prop.address_line, prop.neighborhood, prop.city, prop.country, prop.timezone,
          prop.latitude, prop.longitude, prop.star_rating, prop.guest_rating, prop.review_count,
          prop.currency, prop.tax_rate_pct, prop.city_fee_per_night, prop.amenities,
          prop.hero_image_url, prop.gallery_urls, prop.featured_score, userIds['PROPERTY_MANAGER'],
        ]
      );
      const propertyId: string = propRes.rows[0].id;
      if (!firstPropertyId) firstPropertyId = propertyId;

      await client.query(
        `INSERT INTO property_staff (property_id, user_id, permission_level) VALUES ($1, $2, 'MANAGER') ON CONFLICT DO NOTHING`,
        [propertyId, userIds['PROPERTY_MANAGER']]
      );

      for (const room of prop.rooms) {
        const roomRes = await client.query(
          `INSERT INTO room_types (
             property_id, code, name, description, bed_configuration, size_sqm,
             max_adults, max_children, base_nightly_rate, amenities, image_url, default_total_rooms
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (property_id, code) DO UPDATE SET base_nightly_rate = EXCLUDED.base_nightly_rate, name = EXCLUDED.name
           RETURNING id`,
          [
            propertyId, room.code, room.name, room.description, room.bed_configuration,
            room.size_sqm, room.max_adults, room.max_children, room.base_nightly_rate,
            room.amenities, room.image_url, room.default_total_rooms,
          ]
        );
        const roomTypeId: string = roomRes.rows[0].id;
        if (!firstRoomTypeId) firstRoomTypeId = roomTypeId;

        const existingPlans = await client.query('SELECT id FROM rate_plans WHERE room_type_id = $1 ORDER BY created_at ASC', [roomTypeId]);
        if (existingPlans.rowCount === 0) {
          const flexPlan = await client.query(
            `INSERT INTO rate_plans (room_type_id, cancellation_policy_id, name, description, meal_plan, rate_modifier, is_refundable)
             VALUES ($1, $2, 'Flexible Rate + Breakfast', 'Complimentary artisan breakfast and free cancellation up to 48h prior to arrival.', 'BREAKFAST_INCLUDED', 1.000, TRUE)
             RETURNING id`,
            [roomTypeId, policyIds['FLEX_48H']]
          );
          if (!firstRatePlanId) firstRatePlanId = flexPlan.rows[0].id;

          await client.query(
            `INSERT INTO rate_plans (room_type_id, cancellation_policy_id, name, description, meal_plan, rate_modifier, is_refundable)
             VALUES ($1, $2, 'Advance Saver', 'Save 12% when booking early. Payment captured immediately; non-refundable.', 'ROOM_ONLY', 0.880, FALSE)`,
            [roomTypeId, policyIds['NON_REF']]
          );
        } else if (!firstRatePlanId) {
          firstRatePlanId = existingPlans.rows[0].id;
        }

        await client.query(
          `INSERT INTO room_inventory (room_type_id, inventory_date, total_rooms, held_rooms, booked_rooms)
           SELECT $1, (CURRENT_DATE + gs.day)::date, $2, 0, 0
           FROM generate_series(0, 89) AS gs(day)
           ON CONFLICT (room_type_id, inventory_date) DO NOTHING`,
          [roomTypeId, room.default_total_rooms]
        );
      }
    }

    const existingDemoRes = await client.query("SELECT id FROM reservations WHERE booking_reference = 'TRP-2026-KYOTO1'");
    if (existingDemoRes.rowCount === 0 && firstPropertyId && firstRoomTypeId && firstRatePlanId) {
      const accessTokenHash = crypto.createHash('sha256').update('demo-access-token').digest('hex');
      const resInsert = await client.query(
        `INSERT INTO reservations (
           booking_reference, access_token_hash, user_id, property_id, room_type_id,
           rate_plan_id, cancellation_policy_id, check_in, check_out, nights, rooms_count,
           adults, children, currency, subtotal, discounts_total, taxes_total, city_fees_total,
           grand_total, grand_total_minor, pricing_snapshot, status, special_requests
         ) VALUES (
           'TRP-2026-KYOTO1', $1, $2, $3, $4, $5, $6,
           (CURRENT_DATE + 14)::date, (CURRENT_DATE + 17)::date, 3, 1,
           2, 0, 'USD', 1020.00, 0.00, 102.00, 12.00,
           1134.00, 113400, '{"seeded": true, "nights": 3}'::jsonb, 'CONFIRMED',
           'Late arrival around 19:30; vegetarian kaiseki breakfast preferred.'
         ) RETURNING id`,
        [accessTokenHash, userIds['TRAVELER'], firstPropertyId, firstRoomTypeId, firstRatePlanId, policyIds['FLEX_48H']]
      );
      const demoResId = resInsert.rows[0].id;

      await client.query(
        `UPDATE room_inventory SET booked_rooms = booked_rooms + 1
         WHERE room_type_id = $1 AND inventory_date >= (CURRENT_DATE + 14)::date AND inventory_date < (CURRENT_DATE + 17)::date`,
        [firstRoomTypeId]
      );

      await client.query(
        `INSERT INTO reservation_guests (reservation_id, first_name, last_name, email, phone, is_primary)
         VALUES ($1, 'Clara', 'Lindqvist', 'traveler@tripsphere.io', '+1-415-555-0192', TRUE)`,
        [demoResId]
      );

      await client.query(
        `INSERT INTO payments (reservation_id, provider, provider_intent_id, amount, amount_minor, currency, status, card_last4, card_brand, reconciled_at)
         VALUES ($1, 'tripsphere_sandbox', 'pi_seed_kyoto_001', 1134.00, 113400, 'USD', 'CAPTURED', '4242', 'Visa', NOW())`,
        [demoResId]
      );
    }

    await client.query('COMMIT');
    logger.info('seed_complete', { properties: PROPERTIES.length });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('seed_failed', { error: err instanceof Error ? err.message : String(err) });
      await pool.end();
      process.exit(1);
    });
}
