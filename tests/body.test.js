/* Body composition, Apple Health import and adaptive training: node tests/body.test.js
 * Uses mock measurement histories (never real data) to drive every scenario and checks that the
 * generator and progression output actually change when the underlying data changes. */
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./clock').freezeAt(20, 0); // fixtures are 'N days ago at 07:05': pin the time of day (see tests/clock.js)
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'health.js', 'biometrics.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT, B = WT.health;
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };
const near = (a, b, eps = 0.05) => Math.abs(a - b) <= eps;
const LB = 0.45359237;
const DAY = 864e5;
// A reading at h:m, daysAgo days back. When that time hasn't come yet today, the reading still falls TODAY:
// at the same fraction of the time elapsed since midnight (order kept). Stepping back a fixed amount instead
// crossed midnight before 00:27 and silently moved today's readings to yesterday.
const at = (daysAgo, h = 7, m = 5) => {
  const d = new Date(Date.now() - daysAgo * DAY);
  d.setHours(h, m, 0, 0);
  if (d <= Date.now() - 6e5) return d;
  const midnight = new Date(Date.now()); midnight.setHours(0, 0, 0, 0);
  return new Date(+midnight + (Date.now() - 60e3 - midnight) * ((h * 60 + m) / 1440));
};
const iso = (d) => d.toISOString();

function reset() {
  WT.resetAll();
  WT.db.profile.unit = 'lb';
  B.invalidate();
}
/** Mock RENPHO history: fn(dayIndex from oldest) → { w (lb), fat (%), lean (lb) }; one reading per day. */
function weighIns(days, fn, opts = {}) {
  const lines = ['forge-health|1|' + iso(new Date())];
  for (let i = 0; i < days; i++) {
    if (opts.skip && opts.skip(i)) continue;
    const d = at(days - 1 - i);
    const v = fn(i);
    const noise = opts.noise ? Math.sin(i * 2.3) * opts.noise : 0;
    lines.push(`Weight|${(v.w + noise).toFixed(1)}|lb|${iso(d)}|RENPHO`);
    if (v.fat != null) lines.push(`Body Fat Percentage|${(v.fat / 100).toFixed(4)}|%|${iso(d)}|RENPHO`);
    if (v.lean != null) lines.push(`Lean Body Mass|${v.lean.toFixed(1)}|lb|${iso(d)}|RENPHO`);
    if (v.bmi != null) lines.push(`Body Mass Index|${v.bmi.toFixed(1)}|count|${iso(d)}|RENPHO`);
  }
  return lines.join('\n');
}
/** Mock training log: 3 lifts every 3 days for `days`; perf(daysAgo) returns a multiplier on load. */
function training(days, perf, opts = {}) {
  const lifts = opts.lifts || [['db-bench-press', 50], ['db-row', 55], ['goblet-squat', 60]];
  for (let d = days; d >= 1; d -= 3) {
    const t = at(d, 17);
    const exercises = lifts.map(([id, base]) => {
      const w = Math.round((base * perf(d)) / 2.5) * 2.5;
      const reps = opts.miss && d < 14 ? 5 : 10;
      return { uid: WT.uid(), exId: id, name: id, intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, rest: 90, effort: opts.hard && d < 14 ? 'hard' : null, sets: [0, 1, 2].map(() => ({ w: String(w), r: String(reps), done: true })) };
    });
    WT.db.history.push({ id: 's' + d, type: opts.type || 'full', title: 'Full Body', startedAt: iso(t), endedAt: iso(new Date(t.getTime() + 3600e3)), durationSec: 3600, totals: { sets: 9, volume: 1000 }, prs: [], exercises });
  }
  B.invalidate();
}

