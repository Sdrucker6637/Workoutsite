/* Type-aware progression & exercise history: node tests/progression-types.test.js
 * Different set types (heavy / regular / burnout / standard / drop / build-up), techniques (slow negatives,
 * tempo, partials, rest-pause) and legacy logs without a set type must never be compared as if they were the
 * same kind of set. See docs/ENHANCEMENT_CONTRACT.md. Uses mock histories only. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'foods.js', 'fooddb.js', 'products.js', 'restaurants.js', 'estimate.js', 'brands.js', 'nutrition.js', 'lookup.js', 'feedback.js', 'engine.js', 'health.js', 'biometrics.js', 'analytics.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
const ago = (d, h = 17) => { const x = new Date(Date.now() - d * 864e5); x.setHours(h, 0, 0, 0); return x.toISOString(); };
const reset = () => { WT.resetAll(); WT.db.profile.unit = 'lb'; if (WT.health && WT.health.invalidate) WT.health.invalidate(); };
/** Log a finished session. items: [{ exId, intensity?, technique?, variation?, repMin?, repMax?, effort?, sets: [[w, r, extra?] | stagedSet] }] */
function sess(daysAgo, items, id) {
  const s = { id: id || WT.uid(), type: 'custom', title: 'T', startedAt: ago(daysAgo, 16), endedAt: ago(daysAgo, 17), durationSec: 3600, prs: [], totals: { sets: 0, volume: 0 },
    exercises: items.map((it) => {
      const e = { uid: WT.uid(), exId: it.exId, name: WT.ex(it.exId).name, targetSets: it.sets.length, repMin: it.repMin || 8, repMax: it.repMax || 12,
        sets: it.sets.map((x) => (Array.isArray(x) ? Object.assign({ w: String(x[0]), r: String(x[1]), done: true }, x[2] || {}) : x)) };
      if (it.intensity !== undefined) e.intensity = it.intensity;
      if (it.technique) e.technique = it.technique;
      if (it.variation) e.variation = it.variation;
      if (it.effort) e.effort = it.effort;
      return e;
    }) };
  WT.db.history.push(s);
  return s;
}
const S3 = (w, r) => [[w, r], [w, r], [w, r]];
const plan = (intensity, extra) => Object.assign({ repMin: intensity === 'heavy' ? 5 : intensity === 'burnout' ? 15 : 8, repMax: intensity === 'heavy' ? 8 : intensity === 'burnout' ? 20 : 12, sets: 3, intensity, variation: null, technique: null }, extra || {});
const notRegression = (r) => r.action !== 'decrease' && r.action !== 'increase';

WT.load();

/* ═════════ Comparison keys ═════════ */
section('compareKey / comparability');
{
  const C = WT.comparability;
  const it = (intensity, technique, variation) => ({ exId: 'db-bench-press', intensity, technique, variation: variation || null });
  ok(C(it('heavy'), it('heavy')) === 'direct', 'heavy ↔ heavy → direct');
  ok(C(it('heavy'), it('regular')) === 'contextual', 'heavy ↔ regular → contextual');
  ok(C(it('regular'), it('burnout')) === 'contextual', 'regular ↔ burnout → contextual');
  ok(C(it('standard'), it('regular')) === 'contextual', 'standard is its own type (standard ↔ regular → contextual)');
  ok(C(it('regular', { id: 'slow-neg', params: { ecc: 4 } }), it('regular')) === 'flag', 'regular slow negatives ↔ regular normal reps → flag');
  ok(C(it('regular', { id: 'slow-neg', params: { ecc: 4 } }), it('regular', { id: 'slow-neg' })) === 'direct', 'default params = explicit default params (same signature) → direct');
  ok(C(it('regular', { id: 'tempo', params: { tempo: '3-1-1-0' } }), it('regular', { id: 'tempo', params: { tempo: '4-0-1-0' } })) === 'flag', 'tempo 3-1-1-0 ↔ 4-0-1-0 → flag');
  ok(C(it('regular', { id: 'pause', params: { pause: 2, at: 'bottom' } }), it('regular', { id: 'pause', params: { pause: 3, at: 'bottom' } })) === 'flag', 'pause 2 s ↔ 3 s → flag');
  ok(C(it(undefined), it('regular')) === 'contextual' && C(it(undefined), it(undefined)) === 'contextual', 'legacy (no set type) → contextual, even with another legacy log');
  ok(C(it('banana'), it('regular')) === 'contextual', 'an unknown set type is legacy, never guessed');
  ok(C(it('regular', null, 'knee'), it('regular')) === 'contextual', 'a different variation → contextual');
  ok(C(it('heavy', { id: 'slow-neg' }), it('regular')) === 'contextual', 'different type and technique → contextual (type wins)');
  // per-set override
  const item = it('regular', { id: 'slow-neg', params: { ecc: 4 } });
  ok(WT.compareKey(item, { w: '40', r: '10', tech: { id: 'none' } }) === WT.compareKey(it('regular')), "set.tech { id: 'none' } → the set is compared as normal reps");
  ok(WT.compareKey(item, { w: '40', r: '10' }) === WT.compareKey(item), 'a set without override inherits the item technique');
  ok(C(WT.compareKey(it('heavy')), WT.compareKey(it('heavy'))) === 'direct', 'comparability accepts key strings');
  ok(WT.compareLabel(WT.compareKey(it('regular', { id: 'slow-neg', params: { ecc: 4 } }))) === 'Regular · Slow negatives · 4 s down', 'compareLabel: type · technique');
  ok(WT.compareLabel(WT.compareKey(it(undefined))) === 'Earlier log (no set type)', 'compareLabel for legacy');
}

