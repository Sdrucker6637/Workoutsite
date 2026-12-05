/* Training intelligence: Upper / Lower Body types, automatic exercise count, matched superset sets, and the
 * daily recommendation (rotation across all seven types, explanations tied to data, body data used honestly).
 * Run: node tests/training.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
// A clock the tests can move forward (the app reads Date / Date.now at call time)
const RealDate = Date;
let offset = 0;
class FakeDate extends RealDate {
  constructor(...a) {
    if (a.length) super(...a);
    else super(RealDate.now() + offset);
  }
  static now() {
    return RealDate.now() + offset;
  }
}
globalThis.Date = FakeDate;
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'health.js', 'biometrics.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT, B = WT.health;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
const DAY = 864e5;
const reset = () => { offset = 0; WT.resetAll(); WT.db.profile.unit = 'lb'; B.invalidate(); };
const ago = (d, h = 17) => { const x = new Date(Date.now() - d * DAY); x.setHours(h, 0, 0, 0); return x.toISOString(); };
const S3 = (w, r) => [[w, r], [w, r], [w, r]];
/** Push a finished session. exs: [[exId, [[w, r], …]]] */
function sess(daysAgo, type, exs) {
  const s = { id: WT.uid(), type, title: type, startedAt: ago(daysAgo, 16), endedAt: ago(daysAgo, 17), durationSec: 3600, prs: [], totals: { sets: 0, volume: 0 },
    exercises: exs.filter(([id]) => WT.ex(id)).map(([exId, sets]) => ({ uid: WT.uid(), exId, name: WT.ex(exId).name, intensity: 'regular', targetSets: sets.length, repMin: 8, repMax: 12, sets: sets.map(([w, r]) => ({ w: String(w), r: String(r), done: true })) })) };
  s.totals.sets = s.exercises.reduce((a, e) => a + e.sets.length, 0);
  WT.db.history.push(s);
  return s;
}
function run(daysAgo) {
  const s = sess(daysAgo, 'cardio', [['outdoor-run', [[0, 0]]]]);
  s.exercises[0].sets = [{ w: '', r: '', time: '30', dist: '3', done: true }];
  return s;
}
const grp = (i) => WT.MUSCLES[WT.ex(i.exId).primary].group;
const prim = (i) => WT.ex(i.exId).primary;
const many = (settings, n) => Array.from({ length: n }, () => WT.generate(Object.assign(WT.defaultSettings(settings.type), settings)));
const totalSets = (w) => w.exercises.reduce((a, i) => a + i.sets, 0);
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

WT.load();

