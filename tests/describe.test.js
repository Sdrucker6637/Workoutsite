/* Workout descriptions (js/describe.js): node tests/describe.test.js
 * Generates many workouts of every type with a seeded random source and checks that each description is
 * present, short, built from the workout's own facts (muscles, set types, supersets, techniques), deterministic,
 * and never changes the workout. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'describe.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let fails = 0, passes = 0;
const ok = (c, msg) => {
  if (c) passes++;
  else {
    fails++;
    if (fails < 40) console.log('  FAIL:', msg);
  }
};
WT.load();

// Seeded random source so every run of this suite sees the same workouts
let seed = 1;
const realRandom = Math.random;
const seedRandom = (s) => {
  seed = s % 2147483647 || 1;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
};

const TECH_RE = { 'slow-neg': /slow negatives/i, pause: /pause reps/i, tempo: /tempo/i, partial: /partials?/i, 'rest-pause': /rest-pause/i, 'mech-drop': /mechanical drop/i };
const ANY_TECH = /slow negatives|pause reps|tempo|partials|rest-pause|mechanical drop/i;
const BAD = /undefined|NaN|\bnull\b|\[object|\$\{/;
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const sentences = (s) => s.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).filter(Boolean).length;
const isCondEx = (ex, type) => WT.trackType(ex) === 'cardio' || ex.category === 'cardio' || type === 'cardio';
const all = (d) => `${d.purpose} ${d.selection} ${d.focus}`;

function analyse(w) {
  const lifts = w.exercises.map((it) => ({ it, ex: WT.ex(it.exId) })).filter((x) => x.ex && !isCondEx(x.ex, w.type));
  const n = (x) => (Array.isArray(x.it.sets) ? x.it.sets.length : +x.it.sets || 1);
  const total = lifts.reduce((a, x) => a + n(x), 0);
  const heavy = lifts.filter((x) => x.it.intensity === 'heavy').reduce((a, x) => a + n(x), 0);
  const lowStd = lifts.some((x) => !['heavy', 'regular', 'burnout', 'drop', 'buildup'].includes(x.it.intensity) && WT.trackType(x.ex) !== 'time' && x.ex.unit !== 'sec' && +x.it.repMax <= 6);
  const prim = {};
  lifts.forEach((x) => x.ex.primary !== 'cardio' && (prim[x.ex.primary] = (prim[x.ex.primary] || 0) + n(x)));
  const top = Object.keys(prim).sort((a, b) => prim[b] - prim[a])[0];
  return { lifts, total, heavy, lowStd, top, burnout: lifts.some((x) => x.it.intensity === 'burnout'), ss: w.exercises.some((i) => i.superset) };
}

function checkOne(w, label, techId) {
  const before = JSON.stringify(w);
  const d = WT.describeWorkout(w);
  ok(JSON.stringify(w) === before, label + ': describeWorkout must not change the workout');
  ok(d && ['purpose', 'selection', 'focus'].every((k) => typeof d[k] === 'string' && d[k].trim().length > 10), label + ': all three parts present');
  if (!d) return null;
  const text = all(d);
  ok(!BAD.test(text + ' ' + (d.bio || '') + ' ' + (d.tags || []).join(' ')), label + ': no undefined/NaN/null in ' + text);
  ['purpose', 'selection', 'focus'].forEach((k) => ok(sentences(d[k]) <= 3, `${label}: ${k} ≤ 3 sentences (${sentences(d[k])}): ${d[k]}`));
  ok(words(text) <= 140, `${label}: concise (${words(text)} words)`);
  ok(words(text) >= 30, `${label}: substantive (${words(text)} words)`);
  ok(JSON.stringify(WT.describeWorkout(w)) === JSON.stringify(d), label + ': deterministic');
  ok(JSON.stringify(WT.describeWorkout(JSON.parse(before))) === JSON.stringify(d), label + ': same input (a copy) ⇒ same output');
  const a = analyse(w);
  // Main muscle group named in the purpose
  if (w.type === 'cardio') ok(/cardio|conditioning/i.test(d.purpose), label + ': cardio purpose');
  else if (a.top) {
    const g = WT.MUSCLES[a.top].group;
    const p = d.purpose.toLowerCase();
    ok(p.includes(WT.muscleName(a.top).toLowerCase()) || p.includes(WT.GROUPS[g].toLowerCase()) || (g === 'core' && /core|abs|obliques/.test(p)), `${label}: mentions main muscle ${a.top}: ${d.purpose}`);
  }
  // Strength wording iff heavy-dominant
  if (w.type !== 'cardio' && a.total && a.heavy / a.total >= 0.6) ok(/strength-oriented/.test(d.purpose), `${label}: heavy-dominant ⇒ strength-oriented: ${d.purpose}`);
  if (!a.heavy && !a.lowStd) ok(!/strength/i.test(text), `${label}: no heavy work ⇒ no strength claim: ${text}`);
  if (/strength-oriented/.test(text)) ok(a.heavy / a.total >= 0.4 || a.lowStd, `${label}: strength-oriented only when heavy sets dominate`);
  // Finishing-work wording iff burnout sets
  ok(/finishing work/.test(d.focus) === a.burnout, `${label}: finishing work iff burnout (${a.burnout}): ${d.focus}`);
  // Superset wording iff supersets
  ok(/superset/i.test(text) === a.ss, `${label}: superset wording iff supersets (${a.ss})`);
  // Technique wording iff a technique is present
  if (techId) ok(TECH_RE[techId].test(d.focus), `${label}: technique ${techId} described: ${d.focus}`);
  else ok(!ANY_TECH.test(text), `${label}: no technique wording without a technique: ${text}`);
  return d;
}

const TECHS = Object.keys(WT.TECH);
let n = 0;
const byType = {};
let genTech = 0;
for (const t of WT.WORKOUT_TYPES.map((x) => x.id)) {
  for (let rep = 0; rep < 24; rep++) {
    seedRandom(1000 + rep * 37 + t.length);
    const s = WT.defaultSettings(t);
    if (t === 'custom') s.targets = [['chest', 'biceps', 'quads'], ['back', 'triceps'], ['glutes', 'hamstrings', 'calves']][rep % 3];
    s.supersets = rep % 2 === 0;
    if (rep % 6 === 5) s.equipment = ['bw'];
    if (rep % 8 === 3) Object.assign(s, { intensityMode: 'manual', heavy: 3, burnout: 1, drop: 1, buildup: 0 });
    const w = WT.generate(s);
    // Techniques the generator added itself (js/techniques.js) must be described too
    const gen = w.exercises.map((i) => WT.techOf(i, null)).find(Boolean);
    let techId = gen ? gen.id : null;
    if (gen) genTech++;
    // …and in a third of the runs, a hand-picked technique on one exercise instead
    if (rep % 3 === 1 && w.exercises.length) {
      w.exercises.forEach((i) => delete i.technique);
      techId = TECHS[(rep + t.length) % TECHS.length];
      w.exercises[rep % w.exercises.length].technique = { id: techId, params: techId === 'mech-drop' ? { seq: ['Incline', 'Flat', 'Decline'] } : {} };
    }
    const d = checkOne(w, `${t}#${rep}`, techId);
    if (d && rep === 0) byType[t] = d;
    if (d && rep % 6 === 5 && !w.exercises.some((i) => i.superset)) ok(/no equipment/.test(d.selection) || w.type === 'cardio', `${t}#${rep}: bodyweight-only noted: ${d.selection}`);
    n++;
  }
}
Math.random = realRandom;
console.log(`Generated and described ${n} workouts (${genTech} with a generator-chosen technique)`);
ok(genTech > 0, "the generator added techniques to some workouts, and they were checked");

// Different types ⇒ different text (no paragraph reused across types)
{
  const ps = Object.values(byType).map((d) => d.purpose), ss = Object.values(byType).map((d) => d.selection), fs2 = Object.values(byType).map((d) => d.focus);
  ok(new Set(ps).size === ps.length, 'every type has its own purpose text');
  ok(new Set(ss).size === ss.length, 'every type has its own selection text');
  ok(new Set(fs2).size >= fs2.length - 2, 'focus text varies by type: ' + new Set(fs2).size + '/' + fs2.length);
}

// ── Constructed workouts: the acceptance examples ──
const item = (exId, intensity, extra) => Object.assign({ uid: exId + intensity, exId }, WT.prescribe(WT.ex(exId), intensity), extra || {});
{
  // Heavy chest + shoulders ⇒ strength-oriented
  const w = { type: 'push', exercises: [item('db-bench-press', 'heavy'), item('db-incline-press', 'heavy'), item('db-shoulder-press', 'heavy'), item('db-lateral-raise', 'regular')] };
  const ids = w.exercises.map((i) => WT.ex(i.exId) && i.exId);
  ok(ids.every(Boolean), 'fixture exercises exist: ' + ids);
  const d = checkOne(w, 'heavy push');
  ok(/strength-oriented/.test(d.purpose) && /chest/.test(d.purpose) && /shoulder/.test(d.purpose), 'heavy chest+shoulder ⇒ strength-oriented: ' + d.purpose);
  ok(/Heavy sets/.test(d.focus) && /reserve/.test(d.focus), 'heavy sets ⇒ bracing / reserve / rest cue: ' + d.focus);
  ok(d.tags.includes('strength'), 'strength tag');
}
{
  // Burnout + slow negatives
  const w = { type: 'chest', exercises: [item('db-bench-press', 'regular', { technique: { id: 'slow-neg', params: { ecc: 5 } } }), item('cable-fly', 'burnout')] };
  const d = checkOne(w, 'burnout+slow-neg', 'slow-neg');
  ok(/5 s/.test(d.focus) && /Dumbbell Bench Press/.test(d.focus), 'slow negatives give the seconds and the exercise: ' + d.focus);
  ok(/Cable Chest Fly is higher-rep finishing work/.test(d.focus), 'burnout explained as higher-rep finishing work: ' + d.focus);
}
{
  // Every technique has its own cue, with its params
  const cases = { pause: [{ pause: 3, at: 'top' }, /3 s at the top/], tempo: [{ tempo: '4-0-1-0' }, /4-0-1-0/], partial: [{ rom: 'lengthened' }, /lengthened/], 'rest-pause': [{ mini: 3, rest: 20 }, /20 s.*three mini-sets/], 'mech-drop': [{ seq: ['Incline', 'Flat'] }, /Incline → Flat/] };
  Object.entries(cases).forEach(([id, [params, re]]) => {
    const w = { type: 'chest', exercises: [item('db-bench-press', 'regular', { technique: { id, params } }), item('db-fly', 'regular')] };
    const d = checkOne(w, 'tech ' + id, id);
    ok(re.test(d.focus), `${id} cue uses its params: ${d.focus}`);
  });
  // Per-set override on a session-shaped item (sets as an array)
  const it = item('db-bench-press', 'regular');
  it.sets = [{ w: 50, r: 10 }, { w: 50, r: 9, tech: { id: 'pause', params: { pause: 2, at: 'bottom' } } }];
  const d = WT.describeWorkout({ type: 'chest', exercises: [it, item('db-fly', 'regular')] });
  ok(/Pause reps on Dumbbell Bench Press/.test(d.focus), 'a per-set technique override is described: ' + d.focus);
  const off = item('db-bench-press', 'regular', { technique: { id: 'tempo', params: {} } });
  off.sets = [{ w: 50, r: 10, tech: { id: 'none' } }];
  ok(/Tempo/.test(WT.describeWorkout({ type: 'chest', exercises: [off] }).focus), 'item technique still described when one set opts out');
  ok(!ANY_TECH.test(all(WT.describeWorkout({ type: 'chest', exercises: [item('db-bench-press', 'regular', { technique: { id: 'bogus' } })] }))), 'unknown technique ids are ignored');
}
{
  // Position words follow the actual order (a user may reorder): "up front" / "to finish" only when true
  const ordered = [item('db-bench-press', 'heavy'), item('db-fly', 'regular'), item('cable-fly-high-low', 'regular'), item('db-incline-fly', 'regular'), item('cable-fly', 'burnout')];
  const d1 = WT.describeWorkout({ type: 'chest', exercises: ordered });
  ok(/heavy sets? up front/.test(d1.purpose) && /burnouts? to finish/.test(d1.purpose), 'generator order ⇒ heavy up front, burnout to finish: ' + d1.purpose);
  const d2 = WT.describeWorkout({ type: 'chest', exercises: ordered.slice().reverse() });
  ok(!/up front|to finish/.test(d2.purpose), 'reversed order ⇒ no position claims: ' + d2.purpose);
  ok(/Cable Chest Fly opens/.test(d2.selection), 'reversed order ⇒ new opener named: ' + d2.selection);
}
{
  // Drop / build-up
  const w = { type: 'arms', exercises: [item('db-curl', 'buildup'), item('cable-pushdown', 'drop'), item('hammer-curl', 'regular')] };
  ok(w.exercises.every((i) => WT.ex(i.exId)), 'drop fixture exists');
  const d = checkOne(w, 'drop+buildup');
  ok(/Drop set on/.test(d.focus) && /Build-up on/.test(d.focus), 'drop and build-up explained: ' + d.focus);
}
{
  // Supersets: antagonist pairing only claimed when true
  const a = item('db-curl', 'regular', { superset: 'A' }), b = item('cable-pushdown', 'regular', { superset: 'A' });
  const d = checkOne({ type: 'arms', exercises: [a, b] }, 'bi/tri superset');
  ok(/opposing muscles/.test(d.selection) && /biceps with triceps/.test(d.selection), 'biceps/triceps superset = opposing: ' + d.selection);
  const c = item('db-lateral-raise', 'regular', { superset: 'A' }), e = item('db-curl', 'regular', { superset: 'A' });
  const d2 = checkOne({ type: 'upper', exercises: [c, e] }, 'non-antagonist superset');
  ok(!/opposing/.test(d2.selection) && /non-competing/.test(d2.selection), 'shoulder/biceps superset not called opposing: ' + d2.selection);
  const f1 = item('db-curl', 'regular', { superset: 'A' }), f2 = item('hammer-curl', 'regular', { superset: 'A' });
  const d3 = checkOne({ type: 'biceps', exercises: [f1, f2] }, 'same-muscle superset');
  ok(/twice in a row/.test(d3.selection) && !/opposing|non-competing/.test(d3.selection), 'same-muscle superset described honestly: ' + d3.selection);
}
{
  // Full body explains how the work is distributed
  seedRandom(77);
  const w = WT.generate(Object.assign(WT.defaultSettings('full'), { supersets: false }));
  // The plan may carry an advanced technique (the seed only fixes the draw sequence, which generator changes shift)
  const tech = w.exercises.map((i) => WT.techOf(i, null)).find(Boolean);
  const d = checkOne(w, 'full distribution', tech ? tech.id : null);
  ok(/sets spread across/.test(d.purpose) && /\(\d+\)/.test(d.purpose), 'full body names the set distribution: ' + d.purpose);
  ok(/lower body, a press and a pull|cover/.test(d.selection), 'full body explains pattern coverage: ' + d.selection);
  Math.random = realRandom;
}
{
  // Cardio: runs and intervals
  const run = { type: 'cardio', exercises: [item('outdoor-run', 'standard'), item('burpee', 'regular'), item('mountain-climber', 'standard')] };
  const d = checkOne(run, 'cardio run');
  ok(/outdoor run/i.test(d.purpose) && /aerobic/.test(d.purpose) && /pace/.test(d.focus), 'run: aerobic purpose + pace cue: ' + all(d));
  const iv = { type: 'cardio', exercises: [item('interval-run', 'standard')] };
  const d2 = checkOne(iv, 'intervals');
  ok(/interval/i.test(d2.purpose) && /hard efforts/.test(d2.focus), 'intervals: hard/easy effort cue: ' + all(d2));
  ok(!/strength/i.test(all(d)) && !/strength/i.test(all(d2)), 'cardio never claims strength');
}
{
  // Edge cases
  ok(WT.describeWorkout(null) === null && WT.describeWorkout({}) === null, 'no workout ⇒ null');
  const e = WT.describeWorkout({ type: 'push', exercises: [] });
  ok(e && e.purpose && e.selection && e.focus && !BAD.test(all(e)), 'empty plan ⇒ short placeholder text: ' + all(e));
  const u = WT.describeWorkout({ type: 'push', exercises: [{ exId: 'no-such-exercise', sets: 3 }] });
  ok(u && /No exercises yet/.test(u.purpose), 'unknown exercise ids are ignored');
  const one = WT.describeWorkout({ type: 'legs', exercises: [item('goblet-squat', 'regular')] });
  ok(one && /single-exercise/.test(one.purpose) && /Goblet Squat/.test(one.purpose) && !BAD.test(all(one)), 'single exercise: ' + all(one));
  const legacy = WT.describeWorkout({ type: 'push', exercises: [{ exId: 'db-bench-press', sets: 3, repMin: 8, repMax: 10 }] });
  ok(legacy && !BAD.test(all(legacy)), 'legacy item without intensity: ' + all(legacy));
  const noLoad = WT.describeWorkout({ type: 'core', exercises: [item('plank', 'standard'), item('dead-bug', 'regular')] });
  ok(noLoad && /no equipment/.test(noLoad.selection) && /timed/.test(noLoad.focus), 'bodyweight core with a timed hold: ' + all(noLoad));
}
{
  // Edited plans: the description follows the current exercises
  seedRandom(4242);
  const w = WT.generate(Object.assign(WT.defaultSettings('push'), { supersets: false }));
  const before = WT.describeWorkout(w);
  const target = w.exercises[w.exercises.length - 1];
  const alt = WT.alternatives(w, target.uid)[0];
  ok(alt, 'swap alternative exists');
  if (alt) {
    WT.applySwap(target, alt.ex.id);
    const after = WT.describeWorkout(w);
    ok(/you swapped in/.test(after.selection), 'swap noted: ' + after.selection);
    ok(JSON.stringify(after) !== JSON.stringify(before), 'description changes after a swap');
  }
  const removed = w.exercises.splice(0, 1)[0];
  const afterRemove = WT.describeWorkout(w);
  ok(!all(afterRemove).includes(WT.ex(removed.exId).name) || w.exercises.some((i) => i.exId === removed.exId), 'removed exercise no longer named');
  w.exercises.reverse();
  ok(WT.describeWorkout(w).selection.startsWith(WT.ex(w.exercises[0].exId).name) || /compound/.test(WT.describeWorkout(w).selection), 'reorder: opener follows the new first exercise');
  Math.random = realRandom;
}
{
  // Biometrics: one informational sentence, never changes the rest
  const w = { type: 'push', exercises: [item('db-bench-press', 'heavy'), item('db-lateral-raise', 'regular')] };
  const base = WT.describeWorkout(w);
  ok(base.bio === '', 'no bio context ⇒ no bio sentence');
  WT.bio = { context: () => ({ rhr: { latest: 62, avg7: 60, baseline: 56, diff: 4, trend: 'flat', n: 30 }, activity: {} }) };
  const d = WT.describeWorkout(w);
  ok(/informational only/.test(d.bio) && /not changed/.test(d.bio), 'elevated RHR ⇒ informational note: ' + d.bio);
  ok(d.purpose === base.purpose && d.selection === base.selection && d.focus === base.focus, 'bio note never changes the description');
  ok(!/recover|ill|sick|fatigue|overtrain/i.test(d.bio), 'bio note does not diagnose');
  WT.bio = { context: () => ({ rhr: { latest: 55, avg7: 56, baseline: 56, diff: 0, trend: 'flat', n: 30 } }) };
  ok(WT.describeWorkout(w).bio === '', 'normal RHR ⇒ nothing');
  WT.bio = { context: () => ({ rhr: { latest: 75, avg7: 57, baseline: 56, diff: 1, trend: 'flat', n: 30 } }) };
  ok(WT.describeWorkout(w).bio === '', 'one high reading (7-day average normal) ⇒ nothing');
  WT.bio = { context: () => ({ rhr: { latest: 62, avg7: 61, baseline: 56, diff: 5, trend: null, n: 5 } }) };
  ok(WT.describeWorkout(w).bio === '', 'too little data ⇒ nothing');
  WT.bio = { context: () => ({ rhr: null, activity: { avg: 400 } }) };
  ok(WT.describeWorkout(w).bio === '', 'activity only (no resting HR) ⇒ nothing');
  WT.bio = { context: () => { throw new Error('boom'); } };
  ok(WT.describeWorkout(w).bio === '', 'a failing bio module is ignored');
  delete WT.bio;
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
