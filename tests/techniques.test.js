/* Techniques (js/techniques.js): registry, suitability, signatures, generator frequency, swap / lock / re-roll,
 * normalisation and backward compatibility.   node tests/techniques.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const realRandom = Math.random;
const withSeed = (seed, fn) => { Math.random = seeded(seed); try { return fn(); } finally { Math.random = realRandom; } };
const X = (id) => WT.ex(id);

WT.load();
const P = WT.db.profile;

/* ───────── 1. Registry and fixed helpers ───────── */
console.log('Registry');
const IDS = ['slow-neg', 'pause', 'tempo', 'partial', 'rest-pause', 'mech-drop'];
ok(JSON.stringify(Object.keys(WT.TECH).sort()) === JSON.stringify(IDS.slice().sort()), 'registry has exactly the six contract ids');
ok(!WT.TECH.drop, 'no drop technique: drop sets stay the staged set type');
ok(JSON.stringify(WT.TECH_IDS) === JSON.stringify(IDS), 'TECH_IDS order');
IDS.forEach((id) => {
  const d = WT.TECH[id];
  ok(d.id === id && d.name && typeof d.suits === 'function' && typeof d.auto === 'function' && typeof d.cue === 'function', `${id}: id, name, suits(), auto(), cue()`);
  ok(d.params && typeof d.params === 'object', `${id}: default params`);
  ok(Array.isArray(d.setTypes) && !d.setTypes.includes('drop') && !d.setTypes.includes('buildup'), `${id}: never on staged set types`);
});
ok(JSON.stringify(WT.TECH['slow-neg'].params) === '{"ecc":4}' && JSON.stringify(WT.TECH.pause.params) === '{"pause":2,"at":"bottom"}' && WT.TECH.tempo.params.tempo === '3-1-1-0' && WT.TECH.partial.params.rom === 'lengthened' && JSON.stringify(WT.TECH['rest-pause'].params) === '{"mini":2,"rest":15}' && Array.isArray(WT.TECH['mech-drop'].params.seq), 'default params match the contract');

ok(WT.setTypeOf({ intensity: 'heavy' }) === 'heavy' && WT.setTypeOf({ intensity: 'drop' }) === 'drop' && WT.setTypeOf({}) === 'legacy' && WT.setTypeOf({ intensity: 'mystery' }) === 'legacy' && WT.setTypeOf(null) === 'legacy', 'setTypeOf: known types, else legacy');
const sn = { id: 'slow-neg', params: { ecc: 4 } };
const item = { exId: 'db-curl', intensity: 'regular', technique: sn };
ok(WT.techOf(item, null) === sn && WT.techOf(item, {}) === sn, 'techOf: item technique');
ok(WT.techOf(item, { tech: { id: 'none' } }) === null, 'techOf: { id: none } override = without');
ok(WT.techOf(item, { tech: { id: 'pause', params: {} } }).id === 'pause', 'techOf: set override wins');
ok(WT.techOf({ technique: { id: 'bogus' } }, null) === null && WT.techOf({}, null) === null && WT.techOf({ technique: null }) === null, 'techOf: none / invalid → null');
ok(WT.techSig(null) === '' && WT.techSig({ id: 'x' }) === '', 'techSig: empty when none');
ok(WT.techSig({ id: 'slow-neg' }) === WT.techSig({ id: 'slow-neg', params: { ecc: 4 } }), 'techSig: defaults fill in (same execution)');
ok(WT.techSig({ id: 'slow-neg', params: { ecc: 5 } }) !== WT.techSig(sn), 'techSig: different parameters differ');
ok(WT.techSig({ id: 'pause', params: { at: 'top', pause: 2 } }) === WT.techSig({ id: 'pause', params: { pause: 2, at: 'top' } }), 'techSig: key order does not matter');
ok(WT.techSig({ id: 'mech-drop', params: { seq: ['A', 'B'] } }) === 'mech-drop:seq=A/B', 'techSig: arrays joined');
ok(WT.techLabel(sn) === 'Slow negatives · 4 s down', 'techLabel: slow negatives');
ok(WT.techLabel({ id: 'pause', params: { pause: 3, at: 'mid' } }) === 'Pause reps · 3 s mid', 'techLabel: pause');
ok(WT.techLabel({ id: 'rest-pause' }) === 'Rest-pause · +2 × 15 s', 'techLabel: rest-pause');
ok(WT.techLabel({ id: 'tempo' }) === 'Tempo reps · 3-1-1-0' && WT.techLabel({ id: 'partial' }) === 'Partial reps · lengthened' && WT.techLabel({ id: 'mech-drop' }) === 'Mechanical drop set', 'techLabel: tempo / partial / mech-drop');
IDS.forEach((id) => ok(WT.techCue({ id, params: id === 'mech-drop' ? { seq: ['Incline', 'Flat'] } : {} }).length > 10, `${id}: execution cue`));
ok(/4 s/.test(WT.techCue(sn)) && /bottom/.test(WT.techCue({ id: 'pause' })) && /Incline → Flat/.test(WT.techCue({ id: 'mech-drop', params: { seq: ['Incline', 'Flat'] } })), 'cues carry the parameters');

