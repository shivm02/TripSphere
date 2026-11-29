CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('TRAVELER', 'PROPERTY_MANAGER', 'SUPPORT_AGENT', 'ADMIN')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  property_type TEXT NOT NULL CHECK (property_type IN ('boutique_hotel', 'ryokan', 'villa', 'alpine_lodge', 'heritage_palace', 'coastal_retreat')),
  address_line TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  city TEXT NOT NULL,
  country TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  latitude NUMERIC(9, 6) NOT NULL,
  longitude NUMERIC(9, 6) NOT NULL,
  star_rating SMALLINT NOT NULL CHECK (star_rating BETWEEN 1 AND 5),
  guest_rating NUMERIC(3, 2) NOT NULL DEFAULT 4.60 CHECK (guest_rating BETWEEN 0 AND 5),
  review_count INT NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'EUR', 'GBP', 'JPY', 'INR', 'CHF')),
  tax_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 12.00 CHECK (tax_rate_pct >= 0 AND tax_rate_pct <= 40),
  city_fee_per_night NUMERIC(10, 2) NOT NULL DEFAULT 4.50 CHECK (city_fee_per_night >= 0),
  check_in_time TEXT NOT NULL DEFAULT '15:00',
  check_out_time TEXT NOT NULL DEFAULT '11:00',
  amenities TEXT[] NOT NULL DEFAULT '{}',
  hero_image_url TEXT NOT NULL,
  gallery_urls TEXT[] NOT NULL DEFAULT '{}',
  featured_score NUMERIC(3, 2) NOT NULL DEFAULT 0.75 CHECK (featured_score BETWEEN 0 AND 1),
  owner_id UUID NOT NULL REFERENCES users(id),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_properties_city_published ON properties(LOWER(city), is_published);
CREATE INDEX IF NOT EXISTS idx_properties_owner ON properties(owner_id);

