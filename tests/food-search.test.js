/* Food search reliability: Starbucks / restaurant coverage, word order, provider outages vs. empty results,
 * fallback between providers, relaxed retries, the USDA demo-key budget, ingredient estimates vs. published
 * values, and manual entry. Network is mocked.   node tests/food-search.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'engine.js', 'foods.js', 'fooddb.js', 'products.js', 'restaurants.js', 'estimate.js', 'brands.js', 'nutrition.js', 'lookup.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT, N = WT.nut, L = WT.lookup, E = WT.estimate;
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };
const section = (s) => console.log(s);
WT.load();
WT.save = () => {};
const one = (t) => N.parse(t)[0];

/* ───────── 1. Starbucks branded drinks, any word order ───────── */
section('Starbucks sugar-free vanilla protein latte, in any word order');
const ORDERS = ['Starbucks sugar free vanilla protein latte', 'Starbucks protein latte sugar-free vanilla', 'Sugar-free vanilla protein latte Starbucks', 'starbucks SF vanilla protein latte', 'sugarfree vanilla protein latte from starbucks'];
for (const q of ORDERS) {
  const it = one(q);
  ok(it && it.foodId === 'r:starbucks:sf-vanilla-protein-latte', `parse “${q}” → Starbucks SF vanilla protein latte (got ${it && (it.foodId || it.name)})`);
  ok(it && it.conf === 'estimated' && /Starbucks/.test(it.note), `“${q}”: labelled estimated with its source`);
  ok(it && it.per.p === 29 && it.per.cal === 230 && it.unit === 'medium' && /Grande/.test(it.name), `“${q}”: Grande, 230 cal, 29 g protein`);
  const top = N.searchAll(q, 5)[0];
  ok(top && top.id === 'r:starbucks:sf-vanilla-protein-latte', `search “${q}” → same item first (got ${top && top.name})`);
}
{
  const it = one('venti iced starbucks sugar free vanilla protein latte');
  ok(it.foodId === 'r:starbucks:iced-sf-vanilla-protein-latte' && it.unit === 'large' && /Venti/.test(it.name), 'size and “iced” are read: ' + it.name);
  ok(it.per.cal > 200 && it.per.p > 29, 'Venti scales up from Grande: ' + JSON.stringify(it.per));
  const t = one('tall starbucks protein latte');
  ok(t.foodId === 'r:starbucks:protein-latte' && t.unit === 'small' && t.per.cal < 230, 'Tall scales down: ' + JSON.stringify(t.per));
  const v = N.searchAll('starbucks vanilla protein latte', 4);
  ok(v[0].id === 'r:starbucks:vanilla-protein-latte', 'without “sugar free” the regular version ranks first: ' + v.map((r) => r.name).join(' | '));
  const iced = N.searchAll('iced starbucks vanilla protein latte', 4);
  ok(iced[0].id === 'r:starbucks:iced-vanilla-protein-latte', '“iced” puts the iced version first: ' + iced[0].name);
}
section('Other Starbucks and restaurant items');
for (const [q, id] of [['starbucks grande caffe latte', 'r:starbucks:latte'], ['starbucks egg bites', 'r:starbucks:egg-bites-bacon'], ['starbucks spinach feta wrap', 'r:starbucks:spinach-feta-wrap'], ['starbucks cold brew', 'r:starbucks:cold-brew'], ['starbucks pink drink', 'r:starbucks:pink-drink'], ['venti starbucks caramel macchiato', 'r:starbucks:caramel-macchiato'], ['chipotle chicken', 'r:chipotle:chicken'], ['big mac', 'r:mcdonalds:big-mac']]) {
  const it = one(q);
  ok(it && it.foodId === id, `“${q}” → ${id} (got ${it && (it.foodId || JSON.stringify(it).slice(0, 80))})`);
}
ok(WT.CHAINS.find((c) => c.id === 'starbucks').items.every((it) => (it.st || 'estimated') === 'estimated'), 'every Starbucks item is labelled estimated (values not re-checked against Starbucks)');
ok(WT.CHAINS.find((c) => c.id === 'starbucks').items.every((it) => (it.sizes ? Object.values(it.sizes) : [it.m]).every((m) => m.length === 4 && m.every((v) => v >= 0) && Math.abs(m[1] * 4 + m[2] * 4 + m[3] * 9 - m[0]) <= Math.max(45, m[0] * 0.2))), 'Starbucks values are internally consistent (4/4/9 within 20%)');

