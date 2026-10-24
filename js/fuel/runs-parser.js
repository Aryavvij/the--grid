/* Run metrics from raw track points. Pure functions (no DOM): loaded by the browser and by node for tests.
   Input points: [{ t: ms epoch, lat, lon, ele, hr, cad, dist }]  (dist = cumulative metres, optional)
   Output: an object matching POST /api/runs/import. */
(function (root) {
  const PAUSE_GAP_S = 30;        // a gap longer than this between points is a pause, not running
  const MIN_SPEED = 0.5;         // m/s: slower than this counts as stopped
  const BEST_TARGETS = [1000, 1609, 3000, 5000, 10000, 15000, 21098];
  const MAX_STREAM = 300;

  const rad = (d) => (d * Math.PI) / 180;
  function haversine(a, b) {
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }
  const avg = (a) => { const v = a.filter(x => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };

  /** Sports we accept as "a run". Unknown/missing sport is accepted (flagged by caller if it wants). */
  function isRunSport(sport) { return sport == null || sport === '' || /run|jog|treadmill/i.test(String(sport)) || String(sport) === '9'; }

  const SPEED_WINDOW_S = 3;      // moving or stopped is judged over +/- this many seconds, not one second at a time

  /** Cumulative distance + moving time per point. Returns parallel arrays. */
  function track(points) {
    const pts = points.filter(p => p.t != null && isFinite(p.t)).sort((a, b) => a.t - b.t);
    const dist = [0], mov = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dt = (b.t - a.t) / 1000;
      let dd;
      if (b.dist != null && a.dist != null) dd = Math.max(0, b.dist - a.dist);
      else if (a.lat != null && b.lat != null) dd = haversine(a, b);
      else dd = 0;
      dist.push(dist[i - 1] + (dt <= PAUSE_GAP_S || b.dist != null ? dd : 0));
    }
    // Moving time. A single second can show no distance change on a steady run (some files, such as Strava's FIT
    // export, only update the distance every other second), so speed is taken over a short window around each point.
    let lo = 0, hi = 0;
    for (let i = 1; i < pts.length; i++) {
      const dt = (pts[i].t - pts[i - 1].t) / 1000, W = SPEED_WINDOW_S * 1000;
      while (pts[lo].t < pts[i].t - W) lo++;
      if (hi < i) hi = i;
      while (hi + 1 < pts.length && pts[hi + 1].t <= pts[i].t + W) hi++;
      const span = (pts[hi].t - pts[lo].t) / 1000;
      const speed = span > 0 ? (dist[hi] - dist[lo]) / span : (dt > 0 ? (dist[i] - dist[i - 1]) / dt : 0);
      mov.push(mov[i - 1] + (dt > 0 && dt <= PAUSE_GAP_S && speed >= MIN_SPEED ? dt : 0));
    }
    return { pts, dist, mov };
  }

  /** Elevation gain with a 5-point moving average and a 2 m hysteresis to ignore GPS noise. */
  function elevationGain(pts) {
    const e = pts.map(p => p.ele).filter(v => v != null && isFinite(v));
    if (e.length < 3) return null;
    const sm = e.map((_, i) => avg(e.slice(Math.max(0, i - 2), i + 3)));
    let gain = 0, anchor = sm[0];
    for (const v of sm) { if (v - anchor >= 2) { gain += v - anchor; anchor = v; } else if (anchor - v >= 2) anchor = v; }
    return Math.round(gain);
  }

  /** Time (moving seconds) at which cumulative distance first reaches d, interpolated. */
  function timeAt(dist, mov, d, from = 0) {
    let i = from; while (i < dist.length && dist[i] < d) i++;
    if (i >= dist.length) return null;
    if (i === 0 || dist[i] === dist[i - 1]) return { t: mov[i], i };
    const f = (d - dist[i - 1]) / (dist[i] - dist[i - 1]);
    return { t: mov[i - 1] + f * (mov[i] - mov[i - 1]), i };
  }

  /** Full-kilometre splits: { km, sec, hr, elevDelta }. */
  function splits(pts, dist, mov) {
    const out = [], total = dist.at(-1);
    let startT = 0, startIdx = 0;
    for (let k = 1; k * 1000 <= total; k++) {
      const r = timeAt(dist, mov, k * 1000, startIdx); if (!r) break;
      const seg = pts.slice(startIdx, r.i + 1);
      const e0 = pts[startIdx].ele, e1 = pts[r.i].ele;
      out.push({ km: k, sec: Math.round(r.t - startT), hr: avg(seg.map(p => p.hr)) != null ? Math.round(avg(seg.map(p => p.hr))) : null, elevDelta: e0 != null && e1 != null ? Math.round(e1 - e0) : null });
      startT = r.t; startIdx = r.i;
    }
    return out;
  }

  /** Fastest window for each target distance (sliding window over cumulative distance). */
  function bestEfforts(dist, mov) {
    const out = {}, n = dist.length, total = dist.at(-1);
    for (const target of BEST_TARGETS) {
      if (total < target) continue;
      let best = Infinity, j = 0;
      for (let i = 0; i < n; i++) {
        if (j < i) j = i;
        while (j < n && dist[j] - dist[i] < target) j++;
        if (j >= n) break;
        // interpolate the exact end so the window is `target` metres, not "first point past it"
        const over = dist[j] - dist[i] - target, seg = dist[j] - dist[j - 1];
        const tEnd = seg > 0 ? mov[j] - (over / seg) * (mov[j] - mov[j - 1]) : mov[j];
        best = Math.min(best, tEnd - mov[i]);
      }
      if (isFinite(best) && best > 0) out[String(target)] = Math.round(best * 10) / 10;
    }
    return out;
  }

  // Heart-rate zones are a share of max heart rate: zone 1 below 60%, then 60-70, 70-80, 80-90, and 90% and above.
  const ZONE_FRACS = [0.6, 0.7, 0.8, 0.9];
  /** First beat of zones 2 to 5 for a max heart rate. Whole beats, so a reading lands where hr / max would put it. */
  function zoneBounds(maxHr) { return ZONE_FRACS.map(f => Math.ceil(f * maxHr - 1e-9)); }

  /** Moving seconds spent at each heart rate: { "142": 37, ... }, or null when the run has none. Keeping this (not
      fixed zones) lets the zones be rebuilt for any max heart rate later, without the file. */
  function hrHist(pts, mov) {
    const h = {}; let any = false;
    for (let i = 1; i < pts.length; i++) {
      const hr = Math.round(pts[i].hr), dt = mov[i] - mov[i - 1];
      if (!(hr >= 30 && hr <= 230) || !(dt > 0)) continue;
      h[hr] = (h[hr] || 0) + dt; any = true;
    }
    if (!any) return null;
    for (const k of Object.keys(h)) { h[k] = Math.round(h[k]); if (!h[k]) delete h[k]; }
    return Object.keys(h).length ? h : null;
  }

  /** Seconds in each of the 5 zones for a heart-rate histogram and a max heart rate. */
  function zonesFromHist(hist, maxHr) {
    const b = zoneBounds(maxHr), z = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
    for (const [k, sec] of Object.entries(hist || {})) z['z' + (1 + b.filter(x => +k >= x).length)] += sec;
    return z;
  }

  /** Seconds in the 5 zones for a run's points, or null when it has no heart rate. */
  function hrZones(pts, mov, maxHr) { const h = hrHist(pts, mov); return h ? zonesFromHist(h, maxHr) : null; }

  // ── Pace zones (six, slowest first) ──
  // Measured against a "threshold pace": the pace you could hold for about an hour. It is worked out from the runner's own
  // best efforts, so it moves as they get fitter. A zone starts where speed reaches this share of threshold speed.
  const PACE_ZONE_CUTS = [0.78, 0.88, 0.95, 1.02, 1.12];

  /** Threshold pace in sec/km from a list of runs, or null. Each best effort of 3 km or more (and each whole run of 3 km or
      more) is projected to one hour with the usual race-time rule (time grows as distance ^ 1.06); the fastest projection wins. */
  function thresholdPace(runs) {
    let best = null;
    const consider = (d, t) => {
      if (!(d >= 3000 && t > 0) || t / (d / 1000) < 150) return;               // under 3 km is too short; faster than 2:30 /km is a GPS glitch
      const pace = 3600 / ((d / 1000) * Math.pow(3600 / t, 1 / 1.06));
      if (best == null || pace < best) best = pace;
    };
    for (const r of runs || []) {
      for (const [k, t] of Object.entries(r.bestEfforts || {})) consider(+k, +t);
      consider(r.distanceM, r.movingSec);
    }
    return best == null ? null : Math.round(best);
  }

  /** Which zone (0 = zone 1 ... 5 = zone 6) a pace in sec/km falls in. */
  function paceZoneIndex(pace, tp) { const ratio = tp / pace; return PACE_ZONE_CUTS.filter(c => ratio >= c).length; }

  /** [slowest, fastest] pace in sec/km of each zone; null is an open end. */
  function paceZoneBounds(tp) { const b = PACE_ZONE_CUTS.map(c => tp / c); return [[null, b[0]], [b[0], b[1]], [b[1], b[2]], [b[2], b[3]], [b[3], b[4]], [b[4], null]]; }

  /** Seconds in each of the six zones across runs, from each run's kilometre splits plus the part-kilometre left over
      (which is the whole run when it has no splits). */
  function paceZones(runs, tp) {
    const z = [0, 0, 0, 0, 0, 0];
    for (const r of runs || []) {
      let t = 0, d = 0;
      for (const s of Array.isArray(r.splits) ? r.splits : []) if (s && s.sec > 0) { z[paceZoneIndex(s.sec, tp)] += s.sec; t += s.sec; d += 1000; }
      const remD = (r.distanceM || 0) - d, remT = (r.movingSec || 0) - t;
      if (remD >= 100 && remT > 0) z[paceZoneIndex(remT / (remD / 1000), tp)] += remT;
    }
    return z.map(Math.round);
  }

  function sampleIdx(n, max) { if (n <= max) return Array.from({ length: n }, (_, i) => i); return Array.from({ length: max }, (_, i) => Math.round((i * (n - 1)) / (max - 1))); }

  /** Pace per point over a +/- window of moving time, so the chart isn't jagged. */
  function smoothPace(dist, mov, i, win = 6) {
    const a = Math.max(0, i - win), b = Math.min(dist.length - 1, i + win), dd = dist[b] - dist[a], dt = mov[b] - mov[a];
    return dd > 5 && dt > 0 ? Math.round(dt / (dd / 1000)) : null;
  }

  /**
   * Build a run from points.
   * meta: { name, sport, gear, calories, sourceFormat, fileHash, maxHr, startTime (ISO, optional override) }
   * Returns { ok:true, run } or { ok:false, reason }.
   */
  function buildRun(points, meta = {}) {
    if (!isRunSport(meta.sport)) return { ok: false, reason: `not a run (${meta.sport})` };
    const { pts, dist, mov } = track(points || []);
    if (pts.length < 2) return { ok: false, reason: 'no usable track points' };
    const distanceM = dist.at(-1), movingSec = Math.round(mov.at(-1)), elapsedSec = Math.round((pts.at(-1).t - pts[0].t) / 1000);
    if (distanceM < 100) return { ok: false, reason: 'distance under 100 m' };
    if (movingSec < 30) return { ok: false, reason: 'moving time under 30 s' };

    const hrs = pts.map(p => p.hr).filter(h => h > 30 && h < 250);
    const cads = pts.map(p => p.cad).filter(c => c > 0);
    let cadence = cads.length ? avg(cads) : null;
    if (cadence != null && cadence < 120) cadence *= 2;                       // FIT stores running cadence per leg
    const start = new Date(meta.startTime || pts[0].t);
    const d = start;
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const hist = hrHist(pts, mov), hz = hist ? { ...zonesFromHist(hist, meta.maxHr || 190), hist } : null;       // z1..z5 at the default max; hist lets any max be applied
    const idx = sampleIdx(pts.length, MAX_STREAM);
    const gps = idx.filter(i => pts[i].lat != null && pts[i].lon != null);
    const run = {
      date, startTime: start.toISOString(), name: meta.name || null, distanceM: Math.round(distanceM), movingSec, elapsedSec,
      avgHr: hrs.length ? Math.round(avg(hrs)) : null, maxHr: hrs.length ? Math.max(...hrs) : null,
      cadence: cadence != null ? Math.round(cadence) : null, elevGainM: elevationGain(pts), calories: meta.calories ?? null, gear: meta.gear || null,
      splits: splits(pts, dist, mov), hrZones: hz, bestEfforts: bestEfforts(dist, mov),
      route: gps.length > 1 ? gps.map(i => [+pts[i].lat.toFixed(5), +pts[i].lon.toFixed(5)]) : null,
      streams: { dist: idx.map(i => Math.round(dist[i])), pace: idx.map(i => smoothPace(dist, mov, i)), hr: idx.map(i => pts[i].hr || null),
        ele: idx.map(i => (pts[i].ele != null ? Math.round(pts[i].ele * 10) / 10 : null)), cad: idx.map(i => (pts[i].cad ? Math.round(pts[i].cad < 120 ? pts[i].cad * 2 : pts[i].cad) : null)) },
      fileHash: meta.fileHash, sourceFormat: meta.sourceFormat,
    };
    if (!run.streams.ele.some(v => v != null)) run.streams.ele = idx.map(() => null);
    return { ok: true, run };
  }

  /** Summary-only run (Strava activities.csv row, no track). */
  function buildSummaryRun(row) {
    const distanceM = Math.round(row.distanceM || 0), movingSec = Math.round(row.movingSec || 0);
    if (distanceM < 100 || movingSec < 30) return { ok: false, reason: 'row has no usable distance/time' };
    const d = new Date(row.startTime), pad = (n) => String(n).padStart(2, '0');
    return { ok: true, run: { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, startTime: d.toISOString(), name: row.name || null, distanceM, movingSec,
      elapsedSec: row.elapsedSec ? Math.round(row.elapsedSec) : null, avgHr: row.avgHr ? Math.round(row.avgHr) : null, maxHr: row.maxHr ? Math.round(row.maxHr) : null,
      cadence: null, elevGainM: row.elevGainM ?? null, calories: row.calories ? Math.round(row.calories) : null, gear: row.gear || null,
      splits: null, hrZones: null, bestEfforts: null, route: null, streams: null, fileHash: row.fileHash, sourceFormat: 'csv' } };
  }

  const api = { buildRun, buildSummaryRun, isRunSport, haversine, track, elevationGain, splits, bestEfforts, hrZones, hrHist, zonesFromHist, zoneBounds, thresholdPace, paceZoneIndex, paceZoneBounds, paceZones, PACE_ZONE_CUTS, BEST_TARGETS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.Grid = root.Grid || {}).runParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
