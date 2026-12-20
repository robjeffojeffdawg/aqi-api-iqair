// Read-only check: which OpenAQ licences exist, and which apply to stations near you.
// Usage:  OPENAQ_API_KEY=... node scripts/check-openaq-licenses.js [lat] [lng] [radius-metres]
// Example: node scripts/check-openaq-licenses.js 18.79 98.98 25000
// Needs Node 18+. Never paste your API key into a chat.
const KEY = process.env.OPENAQ_API_KEY;
if (!KEY) { console.error('Set OPENAQ_API_KEY first (see usage at top of file).'); process.exit(1); }
const [lat, lng, radius] = process.argv.slice(2);
const BASE = 'https://api.openaq.org/v3';

async function get(path) {
  const r = await fetch(BASE + path, { headers: { 'X-API-Key': KEY } });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} for ${path}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

(async () => {
  const lic = await get('/licenses?limit=100');
  const byId = new Map();
  console.log('=== Licences known to OpenAQ ===');
  for (const l of lic.results || []) {
    byId.set(l.id, l);
    console.log(`id ${String(l.id).padEnd(4)} commercial:${String(l.commercialUseAllowed).padEnd(6)} attribution:${String(l.attributionRequired).padEnd(6)} redistribute:${String(l.redistributionAllowed).padEnd(6)} ${l.name}`);
  }
  if (!lat || !lng) { console.log('\n(Add lat and lng to check stations near you.)'); return; }

  const rad = Math.min(Number(radius) || 25000, 25000);
  const locs = await get(`/locations?coordinates=${encodeURIComponent(lat + ',' + lng)}&radius=${rad}&limit=100`);
  const results = locs.results || [];
  console.log(`\n=== ${results.length} stations within ${rad} m of ${lat},${lng} ===`);
  if (results[0]) console.log('Raw licences field of first station (to see the exact shape):\n' + JSON.stringify(results[0].licenses, null, 2));

  const tally = {};
  const notOk = [];
  for (const loc of results) {
    const ids = (loc.licenses || []).map(x => x.id ?? x.licenseId ?? x.licenses_id).filter(v => v != null);
    const provider = loc.provider?.name || '(unknown provider)';
    let verdict;
    if (!ids.length) verdict = 'NO LICENCE LISTED';
    else {
      const flags = ids.map(i => byId.get(i)).filter(Boolean);
      if (flags.length !== ids.length) verdict = 'LICENCE ID NOT RESOLVED';
      else verdict = flags.every(f => f.commercialUseAllowed) ? 'commercial OK' : 'NOT commercial';
    }
    tally[verdict] = (tally[verdict] || 0) + 1;
    if (verdict !== 'commercial OK') notOk.push(`${loc.id}  ${loc.name || ''}  [${provider}]  ${verdict}`);
  }
  console.log('\nSummary:', tally);
  if (notOk.length) console.log('\nStations NOT confirmed commercial-OK:\n' + notOk.join('\n'));
})().catch(e => { console.error('Failed:', e.message); process.exit(1); });
