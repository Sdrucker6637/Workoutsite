/* Overall Progress (fitness intelligence) — independent QA scenarios: node tests/intel.test.js
 * Drives js/intel-training.js, js/intel.js and js/intel-data.js through REAL stored data (WT.db history, Apple Health
 * samples via B.importText, food via N.addItems) and WT.intel.current(), never only hand-built snapshots.
 * Mock data only. Run at several times of day: FORGE_TEST_TIME=00:10 / 12:00 / 23:50 node tests/intel.test.js
 * DEBUG=1 prints the generated text of every scenario. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const clock = require('./clock').freezeAt(20, 0); // fixtures say "N days ago at 07:05": pin the time of day
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
// Every non-UI script, in index.html order (so a new dependency of the intel files is caught here too)
const FILES = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').match(/js\/[a-z0-9-]+\.js/g).filter((f) => !/views-|\/ui\.js|scan|media|icons|charts|vendor|lookup/.test(f));
for (const f of FILES) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const WT = globalThis.WT, B = WT.health, N = WT.nut, IN = WT.intel;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
const DEBUG = !!process.env.DEBUG;
const DAY = 864e5;
const clone = (x) => JSON.parse(JSON.stringify(x));
let seed = 11;
Math.random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* ───────── fixtures ───────── */
// A local time `daysAgo` days back at h:m. When that time hasn't come yet today, it still falls TODAY (at the same
// fraction of the elapsed day), so readings never jump to another day near midnight (see tests/body.test.js).
const at = (daysAgo, h = 7, m = 5) => {
  const d = new Date(Date.now() - daysAgo * DAY);
  d.setHours(h, m, 0, 0);
  if (daysAgo > 0 || d <= Date.now() - 6e5) return d;
  const midnight = new Date(Date.now()); midnight.setHours(0, 0, 0, 0);
  return new Date(+midnight + (Date.now() - 60e3 - midnight) * ((h * 60 + m) / 1440));
};
const iso = (d) => d.toISOString();
const dayKey = (d) => N.dayKey(d);
const today = () => dayKey(new Date());
function reset(goals) {
  WT.resetAll();
  WT.db.profile.unit = 'lb';
  WT.db.profile.goals = goals || ['Reduce body fat and get leaner'];
  WT.db.profile.proteinTarget = 160;
  WT.db.profile.strengthPerWeek = 3;
  WT.db.profile.runsPerWeek = 0;
  B.invalidate();
  IN.invalidate();
}
/** RENPHO history, one reading a day for `days` days ending yesterday (dayIndex 0 = oldest). fn → { w lb, fat %, lean lb } */
function weighIns(days, fn, opts = {}) {
  const lines = ['forge-health|1|' + iso(new Date())];
  for (let i = 0; i < days; i++) {
    if (opts.skip && opts.skip(i)) continue;
    const d = at(days - i + (opts.endAgo || 0));
    const v = fn(i);
    const noise = opts.noise ? Math.sin(i * 2.3) * opts.noise : 0;
    lines.push(`Weight|${(v.w + noise).toFixed(1)}|lb|${iso(d)}|RENPHO`);
    if (v.fat != null) lines.push(`Body Fat Percentage|${(v.fat / 100).toFixed(4)}|%|${iso(d)}|RENPHO`);
    if (v.lean != null) lines.push(`Lean Body Mass|${v.lean.toFixed(1)}|lb|${iso(d)}|RENPHO`);
  }
  B.importText(lines.join('\n'), 't');
  B.invalidate();
}
const UPPER = [['db-bench-press', 50], ['db-row', 55], ['db-shoulder-press', 35]];
const FULL = [['db-bench-press', 50], ['db-row', 55], ['goblet-squat', 60]];
/** Strength sessions every `every` days for `days` days; perf(daysAgo) multiplies the load. */
function training(days, perf, opts = {}) {
  const lifts = opts.lifts || FULL;
  const every = opts.every || 2; // every 2 days ≈ 3.5 a week: on plan for 3 a week
  for (let d = days; d >= (opts.until ?? 1); d -= every) {
    const t = at(d, 17);
    const exercises = lifts.map(([id, base]) => {
      const w = Math.round((base * perf(d)) / 2.5) * 2.5;
      return { uid: WT.uid(), exId: id, name: id, intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, rest: 90, effort: opts.effort || null, sets: [0, 1, 2].map(() => ({ w: String(w), r: '10', done: true })) };
    });
    WT.db.history.push({ id: 's' + d + '-' + WT.uid(), type: opts.type || 'full', title: 'Workout', startedAt: iso(t), endedAt: iso(new Date(t.getTime() + 3600e3)), durationSec: 3600, totals: { sets: 3 * lifts.length, volume: 1000 }, prs: [], exercises });
  }
  WT.db.history.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
}
/** Food: one entry per day for `days` days ending yesterday; p(i) grams of protein (null → day not logged). */
function food(days, p, opts = {}) {
  for (let i = 0; i < days; i++) {
    const g = p(i);
    if (g == null) continue;
    const k = N.addDays(today(), -(days - i));
    const items = [{ name: 'Meal', qty: 1, unit: 'serving', per: { p: g, cal: opts.cal ? opts.cal(i) : 2000, c: 200, f: 60 } }];
    if (!opts.single) items.push({ name: 'Snack', qty: 1, unit: 'serving', per: { p: 0, cal: 0, c: 0, f: 0 } });
    N.addItems(items, k);
  }
}
const run = (o) => IN.current(o);
const cats = (r) => r.categories;
/** Every human-readable string in a result. */
function strings(x, out = []) {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => strings(v, out));
  else if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => k !== 'sig' && strings(v, out));
  return out;
}
const allText = (r) => strings({ h: r.headline, s: r.summary, c: r.categories, t: r.trajectory, a: r.alignment, f: r.findings, x: r.actions, z: r.horizons, m: r.missing }).join('\n');
function dump(label, r) {
  if (!DEBUG) return;
  console.log(`\n  ── ${label}: [${r.headline.tone}] ${r.headline.text}\n     ${r.summary}`);
  Object.values(r.categories).forEach((c) => console.log(`     ${c.id.padEnd(9)} ${c.status.padEnd(9)} ${c.confidence.padEnd(12)} ${c.text}`));
  r.findings.forEach((f) => console.log(`     finding ${f.rule} s${f.severity} ${f.confidence}: ${f.text}`));
  r.actions.forEach((a) => console.log(`     action ${a.id} (${a.score}${a.stale ? ', stale' : ''}): ${a.text} — ${a.why}`));
  console.log('     daily:', r.horizons.daily.join(' | '), '\n     weekly:', r.horizons.weekly.join(' | '), '\n     monthly:', r.horizons.monthly.join(' | '));
  console.log(`     trajectory [${r.trajectory.status}]: ${r.trajectory.text}\n     alignment [${r.alignment.status}]: ${r.alignment.text}`);
}
const CONFS = ['sufficient', 'limited', 'insufficient', 'unavailable'];
const STATUSES = ['positive', 'on-track', 'neutral', 'attention', 'unknown'];
/** Invariants every assessment must satisfy. */
function invariants(r, label) {
  ok(r && r.categories, label + ': a result');
  if (!r || !r.categories) return;
  const ids = ['weight', 'body', 'nutrition', 'balance', 'strength', 'recovery'];
  ok(ids.every((id) => r.categories[id]), label + ': all six categories');
  ids.forEach((id) => {
    const c = r.categories[id];
    ok(CONFS.includes(c.confidence), `${label}: ${id} has a confidence state (${c.confidence})`);
    ok(STATUSES.includes(c.status), `${label}: ${id} has a valid status (${c.status})`);
    if (c.confidence === 'insufficient' || c.confidence === 'unavailable') {
      if (!c.stale) ok(c.status === 'unknown' && !c.text, `${label}: ${id} at ${c.confidence} makes no claim (status ${c.status}, text "${c.text}")`);
      ok(!!c.need, `${label}: ${id} at ${c.confidence} says what it needs`);
    }
  });
  ok(Array.isArray(r.actions) && r.actions.length <= 3, `${label}: at most 3 actions (${r.actions.length})`);
  ok(new Set(r.actions.map((a) => a.id)).size === r.actions.length, `${label}: action ids unique (${r.actions.map((a) => a.id)})`);
  ok(new Set(r.actions.map((a) => a.text)).size === r.actions.length, `${label}: action texts unique`);
  r.actions.forEach((a) => {
    const c = r.categories[a.category];
    ok(!c || a.stale || a.id === 'log-food' || a.id === 'log-weight' || c.confidence === 'sufficient' || c.confidence === 'limited', `${label}: action ${a.id} comes from a category with enough data (${a.category}: ${c && c.confidence})`);
  });
  const txt = allText(r);
  ok(!/\b(NaN|undefined|Infinity|null)\b|\[object/.test(txt), `${label}: no NaN / undefined / Infinity / null in text: ${(txt.match(/.*\b(NaN|undefined|Infinity|null)\b.*|.*\[object.*/) || [''])[0].slice(0, 160)}`);
  ok(!/\bmissed\b|\bskipped (a |your )?workout/i.test(txt), `${label}: never calls a day without a session "missed": ${(txt.match(/.*\bmissed\b.*/i) || [''])[0].slice(0, 160)}`);
  ok(!/\b0 kcal\b|\b0 g protein\b(?! logged so far)/.test(txt), `${label}: no unlogged day presented as zero intake`);
  ok(!/diagnos|disease|medical condition|obes/i.test(txt), `${label}: no medical claims`);
  ok(r.headline && typeof r.headline.text === 'string' && r.headline.text.length > 0 && r.headline.text.length <= 60, `${label}: headline ≤ 60 chars ("${r.headline && r.headline.text}")`);
  ok(['positive', 'neutral', 'attention'].includes(r.headline.tone), `${label}: headline tone valid`);
  ok(r.trajectory && /^(On course|Off course|Mixed so far|Not enough)[^]*\.$/.test(r.trajectory.text) && !/: \.|, \.| and \./.test(r.trajectory.text), `${label}: well-formed trajectory ("${r.trajectory && r.trajectory.text}")`);
  ok(JSON.stringify(r) === JSON.stringify(clone(r)), `${label}: result is plain JSON`);
  // Biometrics are information only: never the only cause of an action
  r.actions.forEach((a) => ok(!(a.evidence || []).length || (a.evidence || []).some((e) => !/resting h(eart )?r(ate)?/i.test(e)) || a.stale, `${label}: action ${a.id} has evidence other than resting HR`));
  // Body fat / lean are labelled as estimates wherever stated
  [r.categories.body.text].concat(r.categories.body.evidence || []).filter((s) => /body-fat|lean/i.test(s) && /\d/.test(s)).forEach((s) => ok(/estimate/i.test(s) || /\(scale/.test(s), `${label}: body-fat / lean figure labelled an estimate: ${s.slice(0, 120)}`));
}
const actionIds = (r) => r.actions.map((a) => a.id);
const findRules = (r) => r.findings.map((f) => f.rule);

/* ═════════ 0. Empty / fresh user ═════════ */
section('0. Fresh user: no data at all');
{
  reset([]);
  const r = run();
  dump('fresh', r);
  invariants(r, 'fresh');
  ok(Object.values(r.categories).every((c) => c.confidence === 'unavailable' && c.status === 'unknown'), 'fresh: every category unavailable');
  ok(r.actions.length === 0 && r.findings.length === 0, 'fresh: no actions, no findings');
  ok(r.goal.mode === 'general' && r.goal.source === 'none', 'fresh: no goal lines → general, source none');
}

/* ═════════ 1. Fat loss with lean preservation ═════════ */
section('1. Fat loss while lean mass and strength hold');
let base1;
{
  reset(['Reduce body fat and get leaner and more defined']);
  weighIns(30, (i) => ({ w: 190 - i * 0.1, fat: 24 - i * 0.07, lean: 144 + (i % 2) * 0.2 }), { noise: 0.3 });
  training(42, (d) => 1 + (42 - d) * 0.004);
  food(28, (i) => 165 + (i % 3) * 5);
  const r = run();
  base1 = r;
  dump('fat loss + lean kept', r);
  invariants(r, 'S1');
  const c = cats(r);
  ok(r.goal.mode === 'fat-loss' && /body fat/.test(r.goal.line), 'S1: goal read from the profile line');
  ok(c.weight.metrics.dir === 'down' && ['on-track', 'neutral'].includes(c.weight.status), `S1: weight down, on track or neutral (${c.weight.status}, ${c.weight.metrics.perWeekPct}%/wk)`);
  ok(c.body.metrics.fatDown === true && !c.body.metrics.leanLoss && c.body.status === 'positive', `S1: body fat estimate falling, lean not lost → positive (${c.body.status})`);
  ok(c.strength.metrics && c.strength.status === 'positive', `S1: strength improving (${c.strength.status}: ${c.strength.text})`);
  ok(c.nutrition.metrics.proteinState === 'consistent', `S1: protein consistent (${c.nutrition.metrics.proteinState})`);
  ok(r.headline.tone === 'positive', `S1: positive headline ("${r.headline.text}")`);
  ok(!actionIds(r).some((id) => ['ease-deficit', 'protein-consistency', 'eat-more', 'calorie-check', 'recovery-week'].includes(id)), `S1: no corrective nutrition/recovery action (${actionIds(r)})`);
  ok(findRules(r).includes('X11'), `S1: X11 "approach appears effective" finding (${findRules(r)})`);
}

/* ═════════ 2. Weight stable + recomposition ═════════ */
section('2. Weight stable while body fat falls (recomposition)');
{
  reset(['Lose fat and build muscle']);
  weighIns(30, (i) => ({ w: 180 + (i % 3) * 0.2, fat: 22 - i * 0.08, lean: 140 + i * 0.05 }), { noise: 0.4 });
  training(42, (d) => 1 + (42 - d) * 0.003);
  food(28, () => 170);
  const r = run();
  dump('recomp', r);
  invariants(r, 'S2');
  const c = cats(r);
  ok(r.goal.mode === 'fat-loss' && r.goal.secondary.includes('muscle-gain'), `S2: fat-loss with muscle-gain secondary (${r.goal.mode} / ${r.goal.secondary})`);
  ok(c.weight.metrics.dir === 'stable', `S2: weight stable (${c.weight.metrics.dir})`);
  ok(c.weight.status === 'on-track', `S2: stable weight counts as on track for recomposition (${c.weight.status})`);
  ok(findRules(r).includes('X2'), `S2: X2 recomposition finding (${findRules(r)})`);
  ok(!/plateau/i.test(r.headline.text) && !actionIds(r).includes('calorie-check'), 'S2: not treated as a plateau, no calorie-check');
  ok(r.trajectory.status === 'on-track', `S2: trajectory on track (${r.trajectory.status})`);
}

/* ═════════ 3. Weight loss with lean decline ═════════ */
section('3. Weight loss with the lean estimate falling');
{
  // 3a: protein inconsistent → X1 protein first
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 195 - i * 0.25, fat: 25 - i * 0.02, lean: 146 - i * 0.12 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.94));
  food(28, (i) => (i % 3 === 0 ? 160 : 95));
  const r = run();
  dump('loss + lean decline, protein low', r);
  invariants(r, 'S3a');
  const c = cats(r);
  ok(c.body.metrics.leanLoss === true, 'S3a: lean loss detected');
  ok(/estimate/.test(c.body.text) && /not proof/.test(c.body.text), `S3a: lean loss worded as a possible estimate change ("${c.body.text}")`);
  ok(r.actions[0] && r.actions[0].id === 'protein-consistency', `S3a: protein is the first action (${actionIds(r)})`);
  ok(findRules(r).includes('X1') || findRules(r).includes('X4'), `S3a: X1/X4 finding (${findRules(r)})`);
  // 3b: strength holding → X1b measurement variability, no muscle-loss alarm
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 195 - i * 0.2, fat: 25 - i * 0.01, lean: 146 - i * 0.1 }), { noise: 0.2 });
  training(42, (d) => 1 + (42 - d) * 0.004);
  food(28, () => 170);
  const r2 = run();
  dump('loss + lean decline, strength up', r2);
  invariants(r2, 'S3b');
  ok(findRules(r2).includes('X1b'), `S3b: X1b (bioimpedance variability) when strength holds (${findRules(r2)})`);
  ok(cats(r2).body.status !== 'attention', `S3b: body not flagged when strength holds (${cats(r2).body.status})`);
  ok(!actionIds(r2).includes('protein-consistency'), 'S3b: no protein action when protein is consistent');
}