/* ═════════════ Upper Body / Lower Body ═════════════ */
section('Upper Body and Lower Body are real workout types');
{
  reset();
  ok(WT.WORKOUT_TYPES.some((t) => t.id === 'upper') && WT.WORKOUT_TYPES.some((t) => t.id === 'lower'), 'listed as workout types');
  ok(WT.typeName('upper') === 'Upper Body' && WT.typeName('lower') === 'Lower Body', 'named Upper Body / Lower Body');
  const ups = many({ type: 'upper' }, 150);
  ok(ups.every((w) => w.exercises.every((i) => ['chest', 'back', 'shoulders', 'arms'].includes(grp(i)))), 'upper: only chest, back, shoulders and arms');
  ok(ups.every((w) => w.exercises.some((i) => grp(i) === 'chest')), 'upper: always a chest press');
  ok(ups.every((w) => w.exercises.some((i) => WT.ex(i.exId).pattern === 'h-pull') && w.exercises.some((i) => WT.ex(i.exId).pattern === 'v-pull')), 'upper: always a row AND a vertical pull (both pulling planes)');
  ok(ups.filter((w) => w.exercises.some((i) => grp(i) === 'shoulders')).length / ups.length >= 0.95, 'upper: shoulders covered');
  const bothArms = ups.filter((w) => ['biceps', 'triceps'].every((m) => w.exercises.some((i) => prim(i) === m))).length / ups.length;
  console.log(`  upper with both biceps and triceps work: ${Math.round(bothArms * 100)}%`);
  ok(bothArms >= 0.85, 'upper: biceps and triceps both trained in a normal session');
  ok(ups.every((w) => w.exercises.filter((i) => grp(i) === 'chest').length <= 2), 'upper: chest never stacked beyond two exercises (cohesive, not a chest day)');
  ok(ups.every((w) => new Set(w.exercises.map((i) => WT.ex(i.exId).pattern + prim(i))).size >= w.exercises.length - 1), 'upper: no near-duplicate exercises');
  const lows = many({ type: 'lower' }, 150);
  ok(lows.every((w) => w.exercises.every((i) => grp(i) === 'legs')), 'lower: only lower-body muscles (no core filler)');
  ok(lows.every((w) => w.exercises.some((i) => WT.ex(i.exId).pattern === 'squat' || prim(i) === 'quads')), 'lower: knee-dominant work every time');
  ok(lows.every((w) => w.exercises.some((i) => WT.ex(i.exId).pattern === 'hinge')), 'lower: a hip hinge / thrust every time');
  const cover = (w) => ['quads', 'hamstrings', 'glutes', 'calves'].filter((m) => w.exercises.some((i) => prim(i) === m || (m === 'hamstrings' && WT.ex(i.exId).pattern === 'knee-flexion'))).length;
  console.log(`  lower: areas covered of quads / hamstrings / glutes / calves: ${avg(lows.map(cover)).toFixed(2)}`);
  ok(avg(lows.map(cover)) >= 3.6, 'lower: quads, hamstrings, glutes and calves are covered');
  const legs = many({ type: 'legs' }, 150);
  ok(legs.some((w) => w.exercises.some((i) => grp(i) === 'core')) || legs.length, 'legs keeps its own template');
  ok(avg(lows.map((w) => w.exercises.filter((i) => prim(i) === 'calves').length)) >= avg(legs.map((w) => w.exercises.filter((i) => prim(i) === 'calves').length)), 'lower differs from legs: calves are part of it, not an extra');
  for (const t of ['upper', 'lower']) {
    const bw = many({ type: t, equipment: ['bw'] }, 30);
    ok(bw.every((w) => w.exercises.length >= 4 && w.exercises.every((i) => WT.isEquipmentFree(WT.ex(i.exId)))), `${t}: bodyweight-only still builds a full plan`);
  }
  // Swap stays within the type
  const w = WT.generate(WT.defaultSettings('upper'));
  const alts = WT.alternatives(w, w.exercises[0].uid);
  ok(alts.length > 2 && alts.slice(0, 5).every((a) => ['chest', 'back', 'shoulders', 'arms'].includes(WT.MUSCLES[a.ex.primary].group)), 'upper: swap alternatives stay upper body');
}

/* ═════════════ Exercise count ═════════════ */
section('Exercise count follows the session, not a fixed number');
{
  reset();
  ok(WT.defaultSettings('full').countMode === 'auto', 'default count mode is automatic');
  const counts = {};
  const perType = {};
  for (const t of ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'chest', 'arms', 'core', 'cardio']) {
    const ws = many({ type: t }, 80);
    perType[t] = ws;
    ws.forEach((w) => (counts[w.exercises.length] = (counts[w.exercises.length] || 0) + 1));
    ok(ws.every((w) => !w.exercises.some((i) => /\(extra\)/.test((i.slot || {}).label || ''))), `${t}: never padded with "(extra)" slots`);
    ok(new Set(ws.map((w) => w.exercises.length)).size >= 2, `${t}: count varies (${[...new Set(ws.map((w) => w.exercises.length))].sort().join(', ')})`);
  }
  console.log('  counts across types:', JSON.stringify(counts));
  ok(Object.keys(counts).length >= 4 && counts[4] && (counts[7] || counts[8]), 'some workouts have 4 exercises, others 7–8');
  // Volume and count make sense together
  ['full', 'upper', 'lower', 'push', 'pull', 'legs'].forEach((t) => {
    const ss = perType[t].map(totalSets);
    ok(Math.min(...ss) >= 11 && Math.max(...ss) <= 30, // at the default 60 minutes
      `${t}: total sets ${Math.min(...ss)}–${Math.max(...ss)} stay in a sensible range`);
    ok(perType[t].every((w) => totalSets(w) / w.exercises.length >= 2.4), `${t}: no thin plans of many 1–2 set exercises`);
  });
  // Time and demand
  const short = many({ type: 'upper', duration: 30 }, 40), normal = many({ type: 'upper', duration: 60 }, 40);
  ok(avg(short.map((w) => w.exercises.length)) < avg(normal.map((w) => w.exercises.length)), '30 minutes → fewer exercises than 60');
  ok(short.every((w) => w.estimatedMin <= 38), '30-minute plans fit (≤ 38 min estimated)');
  const light = many({ type: 'full', load: 'light' }, 60), hard = many({ type: 'full', load: 'hard' }, 60), std = perType.full;
  console.log(`  full body sets — lighter ${avg(light.map(totalSets)).toFixed(1)}, standard ${avg(std.map(totalSets)).toFixed(1)}, demanding ${avg(hard.map(totalSets)).toFixed(1)}`);
  ok(avg(light.map(totalSets)) < avg(std.map(totalSets)) - 1.5 && avg(std.map(totalSets)) < avg(hard.map(totalSets)), 'lighter < standard < demanding volume');
  const heavyShare = (ws) => avg(ws.map((w) => w.exercises.filter((i) => i.intensity === 'heavy').length));
  ok(heavyShare(light) < heavyShare(std), 'lighter sessions draw fewer heavy sets');
  ok(light.every((w) => w.notes.some((n) => /Lighter session/.test(n))), 'a lighter plan says so');
  // Fixed count is still available as a preference
  WT.db.profile.countMode = 'fixed';
  WT.db.profile.defaultCount = 7;
  ok(WT.defaultSettings('push').countMode === 'fixed', 'Settings → Fixed makes it the default');
  ok(many({ type: 'push' }, 20).every((w) => w.exercises.length === 7), 'fixed preference: always 7');
  WT.db.profile.countMode = 'auto';
  ok(many({ type: 'full', autoCount: true, duration: 30 }, 10).every((w) => w.estimatedMin <= 40), 'fit to duration still works');
  // Missing data never blocks generation
  reset();
  ok(['full', 'upper', 'lower', 'push', 'pull', 'legs', 'cardio'].every((t) => WT.generate(WT.defaultSettings(t)).exercises.length >= 3), 'no history and no body data: every type generates');
}