/* ═════════ History entries ═════════ */
section('History entries carry set type & technique (additive)');
{
  reset();
  sess(6, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(60, 6) }]);
  sess(4, [{ exId: 'db-bench-press', intensity: 'regular', technique: { id: 'slow-neg', params: { ecc: 4 } }, sets: [[40, 10], [40, 9, { tech: { id: 'none' } }], [40, 8, { mini: [{ r: 3 }, { r: 2, w: '35' }] }]] }]);
  sess(2, [{ exId: 'db-bench-press', sets: S3(45, 10) }]); // legacy: no intensity
  const h = WT.exerciseHistory('db-bench-press');
  ok(h.length === 3 && h.map((x) => x.setType).join() === 'heavy,regular,legacy', 'setType per entry: heavy, regular, legacy');
  ok(h[2].intensity === undefined && h[2].setType === 'legacy', 'legacy keeps intensity undefined (nothing invented) and is classified legacy');
  ok(h[1].technique && h[1].technique.id === 'slow-neg' && h[0].technique === null, 'entry technique: item-level or null');
  ok(h[1].sets[0].tech.id === 'slow-neg' && h[1].sets[1].tech === null && h[0].sets[0].tech === null, 'per-set effective tech (override { id: none } → null)');
  // Set 3 carries mini-sets while its technique (slow negatives) has none: kept in the log, not counted
  ok(!h[1].sets[2].mini && h[1].metrics.totalReps === 27, 'mini-sets under a technique without mini-sets are not carried or counted');
  {
    const saved = WT.db.history.slice();
    sess(3, [{ exId: 'cable-fly', intensity: 'regular', technique: { id: 'rest-pause', params: { mini: 2, rest: 15 } }, sets: [[40, 10], [40, 9], [40, 8, { mini: [{ r: 3 }, { r: 2, w: '35' }] }]] }]);
    const hr = WT.exerciseHistory('cable-fly');
    const e = hr[hr.length - 1];
    ok(e.sets[2].mini && e.sets[2].mini.length === 2 && e.sets[2].mini[0].w === 40 && e.sets[2].mini[1].w === 35, 'rest-pause: mini-sets carried on the flat set (weight defaults to the main weight)');
    ok(e.sets.length === 3 && e.metrics.bestReps === 10 && e.metrics.totalReps === 27 + 5, 'mini-sets are not separate sets, never best reps; their reps count toward total reps (work done)');
    WT.db.history = saved;
  }
  ok(['date', 'sessionId', 'sets', 'groups', 'kind', 'intensity', 'variation', 'repMin', 'repMax', 'targetSets', 'effort', 'metrics'].every((k) => k in h[0]), 'existing entry fields kept');
  ok(WT.exerciseHistory('db-bench-press', null, 'straight').length === 3, "kind 'straight' still returns every plain-set entry (heavy, regular and legacy)");
  const sp = WT.splitHistory(h, { exId: 'x', intensity: 'regular', technique: { id: 'slow-neg', params: { ecc: 4 } } }, 'db-bench-press');
  ok(sp.direct.length === 1 && sp.direct[0].sets.length === 2, 'split: the slow-negative sets of the regular entry are direct');
  ok(sp.flag.length === 1 && sp.flag[0].sets.length === 1 && sp.flag[0].sets[0].r === 9, 'split: the normal-reps set of that entry is flagged');
  ok(sp.other.length === 1 && sp.other[0].setType === 'heavy' && sp.legacy.length === 1, 'split: heavy → other, legacy → legacy');
  ok(WT.exerciseHistory('db-bench-press')[1].sets.length === 3, 'narrowing never alters the history itself');
}