/* ═════════ 4. Inconsistent protein ═════════ */
section('4. Inconsistent protein');
{
  reset(['Build muscle']);
  training(42, () => 1);
  food(28, (i) => (i % 2 ? 165 : 90));
  const r = run();
  dump('protein inconsistent', r);
  invariants(r, 'S4');
  const n = cats(r).nutrition;
  ok(n.confidence === 'sufficient' && n.metrics.valid28 === 28, `S4: 28 complete logged days → sufficient (${n.confidence}, ${n.metrics.valid28})`);
  ok(n.metrics.proteinState === 'inconsistent' && n.status === 'attention', `S4: protein inconsistent → attention (${n.metrics.proteinState} ${n.status}, share ${n.metrics.share})`);
  ok(/on 14 of 28 logged days/.test(n.text), `S4: text states the hit count ("${n.text}")`);
  ok(actionIds(r).includes('protein-consistency'), `S4: protein action (${actionIds(r)})`);
  const a = r.actions.find((x) => x.id === 'protein-consistency');
  ok(a && /\b145 g\b/.test(a.text) && a.act === 'homeFood', `S4: action names the 90% band (145 g of 160) and links to food (${a && a.text})`);
}

/* ═════════ 5. Incomplete food logging ═════════ */
section('5. Incomplete food logging is never zero intake');
{
  reset(['Lose fat']);
  food(28, (i) => (i % 7 === 0 ? 160 : null)); // 4 logged days out of 28
  const r = run();
  dump('4 logged days', r);
  invariants(r, 'S5a');
  const n = cats(r).nutrition;
  ok(n.confidence === 'insufficient' && n.status === 'unknown', `S5a: 4 logged days → insufficient (${n.confidence})`);
  ok(/not counted as zero/.test(n.need), `S5a: need says unlogged days are left out ("${n.need}")`);
  ok(!actionIds(r).includes('protein-consistency'), 'S5a: no protein verdict from 4 days');
  // Sparse days with a single tiny entry are treated as possibly incomplete, not as low intake
  reset(['Lose fat']);
  food(28, (i) => (i % 2 ? 165 : 20), { single: true });
  const r2 = run();
  dump('alternate tiny single-entry days', r2);
  invariants(r2, 'S5b');
  const n2 = cats(r2).nutrition;
  ok(n2.metrics.incomplete28 === 14 && n2.metrics.valid28 === 14, `S5b: 14 near-empty days set aside as incomplete (${n2.metrics.incomplete28}/${n2.metrics.valid28})`);
  ok(n2.metrics.proteinState === 'consistent', `S5b: protein judged on complete days only (${n2.metrics.proteinState})`);
  ok(n2.metrics.avgP >= 160, `S5b: average uses complete days (${n2.metrics.avgP})`);
  const wk = r2.horizons.weekly.find((t) => /^Protein/.test(t)) || '';
  ok(!/on [0-6] of 7 logged days/.test(wk), `S5b: the weekly note does not count the days the category set aside as incomplete as misses ("${wk}" vs "${n2.text}")`);
  // A day with no entries at all never appears in the snapshot
  const snap = IN.gather();
  ok(snap.nutrition.days.every((d) => d.n > 0), 'S5c: snapshot lists logged days only');
  ok(snap.nutrition.days.length === 28, `S5c: 28 logged days in the snapshot (${snap.nutrition.days.length})`);
  // Calories: no verdict when every day misses calories on some item
  reset(['Lose fat']);
  WT.db.profile.calorieTarget = 2200;
  for (let i = 1; i <= 20; i++) N.addItems([{ name: 'Label', qty: 1, unit: 'serving', per: { p: 160 } }, { name: 'Snack', qty: 1, unit: 'serving', per: { p: 5, cal: 100 } }], N.addDays(today(), -i));
  const r3 = run();
  invariants(r3, 'S5d');
  ok(cats(r3).nutrition.metrics.avgCal == null && !/Calories averaged/.test(cats(r3).nutrition.text), `S5d: days with an item missing calories give no calorie average ("${cats(r3).nutrition.text}")`);
}