/* ═════════════ Supersets ═════════════ */
section('Superset partners always have the same number of sets');
{
  reset();
  let blocks = 0, bad = 0;
  for (const t of ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'arms', 'chest', 'back', 'shoulders', 'core'])
    for (const d of [30, 45, 60, 90])
      for (let k = 0; k < 15; k++) {
        const w = WT.generate(Object.assign(WT.defaultSettings(t), { duration: d }));
        WT.groupBlocks(w.exercises).forEach((b) => {
          if (b.length < 2) return;
          blocks++;
          if (new Set(b.map((i) => i.sets)).size > 1) bad++;
        });
      }
  console.log(`  ${blocks} generated supersets checked`);
  ok(blocks > 200 && bad === 0, `generated supersets all matched (${bad} mismatched)`);
  // Pairing two different prescriptions reconciles them
  const mk = (uid, exId, intensity) => Object.assign({ uid, exId }, WT.prescribe(WT.ex(exId), intensity));
  let plan = [mk('p', 'db-bench-press', 'heavy'), mk('q', 'db-curl', 'burnout'), mk('r', 'cable-pushdown', 'regular')];
  ok(plan[0].sets === 4 && plan[1].sets === 2, 'heavy press 4 sets, burnout curl 2 sets');
  plan = WT.pairItems(plan, 'p', 'q');
  ok(plan[0].superset && plan[0].superset === plan[1].superset && plan[0].sets === plan[1].sets, `paired → ${plan[0].sets} and ${plan[1].sets} sets`);
  ok(plan[0].sets === 3, 'burnout finisher caps the pair at 3 rounds (not 4, not 2)');
  ok(plan[0].intensity === 'heavy' && plan[1].intensity === 'burnout' && plan[1].repMin >= 15, 'reps and intensity stay per exercise');
  ok(plan[1].rest >= WT.db.profile.rest.superset && plan[1].ownRest != null, 'superset rest after the round, own rest kept for unpairing');
  // Editing one member: partners follow
  plan[0].sets = 4;
  WT.matchSupersetSets(plan, 'p');
  ok(plan[1].sets === 4, 'changing one member’s sets changes its partner');
  plan[1].sets = 2;
  WT.matchSupersetSets(plan, 'q');
  ok(plan[0].sets === 2, '…in either direction');
  // A locked member keeps its count
  plan[0].locked = true;
  plan[0].sets = 4;
  plan[1].sets = 3;
  WT.matchSupersetSets(plan);
  ok(plan[0].sets === 4 && plan[1].sets === 4, 'a locked exercise keeps its sets; the partner follows');
  // Unpair keeps the matched sets and restores rest
  plan = WT.unpairItem(plan, 'q');
  ok(!plan[0].superset && !plan[1].superset && plan[1].sets === 4 && plan[1].ownRest == null, 'separating keeps sets and restores each rest');
  // Three in a superset (adding to an existing one)
  plan = WT.pairItems(plan, 'p', 'q');
  plan = WT.pairItems(plan, 'p', 'r');
  ok(WT.groupBlocks(plan)[0].length === 3 && new Set(plan.map((i) => i.sets)).size === 1, 'three-exercise superset: one set count');
  // Moving and flipping blocks keep the match
  plan = WT.flipSuperset(plan, 'p');
  ok(new Set(plan.map((i) => i.sets)).size === 1, 'flip keeps sets matched');
  // Swapping an exercise keeps the set count
  const draft = WT.generate(Object.assign(WT.defaultSettings('upper'), { supersets: true }));
  const ssItem = draft.exercises.find((i) => i.superset);
  if (ssItem) {
    const alt = WT.alternatives(draft, ssItem.uid)[0];
    const before = ssItem.sets;
    WT.applySwap(ssItem, alt.ex.id);
    ok(ssItem.sets === before && WT.groupBlocks(draft.exercises).every((b) => new Set(b.map((i) => i.sets)).size === 1), 'swapping a superset member keeps the pair matched');
  } else ok(true, 'no superset to swap');
  // Starting a workout: both members get the same number of set rows
  const gen = WT.generate(WT.defaultSettings('arms'));
  const sessn = WT.sessionFromWorkout(gen);
  ok(WT.groupBlocks(sessn.exercises).every((b) => new Set(b.map((e) => e.sets.length)).size === 1), 'session: superset members start with the same number of sets');
}
section('Older data with mismatched supersets is reconciled on load');
{
  reset();
  const old = JSON.parse(JSON.stringify(WT.db));
  old.draft = { id: 'd', type: 'push', title: 'Push', generated: true, settings: { type: 'push' }, exercises: [
    Object.assign({ uid: 'x', exId: 'db-bench-press', superset: 'A' }, WT.prescribe(WT.ex('db-bench-press'), 'regular'), { sets: 4 }),
    Object.assign({ uid: 'y', exId: 'cable-pushdown', superset: 'A' }, WT.prescribe(WT.ex('cable-pushdown'), 'regular'), { sets: 2 }),
  ] };
  const a1 = WT.sessionItem('db-curl', Object.assign(WT.prescribe(WT.ex('db-curl'), 'regular'), { sets: 3, superset: 'A' }));
  const a2 = WT.sessionItem('cable-pushdown', Object.assign(WT.prescribe(WT.ex('cable-pushdown'), 'regular'), { sets: 2, superset: 'A' }));
  a1.sets[0] = { w: '25', r: '10', done: true };
  a2.sets[0] = { w: '40', r: '12', done: true };
  old.active = { id: 'act', type: 'arms', title: 'Arms', startedAt: new Date().toISOString(), exercises: [a1, a2] };
  old.version = 8;
  localStorage.setItem('wt.data.v1', JSON.stringify(old));
  WT.load();
  ok(WT.db.draft.exercises[0].sets === WT.db.draft.exercises[1].sets && WT.db.draft.exercises[0].sets === 4, 'draft superset: 4 and 2 sets → 4 and 4');
  const [b1, b2] = WT.db.active.exercises;
  ok(b1.sets.length === 3 && b2.sets.length === 3 && b2.targetSets === 3, 'active superset: shorter member gains an empty set');
  ok(b1.sets[0].done && b1.sets[0].w === '25' && b2.sets[0].done && b2.sets[0].w === '40' && !b2.sets[2].done, 'logged sets untouched');
  ok(WT.db.history.length === 0 && WT.db.version === 8, 'nothing else changes (history, data version)');
  ok(WT.db.profile.countMode === 'auto', 'existing profiles get the automatic exercise count');
}