/* ═════════ Recommendations ═════════ */
section('Recommendations compare like with like');
{
  reset();
  // Missing history
  let r = WT.recommend('db-bench-press', plan('regular'));
  ok(r.action === 'new' && r.weight == null, 'no history → new, no weight');
  // Multiple sets, mixed types: heavy is heavier but must not drive the regular recommendation
  sess(9, [{ exId: 'db-bench-press', intensity: 'regular', sets: S3(45, 12) }]);
  sess(5, [{ exId: 'db-bench-press', intensity: 'regular', sets: S3(45, 12) }]);
  sess(2, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(60, 6) }]);
  r = WT.recommend('db-bench-press', plan('regular'));
  ok(r.comparability === 'direct' && r.basis.sets.every((x) => x.w === 45), 'regular plan uses the regular history as its basis (not the newer heavy session)');
  ok(r.action === 'increase' && r.weight === 50, 'regular at the top twice → +5 from 45 (not from 60): ' + r.headline);
  r = WT.recommend('db-bench-press', plan('heavy'));
  ok(r.comparability === 'direct' && r.basis.sets.every((x) => x.w === 60) && r.weight >= 60, 'heavy plan uses the heavy session: ' + r.headline);
  // Only another set type logged → labelled estimate, never an increase / decrease
  r = WT.recommend('db-bench-press', plan('burnout'));
  ok(r.action === 'new' && r.estimate && r.comparability === 'contextual', 'burnout with only heavy/regular logs → contextual estimate');
  ok(r.weight > 0 && r.weight < 45 && /estimate/i.test(r.headline), 'estimate is lighter and labelled as an estimate: ' + r.headline);
  ok(r.reasons[0].includes('No burnout sets logged yet') && /different set type/.test(r.reasons[0]), 'reason says why: ' + r.reasons[0]);
  // Lower burnout weight later must not make the heavy recommendation a decrease
  sess(1, [{ exId: 'db-bench-press', intensity: 'burnout', repMin: 15, repMax: 20, sets: S3(25, 15) }]);
  r = WT.recommend('db-bench-press', plan('heavy'));
  ok(r.action !== 'decrease' && r.weight >= 60, 'a lighter burnout session never reads as a heavy regression');
  r = WT.recommend('db-bench-press', plan('regular'));
  ok(r.weight >= 45 && r.action !== 'decrease', 'nor as a regular regression');
  // The old e1RM "different rep target" path, now across types: estimate only
  reset();
  sess(3, [{ exId: 'goblet-squat', intensity: 'regular', sets: S3(50, 12) }]);
  r = WT.recommend('goblet-squat', plan('heavy'));
  ok(r.action === 'new' && r.estimate && r.weight >= 55, 'regular → heavy: e1RM estimate (not an "increase"): ' + r.headline);
  // standard ↔ regular
  r = WT.recommend('goblet-squat', plan('standard'));
  ok(r.comparability === 'contextual' && notRegression(r), 'standard plan with only regular logs → contextual');
}