/* ═════════ 6. Missing RENPHO data ═════════ */
section('6. No scale data');
{
  reset(['Lose fat']);
  training(42, () => 1);
  food(28, () => 165);
  const r = run();
  dump('no RENPHO', r);
  invariants(r, 'S6');
  ok(cats(r).weight.confidence === 'unavailable' && cats(r).body.confidence === 'unavailable', 'S6: weight and body unavailable');
  ok(!/\b(weight|body fat)\b.*\b(down|up|falling|rising|stable)\b/i.test(r.headline.text), `S6: headline makes no body claim ("${r.headline.text}")`);
  ok(r.trajectory.status === 'unknown', 'S6: no trajectory without weight/body data');
  ok(r.missing.some((m) => /weight/i.test(m)), `S6: missing lists weight (${r.missing.join(' | ')})`);
  ok(!findRules(r).some((x) => ['X1', 'X1b', 'X1c', 'X2', 'X5', 'X6', 'X7', 'X8', 'X10', 'N1'].includes(x)), `S6: no body-based finding (${findRules(r)})`);
}

/* ═════════ 7. Sparse body composition ═════════ */
section('7. Sparse body data');
{
  reset(['Lose fat']);
  // 4 weigh-ins with body fat in 4 weeks: below the 6-days-across-2-weeks rule
  weighIns(28, (i) => ({ w: 190 - i * 0.3, fat: 24 - i * 0.2 }), { skip: (i) => i % 7 !== 0 });
  const r = run();
  dump('4 weigh-ins', r);
  invariants(r, 'S7a');
  ok(cats(r).weight.confidence === 'insufficient' && cats(r).body.confidence === 'insufficient', `S7a: 4 readings → insufficient (${cats(r).weight.confidence}/${cats(r).body.confidence})`);
  ok(r.actions.length === 0, `S7a: no actions from sparse body data (${actionIds(r)})`);
  // Weight only (no fat/lean): body unavailable, weight judged
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 190 - i * 0.12 }), { noise: 0.2 });
  const r2 = run();
  dump('weight only', r2);
  invariants(r2, 'S7b');
  ok(OK(cats(r2).weight.confidence) && cats(r2).body.confidence === 'unavailable', `S7b: weight only → weight judged, body unavailable (${cats(r2).weight.confidence}/${cats(r2).body.confidence})`);
  ok(!/fat\b/i.test(r2.headline.text) || /fat loss/i.test(r2.headline.text), `S7b: headline does not claim fat change from weight alone ("${r2.headline.text}")`);
  // 7 weigh-ins over 2+ weeks: limited, not sufficient
  reset(['Lose fat']);
  weighIns(21, (i) => ({ w: 190 - i * 0.15, fat: 24 - i * 0.08 }), { skip: (i) => i % 3 !== 0 });
  const r3 = run();
  dump('7 weigh-ins', r3);
  invariants(r3, 'S7c');
  ok(cats(r3).weight.confidence !== 'sufficient', `S7c: 7 weigh-ins never "sufficient" (${cats(r3).weight.confidence})`);
  ok(cats(r3).body.confidence !== 'sufficient', `S7c: 7 body-fat readings never "sufficient" (${cats(r3).body.confidence})`);
}
function OK(c) { return c === 'sufficient' || c === 'limited'; }

/* ═════════ 8. Workout imbalance ═════════ */
section('8. Upper-body-only training');
{
  reset(['Build muscle']);
  training(42, () => 1, { lifts: UPPER, every: 2, type: 'upper' });
  food(28, () => 170);
  const r = run();
  dump('upper only', r);
  invariants(r, 'S8');
  const b = cats(r).balance;
  ok(b.status === 'attention' && OK(b.confidence), `S8: balance needs attention (${b.status}, ${b.confidence}: ${b.text})`);
  ok(actionIds(r).some((id) => id === 'focus-legs' || id === 'upper-lower'), `S8: a legs / lower-body action (${actionIds(r)})`);
  ok(!(actionIds(r).includes('focus-legs') && actionIds(r).includes('upper-lower')), 'S8: legs focus and upper/lower are not both suggested (same cause)');
  const a = r.actions.find((x) => x.id === 'focus-legs' || x.id === 'upper-lower');
  ok(a && a.act === 'quickGen', 'S8: action links to generating a workout');
}

/* ═════════ 9. Strength progression ═════════ */
section('9. Strength progression');
{
  reset(['Get stronger']);
  training(56, (d) => 1 + (56 - d) * 0.005);
  const r = run();
  dump('strength up', r);
  invariants(r, 'S9');
  const s = cats(r).strength;
  ok(r.goal.mode === 'strength', 'S9: strength goal');
  ok(s.status === 'positive' && OK(s.confidence) && s.metrics.up >= 2, `S9: strength positive (${s.status} ${s.confidence} up ${s.metrics.up})`);
  ok(/improved/.test(s.text) && /median \+\d+%/.test(s.text), `S9: text quantifies the improvement ("${s.text}")`);
}

/* ═════════ 10. Declining strength ═════════ */
section('10. Declining strength');
{
  // Regular training, protein fine, no deficit → recovery
  reset(['Get stronger']);
  training(56, (d) => (d > 21 ? 1 : 0.9));
  food(28, () => 170);
  const r = run();
  dump('strength down, training regular', r);
  invariants(r, 'S10a');
  ok(cats(r).strength.status === 'attention', `S10a: strength attention (${cats(r).strength.status}: ${cats(r).strength.text})`);
  ok(findRules(r).includes('X4'), `S10a: X4 finding (${findRules(r)})`);
  ok(actionIds(r)[0] === 'recovery-week', `S10a: lighter week first when nothing else explains it (${actionIds(r)})`);
  // Fewer sessions recently → consistency, not fatigue
  reset(['Get stronger']);
  training(56, () => 1, { until: 22 });
  training(21, () => 0.9, { every: 9 });
  food(28, () => 170);
  const r2 = run();
  dump('strength down, fewer sessions', r2);
  invariants(r2, 'S10b');
  ok(findRules(r2).includes('X4b') || cats(r2).strength.confidence === 'insufficient', `S10b: X4b (less training) rather than fatigue (${findRules(r2)}, ${cats(r2).strength.confidence})`);
  ok(!actionIds(r2).includes('recovery-week'), `S10b: no lighter week after fewer sessions (${actionIds(r2)})`);
}

/* ═════════ 11. Missing workout history ═════════ */
section('11. No workouts logged');
{
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 190 - i * 0.1, fat: 24 - i * 0.05 }), { noise: 0.2 });
  food(28, () => 165);
  const r = run();
  dump('no workouts', r);
  invariants(r, 'S11');
  ['balance', 'strength', 'recovery'].forEach((id) => ok(cats(r)[id].confidence === 'unavailable', `S11: ${id} unavailable`));
  ok(!actionIds(r).some((id) => ['consistency', 'recovery-week', 'upper-lower', 'push-pull'].includes(id) || id.startsWith('focus-')), `S11: no training action without training data (${actionIds(r)})`);
  // A gap after regular training is "no logged session", never "missed"
  reset(['Get stronger']);
  training(56, () => 1, { until: 20 });
  const r2 = run();
  dump('20-day gap', r2);
  invariants(r2, 'S11b');
}

/* ═════════ 12. Insufficient recovery info ═════════ */
section('12. Recovery with too little data');
{
  reset(['Get stronger']);
  training(10, () => 1, { every: 5 }); // 2 sessions
  const r = run();
  dump('2 sessions', r);
  invariants(r, 'S12a');
  ok(cats(r).recovery.confidence === 'insufficient' && /Sleep and HRV/.test(cats(r).recovery.need), `S12a: recovery insufficient, says sleep/HRV are not available (${cats(r).recovery.confidence})`);
  // Enough sessions but no effort ratings → limited at best
  reset(['Get stronger']);
  training(28, () => 1);
  const r2 = run();
  invariants(r2, 'S12b');
  ok(cats(r2).recovery.confidence === 'limited', `S12b: no effort ratings → recovery limited (${cats(r2).recovery.confidence})`);
}

