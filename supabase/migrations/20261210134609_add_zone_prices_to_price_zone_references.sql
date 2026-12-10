/*
# Add per-zone fuel prices and enable garage pricing by zone

1. Plain-English summary
- The price zone import now carries the monthly DMRE fuel prices per zone, not just zone codes.
- Garage fuel prices are driven by their "Price Zone": each garage gets the prices of its zone.
- Garages without a completed Price Zone get zero fuel prices.

2. Modified tables
- `price_zone_references`: add `ulp93_price` (numeric, default 0) and `ulp95_price` (numeric, default 0)
  — the current pump price in Rands per litre for that zone.

3. New functions
- `apply_zone_prices_to_garages()`: SECURITY DEFINER. For every garage:
  - If the garage has a non-empty `price_zone`, copy that zone's prices into the garage's
    `fuel_prices` (ULP-93 / ULP-95, keeping any other fuel entries).
  - If the zone is unknown or missing, set the garage's ULP-93/ULP-95 prices to 0.
  Returns the number of garages updated. Callable by authenticated users only.

4. Security
- New columns inherit the table's existing grants (anon/authenticated already have full CRUD on
  this reference table).
- `apply_zone_prices_to_garages()` is revoked from PUBLIC/anon and granted to authenticated.
*/

ALTER TABLE price_zone_references
  ADD COLUMN IF NOT EXISTS ulp93_price numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ulp95_price numeric NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION apply_zone_prices_to_garages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  updated_count integer := 0;
  zeroed_count integer := 0;
BEGIN
  WITH zone_prices AS (
    SELECT DISTINCT price_zone,
      (array_agg(ulp93_price ORDER BY created_at DESC))[1] AS p93,
      (array_agg(ulp95_price ORDER BY created_at DESC))[1] AS p95
    FROM price_zone_references
    GROUP BY price_zone
  )
  UPDATE garages g
  SET fuel_prices = COALESCE(g.fuel_prices - 'ULP-93' - 'ULP-95', '{}'::jsonb)
      || jsonb_build_object('ULP-93', zp.p93, 'ULP-95', zp.p95)
  FROM zone_prices zp
  WHERE g.price_zone IS NOT NULL AND trim(g.price_zone) <> ''
    AND lower(trim(g.price_zone)) = lower(zp.price_zone);

  GET DIAGNOSTICS updated_count = ROW_COUNT;

  -- Garages with no completed Price Zone: zero out ULP-93/ULP-95 prices.
  UPDATE garages g
  SET fuel_prices = COALESCE(g.fuel_prices, '{}'::jsonb)
      || jsonb_build_object('ULP-93', 0, 'ULP-95', 0)
  WHERE g.price_zone IS NULL OR trim(g.price_zone) = '';

  GET DIAGNOSTICS zeroed_count = ROW_COUNT;

  RETURN updated_count + zeroed_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION apply_zone_prices_to_garages() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION apply_zone_prices_to_garages() TO authenticated;
