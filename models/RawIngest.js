const mongoose = require('mongoose');

// Raw copy of whatever hits /sensors/*, so you can see exactly what the device sends.
// Expires after 7 days. Only a whitelist of headers is kept (never auth headers).
const rawIngestSchema = new mongoose.Schema({
  receivedAt:  { type: Date, default: Date.now, index: { expireAfterSeconds: 60 * 60 * 24 * 7 } },
  method:      String,
  path:        String,
  ip:          String,
  contentType: String,
  userAgent:   String,
  body:        String
});

module.exports = mongoose.model('RawIngest', rawIngestSchema);