/* ═════════ 13. Goal changes ═════════ */
section('13. Changing the goal text re-assesses');
{
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 180 + i * 0.12, fat: 20 + i * 0.01 }), { noise: 0.2 });
  training(42, () => 1);
  const r = run();
  dump('gaining, fat-loss goal', r);
  invariants(r, 'S13a');
  ok(cats(r).weight.status === 'attention', `S13a: rising weight vs fat-loss goal → attention (${cats(r).weight.status})`);
  const hist0 = WT.db.intel.history.length;
  WT.db.profile.goals = ['Build bigger arms and gain muscle mass'];
  const r2 = run();
  dump('gaining, muscle goal', r2);
  invariants(r2, 'S13b');
  ok(r2.goal.mode === 'muscle-gain' && /arms/.test(r2.goal.line), `S13b: new goal line used (${r2.goal.mode})`);
  ok(cats(r2).weight.status !== 'attention', `S13b: the same weight gain is not "attention" for muscle gain (${cats(r2).weight.status}: ${cats(r2).weight.text})`);
  ok(!actionIds(r2).includes('log-food'), `S13b: "log food, your trend is off your goal" is not kept once the new goal says the trend is on track (${actionIds(r2)})`);
  ok(r2.changed.length === 6, `S13b: a goal change marks every category changed (${r2.changed})`);
  ok(WT.db.intel.history.length === hist0 && WT.db.intel.history[hist0 - 1].st.weight === cats(r2).weight.status, 'S13b: same-day history entry updated in place');
  ok(IN.goalFromProfile({ goals: ['Maintain balanced overall development'] }).mode === 'maintain', 'S13c: maintain keyword');
  ok(IN.goalFromProfile({ goals: ['Improve chest development'] }).mode === 'general', 'S13c: "development" alone matches nothing');
  ok(IN.goalFromProfile({ goals: ['Build muscle', 'Lose fat'] }).mode === 'muscle-gain', 'S13c: first matching line wins');
  ok(IN.goalFromProfile({ goals: ['Stay leaner than last year'] }).mode === 'fat-loss', 'S13c: "leaner" matches fat loss');
  ok(IN.goalFromProfile({ goals: ['Learn to cook'] }).mode === 'general', 'S13c: "learn" does not match "lean"');
}

/* ═════════ 14/15/16. No new data, new data, persistence ═════════ */
section('14–16. Persistence: no new data, new data, reload');
{
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 190 - i * 0.1, fat: 24 - i * 0.06 }), { noise: 0.2 });
  training(42, () => 1);
  food(28, () => 165);
  const r1 = run();
  const at1 = WT.db.intel.assessedAt;
  const h1 = clone(WT.db.intel.history);
  ok(at1 && WT.db.intel.last && WT.db.intel.lastSig, 'S14: first assessment stored (last, lastSig, assessedAt)');
  ok(h1.length === 1 && h1[0].day === today(), 'S14: one history entry for today');
  // No new data: same object, no save, identical output
  let saves = 0;
  const realSave = WT.save;
  WT.save = function () { saves++; return realSave.apply(this, arguments); };
  const r2 = run();
  ok(r2 === r1, 'S14: unchanged inputs → the stored result is returned (same object)');
  IN.invalidate();
  const r3 = run();
  ok(JSON.stringify(r3) === JSON.stringify(r1), 'S14: after dropping the memory cache, still identical');
  ok(saves === 0, `S14: no save when nothing changed (${saves})`);
  ok(WT.db.intel.assessedAt === at1 && JSON.stringify(WT.db.intel.history) === JSON.stringify(h1), 'S14: assessedAt and history untouched');
  // Determinism: assess on the same snapshot twice gives the same result
  const snap = IN.gather();
  ok(JSON.stringify(IN.assess(clone(snap), null)) === JSON.stringify(IN.assess(clone(snap), null)), 'S14: assess is deterministic');
  ok(JSON.stringify(IN.gather()) === JSON.stringify(snap), 'S14: gather is deterministic');
  // New data → reassessment
  const later = new Date(Date.now() + 60e3);
  clock.set(later.getTime());
  N.addItems([{ name: 'Shake', qty: 1, unit: 'serving', per: { p: 40, cal: 200 } }], today());
  const r4 = run();
  ok(r4 !== r1 && r4.changed.includes('nutrition') && !r4.changed.includes('weight'), `S15: new food → re-assessed, nutrition changed only (${r4.changed})`);
  ok(WT.db.intel.assessedAt !== at1, 'S15: assessedAt moves on new data');
  ok(saves >= 1, 'S15: saved after new data');
  ok(WT.db.intel.history.length === 1, 'S15: still one history entry for the same day (upsert)');
  ok(r4.horizons.daily.some((t) => /40 g protein logged so far today/.test(t)), `S15: daily horizon reflects today's food (${r4.horizons.daily})`);
  const sv = saves;
  // New weigh-in
  B.importText(['forge-health|1|' + iso(new Date()), `Weight|186.0|lb|${iso(new Date(Date.now() - 6e4))}|RENPHO`].join('\n'), 't');
  B.invalidate();
  const r5 = run();
  ok(r5.changed.includes('weight') && r5.changed.includes('body'), `S15: new weigh-in → weight/body changed (${r5.changed})`);
  ok(r5.horizons.daily.some((t) => /Weigh-in recorded today/.test(t)), 'S15: daily horizon mentions today’s weigh-in');
  // New session
  training(0, () => 1, { until: 0 });
  const r6 = run();
  ok(r6.changed.includes('strength') && r6.horizons.daily.some((t) => /new session/.test(t)), `S15: new session → training changed (${r6.changed}; ${r6.horizons.daily})`);
  ok(saves > sv, 'S15: saved after each change');
  WT.save = realSave;
  WT.flush();
  // Reload from storage
  const stored = clone(WT.db.intel);
  WT.load();
  IN.invalidate();
  ok(JSON.stringify(WT.db.intel) === JSON.stringify(stored), 'S16: intel store survives a reload byte-identical');
  let saves2 = 0;
  WT.save = function () { saves2++; return realSave.apply(this, arguments); };
  const r7 = run();
  ok(JSON.stringify(r7) === JSON.stringify(stored.last), 'S16: after reload the stored assessment is served unchanged');
  ok(saves2 === 0 && WT.db.intel.assessedAt === stored.assessedAt, `S16: no recompute-save after reload (${saves2})`);
  WT.save = realSave;
  // Next day, no new data: date-dependent parts re-assessed, assessedAt kept, at most one new history entry
  clock.set(Date.now() + DAY);
  IN.invalidate();
  const r8 = run();
  ok(r8.day === today() && WT.db.intel.assessedAt === stored.assessedAt, `S16: a new day without data keeps assessedAt (${WT.db.intel.assessedAt})`);
  ok(WT.db.intel.history.length <= 2, `S16: at most one extra history entry (${WT.db.intel.history.length})`);
  ok(r8.horizons.daily.every((t) => !/Weigh-in recorded today|new session is logged today/.test(t)), `S16: yesterday's events are not "today" any more (${r8.horizons.daily})`);
  clock.set(Date.now() - DAY - 60e3);
  // History cap
  WT.db.intel.history = Array.from({ length: 200 }, (_, i) => ({ day: N.addDays(today(), -400 + i), at: iso(new Date()), tone: 'neutral', st: {}, actions: [] }));
  WT.db.intel.lastSig = null;
  IN.invalidate();
  run();
  ok(WT.db.intel.history.length === 180, `S16: history capped at 180 (${WT.db.intel.history.length})`);
}