section('Techniques: different execution is flagged, never progressed');
{
  reset();
  sess(6, [{ exId: 'db-curl', intensity: 'regular', technique: { id: 'slow-neg', params: { ecc: 4 } }, sets: S3(25, 12) }]);
  sess(3, [{ exId: 'db-curl', intensity: 'regular', technique: { id: 'slow-neg', params: { ecc: 4 } }, sets: S3(25, 12) }]);
  let r = WT.recommend('db-curl', plan('regular'));
  ok(r.comparability === 'flag' && r.action === 'hold' && r.weight === 25, 'normal reps after slow-negative sessions → flagged starting point, no increase: ' + r.headline);
  ok(r.reasons[0].includes('Slow negatives') && r.reasons[0].includes('normal reps'), 'reason names both methods: ' + r.reasons[0]);
  r = WT.recommend('db-curl', plan('regular', { technique: { id: 'slow-neg', params: { ecc: 4 } } }));
  ok(r.comparability === 'direct' && r.action === 'increase', 'same technique & params → direct progression (top twice → increase)');
  r = WT.recommend('db-curl', plan('regular', { technique: { id: 'slow-neg', params: { ecc: 3 } } }));
  ok(r.comparability === 'flag' && notRegression(r), 'same technique, different parameter (3 s vs 4 s) → flagged');
  reset();
  sess(3, [{ exId: 'db-curl', intensity: 'regular', technique: { id: 'tempo', params: { tempo: '3-1-1-0' } }, sets: S3(25, 10) }]);
  r = WT.recommend('db-curl', plan('regular', { technique: { id: 'tempo', params: { tempo: '4-0-1-0' } } }));
  ok(r.comparability === 'flag' && notRegression(r), 'tempo 3-1-1-0 → 4-0-1-0 flagged: ' + r.headline);
  // Partials → full range: the partial weight is not carried over
  reset();
  sess(3, [{ exId: 'db-curl', intensity: 'regular', technique: { id: 'partial', params: { rom: 'lengthened' } }, sets: S3(35, 10) }]);
  r = WT.recommend('db-curl', plan('regular'));
  ok(r.comparability === 'flag' && r.weight == null && r.action === 'new', 'after partials, full-range sets get no carried-over weight');
}

section('Legacy history (no set type)');
{
  reset();
  sess(8, [{ exId: 'cable-fly', sets: S3(30, 12) }]);
  sess(4, [{ exId: 'cable-fly', sets: [[30, 10], [30, 10], [30, 9]] }]);
  const before = JSON.stringify(WT.db.history);
  const h = WT.exerciseHistory('cable-fly');
  ok(h.length === 2 && h.every((x) => x.setType === 'legacy'), 'legacy entries stay available and classified legacy');
  const r = WT.recommend('cable-fly', plan('regular'));
  ok(r.comparability === 'contextual' && r.weight === 30, 'legacy-only history still guides the weight, marked contextual: ' + r.headline);
  ok(r.reasons.some((x) => /before set types were recorded/.test(x)), 'the reason says the logs had no set type');
  const pr = WT.personalRecords('cable-fly');
  ok(pr.byType.legacy && pr.byType.legacy.count === 2 && !pr.byType.regular, 'PRs: legacy bucket, nothing invented');
  ok(JSON.stringify(WT.db.history) === before, 'nothing written back into stored history');
  // Typed session after legacy: typed is preferred when it matches
  sess(1, [{ exId: 'cable-fly', intensity: 'regular', sets: S3(35, 10) }]);
  const r2 = WT.recommend('cable-fly', plan('regular'));
  ok(r2.comparability === 'direct' && r2.basis.sets[0].w === 35, 'once a typed session exists it is the basis');
}

section('Staged sets are unaffected');
{
  reset();
  const drop = (w) => ({ type: 'drop', done: true, stages: [{ w: String(w), r: '10', tr: 10, done: true }, { w: String(w - 10), r: '10', tr: 10, done: true }, { w: String(w - 20), r: '20', tr: 12, done: true }] });
  sess(5, [{ exId: 'cable-curl', intensity: 'drop', sets: [drop(50), drop(50)] }]);
  sess(3, [{ exId: 'cable-curl', intensity: 'regular', sets: S3(40, 12) }]);
  const d = WT.exerciseHistory('cable-curl', null, 'drop');
  ok(d.length === 1 && d[0].groups.length === 2 && d[0].sets.every((x) => x.tech === null), 'drop history: groups intact, stages carry no technique');
  const r = WT.recommend('cable-curl', { repMin: 8, repMax: 12, sets: 2, intensity: 'drop', stages: 3 });
  ok(r.kind === 'drop' && r.stages[0].w === 50, 'drop recommendation still from the last drop set, stage by stage: ' + r.headline);
  const rr = WT.recommend('cable-curl', plan('regular'));
  ok(rr.comparability === 'direct' && rr.basis.sets.every((x) => x.w === 40), 'regular plan ignores drop stages');
  const pr = WT.personalRecords('cable-curl');
  ok(pr.reps.r === 12, 'drop-set stage reps (20) are not a rep record');
  ok(pr.byType.drop.heaviest.w === 50 && pr.byType.regular.heaviest.w === 40, 'per-type heaviest: drop 50, regular 40');
  ok(pr.e1rm.w === 50 && pr.e1rm.r === 10, 'e1RM from the fresh first stage, not pre-fatigued later stages');
}

