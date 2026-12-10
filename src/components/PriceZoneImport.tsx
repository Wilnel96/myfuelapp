import { useState, useRef, useEffect } from 'react';
import { Upload, Download, Trash2, CheckCircle, AlertCircle, ArrowLeft, MapPin, FileText } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface ZoneRow {
  price_zone: string;
  ulp93_price: number;
  ulp95_price: number;
}

interface ParseResult {
  rows: ZoneRow[];
  errors: string[];
}

const ZONE_COL = ['price zone', 'price_zone', 'zone', 'dmre zone', 'dmre zone code', 'zone code'];
const P93_COL = ['ulp93', 'ulp93_price', 'ulp 93', '93', 'ulp-93', 'ulp93 (c/l)', 'ulp93 (cents/l)'];
const P95_COL = ['ulp95', 'ulp95_price', 'ulp 95', '95', 'ulp-95', 'ulp95 (c/l)', 'ulp95 (cents/l)'];

function parseCSV(text: string): ParseResult {
  const lines = text.trim().split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return { rows: [], errors: ['CSV must have a header row and at least one data row.'] };

  const header = lines[0].split(',').map(h => h.replace(/^["']|["']$/g, '').trim().toLowerCase());
  const errors: string[] = [];
  const rows: ZoneRow[] = [];

  const colIdx = (names: string[]) => names.map(n => header.indexOf(n)).find(i => i >= 0) ?? -1;
  const zoneCol = colIdx(ZONE_COL);
  const p93Col = colIdx(P93_COL);
  const p95Col = colIdx(P95_COL);

  if (zoneCol < 0) errors.push('Missing column: price_zone (or "zone", "zone code")');
  if (p93Col < 0) errors.push('Missing column: ulp93 (zone ULP-93 price in cents/litre)');
  if (p95Col < 0) errors.push('Missing column: ulp95 (zone ULP-95 price in cents/litre)');

  if (errors.length) return { rows, errors };

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.replace(/^["']|["']$/g, '').trim());
    const zone = cols[zoneCol] ?? '';
    if (!zone) continue;

    // Prices are entered in cents per litre; convert to Rands.
    const p93cents = parseFloat((cols[p93Col] ?? '').replace(/[^0-9.]/g, ''));
    const p95cents = parseFloat((cols[p95Col] ?? '').replace(/[^0-9.]/g, ''));
    if (isNaN(p93cents) || isNaN(p95cents)) {
      errors.push(`Row ${i + 1}: missing or invalid ULP-93/ULP-95 price`);
      continue;
    }
    rows.push({ price_zone: zone, ulp93_price: p93cents / 100, ulp95_price: p95cents / 100 });
  }

  return { rows, errors };
}

interface Props {
  onBack: () => void;
}

export default function PriceZoneImport({ onBack }: Props) {
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<ZoneRow[] | null>(null);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<number | null>(null);
  const [garagesUpdated, setGaragesUpdated] = useState<number | null>(null);
  const [importError, setImportError] = useState('');
  const [currentCount, setCurrentCount] = useState<number | null>(null);
  const [loadingCount, setLoadingCount] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadCount = async () => {
    setLoadingCount(true);
    const { count } = await supabase.from('zone_fuel_prices').select('*', { count: 'exact', head: true });
    setCurrentCount(count ?? 0);
    setLoadingCount(false);
  };

  useEffect(() => { loadCount(); }, []);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = e => {
      const text = e.target?.result as string;
      setCsvText(text);
      handleParse(text);
    };
    reader.readAsText(file);
  };

  const handleParse = (text: string) => {
    const result = parseCSV(text);
    setParseErrors(result.errors);
    setPreview(result.errors.length === 0 ? result.rows : null);
    setImported(null);
    setImportError('');
  };

  const handleImport = async () => {
    if (!preview || preview.length === 0) return;
    setImporting(true);
    setImportError('');

    const batchSize = 500;
    let totalSaved = 0;
    try {
      for (let i = 0; i < preview.length; i += batchSize) {
        const batch = preview.slice(i, i + batchSize);
        const { error } = await supabase
          .from('zone_fuel_prices')
          .upsert(batch, { onConflict: 'price_zone' });
        if (error) throw error;
        totalSaved += batch.length;
      }

      // Push the imported zone prices onto every garage (zero when no zone).
      const { data: garagesUpdated, error: applyErr } = await supabase.rpc('apply_zone_prices_to_garages');
      if (applyErr) throw applyErr;

      setImported(totalSaved);
      setGaragesUpdated(Number(garagesUpdated) || 0);
      setPreview(null);
      setCsvText('');
      loadCount();
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Delete ALL existing zone price records? This cannot be undone.')) return;
    const { error } = await supabase.from('zone_fuel_prices').delete().neq('price_zone', '');
    if (!error) { setCurrentCount(0); setImported(null); }
  };

  const downloadTemplate = () => {
    const csv = 'price_zone,ulp93,ulp95\n01A,2195,2330\n05A,2150,2230\n69C,2180,2260\n';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zone_prices_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-blue-600 hover:text-blue-700 font-medium text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Back Office
        </button>
      </div>

      <div>
        <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
          <MapPin className="w-5 h-5 text-blue-600" />
          Zone Price Import
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Upload a CSV with the price per zone: Price Zone, ULP-93 and ULP-95 (in cents per litre).
          After import, every garage is priced from its "Price Zone" — garages without a completed
          Price Zone get zero prices.
        </p>
      </div>

      {/* Current status */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <FileText className="w-4 h-4" />
          {loadingCount ? 'Loading...' : `${currentCount ?? 0} zone price records currently in database`}
        </div>
        {(currentCount ?? 0) > 0 && (
          <button
            onClick={handleClearAll}
            className="flex items-center gap-1 text-xs text-red-500 hover:text-red-600 font-medium"
          >
            <Trash2 className="w-3 h-3" />
            Clear all
          </button>
        )}
      </div>

      {/* Download template */}
      <div>
        <button
          onClick={downloadTemplate}
          className="flex items-center gap-2 border border-gray-200 rounded-lg px-4 py-3 text-sm text-gray-700 hover:bg-gray-50"
        >
          <Download className="w-4 h-4 text-gray-400" />
          <div className="text-left">
            <div className="font-medium">Download CSV template</div>
            <div className="text-xs text-gray-500">Template with the correct column headers</div>
          </div>
        </button>
      </div>

      {/* CSV input section */}
      <div className="border border-dashed border-gray-300 rounded-lg p-4 space-y-3">
        <p className="text-sm font-medium text-gray-700">Step 1 — Provide your CSV data</p>
        <p className="text-xs text-gray-500">
          Required columns: <code className="bg-gray-100 px-1 rounded">price_zone</code>,{' '}
          <code className="bg-gray-100 px-1 rounded">ulp93</code>,{' '}
          <code className="bg-gray-100 px-1 rounded">ulp95</code> — prices in cents per litre
          (e.g. 2195 for R21.95).
        </p>

        {/* File upload */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-2 bg-white border border-gray-300 rounded-lg px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <Upload className="w-4 h-4" />
            Upload CSV file
          </button>
          <span className="text-xs text-gray-400">— or paste CSV text below —</span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
        </div>

        <textarea
          value={csvText}
          onChange={e => setCsvText(e.target.value)}
          placeholder={'price_zone,ulp93,ulp95\n01A,2195,2330\n05A,2150,2230'}
          rows={8}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
        />

        {parseErrors.length > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1">
            {parseErrors.map((e, i) => (
              <div key={i} className="flex items-start gap-2 text-sm text-red-700">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                {e}
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => handleParse(csvText)}
          disabled={!csvText.trim()}
          className="bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Parse and preview
        </button>
      </div>

      {/* Preview */}
      {preview && preview.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-gray-700">
              Step 2 — Preview ({preview.length} zones ready to import)
            </p>
            <button
              onClick={handleImport}
              disabled={importing}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {importing ? 'Importing...' : `Import ${preview.length} zones`}
            </button>
          </div>
          <div className="border border-gray-200 rounded-lg overflow-hidden max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-gray-600 border-b">Price Zone</th>
                  <th className="text-right px-3 py-2 font-semibold text-gray-600 border-b">ULP-93 (c/L)</th>
                  <th className="text-right px-3 py-2 font-semibold text-gray-600 border-b">ULP-95 (c/L)</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 200).map((r, i) => (
                  <tr key={i} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="px-3 py-1.5 font-mono font-semibold text-blue-700">{r.price_zone}</td>
                    <td className="px-3 py-1.5 text-right">{(r.ulp93_price * 100).toFixed(0)}</td>
                    <td className="px-3 py-1.5 text-right">{(r.ulp95_price * 100).toFixed(0)}</td>
                  </tr>
                ))}
                {preview.length > 200 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-2 text-center text-xs text-gray-500">
                      ... and {preview.length - 200} more rows
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {importError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              {importError}
            </div>
          )}
        </div>
      )}

      {/* Success */}
      {imported !== null && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-center gap-3">
          <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
          <div>
            <p className="font-medium text-green-800">Import successful</p>
            <p className="text-sm text-green-700">
              {imported} zone price records saved. {garagesUpdated ?? 0} garage
              {(garagesUpdated ?? 0) !== 1 ? 's' : ''} updated from their price zone — garages
              without a completed Price Zone were set to zero.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
