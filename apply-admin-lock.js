const fs = require('fs');
const file = 'server.js';
let src = fs.readFileSync(file, 'utf8');

const edits = [
  ["const { ingestRouter, adminRouter } = require('./routes/sensors');",
   "const { ingestRouter, adminRouter } = require('./routes/sensors');\nconst { requireAdmin, requireAdminAction, escapeHtml } = require('./middleware/adminAuth');"],
  ["app.get('/admin/requests', async", "app.get('/admin/requests', requireAdmin, async"],
  ["app.post('/admin/requests/:id/approve', async", "app.post('/admin/requests/:id/approve', requireAdmin, requireAdminAction, async"],
  ["${req.name}", "${escapeHtml(req.name)}"],
  ["${req.email}", "${escapeHtml(req.email)}"],
  ["${req.useCase.substring(0, 50)}", "${escapeHtml(req.useCase.substring(0, 50))}"],
  ['<span class="status ${req.status}">${req.status}</span>', '<span class="status ${escapeHtml(req.status)}">${escapeHtml(req.status)}</span>'],
  ["approve('${req._id}')", "approve('${escapeHtml(String(req._id))}')"],
  ["{ method: 'POST' }", "{ method: 'POST', headers: { 'X-Admin-Action': '1' } }"],
];

if (src.includes("require('./middleware/adminAuth')")) {
  console.log('Already applied: server.js already requires adminAuth. Nothing changed.');
  process.exit(0);
}

let ok = true;
for (const [find] of edits) {
  const n = src.split(find).length - 1;
  console.log((n === 1 ? 'OK     ' : 'PROBLEM') + ` found ${n}x: ${find.slice(0, 70)}`);
  if (n !== 1) ok = false;
}
if (!ok) { console.log('\nNothing was changed. Paste this output to Claude.'); process.exit(1); }

for (const [find, repl] of edits) src = src.split(find).join(repl);
fs.writeFileSync(file, src);
console.log('\nAll 9 edits applied to server.js');