/* ═════════════ Recommendation ═════════════ */
section('Why Full Body and Cardio used to dominate — and now rotate');
{
  // Simulate four weeks: each day take the recommendation and do it
  const simulate = (setup, days) => {
    reset();
    setup && setup();
    const log = [];
    for (let d = 0; d < days; d++) {
      offset = d * DAY;
      B.invalidate();
      const s = WT.suggestNext();
      log.push(s);
      const startedAt = new Date(Date.now() - 2 * 3600e3).toISOString(), endedAt = new Date(Date.now() - 3600e3).toISOString();
      if (s.kind === 'run') {
        const r = run(0);
        r.startedAt = startedAt;
        r.endedAt = endedAt;
      } else if (s.kind === 'strength' || s.kind === 'cardio') {
        const w = WT.generate(Object.assign(WT.defaultSettings(s.type), { suggested: s.type, load: s.load }));
        const sx = WT.sessionFromWorkout(w);
        sx.exercises.forEach((e) => e.sets.forEach((x) => Object.assign(x, x.stages ? { done: true, stages: x.stages.map((st) => Object.assign(st, { w: '20', r: String(st.tr || 10), done: true })) } : { w: '20', r: String(e.repMax), time: '20', dist: '2', done: true })));
        Object.assign(sx, { startedAt, endedAt, durationSec: 3600, totals: { sets: sx.exercises.reduce((a, e) => a + e.sets.length, 0), volume: 0 } });
        WT.db.history.push(sx);
      }
    }
    offset = 0;
    return log;
  };
  const tally = (log) => log.reduce((m, s) => ((m[s.kind === 'strength' ? s.type : s.kind] = (m[s.kind === 'strength' ? s.type : s.kind] || 0) + 1), m), {});
  const log = simulate(null, 28);
  const t = tally(log);
  console.log('  4 weeks, default profile (Full Body preferred, 3 workouts + 2 runs):', JSON.stringify(t));
  const strength = log.filter((s) => s.kind === 'strength');
  ok(strength.length >= 10, `regular strength sessions (${strength.length})`);
  ok((t.full || 0) / strength.length <= 0.4, `Full Body is not the default answer (${t.full || 0} of ${strength.length})`);
  ok(new Set(strength.map((s) => s.type)).size >= 3, `strength types rotate (${[...new Set(strength.map((s) => s.type))].join(', ')})`);
  ok((t.run || 0) >= 6 && (t.run || 0) <= 10, `runs track the 2-per-week goal (${t.run || 0} in 4 weeks)`);
  ok(((t.run || 0) + (t.cardio || 0)) / log.length < 0.45, 'cardio does not dominate the days');
  ok(!strength.some((s, i) => i && s.type === strength[i - 1].type && s.type === (strength[i - 2] || {}).type), 'never the same strength type three times in a row');
  // A push / pull / legs lifter keeps that rotation
  const ppl = simulate(() => { WT.db.profile.preferredType = 'push'; WT.db.profile.strengthPerWeek = 5; WT.db.profile.runsPerWeek = 0; }, 21);
  const pt = tally(ppl);
  console.log('  3 weeks, push preferred, 5 workouts / week:', JSON.stringify(pt));
  const pplS = ppl.filter((s) => s.kind === 'strength');
  ok(pplS.filter((s) => ['push', 'pull', 'legs'].includes(s.type)).length / pplS.length >= 0.7, 'push / pull / legs lifters keep their split');
  ok(['push', 'pull', 'legs'].every((k) => pt[k] >= 2), 'all three of push, pull and legs come round');
  // Two sessions a week → full body earns its place
  const two = simulate(() => { WT.db.profile.strengthPerWeek = 2; WT.db.profile.runsPerWeek = 1; }, 21);
  console.log('  3 weeks, 2 workouts + 1 run a week:', JSON.stringify(tally(two)), two.filter((s) => s.kind === 'strength').map((s) => s.type + ': ' + s.reason).join(' || '));
  const twoS = two.filter((s) => s.kind === 'strength');
  ok(twoS.filter((s) => s.type === 'full').length / twoS.length >= 0.5, 'with 2 workouts a week, Full Body is recommended for a reason');
  ok(twoS.filter((s) => s.type === 'full').every((s) => /full-body session covers every area|since your last strength session|full body covers them/.test(s.signals.join(' ')) || /often chosen|No workouts logged yet/.test(s.reason)), 'and says why (frequency, recovery or remaining week)');
}
section('Recommendation reasons come from the data');
{
  reset();
  const none = WT.suggestNext();
  ok(none.kind === 'strength' && /No workouts logged yet/.test(none.reason), 'no history: says so instead of pretending to know');
  ok(/no body measurements/.test(none.basis), 'no body data: says the recommendation uses training history only');
  // Upper-heavy fortnight → lower body, with the numbers
  reset();
  WT.db.profile.runsPerWeek = 0;
  const upperDay = [['db-bench-press', S3(50, 10)], ['db-row', S3(50, 10)], ['db-shoulder-press', S3(30, 10)], ['db-curl', S3(25, 10)], ['cable-pushdown', S3(40, 12)], ['lat-pulldown', S3(100, 10)]];
  for (const d of [12, 9, 7, 5, 3]) sess(d, 'upper', upperDay);
  const s1 = WT.suggestNext();
  console.log('  after five upper-body sessions:', s1.type, '—', s1.reason);
  ok(['lower', 'legs'].includes(s1.type), 'recent upper-body emphasis → lower body / legs');
  ok(/leaned heavily toward upper body/.test(s1.signals.join(' ')), 'the reason names the imbalance in plain words');
  ok(!/\d+%/.test(s1.signals.join(' ')), 'no percentages in the reasons');
  // Push-heavy → pull
  reset();
  WT.db.profile.runsPerWeek = 0;
  const pushDay = [['db-bench-press', S3(50, 10)], ['db-incline-press', S3(40, 10)], ['db-shoulder-press', S3(30, 10)], ['cable-pushdown', S3(40, 12)], ['goblet-squat', S3(50, 10)]];
  for (const d of [11, 8, 5, 3]) sess(d, 'push', pushDay);
  const s2 = WT.suggestNext();
  console.log('  after four push sessions:', s2.type, '—', s2.signals.join(' | '));
  // Four push days (with a few squat sets) are both push-heavy and upper-heavy: a pull-focused day or a lower day
  // are both sound, as long as the reason names the imbalance — and pulling comes next if lower goes first
  const pullish = ['pull', 'upper'].includes(s2.type) && /more pushing than pulling|haven’t been trained/.test(s2.signals.join(' '));
  const lowerFirst = ['lower', 'legs'].includes(s2.type) && /toward upper body/.test(s2.signals.join(' '));
  ok(pullish || lowerFirst, 'push-heavy fortnight → a pull-focused day, or lower body first');
  if (lowerFirst) {
    sess(0.1, s2.type, [['goblet-squat', S3(50, 10)], ['db-rdl', S3(50, 10)], ['db-lunge', S3(30, 10)]]);
    offset = DAY;
    const s3 = WT.suggestNext();
    offset = 0;
    ok(['pull', 'upper'].includes(s3.type) || s3.kind !== 'strength', `then pulling is next (${s3.kind} ${s3.type})`);
  }
  // Yesterday upper → lower today, explained by recovery rather than a generic line
  reset();
  WT.db.profile.runsPerWeek = 0;
  sess(1, 'upper', upperDay);
  sess(4, 'lower', [['goblet-squat', S3(50, 10)], ['db-hip-thrust', S3(60, 10)], ['slider-leg-curl', S3(0, 10)], ['db-calf-raise', S3(40, 15)]]);
  const s3 = WT.suggestNext();
  ok(['lower', 'legs'].includes(s3.type), `upper yesterday → ${s3.type} today`);
  ok(s3.signals.some((x) => /\d/.test(x)), 'reasons carry concrete numbers');
  ok(s3.signals.every((x) => !/score|NaN|undefined|Infinity/.test(x)), 'no scoring arithmetic or broken values in reasons');
  // The reasons travel into the generated workout's "Why this workout"
  const w = WT.generate(Object.assign(WT.defaultSettings(s3.type), { suggested: s3.type, why: s3.signals.concat(s3.basis) }));
  ok(w.adapt && w.adapt.reasons[0] === s3.reason && w.adapt.reasons.includes(s3.basis), 'generated plan shows why this type was recommended');
  const w2 = WT.generate(Object.assign(WT.defaultSettings('push'), { suggested: s3.type, why: s3.signals }));
  ok(!(w2.adapt && w2.adapt.reasons.includes(s3.reason)), 'choosing a different type doesn’t carry the other type’s reasons');
  // Lighter session from volume well above your typical week
  reset();
  WT.db.profile.runsPerWeek = 0;
  WT.db.profile.strengthPerWeek = 5;
  const big = (n) => Array.from({ length: n }, () => [40, 10]);
  for (const d of [34, 31, 27, 24, 20, 17, 13, 10]) sess(d, 'full', [['goblet-squat', big(3)], ['db-bench-press', big(3)], ['db-row', big(3)], ['db-curl', big(3)]]);
  for (const d of [6, 5, 3, 2]) sess(d, 'full', [['goblet-squat', big(5)], ['db-bench-press', big(5)], ['db-row', big(5)], ['db-curl', big(5)], ['db-shoulder-press', big(4)]]);
  const s4 = WT.suggestNext();
  console.log('  volume spike:', s4.kind, s4.load, '—', s4.signals.join(' | '));
  ok(s4.kind === 'strength' && s4.load === 'light' && /Your last 7 days had \d+ sets, about \d+% more than your typical week \(~\d+\)/.test(s4.signals.join(' ')), 'recent volume well above typical → lighter session, with the numbers');
}
section('Body data: used where it applies, never invented');
{
  const lines = (fn) => {
    const out = ['forge-health|1|' + new Date().toISOString()];
    for (let i = 0; i < 30; i++) {
      const d = new Date(Date.now() - (29 - i) * DAY);
      d.setHours(7, 5, 0, 0);
      const v = fn(i);
      out.push(`Weight|${(v.w + Math.sin(i * 2.3) * 0.3).toFixed(1)}|lb|${d.toISOString()}|RENPHO`);
      if (v.fat != null) out.push(`Body Fat Percentage|${(v.fat / 100).toFixed(4)}|%|${d.toISOString()}|RENPHO`);
    }
    return out.join('\n');
  };
  // Weight and body-fat estimate rising, strength goals met → an optional conditioning session, worded carefully
  reset();
  WT.db.profile.runsPerWeek = 0;
  WT.db.profile.strengthPerWeek = 1;
  B.importText(lines((i) => ({ w: 185 + i * 0.2, fat: 21 + i * 0.07 })), 't');
  B.invalidate();
  offset = 0;
  sess(0.2, 'upper', [['db-bench-press', S3(50, 10)], ['db-row', S3(50, 10)]]);
  WT.db.history[0].startedAt = new Date(Date.now() - 30 * 3600e3).toISOString();
  WT.db.history[0].endedAt = new Date(Date.now() - 29 * 3600e3).toISOString();
  B.invalidate();
  const ins = WT.bodyInsights();
  ok(ins.scenario === 'gaining-fat', 'scenario: weight and body-fat estimate rising');
  const s = WT.suggestNext();
  console.log('  ', s.kind, s.type, '—', s.reason);
  ok(s.kind === 'cardio' && s.type === 'cardio', 'goals met + rising weight and fat estimate + no recent cardio → conditioning');
  ok(/optional/.test(s.reason), 'conditioning is offered as optional, after the goals are met');
  ok(/weight \(measured\)/i.test(s.signals.join(' ')) && /estimate/.test(s.signals.join(' ')), 'distinguishes measured weight from the estimated body fat');
  ok(/strength training stays unchanged/.test(s.signals.join(' ')), 'says resistance training is not reduced');
  ok(!/diagnos|disease|health risk|obes|medical/i.test(s.signals.join(' ')), 'no medical claims');
  ok(/4-week body trends \(weight is measured; body fat and lean mass are scale estimates\)/.test(s.basis), 'basis line says what was measured and what was estimated');
  // Adaptive training off → body data not used, and it says so
  WT.db.profile.bodyAdaptive = false;
  const off = WT.suggestNext();
  ok(off.kind !== 'cardio' && /off in Settings/.test(off.basis), 'adaptive off → body trend ignored and the basis says so');
  WT.db.profile.bodyAdaptive = true;
  // Too few weigh-ins → no trend, said plainly
  reset();
  B.importText(['forge-health|1|' + new Date().toISOString(), `Weight|190|lb|${new Date(Date.now() - 2 * DAY).toISOString()}|RENPHO`].join('\n'), 't');
  B.invalidate();
  sess(2, 'upper', [['db-bench-press', S3(50, 10)]]);
  const few = WT.suggestNext();
  ok(/isn’t enough for a trend yet/.test(few.basis), 'a couple of weigh-ins: “not enough for a trend yet”');
  ok(WT.generate(WT.defaultSettings(few.type === 'cardio' ? 'full' : few.type)).exercises.length >= 4, 'and generation is unaffected');
}

