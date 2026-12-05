/* Cross-feature integration: one set followed through its whole life with every new piece involved —
 * plan (technique) → log (per-set override, rest-pause mini-sets) → finish (records) → history and like-for-like
 * comparison → next placeholder basis and recommendation → repeat workout → backup round trip → reload/upgrade,
 * with untyped (legacy) history and Apple Watch data alongside. Also: workout descriptions never change data,
 * biometrics never change generation, RENPHO body samples unaffected.
 * Run: node tests/integration.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./clock').freezeAt(20, 0);
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'analytics.js', 'describe.js', 'health.js', 'biometrics.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
const clone = (x) => JSON.parse(JSON.stringify(x));
let seed = 7;
Math.random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ago = (d, h = 17) => { const x = new Date(Date.now() - d * 864e5); x.setHours(h, 0, 0, 0); return x.toISOString(); };

WT.load();
WT.resetAll();
WT.db.profile.unit = 'lb';
const EX = 'cable-fly'; // isolation, cable: suits rest-pause at regular
ok(WT.ex(EX) && WT.TECH['rest-pause'].suits(WT.ex(EX), 'regular'), 'fixture: rest-pause suits a regular cable fly');

/* Legacy history (logged before set types existed) and an earlier Heavy session */
const legacy = { id: 'legacy1', type: 'chest', title: 'Old', startedAt: ago(20, 16), endedAt: ago(20, 17), durationSec: 3000, prs: [], totals: { sets: 2, volume: 0 },
  exercises: [{ uid: 'l1', exId: EX, name: 'x', targetSets: 2, repMin: 8, repMax: 12, sets: [{ w: '60', r: '10', done: true }, { w: '60', r: '9', done: true }] }] };
const heavy = { id: 'heavy1', type: 'chest', title: 'Heavy', startedAt: ago(10, 16), endedAt: ago(10, 17), durationSec: 3000, prs: [], totals: { sets: 3, volume: 0 },
  exercises: [{ uid: 'h1', exId: EX, name: 'x', intensity: 'heavy', targetSets: 3, repMin: 5, repMax: 8, sets: [{ w: '80', r: '6', done: true }, { w: '80', r: '6', done: true }, { w: '80', r: '5', done: true }] }] };
WT.db.history.push(legacy, heavy);
const legacyBefore = JSON.stringify(legacy);

/* RENPHO body samples and Apple Watch data alongside */
const now = Date.now();
let body = '';
for (let i = 0; i < 20; i++) body += `Weight|${190 - i * 0.1}|lb|${new Date(now - i * 864e5 - 13 * 36e5).toISOString()}|RENPHO\n`;
WT.health.importText(body, 'paste');
const bodyBefore = JSON.stringify(WT.db.health.samples);
let bio = '';
for (let i = 0; i < 40; i++) bio += `RestingHeartRate|${58 + (i % 3)}|count/min|${new Date(now - i * 864e5 - 12 * 36e5).toISOString()}|Apple Watch\n`;
WT.health.importText(bio, 'paste');

section('Plan → log → finish');
const plan = { id: 'p', type: 'chest', title: 'Chest', exercises: [Object.assign({ uid: 'u1', exId: EX, superset: null, slot: { label: 'Chest', m: ['chest'], p: null }, why: [] }, WT.prescribe(WT.ex(EX), 'regular'), { technique: { id: 'rest-pause', params: { mini: 2, rest: 15 } } })] };
const describedBefore = JSON.stringify(plan);
const d = WT.describeWorkout(plan);
ok(d && /rest-pause/i.test(d.focus), 'description names the technique: ' + (d && d.focus));
ok(JSON.stringify(plan) === describedBefore, 'describing the plan never changes it');
const sess = WT.sessionFromWorkout(plan);
const it = sess.exercises[0];
ok(it.intensity === 'regular' && it.technique && it.technique.id === 'rest-pause', 'session item keeps set type and technique');
ok(it.sets.every((s) => !s.stages), 'plain sets (rest-pause is not a staged set)');
it.sets[0] = Object.assign(it.sets[0], { w: '50', r: '10', done: true, mini: [{ r: '4', done: true }, { r: '3', done: true }] });
it.sets[1] = Object.assign(it.sets[1], { w: '50', r: '10', done: true, tech: { id: 'none' } });
it.sets.slice(2).forEach((s) => Object.assign(s, { w: '50', r: '9', done: true }));
WT.finishSession(sess);
WT.db.history.push(sess);
ok(sess.exercises[0].technique.id === 'rest-pause' && sess.exercises[0].sets[1].tech.id === 'none', 'saved: item technique and per-set override kept');
ok(sess.exercises[0].sets[0].mini.length === 2, 'saved: performed mini-sets kept');
const nSets = sess.exercises[0].sets.length;
const expVol = 50 * (10 + 4 + 3) + 50 * 10 + (nSets - 2) * 50 * 9;
ok(sess.totals.volume === expVol, `session volume includes minis (${sess.totals.volume} vs ${expVol})`);
ok(!sess.prs.some((p) => /Heaviest weight/.test(p.kind)), 'a lighter Regular set after Heavy is not an overall weight record');

