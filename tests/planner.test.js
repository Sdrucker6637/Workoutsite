/* Weekly meal plan + grocery list: recipe library integrity, plan generation, ingredient aggregation, quantity
 * maths, list consolidation, single-meal regeneration, persistence/migration and logging.
 * Run: node tests/planner.test.js — fully offline (network use throws). */
const fs = require('fs'), path = require('path'), vm = require('vm');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
globalThis.fetch = () => { throw new Error('network used'); };
globalThis.XMLHttpRequest = function () { throw new Error('network used'); };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'foods.js', 'fooddb.js', 'products.js', 'restaurants.js', 'estimate.js', 'brands.js', 'nutrition.js', 'lookup.js', 'feedback.js', 'engine.js', 'analytics.js', 'ingredients.js', 'recipes.js', 'meals.js', 'planner.js', 'achievements.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT, M = WT.meals, P = WT.planner;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
WT.load();
const st = () => WT.db.meals;
const fresh = () => { WT.db.meals = M.fresh(); };
const rows = (L) => L.sections.flatMap((s) => s.items);
const row = (L, id) => rows(L).find((r) => r.id === id) || L.staples.find((r) => r.id === id) || L.removed.find((r) => r.id === id);
const plan = (settings, seed) => P.create({ settings: Object.assign({ days: 5, people: 2, leftovers: 'lunch', start: '2026-12-07' }, settings), seed: seed == null ? 1 : seed });
const ids = (p) => p.meals.map((m) => m.recipe);

section('1. Recipe library: every recipe is complete and every ingredient converts to grams');
{
  fresh();
  const R = WT.PLAN_RECIPES;
  ok(Array.isArray(WT.RECIPES) && WT.RECIPES.every((r) => Array.isArray(r.a)) && WT.RECIPES !== R, 'the food log’s dish database (WT.RECIPES) is left intact');
  ok(WT.nut.parse('3 eggs').length === 1, 'and food-log parsing still works with the plan library loaded');
  ok(R.length >= 40, `a real library (${R.length} recipes)`);
  ok(new Set(R.map((r) => r.id)).size === R.length, 'recipe ids are unique');
  ok(new Set(R.map((r) => r.name.toLowerCase())).size === R.length, 'recipe names are unique');
  let unresolved = [], incomplete = [], badCal = [], implausible = [];
  R.forEach((r) => {
    if (!r.name || !r.summary || !(r.steps.length >= 3) || !r.storage || !(r.prep > 0) || !(r.cook >= 0) || !(r.servings >= 2) || !r.ing.length) incomplete.push(r.id);
    r.ing.forEach(([gid, q, u]) => {
      const it = P.item(gid);
      if (!it || !(q > 0) || P.gramsPer(it, u) == null) unresolved.push(`${r.id}:${gid}:${u}`);
    });
    const n = P.nutrition(r);
    const e = n.exact;
    const fromMacros = e.p * 4 + e.c * 4 + e.f * 9;
    if (Math.abs(fromMacros - e.cal) > Math.max(60, e.cal * 0.12)) badCal.push(`${r.id} ${Math.round(e.cal)} vs ${Math.round(fromMacros)}`);
    if (!(n.cal >= 250 && n.cal <= 900 && n.p >= 10)) implausible.push(`${r.id} ${n.cal} cal ${n.p} g`);
  });
  ok(!incomplete.length, 'each recipe has a name, summary, ≥3 steps, storage notes, times and servings ' + incomplete.join(', '));
  ok(!unresolved.length, 'every ingredient line resolves to a catalog item and grams ' + unresolved.join(', '));
  ok(!badCal.length, 'calories agree with 4/4/9 × the macros ' + badCal.join('; '));
  ok(!implausible.length, 'per-serving nutrition is plausible (250–900 cal, ≥10 g protein) ' + implausible.join('; '));
  const n = P.nutrition(P.recipe('chicken-paprikash'));
  ok(n.cal % 10 === 0 && n.ingredients > 3, 'calories are rounded (an estimate, not a false-precision figure)');
  const bases = new Set(R.map((r) => r.base)), styles = new Set(R.map((r) => r.style));
  ok(bases.size >= 6 && styles.size >= 8, `not all bowls: ${bases.size} bases, ${styles.size} styles`);
  ok(R.filter((r) => r.base === 'rice').length <= R.length * 0.3, `rice dishes are a minority (${R.filter((r) => r.base === 'rice').length} of ${R.length})`);
  ok(R.some((r) => r.tags.includes('air-fryer')) && R.filter((r) => r.tags.includes('one-pan') || r.tags.includes('one-pot')).length >= 10, 'air-fryer and one-pan/one-pot recipes exist');
  ok(['chicken-paprikash', 'garlic-butter-shrimp-potatoes', 'beef-stuffed-peppers', 'chicken-fajitas', 'beef-stroganoff', 'lemon-garlic-chicken-potatoes', 'spaghetti-meat-sauce'].every((id) => P.recipe(id)), 'the requested classics are in the library');
  const floury = R.filter((r) => r.ing.some(([g]) => /flour|cornstarch/.test(g)));
  ok(!floury.length, 'no recipe uses flour or cornstarch');
  const lines = P.lines(P.recipe('chicken-paprikash'), 8);
  const base = P.lines(P.recipe('chicken-paprikash'), 4);
  ok(Math.abs(lines[0].grams - base[0].grams * 2) < 1e-6, 'lines scale linearly with servings');
  ok(/onion/.test(P.lineText(base.find((l) => l.gid === 'onion'))), 'ingredient lines read naturally');
}

