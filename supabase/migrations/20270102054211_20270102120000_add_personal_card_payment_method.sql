/*
# Add personal_card payment method for non-account garages

1. Summary
   Drivers refueling at garages where their organization has NO active garage
   account (including all "Active (Pending)" card-only garages) currently have
   only one recorded option: the organization's payment card. This migration
   adds a third payment method, `personal_card`, so a driver can record that
   they paid with their own card or cash at a non-account garage. Existing
   methods (`card`, `local_account`) are unchanged.

2. Modified Tables
   - `fuel_transactions`
     - `payment_method` check constraint expanded from
       `['eft_batch', 'nfc_instant', 'card', 'local_account']`
       to also allow `'personal_card'`.

3. Security
   - No RLS, grant, or policy changes. The constraint change does not alter
     row visibility or write access.

4. Notes
   - Idempotent: drops the existing check constraint before re-adding it.
   - No data migration: existing rows keep their current payment_method.
*/
ALTER TABLE fuel_transactions
  DROP CONSTRAINT IF EXISTS fuel_transactions_payment_method_check;

ALTER TABLE fuel_transactions
  ADD CONSTRAINT fuel_transactions_payment_method_check
  CHECK (payment_method = ANY (ARRAY['eft_batch', 'nfc_instant', 'card', 'local_account', 'personal_card']));