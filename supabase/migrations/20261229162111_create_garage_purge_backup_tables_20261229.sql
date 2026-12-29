/*
# Garage purge backup tables (2026-12-29)

1. Purpose
- Before removing all garages except TotalEnergies Route 62 and Shell Robertson,
  create empty staging tables that will hold copies of every row scheduled for deletion.
2. New Tables (copies of live table structures, no constraints so backups stay valid after deletion)
- `backup_garages_purge_20261229` (copy of `garages`)
- `backup_organizations_purge_20261229` (copy of `organizations`)
- `backup_organization_users_purge_20261229` (copy of `organization_users`)
- `backup_profiles_purge_20261229` (copy of `profiles`)
- `backup_fuel_transactions_purge_20261229` (copy of `fuel_transactions`)
- `backup_org_garage_accounts_purge_20261229` (copy of `organization_garage_accounts`)
- `backup_auth_users_purge_20261229` (minimal copy of sign-in identities: id, email, created_at)
3. Security
- RLS enabled on every backup table with NO policies: the app (anon/authenticated) is fully denied.
- No grants to anon/authenticated; only privileged/service access can read them.
*/

CREATE TABLE IF NOT EXISTS backup_garages_purge_20261229 (LIKE garages INCLUDING DEFAULTS INCLUDING GENERATED);
CREATE TABLE IF NOT EXISTS backup_organizations_purge_20261229 (LIKE organizations INCLUDING DEFAULTS INCLUDING GENERATED);
CREATE TABLE IF NOT EXISTS backup_organization_users_purge_20261229 (LIKE organization_users INCLUDING DEFAULTS INCLUDING GENERATED);
CREATE TABLE IF NOT EXISTS backup_profiles_purge_20261229 (LIKE profiles INCLUDING DEFAULTS INCLUDING GENERATED);
CREATE TABLE IF NOT EXISTS backup_fuel_transactions_purge_20261229 (LIKE fuel_transactions INCLUDING DEFAULTS INCLUDING GENERATED);
CREATE TABLE IF NOT EXISTS backup_org_garage_accounts_purge_20261229 (LIKE organization_garage_accounts INCLUDING DEFAULTS INCLUDING GENERATED);

CREATE TABLE IF NOT EXISTS backup_auth_users_purge_20261229 (
  id uuid PRIMARY KEY,
  email text,
  created_at timestamptz
);

ALTER TABLE backup_garages_purge_20261229 ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_organizations_purge_20261229 ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_organization_users_purge_20261229 ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_profiles_purge_20261229 ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_fuel_transactions_purge_20261229 ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_org_garage_accounts_purge_20261229 ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_auth_users_purge_20261229 ENABLE ROW LEVEL SECURITY;