section('2. Generation: distinct recipes that honour the settings and preferences');
{
  fresh();
  const p = plan({ days: 7 }, 3);
  ok(!p.error && p.meals.length === 7, '7 days → 7 cooked dinners with lunch leftovers');
  ok(new Set(ids(p)).size === 7, 'no recipe twice in a week');
  const proteins = ids(p).map((id) => P.recipe(id).protein);
  ok(Math.max(...Object.values(proteins.reduce((a, x) => ((a[x] = (a[x] || 0) + 1), a), {}))) <= 3, 'no protein dominates the week ' + proteins.join(','));
  const sched = P.schedule(p);
  ok(sched.length === 7 && sched[0].date === '2026-12-07' && sched[1].date === '2026-12-08', 'the schedule starts on the chosen day');
  ok(sched[0].lunch == null && sched[1].lunch && sched[1].lunch.leftover, 'leftovers from last night become lunch');
  ok(P.servingsFor(p.settings, 0, P.recipe(p.meals[0].recipe)) === 4, '2 people + leftovers → cook 4 servings');

  fresh();
  const d = plan({ days: 6, leftovers: 'dinner' }, 4);
  ok(d.meals.length === 3 && ids(d).every((id) => P.recipe(id).keeps >= 1), '"cook every other night" plans 3 recipes that keep');
  fresh();
  const n = plan({ days: 4, leftovers: 'none' }, 5);
  ok(n.meals.length === 4 && P.servingsFor(n.settings, 0, P.recipe(n.meals[0].recipe)) === 2, '"cook every night" cooks exactly for the household');

  fresh();
  const q = plan({ days: 5, maxTime: 30 }, 6);
  ok(ids(q).every((id) => P.totalTime(P.recipe(id)) <= 30), '30-minute limit respected');

  fresh();
  st().prefs.diets = ['vegetarian'];
  const v = plan({ days: 4, leftovers: 'none' }, 7);
  ok(!v.error && ids(v).every((id) => P.recipe(id).protein === 'vegetarian'), 'vegetarian diet → only vegetarian recipes');
  fresh();
  st().prefs.diets = ['vegetarian'];
  const v2 = plan({ days: 7, leftovers: 'none' }, 7);
  ok(v2.error && /Not enough recipes/.test(v2.error), 'asking for more than fits explains why instead of repeating');

  fresh();
  st().prefs.dislikedText = ['shrimp', 'mushroom'];
  const bad = WT.PLAN_RECIPES.filter((r) => P.blockReason(r));
  ok(bad.some((r) => r.id === 'beef-stroganoff') && bad.some((r) => r.id === 'garlic-butter-shrimp-potatoes'), 'avoided words block the recipes that contain them');
  const a = plan({ days: 7 }, 8);
  ok(ids(a).every((id) => !P.blockReason(P.recipe(id))), 'plans skip recipes with avoided ingredients');
  fresh();
  ok(!P.blockReason(P.recipe('chicken-fajitas')), 'default avoid words (corn, cornstarch, flour) do not block fajitas');
  fresh();
  st().prefs.diets = ['no-pork'];
  ok(plan({ days: 7 }, 9).meals.every((m) => P.recipe(m.recipe).protein !== 'pork'), 'no-pork excludes pork recipes');

  fresh();
  const a1 = ids(plan({ days: 5 }, 42)), a2 = (fresh(), ids(plan({ days: 5 }, 42)));
  ok(a1.join() === a2.join(), 'the same seed gives the same plan (deterministic)');
  fresh();
  const seen = new Set();
  for (let s = 1; s <= 6; s++) ids(plan({ days: 5 }, s * 101)).forEach((id) => seen.add(id));
  ok(seen.size >= 15, `different plans draw on the library (${seen.size} recipes over 6 plans)`);
}

