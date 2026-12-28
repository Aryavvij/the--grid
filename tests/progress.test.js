const GRID = require('path').resolve(__dirname, '..');
const path = require('path'), R = GRID + '/grid-backend/';
const stub = (p, exports) => { const f = path.join(R, 'src', p); require.cache[f] = { id: f, filename: f, loaded: true, exports }; };
const calls = [];
const tbl = (name) => new Proxy({}, { get: (_, m) => async (a) => { calls.push([name, m, a]); if (m === 'findMany') return name === 'healthDaily' ? [{ date: '2026-10-01', caloriesTotal: 2600 }] : []; if (m === 'findFirst') return a.where.id === 'mine' ? { id: 'mine' } : null; return { id: 'new', ...(a && (a.data || a.create) || {}) }; } });
stub('middleware/auth.js', { requireAuth: (req, res, next) => { req.user = { id: 'u1' }; next(); } });
stub('lib/db.js', new Proxy({}, { get: (_, n) => tbl(n) }));
const express = require(R + 'node_modules/express'); const app = express(); app.use(express.json({ limit: '1mb' })); app.use('/api/progress', require(R + 'src/routes/progress'));
const t = (n, ok, x) => { console.log(ok ? 'ok  ' : 'FAIL', n, ok ? '' : x); if (!ok) process.exitCode = 1; };
const srv = app.listen(4014, async () => {
  const j = (p, m, b) => fetch('http://localhost:4014' + p, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }).then(async r => [r.status, await r.json().catch(() => ({}))]);
  let r;
  // calories burned (typed in by hand)
  r = await j('/api/progress/burn/2026-10-05', 'PUT', { kcal: 2650 }); t('burn upsert ok, stored as manual', r[0] === 200 && r[1].kcal === 2650 && calls.some(c => c[0] === 'healthDaily' && c[1] === 'upsert' && c[2].create.source === 'manual' && c[2].create.caloriesTotal === 2650 && c[2].create.userId === 'u1'));
  r = await j('/api/progress/burn/2026-10-05', 'PUT', { kcal: 100 }); t('burn under 500 rejected', r[0] === 400);
  r = await j('/api/progress/burn/2026-10-05', 'PUT', { kcal: 50000 }); t('burn over 12000 rejected', r[0] === 400);
  r = await j('/api/progress/burn/2026-10-05', 'PUT', { kcal: 2650.5 }); t('fractional burn rejected', r[0] === 400);
  r = await j('/api/progress/burn/2026-10-05', 'PUT', { kcal: '2650' }); t('string burn rejected', r[0] === 400);
  r = await j('/api/progress/burn/tomorrow', 'PUT', { kcal: 2650 }); t('burn bad date rejected', r[0] === 400);
  r = await j('/api/progress/burn?from=2026-10-01', 'GET'); t('burn list returns {date,kcal}', r[0] === 200 && r[1][0].kcal === 2600 && r[1][0].date === '2026-10-01' && !('caloriesTotal' in r[1][0]));
  r = await j('/api/progress/burn?to=nope', 'GET'); t('burn list bad range rejected', r[0] === 400);
  r = await j('/api/progress/burn/2026-10-05', 'DELETE'); t('burn delete only nulls the field for this user', r[0] === 200 && calls.some(c => c[0] === 'healthDaily' && c[1] === 'updateMany' && c[2].where.userId === 'u1' && c[2].data.caloriesTotal === null));
  srv.close();
});
