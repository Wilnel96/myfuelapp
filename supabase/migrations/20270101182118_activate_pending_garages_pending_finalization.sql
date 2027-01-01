/*
# Activate imported garages as "Active (Pending Finalization)"

1. Plain-English summary
Imported garages (Sasol, Engen, Astron, TotalEnergies, OSM imports) sat in
status 'pending' for months while each garage dealer finalizes their profile.
During that time drivers could not refuel at them. This change activates ALL
pending garages immediately so drivers can refuel, while keeping a flag that
says the garage's profile is still awaiting finalization by the garage dealer.
Garages that are pending finalization may NOT offer refueling on account:
drivers can only pay by credit/debit card there. The admin can clear the flag
once the dealer has completed setup.

2. Modified tables
- `garages`:
  - NEW COLUMN `pending_finalization boolean NOT NULL DEFAULT false`
    - true = garage profile still being finalized by the garage dealer.
    - Active-but-pending garages display as "Active (Pending)".
  - Data update: every garage with status 'pending' becomes status 'active'
    with pending_finalization = true.
  - Data update: every garage that is pending finalization gets
    garage_capabilities forced to include 'card_only' and loses
    'external_local_accounts' and 'manages_own_clients' so no local accounts
    can be hosted while finalization is outstanding.

3. Security
- RLS state is unchanged; the new column inherits the table's existing
  policies. No new grants are required (anon/authenticated already have the
  SELECT/UPDATE privileges on the table's columns).

4. Notes
- Fully idempotent: safe to re-run.
- The 2 garages that were already 'active' are NOT flagged; they keep their
  current status. Only rows that were 'pending' at the time of the migration
  get the flag.
*/

ALTER TABLE garages ADD COLUMN IF NOT EXISTS pending_finalization boolean NOT NULL DEFAULT false;

UPDATE garages
SET status = 'active',
    pending_finalization = true
WHERE status = 'pending';

UPDATE garages
SET garage_capabilities = (
  SELECT array_agg(DISTINCT cap)
  FROM unnest(
    garage_capabilities
    || ARRAY['card_only']::text[]
  ) AS cap
  WHERE cap NOT IN ('external_local_accounts', 'manages_own_clients')
)
WHERE pending_finalization = true
  AND (garage_capabilities IS NOT NULL);
