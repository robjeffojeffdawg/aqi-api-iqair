// Sends a fake reading to your listener, so you can test before the real sensor arrives.
// Usage:  node scripts/post-test-reading.js <base-url> <serial> [pm2.5]
// Example: node scripts/post-test-reading.js http://localhost:3000 84fce60765e8 42
// Needs Node 18 or newer (built-in fetch).
const [base, serial, pm] = process.argv.slice(2);
if (!base || !serial) {
  console.error('Usage: node scripts/post-test-reading.js <base-url> <serial> [pm2.5]');
  process.exit(1);
}
const pm02 = pm ? Number(pm) : 12;
const payload = {
  wifi: -52, serialno: serial, rco2: 440, pm01: 5, pm02, pm10: pm02 + 3, pm003Count: 400,
  atmp: 31.2, atmpCompensated: 29.8, rhum: 55, rhumCompensated: 62,
  tvocIndex: 100, tvocRaw: 33000, noxIndex: 1, noxRaw: 16000, boot: 1,
  model: 'O-1PST', firmware: 'test'
};
fetch(`${base.replace(/\/$/, '')}/sensors/airgradient:${serial}/measures`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload)
}).then(async r => console.log(r.status, await r.text()))
  .catch(e => { console.error('Request failed:', e.message); process.exit(1); });
