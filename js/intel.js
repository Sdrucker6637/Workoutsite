/* Overall Progress — fitness intelligence (pure). See docs/INTEL_CONTRACT.md.
 *
 * WT.intel.assess(snap, prev) turns a plain-JSON snapshot (built by WT.intel.gather in js/intel-data.js) into the
 * Overall Progress assessment: six categories (weight, body and nutrition here; balance, strength and recovery from
 * WT.intel.assessTraining in js/intel-training.js), cross-category findings, at most three ranked actions, a
 * headline, daily / weekly / monthly notes and what data is missing.
 *
 * Rules of the house:
 *   - Pure and deterministic: reads only `snap` and `prev`. No WT.db, no clock, no WT.* data functions.
 *   - Missing data is never zero. Days without food entries are "not logged"; days without a session are never "missed".
 *   - Confidence: sufficient | limited | insufficient | unavailable. The last two make no claims and no actions.
 *   - Scale body-fat and lean values are labelled as scale estimates. Resting heart rate is evidence only.
 *   - Intel never changes generated workouts.
 */
globalThis.WT = globalThis.WT || {};
WT.intel = WT.intel || {};
(function () {
  const WT = globalThis.WT;
  const I = WT.intel;

  /* ═════════════════════ CONSTANTS ═════════════════════ */
  const KG_LB = 2.20462;
  const CONF_W = { sufficient: 1, limited: 0.6 };
  const OK_CONF = (c) => c === 'sufficient' || c === 'limited';
  const CAT_IDS = ['weight', 'body', 'nutrition', 'balance', 'strength', 'recovery'];
  const CAT_LABEL = { weight: 'Weight', body: 'Body composition', nutrition: 'Nutrition', balance: 'Workout balance', strength: 'Strength', recovery: 'Recovery' };
  const CAT_SIG = { weight: 'body', body: 'body', nutrition: 'nutrition', balance: 'training', strength: 'training', recovery: 'training' };
  const GOAL_NAME = { 'fat-loss': 'fat loss', 'muscle-gain': 'muscle gain', strength: 'strength', maintain: 'maintenance', general: 'general fitness' };
  // Thresholds (documented in the completion report; tests may read them)
  const T = {
    weightDaysSufficient: 10, weightSpanSufficient: 21,
    fatLoss: { fast: -1.0, tooFast: -1.25, ideal: -0.5, slow: -0.25 },            // % of bodyweight per week
    gain: { fast: 0.5, slow: 0.1 },
    maintainBand: 0.25, hysteresis: 0.1,
    fatMeaningful28: 1.0, fatMeaningful56: 1.5,                       // % points (BIA day-to-day noise is ±1–2)
    leanLossKg: 1.0, leanLossPct: 0.015,
    fatDaysSufficient: 10,
    nutSufficient: 18, nutLimited: 5,                                 // valid logged days of the last 28
    proteinConsistent: 0.7, proteinInconsistent: 0.6,
    incompleteShare: 0.4,                                             // a day with < 2 entries and < 40% of the protein target
    calOff: 0.12, calDaysMin: 5, calDeficitDeep: -0.15,
    proteinFloor: { 'fat-loss': 1.8, default: 1.6 },                  // g per kg bodyweight (information only)
    staleActionDays: 14, staleCategoryDays: 14,
  };
  I.THRESHOLDS = T;

  /** Rule id → what it checks. Order is the tie-break order for actions with equal scores. */
  const RULES = {
    X1: 'Weight and lean-mass estimate both falling while protein is inconsistent → protein first',
    X1b: 'Weight and lean-mass estimate falling while strength holds → likely bioimpedance variability, no action',
    X1c: 'Weight and lean-mass estimate falling, strength falling, protein consistent → check deficit or consistency',
    X2: 'Weight stable while body fat or waist falls → recomposition, not a plateau',
    X3: 'Training consistent but protein inconsistent → prioritise nutrition',
    X4: 'Strength declining across lifts with regular training → check protein, deficit, then recovery',
    X4b: 'Strength declining after fewer logged sessions → consistency, not fatigue',
    X5: 'Fat-loss goal and weight falling faster than 1% a week with strength or lean estimate falling → ease the deficit',
    X6: 'Fat-loss goal, weight stable for 4 weeks, no fat/waist change, calories at or above target → check calorie target',
    X7: 'Fat-loss goal but weight and body fat rising → check calories (or log food)',
    X8: 'Muscle-gain goal, weight not rising, strength not rising → eat a little more',
    X9: 'Training balance recommendations (lagging muscle groups, upper/lower, push/pull, consistency, recovery)',
    X10: 'Weight or body moving against the goal with too little food logged → log food to find the cause',
    X11: 'Consistent training, strength rising and fat falling → positive',
    X12: 'Resting heart rate above baseline together with training strain signals → information only',
    N2: 'Protein below target on most logged days (sufficient or limited data) → protein action on its own',
    N1: 'Protein target below a common g/kg minimum for the goal → information only (target never changed)',
  };
  I.RULES = RULES;
  const RULE_ORDER = Object.keys(RULES);

  /* ═════════════════════ PURE HELPERS ═════════════════════ */
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const dayMs = (k) => { const [y, m, d] = String(k).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (k, n) => { const x = new Date(dayMs(k) + n * 864e5); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`; };
  const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 864e5);
  const validDay = (k) => /^\d{4}-\d{2}-\d{2}$/.test(String(k || ''));
  const rnd = (v, dp) => { const f = 10 ** (dp || 0); const r = Math.round(v * f) / f; return r === 0 ? 0 : r; };
  const fx = (v, dp) => { const r = rnd(v, dp); return dp ? r.toFixed(dp) : String(r); };
  const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
  const uniq = (a) => [...new Set(a.filter((x) => x != null && x !== ''))];
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const massU = (u) => (u === 'kg' ? 'kg' : 'lb');
  const toMass = (kg, u) => (u === 'kg' ? kg : kg * KG_LB);
  const mass = (kg, u, dp) => `${fx(toMass(Math.abs(kg), u), dp == null ? 1 : dp)} ${massU(u)}`;
  const len = (cm, u) => (u === 'kg' ? `${fx(Math.abs(cm), 1)} cm` : `${fx(Math.abs(cm) / 2.54, 1)} in`);
  const pctTxt = (p) => fx(Math.abs(p), Math.abs(p) < 1 ? 2 : 1); // 0.46 %, not "0.5 %" next to a 0.5–1 % band
  const lastOf = (a) => (a && a.length ? a[a.length - 1] : null);
  const inWin = (pts, from, to) => (pts || []).filter((p) => p && validDay(p.k) && p.k >= from && p.k <= to && isNum(p.v));
  const trendOk = (t) => !!t && t.dir && t.dir !== 'insufficient' && isNum(t.change);
  // A 56-day trend counts only when its readings really span ≥ 49 days. B.trend's `change` is slope × 56, so the
  // change actually measured is slope × span; never state more than that (no extrapolation).
  const long56 = (t) => trendOk(t) && isNum(t.span) && t.span >= 49;
  const measured56 = (t) => (t.change * t.span) / 56;
  const weeksOf = (t) => Math.round(t.span / 7);
  const trim1 = (v) => fx(v, 1).replace(/\.0$/, '');
  const clip = (s, n) => { s = String(s); if (s.length <= n) return s; const c = s.slice(0, n - 1); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 12)).replace(/[\s,;:—–-]+$/, '') + '…'; };

  function blank(id) {
    return { id, label: CAT_LABEL[id], status: 'unknown', confidence: 'unavailable', text: '', metrics: {}, evidence: [], need: null, since: null, stale: false };
  }
  function unknownCat(c, confidence, need, evidence) {
    return Object.assign(c, { status: 'unknown', confidence, text: '', need, evidence: evidence || c.evidence || [] });
  }
  /** State at `v`; if it differs from prevState, stay in prevState when a value within ±margin would give it. */
  function hyst(fn, v, prevState, margin) {
    const s = fn(v);
    if (!prevState || s === prevState) return s;
    return fn(v - margin) === prevState || fn(v + margin) === prevState ? prevState : s;
  }

  /* ═════════════════════ WEIGHT ═════════════════════ */
  function weightCat(snap, prevCat) {
    const c = blank('weight');
    const body = snap.body || {};
    const u = snap.unit;
    const pts = body.weight || [];
    const ever = !!(body.ever && body.ever.weight) || pts.length > 0;
    if (!ever) return unknownCat(c, 'unavailable', 'Log your weight (or sync a smart scale) on at least 6 days across 2 weeks.');
    const day = snap.day;
    const win = inWin(pts, addDays(day, -27), day);
    const span = win.length > 1 ? daysBetween(win[0].k, lastOf(win).k) : 0;
    const t = (body.trends || {}).weight;
    const ref = isNum(body.latestKg) ? body.latestKg : lastOf(win) ? lastOf(win).v : lastOf(pts) ? lastOf(pts).v : null;
    c.metrics = { latest: ref != null ? rnd(toMass(ref, u), 1) : null, unit: massU(u), days28: win.length, span28: span, change28: null, perWeekPct: null, dir: null, state: null };
    c.evidence = [`${plural(win.length, 'weigh-in day')} over ${plural(span, 'day')} in the last 4 weeks`];
    if (!trendOk(t) || !isNum(t.perWeek) || !(ref > 0)) {
      return unknownCat(c, 'insufficient', `Weigh in on at least 6 days across 2 weeks (${plural(win.length, 'day')} in the last 4 weeks so far).`);
    }
    c.confidence = win.length >= T.weightDaysSufficient && span >= T.weightSpanSufficient ? 'sufficient' : 'limited';
    if (c.confidence === 'limited') c.need = `Weighing in on 10+ days spread over 3 weeks makes the trend firmer.`;
    const pct = (t.perWeek / ref) * 100;
    const mode = (snap.goal && snap.goal.mode) || 'general';
    c.metrics.change28 = rnd(toMass(t.change, u), 1);
    c.metrics.perWeekPct = rnd(pct, 2);
    c.metrics.dir = t.dir;
    const prevState = prevCat && prevCat.metrics && prevCat.metrics.goalMode === mode ? prevCat.metrics.state : null;
    const moved = `Weight is ${t.dir === 'down' ? 'down' : 'up'} ${mass(t.change, u)} over 4 weeks (about ${pctTxt(pct)}% of bodyweight a week)`;
    const noise = isNum(t.noise) && t.noise > 0 ? `; day-to-day swings of about ±${mass(t.noise * 1.5, u)} are normal` : '';
    const stableTxt = `Weight is stable over 4 weeks (${plural(t.n || win.length, 'weigh-in day')}${noise}).`;
    let state, status, text;
    if (t.dir === 'stable') {
      state = 'stable';
      status = mode === 'maintain' || mode === 'strength' || mode === 'general' ? 'on-track' : 'neutral';
      text = stableTxt;
    } else if (mode === 'fat-loss') {
      if (t.dir === 'up') {
        state = 'off-goal'; status = 'attention';
        text = `${moved}, while your goal is fat loss.`;
      } else {
        const F = T.fatLoss;
        state = hyst((v) => (v <= F.tooFast ? 'too-fast' : v <= F.fast ? 'fast' : v <= F.ideal ? 'on-pace' : v <= F.slow ? 'gradual' : 'slow'), pct, prevState, T.hysteresis);
        status = state === 'on-pace' || state === 'gradual' ? 'on-track' : state === 'slow' ? 'neutral' : 'attention';
        text = state === 'on-pace' ? `${moved}, within the 0.5–1% a week range for fat loss.`
          : state === 'gradual' ? `${moved}, a gradual pace for fat loss, a little under the 0.5–1% a week that is typical.`
          : state === 'slow' ? `${moved}, slower than the 0.5–1% a week typical for fat loss.`
          : `${moved}, faster than the 0.5–1% a week usually advised to keep muscle.`;
      }
    } else if (mode === 'muscle-gain') {
      if (t.dir === 'down') {
        state = 'losing'; status = 'attention';
        text = `${moved}, while your goal is building muscle.`;
      } else {
        state = hyst((v) => (v > T.gain.fast ? 'gaining-fast' : v >= T.gain.slow ? 'on-pace' : 'slow'), pct, prevState, T.hysteresis);
        status = state === 'on-pace' ? 'on-track' : state === 'gaining-fast' ? 'attention' : 'neutral';
        text = state === 'on-pace' ? `${moved}, a steady rate for building muscle (0.1–0.5% a week).`
          : state === 'gaining-fast' ? `${moved}, faster than the 0.1–0.5% a week that mostly adds muscle.`
          : `${moved}, a slow rate for building muscle.`;
      }
    } else {
      state = hyst((v) => (Math.abs(v) <= T.maintainBand ? 'gradual' : 'moving'), pct, prevState, T.hysteresis);
      status = state === 'gradual' ? 'on-track' : mode === 'maintain' ? 'attention' : 'neutral';
      text = `${moved}.`;
    }
    c.metrics.state = state;
    c.metrics.goalMode = mode;
    c.status = status;
    c.text = text;
    return c;
  }

  /* ═════════════════════ BODY COMPOSITION ═════════════════════ */
  function bodyCat(snap) {
    const c = blank('body');
    const body = snap.body || {};
    const u = snap.unit;
    const ever = body.ever || {};
    const has = (k) => !!ever[k] || (body[k] || []).length > 0;
    if (!has('fat') && !has('lean') && !has('waist')) return unknownCat(c, 'unavailable', 'Body-fat readings from a smart scale, or a waist measurement every week or two.');
    const day = snap.day;
    const tr = body.trends || {}, t56 = body.trends56 || {};
    const fatDays = inWin(body.fat, addDays(day, -27), day).length;
    const waistDays = inWin(body.waist, addDays(day, -27), day).length;
    const tf = tr.fat, tl = tr.lean, tw = tr.waist, tf56 = long56(t56.fat) ? t56.fat : null;
    const fat56Down = !!tf56 && tf56.dir === 'down' && Math.abs(measured56(tf56)) >= T.fatMeaningful56;
    const fat56Up = !!tf56 && tf56.dir === 'up' && Math.abs(measured56(tf56)) >= T.fatMeaningful56;
    const fatDown = (trendOk(tf) && tf.dir === 'down' && Math.abs(tf.change) >= T.fatMeaningful28) || fat56Down;
    const fatUp = (trendOk(tf) && tf.dir === 'up' && Math.abs(tf.change) >= T.fatMeaningful28) || fat56Up;
    const leanLatest = lastOf(body.lean) ? lastOf(body.lean).v : null;
    const leanLoss = trendOk(tl) && tl.dir === 'down' && -tl.change >= T.leanLossKg && leanLatest > 0 && -tl.change / leanLatest >= T.leanLossPct;
    const waistDown = trendOk(tw) && tw.dir === 'down';
    const waistUp = trendOk(tw) && tw.dir === 'up';
    c.metrics = {
      fatDays28: fatDays, waistDays28: waistDays,
      fatChange28: trendOk(tf) ? rnd(tf.change, 1) : null, fatDir: trendOk(tf) ? tf.dir : null,
      leanChange28: trendOk(tl) ? rnd(toMass(tl.change, u), 1) : null, leanDir: trendOk(tl) ? tl.dir : null,
      waistDir: trendOk(tw) ? tw.dir : null, fatDown, fatUp, leanLoss, waistDown, waistUp, leanDerived: !!body.leanDerived,
    };
    if (fatDays) c.evidence.push(`${plural(fatDays, 'body-fat reading day')} in the last 4 weeks (scale estimate)`);
    if (waistDays) c.evidence.push(`${plural(waistDays, 'waist measurement')} in the last 4 weeks`);
    if (body.leanDerived && trendOk(tl)) c.evidence.push('Lean mass calculated from weight × (1 − body fat %), so it is an estimate too');
    if (!trendOk(tf) && !trendOk(tw) && !tf56) {
      return unknownCat(c, 'insufficient', `Body-fat or waist readings on at least 6 days across 2 weeks (${plural(fatDays, 'body-fat day')}${waistDays ? `, ${plural(waistDays, 'waist day')}` : ''} in the last 4 weeks so far).`);
    }
    c.confidence = fatDays >= T.fatDaysSufficient || (trendOk(tw) && waistDays >= 6) ? 'sufficient' : 'limited';
    if (c.confidence === 'limited') c.need = 'Body-fat readings on 10+ days a month (or regular waist measurements) firm this up.';
    c.metrics.leanConfidence = body.leanDerived ? 'limited' : c.confidence;
    const mode = (snap.goal && snap.goal.mode) || 'general';
    const parts = [];
    if (trendOk(tf) || tf56) {
      const use28 = trendOk(tf) && tf.dir !== 'stable' && Math.abs(tf.change) >= T.fatMeaningful28;
      const t = use28 ? tf : fat56Down || fat56Up ? tf56 : null;
      if ((fatDown || fatUp) && t) {
        const ch = t === tf56 ? measured56(tf56) : t.change;
        const over = t === tf56 ? `${weeksOf(tf56)} weeks` : '4 weeks';
        parts.push(`body-fat estimate ${t.dir} ${fx(Math.abs(ch), 1)} points over ${over}`);
        c.metrics.fatChange = rnd(ch, 1);
        c.metrics.fatOver = over;
      }
      else parts.push('body-fat estimate stable within normal scale variation (±1–2 points)');
    }
    if (trendOk(tl)) parts.push(leanLoss ? `lean-mass estimate down ${mass(tl.change, u)} over 4 weeks` : `lean-mass estimate ${tl.dir === 'stable' ? 'stable' : `${tl.dir} ${mass(tl.change, u)}`}`);
    if (trendOk(tw)) parts.push(`waist ${tw.dir === 'stable' ? 'stable' : `${tw.dir} ${len(tw.change, u)} over 4 weeks`}`);
    const sentence = parts.length ? parts.join('; ') : '';
    const scaleNote = trendOk(tf) || trendOk(tl) ? ' (scale estimates)' : '';
    c.text = sentence ? sentence.charAt(0).toUpperCase() + sentence.slice(1) + scaleNote + '.' : '';
    if (leanLoss) {
      c.status = 'attention';
      c.text += ' A falling lean estimate is possible muscle loss, not proof of it.';
    } else if (fatDown || waistDown) c.status = mode === 'fat-loss' ? 'positive' : 'on-track';
    else if (fatUp || waistUp) c.status = mode === 'fat-loss' || mode === 'maintain' ? 'attention' : 'neutral';
    else c.status = mode === 'maintain' || mode === 'general' ? 'on-track' : 'neutral';
    return c;
  }

  /* ═════════════════════ NUTRITION ═════════════════════ */
  function nutritionCat(snap, prevCat) {
    const c = blank('nutrition');
    const nut = snap.nutrition || {};
    const tg = snap.targets || {};
    const target = isNum(tg.p) && tg.p > 0 ? tg.p : 150;
    const days = (nut.days || []).filter((d) => d && validDay(d.date) && d.n > 0 && d.date < snap.day);
    if (!nut.everLogged && !days.length) return unknownCat(c, 'unavailable', 'Log food on at least 5 days to see protein and calorie patterns.');
    const lo = Math.round((target * 0.9) / 5) * 5;
    const from28 = addDays(snap.day, -28);
    const in28 = days.filter((d) => d.date >= from28);
    const incomplete = in28.filter((d) => d.n < 2 && (+d.p || 0) < target * T.incompleteShare);
    const valid = in28.filter((d) => !incomplete.includes(d));
    const hits = valid.filter((d) => (+d.p || 0) >= lo).length;
    const avgP = avg(valid.map((d) => +d.p || 0));
    c.metrics = { target, bandLo: lo, logged28: in28.length, valid28: valid.length, incomplete28: incomplete.length, hit28: hits, share: valid.length ? rnd(hits / valid.length, 2) : null, avgP: avgP != null ? Math.round(avgP) : null, proteinState: null, gPerKg: null, calTarget: isNum(tg.cal) && tg.cal > 0 ? tg.cal : null, avgCal: null, calDays: 0, calOff: null };
    c.evidence.push(`${plural(in28.length, 'logged day')} of the last 28${incomplete.length ? ` (${plural(incomplete.length, 'day')} with very little logged left out as possibly incomplete)` : ''}`);
    if (valid.length < T.nutLimited) {
      return unknownCat(c, 'insufficient', `Log food on at least 5 days in 4 weeks (${plural(valid.length, 'complete day')} so far). Days you don’t log are left out, not counted as zero.`);
    }
    c.confidence = valid.length >= T.nutSufficient ? 'sufficient' : 'limited';
    if (c.confidence === 'limited') c.need = `Logging food on 18+ days of 4 weeks makes nutrition patterns reliable (${valid.length} so far).`;
    const share = hits / valid.length;
    const prevState = prevCat && prevCat.metrics ? prevCat.metrics.proteinState : null;
    let st = share >= T.proteinConsistent ? 'consistent' : share < T.proteinInconsistent && avgP < target * 0.9 ? 'inconsistent' : 'mixed';
    if (st === 'mixed' && prevState === 'consistent' && share >= T.proteinInconsistent) st = 'consistent';
    if (st === 'mixed' && prevState === 'inconsistent' && share < T.proteinConsistent && avgP < target * 0.9) st = 'inconsistent';
    c.metrics.proteinState = st;
    c.evidence.push(`Protein ≥ ${lo} g on ${hits} of ${valid.length} logged days; average ${Math.round(avgP)} g vs ${target} g target`);
    let text = `Protein reached ${lo} g or more on ${hits} of ${valid.length} logged days (average ${Math.round(avgP)} g vs your ${target} g target).`;
    c.status = st === 'consistent' ? (share >= 0.85 ? 'positive' : 'on-track') : st === 'inconsistent' ? 'attention' : 'neutral';
    // Protein target vs bodyweight (information only; the user's target is never changed)
    const kg = snap.body && isNum(snap.body.latestKg) ? snap.body.latestKg : null;
    const mode = (snap.goal && snap.goal.mode) || 'general';
    if (kg > 0) {
      const gkg = target / kg;
      c.metrics.gPerKg = rnd(gkg, 2);
      const floor = T.proteinFloor[mode] || T.proteinFloor.default;
      // Only clearly below the floor (≥ 5 %): bodyweight moves daily, and a note that rounds to the floor itself
      // ("about 1.8 g/kg … 1.8 g/kg is a common minimum") would contradict itself.
      if (gkg < floor * 0.95) c.metrics.targetLow = { gPerKg: rnd(gkg, 1), floor, suggest: Math.ceil((floor * kg) / 5) * 5 };
    }
    // Calories: only against a set target, only on days where every item had calories
    if (c.metrics.calTarget) {
      const cd = valid.filter((d) => !(d.missing > 0) && isNum(d.cal) && d.cal > 0);
      c.metrics.calDays = cd.length;
      if (cd.length >= T.calDaysMin) {
        const a = avg(cd.map((d) => d.cal));
        const off = (a - c.metrics.calTarget) / c.metrics.calTarget;
        c.metrics.avgCal = Math.round(a / 10) * 10;
        c.metrics.calOff = rnd(off, 3);
        c.evidence.push(`Calories averaged ${c.metrics.avgCal} on ${cd.length} fully logged days vs ${c.metrics.calTarget} target`);
        if (Math.abs(off) >= T.calOff) {
          text += ` Calories averaged about ${c.metrics.avgCal}, ${Math.round(Math.abs(off) * 100)}% ${off > 0 ? 'above' : 'below'} your ${c.metrics.calTarget} target.`;
          if (c.status === 'positive' || c.status === 'on-track') c.status = 'neutral'; // protein fine, calories off target
        }
      }
    }
    c.text = text;
    return c;
  }

  /* ═════════════════════ TRAINING (Agent 3) ═════════════════════ */
  const NO_FACTS = { hasTraining: false, strengthSessions28: 0, perWeek: null, consistent: null, strengthDir: null, strengthLifts: 0, trainedEnough: false, neglected: [], recoverySignals: 0, rhrElevated: false, lastSessionDay: null, newSessionToday: false };
  function trainingCats(snap) {
    const out = { balance: blank('balance'), strength: blank('strength'), recovery: blank('recovery'), facts: Object.assign({}, NO_FACTS), recommendations: [] };
    const need = 'Log workouts in Forge to see training balance, strength and recovery.';
    ['balance', 'strength', 'recovery'].forEach((k) => unknownCat(out[k], 'unavailable', need));
    if (typeof I.assessTraining !== 'function' || !snap.training) return out;
    let r;
    try {
      r = I.assessTraining(snap.training, { goal: snap.goal, plan: snap.plan, now: snap.now, day: snap.day });
    } catch (e) {
      return out;
    }
    if (!r || typeof r !== 'object') return out;
    ['balance', 'strength', 'recovery'].forEach((k) => {
      const x = r[k];
      if (!x || typeof x !== 'object') return;
      const c = Object.assign(blank(k), x, { id: k, label: x.label || CAT_LABEL[k] });
      if (!['sufficient', 'limited', 'insufficient', 'unavailable'].includes(c.confidence)) c.confidence = 'unavailable';
      if (!OK_CONF(c.confidence)) Object.assign(c, { status: 'unknown', text: '' });
      c.evidence = Array.isArray(c.evidence) ? c.evidence.filter((e) => typeof e === 'string') : [];
      c.metrics = c.metrics && typeof c.metrics === 'object' ? c.metrics : {};
      c.stale = false;
      out[k] = c;
    });
    if (r.facts && typeof r.facts === 'object') {
      Object.keys(NO_FACTS).forEach((k) => { if (r.facts[k] !== undefined) out.facts[k] = r.facts[k]; });
      if (!Array.isArray(out.facts.neglected)) out.facts.neglected = [];
    }
    out.recommendations = Array.isArray(r.recommendations) ? r.recommendations.filter((x) => x && typeof x.id === 'string' && x.text) : [];
    return out;
  }

  /* ═════════════════════ CROSS-CATEGORY RULES ═════════════════════ */
  const ACTION_CAT = { 'calorie-gap': 'nutrition', 'protein-consistency': 'nutrition', 'ease-deficit': 'weight', 'calorie-check': 'nutrition', 'eat-more': 'nutrition', 'log-food': 'nutrition', 'recovery-week': 'recovery', consistency: 'balance', 'upper-lower': 'balance', 'push-pull': 'balance' };
  // The categories whose fresh evidence can settle (resolve) an action; default: its own category
  const ACTION_EVID = { 'log-food': { any: ['weight', 'body', 'nutrition'] }, 'ease-deficit': { all: ['weight'] }, 'calorie-check': { all: ['weight', 'nutrition'] }, 'eat-more': { all: ['weight'] }, 'calorie-gap': { all: ['nutrition'] } };
  const actionCat = (id) => ACTION_CAT[id] || (id.startsWith('focus-') ? 'balance' : 'balance');
  const ACTION_ACT = { 'calorie-gap': 'homeFood', 'protein-consistency': 'homeFood', 'log-food': 'homeFood', 'calorie-check': 'homeFood', 'eat-more': 'homeFood', 'log-weight': 'logWeight', 'focus-': 'quickGen', 'upper-lower': 'quickGen', 'push-pull': 'quickGen' };
  const actOf = (id) => ACTION_ACT[id] || (id.startsWith('focus-') ? 'quickGen' : null);
  function relevance(id, mode) {
    const hi = {
      'protein-consistency': ['fat-loss', 'muscle-gain'], 'ease-deficit': ['fat-loss'], 'calorie-check': ['fat-loss', 'muscle-gain'],
      'eat-more': ['muscle-gain'], 'calorie-gap': ['muscle-gain', 'strength'], 'recovery-week': ['strength'], consistency: ['strength', 'muscle-gain'], 'log-food': ['fat-loss', 'muscle-gain'],
    };
    const lo = { 'eat-more': ['fat-loss', 'maintain'], 'ease-deficit': ['muscle-gain'] };
    if (id.startsWith('focus-')) return mode === 'muscle-gain' ? 1.5 : 1;
    if ((hi[id] || []).includes(mode)) return 1.5;
    if ((lo[id] || []).includes(mode)) return 0.5;
    return 1;
  }
  const minConf = (...cs) => (cs.some((c) => !OK_CONF(c)) ? null : cs.includes('limited') ? 'limited' : 'sufficient');

  function crossRules(snap, cats, tr) {
    const mode = (snap.goal && snap.goal.mode) || 'general';
    const secondary = (snap.goal && snap.goal.secondary) || [];
    const f = tr.facts;
    const W = cats.weight, Bd = cats.body, N = cats.nutrition, S = cats.strength;
    const wm = W.metrics || {}, bm = Bd.metrics || {}, nm = N.metrics || {};
    const findings = [];
    const cands = [];
    const find = (rule, sev, conf, text, evidence) => findings.push({ id: `f-${rule.toLowerCase()}`, rule, severity: sev, confidence: conf, text, evidence: uniq(evidence || []) });
    const cand = (rule, id, sev, conf, text, why, evidence) => cands.push({ rule, id, sev, conf, text, why, evidence: uniq(evidence || []) });
    const wOk = OK_CONF(W.confidence), bOk = OK_CONF(Bd.confidence), nOk = OK_CONF(N.confidence), sOk = OK_CONF(S.confidence) && f.strengthDir != null;
    const wDown = wOk && wm.dir === 'down', wUp = wOk && wm.dir === 'up', wStable = wOk && wm.dir === 'stable';
    const leanLoss = bOk && bm.leanLoss;
    const leanConf = bm.leanConfidence || Bd.confidence;
    const protIncons = nOk && nm.proteinState === 'inconsistent';
    const protCons = nOk && nm.proteinState === 'consistent';
    const fatOrWaistDown = bOk && (bm.fatDown || bm.waistDown);
    const strDown = sOk && f.strengthDir === 'down';
    const strHold = sOk && (f.strengthDir === 'up' || f.strengthDir === 'stable');
    const proteinEv = nOk ? N.evidence.slice(-1) : [];
    const u = snap.unit;
    const rateTxt = isNum(wm.perWeekPct) ? `about ${pctTxt(wm.perWeekPct)}% of bodyweight a week` : '';

    // X1 / X1b / X1c — weight down + lean estimate down
    if (wDown && leanLoss) {
      if (strHold) {
        find('X1b', 1, minConf(W.confidence, leanConf, S.confidence), `Weight and the lean-mass estimate are both falling, but strength is ${f.strengthDir === 'up' ? 'improving' : 'holding'} (${plural(f.strengthLifts, 'comparable lift')} tracked). Bioimpedance lean estimates move with hydration and glycogen, so this is more likely measurement variability than muscle loss.`, [W.text, Bd.text]);
      } else if (protIncons) {
        const conf = minConf(W.confidence, leanConf, N.confidence);
        find('X1', 3, conf, 'Weight and the lean-mass estimate are both falling while protein is below target on most logged days. Protein is the first thing to fix to protect muscle.', [W.text, Bd.text].concat(proteinEv));
        cand('X1', 'protein-consistency', 3, conf, `Reach about ${nm.bandLo} g of protein on most days.`, 'Weight and the lean-mass estimate are falling together; consistent protein is the first lever for keeping muscle.', [Bd.text].concat(proteinEv));
      } else if (strDown && protCons) {
        const conf = minConf(W.confidence, leanConf, S.confidence, N.confidence);
        find('X1c', 3, conf, 'Weight, the lean-mass estimate and strength are all falling even though protein is on target.', [W.text, Bd.text, S.text]);
        if (f.consistent === false) cand('X1c', 'consistency', 3, conf, ACTION_TEXT.consistency(snap), 'Strength and the lean estimate are falling with fewer logged sessions than planned; regular resistance training is what preserves muscle in a deficit.', [S.text]);
        else cand('X1c', 'ease-deficit', 3, conf, 'Slow the rate of weight loss a little.', 'Weight, lean estimate and strength are falling together with protein on target, which points to the size of the deficit.', [W.text, S.text]);
      }
    }
    // X2 — recomposition
    if (wStable && fatOrWaistDown) {
      find('X2', 1, minConf(W.confidence, Bd.confidence), `Weight is stable while ${bm.fatDown ? 'the body-fat estimate' : 'your waist'} is going down. That is consistent with recomposition, not a plateau.`, [W.text, Bd.text]);
    }
    // X3 — training consistent, protein inconsistent
    if (f.consistent === true && protIncons) {
      const conf = minConf(N.confidence, cats.balance.confidence);
      if (conf) {
        find('X3', 2, conf, `Training is consistent (${isNum(f.perWeek) ? `${fx(f.perWeek, 1)} strength sessions a week` : 'on plan'}), but protein is below target on most logged days. Nutrition is the bigger gap right now.`, proteinEv);
        cand('X3', 'protein-consistency', 2, conf, `Reach about ${nm.bandLo} g of protein on most days.`, 'Your training is consistent; protein is the part of the routine that is falling short.', proteinEv);
      }
    }
    // X4 / X4b — strength declining. "Regular training" is only said when the logs show it (facts.consistent !== false).
    // Same tolerance as facts.consistent (intel-training.js): plan − max(0.25, 0.2 × plan).
    const fewerThanPlan = f.consistent === false || (isNum(f.perWeek) && f.perWeek < planNum(snap) - Math.max(0.25, 0.2 * planNum(snap)));
    if (strDown && f.trainedEnough) {
      let id, why, conf, cause;
      const regular = f.consistent !== false;
      const fastLoss = wDown && isNum(wm.perWeekPct) && wm.perWeekPct <= T.fatLoss.fast;
      const deepCal = nOk && isNum(nm.calOff) && nm.calOff <= T.calDeficitDeep;
      if (protIncons) { id = 'protein-consistency'; conf = minConf(S.confidence, N.confidence); cause = 'Protein is the first thing to check.'; why = 'Strength is dipping across lifts while protein is below target on most logged days.'; }
      else if (fastLoss) { id = 'ease-deficit'; conf = minConf(S.confidence, W.confidence); cause = 'The size of the deficit is the likely cause.'; why = `Strength is dipping across lifts while weight is falling ${rateTxt}.`; }
      else if (deepCal) { id = 'calorie-gap'; conf = minConf(S.confidence, N.confidence); cause = wStable || !wOk ? `Eating under your calorie target may play a part, although ${wStable ? 'with stable weight ' : ''}the target itself or incomplete logging could also explain the gap.` : 'Eating well under your calorie target is a possible cause.'; why = `Strength is dipping across lifts while logged calories average ${nm.avgCal}, ${Math.round(Math.abs(nm.calOff) * 100)}% below your ${nm.calTarget} target.`; }
      else if (!regular) { id = 'consistency'; conf = minConf(S.confidence); cause = 'Fewer logged sessions than planned is the likely cause.'; why = `Strength is dipping with fewer strength sessions logged than your plan of ${sessTxt(planNum(snap))} a week.`; }
      else { id = 'recovery-week'; conf = minConf(S.confidence); cause = 'Recovery is the likely cause.'; why = nOk ? 'Strength is dipping across lifts with regular training while protein and weight show no other cause, which fits accumulated fatigue.' : 'Strength is dipping across lifts with regular training, which fits accumulated fatigue (too little food is logged to rule out nutrition).'; }
      const ev = [S.text].concat(id === 'protein-consistency' ? proteinEv : id === 'ease-deficit' ? [W.text] : id === 'calorie-gap' ? N.evidence.slice(-1) : []);
      if (f.rhrElevated && id === 'recovery-week') ev.push('Resting heart rate is above your baseline (information only)');
      find('X4', 3, conf, `Strength is declining across your comparable lifts (${f.strengthLifts} tracked)${regular ? ' despite regular training' : ''}. ${cause}`, ev);
      cand('X4', id, 3, conf, ACTION_TEXT[id](snap, nm), why, ev);
    } else if (strDown && !f.trainedEnough && fewerThanPlan) {
      const conf = S.confidence;
      find('X4b', 2, conf, `Strength has dipped, but fewer strength sessions were logged recently${isNum(f.perWeek) ? ` (${fx(f.perWeek, 1)} a week vs ${planNum(snap)} planned)` : ''}. That points to less training rather than fatigue.`, [S.text]);
      cand('X4b', 'consistency', 2, conf, ACTION_TEXT.consistency(snap), 'Strength dipped after fewer logged sessions; regular training brings it back.', [S.text]);
    }
    // X5 — fat loss too fast with lean or strength falling
    if (mode === 'fat-loss' && wDown && isNum(wm.perWeekPct) && wm.perWeekPct <= T.fatLoss.fast && (strDown || leanLoss)) {
      const conf = minConf(W.confidence, strDown ? S.confidence : leanConf);
      find('X5', 3, conf, `Weight is falling ${rateTxt} and ${strDown ? 'strength is dipping' : 'the lean-mass estimate is falling'}. A slightly slower rate usually keeps more muscle.`, [W.text, strDown ? S.text : Bd.text]);
      cand('X5', 'ease-deficit', 3, conf, 'Slow the rate of weight loss a little.', `Aim for about 0.5–1% of bodyweight a week; you are losing ${rateTxt}.`, [W.text, strDown ? S.text : Bd.text]);
    }
    // X6 — fat loss stalled with calories at/above target
    if (mode === 'fat-loss' && wStable && W.confidence === 'sufficient' && !fatOrWaistDown && nOk && isNum(nm.calOff) && nm.calOff >= -0.05) {
      const conf = minConf(W.confidence, N.confidence);
      find('X6', 2, conf, `Weight has been stable for 4 weeks with no drop in body fat or waist, and logged calories average ${nm.avgCal} against your ${nm.calTarget} target.`, [W.text].concat(N.evidence.slice(-1)));
      cand('X6', 'calorie-check', 2, conf, 'Check portions on your most frequent foods, or lower your calorie target slightly.', 'Weight is steady for 4 weeks at your current intake, so that intake is about maintenance.', [W.text].concat(N.evidence.slice(-1)));
    }
    // X7 — fat loss goal but weight and fat rising
    if (mode === 'fat-loss' && wUp && bOk && bm.fatUp) {
      const conf = minConf(W.confidence, Bd.confidence);
      find('X7', 3, conf, 'Weight and the body-fat estimate are both rising while your goal is fat loss.', [W.text, Bd.text]);
      if (nOk && isNum(nm.calOff)) cand('X7', 'calorie-check', 3, minConf(conf, N.confidence), 'Check portions on your most frequent foods, or lower your calorie target slightly.', `Weight and body fat are rising; logged calories average ${nm.avgCal} vs your ${nm.calTarget} target.`, [W.text, Bd.text]);
    }
    // X8 — muscle gain not progressing
    if (mode === 'muscle-gain' && wOk && (wStable || wm.dir === 'down') && sOk && f.strengthDir !== 'up') {
      const conf = minConf(W.confidence, S.confidence);
      find('X8', 2, conf, `Weight is ${wStable ? 'stable' : 'falling'} and strength is ${f.strengthDir === 'down' ? 'dipping' : 'flat'} while your goal is building muscle.`, [W.text, S.text]);
      if (nOk) cand('X8', 'eat-more', 2, conf, 'Eat a little more: about 200–300 kcal a day.', 'Building muscle usually needs weight rising slowly (0.1–0.5% a week); yours is not.', [W.text, S.text]);
      else cand('X8', 'log-food', 1, conf, 'Log food on 5 or more days this week.', 'Weight is not rising while you build muscle; a few logged days show whether you are eating enough.', [W.text, S.text].concat(N.need ? [N.need] : []));
    }
    // X9 — training recommendations from Agent 3
    const SEV9 = { 'recovery-week': 2, consistency: 2 };
    tr.recommendations.forEach((r) => {
      const cid = actionCat(r.id);
      const conf = minConf(cats[cid] ? cats[cid].confidence : 'unavailable');
      if (!conf) return;
      if (r.id === 'recovery-week' && !(f.recoverySignals >= 1)) return; // RHR may never be the only cause
      if (r.id === 'recovery-week' && f.consistent === false) return; // "lighter week" and "train more often" never together
      const sev = isNum(r.score) && r.score > 0 ? Math.min(3, Math.max(0.5, r.score / CONF_W[conf])) : SEV9[r.id] || 1;
      cand('X9', r.id, sev, conf, r.text, r.why || '', Array.isArray(r.evidence) ? r.evidence.filter((e) => typeof e === 'string') : []);
    });
    // X10 — moving against the goal with too little food logged
    const offGoal = (W.status === 'attention' && wOk) || (Bd.status === 'attention' && bOk && (bm.fatUp || bm.waistUp));
    if (offGoal && (mode === 'fat-loss' || mode === 'muscle-gain' || mode === 'maintain') && !nOk) {
      const conf = minConf(wOk ? W.confidence : Bd.confidence);
      find('X10', 1, conf, 'Your body trend is moving away from your goal, and there is too little food logged to tell why.', [W.text || Bd.text]);
      cand('X10', 'log-food', 1, conf, 'Log food on 5 or more days this week.', 'Your body trend is off your goal; a few logged days show whether intake is the cause.', [W.text || Bd.text].concat(N.need ? [N.need] : []));
    }
    // X11 — positive overall
    if (f.consistent === true && sOk && f.strengthDir === 'up' && (fatOrWaistDown || (W.status === 'on-track' && mode === 'fat-loss'))) {
      find('X11', 1, minConf(S.confidence, fatOrWaistDown ? Bd.confidence : W.confidence), `Training is consistent, strength is improving, and ${fatOrWaistDown ? (bm.fatDown ? 'the body-fat estimate is falling' : 'your waist is shrinking') : 'weight is falling at a steady pace'}. Your current approach appears effective.`, [S.text, fatOrWaistDown ? Bd.text : W.text]);
    }
    // X12 — resting HR + strain (information only)
    if (f.rhrElevated && f.recoverySignals >= 1) {
      const r = (snap.bio && snap.bio.rhr) || {};
      find('X12', 1, OK_CONF(cats.recovery.confidence) ? cats.recovery.confidence : 'limited', `Your 7-day average resting heart rate is ${isNum(r.diff) ? `${Math.round(r.diff)} bpm ` : ''}above your baseline${isNum(r.avg7) && isNum(r.baseline) ? ` (${Math.round(r.avg7)} vs ${Math.round(r.baseline)} bpm)` : ''}, alongside ${plural(f.recoverySignals, 'training strain signal')}. Information only.`, []);
    }
    // Protein target vs bodyweight (information)
    if (nOk && nm.targetLow) {
      find('N1', 1, N.confidence, `Your ${nm.target} g protein target is about ${fx(nm.targetLow.gPerKg, 1)} g per kg of bodyweight; ${nm.targetLow.floor} g/kg (about ${nm.targetLow.suggest} g) is a common minimum for ${GOAL_NAME[mode] || 'your goal'}. Your target is unchanged.`, []);
    }
    // N2 — protein inconsistent on its own is enough for a protein action (merges with X1/X3/X4 by id)
    if (protIncons && N.status === 'attention') {
      cand('N2', 'protein-consistency', 2, N.confidence, ACTION_TEXT['protein-consistency'](snap, nm), `Protein is below ${nm.bandLo} g on ${nm.valid28 - nm.hit28} of ${nm.valid28} logged days.`, proteinEv);
    }
    if (cands.some((c) => c.id === 'consistency')) for (let i = cands.length - 1; i >= 0; i--) if (cands[i].id === 'recovery-week') cands.splice(i, 1);
    findings.forEach((x) => (x.evidence = uniq(x.evidence)));
    return { findings: findings.filter((x) => x.confidence), cands: cands.filter((x) => x.conf), mode, secondary };
  }
  const planNum = (snap) => (snap.plan && +snap.plan.strengthPerWeek > 0 ? +snap.plan.strengthPerWeek : 3);
  const planTxt = (snap) => String(planNum(snap));
  const sessTxt = (n) => plural(n, 'strength session');
  const ACTION_TEXT = {
    'protein-consistency': (snap, nm) => `Reach about ${nm.bandLo} g of protein on most days.`,
    'ease-deficit': () => 'Slow the rate of weight loss a little.',
    'calorie-gap': (snap, nm) => `Eat closer to your ${nm.calTarget} kcal target on training days.`,
    'recovery-week': () => 'Take a lighter week: fewer hard sets, same exercises.',
    consistency: (snap) => `Get back to ${sessTxt(planNum(snap))} a week.`,
  };

  /** Merge candidates with the same id (max score, merged evidence), score and rank. */
  function rankActions(cands, mode) {
    const by = {};
    cands.forEach((c) => {
      const score = rnd(c.sev * CONF_W[c.conf] * relevance(c.id, mode), 2);
      const order = RULE_ORDER.indexOf(c.rule);
      const cur = by[c.id];
      if (!cur) by[c.id] = { id: c.id, text: c.text, why: c.why, evidence: c.evidence.slice(), category: actionCat(c.id), score, order, rules: [c.rule] };
      else {
        cur.evidence = uniq(cur.evidence.concat(c.evidence));
        cur.rules = uniq(cur.rules.concat(c.rule));
        if (score > cur.score || (score === cur.score && order < cur.order)) Object.assign(cur, { text: c.text, why: c.why, score, order });
      }
    });
    return Object.values(by).sort((a, b) => b.score - a.score || a.order - b.order || (a.id < b.id ? -1 : 1));
  }

  /* ═════════════════════ RECONCILE WITH PREV ═════════════════════ */
  /**
   * Applies persistence through `prev`: stale categories, `since` carry-over, action resolution and `changed`.
   * Pure. Exposed for tests and for js/intel-data.js.
   */
  I.reconcile = function (cur, prev, snap) {
    const day = snap.day;
    const prevOk = prev && typeof prev === 'object' && prev.categories && validDay(prev.day);
    const pSig = (prevOk && prev.sig) || {};
    const sig = snap.sig || {};
    const goalSame = prevOk && pSig.goal === sig.goal;
    cur.changed = CAT_IDS.filter((id) => !prevOk || !goalSame || pSig[CAT_SIG[id]] !== sig[CAT_SIG[id]]);
    CAT_IDS.forEach((id) => {
      const c = cur.categories[id];
      const p = prevOk ? prev.categories[id] : null;
      if (p && goalSame && !OK_CONF(c.confidence) && c.confidence !== 'unavailable' && OK_CONF(p.confidence) && pSig[CAT_SIG[id]] === sig[CAT_SIG[id]] && daysBetween(prev.day, day) <= T.staleCategoryDays) {
        cur.categories[id] = Object.assign({}, p, { stale: true, need: c.need || p.need });
        return;
      }
      c.since = p && p.status === c.status && validDay(p.since) ? p.since : day;
    });
    // Actions
    const fired = cur.actions;
    const firedIds = new Set(fired.map((a) => a.id));
    const prevActs = prevOk && Array.isArray(prev.actions) ? prev.actions : [];
    const pById = Object.fromEntries(prevActs.map((a) => [a.id, a]));
    fired.forEach((a) => {
      const p = pById[a.id];
      a.since = p && validDay(p.since) ? p.since : day;
      a.seen = day;
      a.stale = false;
    });
    const kept = [];
    const resolved = [];
    prevActs.forEach((p) => {
      if (firedIds.has(p.id)) return;
      // Resolved when the goal changed, or when the action's own evidence is fresh and judgeable (so the rule had
      // the chance to fire and didn't). Evidence that ran out keeps the action stale instead.
      const ev = ACTION_EVID[p.id] || { all: [p.category || actionCat(p.id)] };
      const judge = (id) => { const c = cur.categories[id]; return !!c && OK_CONF(c.confidence) && !c.stale; };
      const fresh = !goalSame || (ev.any ? ev.any.some(judge) : ev.all.every(judge));
      if (fresh) return void resolved.push(p.id);
      const seen = validDay(p.seen) ? p.seen : prev.day;
      if (daysBetween(seen, day) <= T.staleActionDays) kept.push(Object.assign({}, p, { stale: true, evidence: uniq((p.evidence || []).concat('No new data since this was suggested')) }));
    });
    cur.actions = fired.concat(kept).slice(0, 3);
    cur.resolved = resolved;
    return cur;
  };

  /* ═════════════════════ HEADLINE, SUMMARY, HORIZONS ═════════════════════ */
  /** First one or two sentences of `s`, within `max` characters (clipped at a word if even one is longer). */
  function shortText(s, max) {
    const sent = String(s || '').trim().split(/(?<=[.)])\s+(?=[A-Z])/); // sentence breaks only before a capital
    let out = '';
    for (const x of sent.slice(0, 2)) {
      const next = (out ? out + ' ' : '') + x.trim();
      if (next.length > max) break;
      out = next;
    }
    return out || clip(String(s || ''), max);
  }
  function pickHeadline(cands) {
    for (const c of cands) if (c && c.text && c.text.length <= 60) return c;
    const c = cands.find((x) => x && x.text);
    return c ? { text: clip(c.text, 60), tone: c.tone } : null;
  }
  function headlineFor(snap, cats, findings, actions, tr) {
    const known = CAT_IDS.filter((id) => OK_CONF(cats[id].confidence));
    const anyData = CAT_IDS.some((id) => cats[id].confidence !== 'unavailable');
    if (!anyData) return { text: 'Start logging to see your overall progress', tone: 'neutral' };
    const u = snap.unit;
    const wm = cats.weight.metrics || {}, nm = cats.nutrition.metrics || {}, bm = cats.body.metrics || {};
    const f = tr.facts;
    const top = actions.find((a) => !a.stale);
    const out = [];
    if (top && top.score >= 1.2) {
      const id = top.id;
      if (id === 'protein-consistency' && isNum(nm.valid28)) out.push({ text: `Protein under ${nm.bandLo} g on ${nm.valid28 - nm.hit28} of ${nm.valid28} logged days`, tone: 'attention' }, { text: 'Protein is below target on most logged days', tone: 'attention' });
      if (id === 'ease-deficit' && wm.dir === 'down' && isNum(wm.perWeekPct) && wm.perWeekPct < 0) out.push({ text: `Losing ${pctTxt(wm.perWeekPct)}% of bodyweight a week — ease off a little`, tone: 'attention' }, { text: 'Weight is dropping faster than planned', tone: 'attention' });
      if (id === 'recovery-week') out.push({ text: 'Strength dipping with regular training; recovery first', tone: 'attention' }, { text: 'Strength is dipping; plan a lighter week', tone: 'attention' });
      if (id === 'calorie-gap' && isNum(nm.calOff)) out.push({ text: `Logged calories ${Math.round(Math.abs(nm.calOff) * 100)}% under target as strength dips`, tone: 'attention' }, { text: 'Logged calories well under your target', tone: 'attention' });
      if (id === 'consistency') out.push({ text: isNum(f.perWeek) ? `${trim1(f.perWeek)} strength ${trim1(f.perWeek) === '1' ? 'session' : 'sessions'} a week vs ${planTxt(snap)} planned` : 'Fewer strength sessions logged than planned', tone: 'attention' });
      if (id === 'calorie-check') out.push({ text: `Weight steady for 4 weeks at ~${nm.avgCal} kcal a day`, tone: 'attention' }, { text: 'Weight is steady; check your calorie intake', tone: 'attention' });
      if (id === 'eat-more') out.push({ text: 'Weight not rising while building muscle; eat a bit more', tone: 'attention' });
      out.push({ text: clip(top.text, 60), tone: 'attention' });
    }
    if (findings.some((x) => x.rule === 'X11')) out.push({ text: bm.fatDown || bm.waistDown ? 'Getting stronger while losing fat' : 'Getting stronger while losing weight', tone: 'positive' });
    if (findings.some((x) => x.rule === 'X2')) out.push({ text: isNum(bm.fatChange) && bm.fatDown ? `Body-fat estimate down ${fx(Math.abs(bm.fatChange), 1)} points with steady weight` : 'Waist shrinking with steady weight', tone: 'positive' }, { text: 'Body fat falling while weight holds steady', tone: 'positive' });
    const attW = ['weight', 'body', 'nutrition', 'strength', 'recovery', 'balance'].find((id) => OK_CONF(cats[id].confidence) && cats[id].status === 'attention' && !cats[id].stale);
    if (attW === 'weight' && isNum(wm.change28)) out.push({ text: `Weight ${wm.dir === 'down' ? 'down' : 'up'} ${fx(Math.abs(wm.change28), 1)} ${wm.unit} in 4 weeks; goal is ${GOAL_NAME[snap.goal && snap.goal.mode] || 'different'}`, tone: 'attention' }, { text: 'Weight is moving away from your goal', tone: 'attention' });
    else if (attW) out.push({ text: `${CAT_LABEL[attW]} needs attention`, tone: 'attention' });
    if (cats.weight.status === 'on-track' && wm.dir && wm.dir !== 'stable' && isNum(wm.change28)) {
      const pace = wm.state === 'on-pace' ? `on pace for ${GOAL_NAME[snap.goal && snap.goal.mode] || 'your goal'}` : wm.state === 'gradual' ? 'a gradual pace' : 'a steady pace';
      out.push({ text: `${wm.dir === 'down' ? 'Down' : 'Up'} ${fx(Math.abs(wm.change28), 1)} ${wm.unit} in 4 weeks, ${pace}`, tone: 'positive' }, { text: `${wm.dir === 'down' ? 'Down' : 'Up'} ${fx(Math.abs(wm.change28), 1)} ${wm.unit} in 4 weeks`, tone: 'positive' });
    }
    if (OK_CONF(cats.strength.confidence) && f.strengthDir === 'up') out.push({ text: `Strength improving (${plural(f.strengthLifts, 'comparable lift')} tracked)`, tone: 'positive' });
    if (cats.nutrition.status === 'positive' || cats.nutrition.status === 'on-track') out.push({ text: `Protein on target ${nm.hit28} of ${nm.valid28} logged days`, tone: 'positive' });
    if (cats.weight.status === 'on-track' && wm.dir === 'stable') out.push({ text: 'Weight stable over the last 4 weeks', tone: 'neutral' });
    if (known.length) out.push({ text: `${plural(known.length, 'area')} assessed; no major changes needed`, tone: 'neutral' });
    out.push({ text: 'Keep logging: trends need about 2 weeks of data', tone: 'neutral' });
    return pickHeadline(out);
  }

  function horizons(snap, cats, tr) {
    const daily = [], weekly = [], monthly = [];
    const nut = snap.nutrition || {};
    const target = (snap.targets && snap.targets.p) || 150;
    const today = nut.today || { n: 0 };
    const u = snap.unit;
    if (today.n > 0) {
      const p = Math.round(+today.p || 0);
      daily.push(p >= target * 0.9 ? `${p} g protein logged today: around your ${target} g target.` : `${p} g protein logged so far today; about ${Math.max(5, Math.round((target - p) / 5) * 5)} g to go for ${target} g.`);
    } else if (nut.everLogged) daily.push('No food logged yet today.');
    const w = (snap.body && snap.body.weight) || [];
    const lw = lastOf(w);
    if (lw && lw.k === snap.day) daily.push(`Weigh-in recorded today: ${mass(lw.v, u)}.`);
    if (tr.facts.newSessionToday) daily.push('A new session is logged today.');
    // Weekly: last 7 complete days vs prior 7
    const d1 = addDays(snap.day, -7), d2 = addDays(snap.day, -14), y = addDays(snap.day, -1);
    const days = (nut.days || []).filter((d) => d && validDay(d.date) && d.n > 0 && d.date < snap.day);
    const incomplete = (d) => d.n < 2 && (+d.p || 0) < target * T.incompleteShare; // same rule as the nutrition category
    const wkAll = days.filter((d) => d.date >= d1), pwAll = days.filter((d) => d.date >= d2 && d.date < d1);
    const wk = wkAll.filter((d) => !incomplete(d)), pw = pwAll.filter((d) => !incomplete(d));
    const aside = wkAll.length - wk.length;
    const lo = Math.round((target * 0.9) / 5) * 5;
    if (wk.length) {
      const hit = wk.filter((d) => (+d.p || 0) >= lo).length;
      const notes = [aside ? `${plural(aside, 'near-empty day')} set aside as possibly incomplete` : '', wk.length < 5 ? 'log 5+ days for a reliable week' : ''].filter(Boolean);
      weekly.push(`Protein ≥ ${lo} g on ${hit} of ${plural(wk.length, 'logged day')} this past week${notes.length ? ` (${notes.join('; ')})` : ''}${pw.length >= 3 ? `; ${pw.filter((d) => (+d.p || 0) >= lo).length} of ${pw.length} the week before` : ''}.`);
    } else if (aside) weekly.push(`${plural(aside, 'near-empty food day')} this past week, set aside as possibly incomplete.`);
    const wa = inWin(w, d1, y), wb = inWin(w, d2, addDays(d1, -1));
    if (wa.length >= 3 && wb.length >= 3) {
      const a = avg(wa.map((p) => p.v)), b = avg(wb.map((p) => p.v));
      weekly.push(`7-day average weight ${mass(a, u)} vs ${mass(b, u)} the week before (weekly averages move with water and food; the 4-week trend matters more).`);
    }
    if (isNum(tr.facts.perWeek)) { const n = trim1(tr.facts.perWeek); weekly.push(`About ${n} strength ${n === '1' ? 'session' : 'sessions'} logged per week vs ${planTxt(snap)} planned.`); }
    // Monthly: the longer view only. The 4-week conclusions are already on each area (no repeats here).
    const t56 = snap.body && snap.body.trends56 && snap.body.trends56.weight;
    if (long56(t56)) monthly.push(t56.dir === 'stable' ? `Over ${weeksOf(t56)} weeks, weight has held steady.` : `Over ${weeksOf(t56)} weeks, weight is ${t56.dir} ${mass(measured56(t56), u)}.`);
    const f56 = snap.body && snap.body.trends56 && snap.body.trends56.fat;
    if (long56(f56) && f56.dir !== 'stable') monthly.push(`Over ${weeksOf(f56)} weeks, the body-fat estimate is ${f56.dir} ${fx(Math.abs(measured56(f56)), 1)} points.`);
    return { daily, weekly, monthly: uniq(monthly) };
  }

  function trajectory(snap, cats) {
    const W = cats.weight, B = cats.body, S = cats.strength;
    const mode = (snap.goal && snap.goal.mode) || 'general';
    // Strength counts toward the trajectory when the goal is about lifting
    const liftGoal = mode === 'strength' || mode === 'muscle-gain';
    const known = [W, B].concat(liftGoal && S ? [S] : []).filter((c) => OK_CONF(c.confidence));
    if (!known.length) return { status: 'unknown', text: 'Not enough weight or body data for a trajectory yet.' };
    const att = known.find((c) => c.status === 'attention');
    const pos = known.find((c) => c.status === 'positive' || c.status === 'on-track');
    // Recomposition-tolerant: fat-loss primary with muscle-gain secondary, stable weight and fat/waist down
    const recomp = mode === 'fat-loss' && W.metrics.dir === 'stable' && (B.metrics.fatDown || B.metrics.waistDown);
    // One synthesized sentence (the per-area sentences are shown below it, so they aren't repeated here).
    const parts = [];
    const ws = W.metrics.state;
    if (OK_CONF(W.confidence)) parts.push(ws === 'too-fast' || ws === 'fast' ? 'losing weight faster than advised' : ws === 'gaining-fast' ? 'gaining weight faster than advised' : W.metrics.dir === 'down' ? 'lighter' : W.metrics.dir === 'up' ? 'heavier' : 'weight steady');
    if (OK_CONF(B.confidence)) {
      if (B.metrics.leanLoss && B.status === 'attention') parts.push('lean-mass estimate falling');
      else if (B.metrics.fatDown) parts.push('body-fat estimate falling');
      else if (B.metrics.fatUp) parts.push('body-fat estimate rising');
      else if (B.metrics.waistDown) parts.push('waist shrinking');
      else if (B.metrics.waistUp) parts.push('waist growing');
      else parts.push(B.status === 'attention' ? 'body composition needs a look' : 'body composition steady');
    }
    if (S && OK_CONF(S.confidence)) parts.push(S.status === 'positive' ? 'lifts improving' : S.status === 'attention' ? 'lifts dipping' : 'lifts holding');
    const goal = GOAL_NAME[mode] || 'your goal';
    const list = parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
    const status = att ? 'attention' : recomp || pos ? 'on-track' : 'neutral';
    const lead = status === 'attention' ? `Off course for ${goal}` : status === 'on-track' ? `On course for ${goal}` : 'Mixed so far';
    return { status, text: `${lead}: ${list}${recomp ? ', which looks like recomposition' : ''}.` };
  }

  function alignment(snap, cats) {
    const goal = snap.goal || {};
    const mode = goal.mode || 'general';
    const known = CAT_IDS.filter((id) => OK_CONF(cats[id].confidence));
    if (!known.length) return { status: 'unknown', text: 'Not enough data yet to compare with your goal.' };
    const sup = known.filter((id) => cats[id].status === 'positive' || cats[id].status === 'on-track').map((id) => CAT_LABEL[id].toLowerCase());
    const against = known.filter((id) => cats[id].status === 'attention').map((id) => CAT_LABEL[id].toLowerCase());
    const goalTxt = goal.line ? `your goal (“${goal.line}”)` : `${GOAL_NAME[mode]}`;
    const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    let text = '';
    if (sup.length) text += `${cap(list(sup))} ${sup.length === 1 ? 'supports' : 'support'} ${goalTxt}.`;
    if (against.length) text += `${text ? ' ' : ''}${cap(list(against))} ${against.length === 1 ? 'needs' : 'need'} attention.`;
    if (!text) text = `Nothing is clearly for or against ${goalTxt} yet.`;
    return { status: against.length ? 'attention' : sup.length ? 'on-track' : 'neutral', text };
  }

  /* ═════════════════════ ASSESS ═════════════════════ */
  I.assess = function (snap, prev) {
    snap = snap && typeof snap === 'object' ? snap : {};
    if (!validDay(snap.day)) snap = Object.assign({}, snap, { day: typeof snap.now === 'string' && validDay(snap.now.slice(0, 10)) ? snap.now.slice(0, 10) : '1970-01-01' });
    const goal = Object.assign({ mode: 'general', secondary: [], source: 'none', line: null }, snap.goal || {});
    snap = Object.assign({}, snap, { goal, unit: snap.unit === 'kg' ? 'kg' : 'lb' });
    const pc = prev && prev.categories ? prev.categories : {};
    const tr = trainingCats(snap);
    const cats = {
      weight: weightCat(snap, pc.weight),
      body: bodyCat(snap),
      nutrition: nutritionCat(snap, pc.nutrition),
      balance: tr.balance, strength: tr.strength, recovery: tr.recovery,
    };
    // Recomposition-tolerant goals: stable weight with fat or waist going down is on track
    if (goal.mode === 'fat-loss' && cats.weight.metrics.dir === 'stable' && OK_CONF(cats.body.confidence) && (cats.body.metrics.fatDown || cats.body.metrics.waistDown)) cats.weight.status = 'on-track';
    const { findings, cands, mode } = crossRules(snap, cats, tr);
    // Strength holding explains a falling lean estimate as likely measurement variability
    if (findings.some((x) => x.rule === 'X1b') && cats.body.status === 'attention') cats.body.status = 'neutral';
    const ranked = rankActions(cands, mode).map((a) => {
      const o = { id: a.id, text: a.text, why: a.why, evidence: a.evidence, category: a.category, score: a.score, since: snap.day, rules: a.rules };
      const act = actOf(a.id);
      if (act) o.act = act;
      return o;
    });
    const res = {
      v: 1, algo: 1, at: snap.now || null, day: snap.day, goal,
      headline: null, summary: '', categories: cats, trajectory: null, alignment: null,
      findings: findings.sort((a, b) => b.severity - a.severity || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule)),
      actions: ranked.slice(0, 3), horizons: null, missing: [], sig: snap.sig || null, changed: [], resolved: [],
    };
    I.reconcile(res, prev, snap);
    const c = res.categories;
    res.headline = headlineFor(snap, c, res.findings, res.actions, tr);
    res.trajectory = trajectory(snap, c);
    res.alignment = alignment(snap, c);
    res.horizons = horizons(snap, c, tr);
    res.missing = uniq(CAT_IDS.map((id) => c[id].need));
    // Summary: the most important finding (or the top category), at most 2 short sentences (≤ 160 chars)
    const known = CAT_IDS.filter((id) => OK_CONF(c[id].confidence));
    const lead = res.findings.find((x) => x.severity >= 2) || res.findings.find((x) => x.rule === 'X11' || x.rule === 'X2' || x.rule === 'X1b');
    const attId = known.find((id) => c[id].status === 'attention');
    const first = lead ? lead.text : known.length ? c[attId || known[0]].text : '';
    res.summary = known.length
      ? shortText(first, 160) || 'Each card below says how that area is going.'
      : CAT_IDS.some((id) => c[id].confidence === 'insufficient') ? 'There is some data, but not yet enough to judge any area. Each card says what it needs.' : 'Log workouts, food and weight to see how each area is going.';
    return res;
  };
})();