/* ═════════ Personal records ═════════ */
section('PRs per type; no bogus records from partials or rest-pause');
{
  reset();
  sess(10, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(60, 5) }]);
  sess(7, [{ exId: 'db-bench-press', intensity: 'regular', sets: [[45, 12], [45, 10, { mini: [{ r: 4 }, { r: 3 }] }], [80, 8, { tech: { id: 'partial', params: { rom: 'top' } } }]] }]);
  const pr = WT.personalRecords('db-bench-press');
  ok(pr.heaviest.w === 60 && pr.heaviest.type === 'heavy', 'overall heaviest 60 (heavy); the 80-lb partial is not a record');
  ok(pr.partial && pr.partial.w === 80, 'the partial is kept separately (pr.partial)');
  ok(pr.e1rm.w !== 80, 'e1RM never from partial reps');
  ok(pr.reps.r === 12, 'rest-pause total (10 + 4 + 3) is not a rep record');
  ok(pr.byType.heavy.heaviest.w === 60 && pr.byType.regular.heaviest.w === 45, 'per-type: best heavy 60, best regular 45');
  ok(pr.count === 2 && pr.last && 'volume' in pr, 'backward-compatible shape (count, last, volume)');

  // Finish: partial heavier than everything → no PR
  let s = WT.sessionFromWorkout({ type: 'push', title: 'Push', exercises: [Object.assign({ exId: 'db-bench-press' }, WT.prescribe(WT.ex('db-bench-press'), 'regular'))] });
  s.exercises[0].sets.forEach((x) => Object.assign(x, { w: 90, r: 6, done: true, tech: { id: 'partial', params: { rom: 'top' } } }));
  WT.finishSession(s);
  ok(s.prs.length === 0, 'partial-range sets at a new weight → no PR ' + JSON.stringify(s.prs));
  // Finish: regular 50 × 10 beats the regular best (45) but not the heavy 60 → per-type PR
  s = WT.sessionFromWorkout({ type: 'push', title: 'Push', exercises: [Object.assign({ exId: 'db-bench-press' }, WT.prescribe(WT.ex('db-bench-press'), 'regular'))] });
  s.exercises[0].sets.forEach((x) => Object.assign(x, { w: 50, r: 10, done: true }));
  WT.finishSession(s);
  ok(s.prs.length === 1 && s.prs[0].kind === 'Heaviest regular set' && s.prs[0].type === 'regular', 'regular best beaten → "Heaviest regular set" ' + JSON.stringify(s.prs));
  WT.db.history.push(s);
  // Finish: heavy 65 → overall PR (no duplicate per-type PR)
  s = WT.sessionFromWorkout({ type: 'push', title: 'Push', exercises: [Object.assign({ exId: 'db-bench-press' }, WT.prescribe(WT.ex('db-bench-press'), 'heavy'))] });
  s.exercises[0].sets.forEach((x) => Object.assign(x, { w: 65, r: 5, done: true }));
  WT.finishSession(s);
  ok(s.prs.length === 1 && s.prs[0].kind === 'Heaviest weight', 'overall heaviest → one "Heaviest weight" PR');

  // Bodyweight rest-pause: main set short of the best, mini-sets push the total past it → no rep PR
  reset();
  sess(5, [{ exId: 'pushup', intensity: 'regular', repMin: 10, repMax: 20, sets: S3(0, 20) }]);
  s = WT.sessionFromWorkout({ type: 'push', title: 'Push', exercises: [Object.assign({ exId: 'pushup' }, WT.prescribe(WT.ex('pushup'), 'regular'))] });
  s.exercises[0].sets.forEach((x) => Object.assign(x, { w: 0, r: 18, done: true, mini: [{ r: 6, done: true }, { r: 5, done: true }] }));
  WT.finishSession(s);
  ok(!s.prs.some((p) => /reps/i.test(p.kind)), 'rest-pause total reps never a "Most reps" PR ' + JSON.stringify(s.prs));
  // Bodyweight burnout reps after regular: per-type baseline (first burnout) → no PR at all
  s = WT.sessionFromWorkout({ type: 'push', title: 'Push', exercises: [Object.assign({ exId: 'pushup' }, WT.prescribe(WT.ex('pushup'), 'burnout'))] });
  s.exercises[0].sets.forEach((x) => Object.assign(x, { w: 0, r: 19, done: true }));
  WT.finishSession(s);
  ok(s.prs.length === 0, 'first burnout session is a baseline, not a PR');
  // Legacy item gets no per-type PR
  reset();
  sess(5, [{ exId: 'db-row', sets: S3(50, 10) }]);
  sess(3, [{ exId: 'db-row', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(70, 6) }]);
  s = { id: 'legacy-finish', type: 'pull', title: 'Pull', startedAt: ago(0), exercises: [{ uid: 'q', exId: 'db-row', targetSets: 3, repMin: 8, repMax: 12, sets: S3(55, 10).map(([w, r]) => ({ w: String(w), r: String(r), done: true })) }] };
  WT.finishSession(s);
  ok(s.prs.length === 0, 'an item without a set type never gets a per-type PR (and 55 < 70 overall)');
}