section('3. Ingredient reuse: optimised plans share ingredients more than random picks');
{
  fresh();
  const distinct = (list) => new Set(list.flatMap((id) => P.buyItems(P.recipe(id)))).size;
  let opt = 0, rnd = 0;
  const r = P._rng(99);
  const pool = WT.PLAN_RECIPES.filter((x) => !P.blockReason(x)).map((x) => x.id);
  for (let k = 0; k < 6; k++) {
    fresh();
    opt += distinct(ids(plan({ days: 5 }, 500 + k)));
    const pick = new Set();
    while (pick.size < 5) pick.add(pool[Math.floor(r() * pool.length)]);
    rnd += distinct([...pick]);
  }
  ok(opt < rnd, `fewer distinct items to buy (${(opt / 6).toFixed(1)} vs ${(rnd / 6).toFixed(1)} for random weeks)`);
  fresh();
  const p = plan({ days: 7 }, 11);
  const s = P.summary(p);
  ok(s.shared >= 4, `several ingredients are used by more than one recipe (${s.shared})`);
  const styles = ids(p).map((id) => P.recipe(id).style + '/' + P.recipe(id).cuisine);
  ok(new Set(styles).size === styles.length, 'but no two meals are the same style of dish from the same cuisine');
  ok(P.sharedWith(0).length >= 1, 'a meal can tell you what it shares with the rest of the week');
}

section('4. Quantity maths: grams, store units and rounding up');
{
  fresh();
  const on = P.item('onion');
  ok(P.gramsPer(on, 'onion') === 110 && P.gramsPer(on, 'cup') === 160, 'onion: 110 g each, 160 g per chopped cup');
  ok(Math.abs(P.gramsPer(P.item('ground-beef'), 'lb') - 453.6) < 0.5 && Math.abs(P.gramsPer(P.item('ground-beef'), 'oz') - 28.35) < 0.05, 'lb and oz are universal');
  const half = P.buyFor(on, 55 + 110);
  ok(half.n === 2 && half.kind === 'count', '½ onion + 1 onion = 1½ onions → buy 2');
  ok(/2 onions/.test(P.buyText(on, half)), 'shown as "2 onions" ' + P.buyText(on, half));
  ok(/^1 ?½ onions$/.test(P.needText(on, 165)), 'and the need reads 1½ onions ' + P.needText(on, 165));
  const beef = P.buyFor(P.item('ground-beef'), 680);
  ok(beef.n === 2 && /2 .*1 lb/.test(P.buyText(P.item('ground-beef'), beef)), '1½ lb ground beef → two 1 lb packs ' + P.buyText(P.item('ground-beef'), beef));
  const th = P.item('chicken-thigh');
  const tb = P.buyFor(th, 900);
  ok(tb.kind === 'w' && tb.n >= 1.98 && tb.n <= 2.25, 'by-weight items round up to a sensible step ' + P.buyText(th, tb));
  const g = P.buyFor(P.item('garlic'), 8 * 3);
  ok(g.n === 1, '8 cloves of garlic → 1 head');
  const cans = P.buyFor(P.item('black-beans'), 480);
  ok(cans.n === 2 && /2 cans/.test(P.buyText(P.item('black-beans'), cans)), '2 cans of black beans ' + P.buyText(P.item('black-beans'), cans));
  ok(P._packWords({ pack: '1 lb bag', pl: '1 lb bags' }, 1) === 'bag (1 lb)' && P._packWords({ pack: '1 lb bag', pl: '1 lb bags' }, 2) === 'bags (1 lb each)', 'pack text reads "1 bag (1 lb)", never "1 1 lb bag"');
  const e = P.parseExtra('1 1/2 lb chicken thighs');
  ok(e.n === 1.5 && e.unit.kind === 'lb' && e.name === 'chicken thighs', 'typed quantities parse: 1 1/2 lb chicken thighs');
  ok(P.parseExtra('½ cup rice').n === 0.5 && P.parseExtra('bananas').n == null, '½ cup rice, and plain names with no amount');
  ok(P.parseExtra('a dozen eggs').unit.kind === 'dozen', '"a dozen eggs"');
}

