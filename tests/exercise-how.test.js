/* Exercise descriptions ("how to do it"): every built-in exercise has one, it is specific about the movement
 * pattern, variations are told apart, custom exercises are covered, and generated workouts inherit them.
 * Run: node tests/exercise-how.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./clock');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
WT.load();

const B = WT.BUILTIN_EXERCISES;
console.log(`Coverage: ${B.length} built-in exercises`);
B.forEach((e) => {
  const t = WT.exHow(WT.ex(e.id));
  ok(typeof e.how === 'string' && e.how.trim().length > 0, `${e.id}: has a description`);
  ok(t.length >= 80 && t.length <= 420, `${e.id}: brief but specific (${t.length} chars)`);
  const sentences = t.split(/(?<=[.!?])\s+(?=[A-Z“])/).length;
  ok(sentences <= 4, `${e.id}: at most 4 sentences (${sentences})`);
  ok(!/undefined|null|TODO|\s{2}/.test(t), `${e.id}: no placeholder text or double spaces`);
});

console.log('Duplicates and conflicts');
const byText = {};
B.forEach((e) => (byText[e.how] = byText[e.how] || []).push(e.id));
ok(Object.values(byText).every((v) => v.length === 1), 'no two exercises share a description: ' + JSON.stringify(Object.values(byText).filter((v) => v.length > 1)));
const byName = {};
B.forEach((e) => (byName[e.name.toLowerCase()] = byName[e.name.toLowerCase()] || []).push(e.id));
ok(Object.values(byName).every((v) => v.length === 1), 'no duplicate exercise names (so no conflicting instructions)');

console.log('Movement pattern is explicit');
// Every description must say how the limbs work: together, alternating, one side at a time, or what one rep / the hold is.
const PAT = {
  oneSide: /then switch|then turn around and switch|per (arm|leg|side|hand)|then switch hands|switch hands and repeat|then switch which hand/i,
  alternating: /alternat|take turns|the other (arm|leg|side|hand)|switch (legs|hands|sides)|each (tap|side|kick|step|landing|knee|arm|touch|lift)|one rep = (both|one)|left \+ right|both sides/i,
  together: /\bboth\b|together/i,
  // Gripped with both hands on one implement (barbell, bar, rope, handle), or both hands / feet planted: no left-right ambiguity.
  twoHanded: /barbell|EZ bar|the bar\b|pull-up bar|parallel (bars|handles)|\brope\b|straight bar|close-grip|V or neutral|both hands|hands (on|flat on|behind|together|slightly|shoulder-width|very wide|by)|hands? on the floor|knees bent and feet flat|ankles (anchored|under)|feet (flat|on the platform|wide)/i,
  whole: /hold (that|for|the)|for the (target|planned) time|log (your )?(total )?time|each [\w-]+( [\w-]+)? (is|counts as) one rep|is one rep|= one rep|one rep = /i,
};
const unclassified = B.filter((e) => !Object.values(PAT).some((re) => re.test(e.how)));
ok(!unclassified.length, 'every description states its movement pattern: ' + unclassified.map((e) => e.id).join(', '));

// Exercises done one side at a time: the description must say the rep (or time) target is per side.
const ONE_SIDE = ['cable-decline-press', 'mb-pushup', 'single-arm-pulldown', 'single-arm-cable-row', 'db-row', 'kroc-row', 'single-leg-rdl', 'single-arm-cable-press',
  'cable-lateral-raise', 'lean-away-lateral', 'bayesian-curl', 'concentration-curl', 'db-preacher-curl', 'single-arm-pushdown', 'cable-kickback', 'bulgarian-split-squat',
  'db-step-up', 'single-leg-glute-bridge', 'single-leg-calf-raise', 'copenhagen-plank', 'cable-glute-kickback', 'cable-leg-curl', 'cable-hip-adduction', 'side-plank',
  'cable-woodchop', 'pallof-press', 'mb-rotational-toss', 'db-side-bend', 'suitcase-carry', 'staggered-pushup', 'one-arm-pushup', 'self-resisted-curl', 'leg-resisted-curl',
  'split-squat', 'shrimp-squat', 'pistol-squat', 'donkey-kick', 'side-lying-abduction', 'side-lying-adduction', 'side-plank-hip-dip'];
ONE_SIDE.forEach((id) => ok(/per (arm|leg|side|hand)/i.test(WT.ex(id).how), `${id}: one side at a time, target per side`));
// Alternating exercises: the description says they alternate and what one rep is.
const ALT = {
  'alt-db-curl': /take turns|per arm/, 'cross-body-hammer': /alternate arms.*per arm/i, 'renegade-row': /one row with each arm = one rep/, 'archer-pushup': /alternate sides.*each lowering counts as one rep/i,
  'bird-dog': /one rep = both sides/i, 'dead-bug': /one rep = both sides/i, 'lateral-lunge': /one rep = one lunge to each side/i, 'cossack-squat': /one rep = one squat to each side/i,
  'db-walking-lunge': /each step counts as one rep/i, 'walking-lunge': /each step counts as one rep/i, 'db-snatch': /switch hands each rep; each lift counts as one rep/i,
  'bicycle-crunch': /each side counts as one rep/i, 'flutter-kick': /each kick counts as one rep/i, 'mountain-climber': /each knee drive counts as one rep/i,
  'shoulder-tap': /each tap counts as one rep/i, 'pike-shoulder-tap': /each tap counts as one rep/i, 'heel-taps': /each tap counts as one rep/i, 'skater-jumps': /each landing counts as one rep/i,
  'jump-lunge': /each landing counts as one rep/i, swimmer: /each arm movement counts as one rep/i, 'mb-russian-twist': /each touch counts as one rep/i, 'bw-russian-twist': /each touch counts as one rep/i,
  'windshield-wiper': /each side counts as one rep/i, 'spiderman-pushup': /switch legs.*each push-up counts as one rep/i, 't-pushup': /other side.*one rep/i,
};
Object.entries(ALT).forEach(([id, re]) => ok(re.test(WT.ex(id).how), `${id}: alternating pattern and rep count stated`));
// Two-dumbbell movements say whether the arms move together or alternate.
B.filter((e) => /a dumbbell in each hand/i.test(e.how)).forEach((e) => ok(/both|together|take turns|alternate|the other/i.test(e.how), `${e.id}: two dumbbells — together or alternating is stated`));

console.log('Variations are told apart');
const has = (id, re) => ok(re.test(WT.ex(id).how), `${id}: ${re}`);
has('db-bench-press', /flat on a bench/i); has('db-incline-press', /30°/); has('db-decline-press', /decline/i);
has('db-fly', /flat on a bench/i); has('db-incline-fly', /30°/); has('db-decline-fly', /decline/i);
has('bb-bench-press', /flat bench/i); has('bb-incline-press', /incline/i); has('bb-decline-press', /decline/i);
has('incline-pushup', /hands on a bench|both hands on a bench/i); has('decline-pushup', /feet on a bench/i);
has('cable-fly', /chest height/i); has('cable-fly-high-low', /above head height.*down/i); has('cable-fly-low-high', /lowest position.*up/i);
has('pullup', /overhand/i); has('chinup', /underhand/i); has('neutral-pullup', /palms facing each other/i);
has('db-curl', /together/i); has('alt-db-curl', /take turns/i); has('hammer-curl', /palms facing each other/i); has('db-reverse-curl', /overhand/i); has('zottman-curl', /rotate/i);
has('chest-dip', /lean/i); has('triceps-dip', /upright/i);
has('db-lateral-raise', /both arms/i); has('cable-lateral-raise', /per arm/i); has('seated-lateral-raise', /sit/i);
has('reverse-lunge', /step one foot back/i); has('forward-lunge', /step one foot forward/i); has('curtsy-lunge', /diagonally behind/i);
has('hindu-pushup', /push the hips straight back up/i); has('dive-bomber-pushup', /reverse the same path/i);
has('face-pull', /rope/i); has('cable-reverse-fly', /cross the cables/i);
has('reverse-grip-db-press', /underhand/i); has('close-grip-db-press', /palms facing each other/i);

console.log('Generated workouts inherit descriptions');
let items = 0, missing = 0;
for (const t of WT.WORKOUT_TYPES) for (let r = 0; r < 25; r++) {
  const s = WT.defaultSettings(t.id); if (t.id === 'custom') s.targets = ['chest', 'back', 'quads', 'abs'];
  WT.generate(s).exercises.forEach((i) => { items++; if (!WT.exHow(WT.ex(i.exId))) missing++; });
}
ok(items > 500 && missing === 0, `${items} generated exercises, ${missing} without a description`);
const bw = WT.generate(Object.assign(WT.defaultSettings('full'), { equipment: ['bw'] }));
ok(bw.exercises.every((i) => WT.exHow(WT.ex(i.exId))), 'no-equipment workouts too');
ok(!JSON.stringify(WT.db).includes('"how"'), 'descriptions are looked up live, not copied into saved data');

console.log('Custom exercises and overrides');
WT.db.customExercises.push({ id: 'custom-old', name: 'Landmine Press', primary: 'chest', secondary: [], equipment: ['bb'], category: 'compound', pattern: 'h-push', difficulty: 'beginner', intensities: ['standard'], intensity: 'standard', repMin: 8, repMax: 12, rest: 60, load: 'bb', tags: [], cue: 'Old instructions text.', sets: 3 });
WT.db.customExercises.push({ id: 'custom-new', name: 'Band Pull-Apart', primary: 'rear-delts', secondary: [], equipment: ['bw'], category: 'isolation', pattern: 'rear-fly', difficulty: 'beginner', intensities: ['standard'], intensity: 'standard', repMin: 12, repMax: 20, rest: 45, load: 'bw', tags: [], how: 'Hold a band at shoulder height and pull both ends apart.', cue: 'Keep the ribs down.', sets: 3 });
WT.db.customExercises.push({ id: 'custom-none', name: 'Mystery', primary: 'chest', secondary: [], equipment: ['bw'], category: 'isolation', pattern: 'fly', difficulty: 'beginner', intensities: ['standard'], intensity: 'standard', repMin: 8, repMax: 12, rest: 60, load: 'bw', tags: [], sets: 3 });
WT.db.overrides['pushup'] = { how: 'My own push-up notes.' };
WT.rebuildExercises();
ok(WT.exHow(WT.ex('custom-old')) === 'Old instructions text.', 'a custom exercise saved before descriptions shows its Instructions');
ok(WT.exHow(WT.ex('custom-new')) === 'Hold a band at shoulder height and pull both ends apart.', 'a custom exercise shows its own description');
ok(WT.exHow(WT.ex('custom-none')) === '', 'a custom exercise without one shows nothing (no placeholder)');
ok(WT.exHow(WT.ex('pushup')) === 'My own push-up notes.', 'an edited built-in description wins');
ok(WT.exHowSteps(WT.ex('db-curl')).length >= 2 && WT.exHowSteps(WT.ex('db-curl')).join(' ') === WT.exHow(WT.ex('db-curl')), 'description splits into bullet steps without losing text');
ok(WT.exHow(null) === '' && WT.exTip(null) === '', 'missing exercise → empty');

console.log('Extra tips are not repeats');
ok(WT.exTip(WT.ex('hammer-curl')) && /brachialis/.test(WT.exTip(WT.ex('hammer-curl'))), 'a cue that adds something is offered as a tip');
ok(WT.exTip(WT.ex('burpee')) === '', 'a cue the description already covers is not repeated');
ok(WT.exTip(WT.ex('db-bench-press')) === '', 'no cue → no tip');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
