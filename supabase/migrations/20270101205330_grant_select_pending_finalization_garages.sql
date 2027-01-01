/*
# Grant SELECT on garages.pending_finalization

1. Plain-English summary
The garages table uses column-level SELECT grants for the anon and
authenticated roles. The new `pending_finalization` column (added when the
imported garages were activated as "Active (Pending)") was not included in
those grants, so every garage listing query selecting it failed with
"permission denied for table garages" (42501).

2. Security changes
- Grant SELECT on the single column `pending_finalization` of `public.garages`
  to `anon` and `authenticated`, matching the existing column grants.
- No row-level security changes: the table's existing policies still decide
  which garage rows are visible.

3. Notes
- Idempotent; safe to re-run.
*/

GRANT SELECT (pending_finalization) ON public.garages TO anon, authenticated;