/* ═════════ Strength trend / regression labels ═════════ */
section('No regression label across types');
{
  reset();
  sess(12, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(60, 6) }]);
  sess(9, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(60, 6) }]);
  sess(6, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(60, 7) }]);
  sess(3, [{ exId: 'db-bench-press', intensity: 'burnout', repMin: 15, repMax: 20, sets: S3(30, 15) }]);
  sess(1, [{ exId: 'db-bench-press', intensity: 'burnout', repMin: 15, repMax: 20, sets: S3(25, 16) }]);
  ok(WT.progressTrend('db-bench-press') !== 'down', 'progressTrend: lighter burnout sessions after heavy → not "down" (' + WT.progressTrend('db-bench-press') + ')');
  const r = { start: new Date(Date.now() - 30 * 864e5), end: new Date(Date.now() + 864e5), days: 30 };
  const sum = WT.strengthSummary(r);
  const row = sum.list.find((x) => x.ex.id === 'db-bench-press');
  ok(row && row.type === 'heavy' && row.pct >= 0, 'strengthSummary measures the heavy series (' + (row && row.label) + ' ' + (row && row.pct.toFixed(1)) + '%)');
  ok(!sum.down.some((x) => x.ex.id === 'db-bench-press'), 'not counted as declining');
  // Same-type decline is still reported
  reset();
  [12, 9, 6, 3].forEach((d, i) => sess(d, [{ exId: 'db-bench-press', intensity: 'regular', sets: S3(50 - i * 5, 10) }]));
  ok(WT.progressTrend('db-bench-press') === 'down', 'a real decline within one set type is still "down"');
  const sum2 = WT.strengthSummary(r);
  ok(sum2.down.some((x) => x.ex.id === 'db-bench-press'), 'and counted as declining');
  // Legacy-only decline is contextual: shown, never counted as a regression
  reset();
  [12, 9, 6, 3].forEach((d, i) => sess(d, [{ exId: 'db-bench-press', sets: S3(50 - i * 5, 10) }]));
  ok(WT.progressTrend('db-bench-press') !== 'down', 'legacy-only decline → not "down"');
  const sum3 = WT.strengthSummary(r);
  const row3 = sum3.list.find((x) => x.ex.id === 'db-bench-press');
  ok(row3 && row3.contextual && !sum3.down.length && sum3.counted === 0, 'legacy row listed as contextual, not declining');
  // Health strength signal (B.strength): heavy before, lower-e1RM regular recently → not a decline
  reset();
  [50, 44, 38, 30].forEach((d) => sess(d, [{ exId: 'db-bench-press', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(70, 5) }, { exId: 'db-row', intensity: 'heavy', repMin: 5, repMax: 8, sets: S3(80, 5) }]));
  [15, 10, 5, 2].forEach((d) => sess(d, [{ exId: 'db-bench-press', intensity: 'regular', sets: S3(50, 10) }, { exId: 'db-row', intensity: 'regular', sets: S3(55, 10) }]));
  WT.health.invalidate();
  const st = WT.health.strength();
  ok(!st.lifts.some((l) => l.dir === 'down') && st.status !== 'declining', 'B.strength: heavy → regular is not "declining" (' + st.status + ', ' + st.lifts.map((l) => l.id + ':' + l.dir).join(' ') + ')');
}

