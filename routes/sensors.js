// Receives readings from your own AirGradient sensor, and lets you inspect them privately.
//   POST /sensors/:id/measures   <- the sensor (path matches what AirGradient firmware uses: airgradient:<serial>)
//   GET  /api/sensor/latest      <- you, needs header x-admin-token
//   GET  /api/sensor/raw         <- you, needs header x-admin-token (shows what the device really sent)
//
// Environment variables (set in Render):
//   ALLOWED_SENSOR_SERIALS  comma-separated serial numbers. While EMPTY the listener is in
//                           CAPTURE-ONLY mode: it records raw requests but stores no readings.
//   SENSOR_ADMIN_TOKEN      long random string that protects the /api/sensor routes.
const express = require('express');
const crypto = require('crypto');
const SensorReading = require('../models/SensorReading');
const RawIngest = require('../models/RawIngest');
const { pm25ToUsAqi } = require('../services/sensorAqi');

const ingestRouter = express.Router();
const adminRouter = express.Router();

// ───────── small helpers ─────────

const allowedSerials = () =>
  (process.env.ALLOWED_SENSOR_SERIALS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

// In-memory rate limit per IP (fine for one server instance).
const hits = new Map();
function rateLimit(max, windowMs) {
  return (req, res, next) => {
    const now = Date.now();
    let h = hits.get(req.ip);
    if (!h || now - h.start > windowMs) { h = { start: now, count: 0 }; hits.set(req.ip, h); }
    h.count++;
    if (h.count > max) return res.status(429).json({ error: 'Too many requests' });
    next();
  };
}
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [ip, h] of hits) if (h.start < cutoff) hits.delete(ip);
}, 10 * 60 * 1000).unref();

// Cap how many raw captures we store per hour so junk traffic cannot fill the database.
const rawBudget = { hour: -1, count: 0 };
function takeRawBudget() {
  const hour = Math.floor(Date.now() / 3600000);
  if (rawBudget.hour !== hour) { rawBudget.hour = hour; rawBudget.count = 0; }
  return ++rawBudget.count <= 300;
}

// Known numeric fields and the range we accept for each.
const RANGES = {
  pm01: [0, 2000], pm02: [0, 2000], pm02Compensated: [0, 2000], pm10: [0, 2000], pm003Count: [0, 1e7],
  rco2: [0, 20000],
  atmp: [-40, 100], atmpCompensated: [-40, 100],
  rhum: [0, 100], rhumCompensated: [0, 100],
  tvocIndex: [0, 500], tvocRaw: [0, 100000], noxIndex: [0, 500], noxRaw: [0, 100000],
  wifi: [-130, 0], boot: [0, 1e9]
};
const TEXT_FIELDS = ['model', 'firmware'];
const SKIP_EXTRA = new Set(['serialno', ...TEXT_FIELDS, ...Object.keys(RANGES)]);

function toNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

function parseMeasures(body) {
  const out = {};
  const flags = [];
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (body[key] === undefined || body[key] === null) continue;
    const n = toNumber(body[key]);
    if (Number.isFinite(n) && n >= min && n <= max) out[key] = n;
    else flags.push(`out_of_range:${key}`);
  }
  for (const key of TEXT_FIELDS) {
    if (typeof body[key] === 'string') out[key] = body[key].slice(0, 64);
  }
  const extra = {};
  let n = 0;
  for (const [k, v] of Object.entries(body)) {
    if (SKIP_EXTRA.has(k) || n >= 20) continue;
    if (['string', 'number', 'boolean'].includes(typeof v)) {
      extra[k.slice(0, 40)] = typeof v === 'string' ? v.slice(0, 64) : v;
      n++;
    }
  }
  const usable = Object.keys(out).some(k => RANGES[k]);
  return usable ? { fields: out, extra, flags } : null;
}

// ───────── sensor-facing routes ─────────

ingestRouter.use(rateLimit(120, 60 * 1000));
// Non-JSON bodies arrive as text (JSON bodies are already parsed by express.json in server.js).
ingestRouter.use(express.text({ type: () => true, limit: '20kb' }));

// Keep a raw copy of every request under /sensors, so the device's real behaviour is visible.
ingestRouter.use((req, res, next) => {
  if (takeRawBudget()) {
    const body = typeof req.body === 'string'
      ? req.body
      : (req.body && Object.keys(req.body).length ? JSON.stringify(req.body) : '');
    RawIngest.create({
      method: req.method,
      path: String(req.originalUrl).slice(0, 300),
      ip: req.ip,
      contentType: req.get('content-type') || '',
      userAgent: req.get('user-agent') || '',
      body: body.slice(0, 8000)
    }).catch(e => console.error('[Sensor] raw capture failed:', e.message));
  }
  next();
});

ingestRouter.post('/:id/measures', async (req, res) => {
  try {
    const idParam = String(req.params.id || '');
    const serial = (idParam.includes(':') ? idParam.split(':').pop() : idParam).toLowerCase();
    const allowed = allowedSerials();

    // Capture-only mode until you have set ALLOWED_SENSOR_SERIALS.
    if (allowed.length === 0) return res.status(200).json({ ok: true, mode: 'capture-only' });
    if (!allowed.includes(serial)) return res.status(403).json({ error: 'Unknown sensor' });

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Body is not valid JSON' }); }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Expected a JSON object' });
    }

    const parsed = parseMeasures(body);
    if (!parsed) return res.status(422).json({ error: 'No usable measurements' });

    const flags = parsed.flags;
    if (typeof body.serialno === 'string' && body.serialno.toLowerCase() !== serial) flags.push('serial_mismatch');

    await SensorReading.create({
      serial,
      ...parsed.fields,
      aqiUsRaw: pm25ToUsAqi(parsed.fields.pm02),
      aqiUsCorrected: pm25ToUsAqi(parsed.fields.pm02Compensated),
      extra: Object.keys(parsed.extra).length ? parsed.extra : undefined,
      flags: flags.length ? flags : undefined
    });

    res.status(200).json({ ok: true });
  } catch (error) {
    console.error('[Sensor] ingest failed:', error.message);
    res.status(500).json({ error: 'Could not store reading' });
  }
});

// ───────── private routes for you ─────────

function requireToken(req, res, next) {
  const expected = process.env.SENSOR_ADMIN_TOKEN || '';
  if (!expected) return res.status(503).json({ error: 'SENSOR_ADMIN_TOKEN is not set' });
  const given = Buffer.from(req.get('x-admin-token') || '');
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

adminRouter.get('/latest', requireToken, async (req, res) => {
  try {
    const filter = req.query.serial ? { serial: String(req.query.serial).toLowerCase() } : {};
    const reading = await SensorReading.findOne(filter).sort({ timestamp: -1 }).lean();
    if (!reading) return res.status(404).json({ error: 'No readings yet' });
    const minutesAgo = Math.round((Date.now() - new Date(reading.timestamp).getTime()) / 60000);
    res.json({ success: true, minutesAgo, reading });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

adminRouter.get('/raw', requireToken, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const items = await RawIngest.find().sort({ receivedAt: -1 }).limit(limit).lean();
    res.json({ success: true, count: items.length, items });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = { ingestRouter, adminRouter, parseMeasures };
