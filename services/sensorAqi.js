// US AQI from a PM2.5 concentration (ug/m3), using the EPA breakpoints in force since 6 May 2024.
// Note: this is an INSTANT value from one reading, not the official 24-hour or NowCast average.
// Label it "instant AQI" anywhere it is shown or sold.
const BREAKPOINTS = [
  { cLow: 0.0,   cHigh: 9.0,   iLow: 0,   iHigh: 50 },
  { cLow: 9.1,   cHigh: 35.4,  iLow: 51,  iHigh: 100 },
  { cLow: 35.5,  cHigh: 55.4,  iLow: 101, iHigh: 150 },
  { cLow: 55.5,  cHigh: 125.4, iLow: 151, iHigh: 200 },
  { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300 },
  { cLow: 225.5, cHigh: 325.4, iLow: 301, iHigh: 500 }
];

function pm25ToUsAqi(pm) {
  if (typeof pm !== 'number' || !Number.isFinite(pm) || pm < 0) return null;
  const c = Math.floor(pm * 10 + 1e-9) / 10; // EPA truncates PM2.5 to 1 decimal place
  if (c > 325.4) return 500;
  const bp = BREAKPOINTS.find(b => c >= b.cLow && c <= b.cHigh + 1e-9);
  if (!bp) return null;
  return Math.round(((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (c - bp.cLow) + bp.iLow);
}

module.exports = { pm25ToUsAqi };
