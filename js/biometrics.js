/* Biometrics (Apple Watch via Apple Health): resting heart rate, daily active energy, workout summaries.
 * INFORMATIONAL ONLY — nothing in workout generation, loads, sets, reps or intensity reads this module, and it
 * never labels a single reading. See docs/ENHANCEMENT_CONTRACT.md and docs/BIOMETRICS_RESEARCH.md.
 *
 * Storage (inside WT.db, so backups include it; created on first import only):
 *   WT.db.health.bio = {
 *     rhr:      [{ t, v, src }],                                   // resting heart rate samples, bpm, original timestamps
 *     daily:    [{ d: 'YYYY-MM-DD', activeKcal, src, partial? }],  // one active-energy total per LOCAL day
 *     workouts: [{ start, end, durMin, kcal?, avgHr?, avgHrFrom?, kind?, src }],
 *   }
 * Daily activity and workout metrics are kept apart: a workout's energy is never added to a day's total.
 *
 * Input (lines, via js/health.js → B.parse, so one paste can mix body and biometric lines):
 *   forge-bio|1|<generated ISO>|count=<n>
 *   RestingHeartRate|58|count/min|<ISO>|Apple Watch
 *   ActiveEnergy|512.4|kcal|<day start ISO>|Apple Watch|end=<day end ISO>     (a daily total: spans ≥ 20 h)
 *   ActiveEnergyDay|512.4|kcal|2026-12-04|Apple Watch                          (explicit daily total)
 *   ActiveEnergy|12.3|kcal|<ISO>|Apple Watch                                   (raw sample: summed per day)
 *   Workout|45.5|min|<start ISO>|Apple Watch|end=<ISO>|kcal=310|avgHr=128|kind=Traditional Strength Training
 *   HeartRate|112|count/min|<ISO>|Apple Watch       (not stored: only averages a workout in the same paste)
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  const BIO = (WT.bio = WT.bio || {});
  const DAY = 864e5;
  const B = () => WT.health;

  /* ═════════════════════ TYPES & UNITS ═════════════════════ */
  const KIND_BY_NAME = {};
  const names = {
    rhr: ['restingheartrate', 'hkquantitytypeidentifierrestingheartrate', 'rhr', 'restinghr', 'restingrate'],
    energy: ['activeenergy', 'activeenergyburned', 'hkquantitytypeidentifieractiveenergyburned', 'activecalories', 'activekcal'],
    energyDay: ['activeenergyday', 'dailyactiveenergy', 'activeenergydaily', 'activeenergytotal', 'activecaloriesday'],
    workout: ['workout', 'workouts', 'hkworkout', 'hkworkouttype', 'applewatchworkout'],
    hr: ['heartrate', 'hkquantitytypeidentifierheartrate'],
  };
  Object.entries(names).forEach(([k, list]) => list.forEach((n) => (KIND_BY_NAME[n] = k)));
  BIO.kindOf = (name) => KIND_BY_NAME[String(name || '').toLowerCase().replace(/[^a-z]/g, '')] || null;
  BIO.RANGE = { rhr: [25, 150], hr: [25, 240], dayKcal: [1, 8000], rawKcal: [0, 2000], durMin: [1, 720], wKcal: [0, 6000], avgHr: [30, 230] };
  const inRange = (v, [lo, hi]) => v >= lo && v <= hi;

  /** "58", "58,5", "58 bpm" → { n, unit } (unit may come from the value field). */
  function num(value, unitStr) {
    const m = String(value == null ? '' : value).trim().match(/^([-+]?\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!m) return null;
    const n = parseFloat(m[1].replace(',', '.'));
    if (!isFinite(n)) return null;
    return { n, unit: String(unitStr || m[2] || '').toLowerCase().replace(/\s+/g, '').replace(/\.$/, '') };
  }
  /** Heart rate → bpm. Apple Health's unit is count/min; Shortcuts may show bpm. */
  BIO.toBpm = function (value, unitStr) {
    const x = num(value, unitStr);
    if (!x) return null;
    if (/^(|bpm|count\/min|counts\/min|beats\/min|beatsperminute|\/min|min\^-1|min-1|countmin)$/.test(x.unit)) return x.n;
    if (/^(count\/s|beats\/s|hz|\/s)$/.test(x.unit)) return x.n * 60;
    return null;
  };
  /** Energy → kcal. Apple's "Cal" is a kilocalorie, so cal/Cal are treated as kcal (a small calorie is never used). */
  BIO.toKcal = function (value, unitStr) {
    const x = num(value, unitStr);
    if (!x) return null;
    if (/^(|kcal|cal|cals|calories|calorie|kilocalorie|kilocalories|largecalorie)$/.test(x.unit)) return x.n;
    if (/^(kj|kilojoule|kilojoules)$/.test(x.unit)) return x.n / 4.184;
    if (/^(j|joule|joules)$/.test(x.unit)) return x.n / 4184;
    return null;
  };
  /** Duration → minutes. Accepts h:mm:ss / mm:ss text as well as a number with min / s / h. */
  BIO.toMinutes = function (value, unitStr) {
    const t = String(value == null ? '' : value).trim();
    let m = t.match(/^(\d+):(\d{2}):(\d{2})$/);
    if (m) return +m[1] * 60 + +m[2] + +m[3] / 60;
    m = t.match(/^(\d+):(\d{2})$/);
    if (m) return +m[1] + +m[2] / 60;
    const x = num(value, unitStr);
    if (!x) return null;
    if (/^(|min|mins|minute|minutes|m)$/.test(x.unit)) return x.n;
    if (/^(s|sec|secs|second|seconds)$/.test(x.unit)) return x.n / 60;
    if (/^(h|hr|hrs|hour|hours)$/.test(x.unit)) return x.n * 60;
    return null;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (t) => {
    const x = new Date(t);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  };
  const keyToDate = (k) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  };
  /** → { t (ms), dateOnly } or null. A bare YYYY-MM-DD is a LOCAL calendar day (not UTC midnight). */
  function when(d) {
    const s = String(d == null ? '' : d).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { t: keyToDate(s).getTime(), dateOnly: s };
    const t = B().parseDate(s);
    return t == null ? null : { t, dateOnly: null };
  }
  const extras = (list) => {
    const o = {};
    (list || []).forEach((kv) => {
      const m = String(kv).match(/^\s*([a-z_ ]+?)\s*[=:]\s*(.*?)\s*$/i);
      if (m) o[m[1].toLowerCase().replace(/[^a-z]/g, '')] = m[2];
    });
    return o;
  };
  const pick = (o, keys) => keys.map((k) => o[k]).find((v) => v != null && v !== '');
  // A source name is shown in the UI and kept in backups: anything token-like is dropped, never stored.
  const src = (s) => (s && !B().looksLikeSecret(s) ? String(s).slice(0, 60) : '');

  /* ═════════════════════ PARSING (called from js/health.js addRow) ═════════════════════ */
  /**
   * Claim a parsed row if it is a biometric type. Returns false for anything else (the body parser then
   * handles or rejects it as before). Rejections are counted in out.bio.rejected, never in the body counts.
   */
  BIO.claim = function (bioOut, out, typeName, value, unitStr, date, source, raw, extra) {
    const kind = BIO.kindOf(typeName);
    if (!kind) return false;
    const o = bioOut(out);
    const line = String(raw == null ? '' : raw).slice(0, 80);
    const reject = (reason) => (o.rejected.push({ line, reason }), true);
    const x = extras(extra);
    if (kind === 'workout') return claimWorkoutRow(o, reject, { value, unit: unitStr, start: date, src: source, x });
    const w = when(date);
    if (!w) return reject('Missing or unreadable date');
    if (w.t > Date.now() + 36e5 && !(w.dateOnly && w.dateOnly <= dayKey(Date.now()))) return reject('Date is in the future');
    if (kind === 'rhr' || kind === 'hr') {
      const v = BIO.toBpm(value, unitStr);
      if (v == null) return reject('Unreadable heart rate or unit');
      if (!inRange(v, BIO.RANGE[kind])) return reject(`${kind === 'rhr' ? 'Resting heart rate' : 'Heart rate'} out of plausible range`);
      (kind === 'rhr' ? o.rhr : o.hr).push({ t: new Date(w.t).toISOString(), v: Math.round(v * 10) / 10, src: src(source) });
      return true;
    }
    // Active energy: a daily total (explicit type, a date without time, or a sample spanning ≥ 20 h — what Shortcuts'
    // "Group By Day" returns) or a raw sample (summed per local day below).
    const v = BIO.toKcal(value, unitStr);
    if (v == null) return reject('Unreadable energy or unit');
    const end = x.end ? when(x.end) : null;
    const daily = kind === 'energyDay' || !!w.dateOnly || (end && end.t - w.t >= 20 * 36e5);
    if (daily) {
      if (v === 0) return reject('No active energy recorded that day (0 kcal)');
      if (!inRange(v, BIO.RANGE.dayKcal)) return reject('Daily active energy out of plausible range');
    } else if (!inRange(v, BIO.RANGE.rawKcal)) return reject('Active energy sample out of plausible range');
    o.energy.push({ daily, d: w.dateOnly || dayKey(w.t), v, src: src(source) });
    return true;
  };
  function claimWorkoutRow(o, reject, r) {
    const w = when(r.start);
    if (!w || w.dateOnly) return reject('Workout needs a start date and time');
    if (w.t > Date.now() + 36e5) return reject('Date is in the future');
    const x = r.x || {};
    const endW = pick(x, ['end', 'enddate', 'finish']) != null ? when(pick(x, ['end', 'enddate', 'finish'])) : null;
    if (pick(x, ['end', 'enddate', 'finish']) != null && (!endW || endW.dateOnly)) return reject('Unreadable workout end date');
    let dur = r.value != null && r.value !== '' ? BIO.toMinutes(r.value, r.unit) : null;
    if (r.value != null && r.value !== '' && dur == null) return reject('Unreadable workout duration or unit');
    if (dur == null && endW) dur = (endW.t - w.t) / 6e4;
    if (dur == null) return reject('Workout needs a duration or an end time');
    if (endW && endW.t < w.t) return reject('Workout ends before it starts');
    if (!inRange(dur, BIO.RANGE.durMin)) return reject('Workout duration out of plausible range');
    const rec = { start: new Date(w.t).toISOString(), end: new Date(endW ? endW.t : w.t + dur * 6e4).toISOString(), durMin: Math.round(dur * 10) / 10, src: src(r.src) };
    const kj = pick(x, ['kj', 'energykj']);
    const kcalRaw = pick(x, ['kcal', 'energy', 'activeenergy', 'calories', 'cal']);
    if (kcalRaw != null || kj != null) {
      const k = kj != null ? BIO.toKcal(kj, 'kj') : BIO.toKcal(kcalRaw, '');
      if (k == null) return reject('Unreadable workout energy');
      if (!inRange(k, BIO.RANGE.wKcal)) return reject('Workout energy out of plausible range');
      rec.kcal = Math.round(k);
    }
    const hrRaw = pick(x, ['avghr', 'averageheartrate', 'avgheartrate', 'hr', 'heartrate']);
    if (hrRaw != null) {
      const h = BIO.toBpm(hrRaw, '');
      if (h == null) return reject('Unreadable workout heart rate');
      if (!inRange(h, BIO.RANGE.avgHr)) return reject('Workout heart rate out of plausible range');
      rec.avgHr = Math.round(h);
      rec.avgHrFrom = 'recorded';
    }
    const kind = pick(x, ['kind', 'type', 'activity', 'activitytype', 'name']);
    if (kind) rec.kind = String(kind).slice(0, 40);
    o.workouts.push(rec);
    return true;
  }
  /** JSON workouts: { start, end, durationMin | duration, kcal | activeEnergy, avgHr, kind, source }. */
  BIO.claimWorkout = function (bioOut, out, w) {
    const o = bioOut(out);
    const line = JSON.stringify(w || null).slice(0, 80);
    const reject = (reason) => (o.rejected.push({ line, reason }), true);
    if (!w || typeof w !== 'object') return reject('Unreadable workout');
    const x = {};
    if (w.end || w.endDate) x.end = w.end || w.endDate;
    const k = w.kcal != null ? w.kcal : w.activeEnergy != null ? w.activeEnergy : w.energy;
    if (k != null) x.kcal = k;
    if (w.kj != null) x.kj = w.kj;
    const h = w.avgHr != null ? w.avgHr : w.averageHeartRate;
    if (h != null) x.avghr = h;
    if (w.kind || w.type || w.activity) x.kind = w.kind || w.type || w.activity;
    const dur = w.durationMin != null ? w.durationMin : w.duration;
    return claimWorkoutRow(o, reject, { value: dur, unit: w.durationMin != null ? 'min' : w.durationUnit || '', start: w.start || w.startDate || w.date, src: w.source || w.src, x });
  };

  /* ═════════════════════ STORE & MERGE ═════════════════════ */
  /** The store, created on first write. Always fetched fresh: js/health.js re-normalises WT.db.health on access. */
  const store = () => {
    const h = WT.db.health;
    h.bio = B().normalizeBio(h.bio);
    return h.bio;
  };
  const peek = () => (WT.db && WT.db.health && WT.db.health.bio) || null;
  BIO.hasData = () => {
    const s = peek();
    return !!(s && ((s.rhr || []).length || (s.daily || []).length || (s.workouts || []).length));
  };
  const CAP = { rhr: 5000, daily: 4000, workouts: 3000 };
  /**
   * Merge what B.parse collected. Stable identities:
   *  - resting HR: timestamps within 90 s are the same reading (a different value there is Apple's recalculation → updated)
   *  - daily energy: the local day. Totals only grow during a day, so the LARGER value wins — a partial-day total
   *    imported at lunchtime is replaced by the evening's, and re-importing an older payload never lowers it.
   *  - workouts: start within 2 min. Later imports fill in fields (energy, heart rate) that were missing.
   */
  BIO.mergeParsed = function (pb) {
    const res = { received: 0, added: 0, updated: 0, duplicates: 0, rejected: pb.rejected.length, rejectedSample: pb.rejected.slice(0, 3), byKind: { rhr: 0, daily: 0, workouts: 0 }, hrSamples: pb.hr.length, generatedAt: pb.meta.generatedAt || null };
    // Per-day energy candidates from this payload: daily totals as given, raw samples summed per local day.
    const days = {};
    const raw = {};
    pb.energy.forEach((e) => {
      if (e.daily) days[e.d] = days[e.d] && days[e.d].v >= e.v ? days[e.d] : { v: e.v, src: e.src, partial: false };
      else (raw[e.d] = raw[e.d] || { v: 0, n: 0, src: e.src }).v += e.v, raw[e.d].n++;
    });
    Object.entries(raw).forEach(([d, r]) => {
      if (r.v < BIO.RANGE.dayKcal[0]) return;
      if (!days[d] || days[d].v < r.v) days[d] = { v: Math.min(r.v, BIO.RANGE.dayKcal[1]), src: r.src, partial: true, n: r.n };
    });
    // Workouts without a recorded average: mean of heart-rate samples inside the workout (≥ 3), if this paste has them.
    pb.workouts.forEach((w) => {
      if (w.avgHr != null || !pb.hr.length) return;
      const a = Date.parse(w.start), b = Date.parse(w.end);
      const inside = pb.hr.filter((h) => { const t = Date.parse(h.t); return t >= a && t <= b; });
      if (inside.length >= 3) {
        w.avgHr = Math.round(inside.reduce((s, h) => s + h.v, 0) / inside.length);
        w.avgHrFrom = 'samples';
      }
    });
    res.received = pb.rhr.length + Object.keys(days).length + pb.workouts.length;
    if (!res.received) return res;
    const S = store();
    const imp = new Date().toISOString();
    // Resting heart rate
    const byMin = new Map();
    S.rhr.forEach((r) => {
      const k = Math.round(Date.parse(r.t) / 6e4);
      (byMin.get(k) || byMin.set(k, []).get(k)).push(r);
    });
    pb.rhr.forEach((r) => {
      const t = Date.parse(r.t), k = Math.round(t / 6e4);
      let hit = null;
      for (let j = k - 2; j <= k + 2 && !hit; j++) hit = (byMin.get(j) || []).find((x) => Math.abs(Date.parse(x.t) - t) <= 90e3) || null;
      if (hit) {
        if (Math.abs(hit.v - r.v) < 0.5) return res.duplicates++;
        hit.v = r.v;
        hit.src = r.src || hit.src;
        res.updated++;
        return;
      }
      const rec = { t: r.t, v: r.v, src: r.src, imp };
      S.rhr.push(rec);
      (byMin.get(k) || byMin.set(k, []).get(k)).push(rec);
      res.added++;
      res.byKind.rhr++;
    });
    // Daily active energy
    const dmap = new Map(S.daily.map((r) => [r.d, r]));
    Object.entries(days).forEach(([d, c]) => {
      const v = Math.round(c.v * 10) / 10;
      const have = dmap.get(d);
      if (have) {
        if (v <= have.activeKcal + 0.5) return res.duplicates++;
        have.activeKcal = v;
        have.src = c.src || have.src;
        if (c.partial) have.partial = true;
        else delete have.partial;
        have.imp = imp;
        res.updated++;
        return;
      }
      const rec = Object.assign({ d, activeKcal: v, src: c.src, imp }, c.partial ? { partial: true } : {});
      S.daily.push(rec);
      dmap.set(d, rec);
      res.added++;
      res.byKind.daily++;
    });
    // Workouts
    pb.workouts.forEach((w) => {
      const t = Date.parse(w.start);
      const hit = S.workouts.find((x) => Math.abs(Date.parse(x.start) - t) <= 120e3);
      if (!hit) {
        S.workouts.push(Object.assign({}, w, { imp }));
        res.added++;
        res.byKind.workouts++;
        return;
      }
      let changed = false;
      ['end', 'durMin', 'kcal', 'kind', 'src'].forEach((f) => {
        if (w[f] != null && w[f] !== '' && w[f] !== hit[f]) (hit[f] = w[f]), (changed = true);
      });
      // A recorded average beats one computed from samples; never replace a recorded one with a computed one.
      if (w.avgHr != null && w.avgHr !== hit.avgHr && !(w.avgHrFrom === 'samples' && hit.avgHr != null && hit.avgHrFrom !== 'samples')) {
        hit.avgHr = w.avgHr;
        hit.avgHrFrom = w.avgHrFrom;
        changed = true;
      }
      if (changed) res.updated++;
      else res.duplicates++;
    });
    S.rhr.sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
    S.daily.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    S.workouts.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    if (S.rhr.length > CAP.rhr) S.rhr.splice(0, S.rhr.length - CAP.rhr);
    if (S.daily.length > CAP.daily) S.daily.splice(0, S.daily.length - CAP.daily);
    if (S.workouts.length > CAP.workouts) S.workouts.splice(0, S.workouts.length - CAP.workouts);
    if (res.added || res.updated) S.lastImportAt = imp;
    return res;
  };
  /** Same entry point as body measurements: one paste may hold both. */
  BIO.importText = (text, origin) => B().importText(text, origin);
  BIO.removeAll = function () {
    if (WT.db && WT.db.health) delete WT.db.health.bio;
    WT.save(true);
  };

  /* ═════════════════════ READ & SUMMARISE ═════════════════════ */
  const data = () => {
    const s = peek();
    return { rhr: (s && s.rhr) || [], daily: (s && s.daily) || [], workouts: (s && s.workouts) || [] };
  };
  BIO.rhrSamples = () => data().rhr.slice();
  BIO.dailyEnergy = () => data().daily.slice();
  BIO.workouts = () => data().workouts.slice();
  /** Resting HR as one value per local day (mean when Apple wrote more than one). */
  BIO.rhrDaily = function () {
    const map = {};
    data().rhr.forEach((r) => {
      const k = dayKey(r.t);
      (map[k] = map[k] || { k, sum: 0, n: 0 }).sum += r.v;
      map[k].n++;
    });
    return Object.values(map).sort((a, b) => (a.k < b.k ? -1 : 1)).map((d) => ({ k: d.k, date: keyToDate(d.k), v: d.sum / d.n, n: d.n }));
  };
  const today0 = (now) => WT.startOfDay(now ? new Date(now) : new Date()).getTime();
  /** Mean of daily values for days [fromDaysAgo … toDaysAgo] (0 = today), with at least minN days. */
  function span(daily, now, fromAgo, toAgo, minN) {
    const t0 = today0(now);
    const lo = t0 - fromAgo * DAY, hi = t0 - toAgo * DAY + DAY;
    const pts = daily.filter((d) => d.date.getTime() >= lo && d.date.getTime() < hi);
    return { v: pts.length >= minN ? pts.reduce((a, d) => a + d.v, 0) / pts.length : null, n: pts.length };
  }
  BIO.rolling = function (daily, days, minN) {
    return daily.map((d, i) => {
      let sum = 0, n = 0;
      for (let j = i; j >= 0 && (d.date - daily[j].date) / DAY <= days - 1 + 1e-6; j--) (sum += daily[j].v), n++;
      return { k: d.k, date: d.date, v: n >= minN ? sum / n : null, n };
    });
  };
  const median = (a) => { a = a.slice().sort((x, y) => x - y); const m = a.length >> 1; return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null; };
  /**
   * Long-term resting-HR trend over `window` days: Theil–Sen slope (median of pairwise slopes — robust to odd
   * days). Needs ≥ 14 days of readings spanning ≥ half the window (and ≥ 4 weeks). It is a direction only when the
   * change across the window is ≥ 2 bpm AND clearly larger than day-to-day scatter; otherwise 'flat'.
   */
  BIO.trend = function (window, now) {
    window = window || 90;
    const t0 = today0(now);
    const pts = BIO.rhrDaily().filter((d) => d.date.getTime() > t0 - window * DAY && d.date.getTime() <= t0 + DAY);
    const needSpan = Math.max(28, Math.round(window / 2));
    const base = { window, dir: null, n: pts.length, span: 0, perMonth: null, change: null };
    if (!pts.length) return Object.assign(base, { reason: 'No resting heart rate readings in this period' });
    const sp = Math.round((pts[pts.length - 1].date - pts[0].date) / DAY);
    base.span = sp;
    if (pts.length < 14 || sp < needSpan) return Object.assign(base, { reason: `Not enough data yet: ${pts.length} day${pts.length === 1 ? '' : 's'} of readings over ${sp} days (needs at least 14 days spanning ${needSpan} days)` });
    const xs = pts.map((d) => (d.date.getTime() - pts[0].date.getTime()) / DAY);
    const sl = [];
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (xs[j] > xs[i]) sl.push((pts[j].v - pts[i].v) / (xs[j] - xs[i]));
    const slope = median(sl);
    const icpt = median(pts.map((d, i) => d.v - slope * xs[i]));
    const mx = xs.reduce((a, x) => a + x, 0) / xs.length;
    const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
    const sd = Math.sqrt(pts.reduce((a, d, i) => a + (d.v - (icpt + slope * xs[i])) ** 2, 0) / Math.max(1, pts.length - 2));
    const se = sxx ? sd / Math.sqrt(sxx) : Infinity;
    const change = slope * sp;
    const dir = Math.abs(change) >= 2 && Math.abs(slope) >= 2 * se ? (slope > 0 ? 'up' : 'down') : 'flat';
    return Object.assign(base, { dir, perMonth: slope * 30, change, noise: sd });
  };
  /** Latest reading, 7-day average, baselines from the 28 / 90 days BEFORE that week, trends. */
  BIO.rhrSummary = function (now) {
    const daily = BIO.rhrDaily();
    if (!daily.length) return null;
    const all = data().rhr;
    const last = all[all.length - 1];
    const a7 = span(daily, now, 6, 0, 3);
    const b28 = span(daily, now, 34, 7, 10);
    const b90 = span(daily, now, 96, 7, 20);
    const baseline = b90.v != null ? { v: b90.v, days: 90, n: b90.n } : b28.v != null ? { v: b28.v, days: 28, n: b28.n } : null;
    return {
      latest: { v: last.v, t: last.t, src: last.src },
      avg7: a7.v, n7: a7.n,
      base28: b28.v, n28: b28.n,
      base90: b90.v, n90: b90.n,
      baseline,
      diff: a7.v != null && baseline ? a7.v - baseline.v : null,
      trend90: BIO.trend(90, now),
      trend365: BIO.trend(365, now),
      days: daily.length,
      first: daily[0].date,
    };
  };
  /** Daily active energy. Today is still accumulating, so it is excluded from every average. */
  BIO.activity = function (now) {
    const all = data().daily;
    if (!all.length) return null;
    const tk = dayKey(now ? new Date(now) : new Date());
    const daily = all.filter((r) => r.d !== tk).map((r) => ({ k: r.d, date: keyToDate(r.d), v: r.activeKcal, partial: !!r.partial }));
    const a7 = span(daily, now, 7, 1, 4);
    const a28 = span(daily, now, 28, 1, 10);
    const weeks = {};
    all.forEach((r) => {
      const ws = WT.startOfWeek(keyToDate(r.d)).getTime();
      (weeks[ws] = weeks[ws] || { start: new Date(ws), total: 0, days: 0, current: false }).total += r.activeKcal;
      weeks[ws].days++;
    });
    const curWeek = WT.startOfWeek(now ? new Date(now) : new Date()).getTime();
    const wl = Object.values(weeks).sort((a, b) => b.start - a.start).slice(0, 8).map((w) => Object.assign(w, { avg: w.total / w.days, current: w.start.getTime() === curWeek }));
    const todayRec = all.find((r) => r.d === tk);
    return { avg7: a7.v, n7: a7.n, avg28: a28.v, n28: a28.n, weeks: wl, today: todayRec ? todayRec.activeKcal : null, days: all.length, last: all[all.length - 1] };
  };
  /** Workouts recorded by the watch in the last `days` days — a summary, not a log, and never matched to Forge sessions. */
  BIO.workoutSummary = function (now, days) {
    days = days || 28;
    const t0 = (now ? new Date(now) : new Date()).getTime();
    const ws = data().workouts.filter((w) => Date.parse(w.start) > t0 - days * DAY && Date.parse(w.start) <= t0 + 36e5);
    if (!data().workouts.length) return null;
    const withHr = ws.filter((w) => w.avgHr != null);
    const withKcal = ws.filter((w) => w.kcal != null);
    const all = data().workouts;
    return {
      days, count: ws.length,
      minutes: Math.round(ws.reduce((a, w) => a + w.durMin, 0)),
      kcal: withKcal.length ? Math.round(withKcal.reduce((a, w) => a + w.kcal, 0)) : null, nKcal: withKcal.length,
      avgHr: withHr.length ? Math.round(withHr.reduce((a, w) => a + w.avgHr, 0) / withHr.length) : null, nHr: withHr.length,
      last: all[all.length - 1],
      total: all.length,
    };
  };
  const r0 = (v) => Math.round(v);
  /**
   * Plain, neutral observations about averages — never about single readings, no diagnoses, no labels such as
   * "overtrained". Each item: { kind: 'rhr'|'trend'|'activity'|'workouts', text }.
   */
  BIO.observations = function (now) {
    const out = [];
    const s = BIO.rhrSummary(now);
    if (s) {
      if (s.avg7 != null && s.baseline) {
        const d = r0(s.avg7 - s.baseline.v);
        const per = `${s.baseline.days}-day baseline`;
        out.push({ kind: 'rhr', text: d === 0 ? `Your 7-day average resting heart rate (${r0(s.avg7)} bpm) is in line with your ${per} (${r0(s.baseline.v)} bpm).` : `Your 7-day average resting heart rate is ${Math.abs(d)} bpm ${d > 0 ? 'above' : 'below'} your ${per} (${r0(s.avg7)} vs ${r0(s.baseline.v)} bpm).` });
      } else if (s.avg7 == null) out.push({ kind: 'rhr', text: 'Fewer than 3 days of resting heart rate in the last week, so there is no current average to compare.' });
      else out.push({ kind: 'rhr', text: 'A baseline needs at least 10 days of resting heart rate before the last week.' });
      const t = s.trend365.dir ? s.trend365 : s.trend90;
      if (t.dir) out.push({ kind: 'trend', text: t.dir === 'flat' ? `Over the last ${t.window} days your resting heart rate has been broadly stable.` : `Over the last ${t.window} days your resting heart rate has drifted ${t.dir === 'down' ? 'down' : 'up'} by about ${Math.abs(r0(t.change))} bpm.` });
      else out.push({ kind: 'trend', text: `Long-term trend: ${t.reason.charAt(0).toLowerCase() + t.reason.slice(1)}.` });
    }
    const a = BIO.activity(now);
    if (a && a.avg7 != null) out.push({ kind: 'activity', text: `Active energy averaged ${r0(a.avg7)} kcal a day over the last 7 complete days${a.avg28 != null ? ` (28-day average ${r0(a.avg28)})` : ''}.` });
    const w = BIO.workoutSummary(now);
    if (w && w.count) out.push({ kind: 'workouts', text: `${w.count} workout${w.count === 1 ? '' : 's'} recorded by the watch in the last ${w.days} days, ${w.minutes} min in total${w.avgHr != null ? `, average heart rate ${w.avgHr} bpm (${w.nHr} with heart rate)` : ''}.` });
    return out;
  };
  /**
   * → null (no biometric data) or { rhr, activity, workouts, sentence }. rhr / activity / workouts are null when that
   * kind of data is missing. Informational only: Agent 3 may show `sentence`; nothing may use this to change training.
   */
  BIO.context = function (now) {
    if (!BIO.hasData()) return null;
    const s = BIO.rhrSummary(now);
    const a = BIO.activity(now);
    const w = BIO.workoutSummary(now);
    const obs = BIO.observations(now);
    const first = obs.find((o) => o.kind === 'rhr' && /baseline \(|bpm (above|below)/.test(o.text)) || obs.find((o) => o.kind === 'activity') || null;
    return {
      rhr: s ? { latest: s.latest.v, latestAt: s.latest.t, avg7: s.avg7, baseline: s.baseline ? s.baseline.v : null, baselineDays: s.baseline ? s.baseline.days : null, diff: s.diff, trend: s.trend90.dir, n: s.trend90.n } : null,
      activity: a ? { avgKcal7: a.avg7, avgKcal28: a.avg28, days7: a.n7, days28: a.n28 } : null,
      workouts: w ? { count28: w.count, minutes28: w.minutes, avgHr: w.avgHr } : null,
      sentence: first ? first.text + ' Informational only.' : null,
    };
  };

  /* ═════════════════════ BACKUPS ═════════════════════ */
  // A backup restored with "merge" only merges body samples in core.js; merge biometrics too, with the same rules.
  // ("Replace" restores keep WT.db.health.bio as is through normalisation.)
  if (typeof WT.importData === 'function' && !WT.importData.bioWrapped) {
    const orig = WT.importData;
    WT.importData = function (text, mode) {
      const res = orig.apply(this, arguments);
      if (mode === 'merge') {
        try {
          const d = WT.validateImport(text);
          const inc = d && d.health && d.health.bio;
          if (inc && typeof inc === 'object') {
            const n = B().normalizeBio(JSON.parse(JSON.stringify(inc)));
            BIO.mergeParsed({
              rhr: n.rhr.map((r) => ({ t: r.t, v: +r.v, src: r.src || '' })),
              energy: n.daily.map((r) => ({ daily: !r.partial, d: r.d, v: +r.activeKcal, src: r.src || '' })),
              workouts: n.workouts.map((w) => Object.assign({}, w, { imp: undefined })),
              hr: [], rejected: [], meta: {},
            });
            WT.save(true);
          }
        } catch (e) {
          /* the core import already validated the file; nothing more to merge */
        }
      }
      return res;
    };
    WT.importData.bioWrapped = true;
  }
})();