/* ───────── 2. Suitability ───────── */
console.log('Suitability');
const nonRep = WT.exercises.filter((e) => ['cardio', 'time'].includes(WT.trackType(e)) || e.unit === 'sec');
ok(nonRep.length > 10, 'there are cardio / timed exercises to check');
nonRep.forEach((e) => ['regular', 'standard', 'heavy', 'burnout'].forEach((t) => IDS.forEach((id) => ok(!WT.techSuits(id, e, t), `${id} never on timed / cardio ${e.id}`))));
WT.exercises.filter((e) => e.tags.includes('power') || e.pattern === 'plyo').forEach((e) => IDS.forEach((id) => ok(!WT.techSuits(id, e, 'regular'), `${id} never on explosive ${e.id}`)));
WT.exercises.forEach((e) => ['drop', 'buildup'].forEach((t) => IDS.forEach((id) => ok(!WT.techSuits(id, e, t), `${id} never on a ${t} set (${e.id})`))));
WT.exercises.filter((e) => e.tags.includes('spinal-load') || WT.fatigueRisky(e)).forEach((e) => ['regular', 'burnout', 'heavy', 'standard'].forEach((t) => ok(!WT.techSuits('rest-pause', e, t) && !WT.techSuits('mech-drop', e, t), `no rest-pause / mech-drop on risky ${e.id} (${t})`)));
ok(WT.techSuits('slow-neg', X('db-curl'), 'regular') && WT.techSuits('pause', X('db-bench-press'), 'heavy'), 'Regular + slow negatives, Heavy + pause reps');
ok(WT.techSuits('rest-pause', X('cable-curl'), 'burnout'), 'Burnout + rest-pause');
ok(!WT.techSuits('rest-pause', X('db-curl'), 'heavy') && WT.techSuits('rest-pause', X('machine-chest-press'), 'heavy'), 'heavy rest-pause only on guided (machine / cable) loads');
ok(!WT.techSuits('slow-neg', X('db-curl'), 'burnout') && !WT.techSuits('tempo', X('db-curl'), 'heavy') && !WT.techSuits('partial', X('db-curl'), 'heavy'), 'set-type combinations follow the registry');
ok(WT.techSuits('slow-neg', X('db-curl'), 'legacy'), 'legacy history counts as regular for suitability');
ok(WT.techSuits('mech-drop', X('db-curl'), 'regular') && !WT.techSuits('mech-drop', X('db-row'), 'regular'), 'mechanical drop needs a known sequence of variants');
WT.exercises.forEach((e) => { const s = WT.mechSeq(e); if (s) ok(s.length >= 2 && s.every((x) => typeof x === 'string' && x), `mechSeq ${e.id} has ≥ 2 variants`); });
ok(WT.techWhyNot('slow-neg', X('db-curl'), 'regular', null) === '', 'whyNot empty when allowed');
ok(/drop set/i.test(WT.techWhyNot('pause', X('db-curl'), 'drop', null)), 'whyNot explains staged sets');
ok(WT.techWhyNot('rest-pause', X('plank'), 'standard', null) !== '' || !X('plank'), 'whyNot explains timed holds');
// Variations are not techniques, but don't stack a duplicate
const pushup = X('pushup');
const eccMod = (pushup.mods || []).find((m) => m.id === 'eccentric');
ok(eccMod && WT.techVariationConflict(pushup, 'eccentric', 'slow-neg') && !WT.techAllowed('slow-neg', pushup, 'regular', 'eccentric'), '"Slow negatives" variation + slow-neg technique is not offered');
ok(WT.techAllowed('slow-neg', pushup, 'regular', null), 'slow-neg allowed on the plain push-up');
ok(!WT.techAllowed('pause', pushup, 'regular', 'paused') && !WT.techAllowed('tempo', pushup, 'regular', 'tempo') && !WT.techAllowed('partial', pushup, 'regular', 'partial'), 'pause / tempo / reduced-range variations block their technique duplicates');
ok(!WT.techAllowed('slow-neg', X('pullup-negative'), 'regular', null), 'an exercise that IS slow negatives does not get the technique');
ok(!WT.techAllowed('mech-drop', pushup, 'regular', 'knees'), 'mechanical drop (a sequence of variants) not combined with a chosen variation');

