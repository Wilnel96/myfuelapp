/*
# Dedicated per-zone fuel price table

1. Plain-English summary
- The price zone import no longer needs Town / Magisterial District / Province columns.
- It now imports exactly three columns: Price Zone, ULP-93 price and ULP-95 price (cents per litre).
- Prices live in a new table keyed only by zone, so the same CSV can be re-imported monthly.

2. New tables
- `zone_fuel_prices`
  - `price_zone` (text, primary key) — the DMRE zone code, e.g. "01A", "69C".
  - `ulp93_price` (numeric, not null, default 0) — ULP-93 pump price in Rands per litre.
  - `ulp95_price` (numeric, not null, default 0) — ULP-95 pump price in Rands per litre.
  - `updated_at` (timestamptz) — set automatically on every import.

3. Modified functions
- `apply_zone_prices_to_garages()` now reads zone prices from `zone_fuel_prices` instead of
  `price_zone_references`. Behaviour unchanged: garages with a matching Price Zone get that
  zone's ULP-93/ULP-95 prices; garages without a completed Price Zone get zero prices.

4. Security
- RLS enabled on `zone_fuel_prices`. The data is public reference information (official DMRE
  zone prices), so SELECT is open to anon + authenticated; writes are limited to the back-office
  import (authenticated) — anon has no write policy.
- Grants: SELECT to anon + authenticated; INSERT/UPDATE to authenticated; service_role full.
*/

CREATE TABLE IF NOT EXISTS zone_fuel_prices (
  price_zone text PRIMARY KEY,
  ulp93_price numeric NOT NULL DEFAULT 0,
  ulp95_price numeric NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE zone_fuel_prices ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON zone_fuel_prices TO anon, authenticated;
GRANT INSERT, UPDATE ON zone_fuel_prices TO authenticated;
GRANT ALL ON zone_fuel_prices TO service_role;

DROP POLICY IF EXISTS "zone_fuel_prices_select_public" ON zone_fuel_prices;
CREATE POLICY "zone_fuel_prices_select_public"
ON zone_fuel_prices FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "zone_fuel_prices_write_authenticated" ON zone_fuel_prices;
CREATE POLICY "zone_fuel_prices_write_authenticated"
ON zone_fuel_prices FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "zone_fuel_prices_update_authenticated" ON zone_fuel_prices;
CREATE POLICY "zone_fuel_prices_update_authenticated"
ON zone_fuel_prices FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);

CREATE OR REPLACE FUNCTION apply_zone_prices_to_garages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  updated_count integer := 0;
  zeroed_count integer := 0;
BEGIN
  UPDATE garages g
  SET fuel_prices = COALESCE(g.fuel_prices - 'ULP-93' - 'ULP-95', '{}'::jsonb)
      || jsonb_build_object('ULP-93', zp.ulp93_price, 'ULP-95', zp.ulp95_price)
  FROM zone_fuel_prices zp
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