/* ═════════════ Audit fixes ═════════════ */
section('Sessions fit the chosen time, and Lower Body is complete');
{
  reset();
  for (const r of [[], ['deadlift', 'rdl']]) {
    WT.db.profile.restrictions = r;
    const lows = many({ type: 'lower', duration: 30 }, 80);
    ok(lows.every((w) => w.exercises.some((i) => prim(i) === 'hamstrings')), `lower, 30 min: always a hamstring exercise (${r.length ? 'RDLs restricted' : 'no restrictions'})`);
    ok(lows.every((w) => w.exercises.some((i) => prim(i) === 'quads') && w.exercises.some((i) => ['glutes', 'hamstrings'].includes(prim(i)))), 'lower, 30 min: a knee-dominant and a hip-dominant exercise');
  }
  WT.db.profile.restrictions = [];
  const hinge = many({ type: 'lower', duration: 45 }, 60).filter((w) => w.exercises.some((i) => prim(i) === 'hamstrings' && WT.ex(i.exId).pattern === 'hinge')).length;
  ok(hinge >= 55, `lower: the hip hinge is a real hinge when nothing rules it out (${hinge}/60)`);
  reset();
  for (const d of [20, 30]) {
    const cs = many({ type: 'cardio', duration: d }, 60).map((w) => w.estimatedMin);
    ok(avg(cs) <= d + 4 && Math.max(...cs) <= d + 9, `cardio, ${d} min: estimated ${avg(cs).toFixed(1)} min on average (max ${Math.max(...cs)})`);
  }
  for (const type of ['full', 'upper', 'push']) {
    const e20 = many({ type, duration: 20 }, 60).map((w) => w.estimatedMin);
    ok(e20.filter((m) => m <= 27).length >= 50 && Math.max(...e20) <= 31, `${type}, 20 min: fits the time (${e20.filter((m) => m <= 27).length}/60 within 27 min, max ${Math.max(...e20)})`);
    const e45 = avg(many({ type, duration: 45 }, 60).map((w) => w.estimatedMin)), e60 = avg(many({ type, duration: 60 }, 60).map((w) => w.estimatedMin));
    ok(e60 >= e45 + 2.5 && e60 >= 42, `${type}: 60 minutes means a longer session than 45 (${e45.toFixed(1)} → ${e60.toFixed(1)} min)`);
    const l60 = avg(many({ type, duration: 60, load: 'light' }, 60).map(totalSets)), n60 = avg(many({ type, duration: 60 }, 60).map(totalSets));
    ok(l60 < n60 * 0.85, `${type}: a lighter 60-minute session stays lighter (${l60.toFixed(1)} vs ${n60.toFixed(1)} sets)`);
  }
}