section('5. Consolidated list: one row per ingredient, grouped by aisle, staples separate');
{
  fresh();
  const p = plan({ days: 7 }, 12);
  const L = P.shoppingList(p);
  const all = rows(L).concat(L.staples);
  ok(new Set(all.map((r) => r.id)).size === all.length && new Set(all.map((r) => r.name.toLowerCase())).size === all.length, 'no ingredient appears twice');
  // totals equal the sum of every recipe's lines
  const want = {};
  p.meals.forEach((m, i) => {
    const r = P.recipe(m.recipe);
    P.lines(r, P.servingsFor(p.settings, i, r)).forEach((l) => l.gid !== 'salt-pepper' && (want[l.gid] = (want[l.gid] || 0) + l.grams));
  });
  ok(Object.entries(want).every(([gid, g]) => { const r = row(L, gid); return r && Math.abs(r.grams - g) < 1e-6; }), 'each row totals every recipe’s amount for the right number of servings');
  ok(all.every((r) => r.buy || r.staple), 'every row to buy says how much in store units');
  ok(rows(L).every((r) => { const b = P.buyFor(P.item(r.id), r.grams); return b.bought >= r.grams - 0.08 * b.unitG; }), 'never rounds down by more than rounding noise (< 0.1 of an onion / pack)');
  ok(P.buyFor(P.item('onion'), 2.25 * 110).n === 3 && P.buyFor(P.item('onion'), 2.05 * 110).n === 2, '2¼ onions → buy 3; 2.05 onions → buy 2');
  ok(L.sections.every((s) => s.items.every((r) => r.aisle === s.aisle)) && L.sections.map((s) => s.aisle).every((a, i, arr) => i === 0 || Object.keys(WT.AISLES).indexOf(arr[i - 1]) < Object.keys(WT.AISLES).indexOf(a)), 'rows are grouped by aisle in store order');
  ok(L.staples.length > 3 && L.staples.every((r) => P.item(r.id).staple), 'pantry staples (spices, oil…) are listed apart as "assumed on hand"');
  ok(!all.some((r) => r.id === 'salt-pepper'), 'salt & pepper is never on the list');
  ok(L.toBuy === rows(L).length && L.checked === 0, 'counts');
  ok(/\[ \] /.test(L.text) && L.text.split('\n').length > L.toBuy, 'plain-text copy of the list');

  // Manual additions merge into existing rows
  const on = row(L, 'onion');
  const before = on ? on.grams : 0;
  const id = P.addExtra('2 onions');
  const L2 = P.shoppingList();
  ok(id === 'onion' && rows(L2).filter((r) => r.id === 'onion').length === 1, 'typing "2 onions" merges into the Onions row');
  ok(Math.abs(row(L2, 'onion').grams - (before + 220)) < 1e-6 && row(L2, 'onion').manual.includes('2 onions'), 'and adds 2 onions to its total');
  P.addExtra('yellow onion');
  ok(rows(P.shoppingList()).filter((r) => r.id === 'onion').length === 1, 'different wording ("yellow onion") still lands on the same row');
  const bx = P.addExtra('3 bananas');
  P.addExtra('2 bananas');
  const L3 = P.shoppingList();
  const ban = rows(L3).filter((r) => /banana/i.test(r.name));
  ok(bx.startsWith('x:') && ban.length === 1 && /^5\b/.test(ban[0].buy), 'unknown items get their own row and repeat additions combine (5 bananas) ' + (ban[0] && ban[0].buy));
  ok(ban[0].aisle === 'produce', 'and land in a sensible aisle (bananas → produce)');
  P.addExtra('paper towels');
  ok(rows(P.shoppingList()).some((r) => r.name === 'Paper towels' && r.aisle === 'other'), 'non-food goes under Other');
  const cumin = P.shoppingList().staples[0];
  P.toggleNeed(cumin.id);
  ok(rows(P.shoppingList()).some((r) => r.id === cumin.id && r.buy), 'a staple you’re out of moves onto the list');
  P.toggleNeed(cumin.id);
  ok(P.shoppingList().staples.some((r) => r.id === cumin.id), 'and back to "have it"');

  // check / remove / restore
  const first = rows(P.shoppingList())[0].id;
  ok(P.check(first) === true && row(P.shoppingList(), first).checked && P.shoppingList().checked === 1, 'check off an item');
  ok(P.check(first) === false && !row(P.shoppingList(), first).checked, 'and uncheck it');
  P.remove('onion');
  const L4 = P.shoppingList();
  ok(!rows(L4).some((r) => r.id === 'onion') && L4.removed.some((r) => r.id === 'onion'), 'remove an item (already have it) — it moves to "removed"');
  ok(!st().plan.list.extra.some((e) => e.gid === 'onion'), 'removing also drops what you typed for it');
  P.restore('onion');
  ok(rows(P.shoppingList()).some((r) => r.id === 'onion'), 'restore it');
  P.remove(bx);
  ok(!rows(P.shoppingList()).some((r) => /banana/i.test(r.name)), 'remove a typed item');
  P.check(first);
  P.clearChecked();
  ok(P.shoppingList().checked === 0, 'clear all ticks');
}