/* ───────── 3. Prescription, time, mini-sets ───────── */
console.log('Prescription and mini-sets');
['db-curl', 'db-bench-press', 'cable-curl'].forEach((id) => ['heavy', 'regular', 'burnout', 'standard'].forEach((t) => {
  const pr = WT.prescribe(X(id), t);
  ok(!('technique' in pr), `prescribe(${id}, ${t}) never adds a technique`);
}));
const plain = Object.assign({ exId: 'db-curl', uid: 'u' }, WT.prescribe(X('db-curl'), 'regular'));
const withSn = Object.assign({}, plain, { technique: { id: 'slow-neg', params: { ecc: 5 } } });
ok(WT.estimateMinutes([withSn]) >= WT.estimateMinutes([plain]), 'slow negatives take longer (time estimate)');
ok(WT.techExtraSeconds(plain) === 0 && WT.techExtraSeconds(withSn) > 0 && WT.techExtraSeconds(Object.assign({}, plain, { technique: { id: 'rest-pause' } })) === 2 * 25, 'techExtraSeconds');
const si = WT.sessionItem('db-curl', Object.assign({}, plain, { technique: { id: 'rest-pause', params: { mini: 3, rest: 20 } } }));
ok(si.technique && si.technique.id === 'rest-pause' && si.technique.params.mini === 3, 'sessionItem carries the technique');
ok(si.repMin === plain.repMin && si.repMax === plain.repMax && si.rest === plain.rest && si.targetSets === plain.sets, 'technique does not change sets, reps or rest');
ok(si.sets.every((s) => Array.isArray(s.mini) && s.mini.length === 3 && s.mini.every((m) => m.r === '' && m.done === false && !m.label)), 'rest-pause sets get 3 empty mini-set rows');
const md = WT.sessionItem('db-curl', Object.assign({}, plain, { technique: WT.techDefaults('mech-drop', X('db-curl')) }));
ok(md.sets[0].mini.map((m) => m.label).join('|') === WT.mechSeq(X('db-curl')).slice(1).join('|'), 'mechanical drop: one labelled mini per later variant');
const siPlain = WT.sessionItem('db-curl', plain);
ok(!('technique' in siPlain) && siPlain.sets.every((s) => JSON.stringify(s) === '{"w":"","r":"","done":false}'), 'no technique → item and sets have exactly the old shape');
const siSn = WT.sessionItem('db-curl', withSn);
ok(siSn.sets.every((s) => !('mini' in s)), 'slow negatives add no mini rows');
const siDrop = WT.sessionItem('db-curl', Object.assign({}, WT.prescribe(X('db-curl'), 'drop'), { technique: sn }));
ok(!siDrop.technique && siDrop.sets.every((s) => s.stages && !s.mini), 'no technique on a drop set item');
// syncSetMini
const s1 = { w: '', r: '', done: false };
WT.syncSetMini({ technique: { id: 'rest-pause', params: { mini: 2 } } }, s1);
ok(s1.mini.length === 2, 'syncSetMini adds rows');
s1.mini[0].r = '4';
WT.syncSetMini({ technique: { id: 'rest-pause', params: { mini: 3 } } }, s1);
ok(s1.mini.length === 3 && s1.mini[0].r === '4', 'syncSetMini resizes and keeps typed reps');
s1.tech = { id: 'none' };
WT.syncSetMini({ technique: { id: 'rest-pause' } }, s1);
ok(s1.mini.length === 3 && s1.mini[0].r === '4', 'override none keeps the rows (not shown or counted)');
ok(!WT.minisActive({ technique: { id: 'rest-pause' } }, s1), 'rows under "none" are inactive');
delete s1.tech;
WT.syncSetMini({ technique: { id: 'rest-pause', params: { mini: 3 } } }, s1);
ok(s1.mini.length === 3 && s1.mini[0].r === '4' && WT.minisActive({ technique: { id: 'rest-pause' } }, s1), 'back to rest-pause: the typed reps return');
// A set logged with minis, then undone, then switched to fewer rows: the logged minis are never dropped
const undone = { w: '20', r: '10', done: false, mini: [{ r: '4', done: true, at: 'x' }, { r: '3', done: true, at: 'x' }, { r: '2', done: true, at: 'x' }] };
WT.syncSetMini({ technique: { id: 'rest-pause', params: { mini: 1 } } }, undone);
ok(undone.mini.length === 3 && undone.mini.map((m) => m.r).join() === '4,3,2' && undone.mini.every((m) => m.done && m.at), 'logged minis beyond the new count are kept with their log data');
const doneSet = { w: '20', r: '10', done: true, mini: [{ r: '4', done: true }] };
WT.syncSetMini({}, doneSet);
ok(doneSet.mini.length === 1, 'logged sets are never touched');
ok(WT.miniSummary({ done: true, mini: [{ r: '4', done: true }, { r: '3', done: true }] }, { technique: { id: 'rest-pause' } }) === '+ 4 + 3', 'miniSummary rest-pause');
ok(WT.miniSummary({ done: true, mini: [{ r: '6', label: 'Flat', done: true }] }, { technique: { id: 'mech-drop' } }) === '→ 6', 'miniSummary mech-drop');

