// Fallback bridge: reads your AirGradient sensor on your home network and forwards each reading
// to your server, exactly as if the sensor had posted it itself.
// Run it on a computer that stays on and is on the same Wi-Fi/network as the sensor.
//
// Usage:  node scripts/poll-sensor.js <sensor-host-or-ip> <serial> [base-url] [seconds]
// Example: node scripts/poll-sensor.js airgradient_d83bda1ab6f8.local d83bda1ab6f8
//          node scripts/poll-sensor.js 192.168.1.50 d83bda1ab6f8 https://api.aqi.jeff-o-blogs.com 60
// Needs Node 18 or newer. Stop it with Ctrl+C. It stores nothing and holds no secrets.
const [host, serial, baseArg, secArg] = process.argv.slice(2);
if (!host || !serial) {
  console.error('Usage: node scripts/poll-sensor.js <sensor-host-or-ip> <serial> [base-url] [seconds]');
  process.exit(1);
}
const base = (baseArg || 'https://api.aqi.jeff-o-blogs.com').replace(/\/$/, '');
const everyMs = Math.max(30, Number(secArg) || 60) * 1000;   // never faster than every 30 s
const readUrl = `http://${host}/measures/current`;
const postUrl = `${base}/sensors/airgradient:${serial}/measures`;
let stopping = false;

const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

async function once() {
  let reading;
  try {
    const r = await fetch(readUrl, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`sensor answered ${r.status}`);
    reading = await r.json();
  } catch (e) {
    console.log(`${stamp()}  sensor read failed: ${e.message}`);
    return;
  }
  try {
    const r = await fetch(postUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reading),
      signal: AbortSignal.timeout(15000)
    });
    const body = (await r.text()).slice(0, 80);
    console.log(`${stamp()}  pm02=${reading.pm02 ?? '-'} pm02Comp=${reading.pm02Compensated ?? '-'} rco2=${reading.rco2 ?? '-'}  ->  server ${r.status} ${body}`);
  } catch (e) {
    console.log(`${stamp()}  post to server failed: ${e.message}`);
  }
}

process.on('SIGINT', () => { stopping = true; console.log('\nStopping.'); process.exit(0); });
(async () => {
  console.log(`Reading ${readUrl}\nPosting to ${postUrl}\nEvery ${everyMs / 1000} s. Ctrl+C to stop.`);
  while (!stopping) {
    const started = Date.now();
    await once();
    const wait = Math.max(1000, everyMs - (Date.now() - started));
    await new Promise(r => setTimeout(r, wait));
  }
})();