/* ═════════ 17. Existing data survives migration / import ═════════ */
section('17. Migration and backups');
{
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 190 - i * 0.1, fat: 24 - i * 0.06 }), { noise: 0.2 });
  training(42, () => 1);
  food(28, () => 165);
  WT.flush();
  // An older stored database (v8 without `intel`)
  const old = JSON.parse(mem['wt.data.v1']);
  delete old.intel;
  const before = clone(old);
  mem['wt.data.v1'] = JSON.stringify(old);
  WT.load();
  IN.invalidate();
  ok(WT.db.intel && WT.db.intel.v === 1 && WT.db.intel.last === null && Array.isArray(WT.db.intel.history) && !WT.db.intel.history.length, 'S17: missing intel → empty store');
  ['history', 'nutrition', 'health', 'body', 'profile', 'learn', 'achievements', 'meals'].forEach((k) => ok(JSON.stringify(WT.db[k]) === JSON.stringify(migrateOnly(before)[k]), `S17: ${k} unchanged by the intel addition`));
  const r = run();
  invariants(r, 'S17');
  ok(r && WT.db.intel.last, 'S17: first assessment after the upgrade');
  ['history', 'nutrition', 'health', 'body', 'profile'].forEach((k) => ok(JSON.stringify(WT.db[k]) === JSON.stringify(migrateOnly(before)[k]), `S17: assessing never writes ${k}`));
  // Corrupt intel store
  const bad = clone(WT.db); bad.intel = { v: 9, last: 'x', lastSig: [1], assessedAt: 'nope', history: [null, { day: 'bad' }, { day: '2026-01-02', tone: 'neutral' }, { day: '2026-01-01' }, { day: '2026-01-02', tone: 'attention' }] };
  mem['wt.data.v1'] = JSON.stringify(bad);
  WT.load();
  ok(WT.db.intel.last === null && WT.db.intel.lastSig === null && WT.db.intel.assessedAt === null, 'S17: corrupt intel fields reset');
  ok(WT.db.intel.history.map((h) => h.day).join() === '2026-01-01,2026-01-02' && WT.db.intel.history[1].tone === 'attention', 'S17: history de-duplicated by day, sorted');
  ok(run() != null, 'S17: assessment works after a corrupt store');
  // Backup: replace restore keeps intel; merge unions history and clears last
  const backup = WT.exportData();
  ok(JSON.parse(backup).data.intel, 'S17: backups include intel');
  WT.importData(backup, 'replace');
  ok(WT.db.intel.history.length === JSON.parse(backup).data.intel.history.length, 'S17: replace restore keeps intel history');
  const other = JSON.parse(backup);
  other.data.intel.history = [{ day: '2025-06-01', at: '2025-06-01T08:00:00.000Z', tone: 'neutral', st: {}, actions: [] }, { day: today(), at: iso(new Date()), tone: 'attention', st: { weight: 'attention' }, actions: ['x'] }];
  const mine = clone(WT.db.intel.history.find((h) => h.day === today()));
  WT.importData(JSON.stringify(other), 'merge');
  ok(WT.db.intel.history.some((h) => h.day === '2025-06-01'), 'S17: merge adds the backup’s other days');
  ok(JSON.stringify(WT.db.intel.history.find((h) => h.day === today())) === JSON.stringify(mine), 'S17: merge keeps this device’s entry for the same day');
  ok(WT.db.intel.last === null && WT.db.intel.lastSig === null, 'S17: merge clears last so the next render re-assesses');
  ok(run() && WT.db.intel.last, 'S17: re-assessed after merge');
  // resetAll empties it
  WT.resetAll();
  ok(WT.db.intel.last === null && !WT.db.intel.history.length, 'S17: resetAll empties intel');
}
function migrateOnly(d) {
  const keep = WT.db;
  const out = clone(d);
  mem.__tmp = JSON.stringify(out);
  const saved = mem['wt.data.v1'];
  mem['wt.data.v1'] = mem.__tmp;
  const m = clone(WT.load());
  mem['wt.data.v1'] = saved;
  delete mem.__tmp;
  WT.db = keep;
  return m;
}

/* ═════════ 20. Duplicate and stale recommendations ═════════ */
section('20. Duplicate, resolved and stale recommendations');
{
  // Several rules want protein: one action with merged evidence
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 195 - i * 0.25, fat: 25 - i * 0.02, lean: 146 - i * 0.12 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.93));
  food(28, (i) => (i % 3 === 0 ? 160 : 95));
  const r = run();
  dump('many rules', r);
  invariants(r, 'S20a');
  const pa = r.actions.filter((a) => a.id === 'protein-consistency');
  ok(pa.length === 1, 'S20a: protein suggested once');
  ok(pa[0] && pa[0].rules && pa[0].rules.length >= 2, `S20a: merged from several rules (${pa[0] && pa[0].rules})`);
  const since = pa[0].since;
  // Protein fixed → the action resolves
  clock.set(Date.now() + 2 * DAY);
  WT.db.nutrition.entries = [];
  food(28, () => 170);
  const r2 = run();
  dump('protein fixed', r2);
  invariants(r2, 'S20b');
  ok(!actionIds(r2).includes('protein-consistency') && r2.resolved.includes('protein-consistency'), `S20b: protein action resolved (${actionIds(r2)} / resolved ${r2.resolved})`);
  // Still firing next time → keeps its original `since`
  reset(['Build muscle']);
  training(42, () => 1);
  food(28, (i) => (i % 2 ? 165 : 90));
  const s1 = run();
  const since1 = (s1.actions.find((a) => a.id === 'protein-consistency') || {}).since;
  clock.set(Date.now() + DAY);
  N.addItems([{ name: 'Meal', qty: 1, unit: 'serving', per: { p: 90, cal: 600 } }, { name: 'x', qty: 1, unit: 'serving', per: { p: 0, cal: 0 } }], N.addDays(today(), -1));
  const s2 = run();
  const a2 = s2.actions.find((a) => a.id === 'protein-consistency');
  ok(since1 && a2 && a2.since === since1, `S20c: a continuing action keeps its first day (${since1} → ${a2 && a2.since})`);
  // Category drops to insufficient (food deleted) → action kept as stale for ≤ 14 days, then dropped
  WT.db.nutrition.entries = [];
  const s3 = run();
  const a3 = s3.actions.find((a) => a.id === 'protein-consistency');
  ok(a3 && a3.stale === true && a3.evidence.some((e) => /No new data/.test(e)), `S20d: insufficient data keeps the action as stale (${a3 && a3.stale})`);
  ok(!s3.resolved.includes('protein-consistency'), 'S20d: not marked resolved without evidence');
  invariants(s3, 'S20d');
  clock.set(Date.now() + 15 * DAY);
  training(0, () => 1, { until: 0 });
  const s4 = run();
  ok(!actionIds(s4).includes('protein-consistency'), `S20e: a stale action is dropped after 14 days (${actionIds(s4)})`);
  clock.set(Date.now() - 18 * DAY);
}

/* ═════════ 21. Coaching consistency probes (independent QA) ═════════ */
section('21. Coaching consistency');
{
  // 21a: protein target that is 1.75–1.8 g/kg must not be called "about 1.8 g/kg" against a 1.8 g/kg minimum
  reset(['Lose fat']);
  weighIns(30, () => ({ w: 199.3 }), { noise: 0.2 }); // 90.4 kg → 160 g = 1.77 g/kg
  training(42, () => 1);
  food(28, () => 165);
  const r = run();
  dump('N1 1.77 g/kg', r);
  invariants(r, 'S21a');
  const n1 = r.findings.find((f) => f.rule === 'N1');
  const m = n1 && n1.text.match(/about ([\d.]+) g per kg.*?; ([\d.]+) g\/kg/);
  ok(!m || +m[1] < +m[2], `S21a: N1 never says "about X g/kg" when X equals the minimum it is below ("${n1 && n1.text}")`);
  // 21a': clearly low (1.68 g/kg) → the note appears, with a rounded figure below the minimum
  reset(['Lose fat']);
  weighIns(30, () => ({ w: 209.9 }), { noise: 0.2 });
  food(28, () => 165);
  const ra = run();
  const n1b = ra.findings.find((f) => f.rule === 'N1');
  ok(n1b && /about 1\.7 g per kg/.test(n1b.text) && /target is unchanged/.test(n1b.text) && ra.actions.every((a) => !/target/i.test(a.id)), `S21a': N1 information note at 1.68 g/kg, no action ("${n1b && n1b.text}")`);
  // 21b: actions must not contradict: "get back to N sessions" (too few) and "lighter week" (too much) together
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 195 - i * 0.25, fat: 25 - i * 0.02, lean: 146 - i * 0.12 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.93), { every: 3 });
  food(28, () => 170);
  const r2 = run();
  dump('lean + strength down, 2.3/wk vs 3', r2);
  invariants(r2, 'S21b');
  ok(!(actionIds(r2).includes('consistency') && actionIds(r2).includes('recovery-week')), `S21b: never "train more often" and "take a lighter week" together (${actionIds(r2)})`);
  const regular = r2.findings.some((f) => /despite regular training|with regular training/.test(f.text + ' ' + (f.evidence || []).join(' '))) || r2.actions.some((a) => /with regular training/.test(a.why));
  const fewer = r2.actions.some((a) => /fewer logged sessions than planned|averaging [\d.]+ a week .* against a plan/.test(a.why));
  ok(!(regular && fewer), 'S21b: the same result does not call training both "regular" and "fewer than planned"');
  // 21c: a 1-session-a-week plan followed exactly is not "less training"
  reset(['Get stronger']);
  WT.db.profile.strengthPerWeek = 1;
  training(55, (d) => (d > 21 ? 1 : 0.9), { every: 7 }); // days 55, 48, … 6: exactly 4 sessions in the last 28 days
  food(28, () => 170);
  const r3 = run();
  ok(cats(r3).strength.metrics && cats(r3).strength.metrics.down >= 2, `S21c: fixture: lifts dipped (${cats(r3).strength.text})`);
  dump('plan 1/wk, on plan, strength down', r3);
  invariants(r3, 'S21c');
  ok(!actionIds(r3).includes('consistency'), `S21c: no consistency action when sessions match a 1-a-week plan (${actionIds(r3)})`);
  ok(!r3.findings.some((f) => f.rule === 'X4b'), `S21c: no "fewer sessions logged, less training" finding when on plan (${r3.findings.map((f) => f.rule)}: ${(r3.findings.find((f) => f.rule === 'X4b') || {}).text})`);
  ok(!/\b1 strength sessions\b/.test(allText(r3)), 'S21c: "1 strength session" in the singular');
  // 21d: "Losing X% of bodyweight a week" only when weight is actually falling
  reset(['Lose fat']);
  WT.db.profile.calorieTarget = 2600;
  weighIns(30, () => ({ w: 185 }), { noise: 0.3 });
  training(56, (d) => (d > 21 ? 1 : 0.9));
  food(28, () => 170, { cal: () => 2000 });
  const r4 = run();
  dump('deep deficit, weight stable, strength down', r4);
  invariants(r4, 'S21d');
  const wm = cats(r4).weight.metrics;
  ok(!/Losing|dropping faster/i.test(r4.headline.text) || (wm.dir === 'down' && wm.perWeekPct <= -1), `S21d: headline "${r4.headline.text}" matches the weight trend (${wm.dir}, ${wm.perWeekPct}%/wk)`);
  ok(!(wm.dir === 'stable' && r4.actions.some((a) => a.id === 'ease-deficit' && /rate of weight loss/.test(a.text))), `S21d: no "slow the rate of weight loss" while weight is stable (${actionIds(r4)}: ${(r4.actions.find((a) => a.id === 'ease-deficit') || {}).text})`);
  // 21e: protein below target on most days, with sufficient data, gives an action even without consistent training
  reset(['Build muscle']);
  food(28, (i) => (i % 2 ? 165 : 90));
  const r5 = run();
  dump('protein inconsistent, no training', r5);
  invariants(r5, 'S21e');
  ok(cats(r5).nutrition.status === 'attention', 'S21e: nutrition needs attention');
  ok(actionIds(r5).includes('protein-consistency'), `S21e: a protein action when protein is the one area needing attention (${actionIds(r5)}; headline "${r5.headline.text}")`);
  // 21f: "losing fat" only when a fat or waist trend says so (weight alone is not fat)
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 190 - i * 0.2 }), { noise: 0.2 });
  training(56, (d) => 1 + (56 - d) * 0.005);
  const r6 = run();
  dump('weight only falling, strength up', r6);
  invariants(r6, 'S21f');
  ok(!/losing fat|fat (is )?falling/i.test(r6.headline.text + ' ' + r6.summary) || cats(r6).body.metrics.fatDown, `S21f: no fat-loss claim from scale weight alone ("${r6.headline.text}")`);
  // 21g: kilograms
  reset(['Lose fat']);
  WT.db.profile.unit = 'kg';
  weighIns(30, (i) => ({ w: 190 - i * 0.15, fat: 24 - i * 0.06 }), { noise: 0.2 });
  const r7 = run();
  invariants(r7, 'S21g');
  ok(/kg/.test(cats(r7).weight.text) && !/\blb\b/.test(allText(r7)), `S21g: kg users see kg only ("${cats(r7).weight.text}")`);
}

