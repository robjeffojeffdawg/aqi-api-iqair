// Locks the /admin routes behind one secret, and escapes text before it goes into HTML.
//
// Set ADMIN_TOKEN in Render (a long random string). While it is NOT set, the admin routes are
// switched off completely (503), so a missing setting can never leave them open.
//
// How to log in:
//   - Browser: open /admin/requests. It asks for a username and password. Username: anything.
//     Password: your ADMIN_TOKEN.
//   - Scripts: send the header  x-admin-token: <ADMIN_TOKEN>
const crypto = require('crypto');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Wrong-password attempts per IP (in memory). After MAX_FAILS in WINDOW_MS the IP is blocked for the rest of the window.
const fails = new Map();
const MAX_FAILS = 20;
const WINDOW_MS = 15 * 60 * 1000;
setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [ip, f] of fails) if (f.start < cutoff) fails.delete(ip);
}, WINDOW_MS).unref();

function tokenFromRequest(req) {
  const header = req.get('x-admin-token');
  if (header) return header;
  const auth = req.get('authorization') || '';
  if (auth.startsWith('Basic ')) {
    const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
    const i = decoded.indexOf(':');
    return i >= 0 ? decoded.slice(i + 1) : '';
  }
  return '';
}

function requireAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  const expected = process.env.ADMIN_TOKEN || '';
  if (!expected) return res.status(503).send('Admin is disabled: ADMIN_TOKEN is not set');

  const now = Date.now();
  let f = fails.get(req.ip);
  if (f && now - f.start > WINDOW_MS) { fails.delete(req.ip); f = null; }
  if (f && f.count >= MAX_FAILS) return res.status(429).send('Too many attempts. Try again later.');

  const given = tokenFromRequest(req);
  if (given && safeEqual(given, expected)) return next();

  if (given) { // only count real wrong guesses, not the browser's first prompt
    if (!f) { f = { start: now, count: 0 }; fails.set(req.ip, f); }
    f.count++;
  }
  res.set('WWW-Authenticate', 'Basic realm="AQI admin", charset="UTF-8"');
  return res.status(401).send('Authentication required');
}

// For actions that change things (approve): the page sends this custom header, which other websites
// cannot add to a cross-site request. This blocks "click a link on another site" attacks.
function requireAdminAction(req, res, next) {
  if (req.get('x-admin-action') !== '1') return res.status(403).json({ error: 'Forbidden' });
  next();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports = { requireAdmin, requireAdminAction, escapeHtml };
