const fs = require('fs');
const path = require('path');

const CSV_PATH = path.join(__dirname, 'tmp_import', 'astron_garages.csv');
const PARTS_DIR = path.join(__dirname, 'tmp_import', 'parts');
const BRAND = 'Astron Energy';
const CHUNK_SIZE = 100;

function findCol(header, ...names) {
  for (const name of names) {
    const idx = header.indexOf(name);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function esc(s) {
  return `'${s.replace(/'/g, "''")}'`;
}

const raw = fs.readFileSync(CSV_PATH, 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
const lines = raw.split('\n').filter(l => l.trim().length > 0);
const header = parseCsvLine(lines[0]).map(h => h.trim());

const colName = findCol(header, 'GARAGE NAME');
const colAddr1 = findCol(header, 'ADDRESS LINE 1');
const colAddr2 = findCol(header, 'ADDRESS LINE 2');
const colCity = findCol(header, 'CITY');
const colPostal = findCol(header, 'POSTAL CODE');
const colProvince = findCol(header, 'PROVINCE');
const colLat = findCol(header, 'LATITUDE');
const colLng = findCol(header, 'LONGETUDE', 'LONGITUDE');
const colZone = findCol(header, 'FUEL ZONE', 'PRICE ZONE');
const colDistrict = findCol(header, 'MAGESTERIAL DISTRICK', 'MAGISTERIAL DISTRICT');

const required = { colName, colAddr1, colAddr2, colCity, colPostal, colProvince, colLat, colLng, colZone, colDistrict };
for (const [k, v] of Object.entries(required)) {
  if (v === -1) { console.error(`MISSING COLUMN: ${k}`); process.exit(1); }
}

const rows = [];
const zoneSet = new Set();
const problems = [];
for (let i = 1; i < lines.length; i++) {
  const cells = parseCsvLine(lines[i]);
  const name = (cells[colName] || '').trim();
  const addr1 = (cells[colAddr1] || '').trim();
  const addr2 = (cells[colAddr2] || '').trim();
  const city = (cells[colCity] || '').trim();
  const postal = (cells[colPostal] || '').trim();
  const province = (cells[colProvince] || '').trim();
  const lat = (cells[colLat] || '').trim();
  const lng = (cells[colLng] || '').trim();
  const zone = (cells[colZone] || '').trim();
  const district = (cells[colDistrict] || '').trim();

  if (!name || !addr1 || !zone) {
    problems.push(`line ${i + 1}: missing name/addr1/zone -> ${JSON.stringify(cells)}`);
    continue;
  }
  if (!province) problems.push(`line ${i + 1}: empty province (${name})`);
  if (!zone) problems.push(`line ${i + 1}: empty zone (${name})`);
  if (lat && isNaN(parseFloat(lat))) problems.push(`line ${i + 1}: bad latitude "${lat}" (${name})`);
  if (lng && isNaN(parseFloat(lng))) problems.push(`line ${i + 1}: bad longitude "${lng}" (${name})`);

  zoneSet.add(zone);
  rows.push({ name, addr1, addr2, city, postal, province, lat, lng, zone, district });
}

console.log(`rows: ${rows.length}`);
console.log(`distinct zones (${zoneSet.size}): ${[...zoneSet].sort().join(', ')}`);
console.log(`problems: ${problems.length}`);
for (const p of problems) console.log(`  ${p}`);

if (process.argv.includes('--generate')) {
  fs.rmSync(PARTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(PARTS_DIR, { recursive: true });

  const valuesFor = r => {
    return `(${esc(r.name)}, ${esc(r.addr1)}, ${esc(r.addr2)}, ${esc(r.city)}, ${esc(r.postal)}, ${esc(r.province)}, ${esc(r.lat)}, ${esc(r.lng)}, ${esc(r.zone)}, ${esc(r.district)})`;
  };

  const numParts = Math.ceil(rows.length / CHUNK_SIZE);
  for (let p = 0; p < numParts; p++) {
    const chunk = rows.slice(p * CHUNK_SIZE, (p + 1) * CHUNK_SIZE);
    const values = chunk.map(valuesFor).join(',\n');
    const sql = `WITH v(name, address_line_1, address_line_2, city, postal_code, province, latitude, longitude, price_zone, magisterial_district) AS (VALUES
${values})
INSERT INTO garages (name, address_line_1, address_line_2, city, postal_code, province, latitude, longitude, price_zone, magisterial_district, fuel_brand, status, organization_id, fuel_types, fuel_prices)
SELECT v.name, v.address_line_1, v.address_line_2, v.city, v.postal_code, v.province,
       CASE WHEN v.latitude IS NULL THEN NULL ELSE v.latitude::numeric END,
       CASE WHEN v.longitude IS NULL THEN NULL ELSE v.longitude::numeric END,
       v.price_zone, v.magisterial_district,
       '${BRAND}', 'pending', NULL,
       ARRAY['ULP-93','ULP-95']::text[],
       jsonb_build_object('ULP-93', z.ulp93_price, 'ULP-95', z.ulp95_price)
FROM v
JOIN zone_fuel_prices z ON z.price_zone = v.price_zone
WHERE NOT EXISTS (
  SELECT 1 FROM garages g
  WHERE lower(g.name) = lower(v.name)
    AND g.address_line_1 = v.address_line_1
    AND coalesce(g.city, '') = coalesce(v.city, '')
);`;
    const partFile = path.join(PARTS_DIR, `part_${String(p + 1).padStart(2, '0')}.sql`);
    fs.writeFileSync(partFile, sql);
  }
  console.log(`generated ${numParts} parts in ${PARTS_DIR}`);
}