/* ═════════ 22. Fix-round regressions and probes (phase 7) ═════════ */
section('22. Fix round: calorie gap, resolution, day windows');
{
  // 22a: calorie-gap — action, headline and nutrition category agree
  reset(['Get stronger']);
  WT.db.profile.calorieTarget = 2600;
  weighIns(30, () => ({ w: 185 }), { noise: 0.3 });
  training(56, (d) => (d > 21 ? 1 : 0.9));
  food(28, () => 170, { cal: () => 2000 });
  const r = run();
  dump('calorie gap', r);
  invariants(r, 'S22a');
  const cg = r.actions.find((a) => a.id === 'calorie-gap');
  ok(cg && /2600 kcal target/.test(cg.text) && cg.act === 'homeFood', `S22a: calorie-gap action names the target (${actionIds(r)}: ${cg && cg.text})`);
  ok(!r.actions.some((a) => a.id === 'ease-deficit'), 'S22a: no "slow the rate of weight loss" with stable weight');
  ok(/23% below/.test(cats(r).nutrition.text), `S22a: nutrition card states the calorie gap ("${cats(r).nutrition.text}")`);
  ok(!(r.headline.tone === 'attention' && /calorie/i.test(r.headline.text)) || cats(r).nutrition.status !== 'positive', `S22a: headline "${r.headline.text}" is not contradicted by a nutrition card marked "Improving" (${cats(r).nutrition.status})`);
  // 22b: calorie-gap needs ≥ 5 days where every item had calories
  reset(['Get stronger']);
  WT.db.profile.calorieTarget = 2600;
  training(56, (d) => (d > 21 ? 1 : 0.9));
  for (let i = 1; i <= 20; i++) N.addItems([{ name: 'Label', qty: 1, unit: 'serving', per: { p: 170 } }, { name: 'Snack', qty: 1, unit: 'serving', per: { p: 5, cal: 300 } }], N.addDays(today(), -i));
  const r2 = run();
  invariants(r2, 'S22b');
  ok(!actionIds(r2).includes('calorie-gap'), `S22b: no calorie gap from days with items missing calories (${actionIds(r2)})`);
  // 22c: an action is not "resolved" just because an unrelated category still has data (weigh-ins stopped)
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 200 - i * 0.45, fat: 25 - i * 0.02, lean: 146 - i * 0.13 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.92));
  food(28, () => 170);
  const c1 = run();
  dump('fast loss', c1);
  const had = actionIds(c1).includes('ease-deficit');
  ok(had, `S22c: fixture: fast loss with strength falling → ease-deficit (${actionIds(c1)})`);
  // Contract: "If a category becomes insufficient, the prior action is not resolved: it is kept with stale evidence".
  // Weigh-ins stop (weight insufficient, not stale) three days later while strength still has data:
  if (had) {
    const prev = clone(c1);
    const cur = clone(c1);
    cur.actions = [];
    cur.categories.weight = Object.assign({}, cur.categories.weight, { status: 'unknown', confidence: 'insufficient', text: '', stale: false });
    const day3 = N.addDays(c1.day, 3);
    IN.reconcile(cur, prev, { day: day3, sig: Object.assign({}, c1.sig, { body: 'changed' }) });
    ok(!cur.resolved.includes('ease-deficit'), `S22c: ease-deficit is not "resolved" when weight data runs out and only strength is fresh (resolved ${cur.resolved}; kept ${cur.actions.map((a) => a.id + (a.stale ? '(stale)' : ''))})`);
  }
  // 22d: settings that are not the goal (units) do not resolve unrelated actions
  reset(['Build muscle']);
  training(42, () => 1);
  food(28, (i) => (i % 2 ? 165 : 90));
  const u1 = run();
  ok(actionIds(u1).includes('protein-consistency'), 'S22d: fixture: protein action');
  WT.db.profile.unit = 'kg';
  const u2 = run();
  ok(actionIds(u2).includes('protein-consistency') && !u2.resolved.length, `S22d: switching lb → kg keeps the same actions (${actionIds(u2)}; resolved ${u2.resolved})`);
  // 22e: day-key windows — a once-a-week trainer on the morning of training day is not "behind plan"
  reset(['Get stronger']);
  WT.db.profile.strengthPerWeek = 1;
  training(56, () => 1, { every: 7, until: 7 }); // days 56, 49, … 7: today's session not done yet
  const w1 = run();
  dump('1/wk, training day morning', w1);
  invariants(w1, 'S22e');
  ok(!actionIds(w1).includes('consistency'), `S22e: weekly trainer not told to "get back to 1 session a week" on training day (perWeek ${IN.gather().training.frequency.perWeek}; ${actionIds(w1)})`);
  // 22f: a session exactly 28 days ago counts identically at any time of day (day-key windows)
  reset(['Get stronger']);
  training(28, () => 1, { every: 28, until: 28 });
  training(27, () => 1, { every: 27, until: 27 });
  const g = IN.gather().training.frequency;
  ok(g.strength28 === 1, `S22f: the 28-day window holds days 0…27 (got ${g.strength28} of the sessions 27 and 28 days ago)`);
  // 22h: 100% upper-body training ranks the lower-body suggestion above the push/pull tweak
  reset(['Lose fat']);
  WT.db.profile.strengthPerWeek = 2;
  training(28, () => 1, { lifts: UPPER, every: 4, type: 'upper' }); // 7 sessions: below the 8-session gate for "neglected"
  food(28, (i) => (i % 2 ? 165 : 90));
  const ub = run();
  dump('upper only, 7 sessions', ub);
  invariants(ub, 'S22h');
  const iu = actionIds(ub).indexOf('upper-lower'), ip = actionIds(ub).indexOf('push-pull');
  ok(iu >= 0 && (ip < 0 || iu < ip), `S22h: with ${Math.round(IN.gather().training.balance.upperShare * 100)}% upper-body sets, "fit a lower-body session" outranks "add a row" (${actionIds(ub)}; training scores ${JSON.stringify(IN.assessTraining(IN.gather().training, { goal: ub.goal, plan: { strengthPerWeek: 2 }, day: ub.day }).recommendations.map((x) => [x.id, x.score]))})`);
  // 22g: "regular training" wording only when the plan is met
  reset(['Get stronger']);
  training(56, (d) => (d > 21 ? 1 : 0.9), { every: 3, until: 8 });
  training(7, () => 0.9, { every: 2 });
  const q = run();
  dump('dip with fewer than planned', q);
  invariants(q, 'S22g');
  const facts = IN.assessTraining(IN.gather().training, { goal: q.goal, plan: { strengthPerWeek: 3 }, day: q.day }).facts;
  if (facts.consistent === false) ok(!/regular(ly)?/.test(allText(q)), `S22g: no "regular training" wording when sessions are below plan (${(allText(q).match(/.*regular.*/) || [''])[0].slice(0, 140)})`);
  ok(!(actionIds(q).includes('consistency') && actionIds(q).includes('recovery-week')), `S22g: never consistency + lighter week (${actionIds(q)})`);
}

