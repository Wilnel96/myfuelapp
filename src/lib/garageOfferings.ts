export interface LoyaltyProgram {
  name: string;
  info_link?: string;
  description?: string;
}

export interface CountedList {
  count?: number;
  items?: string[];
}

export interface GarageOfferings {
  // Food & Beverages
  convenience_shop?: boolean;
  branded_convenience_store?: { enabled: boolean; name: string };
  takeaways?: boolean;
  branded_takeaways?: { enabled: boolean; name: string };
  bakery?: boolean;
  coffee_bean_to_cup?: boolean;
  specialty_offerings?: CountedList;

  // Toilet Facilities
  free_toilets?: boolean;
  disability_facilities?: boolean;
  baby_change_facilities?: boolean;

  // Other Facilities
  atm?: boolean;
  carwash?: boolean;
  lpg_gas_exchange?: boolean;
  paraffin?: boolean;
  other_facilities?: CountedList;

  // Loyalty
  loyalty_programs?: LoyaltyProgram[];

  // Legacy fields (read for display only; garages saved before the grouped layout)
  specialty_offering?: { enabled: boolean; name: string };
  loyalty_program?: { enabled: boolean; name: string };
  lpg_gas?: boolean;
  other?: { enabled: boolean; name: string };
}

export interface OfferingRow {
  label: string;
  detail?: string;
  link?: string;
}

export interface OfferingGroup {
  heading: string;
  rows: OfferingRow[];
}

export const safeLink = (url?: string): string | undefined => {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const countedListRows = (list?: CountedList): OfferingRow[] => {
  if (!list) return [];
  const items = (list.items || []).map(i => i.trim()).filter(Boolean);
  if (items.length > 0) return items.map(item => ({ label: item }));
  if (list.count && list.count > 0) {
    return [{ label: `${list.count} listed offering${list.count !== 1 ? 's' : ''}` }];
  }
  return [];
};

export function getOfferingGroups(o?: GarageOfferings): OfferingGroup[] {
  if (!o) return [];

  const food: OfferingRow[] = [];
  if (o.convenience_shop) food.push({ label: 'Convenience Shop' });
  if (o.branded_convenience_store?.enabled) {
    food.push({ label: 'Branded Convenience Store', detail: o.branded_convenience_store.name });
  }
  if (o.takeaways) food.push({ label: 'Takeaways' });
  if (o.branded_takeaways?.enabled) {
    food.push({ label: 'Branded Takeaways', detail: o.branded_takeaways.name });
  }
  if (o.bakery) food.push({ label: 'Bakery' });
  if (o.coffee_bean_to_cup) food.push({ label: 'Coffee Bean to Cup' });

  const specialty: OfferingRow[] = [...countedListRows(o.specialty_offerings)];
  if (o.specialty_offering?.enabled && o.specialty_offering.name) {
    specialty.push({ label: o.specialty_offering.name });
  }

  const toilets: OfferingRow[] = [];
  if (o.free_toilets) toilets.push({ label: 'Free Toilets' });
  if (o.disability_facilities) toilets.push({ label: 'Disability Facilities' });
  if (o.baby_change_facilities) toilets.push({ label: 'Baby Change Facilities' });

  const facilities: OfferingRow[] = [];
  if (o.atm) facilities.push({ label: 'ATM' });
  if (o.carwash) facilities.push({ label: 'Carwash' });
  if (o.lpg_gas_exchange || o.lpg_gas) facilities.push({ label: 'LPG Gas Exchange' });
  if (o.paraffin) facilities.push({ label: 'Paraffin' });
  facilities.push(...countedListRows(o.other_facilities));
  if (o.other?.enabled && o.other.name) {
    facilities.push({ label: o.other.name });
  }

  const loyalty: OfferingRow[] = (o.loyalty_programs || [])
    .filter(p => p.name && p.name.trim() !== '')
    .map(p => ({
      label: p.name.trim(),
      detail: p.description?.trim() || undefined,
      link: safeLink(p.info_link)
    }));
  if (o.loyalty_program?.enabled && o.loyalty_program.name) {
    loyalty.push({ label: o.loyalty_program.name });
  }

  return [
    { heading: 'Food & Beverages', rows: food },
    { heading: 'Specialty Offerings', rows: specialty },
    { heading: 'Toilet Facilities', rows: toilets },
    { heading: 'Other Facilities', rows: facilities },
    { heading: 'Loyalty', rows: loyalty }
  ].filter(group => group.rows.length > 0);
}

export function hasOfferings(o?: GarageOfferings): boolean {
  return getOfferingGroups(o).length > 0;
}

export function offeringIsActive(o: GarageOfferings | undefined, key: string): boolean {
  if (!o || !key) return false;
  const value = (o as Record<string, unknown>)[key];
  if (value === true) return true;
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (typeof v.enabled === 'boolean') return v.enabled;
    const count = typeof v.count === 'number' ? v.count : 0;
    const items = Array.isArray(v.items) ? v.items.length : 0;
    return count > 0 || items > 0;
  }
  return false;
}

export function searchOfferings(o: GarageOfferings | undefined, term: string): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return false;
  return getOfferingGroups(o).some(group =>
    group.rows.some(row =>
      row.label.toLowerCase().includes(t) ||
      (row.detail || '').toLowerCase().includes(t)
    )
  );
}