/* ═════════ Parsing ═════════ */
console.log('Parsing');
{
  reset();
  const p = B.parse(['forge-health|1|2026-11-30T07:00:00Z', 'Weight | 185.2 | lb | 2026-11-29T07:02:11-05:00 | RENPHO', 'Body Fat Percentage;0.215;%;2026-11-29T07:02:11-05:00;RENPHO', 'Body Fat Percentage\t21.4\t%\t2026-11-28T07:00:00-05:00\tRENPHO', 'Lean Body Mass|145,3|lb|2026-11-29 07:02:11 -0500|RENPHO', 'BMI|26.1|count|2026-11-29T07:02:11-05:00', 'Weight|84.0 kg|2026-11-27T07:00:00Z|RENPHO', 'Steps|1000|count|2026-11-29T07:00:00Z', 'Weight|abc|lb|2026-11-29T07:00:00Z', 'Weight|185|lb|not a date', 'Weight|900|lb|2026-11-29T07:00:00Z', 'Weight|185|lb|2099-01-01T00:00:00Z', 'Weight|185|furlongs|2026-11-29T07:00:00Z'].join('\n'));
  ok(p.meta.header && p.meta.generatedAt === '2026-11-30T07:00:00Z', 'header line recognised');
  ok(p.samples.length === 6, 'six valid samples parsed, got ' + p.samples.length);
  ok(p.rejected.length === 6, 'six invalid lines rejected (unknown type, bad value, bad date, out of range, future, unit), got ' + p.rejected.length);
  const w = p.samples.find((s) => s.type === 'weight');
  ok(near(w.v, 185.2 * LB, 0.001), 'lb → kg canonical');
  ok(p.samples.filter((s) => s.type === 'fat').every((s) => near(s.v, 21.5, 0.11)), 'fat fraction 0.215 → 21.5 %, plain 21.4 kept');
  ok(near(p.samples.find((s) => s.type === 'lean').v, 145.3 * LB, 0.001), 'decimal comma + "YYYY-MM-DD hh:mm:ss -0500" date');
  ok(p.samples.find((s) => s.v === 84), 'value and unit in one field ("84.0 kg")');
  ok(Date.parse(w.t) === Date.parse('2026-11-29T07:02:11-05:00'), 'original timestamp preserved');
  const j = B.parse(JSON.stringify({ app: 'forge-health', generatedAt: '2026-11-30T08:00:00Z', samples: [{ type: 'HKQuantityTypeIdentifierBodyMass', value: 84.2, unit: 'kg', date: '2026-11-30T07:00:00Z', source: 'RENPHO' }, { type: 'bodyFatPercentage', value: 0.2, date: '2026-11-30T07:00:00Z' }] }));
  ok(j.samples.length === 2 && j.meta.generatedAt, 'JSON payload with HealthKit identifiers');
  ok(B.parse('').samples.length === 0 && B.parse('{bad').rejected.length === 1, 'empty and invalid JSON handled');
  ok(B.parse('forge-health|1|2026-11-30T07:00:00Z').samples.length === 0, 'header-only payload = no samples (permission case)');
}

/* ═════════ Merge, duplicates, incremental ═════════ */
console.log('Merge / duplicates / incremental');
{
  reset();
  const full = weighIns(30, (i) => ({ w: 190 - i * 0.1, fat: 22 - i * 0.03, lean: 148 }));
  let r = B.importText(full, 'test');
  ok(r.added === 90 && r.duplicates === 0, 'initial historical import: 90 samples, got ' + r.added);
  r = B.importText(full, 'test');
  ok(r.added === 0 && r.duplicates === 90, 'same payload again → all duplicates');
  // Incremental payload overlapping the last 5 days plus 2 new days, with seconds rounded differently
  const inc = full.split('\n').slice(-15).map((l) => l.replace(/:05:00\.000Z/, ':05:30.000Z')).join('\n') + '\n' + `Weight|186.9|lb|${iso(at(0, 21))}|RENPHO`;
  r = B.importText(inc, 'test');
  ok(r.added === 1 && r.duplicates === 15, 'incremental: only the genuinely new reading added (timestamps differing by seconds = same reading), got ' + JSON.stringify([r.added, r.duplicates]));
  // Two readings on the same day are both kept and averaged for the day
  const today = B.daily('weight').slice(-1)[0];
  ok(today.n === 2, 'two readings today both stored');
  ok(near(B.display('weight', today.v), ((190 - 29 * 0.1) + 186.9) / 2, 0.05), 'daily value = mean of that day’s readings');
  ok(B.samples('weight').every((s, i, a) => !i || Date.parse(s.t) >= Date.parse(a[i - 1].t)), 'samples kept in time order');
  // Merge via backup import
  const exported = WT.exportData();
  reset();
  WT.importData(exported, 'merge');
  ok(B.samples().length === 91, 'backup merge brings body data back');
  WT.importData(exported, 'merge');
  ok(B.samples().length === 91, 'merging the same backup twice adds no duplicates');
  reset();
  WT.importData(exported, 'replace');
  ok(B.samples().length === 91 && WT.db.version === 8, 'replace restore keeps Apple Health data (data v8)');
}

/* ═════════ Averages ═════════ */
console.log('Averages');
{
  reset();
  // 14 days, weight 200,201,...,213 lb
  B.importText(weighIns(14, (i) => ({ w: 200 + i })), 't');
  const a7 = B.windowAvg('weight', 7, null, 3).v;
  ok(near(B.display('weight', a7), (207 + 213) / 2, 0.01), '7-day average of last 7 daily values');
  const roll = B.rolling(B.daily('weight'), 7, 3);
  ok(roll[0].v === null && roll[1].v === null && roll[2].v !== null, 'rolling average needs ≥ 3 days');
  ok(near(B.display('weight', roll[13].v), 210, 0.01), 'rolling 7-day at the end = 210');
  const weeks = B.periods('weight', 'week', 8);
  const total = weeks.reduce((a, w) => a + w.days, 0);
  ok(total === 14, 'weekly buckets cover every day');
  weeks.forEach((w) => {
    const days = B.daily('weight').filter((d) => WT.startOfWeek(d.date).getTime() === w.start.getTime());
    ok(near(w.v, days.reduce((a, d) => a + d.v, 0) / days.length, 1e-9), 'weekly average = mean of its days');
  });
  ok(weeks[0].delta != null || weeks.length === 1, 'week-over-week change computed');
  const months = B.periods('weight', 'month', 6);
  ok(months.reduce((a, m) => a + m.days, 0) === 14, 'monthly buckets cover every day');
  const s = B.summary('weight');
  ok(s && s.latest && near(B.display('weight', s.latest.v), 213, 0.01), 'summary latest reading');
  ok(B.summary('muscle') === null && !B.availableTypes().includes('muscle'), 'missing types are absent, never invented');
}