/* ───────── 4. Finish / repeat carry the data ───────── */
console.log('Finish, repeat, backup');
const sess = WT.sessionFromWorkout({ type: 'arms', title: 'Arms', exercises: [Object.assign({}, plain, { technique: { id: 'rest-pause', params: { mini: 2, rest: 15 } } }), Object.assign({ exId: 'cable-pushdown', uid: 'v' }, WT.prescribe(X('cable-pushdown'), 'regular'))] });
const rp = sess.exercises[0];
rp.sets[0] = Object.assign(rp.sets[0], { w: '25', r: '10', done: true, mini: [{ r: '4', done: true }, { r: '0', done: false }] });
rp.sets[1] = Object.assign(rp.sets[1], { w: '25', r: '9', done: true, tech: { id: 'none' } });
delete rp.sets[1].mini;
rp.sets[2] = Object.assign(rp.sets[2], { w: '25', r: '8', done: true, mini: [{ r: '3', done: true }, { r: '2', done: true }] });
sess.exercises[1].sets.forEach((s) => Object.assign(s, { w: '40', r: '12', done: true }));
const fin = WT.finishSession(JSON.parse(JSON.stringify(sess)));
const fe = fin.exercises[0];
ok(fe.technique.id === 'rest-pause' && fe.sets.length === 3, 'finished session keeps the technique and sets');
ok(fe.sets[0].mini.length === 1 && fe.sets[0].mini[0].r === '4', 'only performed mini-sets are kept');
ok(fe.sets[1].tech.id === 'none' && !fe.sets[1].mini, 'per-set override kept');
ok(fe.sets[2].mini.length === 2, 'all performed minis kept');
ok(!('technique' in fin.exercises[1]) && fin.exercises[1].sets.every((s) => !('mini' in s) && !('tech' in s)), 'plain exercise unchanged');
const again = WT.workoutFromSession(fin);
ok(again.exercises[0].technique && again.exercises[0].technique.id === 'rest-pause' && again.exercises[0].technique.params.mini === 2, 'repeat workout carries the technique');
ok(!('technique' in again.exercises[1]), 'repeat: no technique invented');
const again2 = WT.sessionFromWorkout(again);
ok(again2.exercises[0].sets[0].mini.length === 2 && again2.exercises[0].sets[0].mini.every((m) => m.r === ''), 'repeat → fresh mini rows');
// Backup round trip
WT.db.history.push(fin);
const backup = WT.exportData();
const restored = JSON.parse(JSON.stringify(WT.importData(backup, 'replace')));
const rf = restored.history.find((h) => h.id === fin.id);
ok(rf && JSON.stringify(rf.exercises) === JSON.stringify(fin.exercises), 'backup → restore keeps techniques, overrides and mini-sets byte-identical');

