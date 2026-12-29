/*
# Add Magisterial District to garages

1. Purpose
- Adds a `magisterial_district` text column to the `garages` table so each garage
  can record its magisterial district (e.g. "Worcester", "Bellville"), matching the
  magisterial district values already present in `price_zone_references`.
2. Modified Tables
- `garages`: new nullable column `magisterial_district` (text, no default).
3. Security
- Readable only by the same roles that may read garages today; no policy changes.
- Column-level grants mirror the existing address fields: SELECT for anon and
  authenticated (address fields are readable), UPDATE for the roles that may
  update garages.
*/

ALTER TABLE garages ADD COLUMN IF NOT EXISTS magisterial_district text;

GRANT SELECT (magisterial_district) ON garages TO anon, authenticated;
GRANT UPDATE (magisterial_district) ON garages TO authenticated, service_role;
GRANT INSERT (magisterial_district) ON garages TO authenticated, service_role;