section('6. Regenerating one meal keeps the rest and recalculates the list');
{
  fresh();
  const p = plan({ days: 5 }, 21);
  const before = ids(p);
  const L0 = P.shoppingList();
  // tick a row that the kept meals still need
  const keep = rows(L0).find((r) => r.uses.length && !r.uses.every((u) => u === P.recipe(before[2]).name));
  P.check(keep.id);
  const nid = P.regenerate(2, { seed: 5 });
  const after = ids(P.current());
  ok(nid && nid !== before[2] && after[2] === nid, 'slot 3 gets a different recipe');
  ok(after.every((id, i) => i === 2 || id === before[i]), 'the other four meals are unchanged');
  ok(new Set(after).size === after.length, 'and the new one isn’t a repeat of another day');
  const L1 = P.shoppingList();
  const newItems = P.buyItems(P.recipe(nid));
  ok(newItems.every((g) => row(L1, g)), 'the list now includes the new recipe’s ingredients');
  const goneOnly = P.buyItems(P.recipe(before[2])).filter((g) => !after.some((id) => P.buyItems(P.recipe(id)).includes(g)));
  ok(goneOnly.every((g) => !row(L1, g)), 'and drops what only the old recipe needed ' + goneOnly.join(','));
  const k = row(L1, keep.id);
  ok(k && (k.checked || k.short), 'items you’d already ticked stay ticked (or flag “need more”)');
  // Repeated regeneration cycles through options without immediate repeats
  const seenHere = new Set([before[2], nid]);
  let r = nid;
  for (let s = 0; s < 4; s++) { const x = P.regenerate(2, { seed: 50 + s }); ok(x && x !== r, `regenerate #${s + 2} gives something new`); seenHere.add(x); r = x; }
  ok(seenHere.size >= 5, `slot history avoids repeats (${seenHere.size} distinct)`);
  ok(P.current().meals[2].seen.length >= 5, 'the slot remembers what it has shown');
  // A "short" tick: ticked when the plan needed less, plan now needs more
  fresh();
  const q = plan({ days: 3, people: 2 }, 22);
  const tr = rows(P.shoppingList()).find((x) => P.item(x.id).buy.w || P.item(x.id).buy.count);
  P.check(tr.id);
  P.setPeople(6);
  const tr2 = row(P.shoppingList(), tr.id);
  ok(tr2.short && !tr2.checked, 'more people → a ticked item is flagged as short instead of silently “done”');
  ok(q.meals.every((m, i) => m.recipe === P.current().meals[i].recipe), 'changing people rescales but keeps the recipes');
  // Locks survive a re-plan; explicit picks
  fresh();
  const z = plan({ days: 5 }, 30);
  P.toggleLock(1);
  const locked = z.meals[1].recipe;
  const z2 = P.create({ settings: z.settings, seed: 31, keep: P.current() });
  ok(z2.meals[1].recipe === locked && z2.meals[1].locked, 'a locked meal survives “new plan”');
  const alt = P.alternatives(0, 5);
  ok(alt.length === 5 && alt.every((a) => !ids(z2).includes(a.recipe.id)) && alt.every((a) => Array.isArray(a.shares)), 'alternatives exclude this week’s recipes and say what they share');
  ok(P.setMeal(0, alt[0].recipe.id) && P.current().meals[0].recipe === alt[0].recipe.id, 'pick a specific alternative');
}

