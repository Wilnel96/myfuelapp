// Shared display + behavior rules for garage activation status.
// Garages awaiting profile finalization by the dealer are active for refueling
// but card-payment only: no local (account) refueling is allowed until the
// dealer finalizes and the flag is cleared.

export interface GarageStatusFields {
  status?: string | null;
  pending_finalization?: boolean | null;
}

export function isGarageActive(garage: GarageStatusFields): boolean {
  return garage.status === 'active';
}

export function isPendingFinalization(garage: GarageStatusFields): boolean {
  return garage.status === 'active' && garage.pending_finalization === true;
}

export function garageStatusLabel(garage: GarageStatusFields): string {
  if (isPendingFinalization(garage)) return 'Active (Pending)';
  if (garage.status === 'active') return 'Active';
  if (garage.status === 'suspended') return 'Suspended';
  return 'Inactive';
}

// Badge color classes for the label, keyed by the label itself.
export function garageStatusBadgeClass(label: string): string {
  switch (label) {
    case 'Active':
      return 'bg-green-100 text-green-800';
    case 'Active (Pending)':
      return 'bg-amber-100 text-amber-800';
    case 'Suspended':
      return 'bg-red-100 text-red-800';
    default:
      return 'bg-gray-100 text-gray-800';
  }
}

// Card-only garages may not host local (account) payments: drivers must pay
// by credit/debit card until the garage is finalized.
export function garageIsCardOnly(garage: {
  pending_finalization?: boolean | null;
  garage_capabilities?: string[] | null;
}): boolean {
  if (garage.pending_finalization) return true;
  const caps = garage.garage_capabilities || [];
  return caps.includes('card_only') && !caps.includes('external_local_accounts');
}