section('History, comparison and records');
const h = WT.exerciseHistory(EX);
ok(h.map((x) => x.setType).join() === 'legacy,heavy,regular', 'history keeps legacy, heavy and regular entries in order');
ok(JSON.stringify(WT.db.history[0]) === legacyBefore, 'legacy session untouched (no set type invented)');
const last = h[2];
ok(last.sets[0].tech && last.sets[0].tech.id === 'rest-pause' && last.sets[1].tech === null, 'flat sets carry effective technique (override → none)');
ok(WT.comparability(h[1], h[2]) === 'contextual', 'heavy vs regular: contextual');
ok(WT.comparability(h[0], h[2]) === 'contextual', 'legacy vs regular: contextual');
const pr = WT.personalRecords(EX);
ok(pr.heaviest.w === 80 && pr.byType.regular && pr.byType.regular.heaviest.w === 50, 'overall record 80 (heavy); best regular 50');
ok(pr.reps.r === 10, 'rep record ignores rest-pause minis (10, not 17)');

section('Next time: same type and technique');
const rec = WT.recommend(EX, { repMin: it.repMin, repMax: it.repMax, sets: it.targetSets, intensity: 'regular', technique: { id: 'rest-pause', params: { mini: 2, rest: 15 } } });
ok(rec && rec.comparability === 'direct', 'recommendation compares with the regular rest-pause session: ' + (rec && rec.headline));
ok(!(rec.weight >= 80), 'never suggests the heavy weight for a regular set');
const recH = WT.recommend(EX, { repMin: 5, repMax: 8, sets: 3, intensity: 'heavy', technique: null });
ok(recH && (recH.basis ? recH.basis.sets[0].w === 80 : true), 'a heavy plan is based on heavy history');
const recSlow = WT.recommend(EX, { repMin: 8, repMax: 12, sets: 3, intensity: 'regular', technique: { id: 'slow-neg', params: { ecc: 4 } } });
ok(recSlow && recSlow.action !== 'increase' && recSlow.action !== 'decrease', 'different technique: flagged, never an increase / decrease: ' + (recSlow && recSlow.action));

section('Repeat, backup, reload');
const rep = WT.workoutFromSession(sess);
ok(rep.exercises[0].technique && rep.exercises[0].technique.id === 'rest-pause' && rep.exercises[0].intensity === 'regular', 'repeat workout carries set type and technique');
const backup = WT.exportData();
ok(!/ghp_|github_pat_|authorization/i.test(backup), 'backup holds no token or auth header');
const dbBefore = clone(WT.db);
WT.resetAll();
WT.importData(backup, 'replace');
ok(JSON.stringify(WT.db.history) === JSON.stringify(dbBefore.history), 'history identical after backup → restore');
ok(JSON.stringify(WT.db.health.samples) === bodyBefore, 'RENPHO body samples identical after restore');
ok(WT.db.health.bio && WT.db.health.bio.rhr.length === 40, 'Apple Watch data restored');
localStorage.setItem('wt.data.v1', JSON.stringify(dbBefore));
WT.load();
ok(WT.db.version === 8 && JSON.stringify(WT.db.history) === JSON.stringify(dbBefore.history), 'reload / upgrade path leaves the new fields and legacy logs byte-identical');
WT.importData(backup, 'merge');
ok(WT.db.history.length === dbBefore.history.length && WT.db.health.bio.rhr.length === 40, 'merge import adds no duplicate sessions or heart-rate readings');

section('Isolation');
const gen = (withBio) => {
  const saved = WT.db.health.bio;
  if (!withBio) delete WT.db.health.bio;
  seed = 99;
  const w = WT.generate(WT.defaultSettings('push'));
  if (!withBio) WT.db.health.bio = saved;
  return JSON.stringify(w.exercises.map((i) => [i.exId, i.intensity, i.sets, i.repMin, i.repMax, i.technique || null]));
};
ok(gen(true) === gen(false), 'generated workout identical with and without Apple Watch data');
ok(JSON.stringify(WT.db.health.samples) === bodyBefore, 'body samples unchanged by Apple Watch import');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
