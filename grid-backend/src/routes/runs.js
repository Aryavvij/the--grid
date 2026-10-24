const express = require('express');
const db      = require('../lib/db');
const { requireAuth } = require('../middleware/auth');
const { validate, z } = require('../middleware/validate');

const router = express.Router();
router.use(requireAuth);

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

// ─── List / detail ────────────────────────────────────────────────────────────

// GET /api/runs?from=&to=&limit=  — list view omits the heavy route/streams columns (splits are small and kept)
router.get('/', async (req, res, next) => {
  try {
    const q = z.object({ from: dateStr.optional(), to: dateStr.optional(), limit: z.coerce.number().int().min(1).max(5000).default(1000) }).safeParse(req.query);
    if (!q.success) return res.status(400).json({ error: q.error.issues[0].message });
    const { from, to, limit } = q.data;
    const where = { userId: req.user.id };
    if (from || to) where.date = { ...(from && { gte: from }), ...(to && { lte: to }) };
    res.json(await db.runActivity.findMany({
      where, orderBy: { startTime: 'desc' }, take: limit,
      select: {
        id: true, date: true, startTime: true, name: true, distanceM: true, movingSec: true, elapsedSec: true,
        avgHr: true, maxHr: true, cadence: true, elevGainM: true, calories: true, gear: true, sourceFormat: true,
        hrZones: true, bestEfforts: true, splits: true,           // splits: the pace-zone chart needs each run's km paces
      },
    }));
  } catch (err) { next(err); }
});

// ─── Settings ─────────────────────────────────────────────────────────────────
// The max heart rate the zones are measured against. null = work it out from the user's own runs.

const settingsSchema = z.object({ maxHr: z.number().int().min(100).max(230).nullable() });

// GET /api/runs/settings  → { maxHr }
router.get('/settings', async (req, res, next) => {
  try {
    const p = await db.userProfile.findUnique({ where: { userId: req.user.id }, select: { maxHr: true } });
    res.json({ maxHr: p ? p.maxHr : null });
  } catch (err) { next(err); }
});

// PUT /api/runs/settings  { maxHr: 100..230 | null }
router.put('/settings', validate(settingsSchema), async (req, res, next) => {
  try {
    const p = await db.userProfile.upsert({
      where: { userId: req.user.id }, create: { userId: req.user.id, maxHr: req.body.maxHr }, update: { maxHr: req.body.maxHr }, select: { maxHr: true },
    });
    res.json({ maxHr: p.maxHr });
  } catch (err) { next(err); }
});

// GET /api/runs/:id — full detail including splits, route, streams
router.get('/:id', async (req, res, next) => {
  try {
    const run = await db.runActivity.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!run) return res.status(404).json({ error: 'Run not found' });
    res.json(run);
  } catch (err) { next(err); }
});

// ─── Import ───────────────────────────────────────────────────────────────────
// The browser parses the files and posts normalised runs. Dedupe is by fileHash
// (unique per user), so re-uploading the same export is a no-op.

const runSchema = z.object({
  date:         dateStr,
  startTime:    z.string().datetime({ offset: true }),
  name:         z.string().trim().max(200).nullish(),
  distanceM:    z.number().min(0).max(1_000_000),
  movingSec:    z.number().int().min(0).max(1_000_000),
  elapsedSec:   z.number().int().min(0).max(1_000_000).nullish(),
  avgHr:        z.number().int().min(20).max(250).nullish(),
  maxHr:        z.number().int().min(20).max(250).nullish(),
  cadence:      z.number().int().min(0).max(300).nullish(),
  elevGainM:    z.number().min(0).max(20000).nullish(),
  calories:     z.number().int().min(0).max(20000).nullish(),
  gear:         z.string().trim().max(120).nullish(),
  splits:       z.array(z.any()).max(500).nullish(),
  hrZones:      z.object({ z1: z.number().optional(), z2: z.number().optional(), z3: z.number().optional(), z4: z.number().optional(), z5: z.number().optional(),
                           hist: z.record(z.string(), z.number()).refine(h => Object.keys(h).length <= 200, 'Too many heart-rate bins').optional() }).nullish(),   // hist = seconds at each bpm
  bestEfforts:  z.record(z.string(), z.number()).nullish(),
  route:        z.array(z.array(z.number()).length(2)).max(500).nullish(),
  streams:      z.record(z.string(), z.array(z.number().nullable()).max(500)).nullish(),
  fileHash:     z.string().min(8).max(128),
  sourceFormat: z.enum(['fit', 'gpx', 'tcx', 'csv']),
});
const importSchema = z.object({ runs: z.array(runSchema).min(1).max(500) });

// POST /api/runs/import  → { imported, duplicates }
router.post('/import', validate(importSchema), async (req, res, next) => {
  try {
    const result = await db.runActivity.createMany({
      data: req.body.runs.map(r => ({ ...r, startTime: new Date(r.startTime), userId: req.user.id })),
      skipDuplicates: true,
    });
    res.status(201).json({ imported: result.count, duplicates: req.body.runs.length - result.count });
  } catch (err) { next(err); }
});

// PUT /api/runs/:id — rename a run or change its gear (everything else comes from the file and is not editable)
const editSchema = z.object({ name: z.string().trim().max(200).nullish(), gear: z.string().trim().max(120).nullish() }).refine(v => 'name' in v || 'gear' in v, 'Nothing to update');
router.put('/:id', validate(editSchema), async (req, res, next) => {
  try {
    const run = await db.runActivity.findFirst({ where: { id: req.params.id, userId: req.user.id }, select: { id: true } });
    if (!run) return res.status(404).json({ error: 'Run not found' });
    const data = {}; if ('name' in req.body) data.name = req.body.name || null; if ('gear' in req.body) data.gear = req.body.gear || null;
    res.json(await db.runActivity.update({ where: { id: run.id }, data, select: { id: true, name: true, gear: true } }));
  } catch (err) { next(err); }
});

// DELETE /api/runs/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const run = await db.runActivity.findFirst({ where: { id: req.params.id, userId: req.user.id } });
    if (!run) return res.status(404).json({ error: 'Run not found' });
    await db.runActivity.delete({ where: { id: run.id } });
    res.json({ message: 'Run deleted' });
  } catch (err) { next(err); }
});

module.exports = router;
