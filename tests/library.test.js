/* Node tests: exercise library quality and the demonstration mapping (library audit).
 *  - library integrity: unique ids and names, valid muscles / equipment / patterns
 *  - flat, incline and decline bench press are separate exercises the generator treats as different movements
 *  - every mapped demonstration file exists and is a real image; no drawing is silently shared between
 *    different movements; mappings corrected in the audit stay corrected
 *  - generation, swapping and old saved workouts still work
 * node tests/library.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'media.js']) vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };
WT.load();
const B = WT.BUILTIN_EXERCISES;
const M = WT.MEDIA;

console.log('Library integrity');
{
  const ids = B.map((e) => e.id);
  ok(new Set(ids).size === ids.length, 'exercise ids are unique');
  const names = B.map((e) => e.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  const dupNames = names.filter((n, i) => names.indexOf(n) !== i);
  ok(dupNames.length === 0, 'exercise names are unique: ' + dupNames.join(', '));
  B.forEach((e) => {
    ok(WT.MUSCLES[e.primary], 'primary muscle is known: ' + e.id);
    ok(!e.secondary.includes(e.primary), 'primary is not repeated as secondary: ' + e.id);
    ok(e.secondary.every((m) => WT.MUSCLES[m]), 'secondary muscles are known: ' + e.id);
    ok(e.equipment.length && e.equipment.every((q) => WT.EQUIPMENT[q]), 'equipment keys are known: ' + e.id);
    ok(WT.PATTERNS[e.pattern], 'movement pattern is known: ' + e.id);
    ok(e.name === e.name.trim() && !/\s{2}/.test(e.name), 'name is tidy: ' + e.id);
    // Equipment named in the exercise must be required by it.
    if (/^Barbell |Barbell /.test(e.name)) ok(e.equipment.includes('bb'), 'barbell exercise needs a barbell: ' + e.id);
    if (/Dumbbell/.test(e.name) && !/Glute-Bridge/.test(e.name)) ok(e.equipment.includes('db'), 'dumbbell exercise needs dumbbells: ' + e.id);
    if (/^Cable |Cable /.test(e.name)) ok(e.equipment.includes('cable') || e.equipment.includes('lat') || e.equipment.includes('row'), 'cable exercise needs a cable: ' + e.id);
    if (/Medicine Ball/.test(e.name)) ok(e.equipment.includes('mb'), 'medicine-ball exercise needs a medicine ball: ' + e.id);
    if (/Machine/.test(e.name) && !/Rowing Machine/.test(e.name)) ok(e.equipment.includes('machine'), 'machine exercise needs a machine: ' + e.id);
  });
  const free = B.filter(WT.isEquipmentFree);
  ok(free.length >= 90, `${free.length} exercises need no equipment at all`);
  ['chest', 'lats', 'upper-back', 'front-delts', 'side-delts', 'rear-delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'obliques', 'lower-back', 'adductors', 'cardio'].forEach((m) =>
    ok(free.some((e) => e.primary === m || e.secondary.includes(m)), 'equipment-free option trains ' + m));
}

console.log('Bench press: flat, incline and decline are separate exercises');
{
  const trio = [
    ['bb-bench-press', 'Barbell Bench Press', 'h-push', 'bb'],
    ['bb-incline-press', 'Incline Barbell Bench Press', 'incline-push', 'bb'],
    ['bb-decline-press', 'Decline Barbell Bench Press', 'decline-push', 'bb'],
    ['db-bench-press', 'Dumbbell Bench Press', 'h-push', 'db'],
    ['db-incline-press', 'Incline Dumbbell Press', 'incline-push', 'db'],
    ['db-decline-press', 'Decline Dumbbell Press', 'decline-push', 'db'],
  ];
  trio.forEach(([id, name, pattern, load]) => {
    const e = WT.ex(id);
    ok(e && e.builtin, id + ' exists');
    if (!e) return;
    ok(e.name === name, `${id} is named "${name}"`);
    ok(e.pattern === pattern, `${id} has pattern ${pattern}`);
    ok(e.primary === 'chest' && e.secondary.includes('triceps') && e.secondary.includes('front-delts'), id + ': chest, with triceps and front delts');
    ok(e.equipment.includes(load) && e.equipment.includes('bench'), id + ' needs a bench and its weight');
    ok(e.category === 'compound' && e.intensities.includes('heavy'), id + ' is a compound lift eligible for heavy work');
    ok(WT.demoFor(id), id + ' has a demonstration');
  });
  ok(WT.ex('bb-decline-press').tags.includes('lower-chest') && WT.ex('bb-incline-press').tags.includes('upper-chest') && !WT.ex('bb-bench-press').tags.some((t) => /chest/.test(t)), 'emphasis tags: decline → lower chest, incline → upper chest, flat → none');
  ok(WT.ex('bb-decline-press').cue && /decline/i.test(WT.ex('bb-decline-press').cue), 'decline press has its own instructions');
  const assets = ['bb-bench-press', 'bb-incline-press', 'bb-decline-press'].map((id) => M.map[id].slice(0, 2).join(':'));
  ok(new Set(assets).size === 3, 'flat, incline and decline barbell presses each show their own drawing: ' + assets.join(', '));
  ok(M.map['bb-decline-press'][0] === 'ek' && M.map['bb-decline-press'][1] === '0051', 'decline barbell press uses Everkinetic 0051 (Bench Press: Barbell (Decline))');
  ok(M.map['db-decline-press'][1] === '0052' && M.map['db-bench-press'][1] === '0055' && M.map['db-incline-press'][1] === '0061', 'dumbbell flat / incline / decline keep their own drawings');
}

console.log('Demonstrations: files');
{
  const files = M.files();
  files.forEach((f) => {
    const p = path.join(ROOT, f);
    ok(fs.existsSync(p), 'frame exists: ' + f);
    if (!fs.existsSync(p)) return;
    const buf = fs.readFileSync(p);
    ok(buf.length > 500 && buf.length < 80000, 'frame size is sane (' + buf.length + ' B): ' + f);
    if (f.endsWith('.webp')) ok(buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP', 'frame is a WebP image: ' + f);
    if (f.endsWith('.svg')) ok(/^<svg[^>]*viewBox="[-\d. ]+"/.test(buf.toString('utf8')), 'frame is an SVG with a viewBox: ' + f);
  });
  // Every frame on disk is used (no stale files left behind after a remap).
  const used = new Set(files);
  ['everkinetic', 'workout-guide', 'open-exercise-illustrations', 'repdb'].forEach((dir) =>
    fs.readdirSync(path.join(ROOT, 'media', dir)).filter((f) => /\.(webp|svg)$/.test(f)).forEach((f) => ok(used.has(`media/${dir}/${f}`), 'frame file is used by a mapping: ' + dir + '/' + f)));
  // RepDB's license requires its credit; check the sources stay attributed.
  ok(M.sources.rdb.credit && /RepDB/.test(M.sources.rdb.credit), 'RepDB credit text present');
  const att = JSON.parse(fs.readFileSync(path.join(ROOT, 'media', 'workout-guide', 'attribution.json'), 'utf8'));
  const wgIds = new Set(Object.values(M.map).concat(Object.values(M.variations)).filter(([s]) => s === 'wg').map(([, id]) => id));
  Object.keys(att).forEach((id) => ok(wgIds.has(id), 'Workout Guide attribution entry is for a drawing in use: ' + id));
}

console.log('Demonstrations: mapping quality');
{
  // A drawing may be shared only by exercises that are the same movement.
  const SAME_MOVEMENT = [
    ['db-row', 'kroc-row'], // the Kroc row is a high-rep one-arm dumbbell row
    ['interval-run', 'outdoor-run'], // both are running; one is paced in intervals
  ];
  const byAsset = {};
  Object.entries(M.map).forEach(([ex, [s, id]]) => (byAsset[s + ':' + id] = byAsset[s + ':' + id] || []).push(ex));
  Object.entries(byAsset).filter(([, v]) => v.length > 1).forEach(([asset, exs]) =>
    ok(SAME_MOVEMENT.some((g) => exs.every((e) => g.includes(e))), `drawing ${asset} is shared only by the same movement: ${exs.join(', ')}`));
  // Mappings corrected in the audit must not come back.
  const REJECTED = {
    'sissy-squat': 'ek:0158', // a supported, plate-loaded deep squat — not a sissy squat
    crunch: 'ek:0291', // calves up on a bench; Forge's crunch is on the floor
    'single-leg-calf-raise': 'wg:single-leg-calf-raise', // on a raised stand; Forge's is on the floor
    'lat-pulldown': 'wg:wide-grip-lat-pulldown', // belongs to the wide-grip pulldown
    'bw-russian-twist': 'oei:russian-twists', // holds a medicine ball
    'freestanding-hspu': 'rdb:handstand-push-ups', // on parallettes
    'close-grip-pushup': 'rdb:close-grip-push-ups', // hands touching (a diamond push-up)
    'explosive-pushup': 'rdb:plyo-push-up', // the figure pops up to standing
    'flutter-kick': 'rdb:flutter-kicks', // propped on the elbows
    'calf-raise': 'oei:calf-raises', // on a step
  };
  Object.entries(REJECTED).forEach(([ex, asset]) => ok(!M.map[ex] || M.map[ex].slice(0, 2).join(':') !== asset, `${ex} does not use the rejected drawing ${asset}`));
  // Equipment shown must be equipment the exercise uses: equipment-free exercises never map to machine / barbell drawings.
  B.filter(WT.isEquipmentFree).forEach((e) => M.map[e.id] && ok(!/machine|barbell|smith|cable|parallette/i.test(M.map[e.id][1]), 'equipment-free exercise shows no equipment: ' + e.id));
  // A single frame is only used for holds and steady positions, where it is labelled "Still image".
  Object.entries(M.map).filter(([, [, , n]]) => n === 1).forEach(([id]) => {
    const e = WT.ex(id);
    ok(e.load === 'time' || e.load === 'cardio', 'single-frame demonstration is a hold or a run: ' + id);
  });
  const covered = B.filter((e) => WT.demoFor(e.id)).length;
  console.log(`  ${covered} of ${B.length} built-in exercises have a demonstration; ${B.length - covered} show the placeholder`);
  ok(covered >= 211, 'coverage did not regress');
  ok(WT.demoFor('floor-dip', 'straight-legs').frames[0].includes('reverse-plank-dips') && WT.demoFor('floor-dip').frames[0].includes('crab-dips'), 'floor dip: straight-leg variation has its own drawing');
}

console.log('Generator: the three bench angles are different movements');
{
  const s = Object.assign(WT.defaultSettings('chest'), { equipment: ['bb', 'bench', 'db', 'cable', 'bw', 'dip'] });
  let decline = 0, inLowerSlot = 0, sameTwice = 0;
  const N = 150;
  for (let i = 0; i < N; i++) {
    const w = WT.generate(s);
    const ids = w.exercises.map((e) => e.exId);
    if (new Set(ids).size !== ids.length) sameTwice++;
    const d = w.exercises.find((e) => e.exId === 'bb-decline-press');
    if (d) { decline++; if (d.slot && (d.slot.p || []).includes('decline-push')) inLowerSlot++; }
  }
  ok(sameTwice === 0, 'no exercise appears twice in a workout');
  ok(decline >= N * 0.08, `decline barbell press is chosen on chest days with a barbell (${decline}/${N})`);
  ok(decline === 0 || inLowerSlot / decline > 0.8, `…mostly for the lower-chest press slot (${inLowerSlot}/${decline})`);
  const noBar = Object.assign(WT.defaultSettings('chest'), { equipment: ['db', 'bench', 'cable', 'bw'] });
  let leaked = 0;
  for (let i = 0; i < 60; i++) leaked += WT.generate(noBar).exercises.filter((e) => WT.ex(e.exId).equipment.includes('bb')).length;
  ok(leaked === 0, 'without a barbell no barbell press is generated');
  const bwOnly = Object.assign(WT.defaultSettings('chest'), { equipment: ['bw'] });
  let bwBad = 0;
  for (let i = 0; i < 40; i++) bwBad += WT.generate(bwOnly).exercises.filter((e) => !WT.isEquipmentFree(WT.ex(e.exId))).length;
  ok(bwBad === 0, 'bodyweight-only chest days use only equipment-free exercises');
}

console.log('Swapping');
{
  const s = Object.assign(WT.defaultSettings('chest'), { equipment: ['bb', 'bench', 'db', 'cable', 'bw', 'dip'] });
  const w = WT.generate(s);
  const item = w.exercises[0];
  Object.assign(item, { exId: 'bb-bench-press' });
  w.exercises = w.exercises.filter((e, i) => i === 0 || !/^bb-(incline|decline)-press$/.test(e.exId));
  const alts = WT.alternatives(w, item.uid, { wide: true });
  const ids = alts.map((a) => a.ex.id);
  ok(ids.includes('bb-incline-press') && ids.includes('bb-decline-press'), 'flat bench can be swapped for the incline or decline barbell press');
  const dec = alts.find((a) => a.ex.id === 'bb-decline-press');
  ok(dec && dec.samePattern === false, 'decline press is offered as a different movement pattern, not the same exercise');
  WT.applySwap(item, 'bb-decline-press');
  ok(item.exId === 'bb-decline-press' && item.name === 'Decline Barbell Bench Press' && item.repMin > 0, 'swap writes the new exercise, name and prescription');
  ok(WT.demoFor(item.exId).frames.every((f) => fs.existsSync(path.join(ROOT, f))), 'swapped-in exercise has a loading demonstration');
  // Swapping every built-in exercise that has alternatives keeps a valid item.
  let bad = 0;
  ['crunch', 'sissy-squat', 'lat-pulldown', 'single-leg-calf-raise', 'calf-raise', 'v-up', 'reverse-lunge'].forEach((id) => {
    const w2 = WT.generate(Object.assign(WT.defaultSettings('full'), { equipment: Object.keys(WT.EQUIPMENT) }));
    w2.exercises[0].exId = id;
    const a = WT.alternatives(w2, w2.exercises[0].uid, { wide: true });
    if (!a.length) bad++;
    else { WT.applySwap(w2.exercises[0], a[0].ex.id); if (!WT.ex(w2.exercises[0].exId)) bad++; }
  });
  ok(bad === 0, 'remapped exercises can still be swapped');
}

console.log('Saved workouts');
{
  // A workout saved before the audit: old display name, exercise ids unchanged.
  for (const k in mem) delete mem[k];
  const old = { id: 'h1', startedAt: new Date(Date.now() - 3 * 864e5).toISOString(), finishedAt: new Date(Date.now() - 3 * 864e5 + 3600e3).toISOString(), type: 'chest',
    exercises: [
      { uid: 'u1', exId: 'bb-incline-press', name: 'Incline Barbell Press', intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, sets: [{ w: 135, r: 10, done: true }] },
      { uid: 'u2', exId: 'crunch', name: 'Crunch', intensity: 'standard', targetSets: 3, repMin: 15, repMax: 25, sets: [{ w: 0, r: 20, done: true }] },
      { uid: 'u3', exId: 'sissy-squat', name: 'Sissy Squat', intensity: 'standard', targetSets: 3, repMin: 10, repMax: 15, sets: [{ w: 0, r: 12, done: true }] },
    ] };
  mem['wt.data.v1'] = JSON.stringify({ version: 8, history: [old] });
  WT.load();
  ok(WT.db.history.length === 1 && WT.db.history[0].exercises.length === 3, 'old workout loads unchanged');
  ok(WT.itemName(WT.db.history[0].exercises[0]) === 'Incline Barbell Bench Press', 'renamed exercise shows its current name in history');
  ok(WT.db.history[0].exercises.every((e) => WT.ex(e.exId) && WT.demoFor(e.exId)), 'every exercise in the old workout resolves and has a demonstration');
}

console.log('Notes using old or new names');
{
  const target = (t) => (WT.parseNote(t, {}).find((s) => s.target.type === 'exercise') || { target: {} }).target.key;
  ok(target('I hate incline barbell press') === 'bb-incline-press', 'old name "incline barbell press" still means the incline barbell bench press');
  ok(target('I hate the incline barbell bench press') === 'bb-incline-press', 'new name resolves');
  ok(target('decline barbell bench press hurts my shoulder') === 'bb-decline-press', 'decline barbell bench press resolves to its own exercise');
  ok(target('love the barbell bench press') === 'bb-bench-press', 'flat barbell bench press resolves to the flat press');
  ok(target('kroc rows are too easy') === 'kroc-row', 'kroc row still resolves');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