/* ───────── 5. Normalisation and backward compatibility ───────── */
console.log('Normalisation');
const oldHist = [{ id: 'h1', type: 'arms', title: 'Old', startedAt: '2025-01-01T10:00:00.000Z', endedAt: '2025-01-01T11:00:00.000Z', durationSec: 3600, totals: { sets: 2, volume: 500 }, prs: [], notes: '',
  exercises: [{ uid: 'a', exId: 'db-curl', name: 'Dumbbell Curl', intensity: 'regular', targetSets: 2, repMin: 8, repMax: 12, rest: 60, sets: [{ w: '25', r: '10', done: true, at: '2025-01-01T10:10:00.000Z' }, { w: '25', r: '9', done: true }] },
    { uid: 'b', exId: 'db-curl', name: 'X', targetSets: 1, repMin: 8, repMax: 12, sets: [{ type: 'drop', done: true, stages: [{ w: '25', r: '8', tr: 8, done: true }] }] }] }];
const oldData = { version: 7, profile: { name: 'Old', unit: 'lb' }, history: oldHist, active: null, draft: null, customExercises: [], overrides: {} };
const before = JSON.stringify(oldHist);
mem['wt.data.v1'] = JSON.stringify(oldData);
WT.load();
ok(JSON.stringify(WT.db.history) === before, 'old history (no techniques) loads byte-identical');
ok(!('techniqueFreq' in WT.db.profile) && WT.techFreq() === 'some', 'no profile key added; default frequency "some"');
const bad = { version: 8, profile: {}, customExercises: [], overrides: {}, draft: { exercises: [{ uid: 'd', exId: 'db-curl', sets: 3, technique: { id: 'pause', params: { pause: 'abc', at: 'sideways', junk: 1 } } }] },
  active: { id: 'act', exercises: [{ uid: 'e', exId: 'db-curl', technique: 'slow', sets: [{ w: '', r: '', done: false, tech: 7, mini: 'x' }] }] },
  history: [{ id: 'h2', startedAt: '2025-02-01T10:00:00.000Z', exercises: [
    { uid: 'f', exId: 'db-curl', technique: { id: 'teleport' }, sets: [{ w: '20', r: '8', done: true, tech: { id: 'none', extra: 1 }, mini: [null, 5, { r: 4, done: 1, label: '  Flat ', junk: true }, { r: { x: 1 } }] }] },
    { uid: 'g', exId: 'db-curl', technique: { id: 'mech-drop', params: { seq: ['A', 3, null, {}, '  '] } }, sets: [{ type: 'drop', done: true, stages: [{ w: '20', r: '8', done: true }], mini: [{ r: '3' }] }, { w: '20', r: '8', done: true, mini: [] }, { w: '20', r: '8', done: true, tech: { id: 'tempo', params: { tempo: '9-9' } } }] },
    { uid: 'h', exId: 'db-curl', technique: null, sets: [] },
  ] }] };