/* ═════════ Trends & data safeguards ═════════ */
console.log('Trends & safeguards');
{
  reset();
  B.importText(weighIns(5, () => ({ w: 190 })), 't');
  let ins = WT.bodyInsights();
  ok(ins.scenario === 'insufficient' && /need at least 6 days/.test(ins.summary), 'insufficient data → says so: ' + ins.summary);
  ok(ins.adjust.volumeFactor === 1 && !ins.adjust.conditioning, 'insufficient data → no adjustments');
  reset();
  // Stable weight with realistic noise (±1.5 lb) and one big outlier yesterday — no trend
  B.importText(weighIns(28, () => ({ w: 190, fat: 22 }), { noise: 1.5 }), 't');
  B.importText(`Weight|196|lb|${iso(at(0, 20))}|RENPHO`, 't');
  ins = WT.bodyInsights();
  ok(ins.trends.weight.dir === 'stable', 'daily noise + single outlier do not create a trend: ' + ins.trends.weight.dir);
  ok(ins.scenario === 'steady', 'steady scenario');
  reset();
  // Gaps: readings only twice a week still produce a trend when spread over 4 weeks
  B.importText(weighIns(28, (i) => ({ w: 195 - i * 0.2 }), { skip: (i) => i % 4 !== 0 }), 't');
  ok(B.trend('weight').dir === 'down', 'sparse but sustained loss detected');
  reset();
  // A trend in only the last 4 days (latest weigh-ins) doesn't flip a stable month
  B.importText(weighIns(28, (i) => ({ w: i < 24 ? 190 : 190 - (i - 23) * 0.8 }), { noise: 0.4 }), 't');
  ok(B.trend('weight').dir === 'stable', 'reaction to the last few weigh-ins is suppressed');
}

/* ═════════ Scenarios ═════════ */
console.log('Scenarios');
const flat = () => 1, rising = (d) => 1.1 - d * 0.0025, falling = (d) => 0.88 + d * 0.0025;
function scenario(name, body, perf, trainOpts) {
  reset();
  if (body) B.importText(weighIns(30, body, { noise: 0.3 }), 't');
  if (perf) training(54, perf, trainOpts);
  return WT.bodyInsights();
}
const S = {};
S.A1 = scenario('A strength stable', (i) => ({ w: 195 - i * 0.2, fat: 22, lean: 152 - i * 0.12 }), flat);
ok(S.A1.trends.weight.dir === 'down' && S.A1.trends.lean.dir === 'down', 'A: weight and lean falling');
ok(S.A1.strength.status === 'stable', 'A: strength stable (' + S.A1.strength.status + ')');
ok(S.A1.scenario === 'lean-variability' && /measurement variability/.test(S.A1.summary), 'A + stable strength → treat lean dip as measurement variability');
ok(S.A1.adjust.resistanceFirst && S.A1.adjust.conditioning === 0 && S.A1.adjust.volumeFactor === 1, 'A: resistance first, no added cardio, no volume change');
S.A2 = scenario('A strength falling', (i) => ({ w: 195 - i * 0.2, fat: 22, lean: 152 - i * 0.12 }), falling);
ok(S.A2.strength.status === 'declining', 'A2: strength declining');
ok(S.A2.scenario === 'retention' && S.A2.adjust.resistanceFirst, 'A + declining strength → muscle-retention mode');
ok(S.A2.adjust.volumeFactor < 1 && S.A2.adjust.holdProgression && !S.A2.adjust.conditioning, 'A2: recovery adjustments, no added cardio');
S.A3 = scenario('A no lifts', (i) => ({ w: 195 - i * 0.2, fat: 22, lean: 152 - i * 0.12 }), null);
ok(S.A3.scenario === 'retention' && /isn’t enough lift history/.test(S.A3.summary) && /not proof of muscle loss/.test(S.A3.summary), 'A without lifts → retention, explicitly not assuming muscle loss');
S.B = scenario('B recomp', (i) => ({ w: 190, fat: 24 - i * 0.07 }), flat);
ok(S.B.scenario === 'recomp' && /not a plateau/.test(S.B.summary), 'B: stable weight + falling fat = recomposition, not a plateau');
ok(S.B.adjust.volumeFactor === 1 && !S.B.adjust.conditioning, 'B: no changes');
S.C = scenario('C fat loss + strength', (i) => ({ w: 196 - i * 0.2, fat: 24 - i * 0.07 }), rising);
ok(S.C.scenario === 'fat-loss-strong' && /appears effective/.test(S.C.summary), 'C: fat down + strength up → keep approach');
ok(S.C.findings.some((f) => f.kind === 'positive'), 'C: strength improvement recognised');
S.D = scenario('D gaining', (i) => ({ w: 185 + i * 0.2, fat: 21 + i * 0.07 }), flat);
ok(S.D.scenario === 'gaining-fat' && S.D.adjust.conditioning === 1, 'D: weight + fat rising → one conditioning finisher');
ok(/not more workouts/.test(S.D.summary), 'D: frequency not increased');
S.D2 = scenario('D low consistency', (i) => ({ w: 185 + i * 0.2, fat: 21 + i * 0.07 }), null);
ok(/consistency/.test(S.D2.summary), 'D with no recent sessions → consistency called out');
S.E = scenario('E fatigue only', null, falling);
ok(S.E.scenario === 'fatigue' && S.E.adjust.volumeFactor === 0.85 && S.E.adjust.heavyBias < 1 && S.E.adjust.holdProgression, 'E: declining strength without body data → fatigue adjustments');
S.E2 = scenario('E missed reps', null, flat, { miss: true });
ok(S.E2.adjust.holdProgression, 'E: repeated missed rep targets → fatigue');
S.LG = scenario('lean gain', (i) => ({ w: 180 + i * 0.15, fat: 18, lean: 147 + i * 0.12 }), rising);
ok(S.LG.scenario === 'lean-gain', 'weight + lean up, fat flat → lean gain');
S.N = scenario('no data', null, null);
ok(S.N.scenario === 'insufficient' && /No body measurements yet/.test(S.N.summary) && S.N.findings.some((f) => /Not enough repeated lifts/.test(f.text)), 'no data at all → says so, no adjustments');
// Lean derived from weight × (1 − fat) when the scale sends no lean mass
S.DER = scenario('derived lean', (i) => ({ w: 195 - i * 0.25, fat: 22 + i * 0.03 }), flat);
ok(S.DER.data.leanDerived && S.DER.trends.lean.dir === 'down', 'lean trend derived (and labelled) when only weight + fat exist');