section('7. Persistence and migration');
{
  fresh();
  const p = plan({ days: 4 }, 40);
  P.check(rows(P.shoppingList())[0].id);
  P.addExtra('coffee');
  WT.flush();
  const saved = JSON.parse(mem['wt.data.v1']);
  ok(saved.meals.plan && saved.meals.plan.id === p.id, 'the plan is saved in the main data key');
  WT.load();
  const back = P.current();
  ok(back && ids(back).join() === ids(p).join() && back.settings.days === 4, 'reloads with the same recipes and settings');
  ok(Object.keys(back.list.checked).length === 1 && back.list.extra.length === 1, 'and the same ticks and added items');
  ok(P.shoppingList().toBuy > 0, 'list rebuilds after reload');

  // Old data (schema 2, no plan) upgrades cleanly and keeps everything else
  const old = JSON.parse(mem['wt.data.v1']);
  old.meals.schema = 2;
  delete old.meals.plan;
  delete old.meals.planHistory;
  old.meals.favorites = [{ key: 'x', name: 'Kept' }];
  old.meals.prefs.servings = 3;
  mem['wt.data.v1'] = JSON.stringify(old);
  WT.load();
  ok(st().schema === 3 && st().plan === null && Array.isArray(st().planHistory), 'schema 2 → 3 adds an empty plan');
  ok(st().favorites.length === 1 && st().prefs.servings === 3, 'without touching saved recipes or prefs');
  ok(P.DEFAULTS().people === 3, 'new plans default to your usual serving count');

  // Corrupt / unknown data is cleaned, not crashed on
  const bad = { v: 1, id: 'p1', settings: { days: 99, people: -2, leftovers: 'weird', maxTime: 17, start: 'nope' }, meals: [{ recipe: 'no-such-recipe' }, { recipe: 'chicken-fajitas', locked: 1 }, 'junk'], list: { checked: { onion: 'x' }, extra: [{ text: '' }, { text: 'milk', gid: 'milk' }] } };
  const n = M.normalizePlan(bad);
  ok(n && n.meals.length === 1 && n.meals[0].recipe === 'chicken-fajitas' && n.meals[0].locked === true, 'unknown recipes are dropped from a stored plan');
  ok(n.settings.days === 7 && n.settings.people === 1 && n.settings.leftovers === 'none' && n.settings.maxTime === 0 && /^\d{4}-/.test(n.settings.start), 'settings are clamped to valid values');
  ok(n.list.extra.length === 1 && typeof n.list.removed === 'object', 'list fields are repaired');
  ok(M.normalizePlan(null) === null && M.normalizePlan({ meals: [] }) === null, 'an empty plan normalises to none');
  ok(M.normalize(M.normalize(st())).schema === 3, 'normalising is idempotent');

  // Import (merge) keeps this device's plan; takes the backup's only if there is none here
  fresh();
  const mine = plan({ days: 3 }, 41);
  const backup = JSON.parse(WT.exportData());
  backup.data.meals.plan = JSON.parse(JSON.stringify(mine));
  backup.data.meals.plan.id = 'plan-from-backup';
  backup.data.meals.planHistory = ['beef-stroganoff'];
  WT.importData(JSON.stringify(backup), 'merge');
  ok(st().plan.id === mine.id, 'merge import keeps the plan on this device');
  ok(st().planHistory.includes('beef-stroganoff'), 'and merges recent-recipe history');
  P.clear();
  ok(P.current() === null && st().planHistory.length >= 3, 'clearing a plan remembers its recipes for variety');
  WT.importData(JSON.stringify(backup), 'merge');
  ok(st().plan && st().plan.id === 'plan-from-backup', 'with no plan here, the backup’s plan is used');

  // A recent plan's recipes are less likely next time
  fresh();
  const w1 = ids(plan({ days: 5 }, 60));
  const w2 = ids(plan({ days: 5 }, 60));
  ok(w2.filter((id) => w1.includes(id)).length <= 2, `the next plan mostly avoids last plan’s recipes (${w2.filter((id) => w1.includes(id)).length} repeats)`);
}

