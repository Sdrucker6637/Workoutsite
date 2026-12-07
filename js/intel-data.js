/* Overall Progress — data layer (Agent 1). See docs/INTEL_CONTRACT.md.
 *
 *   WT.intel.goalFromProfile(profile) → { mode, secondary, source, line }
 *   WT.intel.signature(now)          → { goal, nutrition, body, training, bio }   (cheap counters only)
 *   WT.intel.gather(now)             → snapshot (plain JSON; the only reader of WT.db for the analysis)
 *   WT.intel.current({ now, force }) → assessment result (cached, persisted in WT.db.intel) or null
 *   WT.intel.invalidate()            → drops the in-memory cache
 *   WT.intel.snapshot({ now })       → the snapshot behind the current assessment (memory only, never saved): the
 *                                      Overall Progress visuals (js/views-overall.js) draw their charts from it
 *
 * Intel never changes generated workouts: it reads data and writes only WT.db.intel.
 */
globalThis.WT = globalThis.WT || {};
WT.intel = WT.intel || {};
(function () {
  const I = WT.intel;
  const DAY = 864e5;
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => {
    const x = new Date(d);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  };
  const addDays = (k, n) => {
    const [y, m, d] = k.split('-').map(Number);
    return dayKey(new Date(y, m - 1, d + n, 12));
  };
  const r1 = (v) => Math.round((+v || 0) * 10) / 10;
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };
  const arr = (a) => (Array.isArray(a) ? a : []);
  const CATS = ['goal', 'nutrition', 'body', 'training', 'bio'];
  I.HISTORY_CAP = 180;

  /* ═════════════════════ GOAL (from the existing free-text goal lines) ═════════════════════ */
  const GOAL_WORDS = [
    ['fat-loss', ['fat', 'lean', 'leaner', 'cut', 'lose', 'weight loss', 'shred', 'definition', 'defined']],
    ['muscle-gain', ['build', 'muscle', 'size', 'bigger', 'mass', 'gain', 'bulk', 'hypertrophy']],
    ['strength', ['strength', 'stronger', 'strong', '1rm', 'powerlifting']],
    ['maintain', ['maintain', 'maintenance']],
  ];
  const GOAL_RX = GOAL_WORDS.map(([mode, words]) => [mode, new RegExp('(^|[^a-z0-9])(' + words.map((w) => w.replace(/ /g, '\\s+')).join('|') + ')(?![a-z0-9])', 'i')]);
  /** Modes a line mentions, in the order their first keyword appears in the line. */
  function lineModes(line) {
    return GOAL_RX.map(([mode, rx]) => {
      const m = rx.exec(line);
      return m ? { mode, at: m.index + m[1].length } : null;
    })
      .filter(Boolean)
      .sort((a, b) => a.at - b.at)
      .map((x) => x.mode);
  }
  /**
   * The first goal line that matches decides `mode` (within that line, the earliest keyword wins); every other
   * distinct mode found in that or later lines goes to `secondary`, in order. No match → 'general'.
   */
  I.goalFromProfile = function (profile) {
    const lines = arr(profile && profile.goals).map((s) => String(s == null ? '' : s).trim()).filter(Boolean);
    if (!lines.length) return { mode: 'general', secondary: [], source: 'none', line: null };
    let mode = null, line = null;
    const secondary = [];
    lines.forEach((l) => {
      lineModes(l).forEach((m) => {
        if (!mode) {
          mode = m;
          line = l;
        } else if (m !== mode && !secondary.includes(m)) secondary.push(m);
      });
    });
    return { mode: mode || 'general', secondary, source: 'goals', line };
  };

  /* ═════════════════════ SIGNATURES (cheap counters; equal ⇒ that category's inputs are unchanged) ═════════════════════ */
  function nutritionPass(today) {
    // One pass over the food log: logged days of the last 56 (today excluded), today, and the sums for the signature.
    const entries = arr(WT.db.nutrition && WT.db.nutrition.entries);
    const from = addDays(today, -56);
    const days = {};
    const t = { p: 0, cal: 0, n: 0 };
    let sp = 0, sc = 0;
    entries.forEach((e) => {
      if (!e) return;
      const per = e.per || {};
      const q = +e.qty || 0;
      const p = (+per.p || 0) * q, cal = (+per.cal || 0) * q;
      // signature sums cover the whole log, so the passing of a day never looks like new data
      sp += p;
      sc += cal;
      if (typeof e.date !== 'string' || e.date < from || e.date > today) return;
      if (e.date === today) {
        t.p += p;
        t.cal += cal;
        t.n++;
        return;
      }
      const d = (days[e.date] = days[e.date] || { date: e.date, p: 0, cal: 0, n: 0, missing: 0 });
      d.p += p;
      d.cal += cal;
      d.n++;
      if (per.cal == null) d.missing++; // same as WT.nut.sumItems: a label without calories counts 0 kcal and 1 missing
    });
    const list = Object.keys(days).sort().map((k) => Object.assign(days[k], { p: r1(days[k].p), cal: r1(days[k].cal) }));
    const last = entries[entries.length - 1];
    return { days: list, today: { p: r1(t.p), cal: r1(t.cal), n: t.n }, everLogged: entries.length > 0, sig: [entries.length, last ? last.id : '', Math.round(sp), Math.round(sc)].join(':') };
  }
  const sumV = (list) => Math.round(list.reduce((a, x) => a + (+x.v || 0), 0) * 100);
  function bodySig() {
    const h = (WT.db.health && WT.db.health.samples) || [];
    const b = WT.db.body || {};
    const w = arr(b.weights), m = arr(b.measures);
    const lastT = h.length ? h[h.length - 1].t : '';
    const lid = (l) => (l.length ? l[l.length - 1].id : '');
    return [h.length, lastT, w.length, lid(w), sumV(w), m.length, lid(m), sumV(m)].join(':');
  }
  function trainingSig() {
    const hist = arr(WT.db.history);
    let sets = 0, vol = 0;
    hist.forEach((s) => {
      sets += (s && s.totals && +s.totals.sets) || 0;
      vol += (s && s.totals && +s.totals.volume) || 0;
    });
    const last = hist[hist.length - 1];
    return [hist.length, last ? last.endedAt || last.startedAt || '' : '', sets, Math.round(vol)].join(':');
  }
  function bioSig() {
    const rhr = arr(WT.db.health && WT.db.health.bio && WT.db.health.bio.rhr);
    return [rhr.length, rhr.length ? rhr[rhr.length - 1].t : ''].join(':');
  }
  function targets() {
    if (WT.nut && WT.nut.targets) {
      const t = WT.nut.targets();
      return { p: t.p, cal: t.cal };
    }
    const p = WT.db.profile || {};
    return { p: Math.max(1, +p.proteinTarget || 150), cal: +p.calorieTarget > 0 ? +p.calorieTarget : null };
  }
  function plan() {
    const p = WT.db.profile || {};
    return { strengthPerWeek: +p.strengthPerWeek || 3, runsPerWeek: +p.runsPerWeek || 0, prioritize: arr(p.prioritize).slice() };
  }
  function goalSig(goal, t, pl) {
    const p = WT.db.profile || {};
    return [goal.mode, hash(arr(p.goals).join('\n')), t.p, t.cal == null ? '' : t.cal, pl.strengthPerWeek, pl.runsPerWeek, pl.prioritize.join(','), p.unit || 'lb'].join(':');
  }
  function sigParts(now) {
    const today = dayKey(now);
    const goal = I.goalFromProfile(WT.db.profile);
    const t = targets(), pl = plan();
    const nut = nutritionPass(today);
    return { today, goal, targets: t, plan: pl, nut, sig: { goal: goalSig(goal, t, pl), nutrition: nut.sig, body: bodySig(), training: trainingSig(), bio: bioSig() } };
  }
  I.signature = (now) => sigParts(now ? new Date(now) : new Date()).sig;
  I.sameSig = (a, b) => !!(a && b) && CATS.every((k) => a[k] === b[k]);
  I.changedCats = (a, b) => CATS.filter((k) => !a || !b || a[k] !== b[k]);

  /* ═════════════════════ SNAPSHOT ═════════════════════ */
  const BODY_TYPES = ['weight', 'fat', 'lean', 'waist'];
  const cleanTrend = (t) => JSON.parse(JSON.stringify(t || { dir: 'insufficient' }, (k, v) => (typeof v === 'number' && !isFinite(v) ? null : v)));
  /** B.daily recomputes every series from all samples; during one gather each type is read once and reused. */
  function gatherBody(now, today) {
    const B = WT.health;
    if (!B || !B.daily) return gatherBodyWith(now, today);
    const raw = B.daily, memo = {};
    B.daily = (t) => memo[t] || (memo[t] = raw(t));
    try {
      return gatherBodyWith(now, today);
    } finally {
      B.daily = raw;
    }
  }
  function gatherBodyWith(now, today) {
    const B = WT.health;
    const empty = { weight: [], fat: [], lean: [], waist: [], leanDerived: false, trends: {}, trends56: {}, scenario: null, latestKg: null, ever: { weight: false, fat: false, lean: false, waist: false } };
    if (!B || !B.daily) {
      BODY_TYPES.forEach((t) => (empty.trends[t] = empty.trends56[t] = { type: t, dir: 'insufficient', n: 0, reason: 'No body data module' }));
      return empty;
    }
    const daily = {};
    BODY_TYPES.forEach((t) => (daily[t] = B.daily(t)));
    // Lean: the scale's own series, or weight × (1 − fat %) when it never sent lean (still an estimate).
    let leanDerived = false;
    if (!daily.lean.length && daily.fat.length && B.derivedDaily) {
      daily.lean = B.derivedDaily('lean');
      leanDerived = daily.lean.length > 0;
    }
    const from = addDays(today, -119);
    const out = { leanDerived, trends: {}, trends56: {}, ever: {} };
    BODY_TYPES.forEach((t) => {
      out[t] = daily[t].filter((d) => d.k >= from && d.k <= today).map((d) => ({ k: d.k, v: r3(d.v) }));
      out.ever[t] = daily[t].length > 0;
    });
    // Trends use health.js's own rules (Theil–Sen, ≥ 6 days across ≥ 14). For a derived lean series, B.daily is
    // pointed at that series for the call — the same approach WT.bodyInsights uses — so the rules are identical.
    const trend = (t, window) => {
      if (t !== 'lean' || !leanDerived) return cleanTrend(B.trend(t, { now, window }));
      const saved = B.daily;
      B.daily = (x) => (x === 'lean' ? daily.lean : saved(x));
      try {
        return Object.assign(cleanTrend(B.trend('lean', { now, window })), { derived: true });
      } finally {
        B.daily = saved;
      }
    };
    BODY_TYPES.forEach((t) => {
      out.trends[t] = trend(t, 28);
      out.trends56[t] = trend(t, 56);
    });
    const w = daily.weight.filter((d) => d.k <= today);
    out.latestKg = w.length ? r3(w[w.length - 1].v) : null;
    let scenario = null;
    try {
      scenario = WT.bodyInsights ? WT.bodyInsights({ now }).scenario || null : null; // with `now`: bypasses its per-day cache
    } catch (e) {
      scenario = null;
    }
    out.scenario = scenario;
    return out;
  }
  function gatherBio(now) {
    try {
      const s = WT.bio && WT.bio.rhrSummary && WT.bio.hasData && WT.bio.hasData() ? WT.bio.rhrSummary(now) : null;
      return { rhr: s ? { avg7: s.avg7, baseline: s.baseline ? s.baseline.v : null, diff: s.diff, n7: s.n7 } : null };
    } catch (e) {
      return { rhr: null };
    }
  }
  function gatherFrom(now, parts) {
    const training = I.gatherTraining ? I.gatherTraining(now) : null;
    const snap = {
      v: 1,
      now: now.toISOString(),
      day: parts.today,
      goal: parts.goal,
      unit: (WT.db.profile && WT.db.profile.unit) === 'kg' ? 'kg' : 'lb',
      targets: parts.targets,
      plan: parts.plan,
      nutrition: { days: parts.nut.days, today: parts.nut.today, everLogged: parts.nut.everLogged },
      body: gatherBody(now, parts.today),
      training: training == null ? null : training,
      bio: gatherBio(now),
      sig: parts.sig,
    };
    // Plain JSON guaranteed (Dates → strings, no undefined / Infinity).
    return JSON.parse(JSON.stringify(snap, (k, v) => (typeof v === 'number' && !isFinite(v) ? null : v)));
  }
  I.gather = function (now) {
    now = now ? new Date(now) : new Date();
    return gatherFrom(now, sigParts(now));
  };

  /* ═════════════════════ CURRENT (cache + persistence) ═════════════════════ */
  let mem = null; // { key, value, db }
  let snapMem = null; // { key, snap, db } — the last gathered snapshot (for the visuals; never persisted)
  I.invalidate = () => {
    mem = null;
    snapMem = null;
  };
  const store = () => (WT.db.intel = WT.normalizeIntel ? WT.normalizeIntel(WT.db.intel) : WT.db.intel || { v: 1, last: null, lastSig: null, assessedAt: null, history: [] });
  const keyOf = (sig, day) => day + '#' + CATS.map((k) => sig[k]).join('#');
  /** Compact daily record of an assessment. */
  function entryOf(res) {
    const st = {};
    Object.keys(res.categories || {}).forEach((k) => (st[k] = (res.categories[k] && res.categories[k].status) || 'unknown'));
    return { day: res.day, at: res.at, tone: (res.headline && res.headline.tone) || 'neutral', st, actions: arr(res.actions).map((a) => a.id) };
  }
  const sameEntry = (a, b) => !!a && !!b && a.tone === b.tone && JSON.stringify(a.st) === JSON.stringify(b.st) && a.actions.join() === b.actions.join();
  function upsert(s, e) {
    const i = s.history.findIndex((h) => h.day === e.day);
    if (i >= 0) s.history[i] = e;
    else {
      s.history.push(e);
      s.history.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    }
    if (s.history.length > I.HISTORY_CAP) s.history = s.history.slice(-I.HISTORY_CAP);
  }
  /**
   * The assessment for now. Unchanged inputs on the same day → the stored result (no compute, no save).
   * New data → re-assess (prev = last), stamp assessedAt, upsert today's history entry, and save — but only when an
   * earlier assessment was stored (never on a fresh install, a day change alone, or from a stale tab).
   * A new day without new data → re-assess for the date-dependent parts; assessedAt kept; a history entry only
   * when statuses / actions changed. Never throws.
   */
  /**
   * The snapshot for now (same key as WT.intel.current): reused from the last gather when the inputs and the day
   * are unchanged, otherwise gathered once and kept in memory. Read-only: no assessment, no save. Null on failure.
   */
  I.snapshot = function (opts) {
    opts = opts || {};
    if (!WT.db) return null;
    try {
      const now = opts.now ? new Date(opts.now) : new Date();
      const parts = sigParts(now);
      const key = keyOf(parts.sig, parts.today);
      if (snapMem && snapMem.key === key && snapMem.db === WT.db) return snapMem.snap;
      const snap = gatherFrom(now, parts);
      snapMem = { key, snap, db: WT.db };
      return snap;
    } catch (err) {
      if (globalThis.console) console.warn('Overall Progress snapshot failed', err);
      return null;
    }
  };
  I.current = function (opts) {
    opts = opts || {};
    if (!WT.db) return null;
    let s = null;
    try {
      if (typeof I.assess !== 'function') return null;
      const now = opts.now ? new Date(opts.now) : new Date();
      const parts = sigParts(now);
      const key = keyOf(parts.sig, parts.today);
      s = store();
      if (!opts.force && mem && mem.key === key && mem.db === WT.db && mem.value === s.last) return mem.value;
      const sameData = I.sameSig(s.lastSig, parts.sig);
      if (!opts.force && s.last && sameData && s.last.day === parts.today) {
        mem = { key, value: s.last, db: WT.db };
        return s.last;
      }
      const snap = gatherFrom(now, parts);
      snapMem = { key, snap, db: WT.db };
      const hadSig = !!s.lastSig;
      const res = I.assess(snap, s.last || null);
      if (!res || typeof res !== 'object') return s.last || null;
      const e = entryOf(res);
      s.last = res;
      if (!sameData) {
        s.lastSig = snap.sig;
        s.assessedAt = snap.now;
        upsert(s, e);
      } else {
        if (!s.assessedAt) s.assessedAt = snap.now;
        const prevE = s.history.find((h) => h.day === e.day) || s.history[s.history.length - 1];
        if (!sameEntry(prevE, e)) upsert(s, e);
      }
      // Saving: only when THIS tab's own data changed since the stored assessment (that data is already this tab's
      // to write, so a save can't overwrite anything newer). Never on a fresh install / first-ever assessment
      // (nothing to persist yet, and a write on first paint could race a restore), never for a day change alone,
      // and never from a stale second tab (its data matches its stored signature). Debounced saves already pending
      // from the data change are simply re-scheduled; changes written immediately (imports, removals) get theirs.
      if (!sameData && hadSig) WT.save();
      mem = { key, value: res, db: WT.db };
      return res;
    } catch (err) {
      if (globalThis.console) console.warn('Overall Progress could not be assessed', err);
      try {
        return (s || (WT.db && WT.db.intel) || {}).last || null;
      } catch (e2) {
        return null;
      }
    }
  };
})();
