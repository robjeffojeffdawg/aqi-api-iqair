// Adds licence info to every OpenAQ station in services/openAQService.js.
// Run from the repo folder:  node apply-openaq-licence.js
// Checks every search text matches exactly once; if anything is off it changes nothing.
const fs = require('fs');
const file = 'services/openAQService.js';
let src = fs.readFileSync(file, 'utf8');
const nl = src.includes('\r\n') ? '\r\n' : '\n';

if (src.includes('getLicenseMap')) {
  console.log('Already applied: openAQService.js already has getLicenseMap. Nothing changed.');
  process.exit(0);
}

const helper = [
  '// Licence info per station. The licence list is fetched once and cached for a day.',
  'async function getLicenseMap() {',
  "    let map = cache.get('openaq:licenses');",
  '    if (map) return map;',
  '    map = {};',
  '    try {',
  '        const data = await openAQFetch(`${OPENAQ_BASE}/licenses?limit=100`);',
  '        for (const l of (data.results || [])) map[l.id] = l;',
  "        cache.set('openaq:licenses', map, 86400);",
  '    } catch (err) {',
  "        console.warn('⚠️  OpenAQ: could not load licences:', err.message);",
  '    }',
  '    return map;',
  '}',
  '',
  '// commercialUseAllowed is true or false, or null when a station lists no licence or we cannot resolve it.',
  'function licenseInfo(loc, licenseMap) {',
  '    const ids = (loc.licenses || []).map(l => l && l.id).filter(v => v != null);',
  '    const found = ids.map(id => licenseMap[id]).filter(Boolean);',
  "    if (!ids.length || found.length !== ids.length) return { license: '', commercialUseAllowed: null };",
  '    return {',
  "        license: found.map(l => l.name).join(', '),",
  '        commercialUseAllowed: found.every(l => l.commercialUseAllowed === true)',
  '    };',
  '}',
  '',
  ''
].join(nl);

const edits = [
  { name: 'helper functions', re: /^function isAvailable\(\) \{ return !!API_KEY; \}$/m,
    to: m => helper + m },
  { name: 'load licences before the station loop', re: /^(\s*)for \(const \{ loc, d \} of candidates\) \{$/m,
    to: (m, indent) => `${indent}const licenseMap = await getLicenseMap();${nl}${m}` },
  { name: 'add licence fields to each station', re: /^(\s*)provider:\s+loc\.provider\?\.name \|\| '',$/m,
    to: (m, indent) => `${m}${nl}${indent}...licenseInfo(loc, licenseMap),` },
];

let ok = true;
for (const e of edits) {
  const matches = src.match(new RegExp(e.re.source, 'gm')) || [];
  console.log((matches.length === 1 ? 'OK     ' : 'PROBLEM') + ` found ${matches.length}x: ${e.name}`);
  if (matches.length !== 1) ok = false;
}
if (!ok) { console.log('\nNothing was changed. Paste this output to Claude.'); process.exit(1); }

for (const e of edits) src = src.replace(e.re, (...a) => e.to(a[0], a[1]));
fs.writeFileSync(file, src);
console.log('\nAll 3 edits applied to ' + file);