/* ───────── 2. Ingredient-based estimates ───────── */
section('Ingredient-based estimates: labelled, assumptions shown, editable');
{
  const e = E.drink('grande latte');
  ok(e && Math.abs(e.per.cal - 190) <= 15 && Math.abs(e.per.p - 13) <= 1.5, 'a 2% grande latte estimate lands near the published 190 cal / 13 g: ' + JSON.stringify(e.per));
  const sf = E.drink('dunkin sugar free vanilla oat latte');
  ok(sf && sf.status === 'estimated' && sf.milk === 'oat' && sf.sugarFree, 'oat milk + sugar-free recognized');
  ok(sf.assumptions.some((a) => /sugar-free vanilla syrup \(counted as 0 cal\)/.test(a)) && sf.assumptions.some((a) => /oat milk/.test(a)) && sf.assumptions.some((a) => /size not given/.test(a)), 'assumptions listed: ' + sf.assumptions.join(' | '));
  const reg = E.drink('vanilla oat latte');
  ok(reg.per.cal - sf.per.cal === 80, 'four pumps of regular syrup add 80 cal over sugar-free');
  const pr = E.drink('large iced protein latte with almond milk');
  ok(pr.protein && pr.iced && pr.size === 'large' && pr.per.p >= 20, 'protein, iced and size: ' + pr.name + ' ' + JSON.stringify(pr.per));
  ok(E.drink('mocha protein bar') === null && E.drink('starbucks frappuccino bottle') === null && E.drink('latte k cups') === null, 'packaged foods named after drinks are not estimated as drinks');
  ok(E.drink('chicken burrito') === null, 'non-drinks: no estimate');
  const it = one('dunkin sugar free vanilla oat latte');
  ok(it.src === 'estimate' && it.conf === 'estimated' && it.estimate && it.assumptions.length >= 3, 'parse: unknown café → ingredient estimate, not a published value');
  ok(/Estimate from ingredients, not a published value/.test(it.note), 'the note says it is an estimate: ' + it.note.slice(0, 80));
  ok(N.confidence(it).level === 'low', 'shown as a rough estimate, never “exact”');
  const again = N.resolveAs({ id: 'x', text: 'foo', qty: 2 }, it.foodId);
  ok(again.src === 'estimate' && again.per.cal === it.per.cal && again.qty === 2, 'a picked estimate re-resolves from its id (search → review)');
  const s = N.searchAll('dunkin sugar free vanilla oat latte', 6);
  ok(s[0].kind === 'Estimate from ingredients' && s[0].status === 'estimated' && s[0].estimate.assumptions.length, 'search lists the estimate first when no exact item exists');
  const sb = N.searchAll('Starbucks sugar free vanilla protein latte', 12);
  ok(sb.findIndex((r) => r.kind === 'Estimate from ingredients') > 0, 'with an exact menu item the estimate ranks below it');
  // editable: the review edits per-serving values; an edited estimate becomes your numbers
  const ed = Object.assign({}, it, { per: Object.assign({}, it.per, { cal: 180 }), edited: true, conf: 'user' });
  ok(ed.per.cal === 180 && N.confidence(Object.assign({}, ed, { src: 'manual' })).level === 'high', 'edited values are yours');
  ok(one('latte').foodId === 'latte' && one('latte').per.cal === 190, 'a plain “latte” keeps the generic USDA-style entry');
}

/* ───────── 3. Query normalization ───────── */
section('Query normalization');
ok(L.queryKey('Starbucks sugar free vanilla protein latte') === L.queryKey('Sugar-free vanilla protein latte Starbucks') && L.queryKey('Starbucks protein latte sugar-free vanilla') === L.queryKey('starbucks  SUGAR FREE vanilla protein latte'), 'word order and hyphens share one cache key');
ok(L.relaxQuery('Starbucks sugar free vanilla protein latte') === 'starbucks protein latte', 'relaxed query drops order/flavor modifiers: ' + L.relaxQuery('Starbucks sugar free vanilla protein latte'));
ok(L.relaxQuery('chicken breast') === '', 'nothing to relax → no retry');
ok(!L.validQuery('!!') && !L.validQuery('7') && L.validQuery('036632075109') && L.validQuery('kind bar'), 'invalid queries are recognized');

