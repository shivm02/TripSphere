CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['users', 'properties', 'room_types', 'room_inventory', 'inventory_holds', 'reservations', 'payments']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON %I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

CREATE OR REPLACE VIEW v_property_summary AS
SELECT
  p.id, p.slug, p.name, p.tagline, p.city, p.country, p.neighborhood,
  p.property_type, p.star_rating, p.guest_rating, p.review_count, p.currency,
  p.latitude, p.longitude, p.amenities, p.hero_image_url, p.featured_score,
  COALESCE(MIN(rt.base_nightly_rate), 0) AS starting_nightly_rate,
  COUNT(DISTINCT rt.id) AS room_type_count
FROM properties p
LEFT JOIN room_types rt ON rt.property_id = p.id
WHERE p.is_published = TRUE
GROUP BY p.id;
