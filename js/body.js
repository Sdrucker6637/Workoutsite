/* Body composition: Apple Health import, storage, trends, strength correlation and the adaptive
 * training layer. Pure logic — no DOM. The generator (engine.js) and the progression recommender
 * read WT.bodyInsights().adjust; the Progress → Body screen reads everything else.
 *
 * Storage (inside WT.db, so backups include it):
 *   WT.db.body = {
 *     samples: [{ id, type, v, t, src, imp }],   // v is canonical: kg for weight/lean/muscle, % for fat, cm for waist
 *     sync: { url, lastSuccess, lastAttempt, lastError, lastStatus, fingerprint, lastResult, everReceived },
 *   }
 * Nothing here ever invents a measurement: a type with no samples simply doesn't exist for the UI.
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  const B = (WT.body = WT.body || {});
  const KG_PER_LB = 0.45359237;
  const DAY = 864e5;

  /* ═════════════════════ TYPES ═════════════════════ */
  /**
   * kind: 'measured' — read directly by the scale (weight)
   *       'estimate' — bioelectrical-impedance estimate from the scale (fat %, lean, muscle)
   *       'calculated' — derived from other values (BMI)
   */
  B.TYPES = {
    weight: { name: 'Weight', short: 'Weight', kind: 'measured', dim: 'mass', range: [20, 350], min28: 0.6 },
    fat: { name: 'Body fat', short: 'Body fat', kind: 'estimate', dim: 'pct', range: [2, 70], min28: 0.6 },
    lean: { name: 'Lean body mass', short: 'Lean mass', kind: 'estimate', dim: 'mass', range: [15, 200], min28: 0.6 },
    bmi: { name: 'BMI', short: 'BMI', kind: 'calculated', dim: 'count', range: [10, 80], min28: 0.2 },
    muscle: { name: 'Skeletal muscle mass', short: 'Skeletal muscle', kind: 'estimate', dim: 'mass', range: [10, 120], min28: 0.5 },
    waist: { name: 'Waist circumference', short: 'Waist', kind: 'measured', dim: 'length', range: [40, 200], min28: 1.5 },
  };
  B.KIND_LABEL = { measured: 'Measured', estimate: 'Scale estimate', calculated: 'Calculated' };
  // Names Apple Health / Shortcuts / HealthKit use for each type (lower-cased, punctuation stripped).
  const ALIASES = {
    weight: ['weight', 'body mass', 'bodymass', 'hkquantitytypeidentifierbodymass', 'body weight'],
    fat: ['body fat percentage', 'body fat', 'bodyfat', 'bodyfatpercentage', 'fat', 'hkquantitytypeidentifierbodyfatpercentage', 'body fat %'],
    lean: ['lean body mass', 'leanbodymass', 'lean mass', 'hkquantitytypeidentifierleanbodymass'],
    bmi: ['body mass index', 'bmi', 'bodymassindex', 'hkquantitytypeidentifierbodymassindex'],
    muscle: ['skeletal muscle mass', 'skeletal muscle', 'muscle mass', 'skeletalmusclemass'],
    waist: ['waist circumference', 'waist', 'waistcircumference', 'hkquantitytypeidentifierwaistcircumference'],
  };
  const TYPE_BY_ALIAS = {};
  Object.entries(ALIASES).forEach(([t, list]) => list.forEach((a) => (TYPE_BY_ALIAS[a] = t)));
  B.typeOf = function (name) {
    const k = String(name || '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/[^a-z0-9% ]/g, '').replace(/\s+/g, ' ').trim();
    return TYPE_BY_ALIAS[k] || TYPE_BY_ALIAS[k.replace(/ /g, '')] || null;
  };

  /* ═════════════════════ STORE ═════════════════════ */
  B.normalize = function (b) {
    b = b && typeof b === 'object' ? b : {};
    b.samples = Array.isArray(b.samples) ? b.samples.filter((s) => s && B.TYPES[s.type] && isFinite(+s.v) && !isNaN(Date.parse(s.t))) : [];
    b.sync = Object.assign({ url: '', lastSuccess: null, lastAttempt: null, lastError: null, lastStatus: null, fingerprint: null, lastResult: null, everReceived: false }, b.sync || {});
    return b;
  };
  const db = () => (WT.db.body = B.normalize(WT.db.body));
  B.samples = (type) => db().samples.filter((s) => !type || s.type === type).sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  B.hasData = () => db().samples.length > 0;
  B.availableTypes = () => Object.keys(B.TYPES).filter((t) => db().samples.some((s) => s.type === t));

  /* ═════════════════════ UNITS ═════════════════════ */
  const unit = () => (WT.db && WT.db.profile && WT.db.profile.unit) || 'lb';
  /** Canonical → display value for the user's unit. */
  B.display = function (type, v) {
    const dim = B.TYPES[type].dim;
    if (dim === 'mass') return unit() === 'kg' ? v : v / KG_PER_LB;
    if (dim === 'length') return unit() === 'kg' ? v : v / 2.54;
    return v;
  };
  B.unitLabel = function (type) {
    const dim = B.TYPES[type].dim;
    return dim === 'mass' ? unit() : dim === 'pct' ? '%' : dim === 'length' ? (unit() === 'kg' ? 'cm' : 'in') : '';
  };
  /** Format a canonical value for display. delta=true prefixes the sign. */
  B.fmt = function (type, v, opts) {
    opts = opts || {};
    if (v == null || !isFinite(v)) return '—';
    const d = B.display(type, v);
    const dp = opts.dp != null ? opts.dp : 1;
    let s = Math.abs(d) < 0.05 && opts.delta ? '0' : (Math.round(d * 10 ** dp) / 10 ** dp).toFixed(dp);
    if (opts.delta && d > 0.049) s = '+' + s;
    if (opts.delta && d < -0.049) s = '−' + s.replace('-', '');
    const u = B.unitLabel(type);
    // A change in body fat is in percentage points, not percent.
    return opts.noUnit || !u ? s : s + (u === '%' ? (opts.delta ? ' pts' : '%') : ' ' + u);
  };
  /** Parse "185.2", "185,2", "185.2 lb", "21.5 %" with an optional separate unit → canonical value. */
  B.toCanonical = function (type, value, unitStr) {
    const raw = String(value == null ? '' : value).trim();
    const m = raw.match(/^([-+]?\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!m) return null;
    let v = parseFloat(m[1].replace(',', '.'));
    if (!isFinite(v)) return null;
    const u = String(unitStr || m[2] || '').toLowerCase().replace(/\./g, '').trim();
    const dim = B.TYPES[type].dim;
    if (dim === 'mass') {
      if (/^(lb|lbs|pound|pounds)$/.test(u)) v *= KG_PER_LB;
      else if (/^(st|stone)$/.test(u)) v *= 6.35029318;
      else if (/^(g|gram|grams)$/.test(u)) v /= 1000;
      else if (!u || /^(kg|kgs|kilogram|kilograms)$/.test(u)) {
        /* kg */
      } else return null;
    } else if (dim === 'pct') {
      // HealthKit stores 0.215 for 21.5 %; Shortcuts may show either form.
      if (v > 0 && v < 1.5) v *= 100;
    } else if (dim === 'length') {
      if (/^(in|inch|inches|")$/.test(u)) v *= 2.54;
      else if (/^(m|meter|meters)$/.test(u)) v *= 100;
      else if (/^(mm)$/.test(u)) v /= 10;
    }
    return v;
  };

  /* ═════════════════════ PARSING ═════════════════════ */
  /**
   * Accepts what an Apple Shortcut (or a future native helper) produces:
   *  1. JSON: { app: 'forge-health', generatedAt, samples: [{ type, value, unit, date, source }] } (or a bare array)
   *  2. Lines: "Type | Value | Unit | Date | Source" separated by | ; or tab. An optional header line
   *     "forge-health | 1 | <generated-at>" is recognised. Blank lines are ignored.
   * Returns { samples, rejected: [{line, reason}], meta: { generatedAt, header } }. Never fills gaps.
   */
  B.parse = function (input) {
    const out = { samples: [], rejected: [], meta: { generatedAt: null, header: false } };
    if (input == null) return out;
    let obj = null;
    if (typeof input === 'object') obj = input;
    else {
      const text = String(input).replace(/^﻿/, '').trim();
      if (!text) return out;
      if (/^[\[{]/.test(text)) {
        try {
          obj = JSON.parse(text);
        } catch (e) {
          out.rejected.push({ line: text.slice(0, 60), reason: 'Invalid JSON' });
          return out;
        }
      } else return parseLines(text, out);
    }
    const list = Array.isArray(obj) ? obj : obj.samples || obj.data || [];
    if (!Array.isArray(obj)) out.meta.generatedAt = obj.generatedAt || obj.exportedAt || null;
    out.meta.header = !Array.isArray(obj) && (obj.app === 'forge-health' || !!obj.samples);
    list.forEach((r) => addRow(out, r && r.type, r && (r.value != null ? r.value : r.v), r && r.unit, r && (r.date || r.startDate || r.t), r && (r.source || r.src), JSON.stringify(r).slice(0, 80)));
    return out;
  };
  function parseLines(text, out) {
    text.split(/\r?\n/).forEach((line) => {
      const l = line.trim();
      if (!l) return;
      const parts = l.split(/\s*[|;\t]\s*/);
      if (/^forge[- ]?health$/i.test(parts[0])) {
        out.meta.header = true;
        out.meta.generatedAt = parts[2] || parts[1] || null;
        return;
      }
      if (parts.length < 3) return out.rejected.push({ line: l.slice(0, 80), reason: 'Expected Type | Value | Unit | Date' });
      // Allow "Type | Value Unit | Date | Source" (value and unit together) as well as the 5-field form.
      const valueHasUnit = /^[-+]?\d+(?:[.,]\d+)?\s*[a-z%]+$/i.test(parts[1]) && parts.length <= 4;
      if (valueHasUnit) addRow(out, parts[0], parts[1], '', parts[2], parts[3], l);
      else addRow(out, parts[0], parts[1], parts[2], parts[3], parts[4], l);
    });
    return out;
  }
  function parseDate(d) {
    if (d == null || d === '') return null;
    let s = String(d).trim();
    // "2026-11-30 07:12:00 +0000" → ISO
    s = s.replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*([+-]\d{2}):?(\d{2})$/, '$1T$2$3:$4');
    s = s.replace(/^(\d{4}-\d{2}-\d{2}) (\d)/, '$1T$2');
    const t = Date.parse(s);
    return isNaN(t) ? null : t;
  }
  function addRow(out, typeName, value, unitStr, date, source, raw) {
    const type = B.typeOf(typeName);
    if (!type) return out.rejected.push({ line: String(raw).slice(0, 80), reason: `Unknown measurement “${typeName || ''}”` });
    const v = B.toCanonical(type, value, unitStr);
    if (v == null) return out.rejected.push({ line: String(raw).slice(0, 80), reason: 'Unreadable value or unit' });
    const t = parseDate(date);
    if (t == null) return out.rejected.push({ line: String(raw).slice(0, 80), reason: 'Missing or unreadable date' });
    if (t > Date.now() + 36e5) return out.rejected.push({ line: String(raw).slice(0, 80), reason: 'Date is in the future' });
    const [lo, hi] = B.TYPES[type].range;
    if (!(v >= lo && v <= hi)) return out.rejected.push({ line: String(raw).slice(0, 80), reason: `${B.TYPES[type].name} out of plausible range` });
    out.samples.push({ type, v: Math.round(v * 1000) / 1000, t: new Date(t).toISOString(), src: source ? String(source).slice(0, 60) : '' });
  }

  /* ═════════════════════ MERGE (dedupe) ═════════════════════ */
  const TOL = { weight: 0.06, lean: 0.06, muscle: 0.06, fat: 0.06, bmi: 0.06, waist: 0.3 };
  /**
   * Add parsed samples without duplicates. Two samples are the same reading when the type matches,
   * their timestamps are within 90 s (payloads may round seconds differently) and values agree within
   * rounding. Two distinct readings on the same day are both kept. Original timestamps are preserved.
   */
  B.merge = function (incoming) {
    const b = db();
    const byType = {};
    b.samples.forEach((s) => (byType[s.type] = byType[s.type] || []).push(s));
    const res = { added: 0, duplicates: 0, addedByType: {} };
    const imp = new Date().toISOString();
    (incoming || []).forEach((s) => {
      const list = (byType[s.type] = byType[s.type] || []);
      const t = Date.parse(s.t);
      const dup = list.some((x) => Math.abs(Date.parse(x.t) - t) <= 90e3 && Math.abs(x.v - s.v) <= TOL[s.type]);
      if (dup) return res.duplicates++;
      const rec = { id: WT.uid(), type: s.type, v: s.v, t: s.t, src: s.src || '', imp };
      list.push(rec);
      b.samples.push(rec);
      res.added++;
      res.addedByType[s.type] = (res.addedByType[s.type] || 0) + 1;
    });
    if (res.added) {
      b.samples.sort((a, c) => Date.parse(a.t) - Date.parse(c.t));
      B.invalidate();
    }
    return res;
  };
  /** Parse + merge + record. Returns a result the UI can describe. */
  B.importText = function (text, origin) {
    const p = B.parse(text);
    const m = B.merge(p.samples);
    const b = db();
    const result = { origin: origin || 'paste', at: new Date().toISOString(), received: p.samples.length, added: m.added, duplicates: m.duplicates, rejected: p.rejected.length, rejectedSample: p.rejected.slice(0, 3), addedByType: m.addedByType, generatedAt: p.meta.generatedAt, header: p.meta.header };
    if (p.samples.length) b.sync.everReceived = true;
    b.sync.lastResult = result;
    WT.save();
    return result;
  };
  B.removeAll = function () {
    const b = db();
    b.samples = [];
    b.sync.fingerprint = null;
    b.sync.lastResult = null;
    b.sync.everReceived = false;
    B.invalidate();
    WT.save(true);
  };

  /* ═════════════════════ SYNC (Shortcut → GitHub Gist → Forge) ═════════════════════ */
  /** Resolve what the user pasted (gist URL, gist id, or any HTTPS URL returning the payload). */
  B.resolveSource = function (src) {
    src = String(src || '').trim();
    if (!src) return null;
    let m = src.match(/^(?:https?:\/\/)?gist\.github(?:usercontent)?\.com\/(?:[^/]+\/)?([0-9a-f]{20,40})/i) || src.match(/^([0-9a-f]{20,40})$/i);
    if (m) return { kind: 'gist', id: m[1], url: `https://api.github.com/gists/${m[1]}` };
    m = src.match(/^https?:\/\/api\.github\.com\/gists\/([0-9a-f]{20,40})/i);
    if (m) return { kind: 'gist', id: m[1], url: src };
    if (/^https:\/\//i.test(src)) return { kind: 'url', url: src };
    return null;
  };
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + ':' + s.length;
  };
  let inflight = null;
  /**
   * Fetch the payload and import anything new. Statuses:
   * 'not-configured' | 'synced' (new data) | 'unchanged' | 'empty' (reached, but no measurements — usually a
   * Health permission problem) | 'error'. Safe to call repeatedly; one request at a time.
   */
  B.sync = function (opts) {
    opts = opts || {};
    if (inflight) return inflight;
    const b = db();
    const src = B.resolveSource(b.sync.url);
    if (!src) return Promise.resolve({ status: 'not-configured' });
    const fetchFn = opts.fetch || (globalThis.fetch && globalThis.fetch.bind(globalThis));
    if (!fetchFn) return Promise.resolve({ status: 'error', error: 'This browser cannot fetch.' });
    b.sync.lastAttempt = new Date().toISOString();
    const run = async () => {
      try {
        if (globalThis.navigator && navigator.onLine === false) throw Object.assign(new Error('You’re offline. Forge will check again when you reconnect.'), { soft: true });
        const res = await fetchFn(src.url, { cache: 'no-store', headers: src.kind === 'gist' ? { Accept: 'application/vnd.github+json' } : {} });
        if (!res.ok) throw new Error(res.status === 404 ? 'Sync source not found — check the gist link.' : res.status === 403 || res.status === 429 ? 'GitHub is rate-limiting requests. Forge will try again later.' : `Sync source returned HTTP ${res.status}.`);
        let text;
        if (src.kind === 'gist') {
          const g = await res.json();
          const files = Object.values((g && g.files) || {});
          const f = files.find((x) => /forge[-_ ]?health/i.test(x.filename)) || files[0];
          if (!f) throw new Error('The gist has no files.');
          text = f.content || '';
          if (f.truncated && f.raw_url) {
            const r2 = await fetchFn(f.raw_url, { cache: 'no-store' });
            if (!r2.ok) throw new Error('Could not download the full gist file.');
            text = await r2.text();
          }
        } else text = await res.text();
        const fp = hash(text);
        b.sync.lastSuccess = new Date().toISOString();
        b.sync.lastError = null;
        if (fp === b.sync.fingerprint && !opts.force) {
          b.sync.lastStatus = 'unchanged';
          WT.save();
          return { status: 'unchanged' };
        }
        const r = B.importText(text, 'sync');
        b.sync.fingerprint = fp;
        b.sync.lastStatus = r.received === 0 ? 'empty' : r.added ? 'synced' : 'unchanged';
        WT.save();
        return Object.assign({ status: b.sync.lastStatus }, r);
      } catch (e) {
        b.sync.lastError = e.message || String(e);
        b.sync.lastStatus = 'error';
        WT.save();
        return { status: 'error', error: b.sync.lastError, soft: !!e.soft };
      }
    };
    // Cleared after settling (not in a finally): a failure before the first await would otherwise
    // clear the guard before it is assigned and leave every later sync returning the stale result.
    const p = run();
    inflight = p;
    p.then(() => inflight === p && (inflight = null));
    return p;
  };

  /* ═════════════════════ AGGREGATION ═════════════════════ */
  const pad = (n) => String(n).padStart(2, '0');
  B.dayKey = (d) => {
    const x = new Date(d);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  };
  const keyToDate = (k) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  };
  /** One value per local day (mean of that day's readings) — multiple weigh-ins on a day don't over-count. */
  B.daily = function (type) {
    const map = {};
    B.samples(type).forEach((s) => {
      const k = B.dayKey(s.t);
      (map[k] = map[k] || { k, sum: 0, n: 0, first: s.t, last: s.t }).sum += s.v;
      map[k].n++;
      map[k].last = s.t;
    });
    return Object.values(map)
      .sort((a, b) => (a.k < b.k ? -1 : 1))
      .map((d) => ({ k: d.k, date: keyToDate(d.k), v: d.sum / d.n, n: d.n }));
  };
  /** Trailing rolling mean over `days` calendar days; null when fewer than `minN` days have data. */
  B.rolling = function (daily, days, minN) {
    return daily.map((d, i) => {
      let sum = 0, n = 0;
      for (let j = i; j >= 0; j--) {
        if ((d.date - daily[j].date) / DAY > days - 1 + 1e-6) break;
        sum += daily[j].v;
        n++;
      }
      return { k: d.k, date: d.date, v: n >= minN ? sum / n : null, n };
    });
  };
  /** Average of daily values in the trailing window ending `end`. */
  B.windowAvg = function (type, days, end, minN) {
    end = end ? new Date(end) : new Date();
    const lo = WT.startOfDay(end).getTime() - (days - 1) * DAY;
    const hi = WT.startOfDay(end).getTime() + DAY;
    const pts = B.daily(type).filter((d) => d.date.getTime() >= lo && d.date.getTime() < hi);
    if (pts.length < (minN || 1)) return { v: null, n: pts.length };
    return { v: pts.reduce((a, d) => a + d.v, 0) / pts.length, n: pts.length };
  };
  /** Weekly (Mon-start) or monthly averages, newest first. */
  B.periods = function (type, by, count) {
    const groups = {};
    B.daily(type).forEach((d) => {
      const start = by === 'month' ? new Date(d.date.getFullYear(), d.date.getMonth(), 1) : WT.startOfWeek(d.date);
      const k = start.getTime();
      (groups[k] = groups[k] || { start, sum: 0, n: 0, readings: 0 }).sum += d.v;
      groups[k].n++;
      groups[k].readings += d.n;
    });
    const list = Object.values(groups)
      .sort((a, b) => b.start - a.start)
      .slice(0, count || 8)
      .map((g) => ({ start: g.start, v: g.sum / g.n, days: g.n, readings: g.readings }));
    list.forEach((g, i) => (g.delta = list[i + 1] ? g.v - list[i + 1].v : null));
    return list;
  };

  /* ═════════════════════ TRENDS ═════════════════════ */
  function regress(pts) {
    const n = pts.length;
    const mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
    let sxx = 0, sxy = 0;
    pts.forEach((p) => {
      sxx += (p.x - mx) ** 2;
      sxy += (p.x - mx) * (p.y - my);
    });
    // Theil–Sen slope (median of pairwise slopes): robust to a few odd weigh-ins at either end,
    // so a short burst of readings can't masquerade as a 4-week trend.
    const sl = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (pts[j].x > pts[i].x) sl.push((pts[j].y - pts[i].y) / (pts[j].x - pts[i].x));
    const med = (a) => { a.sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
    const slope = sl.length ? med(sl) : sxx ? sxy / sxx : 0;
    const icpt = med(pts.map((p) => p.y - slope * p.x));
    const sse = pts.reduce((a, p) => a + (p.y - (icpt + slope * p.x)) ** 2, 0);
    const sd = n > 2 ? Math.sqrt(sse / (n - 2)) : 0;
    const se = sxx && n > 2 ? sd / Math.sqrt(sxx) : Infinity;
    return { slope, icpt, se, sd };
  }
  /**
   * Sustained trend over the last `window` days (default 28) from DAILY values (one per day).
   * Needs ≥ 6 days of data spanning ≥ 14 days. A trend counts only when the 28-day change is larger
   * than the type's minimum meaningful change AND clearly larger than day-to-day noise (≥ 2 × SE).
   * The most recent half must not point the other way — so one odd weigh-in never flips a trend.
   */
  B.trend = function (type, opts) {
    opts = opts || {};
    const window = opts.window || 28;
    const end = WT.startOfDay(opts.now || new Date()).getTime() + DAY;
    const pts = B.daily(type).filter((d) => d.date.getTime() >= end - window * DAY && d.date.getTime() < end);
    const base = { type, dir: 'insufficient', n: pts.length, span: 0, perWeek: null, change: null, noise: null };
    if (!pts.length) return Object.assign(base, { reason: 'No readings in the last 4 weeks' });
    const span = Math.round((pts[pts.length - 1].date - pts[0].date) / DAY);
    base.span = span;
    if (pts.length < 6 || span < 14) return Object.assign(base, { reason: `${pts.length} day${pts.length === 1 ? '' : 's'} of readings over ${span} days — need at least 6 days across 2 weeks` });
    const t0 = pts[0].date.getTime();
    const xy = pts.map((d) => ({ x: (d.date.getTime() - t0) / DAY, y: d.v }));
    const r = regress(xy);
    const change = r.slope * window;
    const min = B.TYPES[type].min28;
    let dir = Math.abs(change) >= min && Math.abs(r.slope) >= 2 * r.se ? (change < 0 ? 'down' : 'up') : 'stable';
    if (dir !== 'stable') {
      const recent = xy.filter((p) => p.x >= xy[xy.length - 1].x - window / 2);
      if (recent.length >= 4) {
        const r2 = regress(recent);
        if (Math.sign(r2.slope) !== Math.sign(r.slope) && Math.abs(r2.slope * window) >= min) dir = 'stable';
      }
    }
    return Object.assign(base, { dir, perWeek: r.slope * 7, change, noise: r.sd, from: r.icpt, to: r.icpt + r.slope * xy[xy.length - 1].x });
  };

  /** Latest reading + 7/30-day averages + 30-day change for a type. */
  B.summary = function (type, now) {
    const s = B.samples(type);
    if (!s.length) return null;
    const last = s[s.length - 1];
    const a7 = B.windowAvg(type, 7, now, 3);
    const a30 = B.windowAvg(type, 30, now, 8);
    const prev = B.windowAvg(type, 7, new Date((now ? new Date(now) : new Date()).getTime() - 30 * DAY), 3);
    return { type, latest: last, a7: a7.v, n7: a7.n, a30: a30.v, n30: a30.n, change30: a7.v != null && prev.v != null ? a7.v - prev.v : null, trend: B.trend(type, { now }) };
  };

  /** Fat mass (calculated) per day where both weight and fat % exist on the same day. */
  B.derivedDaily = function (kind) {
    const w = Object.fromEntries(B.daily('weight').map((d) => [d.k, d]));
    return B.daily('fat')
      .filter((d) => w[d.k])
      .map((d) => ({ k: d.k, date: d.date, v: kind === 'fatmass' ? (w[d.k].v * d.v) / 100 : w[d.k].v * (1 - d.v / 100), n: 1 }));
  };

  /* ═════════════════════ STRENGTH & TRAINING SIGNALS ═════════════════════ */
  /**
   * Compare each lift's recent performance (last 21 days) with the 5 weeks before it.
   * Weighted lifts use estimated 1RM; bodyweight lifts use best reps. ±3 % counts as stable.
   */
  B.strength = function (now) {
    now = now ? new Date(now).getTime() : Date.now();
    const recentFrom = now - 21 * DAY, priorFrom = now - 56 * DAY;
    const lifts = [];
    (WT.trackedExercises ? WT.trackedExercises() : []).forEach(({ ex }) => {
      const tt = WT.trackType(ex);
      if (tt !== 'weight' && tt !== 'reps') return;
      const hist = WT.exerciseHistory(ex.id).filter((h) => {
        const t = new Date(h.date).getTime();
        return t >= priorFrom && t <= now;
      });
      const val = (h) => (h.metrics.topWeight > 0 ? h.metrics.e1rm : h.metrics.bestReps);
      const recent = hist.filter((h) => new Date(h.date).getTime() >= recentFrom).map(val).filter((v) => v > 0);
      const prior = hist.filter((h) => new Date(h.date).getTime() < recentFrom).map(val).filter((v) => v > 0);
      if (!recent.length || !prior.length) return;
      const r = recent.reduce((a, v) => a + v, 0) / recent.length, p = prior.reduce((a, v) => a + v, 0) / prior.length;
      const pct = (r - p) / p;
      lifts.push({ id: ex.id, name: ex.name, pct, dir: pct > 0.03 ? 'up' : pct < -0.03 ? 'down' : 'stable' });
    });
    const up = lifts.filter((l) => l.dir === 'up').length, down = lifts.filter((l) => l.dir === 'down').length;
    const n = lifts.length;
    let status = 'insufficient';
    if (n >= 2) {
      if (down >= 2 && down > up && down / n >= 0.4) status = 'declining';
      else if (up >= 2 && up > down && up / n >= 0.4) status = 'improving';
      else status = 'stable';
    }
    return { status, n, up, down, stable: n - up - down, lifts: lifts.sort((a, b) => a.pct - b.pct) };
  };

  /** Sessions, missed rep targets and "hard" ratings over the last 4 weeks. */
  B.training = function (now) {
    now = now ? new Date(now).getTime() : Date.now();
    const p = WT.db.profile;
    const ss = WT.db.history.filter((s) => {
      const t = new Date(s.endedAt || s.startedAt).getTime();
      return t <= now && t > now - 28 * DAY;
    });
    const strength = ss.filter((s) => s.type !== 'cardio').length;
    const perWeek = strength / 4;
    let entries = 0, missed = 0, hard = 0, rated = 0;
    ss.filter((s) => new Date(s.endedAt || s.startedAt).getTime() > now - 14 * DAY).forEach((s) =>
      s.exercises.forEach((e) => {
        if (e.skipped || !e.repMin) return;
        const plain = (e.sets || []).filter((x) => x.done && !WT.isStagedSet(x) && +x.r > 0);
        if (!plain.length) return;
        entries++;
        if (plain.filter((x) => +x.r < e.repMin).length >= Math.ceil(plain.length / 2)) missed++;
        if (e.effort) {
          rated++;
          if (e.effort === 'hard') hard++;
        }
      })
    );
    const sets = (from, to) => WT.db.history.filter((s) => { const t = new Date(s.endedAt || s.startedAt).getTime(); return t > now - from * DAY && t <= now - to * DAY; }).reduce((a, s) => a + ((s.totals && s.totals.sets) || 0), 0);
    return { sessions28: ss.length, strength28: strength, perWeek, target: p.strengthPerWeek || 3, consistency: perWeek / (p.strengthPerWeek || 3), entries14: entries, missed14: missed, hardShare: rated >= 4 ? hard / rated : null, setsRecent: sets(14, 0), setsPrior: sets(28, 14) };
  };

  /** Two-week sets per muscle group against weekly targets → bounded selection bias for balance. */
  B.balance = function (now) {
    const hist = WT.db.history.filter((s) => new Date(s.endedAt || s.startedAt).getTime() > (now ? new Date(now).getTime() : Date.now()) - 14 * DAY);
    if (hist.filter((s) => s.type !== 'cardio').length < 3) return { bias: {}, behind: [], ahead: [], enough: false };
    const load = WT.muscleLoad(24 * 14, now ? new Date(now).getTime() : undefined);
    const groups = {};
    Object.entries(WT.MUSCLES).forEach(([m, info]) => {
      if (info.group === 'cardio') return;
      const g = (groups[info.group] = groups[info.group] || { done: 0, target: 0 });
      g.done += load[m] || 0;
      g.target += WT.weeklyTarget(m) * 2;
    });
    const bias = {}, behind = [], ahead = [];
    Object.entries(groups).forEach(([g, v]) => {
      const ratio = v.target ? v.done / v.target : 1;
      bias[g] = WT.clamp((1 - ratio) * 2.5, -1.5, 2);
      if (ratio < 0.5) {
        // Clearly neglected: an extra nudge so goal-priority bonuses elsewhere can't keep crowding it out.
        bias[g] += 1;
        behind.push({ g, done: v.done, target: v.target });
      }
      if (ratio > 1.4) ahead.push({ g, done: v.done, target: v.target });
    });
    return { bias, behind, ahead, enough: true };
  };

  /** Weekly strength index (100 = each lift's first week in the range) for charting against body data. */
  B.strengthIndex = function (weeks) {
    weeks = weeks || 26;
    const from = WT.startOfWeek(new Date()).getTime() - (weeks - 1) * 7 * DAY;
    const per = {};
    (WT.trackedExercises ? WT.trackedExercises() : []).forEach(({ ex }) => {
      if (WT.trackType(ex) !== 'weight') return;
      const base = {};
      WT.exerciseHistory(ex.id).forEach((h) => {
        const t = new Date(h.date);
        if (t.getTime() < from || !(h.metrics.e1rm > 0)) return;
        const wk = WT.startOfWeek(t).getTime();
        if (base.v == null) base.v = h.metrics.e1rm;
        (per[wk] = per[wk] || []).push((h.metrics.e1rm / base.v) * 100);
      });
    });
    return Object.entries(per)
      .map(([k, arr]) => ({ date: new Date(+k + 3.5 * DAY), v: arr.reduce((a, x) => a + x, 0) / arr.length, n: arr.length }))
      .sort((a, b) => a.date - b.date);
  };

  /* ═════════════════════ INSIGHTS & ADAPTIVE PLAN ═════════════════════ */
  let cache = null;
  B.invalidate = () => (cache = null);
  const NEUTRAL = () => ({ volumeFactor: 1, conditioning: 0, heavyBias: 1, burnoutBias: 1, holdProgression: false, resistanceFirst: false, groupBias: {} });
  const DIR_WORD = { down: 'decreasing', up: 'increasing', stable: 'stable' };
  const fmtCh = (t) => (t && t.change != null ? `${B.fmt(t.type, t.change, { delta: true })} over 4 weeks` : '');

  /**
   * The single source of truth for "how is the body responding to training". Pure and cached per day.
   * Returns { scenario, title, summary, confidence, findings[], explanations[], adjust, trends, strength,
   * training, balance, data }. `adjust` is what the generator and recommender consume; every non-neutral
   * value is paired with an explanation that cites the data behind it.
   */
  WT.bodyInsights = function (opts) {
    opts = opts || {};
    const now = opts.now ? new Date(opts.now) : new Date();
    const b = db();
    const key = [B.dayKey(now), b.samples.length, b.samples.length ? b.samples[b.samples.length - 1].t : '', WT.db.history.length, WT.db.history.length ? WT.db.history[WT.db.history.length - 1].endedAt : '', WT.db.profile.unit, WT.db.profile.strengthPerWeek].join('|');
    if (!opts.now && cache && cache.key === key) return cache.value;
    const value = compute(now);
    if (!opts.now) cache = { key, value };
    return value;
  };

  function compute(now) {
    const trends = { weight: B.trend('weight', { now }), fat: B.trend('fat', { now }), lean: B.trend('lean', { now }) };
    // Lean mass can be derived from weight × (1 − fat %) when the scale didn't send it — still an estimate.
    let leanDerived = false;
    if (trends.lean.dir === 'insufficient' && !B.samples('lean').length && B.samples('fat').length) {
      const saved = B.daily;
      const der = B.derivedDaily('lean');
      B.daily = (t) => (t === 'lean' ? der : saved(t));
      try {
        trends.lean = B.trend('lean', { now });
      } finally {
        B.daily = saved;
      }
      leanDerived = trends.lean.dir !== 'insufficient';
    }
    const strength = B.strength(now);
    const training = B.training(now);
    const balance = B.balance(now);
    const adjust = NEUTRAL();
    adjust.groupBias = balance.bias;
    const findings = [];
    const explanations = [];
    const wd = B.daily('weight');
    const recentDays = wd.filter((d) => d.date.getTime() > now.getTime() - 28 * DAY).length;
    const data = { days: wd.length, recentDays, readings: B.samples('weight').length, first: wd[0] ? wd[0].date : null, last: wd.length ? wd[wd.length - 1].date : null, leanDerived, sufficient: trends.weight.dir !== 'insufficient' };
    const w = trends.weight.dir, f = trends.fat.dir, l = trends.lean.dir, s = strength.status;
    const has = (t) => t.dir !== 'insufficient';
    const strengthTxt = strength.n >= 2 ? `${strength.up} of ${strength.n} tracked lifts improved, ${strength.down} declined (last 3 weeks vs the 5 before)` : null;
    let scenario = 'insufficient', title = 'Not enough body data yet', summary = '', confidence = 'low';

    if (!data.sufficient) {
      summary = B.hasData() ? `Trends need at least 6 weigh-in days spread over 2 weeks within the last 4 weeks (${trends.weight.reason || ''}). Until then, workouts use your training history only.` : 'No body measurements yet. Until they arrive, workouts use your training history only.';
    } else {
      confidence = trends.weight.n >= 14 ? 'moderate' : 'low';
      if (w === 'down' && l === 'down') {
        if (s === 'improving' || s === 'stable') {
          scenario = 'lean-variability';
          title = 'Losing weight; lean estimate dipping, strength holding';
          summary = `Weight is ${fmtCh(trends.weight)} and the scale’s lean-mass estimate is ${fmtCh(trends.lean)}, but your strength is ${s === 'improving' ? 'improving' : 'holding steady'}. Bioimpedance lean estimates move with hydration and glycogen, so this is more likely measurement variability than muscle loss. No training change — resistance work stays the priority.`;
          adjust.resistanceFirst = true;
          adjust.heavyBias = 1.1;
        } else {
          scenario = 'retention';
          title = 'Weight and lean estimate both falling';
          summary = `Weight is ${fmtCh(trends.weight)} and the lean-mass estimate is ${fmtCh(trends.lean)}. ${s === 'declining' ? 'Strength is also slipping, so' : 'There isn’t enough lift history to tell whether muscle is affected, so'} Forge is prioritizing resistance training for muscle retention and not adding cardio. A falling lean estimate is not proof of muscle loss.`;
          adjust.resistanceFirst = true;
          adjust.heavyBias = s === 'declining' ? 1 : 1.15;
          if (training.consistency < 0.75) findings.push({ kind: 'caution', text: `Only ${WT.fmtNum(WT.round(training.perWeek, 1))} strength sessions per week over the last 4 weeks against a plan of ${training.target}. Consistency matters more for muscle retention than any single workout.` });
        }
      } else if (has(trends.fat) && f === 'down' && w === 'stable') {
        scenario = 'recomp';
        title = 'Likely recomposition';
        summary = `Your weight is stable, but the body-fat estimate is ${fmtCh(trends.fat)}. That’s consistent with body recomposition — not a plateau. Keep training as you are, with steady progressive overload.`;
        confidence = trends.fat.n >= 10 ? 'moderate' : 'low';
      } else if (has(trends.fat) && f === 'down' && (s === 'stable' || s === 'improving')) {
        scenario = 'fat-loss-strong';
        title = 'Losing fat while keeping strength';
        summary = `Body-fat estimate ${fmtCh(trends.fat)}${w === 'down' ? `, weight ${fmtCh(trends.weight)}` : ''}, and strength is ${s === 'improving' ? 'improving' : 'maintained'}. Your current approach appears effective — no changes.`;
        adjust.resistanceFirst = w === 'down';
      } else if (w === 'up' && has(trends.fat) && f === 'up') {
        scenario = 'gaining-fat';
        title = 'Weight and body fat rising';
        summary = `Weight ${fmtCh(trends.weight)} and body-fat estimate ${fmtCh(trends.fat)}. Forge is adding one short conditioning finisher to full-body and leg sessions — not more workouts.${training.consistency < 0.75 ? ` Your recent consistency (${WT.fmtNum(WT.round(training.perWeek, 1))} sessions/week vs ${training.target} planned) is worth addressing first.` : ''}`;
        adjust.conditioning = 1;
      } else if (w === 'up' && (l === 'up' || (has(trends.fat) && f !== 'up'))) {
        scenario = 'lean-gain';
        title = 'Gaining weight without rising body fat';
        summary = `Weight ${fmtCh(trends.weight)}${l === 'up' ? ` and lean-mass estimate ${fmtCh(trends.lean)}` : ''}, while body fat is ${DIR_WORD[f] || 'not tracked'}. That pattern fits muscle gain. Keep progressing.`;
      } else if (w === 'down') {
        scenario = 'weight-loss';
        title = 'Weight trending down';
        summary = `Weight ${fmtCh(trends.weight)}${has(trends.fat) ? `; body-fat estimate ${DIR_WORD[f]}` : ''}${has(trends.lean) ? `; lean estimate ${DIR_WORD[l]}` : ''}. During a weight-loss phase Forge keeps resistance training first to protect muscle.`;
        adjust.resistanceFirst = true;
      } else {
        scenario = 'steady';
        title = 'No sustained change';
        summary = `Weight is stable${has(trends.fat) ? ` and the body-fat estimate is ${DIR_WORD[f]}` : ''} over the last 4 weeks. Day-to-day swings of about ±${B.fmt('weight', (trends.weight.noise || 0) * 1.5, { dp: 1 })} are normal and ignored. No adjustments.`;
      }
    }

    // Scenario E — performance declining across lifts: accumulated fatigue. Applies with or without body data.
    const missRate = training.entries14 >= 4 ? training.missed14 / training.entries14 : 0;
    const fatigued = s === 'declining' || (missRate >= 0.35 && training.missed14 >= 3);
    if (fatigued) {
      adjust.volumeFactor = scenario === 'retention' ? 0.9 : 0.85;
      adjust.heavyBias = Math.min(adjust.heavyBias, scenario === 'retention' ? 1 : 0.6);
      adjust.burnoutBias = 0.7;
      adjust.holdProgression = true;
      const why = s === 'declining' ? strengthTxt : `${training.missed14} of ${training.entries14} recent exercises fell short of their rep targets`;
      findings.unshift({ kind: 'caution', text: `Recent performance suggests accumulated fatigue: ${why}. Volume is reduced about ${Math.round((1 - adjust.volumeFactor) * 100)}% and load increases are paused until it recovers.` });
      if (scenario === 'insufficient') {
        scenario = 'fatigue';
        title = 'Performance dipping';
        summary = 'Strength has declined across several lifts. Forge is easing volume slightly rather than pushing intensity.';
      }
    } else if (s === 'improving') {
      findings.push({ kind: 'positive', text: `Strength is improving: ${strengthTxt}.` });
    } else if (s === 'stable' && strength.n >= 2) {
      findings.push({ kind: 'info', text: `Strength is stable: ${strengthTxt}.` });
    } else if (strength.n < 2) {
      findings.push({ kind: 'info', text: 'Not enough repeated lifts yet to judge strength trends (needs the same exercise logged in both the last 3 weeks and the 5 weeks before).' });
    }
    if (training.hardShare != null && training.hardShare >= 0.5 && !fatigued) findings.push({ kind: 'info', text: `You rated ${Math.round(training.hardShare * 100)}% of recently rated exercises as hard. Forge is watching for fatigue but hasn’t changed anything.` });

    // Explanations attached to generated workouts (only for adjustments that are actually active).
    if (scenario !== 'insufficient' && scenario !== 'fatigue') explanations.push({ id: 'body', text: summary });
    else if (!data.sufficient) explanations.push({ id: 'body', text: B.hasData() ? `Body data: not enough readings for a trend yet (${data.recentDays} day${data.recentDays === 1 ? '' : 's'} in the last 4 weeks). No body-based adjustments.` : 'Body data: none yet, so no body-based adjustments.' });
    if (fatigued) explanations.push({ id: 'fatigue', text: findings[0].text });
    if (balance.enough && balance.behind.length) explanations.push({ id: 'balance', text: `${balance.behind.map((x) => WT.GROUPS[x.g]).join(', ')} ${balance.behind.length === 1 ? 'is' : 'are'} behind on 2-week volume (${balance.behind.map((x) => `${WT.fmtNum(Math.round(x.done))}/${x.target} sets`).join(', ')}), so ${balance.behind.length === 1 ? 'it gets' : 'they get'} more weight where the workout type allows.` });

    return { scenario, title, summary, confidence, findings, explanations, adjust, trends, strength, training, balance, data, at: now.toISOString() };
  }

  /** The adjustments to apply for a generator call (neutral when the user turned adaptation off). */
  WT.adaptivePlan = function (settings) {
    if (WT.db.profile.adaptive === false || (settings && settings.adaptive === false)) return { off: true, adjust: NEUTRAL(), explanations: [] };
    return WT.bodyInsights();
  };
  B.NEUTRAL = NEUTRAL;
})();