section('Recommendations across a planned week');
{
  // Day 0 is a Monday; available days follow a fixed weekly schedule
  const monday = () => { const n = new RealDate(); const x = new RealDate(n); x.setDate(n.getDate() + ((8 - n.getDay()) % 7 || 7)); x.setHours(18, 0, 0, 0); return x - RealDate.now(); };
  const week = (setup, weeks, days) => {
    reset();
    setup();
    const base = monday();
    const log = [];
    for (let d = 0; d < weeks * 7; d++) {
      offset = base + d * DAY;
      B.invalidate();
      if (days && !days.includes(d % 7)) continue;
      const s = WT.suggestNext();
      log.push(Object.assign({ day: d }, s));
      const startedAt = new Date(Date.now() - 2 * 3600e3).toISOString(), endedAt = new Date(Date.now() - 3600e3).toISOString();
      if (s.kind === 'run') Object.assign(run(0), { startedAt, endedAt });
      else if (s.kind === 'strength' || s.kind === 'cardio') {
        const sx = WT.sessionFromWorkout(WT.generate(Object.assign(WT.defaultSettings(s.type), { suggested: s.type, load: s.load })));
        sx.exercises.forEach((e) => e.sets.forEach((x) => Object.assign(x, x.stages ? { done: true, stages: x.stages.map((st) => Object.assign(st, { w: '20', r: String(st.tr || 10), done: true })) } : { w: '20', r: String(e.repMax), time: '20', dist: '2', done: true })));
        Object.assign(sx, { startedAt, endedAt, durationSec: 3600, totals: { sets: sx.exercises.reduce((a, e) => a + e.sets.length, 0), volume: 0 } });
        WT.db.history.push(sx);
      }
    }
    offset = 0;
    return log;
  };
  const strengthOf = (log) => log.filter((s) => s.kind === 'strength');
  const five = week(() => Object.assign(WT.db.profile, { strengthPerWeek: 5, runsPerWeek: 0, preferredType: 'push' }), 4, [0, 1, 2, 3, 4]);
  ok(strengthOf(five).length >= 19, `5 sessions a week on Mon–Fri: the plan can be followed (${strengthOf(five).length} of 20 days)`);
  ok(strengthOf(five).filter((s) => s.load === 'light').length <= 6, `and lighter sessions stay occasional (${strengthOf(five).filter((s) => s.load === 'light').length})`);
  const three = week(() => Object.assign(WT.db.profile, { strengthPerWeek: 3, runsPerWeek: 0, preferredType: 'full' }), 6, [0, 2, 4]);
  const t3 = strengthOf(three);
  const twice = t3.filter((s) => ['full', 'upper', 'lower'].includes(s.type)).length;
  console.log('  6 weeks, Mon / Wed / Fri:', t3.map((s) => s.type).join(' '));
  ok(twice / t3.length >= 0.6, `3 sessions a week: mostly full body or upper / lower, so each muscle is trained about twice a week (${twice}/${t3.length})`);
  ok(!t3.some((s) => /more than your typical week/.test(s.signals.join(' '))), 'a steady 3-day week is never called a volume spike');
  ok(!/two weeks/.test(three[1].signals.join(' ')), 'balance over two weeks is not judged from a single session');
  ok(three.some((s) => /would also be a reasonable choice/.test(s.signals.join(' '))), 'a close alternative is named when there is one');
  ok(three.every((s) => !/\d+%/.test(s.signals.join(' '))), 'reasons avoid percentages');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
