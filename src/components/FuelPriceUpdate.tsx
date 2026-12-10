import { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle, AlertCircle, MapPin, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getFuelTypeDisplayName } from '../lib/fuelTypes';

interface ZonePriceRow {
  price_zone: string;
  ulp93_price: number;
  ulp95_price: number;
  garage_count: number;
}

interface GarageRow {
  id: string;
  name: string;
  price_zone: string | null;
}

export default function FuelPriceUpdate() {
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [zones, setZones] = useState<ZonePriceRow[]>([]);
  const [garagesWithoutZone, setGaragesWithoutZone] = useState<GarageRow[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ garages: number; at: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError('');

    const [zonesRes, garagesRes] = await Promise.all([
      supabase
        .from('price_zone_references')
        .select('price_zone, ulp93_price, ulp95_price'),
      supabase
        .from('garages')
        .select('id, name, price_zone'),
    ]);

    if (zonesRes.error) {
      setError('Could not load the imported zone prices. Import the price zone data first.');
      setLoading(false);
      return;
    }
    if (garagesRes.error) {
      setError('Could not load the garages.');
      setLoading(false);
      return;
    }

    const garageRows = (garagesRes.data || []) as GarageRow[];

    // Latest price per zone (a zone can appear on multiple town rows).
    const latest = new Map<string, { p93: number; p95: number }>();
    for (const z of (zonesRes.data || []) as Omit<ZonePriceRow, 'garage_count'>[]) {
      const key = z.price_zone?.trim().toLowerCase();
      if (!key) continue;
      latest.set(key, { p93: Number(z.ulp93_price) || 0, p95: Number(z.ulp95_price) || 0 });
    }

    // Count garages per zone; garages whose zone has no imported prices count as zero-priced.
    const counts = new Map<string, number>();
    const noZone: GarageRow[] = [];
    for (const g of garageRows) {
      const key = g.price_zone?.trim().toLowerCase() || '';
      if (!key) { noZone.push(g); continue; }
      counts.set(key, (counts.get(key) || 0) + 1);
    }

    const zoneRows: ZonePriceRow[] = [...latest.entries()].map(([key, p]) => ({
      price_zone: key.toUpperCase(),
      ulp93_price: p.p93,
      ulp95_price: p.p95,
      garage_count: counts.get(key) || 0,
    })).sort((a, b) => a.price_zone.localeCompare(b.price_zone));

    setZones(zoneRows);
    setGaragesWithoutZone(noZone);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const handleApply = async () => {
    const zoneCount = zones.length;
    const zeroCount = garagesWithoutZone.length;
    const msg = zeroCount > 0
      ? `Apply zone prices to all garages?\n\n• Garages with a completed Price Zone get their zone's prices (${zoneCount} zones imported).\n• ${zeroCount} garage${zeroCount !== 1 ? 's' : ''} without a Price Zone will have fuel prices set to ZERO.`
      : `Apply the imported zone prices to all garages?`;
    if (!window.confirm(msg)) return;

    setApplying(true);
    setError('');
    setResult(null);

    const { data, error: rpcErr } = await supabase.rpc('apply_zone_prices_to_garages');
    if (rpcErr) {
      setError(rpcErr.message || 'Could not apply zone prices to garages.');
      setApplying(false);
      return;
    }

    setResult({ garages: Number(data) || 0, at: new Date().toLocaleString() });
    setApplying(false);
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <MapPin className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-blue-800">
            <p className="font-semibold mb-1">Monthly Fuel Price Update by Zone</p>
            <p>
              Import the DMRE zone prices in Back Office &rarr; Price Zone Data Import (with ULP-93 and
              ULP-95 prices per zone). Every garage is then priced from its "Price Zone" — garages
              without a completed Price Zone get zero prices until a zone is set.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}

      {result && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-start gap-3">
          <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
          <p className="text-sm text-green-800">
            Zone prices applied to {result.garages} garage{result.garages !== 1 ? 's' : ''} at {result.at}.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              {zones.length} zone{zones.length !== 1 ? 's' : ''} imported
              {garagesWithoutZone.length > 0 && (
                <> · <span className="text-amber-700 font-medium">{garagesWithoutZone.length} garage{garagesWithoutZone.length !== 1 ? 's' : ''} without a Price Zone</span></>
              )}
            </p>
            <div className="flex gap-2">
              <button
                onClick={loadData}
                className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50"
              >
                <RefreshCw className="w-4 h-4" />
                Refresh
              </button>
              <button
                onClick={handleApply}
                disabled={applying}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw className={`w-4 h-4 ${applying ? 'animate-spin' : ''}`} />
                {applying ? 'Applying...' : 'Apply Zone Prices to All Garages'}
              </button>
            </div>
          </div>

          {zones.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-sm text-amber-800">
              No zone prices imported yet. Use "Price Zone Data Import" in the Back Office to import the
              DMRE zone schedule with the ULP-93 and ULP-95 prices per zone.
            </div>
          ) : (
            <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Price Zone</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{getFuelTypeDisplayName('ULP-93')} (R/L)</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{getFuelTypeDisplayName('ULP-95')} (R/L)</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Garages in Zone</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {zones.map((z) => (
                    <tr key={z.price_zone}>
                      <td className="px-6 py-3 whitespace-nowrap text-sm font-mono font-semibold text-blue-700">{z.price_zone}</td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-900">R{z.ulp93_price.toFixed(2)}</td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-900">R{z.ulp95_price.toFixed(2)}</td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-600">{z.garage_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {garagesWithoutZone.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-amber-800">
                  <p className="font-semibold mb-1">Garages without a completed Price Zone</p>
                  <p className="mb-2">These garages will have zero fuel prices until their Price Zone is set on their information section:</p>
                  <p className="text-xs">
                    {garagesWithoutZone.slice(0, 25).map(g => g.name).join(', ')}
                    {garagesWithoutZone.length > 25 && ` and ${garagesWithoutZone.length - 25} more`}
                  </p>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