/* ───────── 4. Providers: outage vs. empty vs. fallback ───────── */
const FDC_LATTE = { foods: [{ fdcId: 777, description: 'PROTEIN LATTE', dataType: 'Branded', brandOwner: 'Starbucks Coffee Company', brandName: 'STARBUCKS', servingSize: 325, servingSizeUnit: 'ml', foodNutrients: [{ nutrientId: 1008, unitName: 'KCAL', value: 40 }, { nutrientId: 1003, unitName: 'G', value: 6.2 }, { nutrientId: 1005, unitName: 'G', value: 3 }, { nutrientId: 1004, unitName: 'G', value: 0.6 }] }] };
const OFF_LATTE = { hits: [{ code: '0012000204420', product_name: 'Vanilla Latte', brands: 'Starbucks', serving_size: '13.7 fl oz (405 ml)', serving_quantity: 405, nutriments: { 'energy-kcal_100g': 47, proteins_100g: 2.2, carbohydrates_100g: 7.4, fat_100g: 1 } }] };
let calls = [], mode = {};
globalThis.fetch = async (url) => {
  calls.push(url);
  const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  if (mode.offline) throw new TypeError('Failed to fetch');
  const q = new URL(url).searchParams.get('query') || new URL(url).searchParams.get('q') || new URL(url).searchParams.get('search_terms') || '';
  if (url.startsWith('https://api.nal.usda.gov/')) {
    if (mode.fdc === 'network') throw new TypeError('Failed to fetch'); // e.g. a 429 whose reply has no CORS header
    if (mode.fdc === 429) return resp(429, {});
    if (mode.fdc === 'empty') return resp(200, { foods: [] });
    if (mode.fdc === 'relax') return resp(200, q.split(' ').length > 3 ? { foods: [] } : FDC_LATTE);
    return resp(200, FDC_LATTE);
  }
  if (url.includes('openfoodfacts.org')) {
    if (mode.off === 'network') throw new TypeError('Failed to fetch');
    if (mode.off === 'empty') return resp(200, url.includes('search.openfoodfacts') ? { hits: [] } : { products: [] });
    return resp(200, url.includes('search.openfoodfacts') ? OFF_LATTE : { products: OFF_LATTE.hits });
  }
  return resp(404, {});
};
globalThis.navigator = { onLine: true };
const fresh = () => {
  L.clearCache();
  L.resetBudget();
  calls = [];
};

