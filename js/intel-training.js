globalThis.WT = globalThis.WT || {}; WT.intel = WT.intel || {};
/* Overall Progress — training analysis (Agent 3). See docs/INTEL_CONTRACT.md.
 *
 *   WT.intel.gatherTraining(now) → training snapshot (plain JSON). The ONLY function here that reads WT.db / the engine.
 *   WT.intel.assessTraining(t, ctx) → { balance, strength, recovery, facts, recommendations }. PURE: reads only `t`
 *     and ctx { goal, plan, now, day } (plus optional ctx.bio, unused when t.rhr is present).
 *
 * Training snapshot (every date is a local 'YYYY-MM-DD' key; numbers or null; no Date objects):
 * {
 *   v: 1, day: 'YYYY-MM-DD',
 *   ever: bool,                         // any completed session ever
 *   firstDay: 'YYYY-MM-DD'|null,        // first completed session ever
 *   trackedDays: number,                // whole local days from firstDay through today, inclusive (0 when none)
 *   (Every "last N days" window below is N whole local days ending today, compared by day key — independent of the hour.)
 *   sessions: [{ d, kind:'strength'|'run'|'cardio', sets, planned:number|null, skippedEx, exercises }], // last 90 days, oldest first
 *   frequency: {
 *     strength28, runs28, sessions28,   // completed sessions in the last 28 days
 *     weeks: number,                    // weeks behind perWeek: min(4, trackedDays / 7), at least 1
 *     perWeek: number|null,             // strength sessions in the 28 complete-day window / weeks (null when no session ever)
 *     (strength28 / runs28 / sessions28 cover today and the 27 days before. perWeek, buckets and strength21 use windows that
 *      end YESTERDAY until a session is logged today — complete days only — then include today)
 *     trackedWeeks: number,             // tracked days in the window range / 7
 *     endsToday: bool,                  // whether the frequency windows include today
 *     strength21: number,
 *     buckets: [n, n, n, n],            // strength sessions per rolling 7-day block, oldest → newest (last = last 7 days)
 *     activeWeeks: number,              // buckets with ≥ 1 strength session
 *     plan: { strengthPerWeek, runsPerWeek },
 *   },
 *   balance: {
 *     days: 28, scale: number,          // targets scaled by min(28, trackedDays) / 28 for new users
 *     groups: { chest|back|shoulders|arms|legs|core: { sets, target, ratio, lastDay, daysSince } },
 *                                       // sets: primary 1 + secondary 0.5 over 28 days; target: Σ weeklyTarget × 4 × scale
 *     upper, lower, core, push, pull, total, upperShare, pushShare,   // WT.trainingBalance(28) (primary sets)
 *   },
 *   completion: { n, ratio:number|null, planned, done, exercises, skipped, skipRate:number|null },  // last 28 days, non-run sessions with meta.plannedSets
 *   strength: {
 *     status: 'improving'|'stable'|'declining'|'insufficient', n, up, down, stable,
 *     lifts: [{ id, name, pct, dir:'up'|'down'|'stable', recent, prior, nRecent, nPrior, loaded, type }],  // sorted by pct
 *     liftsLogged: number,              // strength-trackable exercises logged in the last 56 days (comparable or not)
 *     unitStep: 'YYYY-MM-DD'|null,      // detected lb↔kg switch: loaded-lift entries before this day are not compared
 *   },
 *   recovery: {
 *     streak, streakLimit, trainedToday,
 *     sets7, typical:number|null,       // strength sets in the last 7 days vs the average week of the 4 before (≥ 3 sessions)
 *     spike: bool,
 *     hardShare:number|null, rated, entries14, missed14,
 *     recovering: [groupId],            // ≥ 8 sets (primary 1 / secondary 0.5) in the last 48 h
 *     longestGap28: number|null,        // longest run of days without any session inside the last 28 days (since tracking began)
 *     daysSinceStrength: number|null,
 *   },
 *   rhr: { avg7, baseline, diff, n7 } | null,   // informational only (WT.bio)
 *   [assess] facts.trainedEnough = strength21 ≥ max(2, floor(0.75 × plan.strengthPerWeek × 3))
 *   lastSessionDay: 'YYYY-MM-DD'|null,
 *   sig: string,
 * }
 */