/* ═════════ 23. Pre-merge review: trajectory sentence, eat-more without food data ═════════ */
section('23. Trajectory agrees with the areas; eat-more needs food data');
{
  const trajChecks = (r, label) => {
    const t = r.trajectory.text, c = cats(r);
    ok(!/^On course/.test(t) || !(c.strength.status === 'attention' && r.goal.mode === 'strength'), `${label}: "On course for strength" never while strength needs attention ("${t}")`);
    ok(!(c.body.status === 'attention' && /body composition steady/.test(t)), `${label}: trajectory does not call body composition "steady" while it needs attention (${c.body.text.slice(0, 80)} → "${t}")`);
    ok(!['too-fast', 'fast'].includes(c.weight.metrics.state) || !/^Off course/.test(t) || /fast|quick/i.test(t), `${label}: "Off course" for losing too fast says why (state ${c.weight.metrics.state}: "${t}")`);
  };
  // 23a: strength goal, lifts dipping, weight steady (calorie gap fixture)
  reset(['Get stronger']);
  WT.db.profile.calorieTarget = 2600;
  weighIns(30, () => ({ w: 185 }), { noise: 0.3 });
  training(56, (d) => (d > 21 ? 1 : 0.9));
  food(28, () => 170, { cal: () => 2000 });
  trajChecks(run(), 'S23a');
  // 23b: lean estimate falling while lifting (body attention)
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 195 - i * 0.25, fat: 25 - i * 0.02, lean: 146 - i * 0.12 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.94));
  food(28, (i) => (i % 3 === 0 ? 160 : 95));
  trajChecks(run(), 'S23b');
  // 23c: losing too fast
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 200 - i * 0.45, fat: 25 - i * 0.02, lean: 146 - i * 0.13 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.92));
  food(28, () => 170);
  trajChecks(run(), 'S23c');
  // 23d: muscle gain, weight flat, strength flat, no food → log food, not "eat more"
  reset(['Build muscle']);
  weighIns(30, () => ({ w: 170 }), { noise: 0.3 });
  training(42, () => 1);
  const md = run();
  dump('muscle gain, flat, no food', md);
  invariants(md, 'S23d');
  ok(!actionIds(md).includes('eat-more') && actionIds(md).includes('log-food'), `S23d: no food data → "log food", not "eat more" (${actionIds(md)})`);
  food(28, () => 170);
  const md2 = run();
  ok(actionIds(md2).includes('eat-more') && md2.resolved.includes('log-food'), `S23d: with food data → "eat more", log-food resolved (${actionIds(md2)}; resolved ${md2.resolved})`);
  // 23f: "Over 8 weeks" figures need ~8 weeks of readings (B.trend's change is slope × window, an extrapolation)
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 200 - i * 0.45, fat: 25 - i * 0.05 }), { noise: 0.2 });
  const e8 = run();
  const span = IN.gather().body.trends56.weight.span;
  const m8 = e8.horizons.monthly.concat(cats(e8).body.text).join(' ');
  const said = m8.match(/Over 8 weeks, weight is down ([\d.]+) lb/);
  ok(!/8 weeks/.test(m8) || span >= 49, `S23f: no "8 weeks" claim from ${span} days of readings ("${m8.slice(0, 160)}")`);
  ok(!said || +said[1] <= 0.45 * 30 * 1.15, `S23f: the 8-week loss figure does not exceed what was measured (~13.5 lb in 30 days; said ${said && said[1]} lb)`);
  // 23e: trajectory sentence is never empty or dangling
  [md, md2].forEach((r, i) => ok(/^(On course|Off course|Mixed so far|Not enough)[^]*\.$/.test(r.trajectory.text) && !/: \.|, \.|and \./.test(r.trajectory.text), `S23e#${i}: well-formed trajectory ("${r.trajectory.text}")`));
}

/* ═════════ 24. lb ↔ kg unit switch in logged weights (pre-merge) ═════════ */
section('24. Unit switch guard');
{
  const LBKG = 2.2046;
  const noUnitArtefacts = (r, label) => {
    const c = cats(r);
    ok(c.strength.status !== 'attention' && c.strength.status !== 'positive', `${label}: a unit switch is neither a decline nor an improvement (${c.strength.status}: ${c.strength.text || c.strength.need})`);
    ok(!findRules(r).some((x) => ['X4', 'X4b', 'X11', 'X1c', 'X8'].includes(x)), `${label}: no strength-based finding from it (${findRules(r)})`);
    ok(!actionIds(r).includes('recovery-week') && !/Strength (improving|dipping)/.test(r.headline.text), `${label}: no lighter week, no strength headline (${actionIds(r)}; "${r.headline.text}")`);
    ok(/other unit \(lb\/kg\)/.test([c.strength.need || ''].concat(c.strength.evidence || []).join(' ')), `${label}: the card says older weights look like the other unit (${c.strength.need || c.strength.evidence.slice(-1)})`);
  };
  // 24a: lb → kg 12 days ago (numbers ÷ 2.2)
  reset(['Get stronger']);
  training(56, (d) => (d <= 12 ? 1 / LBKG : 1));
  food(28, () => 170);
  const a = run();
  dump('lb → kg', a);
  invariants(a, 'S24a');
  noUnitArtefacts(a, 'S24a');
  ok(IN.gather().training.strength.unitStep != null, 'S24a: unit step detected');
  // 24b: kg → lb 12 days ago (numbers × 2.2)
  reset(['Get stronger']);
  training(56, (d) => (d <= 12 ? LBKG : 1));
  const b = run();
  dump('kg → lb', b);
  invariants(b, 'S24b');
  noUnitArtefacts(b, 'S24b');
  // 24c: kg → lb 30 days ago, then a genuine 10% drop over the last 3 weeks → still detected
  reset(['Get stronger']);
  training(56, (d) => (d > 30 ? 1 : LBKG * (d > 21 ? 1 : 0.9)));
  food(28, () => 170);
  const c = run();
  dump('kg → lb, then a real dip', c);
  invariants(c, 'S24c');
  ok(cats(c).strength.status === 'attention' && cats(c).strength.metrics.down >= 2, `S24c: a real 10% dip after the switch is still found (${cats(c).strength.status}: ${cats(c).strength.text || cats(c).strength.need})`);
  // 24d: a genuine 10% dip with no switch: no unit step
  reset(['Get stronger']);
  training(56, (d) => (d > 21 ? 1 : 0.9));
  ok(IN.gather().training.strength.unitStep == null && cats(run()).strength.status === 'attention', 'S24d: a plain 10% dip is not a unit switch');
  // 24e: one lift jumps ×2.25 (new dumbbells) while the others hold → not a unit switch
  reset(['Get stronger']);
  training(56, (d) => 1, { lifts: [['db-bench-press', 50], ['db-row', 55]] });
  training(56, (d) => (d <= 20 ? 2.25 : 1), { lifts: [['db-curl', 20]] });
  const e = run();
  dump('one lift ×2.25', e);
  invariants(e, 'S24e');
  ok(IN.gather().training.strength.unitStep == null, `S24e: a single lift's jump among steady lifts is not a unit switch (${IN.gather().training.strength.unitStep})`);
  ok(cats(e).strength.metrics && (cats(e).strength.metrics.lifts || []).some((l) => l.id === 'db-curl' && l.dir === 'up'), 'S24e: that lift still counts as improved');
}

/* ═════════ 25. Measured long-range figures (pre-merge) ═════════ */
section('25. 8-week figures are measured, not extrapolated');
{
  reset(['Lose fat']);
  weighIns(60, (i) => ({ w: 200 - i * 0.1, fat: 25 - i * 0.03 }), { noise: 0.2 });
  const r = run();
  dump('60 days of weigh-ins', r);
  invariants(r, 'S25');
  const m = r.horizons.monthly.join(' ');
  const w = m.match(/Over (\d+) weeks, weight is down ([\d.]+) lb/);
  ok(w && +w[1] >= 7 && +w[1] <= 8, `S25: a long-range weight line with its real span (${m})`);
  const actual = IN.gather().body.trends56.weight.span * 0.1;
  ok(w && Math.abs(+w[2] - actual) <= 1.2, `S25: the stated loss (${w && w[2]} lb) matches what was measured (~${actual.toFixed(1)} lb)`);
  ok(r.summary.length <= 160 && (r.summary.match(/[.!?](\s|$)/g) || []).length <= 2, `S25: summary ≤ 160 chars, ≤ 2 sentences ("${r.summary}")`);
}

/* ═════════ Invariant sweep over random data ═════════ */
section('Invariants over 60 random histories');
{
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let k = 0; k < 60; k++) {
    reset([['Lose fat'], ['Build muscle'], ['Get stronger'], ['Maintain'], ['Be healthier'], []][k % 6]);
    WT.db.profile.unit = k % 4 === 0 ? 'kg' : 'lb';
    if (k % 3) WT.db.profile.calorieTarget = 2000 + (k % 5) * 100;
    const days = Math.floor(rnd(0, 60));
    if (k % 5 !== 0 && days) weighIns(days, (i) => ({ w: 180 + rnd(-0.3, 0.3) * i, fat: k % 2 ? 22 + rnd(-0.1, 0.1) * i : null, lean: k % 7 === 0 ? 140 + rnd(-0.1, 0.1) * i : null }), { skip: () => Math.random() < rnd(0, 0.8), noise: rnd(0, 1) });
    if (k % 4 !== 1) training(Math.floor(rnd(3, 70)), (d) => 1 + rnd(-0.003, 0.003) * (60 - d), { every: Math.floor(rnd(1, 6)), lifts: k % 3 ? FULL : UPPER, effort: k % 2 ? 'hard' : null });
    if (k % 6 !== 2) food(Math.floor(rnd(1, 56)), () => (Math.random() < rnd(0, 0.7) ? null : Math.round(rnd(30, 220))), { cal: () => Math.round(rnd(1200, 3200)) });
    const r = run();
    invariants(r, 'random#' + k);
    if (k < 3) dump('random#' + k, r);
    ok(JSON.stringify(IN.assess(IN.gather(), null)) === JSON.stringify(IN.assess(IN.gather(), null)), `random#${k}: deterministic`);
  }
}

