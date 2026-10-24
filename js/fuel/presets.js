/* Meal-preset quick-log parser. Pure functions (also loaded by node for tests).
   "S1"  "2x S1"  "S1 x2"  "S1 dinner"  "dinner 2x S1"  ->  { code, qty, slot } */
(function (root) {
  const SLOTS = { breakfast: 'breakfast', bfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack', snacks: 'snack' };

  function parseQuickLog(text) {
    const toks = String(text || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return null;
    let qty = 1, slot = null, code = null;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      let m;
      if ((m = t.match(/^(\d+(?:\.\d+)?)x$/))) { qty = +m[1]; continue; }          // 2x
      if ((m = t.match(/^x(\d+(?:\.\d+)?)$/))) { qty = +m[1]; continue; }          // x2
      if ((m = t.match(/^(\d+(?:\.\d+)?)$/)) && toks[i + 1] === 'x') { qty = +m[1]; i++; continue; } // 2 x
      if (t === 'x' && /^\d+(\.\d+)?$/.test(toks[i + 1] || '')) { qty = +toks[++i]; continue; }       // x 2
      if (SLOTS[t]) { slot = SLOTS[t]; continue; }
      if (/^[a-z0-9_]{1,12}$/.test(t) && !code) { code = t.toUpperCase(); continue; }
      return null;                                                                 // unparseable token
    }
    if (!code || !(qty > 0) || qty > 20) return null;
    return { code, qty, slot };
  }

  /** Autocomplete: presets whose code starts with, or name contains, the typed code. */
  function suggest(text, presets, limit) {
    const p = parseQuickLog(text);
    const q = (p ? p.code : String(text || '').trim().replace(/^\S*x\s+/i, '').split(/\s+/)[0] || '').toLowerCase();
    if (!q) return [];
    return presets.filter(x => x.code.toLowerCase().startsWith(q) || (q.length >= 3 && x.name.toLowerCase().includes(q)))
      .sort((a, b) => (b.code.toLowerCase() === q) - (a.code.toLowerCase() === q) || a.code.localeCompare(b.code)).slice(0, limit || 6);
  }

  /** Macros for a preset x qty, rounded the same way the API does. */
  function scale(p, qty) {
    return { calories: Math.round(p.calories * qty), protein: +(p.protein * qty).toFixed(1), carbs: +(p.carbs * qty).toFixed(1), fat: +(p.fat * qty).toFixed(1) };
  }

  /** Default meal slot by hour when the user doesn't say. */
  function slotByHour(h) { return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; }

  /** Several quick-log entries in one line: "B1, 2x L1 dinner, S2"  ->  ["B1", "2x L1 dinner", "S2"]. */
  function splitQuickLog(text) { return String(text || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean); }

  /** A short code for a meal typed without one: initials of its words ("Chicken Rice Bowl" -> CRB), or the first
      letters of a single word, with a number added when taken. `taken` is a Set of upper-case codes. */
  function autoCode(name, taken) {
    const words = String(name || '').toUpperCase().replace(/['’]/g, '').replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    const base = (words.length > 1 ? words.map(w => w[0]).join('') : (words[0] || 'MEAL').slice(0, 4)).slice(0, 10);
    let code = base, n = 2;
    while (taken && taken.has(code)) code = base + n++;
    return code;
  }

  const MEAL_WORDS = { b: 'breakfast', breakfast: 'breakfast', bfast: 'breakfast', l: 'lunch', lunch: 'lunch', d: 'dinner', dinner: 'dinner', s: 'snack', snack: 'snack', snacks: 'snack' };
  /** Rows pasted from a spreadsheet (tab separated) or typed as comma separated lines. Columns: code, name, calories,
      protein, carbs, fat, meal. The code may be left out (a line whose second cell is a number starts with the name).
      A header line is skipped. Returns [{ code, name, calories, protein, carbs, fat, slot }] as strings, nothing checked yet. */
  function parseMealRows(text) {
    const isNum = (v) => /^\d+(\.\d+)?$/.test(v);
    const clean = (v) => String(v == null ? '' : v).trim().replace(/\s*(kcal|cal|g)$/i, '');
    const rows = [];
    for (const line of String(text || '').split(/\r?\n/)) {
      if (!line.trim()) continue;
      const cells = (line.includes('\t') ? line.split('\t') : line.split(',')).map(c => c.trim());
      if (cells.length >= 2 && !/\d/.test(line) && /name|meal|code|calor|kcal|protein/i.test(line)) continue;        // header
      const nameOnly = cells.length < 2 || cells.slice(1).every(c => c === '');
      const hasCode = !nameOnly && /^[A-Za-z0-9_]{1,12}$/.test(cells[0]) && !isNum(clean(cells[1]));                // a code is one short word, followed by the name
      const [code, name, cal, pr, cb, ft, slot] = hasCode ? cells : ['', ...cells];
      rows.push({ code: hasCode ? String(code).toUpperCase() : '', name: name || '', calories: clean(cal), protein: clean(pr), carbs: clean(cb), fat: clean(ft), slot: MEAL_WORDS[String(slot || '').toLowerCase()] || '' });
    }
    return rows;
  }

  const api = { parseQuickLog, suggest, scale, slotByHour, splitQuickLog, autoCode, parseMealRows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else (root.Grid = root.Grid || {}).presets = api;
})(typeof window !== 'undefined' ? window : globalThis);