(function () {
  const DAY = 864e5;
  const GROUPS6 = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
  const GROUP_NAME = { chest: 'chest', back: 'back', shoulders: 'shoulders', arms: 'arms', legs: 'legs', core: 'core' };
  const WORK_NAME = { chest: 'chest', back: 'back', shoulders: 'shoulder', arms: 'arm', legs: 'leg', core: 'core' };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const sod = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const keyMs = (k) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  };
  const daysApart = (a, b) => Math.round((keyMs(b) - keyMs(a)) / DAY); // DST-safe whole days between keys
  const r1 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 10) / 10);
  const r2 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 100) / 100);
  const toMs = (now) => (now == null ? Date.now() : typeof now === 'number' ? now : new Date(now).getTime());

  /* ═════════════════════ GATHER (reads WT.db) ═════════════════════ */
  WT.intel.gatherTraining = function (nowArg) {
    const now = toMs(nowArg);
    const day = dayKey(now);
    const p = WT.db.profile || {};
    const goalS = Math.max(1, +p.strengthPerWeek || 3), goalR = +p.runsPerWeek || 0;
    const doneN = (e) => (e.skipped ? 0 : (e.sets || []).filter((x) => x.done).length);
    const isCardioEx = (ex) => !ex || ex.primary === 'cardio' || WT.trackType(ex) === 'cardio';
    const all = WT.sessions().filter((s) => new Date(s.startedAt).getTime() <= now && s.exercises.some((e) => doneN(e) > 0));
    const kindOf = (s) => {
      if (WT.isRunSession(s)) return 'run';
      if (s.type === 'cardio') return 'cardio';
      return s.exercises.some((e) => doneN(e) > 0 && !isCardioEx(WT.ex(e.exId))) ? 'strength' : 'cardio';
    };
    const rows = all.map((s) => {
      const planned = s.meta && +s.meta.plannedSets > 0 && !(s.meta.source === 'run') ? +s.meta.plannedSets : null;
      const sets = s.totals && s.totals.sets != null ? +s.totals.sets : s.exercises.reduce((a, e) => a + doneN(e), 0);
      return { s, t: new Date(s.startedAt).getTime(), d: dayKey(s.startedAt), kind: kindOf(s), sets, planned, skippedEx: s.exercises.filter((e) => e.skipped || !doneN(e)).length, exercises: s.exercises.length };
    });
    const ever = rows.length > 0;
    const firstDay = ever ? rows[0].d : null;
    // Windows are whole LOCAL days compared by 'YYYY-MM-DD' key ("the last N days" = today and the N-1 before it),
    // never millisecond offsets from `now`, so a session on a window's edge counts the same at 00:10 and 23:50.
    const kAgo = (n) => { const c = new Date(sod(now)); c.setDate(c.getDate() - n); return dayKey(c); };
    const inDays = (k, from, to) => k > kAgo(from) && k <= kAgo(to || 0); // from days ago (exclusive) to `to` days ago (inclusive)
    const trackedDays = ever ? daysApart(firstDay, day) + 1 : 0; // whole days, today included
    const within = (r, days) => inDays(r.d, days);
    const endOfToday = sod(now) + DAY - 1; // for engine helpers that take (hours, now): aligns their window to day edges
    const strengthRows = rows.filter((r) => r.kind === 'strength');

    /* Frequency */
    // Frequency counts complete days: until a session is logged today, the windows end yesterday, so a once-a-week
    // trainer isn't "below plan" every training-day morning (today joins the window once it has a session).
    const off = ever && rows[rows.length - 1].d === day ? 0 : 1;
    const in28 = rows.filter((r) => inDays(r.d, 28)); // counts: today and the 27 days before
    const strength28 = in28.filter((r) => r.kind === 'strength').length;
    const strengthWin = strengthRows.filter((r) => inDays(r.d, 28 + off, off)).length; // pace: 28 complete days
    const weeks = Math.max(1, Math.min(4, (trackedDays - off) / 7));
    const buckets = [3, 2, 1, 0].map((k) => strengthRows.filter((r) => inDays(r.d, (k + 1) * 7 + off, k * 7 + off)).length);
    const frequency = {
      strength28, runs28: in28.filter((r) => r.kind === 'run').length, sessions28: in28.length,
      weeks: r2(weeks), perWeek: ever ? r2(strengthWin / weeks) : null, trackedWeeks: r2(Math.max(0, trackedDays - off) / 7), endsToday: off === 0,
      strength21: strengthRows.filter((r) => inDays(r.d, 21 + off, off)).length,
      buckets, activeWeeks: buckets.filter((n) => n > 0).length,
      plan: { strengthPerWeek: goalS, runsPerWeek: goalR },
    };

    /* Muscle balance (28 days; primary 1, secondary 0.5) */
    const load = WT.muscleLoad(24 * 28, endOfToday);
    const scale = Math.min(28, Math.max(trackedDays, 1)) / 28;
    const lastByGroup = {};
    all.forEach((s) => s.exercises.forEach((e) => {
      const ex = WT.ex(e.exId);
      if (!ex || doneN(e) < 1) return;
      const g = (WT.MUSCLES[ex.primary] || {}).group;
      if (g) lastByGroup[g] = dayKey(s.startedAt);
    }));
    const groups = {};
    GROUPS6.forEach((g) => {
      let sets = 0, target = 0;
      Object.keys(WT.MUSCLES).forEach((m) => {
        if (WT.MUSCLES[m].group !== g) return;
        sets += load[m] || 0;
        target += WT.weeklyTarget(m) * 4;
      });
      target *= scale;
      const lastDay = lastByGroup[g] || null;
      groups[g] = { sets: r1(sets), target: r1(target), ratio: target ? r2(sets / target) : null, lastDay, daysSince: lastDay ? daysApart(lastDay, day) : null };
    });
    const tb = WT.trainingBalance(28, endOfToday);
    const balance = Object.assign({ days: 28, scale: r2(scale), groups }, {
      upper: tb.upper, lower: tb.lower, core: tb.core, push: tb.push, pull: tb.pull, total: tb.total,
      upperShare: r2(tb.upperShare), pushShare: r2(tb.pushShare),
    });

    /* Completion (last 28 days) */
    const planned = in28.filter((r) => r.planned && r.kind !== 'run');
    const compRatio = planned.length ? planned.reduce((a, r) => a + Math.min(1, r.sets / r.planned), 0) / planned.length : null;
    const exN = planned.reduce((a, r) => a + r.exercises, 0), skN = planned.reduce((a, r) => a + r.skippedEx, 0);
    const completion = {
      n: planned.length, ratio: r2(compRatio), planned: planned.reduce((a, r) => a + r.planned, 0), done: planned.reduce((a, r) => a + Math.min(r.sets, r.planned), 0),
      exercises: exN, skipped: skN, skipRate: exN ? r2(skN / exN) : null,
    };

    /* Strength: 21 days vs the 35 before, like for like (B.strength rules, ≥ 2 sessions in each window) */
    const lifts = [];
    let liftsLogged = 0;
    const series = [];
    WT.trackedExercises().forEach(({ ex }) => {
      const tt = WT.trackType(ex);
      if ((tt !== 'weight' && tt !== 'reps') || ex.unit === 'sec' || ex.primary === 'cardio') return;
      const inWin = WT.exerciseHistory(ex.id, null, 'straight').filter((h) => {
        return inDays(dayKey(h.date), 56) && h.intensity !== 'burnout';
      });
      if (inWin.length) series.push({ ex, inWin });
    });
    /* Unit-switch guard. Weights are stored as plain numbers in whatever unit was set when they were logged, and
     * switching lb ↔ kg converts nothing, so a switch looks like a ±55–120% strength change. A "step" is a loaded
     * lift whose top weight changes between two consecutive comparable sessions (same set type + technique) by a
     * ratio within ±8% of 2.2046 or 0.4536. It counts only when corroborated: ≥ 2 lifts step within the same
     * 7 days, or the step is on the only loaded lift in the window (a single odd jump among steady lifts is not a
     * unit switch). Entries of loaded lifts before the most recent confirmed step are then left out. */
    const steps = [];
    let loadedLifts = 0;
    series.forEach(({ ex, inWin }) => {
      if (!inWin.some((h) => h.metrics.topWeight > 0)) return;
      loadedLifts++;
      WT.historyGroups(inWin, ex.id).forEach((g) => {
        for (let i = 1; i < g.entries.length; i++) {
          const a = g.entries[i - 1].metrics.topWeight, b = g.entries[i].metrics.topWeight;
          if (!(a > 0 && b > 0)) continue;
          const q = b / a;
          if (Math.abs(q / 2.2046 - 1) <= 0.08 || Math.abs(q / 0.4536 - 1) <= 0.08) steps.push({ id: ex.id, d: dayKey(g.entries[i].date) });
        }
      });
    });
    let unitStep = null;
    steps.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)).some((st0) => {
      const near = steps.filter((x) => Math.abs(daysApart(x.d, st0.d)) <= 6);
      const ids = new Set(near.map((x) => x.id));
      if (ids.size >= 2 || (loadedLifts === 1 && ids.size === 1)) {
        unitStep = near.reduce((m, x) => (x.d > m ? x.d : m), st0.d); // latest step day in the cluster
        return true;
      }
      return false;
    });
    series.forEach(({ ex, inWin: all0 }) => {
      const inWin = unitStep ? all0.filter((h) => !(h.metrics.topWeight > 0) || dayKey(h.date) >= unitStep) : all0;
      liftsLogged++;
      if (!inWin.length) return;
      const lf = WT.likeForLike(inWin, ex.id);
      if (lf.contextual || lf.type === 'legacy' || lf.type === 'burnout') return;
      const loaded = lf.entries.some((h) => h.metrics.topWeight > 0);
      const val = (h) => {
        const full = h.sets.filter((x) => !(x.tech && x.tech.id === 'partial'));
        if (loaded) return Math.max(0, ...full.filter((x) => x.w > 0 && x.r > 0 && x.r <= 12).map((x) => WT.e1rm(x.w, x.r)));
        return Math.max(0, ...full.map((x) => x.r));
      };
      const recent = lf.entries.filter((h) => inDays(dayKey(h.date), 21)).map(val).filter((v) => v > 0);
      const prior = lf.entries.filter((h) => !inDays(dayKey(h.date), 21)).map(val).filter((v) => v > 0);
      if (recent.length < 2 || prior.length < 2) return;
      const rv = recent.reduce((a, v) => a + v, 0) / recent.length, pv = prior.reduce((a, v) => a + v, 0) / prior.length;
      const pct = (rv - pv) / pv;
      lifts.push({ id: ex.id, name: ex.name, pct: Math.round(pct * 1000) / 10, dir: pct > 0.03 ? 'up' : pct < -0.03 ? 'down' : 'stable', recent: r1(rv), prior: r1(pv), nRecent: recent.length, nPrior: prior.length, loaded, type: lf.type });
    });
    const up = lifts.filter((l) => l.dir === 'up').length, down = lifts.filter((l) => l.dir === 'down').length, n = lifts.length;
    let status = 'insufficient';
    if (n >= 2) {
      if (down >= 2 && down > up && down / n >= 0.4) status = 'declining';
      else if (up >= 2 && up > down && up / n >= 0.4) status = 'improving';
      else status = 'stable';
    }
    const strength = { status, n, up, down, stable: n - up - down, lifts: lifts.sort((a, b) => a.pct - b.pct), liftsLogged, unitStep };

    /* Recovery signals */
    const daySet = new Set(rows.map((r) => r.d));
    let streak = 0;
    const cur = new Date(sod(now));
    if (!daySet.has(dayKey(cur))) cur.setDate(cur.getDate() - 1);
    while (daySet.has(dayKey(cur))) {
      streak++;
      cur.setDate(cur.getDate() - 1);
    }
    const streakLimit = goalS >= 6 ? 6 : goalS >= 5 || goalS + goalR >= 6 ? 5 : 4; // same as WT.suggestNext
    const setsIn = (from, to) => all.filter((s) => inDays(dayKey(s.startedAt), from, to) && s.type !== 'cardio').reduce((a, s) => a + ((s.totals && s.totals.sets) || 0), 0);
    const sets7 = setsIn(7, 0);
    const priorS = all.filter((s) => inDays(dayKey(s.startedAt), 35, 7) && s.type !== 'cardio');
    const priorWeeks = WT.clamp(((strengthRows.length ? daysApart(strengthRows[0].d, day) + 1 : 0) - 7) / 7, 1, 4);
    const typical = priorS.length >= 3 ? Math.round(setsIn(35, 7) / priorWeeks) : null;
    const spike = typical != null && typical >= 15 && sets7 >= typical * 1.35 && sets7 - typical >= 10;
    const tr = WT.health && WT.health.training ? WT.health.training(endOfToday) : null;
    let rated = 0;
    if (tr) WT.db.history.forEach((s) => { if (inDays(dayKey(s.endedAt || s.startedAt), 14)) s.exercises.forEach((e) => { if (!e.skipped && e.repMin && e.effort && (e.sets || []).some((x) => x.done && !WT.isStagedSet(x) && +x.r > 0)) rated++; }); });
    const an = WT.trainingAnalysis({ weekly: WT.muscleLoad(24 * 7, now), fatigue: WT.muscleLoad(48, now) });
    // Longest stretch without a session, within the last 28 days (only since tracking began)
    let longestGap28 = null;
    if (ever) {
      const c = new Date(Math.max(keyMs(kAgo(27)), keyMs(firstDay)));
      let run = 0, gap = 0;
      for (let i = 0; i < 29 && dayKey(c) <= day; i++, c.setDate(c.getDate() + 1)) {
        run = daySet.has(dayKey(c)) ? 0 : run + 1;
        gap = Math.max(gap, run);
      }
      longestGap28 = gap;
    }
    const lastStrength = strengthRows.length ? strengthRows[strengthRows.length - 1] : null;
    const recovery = {
      streak, streakLimit, trainedToday: daySet.has(day),
      sets7, typical, spike,
      hardShare: tr && tr.hardShare != null ? r2(tr.hardShare) : null, rated,
      entries14: tr ? tr.entries14 : 0, missed14: tr ? tr.missed14 : 0,
      recovering: an.recovering.filter((g) => GROUPS6.includes(g)),
      longestGap28,
      daysSinceStrength: lastStrength ? daysApart(lastStrength.d, day) : null,
    };

    /* Resting HR (informational only) */
    let rhr = null;
    if (WT.bio && WT.bio.rhrSummary) {
      try {
        const sm = WT.bio.hasData && WT.bio.hasData() ? WT.bio.rhrSummary(now) : null;
        if (sm) rhr = { avg7: r1(sm.avg7), baseline: sm.baseline ? r1(sm.baseline.v) : null, diff: r1(sm.diff), n7: sm.n7 };
      } catch (e) {
        rhr = null;
      }
    }

    const sessions = rows.filter((r) => within(r, 90)).map((r) => ({ d: r.d, kind: r.kind, sets: r.sets, planned: r.planned, skippedEx: r.skippedEx, exercises: r.exercises }));
    const last = rows[rows.length - 1];
    const lastSessionDay = last ? last.d : null;
    const sig = ['t1', rows.length, last ? last.s.id + '|' + (last.s.endedAt || '') : '', WT.db.history.length, goalS, goalR, (p.prioritize || []).join(','), rhr ? rhr.avg7 + '/' + rhr.baseline : ''].join(':');
    return { v: 1, day, ever, firstDay, trackedDays: r2(trackedDays), sessions, frequency, balance, completion, strength, recovery, rhr, lastSessionDay, sig };
  };

  /* ═════════════════════ ASSESS (pure) ═════════════════════ */
  const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
  const fmt1 = (v) => (v == null ? '—' : String(Math.round(v * 10) / 10));
  const pctS = (v) => `${v > 0 ? '+' : ''}${Math.round(v)}%`;
  const FACTOR = { sufficient: 1, limited: 0.6 };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtDay = (k) => `${MONTHS[+k.slice(5, 7) - 1]} ${+k.slice(8, 10)}`;
  const cat = (id, label, o) => Object.assign({ id, label, status: 'unknown', confidence: 'unavailable', text: '', metrics: {}, evidence: [], need: null, since: null, stale: false }, o);
  const median = (a) => {
    if (!a.length) return null;
    const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  WT.intel.assessTraining = function (t, ctx) {
    ctx = ctx || {};
    const day = ctx.day || (t && t.day) || null;
    const planS = (ctx.plan && +ctx.plan.strengthPerWeek) || (t && t.frequency && t.frequency.plan.strengthPerWeek) || 3;
    const recs = [];
    const has90 = !!(t && t.sessions && t.sessions.length);
    const ever = !!(t && t.ever);
    const f = (t && t.frequency) || { strength28: 0, perWeek: null, trackedWeeks: 0, strength21: 0, activeWeeks: 0, buckets: [0, 0, 0, 0] };
    const s28 = f.strength28 || 0;
    const tw = f.trackedWeeks || 0;

    /* ── Balance ── */
    let balance;
    const bal = t && t.balance;
    let neglected = [];
    if (!ever || !bal) balance = cat('balance', 'Training balance', { need: 'Log a few strength workouts to see how your training is spread across muscle groups.', since: day });
    else {
      const conf = s28 >= 6 && tw >= 3 ? 'sufficient' : s28 >= 3 ? 'limited' : 'insufficient';
      const gs = bal.groups;
      const ratios = GROUPS6.map((g) => gs[g].ratio || 0);
      const metrics = { groups: gs, upperShare: bal.upperShare, pushShare: bal.pushShare, totalSets: bal.total, strengthSessions28: s28 };
      const evidence = [`${plural(s28, 'strength session')} in the last 28 days`];
      if (conf === 'insufficient') {
        balance = cat('balance', 'Training balance', { confidence: 'insufficient', metrics, evidence, need: `Needs at least 3 strength sessions in 28 days to judge balance (${s28} so far).`, since: day });
      } else {
        // Neglected: only with a solid base (≥ 8 strength sessions over ≥ 2 active weeks)
        const gate = s28 >= 8 && (f.activeWeeks || 0) >= 2;
        if (gate) {
          neglected = GROUPS6.filter((g) => {
            const others = GROUPS6.filter((x) => x !== g).map((x) => gs[x].ratio || 0);
            const mo = median(others);
            const low = (gs[g].ratio || 0) < 0.4 && mo >= 0.6 && (gs[g].ratio || 0) < 0.5 * mo;
            const stale = gs[g].daysSince != null ? gs[g].daysSince >= 14 : gs[g].sets === 0;
            return low || (stale && (f.perWeek || 0) >= 2);
          }).sort((a, b) => (gs[a].ratio || 0) - (gs[b].ratio || 0));
        }
        const upperHeavy = bal.total >= 40 && bal.upperShare != null && (bal.upperShare > 0.75 || bal.upperShare < 0.35);
        const pushSkew = bal.push + bal.pull >= 30 && bal.pushShare != null && (bal.pushShare > 0.65 || bal.pushShare < 0.35);
        GROUPS6.forEach((g) => evidence.push(`${WT.cap ? WT.cap(g) : g}: ${fmt1(gs[g].sets)} of ~${Math.round(gs[g].target)} target sets`));
        if (bal.total) evidence.push(`Upper ${Math.round((bal.upperShare || 0) * 100)}% / lower ${Math.round((1 - (bal.upperShare || 0)) * 100)}% of ${bal.total} sets`);
        if (bal.push + bal.pull) evidence.push(`Push ${Math.round((bal.pushShare || 0) * 100)}% / pull ${Math.round((1 - (bal.pushShare || 0)) * 100)}%`);
        let status = 'on-track', text;
        const low = GROUPS6.slice().sort((a, b) => (gs[a].ratio || 0) - (gs[b].ratio || 0));
        if (neglected.length) {
          status = 'attention';
          const g = neglected[0];
          text = `${WT.cap ? WT.cap(GROUP_NAME[g]) : g} got ${fmt1(gs[g].sets)} sets in 28 days against a target of about ${Math.round(gs[g].target)}${gs[g].daysSince != null && gs[g].daysSince >= 14 ? `, last trained ${gs[g].daysSince} days ago` : ''}.`;
        } else if (upperHeavy) {
          status = 'attention';
          text = `${Math.round(bal.upperShare * 100)}% of your last ${bal.total} strength sets were ${bal.upperShare > 0.5 ? 'upper' : 'lower'} body.`;
        } else if (pushSkew) {
          status = 'attention';
          text = `Pushing work is ${Math.round(bal.pushShare * 100)}% of push + pull sets over 28 days (${bal.push} vs ${bal.pull}).`;
        } else if (ratios.every((r) => r >= 0.8)) {
          status = 'positive';
          text = 'Every muscle group is at or near its weekly set target over the last 28 days.';
        } else {
          text = `Training is spread across muscle groups; ${GROUP_NAME[low[0]]} is furthest from target (${fmt1(gs[low[0]].sets)} of ~${Math.round(gs[low[0]].target)} sets).`;
        }
        const need = conf === 'sufficient' ? null : !gate ? `Muscle groups are only flagged as under-trained after 8 strength sessions across 2+ weeks (${s28} so far).` : 'Three tracked weeks give a steadier picture.';
        balance = cat('balance', 'Training balance', { status, confidence: conf, text, metrics, evidence, need, since: day });
        const fac = FACTOR[conf];
        if (neglected.length) {
          const g = neglected[0];
          recs.push({ id: `focus-${g}`, text: `Add ${WORK_NAME[g]} work to your next session or two.`, why: balance.text, evidence: [evidence[0], evidence.find((e) => e.toLowerCase().startsWith(g)) || ''].filter(Boolean), score: r2(2 * fac) });
        }
        if (upperHeavy && neglected[0] !== 'legs') // same cause as focus-legs: one action, not two
          recs.push({ id: 'upper-lower', text: bal.upperShare > 0.5 ? 'Fit a lower-body or full-body session into this week.' : 'Fit an upper-body or full-body session into this week.', why: `${Math.round(bal.upperShare * 100)}% of ${bal.total} strength sets in 28 days were upper body.`, evidence: [`Upper ${bal.upper} sets, lower ${bal.lower} sets (28 days)`], score: r2((bal.upperShare > 0.85 || bal.upperShare < 0.25 ? 2 : 1) * fac) });
        if (pushSkew)
          recs.push({ id: 'push-pull', text: bal.pushShare > 0.5 ? 'Add a row or pulldown to your next upper-body session.' : 'Add a press to your next upper-body session.', why: `Push ${bal.push} sets vs pull ${bal.pull} sets over 28 days.`, evidence: [`Push share ${Math.round(bal.pushShare * 100)}%`], score: r2(1 * fac) });
      }
    }

    /* ── Strength ── */
    let strength;
    const st = t && t.strength;
    // Enough recent training for a dip to mean something: ≥ 75% of the plan's sessions over the 3 weeks (at least 2).
    // A 1-a-week plan followed exactly (3 sessions in 21 days) counts; 4 a week needs 9.
    const trainedEnough = (f.strength21 || 0) >= Math.max(2, Math.floor(0.75 * planS * 3));
    const perWeek = ever ? f.perWeek : null;
    // Below plan only by more than max(0.25, 20% of the plan) a week: one session's rounding never flips it for small plans
    const consistent = ever && tw >= 3 ? perWeek >= planS - Math.max(0.25, 0.2 * planS) : null;
    // "Regular training" only when both the last 3 weeks and the 4-week average agree with the plan
    const regular = trainedEnough && consistent !== false;
    let strengthDir = null;
    const unitStep = (st && st.unitStep) || null;
    const unitNote = unitStep ? `Weights before ${fmtDay(unitStep)} look like they were logged in the other unit (lb/kg), so they aren't compared.` : null;
    if (!ever || !st || (!st.liftsLogged && !s28)) strength = cat('strength', 'Strength', { need: 'Strength trends need the same exercise logged across several weeks.', since: day });
    else if (st.n < 2) {
      strength = cat('strength', 'Strength', {
        confidence: 'insufficient', metrics: { comparable: st.n, logged: st.liftsLogged, unitStep },
        evidence: [`${plural(st.n, 'lift')} with 2+ comparable sessions in both the last 3 weeks and the 5 before`],
        need: unitNote ? `${unitNote} Trends return once lifts are logged twice in each window since then.` : 'Needs 2+ lifts each logged at least twice in the last 3 weeks and twice in the 5 weeks before, with the same set type.', since: day,
      });
    } else {
      const conf = st.n >= 3 ? 'sufficient' : 'limited';
      strengthDir = st.status === 'improving' ? 'up' : st.status === 'declining' ? 'down' : 'stable';
      const med = median(st.lifts.map((l) => l.pct));
      const evidence = [`${st.up} of ${st.n} comparable lifts up, ${st.down} down, ${st.stable} within ±3% (last 3 weeks vs the 5 before)`];
      st.lifts.slice().sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 3).forEach((l) => evidence.push(`${l.name}: ${pctS(l.pct)} ${l.loaded ? 'est. 1RM' : 'reps'}`));
      let status, text;
      if (strengthDir === 'up') {
        status = 'positive';
        text = `${st.up} of ${st.n} comparable lifts improved over the last 3 weeks (median ${pctS(med)}).`;
      } else if (strengthDir === 'down') {
        status = trainedEnough ? 'attention' : 'neutral';
        text = regular ? `${st.down} of ${st.n} comparable lifts dipped over the last 3 weeks while you trained regularly (median ${pctS(med)}).` : `${st.down} of ${st.n} comparable lifts dipped, with ${plural(f.strength21 || 0, 'strength session')} logged in the last 3 weeks.`;
      } else {
        status = 'on-track';
        text = `Strength is holding: ${st.stable} of ${st.n} comparable lifts within ±3% over the last 3 weeks.`;
      }
      strength = cat('strength', 'Strength', { status, confidence: conf, text, metrics: { comparable: st.n, up: st.up, down: st.down, stable: st.stable, medianPct: r1(med), lifts: st.lifts, unitStep }, evidence: unitNote ? evidence.concat(unitNote) : evidence, need: conf === 'limited' ? 'More lifts repeated with the same set type make this steadier.' : null, since: day });
    }

    /* ── Recovery ── */
    let recovery;
    const rc = t && t.recovery;
    const rhr = (t && t.rhr) || (ctx.bio && ctx.bio.rhr) || null;
    const rhrElevated = !!(rhr && rhr.diff != null && rhr.baseline != null && (rhr.n7 == null || rhr.n7 >= 3) && rhr.diff >= 5);
    let signals = 0;
    if (!ever || !rc) recovery = cat('recovery', 'Recovery', { need: 'Recovery signals come from logged workouts and effort ratings. Sleep and HRV are not available in Forge.', since: day });
    else if (s28 < 3) {
      recovery = cat('recovery', 'Recovery', { confidence: 'insufficient', metrics: { streak: rc.streak, sets7: rc.sets7 }, evidence: [`${plural(s28, 'strength session')} in the last 28 days`], need: 'Needs at least 3 strength sessions in 28 days. Sleep and HRV are not available in Forge.', since: day });
    } else {
      const fired = [];
      const evidence = [];
      if (rc.streak >= rc.streakLimit) fired.push(`${rc.streak} training days in a row (limit ${rc.streakLimit} for your plan)`);
      if (rc.spike) fired.push(`${rc.sets7} strength sets in the last 7 days vs a typical ~${rc.typical}`);
      if (rc.hardShare != null && rc.hardShare >= 0.6) fired.push(`${Math.round(rc.hardShare * 100)}% of rated exercises in 14 days rated hard`);
      if (rc.entries14 >= 4 && rc.missed14 / rc.entries14 >= 0.5) fired.push(`${rc.missed14} of ${rc.entries14} exercises in 14 days fell short of their rep targets`);
      if (strengthDir === 'down' && regular) fired.push(`${st.down} of ${st.n} comparable lifts dipped while training regularly`);
      signals = fired.length;
      fired.forEach((x) => evidence.push(x));
      if (!rc.spike && rc.typical != null) evidence.push(`${rc.sets7} strength sets in 7 days (typical week ~${rc.typical})`);
      if (rc.streak && rc.streak < rc.streakLimit) evidence.push(`${plural(rc.streak, 'training day')} in a row`);
      if (rc.longestGap28 != null) evidence.push(`Longest stretch with no logged session in 28 days: ${plural(rc.longestGap28, 'day')}`);
      if (rc.recovering && rc.recovering.length) evidence.push(`Trained heavily in the last 48 h: ${rc.recovering.join(', ')}`);
      if (rhr && rhr.avg7 != null && rhr.baseline != null) evidence.push(`Resting HR 7-day average ${Math.round(rhr.avg7)} bpm vs baseline ${Math.round(rhr.baseline)} bpm (informational)`);
      const conf = rc.hardShare != null && s28 >= 6 ? 'sufficient' : 'limited';
      let status, text;
      if (signals >= 2) {
        status = 'attention';
        text = `${plural(signals, 'sign')} of accumulated fatigue: ${fired.slice(0, 2).join('; ')}.`;
      } else if (signals === 1) {
        status = 'neutral';
        text = `One thing to watch: ${fired[0]}.`;
      } else {
        status = 'on-track';
        text = rc.daysSinceStrength != null && rc.daysSinceStrength >= 1 ? `No strain signals in your logs; last strength session ${rc.daysSinceStrength === 1 ? 'yesterday' : rc.daysSinceStrength + ' days ago'}.` : 'No strain signals in your logs.';
      }
      recovery = cat('recovery', 'Recovery', {
        status, confidence: conf, text,
        metrics: { streak: rc.streak, streakLimit: rc.streakLimit, sets7: rc.sets7, typical: rc.typical, hardShare: rc.hardShare, missed14: rc.missed14, entries14: rc.entries14, longestGap28: rc.longestGap28, daysSinceStrength: rc.daysSinceStrength, signals, rhrDiff: rhr ? rhr.diff : null },
        evidence,
        need: conf === 'sufficient' ? 'Sleep and HRV are not available in Forge.' : 'Rate effort on exercises (easy / hard) to sharpen this. Sleep and HRV are not available in Forge.',
        since: day,
      });
      // RHR never counts toward signals, so it can't cause this on its own
      // Not alongside "fewer sessions than planned": the two would contradict each other
      if (signals >= 2 && consistent !== false) recs.push({ id: 'recovery-week', text: 'Take a lighter week: fewer sets, same weights.', why: recovery.text, evidence: fired.concat(rhrElevated ? [`Resting HR ${fmt1(rhr.diff)} bpm above baseline (informational)`] : []), score: r2((signals >= 3 ? 3 : 2) * FACTOR[conf]) });
    }

    /* ── Consistency (feeds actions and facts) ── */
    if (consistent === false) {
      const conf = tw >= 4 ? 'sufficient' : 'limited';
      const zeroWeeks = (f.buckets || []).filter((n) => n === 0).length;
      recs.push({
        id: 'consistency',
        text: `Book ${plural(planS, 'strength session')} on fixed days this week.`,
        why: `Strength sessions are averaging ${fmt1(perWeek)} a week over the last ${plural(Math.round(Math.min(4, tw)), 'week')} against a plan of ${plural(planS, 'strength session')} a week.`,
        evidence: [`${plural(s28, 'strength session')} logged in 28 days`].concat(zeroWeeks ? [`${plural(zeroWeeks, 'week')} of the last 4 with no logged strength session`] : []),
        score: r2((perWeek < 0.5 * planS ? 2 : 1) * FACTOR[conf]),
      });
    }

    const facts = {
      hasTraining: has90,
      strengthSessions28: s28,
      perWeek: perWeek == null ? null : r2(perWeek),
      consistent,
      strengthDir,
      strengthLifts: st ? st.n : 0,
      trainedEnough,
      neglected,
      recoverySignals: signals,
      unitStep,                      // 'YYYY-MM-DD' of a detected lb↔kg switch (older loaded-lift entries not compared), or null
      rhrElevated,
      lastSessionDay: (t && t.lastSessionDay) || null,
      newSessionToday: !!(t && t.lastSessionDay && day && t.lastSessionDay === day),
    };
    recs.sort((a, b) => b.score - a.score);
    return { balance, strength, recovery, facts, recommendations: recs };
  };
})();