CREATE TABLE IF NOT EXISTS property_staff (
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_level TEXT NOT NULL CHECK (permission_level IN ('MANAGER', 'OPERATIONS', 'READ_ONLY')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (property_id, user_id)
);

CREATE TABLE IF NOT EXISTS cancellation_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  policy_type TEXT NOT NULL CHECK (policy_type IN ('FLEXIBLE', 'MODERATE', 'STRICT', 'NON_REFUNDABLE')),
  free_cancel_hours INT NOT NULL DEFAULT 48 CHECK (free_cancel_hours >= 0),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS room_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  bed_configuration TEXT NOT NULL,
  size_sqm INT NOT NULL CHECK (size_sqm > 0),
  max_adults SMALLINT NOT NULL CHECK (max_adults >= 1),
  max_children SMALLINT NOT NULL DEFAULT 1 CHECK (max_children >= 0),
  included_occupancy SMALLINT NOT NULL DEFAULT 2 CHECK (included_occupancy >= 1),
  base_nightly_rate NUMERIC(12, 2) NOT NULL CHECK (base_nightly_rate > 0),
  extra_adult_fee NUMERIC(10, 2) NOT NULL DEFAULT 35.00 CHECK (extra_adult_fee >= 0),
  extra_child_fee NUMERIC(10, 2) NOT NULL DEFAULT 15.00 CHECK (extra_child_fee >= 0),
  amenities TEXT[] NOT NULL DEFAULT '{}',
  image_url TEXT NOT NULL,
  default_total_rooms INT NOT NULL DEFAULT 6 CHECK (default_total_rooms >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (property_id, code)
);
CREATE INDEX IF NOT EXISTS idx_room_types_property ON room_types(property_id);

CREATE TABLE IF NOT EXISTS rate_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  cancellation_policy_id UUID NOT NULL REFERENCES cancellation_policies(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  meal_plan TEXT NOT NULL CHECK (meal_plan IN ('ROOM_ONLY', 'BREAKFAST_INCLUDED', 'HALF_BOARD')),
  rate_modifier NUMERIC(5, 3) NOT NULL DEFAULT 1.000 CHECK (rate_modifier > 0.3 AND rate_modifier <= 2.0),
  is_refundable BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rate_plans_room_type ON rate_plans(room_type_id);

CREATE TABLE IF NOT EXISTS room_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id UUID NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  inventory_date DATE NOT NULL,
  total_rooms INT NOT NULL CHECK (total_rooms >= 0),
  held_rooms INT NOT NULL DEFAULT 0 CHECK (held_rooms >= 0),
  booked_rooms INT NOT NULL DEFAULT 0 CHECK (booked_rooms >= 0),
  available_rooms INT GENERATED ALWAYS AS (total_rooms - held_rooms - booked_rooms) STORED CHECK (available_rooms >= 0),
  nightly_rate_override NUMERIC(12, 2) CHECK (nightly_rate_override IS NULL OR nightly_rate_override > 0),
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  version INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (room_type_id, inventory_date),
  CHECK (held_rooms + booked_rooms <= total_rooms)
);
CREATE INDEX IF NOT EXISTS idx_room_inventory_lookup ON room_inventory(room_type_id, inventory_date);
CREATE INDEX IF NOT EXISTS idx_room_inventory_avail ON room_inventory(inventory_date, available_rooms) WHERE is_closed = FALSE;

CREATE TABLE IF NOT EXISTS inventory_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  property_id UUID NOT NULL REFERENCES properties(id),
  room_type_id UUID NOT NULL REFERENCES room_types(id),
  rate_plan_id UUID NOT NULL REFERENCES rate_plans(id),
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  rooms_count INT NOT NULL CHECK (rooms_count BETWEEN 1 AND 20),
  adults INT NOT NULL CHECK (adults >= 1),
  children INT NOT NULL DEFAULT 0 CHECK (children >= 0),
  promo_code TEXT,
  currency TEXT NOT NULL,
  quoted_total NUMERIC(12, 2) NOT NULL CHECK (quoted_total >= 0),
  quoted_total_minor BIGINT NOT NULL CHECK (quoted_total_minor >= 0),
  quote_snapshot JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CONVERTED', 'EXPIRED', 'RELEASED')),
  expires_at TIMESTAMPTZ NOT NULL,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (check_out > check_in)
);
CREATE INDEX IF NOT EXISTS idx_inventory_holds_active_exp ON inventory_holds(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_inventory_holds_user ON inventory_holds(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference TEXT NOT NULL UNIQUE,
  access_token_hash TEXT NOT NULL,
  hold_id UUID UNIQUE REFERENCES inventory_holds(id),
  user_id UUID NOT NULL REFERENCES users(id),
  property_id UUID NOT NULL REFERENCES properties(id),
  room_type_id UUID NOT NULL REFERENCES room_types(id),
  rate_plan_id UUID NOT NULL REFERENCES rate_plans(id),
  cancellation_policy_id UUID NOT NULL REFERENCES cancellation_policies(id),
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  nights INT NOT NULL CHECK (nights >= 1),
  rooms_count INT NOT NULL CHECK (rooms_count >= 1),
  adults INT NOT NULL CHECK (adults >= 1),
  children INT NOT NULL DEFAULT 0 CHECK (children >= 0),
  currency TEXT NOT NULL,
  subtotal NUMERIC(12, 2) NOT NULL,
  discounts_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  taxes_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  city_fees_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL CHECK (grand_total >= 0),
  grand_total_minor BIGINT NOT NULL CHECK (grand_total_minor >= 0),
  pricing_snapshot JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'REFUNDED', 'PAYMENT_FAILED')),
  special_requests TEXT,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  cancellation_fee NUMERIC(12, 2),
  refund_amount NUMERIC(12, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (check_out > check_in)
);
CREATE INDEX IF NOT EXISTS idx_reservations_user ON reservations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_property ON reservations(property_id, check_in DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_ref ON reservations(booking_reference);

CREATE TABLE IF NOT EXISTS reservation_guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reservation_guests_res ON reservation_guests(reservation_id);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'tripsphere_sandbox',
  provider_intent_id TEXT NOT NULL UNIQUE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')),
  card_last4 TEXT,
  card_brand TEXT,
  failure_code TEXT,
  failure_message TEXT,
  reconciled_at TIMESTAMPTZ,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_reservation ON payments(reservation_id);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
  provider_refund_id TEXT NOT NULL UNIQUE,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id UUID,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INT NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  payload JSONB NOT NULL,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('PROCESSED', 'DUPLICATE_IGNORED', 'REJECTED', 'FAILED')),
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL', 'IN_APP')),
  event_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'SENT', 'FAILED')),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  request_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);

CREATE TABLE IF NOT EXISTS failed_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_name TEXT NOT NULL,
  job_name TEXT NOT NULL,
  job_id TEXT,
  payload JSONB NOT NULL,
  error_message TEXT NOT NULL,
  attempts INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'FAILED' CHECK (status IN ('FAILED', 'RETRIED', 'RESOLVED')),
  failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