mem['wt.data.v1'] = JSON.stringify(bad);
WT.load();
const d = WT.db;
ok(JSON.stringify(d.draft.exercises[0].technique) === '{"id":"pause","params":{"pause":2,"at":"bottom"}}', 'bad params fall back to defaults, unknown keys dropped');
ok(!('technique' in d.active.exercises[0]) && !('tech' in d.active.exercises[0].sets[0]) && !('mini' in d.active.exercises[0].sets[0]), 'non-object technique / tech / mini removed');
const h2 = d.history[0].exercises;
ok(!('technique' in h2[0]), 'unknown technique id removed');
ok(JSON.stringify(h2[0].sets[0].tech) === '{"id":"none"}', 'override none cleaned');
ok(JSON.stringify(h2[0].sets[0].mini) === '[{"r":"4","label":"Flat","done":true},{"r":""}]', 'mini rows sanitised (objects only, r as string, label trimmed)');
ok(JSON.stringify(h2[1].technique.params.seq) === '["A","3"]', 'mech-drop sequence sanitised');
ok(!('mini' in h2[1].sets[0]) && h2[1].sets[0].stages.length === 1, 'no mini on staged sets');
ok(!('mini' in h2[1].sets[1]), 'empty mini array removed');
ok(h2[1].sets[2].tech.params.tempo === '3-1-1-0', 'malformed tempo falls back');
ok(h2[2].technique === null, 'technique: null kept as "none"');
// Merge import sanitises too
mem['wt.data.v1'] = JSON.stringify(oldData);
WT.load();
WT.importData(JSON.stringify({ profile: {}, history: [{ id: 'm1', startedAt: '2025-03-01T10:00:00.000Z', exercises: [{ uid: 'm', exId: 'db-curl', technique: { id: 'nope' }, sets: [{ w: '1', r: '1', done: true, mini: 'bad' }] }] }] }), 'merge');
const m1 = WT.db.history.find((h) => h.id === 'm1');
ok(m1 && !('technique' in m1.exercises[0]) && !('mini' in m1.exercises[0].sets[0]), 'merge import sanitises techniques');
ok(JSON.stringify(WT.db.history.find((h) => h.id === 'h1')) === JSON.stringify(oldHist[0]), 'existing history untouched by merge');

