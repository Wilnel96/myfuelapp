import { supabase } from './supabase';
import { GARAGE_COLUMNS } from './garageColumns';
import { cache } from './cache';

interface CachedQueryOptions {
  ttl?: number;
  forceRefresh?: boolean;
}

export async function getCachedOrganizations(userId: string, options: CachedQueryOptions = {}) {
  const cacheKey = `organizations:${userId}`;

  if (!options.forceRefresh && cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('organization_id, organizations(is_management_org, organization_type)')
    .eq('id', userId)
    .maybeSingle();

  if (!profile) return null;

  let organizations = [];

  // Check if user is in a management organization
  const isManagementUser = profile.organizations &&
    typeof profile.organizations === 'object' &&
    'is_management_org' in profile.organizations &&
    (profile.organizations as any).is_management_org === true;

  if (isManagementUser) {
    // Management users see ALL client organizations (no parent_org_id link needed)
    const { data } = await supabase
      .from('organizations')
      .select('id, name, is_management_org, organization_type')
      .eq('organization_type', 'client')
      .order('name');

    organizations = data || [];
  } else {
    // Client users only see their own organization
    const { data: ownOrg } = await supabase
      .from('organizations')
      .select('id, name, is_management_org, organization_type')
      .eq('id', profile.organization_id)
      .maybeSingle();

    organizations = ownOrg ? [ownOrg] : [];
  }

  cache.set(cacheKey, organizations, options.ttl || 10 * 60 * 1000);
  return organizations;
}

// The Data API returns at most 1000 rows per request, so garage listings page
// through the table until fewer than a full page comes back.
const GARAGE_PAGE_SIZE = 1000;

type GarageQuery = ReturnType<typeof supabase.from> & any;

export async function fetchAllGarages(
  select: string,
  applyFilters?: (query: GarageQuery) => GarageQuery
) {
  const all: any[] = [];
  let from = 0;

  for (;;) {
    let query = supabase.from('garages').select(select) as GarageQuery;
    if (applyFilters) query = applyFilters(query);

    const { data, error } = await query
      .order('name')
      .range(from, from + GARAGE_PAGE_SIZE - 1);

    if (error) throw error;

    const rows = data || [];
    all.push(...rows);
    if (rows.length < GARAGE_PAGE_SIZE) return all;
    from += GARAGE_PAGE_SIZE;
  }
}

export async function getCachedGarages(options: CachedQueryOptions = {}) {
  const cacheKey = 'garages:active';

  if (!options.forceRefresh && cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  const data = await fetchAllGarages(GARAGE_COLUMNS);

  cache.set(cacheKey, data, options.ttl || 15 * 60 * 1000);
  return data;
}

export async function getCachedVehicle(vehicleId: string, options: CachedQueryOptions = {}) {
  const cacheKey = `vehicle:${vehicleId}`;

  if (!options.forceRefresh && cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  const { data } = await supabase
    .from('vehicles')
    .select('*')
    .eq('id', vehicleId)
    .maybeSingle();

  if (data) {
    cache.set(cacheKey, data, options.ttl || 5 * 60 * 1000);
  }

  return data;
}

export async function getCachedDriver(driverId: string, options: CachedQueryOptions = {}) {
  const cacheKey = `driver:${driverId}`;

  if (!options.forceRefresh && cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  const { data } = await supabase
    .from('drivers')
    .select('*')
    .eq('id', driverId)
    .maybeSingle();

  if (data) {
    cache.set(cacheKey, data, options.ttl || 5 * 60 * 1000);
  }

  return data;
}

export function invalidateVehicleCache(vehicleId?: string) {
  if (vehicleId) {
    cache.invalidate(`vehicle:${vehicleId}`);
  }
  cache.invalidatePattern('^vehicles:');
}

export function invalidateDriverCache(driverId?: string) {
  if (driverId) {
    cache.invalidate(`driver:${driverId}`);
  }
  cache.invalidatePattern('^drivers:');
}

export function invalidateOrganizationCache(userId?: string) {
  if (userId) {
    cache.invalidate(`organizations:${userId}`);
  }
  cache.invalidatePattern('^organizations:');
}

export function invalidateGarageCache() {
  cache.invalidatePattern('^garages:');
}