section('8. Logging a planned meal to the food diary');
{
  fresh();
  const before = WT.db.nutrition.entries.length;
  const e = P.logServing('chicken-paprikash', '2026-12-07');
  const n = P.nutrition(P.recipe('chicken-paprikash'));
  ok(e && WT.db.nutrition.entries.length === before + 1, 'adds one diary entry');
  ok(e.name === 'Chicken paprikash with egg noodles' || /paprikash/i.test(e.name), 'named after the recipe');
  ok(Math.abs(e.per.p - n.exact.p) <= 0.5 && Math.abs(e.per.cal - n.exact.cal) <= 0.5, 'with the recipe’s per-serving totals');
  ok(e.conf === 'estimated' && /estimates/.test(e.note), 'labelled as an estimate');
  ok(e.recipe && e.recipe.key === 'lib:chicken-paprikash', 'linked back to the recipe');
}

section('9. Audit regressions: restrictions at the ingredient level, typed items, removals, variety, honest times');
{
  const blockedBy = (words, diets) => { fresh(); st().prefs.dislikedText = words; st().prefs.diets = diets || []; return WT.PLAN_RECIPES.filter((r) => P.blockReason(r)).map((r) => r.id); };
  ok(blockedBy(['beef']).includes('garlic-butter-steak-bites'), 'avoiding "beef" also blocks sirloin steak dishes');
  const cheese = blockedBy(['cheese']);
  ok(['ground-beef-tacos', 'beef-stuffed-peppers', 'spaghetti-meat-sauce', 'shakshuka-feta'].every((id) => cheese.includes(id)), 'avoiding "cheese" blocks cheddar, mozzarella, Parmesan and feta dishes');
  ok(blockedBy(['scallions']).includes('korean-beef-rice') && blockedBy(['prawns']).includes('shrimp-fried-rice'), 'other names work (scallions → green onions, prawns → shrimp)');
  const pep = blockedBy(['pepper']);
  ok(pep.includes('chicken-fajitas') && !pep.includes('garlic-butter-steak-bites') && pep.length < 15, `"pepper" means bell peppers, not the salt & pepper in every recipe (${pep.length} blocked)`);
  ok(blockedBy(['black pepper']).length > 30, 'but "black pepper" does block seasoned recipes');
  ok(blockedBy(['chicken broth']).length < blockedBy(['broth']).length && !blockedBy(['chicken broth']).includes('lentil-vegetable-soup') && blockedBy(['vegetable broth']).includes('lentil-vegetable-soup'), 'chicken broth and vegetable broth are told apart');
  const fromKitchen = (id) => { fresh(); st().prefs.disliked = [id]; return WT.PLAN_RECIPES.filter((r) => P.blockReason(r)); };
  const uses = (rs, g) => WT.PLAN_RECIPES.filter((r) => r.ing.some(([x]) => x === g)).every((r) => rs.includes(r));
  ok(uses(fromKitchen('rice'), 'rice') && fromKitchen('rice').length >= 5, 'avoiding Rice picked from the kitchen list blocks the plan’s rice dishes');
  ok(['canned-tomatoes', 'tomato-paste', 'marinara'].every((g) => uses(fromKitchen('tomato'), g)), 'and avoiding Tomatoes covers canned tomatoes, paste and marinara');
  ok(!fromKitchen('potato').some((r) => r.ing.some(([g]) => g === 'sweet-potato') && !r.ing.some(([g]) => g === 'potato' || g === 'potato-starch')) && P.blockReason({ ing: [['marinara', 1, 'jar']] }) === null, 'without knocking out sweet potatoes for "potatoes" or marinara for "pasta"');
  fresh(); st().prefs.disliked = ['pasta']; ok(P.blockReason({ ing: [['marinara', 1, 'jar']] }) === null, 'pasta ≠ pasta sauce');
  const meatTag = (r) => r.ing.some(([g]) => ['meat', 'poultry', 'fish', 'shellfish'].some((t) => WT.ING.get(P.item(g).nut) && (WT.ING.get(P.item(g).nut).tags || []).concat(P.item(g).tags || []).includes(t)));
  fresh(); st().prefs.diets = ['vegetarian'];
  const veg = WT.PLAN_RECIPES.filter((r) => !P.blockReason(r));
  ok(veg.length >= 5 && veg.every((r) => !meatTag(r) && !r.ing.some(([g]) => g === 'broth')), 'vegetarian recipes contain no meat, fish or chicken broth: ' + veg.map((r) => r.id).join(', '));
  ok(P.recipe('lentil-vegetable-soup').ing.some(([g]) => g === 'veg-broth'), 'lentil soup uses vegetable broth');
  fresh(); st().prefs.diets = ['pescatarian'];
  ok(WT.PLAN_RECIPES.filter((r) => !P.blockReason(r)).every((r) => !r.ing.some(([g]) => ['broth', 'beef-broth'].includes(g))), 'pescatarian recipes contain no chicken or beef broth');

  fresh();
  ok(!P.matchItem('avocado oil') && !P.matchItem('ground chicken') && !P.matchItem('chicken sausage'), 'typed items aren’t merged into a different product (avocado oil, ground chicken, chicken sausage)');
  ok(P.matchItem('vegetable broth').id === 'veg-broth' && P.matchItem('2 large red onions'.replace(/^2 /, '')).id === 'onion' && P.matchItem('baby carrots').id === 'carrot', 'descriptive words still merge (large red onions → Onions)');

  fresh();
  plan({ days: 3, people: 2, leftovers: 'none' }, 4);
  const r0 = rows(P.shoppingList()).find((x) => P.item(x.id).buy.count || P.item(x.id).buy.w);
  P.remove(r0.id);
  ok(P.shoppingList().removed.some((x) => x.id === r0.id), 'removed (“I have it”)');
  P.setPeople(8);
  const back = rows(P.shoppingList()).find((x) => x.id === r0.id);
  ok(back && back.back, 'if the plan later needs more of a removed item, it comes back on the list, flagged');
  P.check(r0.id);
  ok(row(P.shoppingList(), r0.id).checked && !st().plan.list.removed[r0.id], 'ticking it clears the old “have it” mark');
  fresh();
  const pl = plan({ days: 7 }, 5);
  if (pl.meals.some((m) => P.recipe(m.recipe).ing.some(([g]) => g === 'potato-starch'))) ok(rows(P.shoppingList()).some((x) => x.id === 'potato-starch'), 'potato starch is listed to buy (not assumed on hand)');
  ok(WT.GROCERY.filter((g) => g.staple).every((g) => ['condiments', 'spices'].includes(g.aisle) || g.id === 'butter'), 'only oils, sauces, spices and butter are assumed on hand');

  // Variety between first plans (different seeds) and across consecutive weeks
  const firsts = {};
  for (let k = 0; k < 12; k++) { fresh(); ids(plan({ days: 5, leftovers: 'none' }, 900 + k)).forEach((id) => (firsts[id] = (firsts[id] || 0) + 1)); }
  const top = Math.max(...Object.values(firsts));
  ok(Object.keys(firsts).length >= 15 && top <= 10, `different seeds give different weeks (${Object.keys(firsts).length} recipes over 12 first plans; most common in ${top}/12)`);
  fresh();
  const weeks = [];
  for (let w = 0; w < 8; w++) weeks.push(ids(plan({ days: 7 }, 300 + w)));
  const distinct8 = new Set(weeks.flat()).size;
  const maxOverlap = Math.max(...weeks.map((wk, i) => Math.max(0, ...weeks.slice(Math.max(0, i - 3), i).map((pw) => wk.filter((id) => pw.includes(id)).length))));
  const nextOverlap = Math.max(...weeks.slice(1).map((wk, i) => wk.filter((id) => weeks[i].includes(id)).length));
  ok(distinct8 >= 28 && maxOverlap <= 3 && nextOverlap <= 1, `8 weeks in a row use ${distinct8} recipes; at most ${nextOverlap} repeat from the week before and ${maxOverlap} from the 3 weeks before`);
  // Times: dishes that cook rice include bringing water to the boil and resting
  const riceIn = WT.PLAN_RECIPES.filter((r) => r.steps.some((x) => /simmer on low 15 minutes/.test(x)));
  ok(riceIn.every((r) => r.cook >= 20) && !riceIn.some((r) => r.tags.includes('quick') && P.totalTime(r) > 30), 'recipes that cook rice allow ≥ 20 min, and none claims “quick” beyond 30 min');
  ok(P.totalTime(P.recipe('shrimp-fried-rice')) >= 45, 'fried rice counts cooling the rice');
}

section('10. Speed');
{
  fresh();
  const t = Date.now();
  plan({ days: 7 }, 70);
  const ms = Date.now() - t;
  ok(ms < 2000, `a 7-day plan is built in ${ms} ms`);
}

console.log(`\n${pass} passed, ${fail} failed`);
setTimeout(() => process.exit(fail ? 1 : 0), 200);