/* ═════════ Generator integration ═════════ */
console.log('Generator integration');
// Generated workouts are random; a fixed seed makes the statistics below the same on every run
// (mulberry32). Before this, the finisher check below failed about one run in three even on unchanged code.
{
  let a = 20260601;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function sample(type, N, settings) {
  const out = { sets: 0, heavy: 0, cond: 0, condLast: 0, n: 0, count: 0, groups: {} };
  for (let k = 0; k < N; k++) {
    const w = WT.generate(Object.assign(WT.defaultSettings(type), settings || {}));
    out.n++;
    out.count += w.exercises.length;
    out.sets += w.exercises.filter((i) => WT.trackType(WT.ex(i.exId)) !== 'cardio').reduce((a, i) => a + i.sets, 0);
    out.heavy += w.exercises.filter((i) => i.intensity === 'heavy').length;
    const c = w.exercises.findIndex((i) => i.slot && i.slot.cardio);
    if (c >= 0) { out.cond++; if (c === w.exercises.length - 1) out.condLast++; }
    w.exercises.forEach((i) => { const g = WT.MUSCLES[WT.ex(i.exId).primary].group; out.groups[g] = (out.groups[g] || 0) + 1; });
    out.last = w;
    ok(new Set(w.exercises.map((i) => i.exId)).size === w.exercises.length, type + ': no duplicate exercises');
    ok(w.exercises.every((i) => i.sets > 0 && i.repMin > 0 && i.intensity), type + ': every item prescribed');
  }
  return out;
}
{
  // Neutral baseline (stable body + stable strength)
  scenario('baseline', (i) => ({ w: 190, fat: 22 }), flat);
  const base = sample('full', 150);
  ok(base.cond === 0, 'baseline full body: no conditioning finisher');
  ok(base.last.adapt && base.last.adapt.reasons.some((r) => /No sustained change/.test(r) || /stable/.test(r)), 'baseline explanation states stability');
  // D → conditioning finisher, placed last, full body only
  scenario('D', (i) => ({ w: 185 + i * 0.2, fat: 21 + i * 0.07 }), flat);
  const d = sample('full', 150);
  ok(d.cond > 140, 'D: conditioning finisher in full-body workouts (' + d.cond + '/150)');
  ok(d.condLast === d.cond, 'D: finisher always at the end');
  // The finisher is extra conditioning, never a replacement for resistance VOLUME (the engine's rule): resistance
  // sets must not drop at all. It can take one of the session's exercise slots — the sets are spread over the
  // other exercises — so the exercise count may dip, but by well under one exercise on average. (Measured over
  // 12 seeds: sets 105–109 % of baseline; exercise count 0.19–0.46 lower on the original code, 0.26–0.49 with
  // advanced techniques, whose slower reps take real time. The old 0.35 limit sat at that average.)
  ok((d.count - d.cond) / d.n >= base.count / base.n - 0.6, `D: the finisher takes at most an occasional exercise slot (${((d.count - d.cond) / d.n).toFixed(2)} vs ${(base.count / base.n).toFixed(2)} resistance exercises)`);
  ok(d.sets / d.n >= base.sets / base.n, `D: resistance sets not reduced at all (${(d.sets / d.n).toFixed(1)} vs ${(base.sets / base.n).toFixed(1)})`);
  ok(sample('full', 20, { countMode: 'fixed', count: 6 }).last.exercises.length === 6, 'D: fixed count of 6 stays 6 with the finisher');
  {
    // The finisher is kept only when the session has time to spare. That check must see the time advanced
    // techniques add (slower reps, mini-sets); otherwise a finisher kept on a stale estimate makes the time fit
    // trim lifting sets to make room for it. Order of calls: techniques first, then the finisher's time check.
    const realAssign = WT.assignTechniques, realEst = WT.estimateMinutes;
    let ordered = 0, checks = 0;
    for (let k = 0; k < 40; k++) {
      WT.db.profile.techniqueFreq = 'often';
      let assigned = false, seen = false;
      WT.assignTechniques = function () { assigned = true; return realAssign.apply(this, arguments); };
      WT.estimateMinutes = function (items) {
        if (!seen && items.some((i) => i.slot && i.slot.cardio)) { seen = true; checks++; if (assigned) ordered++; }
        return realEst.apply(this, arguments);
      };
      WT.generate(WT.defaultSettings('full'));
      WT.assignTechniques = realAssign; WT.estimateMinutes = realEst;
    }
    delete WT.db.profile.techniqueFreq;
    ok(checks > 0 && ordered === checks, `D: the finisher's time check counts advanced-technique time (${ordered}/${checks})`);
  }
  ok(d.last.adapt.applied.some((t) => /conditioning finisher/.test(t)) && d.last.adapt.reasons.some((t) => /Weight .* body-fat estimate/.test(t)), 'D: explanation cites the trend');
  const dp = sample('push', 60);
  ok(dp.cond === 0, 'D: push workout stays cohesive (no cardio inserted)');
  ok(Object.keys(dp.groups).every((g) => ['chest', 'shoulders', 'arms'].includes(g)), 'D: push stays chest/shoulders/triceps');
  // Override: per-workout and global
  const off = sample('full', 60, { adaptive: false });
  ok(off.cond === 0 && off.last.adapt.off && /override/.test(off.last.adapt.reasons[0]), 'per-workout override removes adjustments and says so');
  WT.db.profile.bodyAdaptive = false;
  const goff = sample('full', 60);
  ok(goff.cond === 0 && /off in Settings/.test(goff.last.adapt.reasons[0]), 'global switch off → no adjustments');
  WT.db.profile.bodyAdaptive = true;
  // E → fewer sets, fewer heavy, progression held
  scenario('E', null, falling);
  const e = sample('full', 300);
  scenario('flat', null, flat);
  const f = sample('full', 300);
  ok(e.sets / e.n < f.sets / f.n - 1.5, `E: lower volume (${(e.sets / e.n).toFixed(1)} vs ${(f.sets / f.n).toFixed(1)} sets)`);
  ok(e.heavy / e.n < f.heavy / f.n * 0.85, `E: fewer heavy sets (${(e.heavy / e.n).toFixed(2)} vs ${(f.heavy / f.n).toFixed(2)})`);
  ok(e.last.adapt.applied.some((t) => /Volume reduced/.test(t)) && e.last.adapt.reasons.some((t) => /accumulated fatigue/.test(t)), 'E: explanation names fatigue and the volume change');
  // Progression: an earned increase becomes a hold under fatigue, unchanged otherwise
  // Two sessions at the top of the range: Forge raises weight only after a confirmed repeat.
  const setup = () => [4, 1].forEach((d) => WT.db.history.push({ id: 'top' + d, type: 'arms', title: 'Arms', startedAt: iso(at(d, 17)), endedAt: iso(at(d, 18)), durationSec: 3600, totals: { sets: 3, volume: 1 }, prs: [], exercises: [{ uid: 'x' + d, exId: 'db-curl', name: 'Curl', intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, sets: [0, 1, 2].map(() => ({ w: '30', r: '12', done: true })) }] }));
  scenario('flat', null, flat); setup(); B.invalidate();
  const r1 = WT.recommend('db-curl', { repMin: 8, repMax: 12, sets: 3, intensity: 'regular' });
  ok(r1.action === 'increase' && r1.weight === 35, 'normal: top of range → increase to 35');
  scenario('E', null, falling); setup(); B.invalidate();
  const r2 = WT.recommend('db-curl', { repMin: 8, repMax: 12, sets: 3, intensity: 'regular' });
  ok(r2.action === 'hold' && r2.weight === 30 && r2.adaptive && /accumulated fatigue/.test(r2.reasons.join(' ')) && r2.suggested === 35, 'fatigue: increase held at 30 with the reason and the original suggestion kept');
  // Recommendations actually change with the data
  const pick = (ins) => [ins.scenario, ins.adjust.volumeFactor, ins.adjust.conditioning, ins.adjust.holdProgression].join();
  ok(new Set([S.A1, S.A2, S.B, S.C, S.D, S.E, S.N].map(pick)).size >= 6, 'different histories → different adaptive plans');
}

/* ═════════ Unintended consequences (review) ═════════ */
console.log('Unintended consequences');
{
  const DAYMS = 864e5;
  const log = (w, daysAgo, repsOf, wOf) => {
    const t = at(daysAgo, 17);
    WT.db.history.push({ id: WT.uid(), type: w.type, title: w.title, startedAt: iso(t), endedAt: iso(new Date(t.getTime() + 3600e3)), durationSec: 3600, totals: { sets: w.exercises.reduce((a, i) => a + i.sets, 0), volume: 1 }, prs: [],
      exercises: w.exercises.map((i) => ({ uid: WT.uid(), exId: i.exId, name: i.exId, intensity: i.intensity, targetSets: i.sets, repMin: i.repMin, repMax: i.repMax, sets: Array.from({ length: i.sets }, () => ({ w: String(wOf ? wOf(i) : Math.round(60 / (1 + (repsOf ? repsOf(i) : i.repMax) / 30))), r: String(repsOf ? repsOf(i) : i.repMax), done: true, time: WT.trackType(WT.ex(i.exId)) === 'cardio' ? '30' : undefined })) })) });
    B.invalidate();
  };
  const run = (daysAgo) => log({ type: 'cardio', title: 'Run', exercises: [Object.assign({ exId: 'outdoor-run' }, WT.prescribe(WT.ex('outdoor-run'), 'standard'))] }, daysAgo);
  const groupSets = () => { const l = WT.muscleLoad(24 * 14); const g = {}; Object.entries(l).forEach(([m, v]) => { const k = WT.MUSCLES[m].group; if (k !== 'cardio') g[k] = (g[k] || 0) + v; }); return g; };
  const share = (g) => { const tot = Object.values(g).reduce((a, v) => a + v, 0); return Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v / tot])); };

  // 1. Closed loop: 6 weeks of 3 full-body sessions (generated by Forge, logged as prescribed), adaptive vs not.
  const loop = (adaptive) => {
    reset();
    WT.db.profile.bodyAdaptive = adaptive;
    const days = [41, 39, 37, 34, 32, 30, 27, 25, 23, 20, 18, 16, 13, 11, 9, 6, 4, 2];
    let essentialsMissing = 0, maxGroupInSession = 0, volumeCuts = 0;
    days.forEach((d) => {
      const w = WT.generate(WT.defaultSettings('full'));
      const gs = w.exercises.map((i) => WT.MUSCLES[WT.ex(i.exId).primary].group);
      if (!(gs.includes('legs') && gs.includes('chest') && gs.includes('back'))) essentialsMissing++;
      const counts = {}; gs.forEach((g) => (counts[g] = (counts[g] || 0) + 1));
      maxGroupInSession = Math.max(maxGroupInSession, ...Object.values(counts));
      if (w.adapt && w.adapt.applied.some((t) => /Volume reduced/.test(t))) volumeCuts++;
      log(w, d);
    });
    WT.db.profile.bodyAdaptive = true;
    return { g: groupSets(), essentialsMissing, maxGroupInSession, volumeCuts };
  };
  let A = { g: {} }, N = { g: {} };
  const runs = 6;
  const acc = (o, x) => { Object.entries(x.g).forEach(([k, v]) => (o.g[k] = (o.g[k] || 0) + v / runs)); ['essentialsMissing', 'volumeCuts'].forEach((k) => (o[k] = (o[k] || 0) + x[k])); o.maxGroupInSession = Math.max(o.maxGroupInSession || 0, x.maxGroupInSession); };
  for (let k = 0; k < runs; k++) { acc(A, loop(true)); acc(N, loop(false)); }
  const sa = share(A.g), sn = share(N.g);
  console.log('    2-week set share, adaptive vs fixed:', Object.keys(sa).map((g) => `${g} ${(sa[g] * 100).toFixed(0)}/${(sn[g] * 100).toFixed(0)}%`).join(' · '));
  ok(A.essentialsMissing === 0, 'loop: every full-body session keeps legs + chest + back');
  ok(A.maxGroupInSession <= 3, 'loop: no muscle group takes more than 3 of 6 slots in a session (max ' + A.maxGroupInSession + ')');
  // Week-level balance belongs to the generator (trainingAnalysis); the body layer must not distort it.
  const maxShift = Math.max(...Object.keys(sn).map((g) => Math.abs((sa[g] || 0) - sn[g])));
  ok(maxShift <= 0.04, `loop: body layer leaves the generator's muscle balance intact (largest shift ${(maxShift * 100).toFixed(1)} pts)`);
  ok(Object.keys(sn).every((g) => (sa[g] || 0) >= sn[g] - 0.025), 'loop: the body layer starves no group relative to the generator alone');
  ok(sa.chest + sa.arms + sa.shoulders + sa.back >= sn.chest + sn.arms + sn.shoulders + sn.back - 0.04, 'loop: upper-body share (your goals) is preserved');
  ok(A.volumeCuts === 0, 'loop: steady training never triggers a volume reduction');

  // 3. Conditioning cap: weight + fat rising, 2 runs planned and done → at most one finisher a week
  reset();
  B.importText(weighIns(30, (i) => ({ w: 185 + i * 0.2, fat: 21 + i * 0.07 })), 't');
  let finishers = 0;
  for (const [d, kind] of [[6, 'run'], [5, 'full'], [4, 'run'], [3, 'full'], [1, 'full'], [0.5, 'full']]) {
    if (kind === 'run') { run(d); continue; }
    const w = WT.generate(WT.defaultSettings('full'));
    if (w.exercises.some((i) => i.slot && i.slot.cardio)) { finishers++; ok(w.exercises.find((i) => i.slot.cardio).intensity === 'standard', 'finisher is standard intensity'); }
    log(w, d);
  }
  ok(finishers === 1, `conditioning capped at planned runs + 1 per week (${finishers} finisher${finishers === 1 ? '' : 's'} with 2 runs)`);
  ok(WT.bodyInsights().findings.some((f) => /No conditioning finisher today/.test(f.text)), 'cap is explained');

  // 4. Fatigue + rising fat: no extra conditioning while recovering
  reset();
  B.importText(weighIns(30, (i) => ({ w: 185 + i * 0.2, fat: 21 + i * 0.07 })), 't');
  training(54, falling);
  const fz = WT.bodyInsights();
  ok(fz.adjust.holdProgression && fz.adjust.conditioning === 0, 'fatigue overrides added conditioning');

  // 5. Intensity mix is not a strength decline: same strength, burnout sets recently
  reset();
  const ent = (d, w, r, intensity) => WT.db.history.push({ id: WT.uid(), type: 'push', title: 'Push', startedAt: iso(at(d, 17)), endedAt: iso(at(d, 18)), durationSec: 3600, totals: { sets: 3, volume: 1 }, prs: [], exercises: ['db-bench-press', 'db-shoulder-press', 'cable-pushdown'].map((id, k) => ({ uid: WT.uid(), exId: id, name: id, intensity, targetSets: 3, repMin: intensity === 'burnout' ? 15 : 8, repMax: intensity === 'burnout' ? 20 : 12, sets: [0, 1, 2].map(() => ({ w: String(w[k]), r: String(r), done: true })) })) });
  [50, 46, 42, 38, 34, 30, 26].forEach((d) => ent(d, [50, 35, 40], 10, 'regular'));
  [19, 15, 11, 7, 3].forEach((d) => ent(d, [30, 20, 25], 20, 'burnout'));
  [17, 9, 1].forEach((d) => ent(d, [50, 35, 40], 10, 'regular'));
  B.invalidate();
  let st = WT.bodyInsights().strength;
  ok(st.status !== 'declining' && !WT.bodyInsights().adjust.holdProgression, 'burnout weeks are not mistaken for lost strength (' + st.status + ')');

  // 6. Detraining is not fatigue: strength down, but only 2 sessions in 3 weeks
  reset();
  [52, 48, 44, 40, 36, 32, 28, 24].forEach((d) => ent(d, [50, 35, 40], 10, 'regular'));
  [12, 4].forEach((d) => ent(d, [40, 27.5, 30], 10, 'regular'));
  B.invalidate();
  const dt = WT.bodyInsights();
  ok(dt.strength.status === 'declining' && dt.adjust.volumeFactor === 1 && !dt.adjust.holdProgression, 'dip after missed sessions → no volume cut');
  ok(dt.findings.some((f) => /missed training rather than fatigue/.test(f.text)), 'detraining explained');

  // 7. Missing reps right after a weight increase is expected, not fatigue
  reset();
  [27, 24, 21, 18, 15].forEach((d) => ent(d, [45, 30, 35], 12, 'regular'));
  [12, 9, 6, 3].forEach((d, k) => ent(d, [50 + k * 5, 35 + k * 5, 40 + k * 5], 6, 'regular'));
  B.invalidate();
  const tr = WT.bodyInsights().training;
  ok(tr.missed14 === 0 && !WT.bodyInsights().adjust.holdProgression, `misses after each increase aren't counted (${tr.missed14} of ${tr.entries14})`);

  // 8. Under fatigue, a lift that is still improving keeps its increase
  reset();
  training(54, falling, { lifts: [['db-bench-press', 50], ['db-row', 55], ['goblet-squat', 60]] });
  [50, 45, 40, 35, 30, 25].forEach((d) => WT.db.history.push({ id: WT.uid(), type: 'arms', title: 'Arms', startedAt: iso(at(d, 19)), endedAt: iso(at(d, 20)), durationSec: 1, totals: { sets: 3, volume: 1 }, prs: [], exercises: [{ uid: WT.uid(), exId: 'db-curl', name: 'Curl', intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, sets: [0, 1, 2].map(() => ({ w: '25', r: '10', done: true })) }] }));
  [15, 8, 2].forEach((d) => WT.db.history.push({ id: WT.uid(), type: 'arms', title: 'Arms', startedAt: iso(at(d, 19)), endedAt: iso(at(d, 20)), durationSec: 1, totals: { sets: 3, volume: 1 }, prs: [], exercises: [{ uid: WT.uid(), exId: 'db-curl', name: 'Curl', intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, sets: [0, 1, 2].map(() => ({ w: '30', r: '12', done: true })) }] }));
  B.invalidate();
  const ins8 = WT.bodyInsights();
  ok(ins8.adjust.holdProgression, 'fatigue active (other lifts falling)');
  const rc = WT.recommend('db-curl', { repMin: 8, repMax: 12, sets: 3, intensity: 'regular' });
  ok(rc.action === 'increase', 'improving curl keeps its increase under global fatigue');
  const rb = WT.recommend('db-bench-press', { repMin: 8, repMax: 12, sets: 3, intensity: 'regular' });
  ok(rb.action !== 'increase', 'declining bench is held');
}