/* ───────── 6. Generator ───────── */
console.log('Generator');
delete mem['wt.data.v1'];
WT.load();
const TYPES = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'arms'];
function run(freq, exp, N, seed, extra) {
  WT.db.profile.techniqueFreq = freq;
  WT.db.profile.experience = exp;
  let any = 0, total = 0, max = 0, bad = 0, overCap = 0;
  const by = {};
  withSeed(seed, () => {
    for (let k = 0; k < N; k++) {
      const duration = [30, 45, 60, 75, 90][k % 5];
      const w = WT.generate(Object.assign({ type: TYPES[k % TYPES.length], duration }, extra || {}));
      const ts = w.exercises.filter((e) => e.technique);
      total += ts.length;
      if (ts.length) any++;
      max = Math.max(max, ts.length);
      const long = duration >= 75 || w.exercises.length >= 8;
      const cap = freq === 'more' ? 2 : long ? 2 : 1;
      if (ts.length > cap) overCap++;
      ts.forEach((e) => {
        by[e.technique.id] = (by[e.technique.id] || 0) + 1;
        const ex = WT.ex(e.exId);
        if (!WT.techAllowed(e.technique.id, ex, e.intensity, e.variation) || WT.STAGED[e.intensity] || (e.slot && e.slot.cardio) || e.trial) bad++;
        if (['rest-pause', 'mech-drop'].includes(e.technique.id) && e.superset) bad++;
      });
      // one technique per muscle / superset
      const prim = ts.map((e) => WT.ex(e.exId).primary);
      if (new Set(prim).size !== prim.length) bad++;
      // set-type fatigue budget shared with techniques
      const cap2 = WT.intensityCaps(w.exercises.length).techniques;
      const used = w.exercises.filter((e) => WT.TECHNIQUES.includes(e.intensity)).length + ts.length;
      if (ts.length && used > cap2) bad++;
      // no rep-range change from techniques
      ts.forEach((e) => { const pr = WT.prescribe(WT.ex(e.exId), e.intensity); if (!e.locked && (e.repMin !== pr.repMin || e.repMax !== pr.repMax)) bad++; });
    }
  });
  return { any: any / N, avg: total / N, max, bad, overCap, by };
}
const N = 280;
const R = {};
for (const f of ['off', 'few', 'some', 'more']) for (const e of ['beginner', 'intermediate', 'advanced']) {
  R[f + '/' + e] = run(f, e, N, 1000 + f.length * 7 + e.length);
  const r = R[f + '/' + e];
  console.log(`  ${f.padEnd(5)} ${e.padEnd(12)} workouts with a technique ${(r.any * 100).toFixed(1).padStart(5)}%  avg ${r.avg.toFixed(2)}  max ${r.max}  ${JSON.stringify(r.by)}`);
  ok(r.bad === 0, `${f}/${e}: every automatic technique is suitable (0 violations, got ${r.bad})`);
  ok(r.overCap === 0, `${f}/${e}: per-workout cap respected`);
}
ok(R['off/intermediate'].any === 0 && R['off/advanced'].any === 0 && R['off/beginner'].any === 0, 'off: never');
ok(R['some/intermediate'].any > 0.2 && R['some/intermediate'].any < 0.55, `default (some, intermediate) is modest: ${(R['some/intermediate'].any * 100).toFixed(1)}% of workouts`);
ok(R['few/intermediate'].any < R['some/intermediate'].any && R['some/intermediate'].any < R['more/intermediate'].any, 'frequency setting orders few < some < more');
ok(R['some/beginner'].any < R['some/intermediate'].any * 0.6, 'beginners rarely');
ok(R['some/intermediate'].avg <= 0.6, 'default averages well under one technique per workout');
ok(Object.keys(R['more/advanced'].by).length >= 5, 'variety: most techniques appear over many workouts');
// Light sessions get fewer
const light = run('some', 'intermediate', 200, 77, { load: 'light' });
ok(light.any < R['some/intermediate'].any, `lighter sessions get fewer techniques (${(light.any * 100).toFixed(1)}%)`);
ok(run('more', 'advanced', 30, 5, { type: 'cardio' }).any === 0, 'cardio sessions never');
// Determinism
WT.db.profile.techniqueFreq = 'more';
WT.db.profile.experience = 'advanced';
const items0 = withSeed(9, () => WT.generate({ type: 'arms', duration: 60 })).exercises;
const strip = (list) => list.map((i) => ({ exId: i.exId, intensity: i.intensity, superset: i.superset, variation: i.variation, slot: i.slot, locked: false, uid: i.uid, repMin: i.repMin, repMax: i.repMax, sets: i.sets }));
const runA = strip(items0), runB = strip(items0);
const nA = WT.assignTechniques(runA, {}, seeded(123), { duration: 60 });
const nB = WT.assignTechniques(runB, {}, seeded(123), { duration: 60 });
ok(JSON.stringify(runA.map((i) => i.technique || null)) === JSON.stringify(runB.map((i) => i.technique || null)) && nA === nB, 'assignTechniques is deterministic for a given rnd');
let differs = false;
for (let s = 1; s < 40 && !differs; s++) { const c = strip(items0); WT.assignTechniques(c, {}, seeded(s), { duration: 60 }); differs = JSON.stringify(c.map((i) => i.technique || null)) !== JSON.stringify(runA.map((i) => i.technique || null)); }
ok(differs, 'different rnd → different draws');
ok(WT.assignTechniques(strip(items0), {}, seeded(1), { freq: 'off' }) === 0, 'opts.freq off → none');
// Fatigued muscles: fewer intense techniques
let fat = 0, fresh = 0;
for (let s = 1; s <= 300; s++) {
  const a = strip(items0), b = strip(items0);
  const allHot = {}; Object.keys(WT.MUSCLES).forEach((m) => (allHot[m] = 10));
  WT.assignTechniques(a, { fatigue: allHot }, seeded(s), { duration: 60, freq: 'more' });
  WT.assignTechniques(b, {}, seeded(s), { duration: 60, freq: 'more' });
  fat += a.filter((i) => i.technique && ['rest-pause', 'mech-drop', 'slow-neg'].includes(i.technique.id)).length;
  fresh += b.filter((i) => i.technique && ['rest-pause', 'mech-drop', 'slow-neg'].includes(i.technique.id)).length;
}
ok(fat < fresh, `fatigued muscles get fewer demanding techniques (${fat} vs ${fresh})`);