/* ═════════ Intel never changes generated workouts ═════════ */
section('Generation is unchanged by intel');
{
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 195 - i * 0.25, fat: 25 - i * 0.02, lean: 146 - i * 0.12 }), { noise: 0.2 });
  training(42, (d) => (d > 21 ? 1 : 0.9), { lifts: UPPER, every: 2 });
  food(28, (i) => (i % 3 === 0 ? 160 : 95));
  const gen = () => {
    const out = [];
    ['full', 'upper', 'lower', 'push'].forEach((t) => { seed = 99; out.push(WT.generate(WT.defaultSettings(t))); });
    seed = 99;
    out.push(WT.suggestNext());
    return JSON.stringify(out, (k, v) => (k === 'uid' || k === 'id' || k === 'createdAt' ? undefined : v));
  };
  WT.db.intel = { v: 1, last: null, lastSig: null, assessedAt: null, history: [] };
  const a = gen();
  const before = JSON.stringify(Object.assign({}, WT.db, { intel: null }));
  run();
  ok(JSON.stringify(Object.assign({}, WT.db, { intel: null })) === before, 'assessing writes nothing outside WT.db.intel');
  const b = gen();
  ok(a === b, 'WT.generate and WT.suggestNext give identical output with and without a stored assessment');
}

/* ═════════ Performance: about a year of data ═════════ */
section('Performance with a year of data');
{
  reset(['Lose fat']);
  weighIns(365, (i) => ({ w: 200 - i * 0.05, fat: 26 - i * 0.02, lean: 145 }), { noise: 0.4 });
  training(365, (d) => 1 + (365 - d) * 0.001, { every: 2 });
  for (let i = 1; i <= 365; i++) N.addItems([1, 2, 3, 4].map((j) => ({ name: 'Item ' + j, qty: 1, unit: 'serving', per: { p: 40, cal: 500, c: 50, f: 15 } })), N.addDays(today(), -i));
  const RealDate = require('./clock').RealDate;
  let t0 = RealDate.now();
  IN.invalidate();
  const r = IN.current({ force: true });
  const cold = RealDate.now() - t0;
  t0 = RealDate.now();
  for (let i = 0; i < 20; i++) IN.current();
  const warm = (RealDate.now() - t0) / 20;
  t0 = RealDate.now();
  IN.invalidate();
  for (let i = 0; i < 5; i++) { IN.invalidate(); IN.current(); }
  const stored = (RealDate.now() - t0) / 5;
  console.log(`  cold assessment ${cold} ms, cached call ${warm.toFixed(2)} ms, stored (no memory cache) ${stored.toFixed(1)} ms`);
  invariants(r, 'year');
  ok(cold < 1500, `a full assessment of a year of data takes < 1.5 s (${cold} ms)`);
  ok(warm < 15, `a cached call (every Home render) takes < 15 ms (${warm.toFixed(2)} ms)`);
  ok(stored < 60, `a stored-result call after a reload takes < 60 ms (${stored.toFixed(1)} ms)`);
}

/* ═════════ 26. Persistence without render-time saves (pre-merge, async) ═════════ */
(async () => {
  section('26. current() never saves; the data change’s own save persists the assessment');
  const tick = (ms) => new Promise((res) => require('timers').setTimeout(res, ms));
  reset(['Lose fat']);
  weighIns(30, (i) => ({ w: 190 - i * 0.1, fat: 24 - i * 0.06 }), { noise: 0.2 });
  training(42, () => 1);
  food(28, () => 165);
  WT.flush();
  await tick(250);
  const realSave = WT.save;
  let saves = 0;
  WT.save = function () { saves++; return realSave.apply(this, arguments); };
  const before = mem['wt.data.v1'];
  IN.invalidate();
  const r1 = run();
  ok(r1 && saves === 0 && mem['wt.data.v1'] === before, `S26a: assessing (a render) never saves or writes storage (${saves} saves)`);
  WT.save = realSave;
  // A data change schedules its own debounced save; rendering right after puts the assessment into that save
  N.addItems([{ name: 'Shake', qty: 1, unit: 'serving', per: { p: 40, cal: 200 } }], today());
  const r2 = run();
  const at2 = WT.db.intel.assessedAt;
  await tick(400);
  const stored = JSON.parse(mem['wt.data.v1']).intel;
  ok(stored.assessedAt === at2 && stored.last && stored.last.at === r2.at && IN.sameSig(stored.lastSig, IN.signature()), 'S26b: the debounced save of the food entry carries the new assessment');
  // Reload: no re-assessment stamp
  WT.load(); IN.invalidate();
  const r3 = run();
  ok(WT.db.intel.assessedAt === at2 && JSON.stringify(r3) === JSON.stringify(stored.last), 'S26c: after reload the stored assessment is served and assessedAt kept');
  // A change persisted with an immediate flush BEFORE the render (imports, removals): current() schedules its own
  // debounced save (an earlier assessment exists), so after the debounce a reload keeps the assessment time.
  let saveCalls = 0;
  const counted = function () { saveCalls++; return realSave.apply(this, arguments); };
  const backup = WT.exportData();
  clock.set(Date.now() + 5 * 60e3);
  WT.importData(backup.replace(/"proteinTarget": 160/, '"proteinTarget": 170'), 'replace');
  WT.save = counted; saveCalls = 0;
  const r4 = run();
  const at4 = WT.db.intel.assessedAt;
  WT.save = realSave;
  ok(saveCalls >= 1, `S26d(i): the render after an immediate-flush change schedules a save (${saveCalls})`);
  await tick(400);
  ok(JSON.parse(mem['wt.data.v1']).intel.assessedAt === at4, 'S26d(i): that save wrote the new assessment to storage');
  clock.set(Date.now() + 5 * 60e3);
  WT.load(); IN.invalidate();
  run();
  ok(r4 && WT.db.intel.assessedAt === at4, `S26d: an assessment made after an immediate-flush change keeps its time across a reload (${at4} → ${WT.db.intel.assessedAt})`);
  // (ii) unchanged data: repeated renders (cached and uncached) never save or write
  WT.save = counted; saveCalls = 0;
  let snapStr = mem['wt.data.v1'];
  for (let i = 0; i < 3; i++) { run(); IN.invalidate(); run(); }
  WT.save = realSave;
  await tick(400);
  ok(saveCalls === 0 && mem['wt.data.v1'] === snapStr, `S26e(ii): unchanged-data renders never save (${saveCalls})`);
  // (ii) first-ever assessment over existing data (upgrade / fresh install with a restore) never saves
  delete WT.db.intel; WT.flush(); await tick(250);
  WT.load(); IN.invalidate();
  snapStr = mem['wt.data.v1'];
  WT.save = counted; saveCalls = 0;
  ok(!!run(), 'S26f: first-ever assessment produced');
  WT.save = realSave;
  await tick(400);
  ok(saveCalls === 0 && mem['wt.data.v1'] === snapStr, `S26f(ii): a first-ever assessment (no stored signature) never saves (${saveCalls})`);
  // persist it through an ordinary save so later checks start from a stored assessment
  WT.flush(); await tick(250);
  // (iii) a new day with no new data re-assesses but never saves
  clock.set(Date.now() + 86400e3);
  WT.load(); IN.invalidate();
  snapStr = mem['wt.data.v1'];
  WT.save = counted; saveCalls = 0;
  const r5 = run();
  WT.save = realSave;
  await tick(400);
  ok(r5 && saveCalls === 0 && mem['wt.data.v1'] === snapStr, `S26g(iii): a day change without new data does not save (${saveCalls})`);
  clock.set(Date.now() - 86400e3);
  // (iv) a stale second tab: its WT.db comes from older storage whose sig matches its stored intel.lastSig;
  // another tab then writes newer data. Rendering Home in the stale tab must never save over it.
  WT.load(); IN.invalidate(); run(); WT.flush(); await tick(250);
  const oldStr = mem['wt.data.v1'];
  const staleDb = JSON.parse(oldStr);
  N.addItems([{ name: 'Other tab', qty: 1, unit: 'serving', per: { p: 30, cal: 150 } }], today());
  run(); WT.flush(); await tick(400);
  const newStr = mem['wt.data.v1'];
  ok(newStr !== oldStr, 'S26h: the other tab wrote newer data');
  mem['wt.data.v1'] = oldStr; WT.load(); mem['wt.data.v1'] = newStr; IN.invalidate();
  ok(JSON.stringify(WT.db) === JSON.stringify(staleDb) && IN.sameSig(WT.db.intel.lastSig, IN.signature()), 'S26h: stale tab holds the old data with a matching stored signature');
  WT.save = counted; saveCalls = 0;
  run(); IN.invalidate(); run();
  clock.set(Date.now() + 86400e3); IN.invalidate(); run(); clock.set(Date.now() - 86400e3);
  WT.save = realSave;
  await tick(400);
  ok(saveCalls === 0 && mem['wt.data.v1'] === newStr, `S26h(iv): rendering in a stale tab never saves over newer data (${saveCalls})`);
  WT.load(); IN.invalidate();
  clock.set(Date.now() - 10 * 60e3);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