(async () => {
  section('Provider outcomes');
  fresh();
  mode = { fdc: 'network' };
  let r = await L.search('Starbucks sugar free vanilla protein latte');
  ok(r.outcome === 'results' && r.results.length && r.results.every((x) => x.src === 'off'), 'USDA down → Open Food Facts results still shown');
  ok(r.errors.length === 1 && r.errors[0].src === 'fdc' && /didn’t respond/.test(r.errors[0].text) && !/Couldn’t reach/.test(r.errors[0].text), 'USDA failure is a soft note, not “Couldn’t reach”: ' + r.errors[0].text);
  ok(r.providers.find((p) => p.src === 'fdc').state === 'failed' && r.providers.find((p) => p.src === 'off').state === 'ok', 'per-provider state reported');

  fresh();
  mode = { fdc: 'empty', off: 'empty' };
  r = await L.search('zzqx unknown product');
  ok(r.outcome === 'none' && r.errors.length === 0 && r.results.length === 0, 'both answered, nothing found → outcome “none”, no error');

  fresh();
  mode = { fdc: 'network', off: 'network' };
  r = await L.search('starbucks protein latte');
  ok(r.outcome === 'unavailable' && r.errors.length === 2, 'both down → “unavailable” (an outage, not “no results”)');

  fresh();
  mode = { offline: true };
  navigator.onLine = false;
  r = await L.search('starbucks protein latte');
  navigator.onLine = true;
  ok(r.outcome === 'offline' && r.errors.length === 1 && /offline/.test(r.errors[0].text), 'offline → one offline note');

  fresh();
  mode = {};
  r = await L.search('!!');
  ok(r.outcome === 'invalid' && calls.length === 0, 'invalid query → no network call, outcome “invalid”');

  section('Fallback and relaxed retry');
  fresh();
  mode = { fdc: 'relax', off: 'empty' };
  r = await L.search('Starbucks sugar free vanilla protein latte');
  ok(r.outcome === 'results' && r.relaxed === 'starbucks protein latte' && r.results.every((x) => x.relaxed), 'no match with every word → retried as “starbucks protein latte”, results marked relaxed');
  ok(calls.filter((u) => u.includes('nal.usda.gov')).length === 2, 'USDA asked twice (full, then relaxed)');

  fresh();
  mode = {};
  await L.search('Starbucks sugar free vanilla protein latte');
  const n = calls.length;
  r = await L.search('Sugar-free vanilla protein latte Starbucks');
  ok(r.cached && calls.length === n, 'reordered query answered from the cache, no new request');

  section('USDA demo-key budget');
  fresh();
  mode = { fdc: 429 };
  r = await L.search('oat milk latte');
  ok(r.errors.some((e) => e.src === 'fdc' && /limit/.test(e.text)), 'rate limit explained: ' + (r.errors[0] || {}).text);
  ok(L.fdcHold() === 'paused', 'after a 429, USDA pauses');
  calls = [];
  mode = {};
  r = await L.search('almond milk latte', { auto: true });
  ok(!calls.some((u) => u.includes('nal.usda.gov')) && r.providers.find((p) => p.src === 'fdc').state === 'skipped' && r.outcome === 'results', 'while paused, USDA is skipped and Open Food Facts still answers');
  L.resetBudget();
  for (let i = 0; i < 24; i++) mem['wt.fdcbudget.v1'] = JSON.stringify({ calls: Array.from({ length: i + 1 }, () => Date.now()), pauseUntil: 0 });
  ok(L.fdcHold() === 'budget', 'demo key: 24 calls in the hour → automatic searches leave USDA out');
  calls = [];
  r = await L.search('soy latte', { auto: true });
  ok(!calls.some((u) => u.includes('nal.usda.gov')) && /hourly limit/.test(r.errors[0].text), 'auto search skips USDA, says why: ' + r.errors[0].text);
  calls = [];
  r = await L.search('coconut latte');
  ok(calls.some((u) => u.includes('nal.usda.gov')), 'a search you start yourself still asks USDA');
  WT.db.profile.fdcKey = 'my-own-key';
  ok(L.fdcHold() === '', 'with your own key the demo budget does not apply');
  delete WT.db.profile.fdcKey;

  section('Manual entry');
  {
    const saved = N.saveFood({ name: 'Local café oat cortado', unit: 'serving', qty: 1, per: { cal: 120, p: 3, c: 12, f: 6 }, status: 'user', source: { name: 'Entered by you' } }, false);
    const it = N.resolveAs({ id: 'm', text: 'oat cortado', qty: 1 }, 'my:' + saved.id);
    ok(it.per.cal === 120 && it.src === 'my', 'a food entered by hand is picked like any search result');
    ok(N.searchAll('local cafe oat cortado', 3)[0].id === 'my:' + saved.id, 'and is found by search next time');
  }

  section('Provenance: source, status, serving, assumptions survive logging');
  {
    const before = JSON.stringify(WT.db.nutrition.entries);
    const est = one('dunkin sugar free vanilla oat latte');
    const rest = one('Starbucks sugar free vanilla protein latte');
    const [ee, re] = N.addItems([est, rest], N.dayKey(), 'breakfast');
    ok(ee.src === 'estimate' && ee.conf === 'estimated' && ee.unit === 'drink' && ee.foodId.startsWith('e:'), 'estimate entry keeps its kind, status and unit');
    ok(Array.isArray(ee.assumptions) && ee.assumptions.length === est.assumptions.length && /not a published value/.test(ee.note), 'estimate entry keeps its assumptions as a list and in the note');
    ok(re.src === 'restaurant' && re.conf === 'estimated' && re.unit === 'medium' && re.foodId === 'r:starbucks:sf-vanilla-protein-latte' && /Starbucks/.test(re.note), 'restaurant entry keeps its source, status and size');
    ok(N.resolveAs({ id: 'z', text: '', qty: 1 }, ee.foodId).per.cal === ee.per.cal, 'the estimate can be rebuilt from the stored id');
    ok(JSON.stringify(WT.db.nutrition.entries.slice(0, -2)) === before, 'earlier entries are untouched');
  }

  section('Your corrections win over bundled values, without overwriting your foods');
  {
    const q = 'Starbucks sugar free vanilla protein latte';
    // a custom food you made earlier with exactly the item's name must not be replaced
    const mineBefore = N.saveFood({ name: 'Starbucks Sugar-Free Vanilla Protein Latte (Grande)', unit: 'serving', qty: 1, per: { cal: 999, p: 1, c: 1, f: 1 }, status: 'user', source: { name: 'Entered by you' } }, false);
    const snapshot = JSON.stringify(mineBefore);
    const foodsBefore = WT.db.nutrition.foods.length;
    ok(one(q).foodId === 'my:' + mineBefore.id, 'a custom food of yours with the same name already wins over the bundled item');
    const it = N.resolveAs({ id: 'c1', text: q, qty: 1 }, 'r:starbucks:sf-vanilla-protein-latte');
    const corrected = Object.assign({}, it, { per: Object.assign({}, it.per, { cal: 210, p: 31 }), edited: true, origConf: it.conf, conf: 'user', text: q });
    const lib = N.remember(corrected);
    ok(lib && lib.status === 'user' && lib.per.cal === 210 && lib.per.p === 31, 'the correction is saved to My foods as yours');
    ok(lib.basedOn === 'r:starbucks:sf-vanilla-protein-latte' && lib.correctedFrom.status === 'estimated' && /Starbucks/.test(lib.correctedFrom.note), 'it records what it corrected (item, original status and source)');
    ok(lib.unit === 'medium', 'it keeps the serving size (Grande)');
    ok(JSON.stringify(WT.db.nutrition.foods.find((f) => f.id === mineBefore.id)) === snapshot && lib.id !== mineBefore.id && /your values/.test(lib.name), 'an existing custom food with the same name is left as it was: ' + lib.name);
    ok(WT.db.nutrition.foods.length === foodsBefore + 1, 'exactly one food added');
    const again = N.remember(Object.assign({}, corrected, { name: lib.name, per: Object.assign({}, corrected.per, { cal: 205 }) }));
    ok(again.id === lib.id && again.per.cal === 205 && WT.db.nutrition.foods.length === foodsBefore + 1, 'correcting the same item again updates your correction, no duplicate');
    WT.db.nutrition.foods = WT.db.nutrition.foods.filter((f) => f.id !== mineBefore.id); // (so the next checks see only the correction)
    const p1 = one(q);
    ok(p1.foodId === 'my:' + lib.id && p1.per.cal === 205, 'typing the same words now uses your values');
    const top = N.searchAll('Starbucks protein latte sugar-free vanilla', 5);
    const iMine = top.findIndex((r) => r.id === 'my:' + lib.id), iBundled = top.findIndex((r) => r.id === 'r:starbucks:sf-vanilla-protein-latte');
    ok(iMine >= 0 && (iBundled < 0 || iMine < iBundled), 'search (any word order) lists your corrected food above the bundled estimate: ' + top.map((r) => r.name).join(' | '));
    const venti = one('venti starbucks sugar free vanilla protein latte');
    ok(venti.foodId === 'r:starbucks:sf-vanilla-protein-latte' && venti.unit === 'large', 'a Grande correction is not applied to a Venti (bundled Venti values, still labelled estimate)');
    ok(one('starbucks egg bites').foodId === 'r:starbucks:egg-bites-bacon' && one('large iced protein latte').src === 'estimate', 'a correction never captures other items of the same brand or with shared words');
    // an edited ingredient estimate keeps its assumptions
    const e = one('large iced protein latte with almond milk');
    const elib = N.remember(Object.assign({}, e, { per: Object.assign({}, e.per, { p: 30 }), edited: true, origConf: 'estimated', conf: 'user', text: 'large iced protein latte with almond milk' }));
    ok(elib && elib.assumptions && elib.assumptions.length === e.assumptions.length && elib.basedOn.startsWith('e:') && elib.per.p === 30, 'a corrected estimate keeps the assumptions it started from');
    ok(one('large iced protein latte with almond milk').foodId === 'my:' + elib.id, 'and is used next time');
    ok(N.parse('large iced protein latte with almond milk').length === 1 && e.assumptions.some((a) => /almond milk/.test(a)) && /almond/.test(e.name), '“latte with almond milk” is one drink, not a latte plus a glass of milk: ' + e.name);
    // an unedited restaurant item is not copied into My foods
    const n = WT.db.nutrition.foods.length;
    ok(N.remember(one('starbucks egg bites')) === null && WT.db.nutrition.foods.length === n, 'logging a bundled item unchanged adds nothing to My foods');
  }

  console.log(`\n${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