/* ───────── 7. Lock, regenerate, re-roll, swap ───────── */
console.log('Lock, regenerate, swap');
WT.db.profile.techniqueFreq = 'some';
WT.db.profile.experience = 'intermediate';
const w0 = withSeed(31, () => WT.generate({ type: 'arms', duration: 60 }));
const curlIt = w0.exercises.find((i) => WT.techAllowed('slow-neg', WT.ex(i.exId), i.intensity, i.variation));
ok(!!curlIt, 'found an item that takes slow negatives');
curlIt.technique = { id: 'slow-neg', params: { ecc: 6 } };
curlIt.locked = true;
const plainLocked = w0.exercises.find((i) => i !== curlIt && !i.technique);
if (plainLocked) plainLocked.locked = true;
let keptOk = true, plainOk = true;
for (let s = 0; s < 40; s++) {
  WT.db.profile.techniqueFreq = 'more';
  const w1 = withSeed(500 + s, () => WT.generate(w0.settings, w0.exercises.filter((i) => i.locked)));
  const k = w1.exercises.find((i) => i.uid === curlIt.uid);
  if (!k || !k.technique || k.technique.params.ecc !== 6) keptOk = false;
  const p2 = plainLocked && w1.exercises.find((i) => i.uid === plainLocked.uid);
  if (p2 && p2.technique) plainOk = false;
  if (w1.exercises.filter((i) => i.technique).length > 2) keptOk = false;
}
ok(keptOk, 'regenerate: a locked exercise keeps its technique (and the cap counts it)');
ok(plainOk, 'regenerate: a locked exercise without a technique stays without');
// Re-roll intensities: unlocked techniques re-decided consistently with the new set types
let rerollOk = true;
for (let s = 0; s < 60; s++) {
  const w = withSeed(700 + s, () => WT.generate({ type: 'full', duration: 60 }));
  withSeed(900 + s, () => {
    w.exercises.forEach((i) => !i.locked && (i.intensity = null));
    WT.randomizeIntensities(w.exercises, WT.buildContext(w.settings));
    w.exercises.forEach((i) => Object.assign(i, WT.prescribe(WT.ex(i.exId), i.intensity)));
    WT.assignTechniques(w.exercises, {}, Math.random, { duration: 60 });
  });
  w.exercises.forEach((i) => i.technique && !WT.techAllowed(i.technique.id, WT.ex(i.exId), i.intensity, i.variation) && (rerollOk = false));
}
ok(rerollOk, 're-rolled intensities never leave an unsuitable technique');
// Swap (plan)
const sw = { uid: 'x', exId: 'db-curl', intensity: 'regular', sets: 3, repMin: 8, repMax: 12, technique: { id: 'slow-neg', params: { ecc: 5 } } };
WT.applySwap(sw, 'hammer-curl');
ok(sw.technique && sw.technique.id === 'slow-neg' && sw.technique.params.ecc === 5, 'swap keeps a technique that suits the new exercise');
const sw2 = { uid: 'y', exId: 'db-curl', intensity: 'regular', sets: 3, repMin: 8, repMax: 12, technique: { id: 'pause', params: {} } };
WT.applySwap(sw2, 'plank');
ok(!('technique' in sw2), 'swap to a timed hold drops the technique');
const sw3 = { uid: 'z', exId: 'db-curl', intensity: 'regular', sets: 3, repMin: 8, repMax: 12, technique: WT.techDefaults('mech-drop', X('db-curl')) };
WT.applySwap(sw3, 'db-lateral-raise');
ok(sw3.technique && sw3.technique.id === 'mech-drop' && sw3.technique.params.seq[0] === WT.mechSeq(X('db-lateral-raise'))[0], 'swap re-derives the mechanical-drop sequence for the new exercise');
const sw4 = { uid: 'q', exId: 'db-curl', intensity: 'regular', sets: 3, repMin: 8, repMax: 12, technique: WT.techDefaults('mech-drop', X('db-curl')) };
WT.applySwap(sw4, 'db-row');
ok(!('technique' in sw4), 'swap drops mechanical drop when the new exercise has no variant sequence');
const sw5 = { uid: 'r', exId: 'db-curl', intensity: 'regular', sets: 3, repMin: 8, repMax: 12 };
WT.applySwap(sw5, 'hammer-curl');
ok(!('technique' in sw5), 'swap never invents a technique');
// reconcile on set-type change
const rc = { exId: 'db-curl', intensity: 'drop', technique: { id: 'slow-neg' } };
ok(WT.reconcileTechnique(rc) === true && !('technique' in rc), 'reconcileTechnique drops a technique that no longer fits');
const rc2 = { exId: 'db-curl', intensity: 'regular', technique: { id: 'slow-neg' } };
ok(WT.reconcileTechnique(rc2) === false && rc2.technique, 'reconcileTechnique keeps a fitting one');

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