/* ═════════ Sync (mocked network) ═════════ */
console.log('Sync');
(async () => {
  reset();
  ok((await B.sync()).status === 'not-configured', 'no source → not-configured');
  ok(B.resolveSource('https://gist.github.com/someone/0123456789abcdef0123456789abcdef').url === 'https://api.github.com/gists/0123456789abcdef0123456789abcdef', 'gist link → API URL');
  ok(B.resolveSource('0123456789abcdef0123456789abcdef').kind === 'gist' && !B.resolveSource('http://insecure.example') && !B.resolveSource('hello'), 'gist id accepted; insecure / junk rejected');
  WT.db.health.sync.url = 'https://gist.github.com/someone/0123456789abcdef0123456789abcdef';
  let content = weighIns(20, (i) => ({ w: 190 - i * 0.1, fat: 22 }));
  let calls = 0;
  const gist = (c, extra) => async (url) => { calls++; return { ok: true, status: 200, json: async () => ({ files: { 'forge-health.json': Object.assign({ filename: 'forge-health.json', content: c }, extra || {}) } }), text: async () => c }; };
  let r = await B.sync({ fetch: gist(content) });
  ok(r.status === 'synced' && r.added === 40, 'first sync imports history: ' + JSON.stringify([r.status, r.added]));
  ok(WT.db.health.sync.lastSuccess && WT.db.health.sync.everReceived, 'last successful sync time recorded');
  r = await B.sync({ fetch: gist(content) });
  ok(r.status === 'unchanged' && B.samples().length === 40, 'unchanged payload → skipped without re-importing');
  content = content + `\nWeight|187.5|lb|${iso(at(0, 21))}|RENPHO`;
  r = await B.sync({ fetch: gist(content) });
  ok(r.status === 'synced' && r.added === 1 && r.duplicates === 40, 'incremental sync adds only the new reading');
  r = await B.sync({ fetch: async () => ({ ok: false, status: 404 }) });
  ok(r.status === 'error' && /not found/.test(r.error) && B.samples().length === 41, 'failed sync: error recorded, data intact');
  ok(WT.db.health.sync.lastStatus === 'error' && WT.db.health.sync.lastSuccess, 'failed sync keeps last success time');
  r = await B.sync({ fetch: async () => { throw new Error('Network down'); } });
  ok(r.status === 'error' && /Couldn’t reach GitHub/.test(r.error), 'network exception → specific message');
  globalThis.navigator.onLine = false;
  r = await B.sync({ fetch: gist(content) });
  ok(r.status === 'error' && r.soft, 'offline → soft error, no request');
  globalThis.navigator.onLine = true;
  r = await B.sync({ fetch: gist('forge-health|1|' + iso(new Date())) });
  ok(r.status === 'empty', JSON.stringify(r) + ' shortcut without Health permission (header only) → "empty" status');
  r = await B.sync({ fetch: async (url) => (url.includes('raw') ? { ok: true, status: 200, text: async () => content + `\nWeight|187.0|lb|${iso(at(0, 22))}|RENPHO` } : { ok: true, status: 200, json: async () => ({ files: { 'forge-health.json': { filename: 'forge-health.json', content: 'trunc', truncated: true, raw_url: 'https://gist.githubusercontent.com/raw/abc' } } }) }) });
  ok(r.status === 'synced' && r.added === 1, JSON.stringify(r) + ' truncated gist file → full file fetched from raw_url');
  const p1 = B.sync({ fetch: gist(content + '\n') }), p2 = B.sync({ fetch: gist(content + '\n') });
  ok(p1 === p2, 'concurrent syncs share one request');
  await p1;

  console.log(`\n${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
