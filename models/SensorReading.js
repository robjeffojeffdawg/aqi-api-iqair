const mongoose = require('mongoose');

// One document per reading received from your own AirGradient sensor.
// Deliberately NOT given an expiry: this long history is the asset. Roughly 1 reading a minute is
// about 0.5 MB a day, so plan an hourly roll-up before this gets near your Atlas 512 MB limit.
const sensorReadingSchema = new mongoose.Schema({
  serial:   { type: String, required: true, index: true },
  model:    String,
  firmware: String,

  // Time the server received it (the device has no trustworthy clock).
  timestamp: { type: Date, default: Date.now, required: true },

  pm01: Number,
  pm02: Number,              // raw PM2.5, ug/m3
  pm02Compensated: Number,   // AirGradient-corrected PM2.5, when the device sends it
  pm10: Number,
  pm003Count: Number,
  rco2: Number,
  atmp: Number,              // note: in the Open Air these are read inside the PM module and run warm
  atmpCompensated: Number,
  rhum: Number,
  rhumCompensated: Number,
  tvocIndex: Number,
  tvocRaw: Number,
  noxIndex: Number,
  noxRaw: Number,
  wifi: Number,
  boot: Number,

  aqiUsRaw:       Number,    // instant US AQI from raw PM2.5
  aqiUsCorrected: Number,    // instant US AQI from corrected PM2.5 (if present)

  extra: mongoose.Schema.Types.Mixed, // any fields we did not recognise, kept so nothing is lost
  flags: [String]                     // e.g. out_of_range:pm02, serial_mismatch
}, { timestamps: false });

sensorReadingSchema.index({ serial: 1, timestamp: -1 });

module.exports = mongoose.model('SensorReading', sensorReadingSchema);