/* ═════════ Storage: byte-identical after load / migrate ═════════ */
section('Old data loads byte-identical');
{
  const doc = {
    version: 8,
    profile: Object.assign(WT.defaultProfile(), { name: 'Old', unit: 'lb' }),
    customExercises: [], overrides: {}, active: null, draft: null,
    history: [
      { id: 'o1', type: 'push', title: 'Push', startedAt: ago(20, 16), endedAt: ago(20, 17), durationSec: 3600, totals: { sets: 3, volume: 1200 }, prs: [], exercises: [
        { uid: 'u1', exId: 'db-bench-press', name: 'Dumbbell Bench Press', targetSets: 3, repMin: 8, repMax: 12, sets: [{ w: '40', r: '10', done: true }, { w: '40', r: '10', done: true }, { w: '40', r: '9', done: true }] },
        { uid: 'u2', exId: 'pushup', name: 'Push-up', intensity: 'regular', targetSets: 2, repMin: 10, repMax: 20, sets: [{ w: '', r: '15', done: true }, { w: '', r: '14', done: true }] },
      ] },
      { id: 'o2', type: 'pull', title: 'Pull', startedAt: ago(10, 16), endedAt: ago(10, 17), durationSec: 3600, totals: { sets: 2, volume: 900 }, prs: [], exercises: [
        { uid: 'u3', exId: 'cable-curl', name: 'Cable Curl', intensity: 'drop', targetSets: 1, repMin: 8, repMax: 12, stageCount: 3, sets: [{ type: 'drop', done: true, stages: [{ w: '40', r: '10', tr: 10, done: true }, { w: '30', r: '10', tr: 10, done: true }] }] },
      ] },
    ],
  };
  for (const k of Object.keys(mem)) delete mem[k];
  const raw = JSON.stringify(doc);
  mem['wt.data.v1'] = raw;
  WT.load();
  const hist0 = JSON.stringify(doc.history);
  ok(JSON.stringify(WT.db.history) === hist0, 'history identical after load / migrate');
  WT.exerciseHistory('db-bench-press'); WT.personalRecords('db-bench-press'); WT.recommend('db-bench-press', plan('regular')); WT.recommend('cable-curl'); WT.progressTrend('db-bench-press');
  WT.strengthSummary({ start: new Date(Date.now() - 90 * 864e5), end: new Date(Date.now() + 864e5), days: 90 });
  ok(JSON.stringify(WT.db.history) === hist0, 'history identical after history / PR / recommendation / trend reads');
  WT.save(true); WT.flush && WT.flush();
  ok(JSON.stringify(JSON.parse(mem['wt.data.v1']).history) === hist0, 'history identical after save');
  WT.load();
  ok(JSON.stringify(WT.db.history) === hist0, 'history identical after reload');
  ok(WT.db.history[0].exercises[0].intensity === undefined, 'no invented set type written into the legacy item');
}

/* ═════════ Mini-sets: volume yes, records no (integration rule) ═════════ */
section('Mini-sets count as volume, never as records');
{
  reset();
  const rp = { id: 'rest-pause', params: { mini: 2, rest: 15 } };
  sess(3, [{ exId: 'cable-fly', intensity: 'regular', sets: [[40, 10]] }]);
  sess(1, [{ exId: 'cable-fly', intensity: 'regular', technique: rp, sets: [[40, 10, { mini: [{ r: '4', done: true }, { r: '3', done: true }, { r: '0' }] }]] }]);
  const set = WT.db.history[1].exercises[0].sets[0];
  ok(WT.setVolume(set) === 40 * (10 + 4 + 3), 'set volume includes performed minis at the set weight (' + WT.setVolume(set) + ')');
  ok(WT.setVolume({ w: '40', r: '10', done: false, mini: [{ r: '5' }] }) === 0, 'an unfinished set adds no mini volume');
  const h = WT.exerciseHistory('cable-fly');
  ok(h[1].metrics.volume === 680 && h[1].metrics.totalReps === 17, 'history metrics: volume and total reps include minis');
  ok(h[1].metrics.bestReps === 10 && Math.abs(h[1].metrics.e1rm - WT.e1rm(40, 10)) < 1e-9, 'best reps and e1RM come from the main set only');
  const pr = WT.personalRecords('cable-fly');
  ok(pr.reps.r === 10, 'rep record ignores rest-pause mini reps (' + pr.reps.r + ')');
  ok(WT.setVolume({ w: '30', r: '8', done: true }) === 240, 'plain set volume unchanged');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
