/* Type-aware set defaults in the workout screen: node tests/progression-ui.test.js (requires playwright)
 * A Regular set's weight default comes from the previous Regular performance, never from a Heavy one; with
 * only another set type logged the weight stays blank and the "Last …" label says which type it was. */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };
const daysAgo = (n, h = 17) => { const d = new Date(Date.now() - n * 864e5); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const sets = (w, r, n = 3) => Array.from({ length: n }, () => ({ w: String(w), r: String(r), done: true }));
const item = (uid, exId, intensity, s, extra) => Object.assign({ uid, exId, name: exId, intensity, targetSets: s.length, repMin: intensity === 'heavy' ? 5 : 8, repMax: intensity === 'heavy' ? 8 : 12, rest: 90, sets: s }, extra || {});
const sess = (id, d, exercises) => ({ id, type: 'custom', title: 'T', startedAt: daysAgo(d, 16), endedAt: daysAgo(d), durationSec: 3600, totals: { sets: 3, volume: 1 }, prs: [], exercises });
const SEED = {
  version: 8,
  profile: { name: 'T', unit: 'lb', theme: 'light', dumbbells: { min: 5, max: 100, step: 5, microLoad: false } },
  customExercises: [], overrides: {}, active: null, draft: null,
  history: [
    sess('h1', 6, [item('a', 'db-bench-press', 'regular', sets(45, 10)), item('b', 'db-row', 'regular', sets(50, 10), { technique: { id: 'slow-neg', params: { ecc: 4 } } })]),
    // Most recent bench session is HEAVY (60) — the regular set below must still default to 45.
    sess('h2', 2, [item('c', 'db-bench-press', 'heavy', sets(60, 6)), item('d', 'db-curl', 'heavy', sets(35, 6)), item('e', 'db-shoulder-press', undefined, sets(30, 10))]),
  ],
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.evaluate((seed) => { WT.flush = WT.save = () => {}; localStorage.setItem('wt.data.v1', JSON.stringify(seed)); }, SEED);
  await page.reload();
  await page.waitForTimeout(300);
  const histBefore = await page.evaluate(() => JSON.stringify(WT.db.history));
  ok(histBefore === JSON.stringify(SEED.history), 'seeded history loads byte-identical');

  await page.evaluate(() => {
    const mk = (exId, int, extra) => Object.assign(WT.sessionItem(exId, Object.assign({ exId }, WT.prescribe(WT.ex(exId), int))), extra || {});
    WT.db.active = { id: 'live', type: 'custom', title: 'Mixed', startedAt: new Date().toISOString(), notes: '', exercises: [
      mk('db-bench-press', 'regular'), mk('db-bench-press', 'heavy'), mk('db-curl', 'regular'), mk('db-row', 'regular'), mk('db-shoulder-press', 'regular'),
    ] };
    WT.db.active.exercises.forEach((e) => e.sets.forEach((s) => { s.w = ''; s.r = ''; }));
  });
  const show = async (k) => {
    await page.evaluate((k) => { WT.db.active.focus = WT.db.active.exercises[k].uid; WT.go('workout'); WT.rerender(); }, k);
    await page.waitForTimeout(250);
    return {
      w: await page.locator('.cur .editor input[data-f="w"]').first().inputValue(),
      r: await page.locator('.cur .editor input[data-f="r"]').first().inputValue(),
      label: (await page.locator('.cur .editor-label').first().innerText()).replace(/\s+/g, ' '),
      advice: await page.locator('.cur .advice .h').first().innerText().catch(() => ''),
    };
  };

  console.log('Regular vs heavy');
  let v = await show(0);
  ok(v.w === '45', `Regular bench set defaults to the previous Regular weight (45), not the newer Heavy 60 — got "${v.w}"`);
  ok(/Last time 45 lb × 10/.test(v.label), 'label: Last time 45 lb × 10 — ' + v.label);
  v = await show(1);
  ok(v.w === '60', `Heavy bench set defaults to the previous Heavy weight (60) — got "${v.w}"`);

  console.log('Only another set type logged');
  v = await show(2);
  ok(v.w === '', `Regular curl with only Heavy history: weight left blank — got "${v.w}"`);
  ok(v.r === '12', `reps default to the item's own range (12) — got "${v.r}"`);
  ok(/Last heavy 35 lb × 6/.test(v.label), 'label names the other type: ' + v.label);
  ok(/estimate/i.test(v.advice), 'recommendation is a labelled estimate: ' + v.advice);

  console.log('Same type, different technique');
  v = await show(3);
  ok(v.w === '50' && /Slow negatives/.test(v.label), `Regular row (normal reps) after slow-negative regular: 50 with the technique flagged — "${v.w}" / ${v.label}`);

  console.log('Legacy log (no set type)');
  v = await show(4);
  ok(v.w === '', `Legacy-only history: no silent weight default — got "${v.w}"`);
  ok(/Last time 30 lb × 10 · no set type/.test(v.label), 'label: ' + v.label);

  console.log('Previous set today wins');
  await page.evaluate(() => { const it = WT.db.active.exercises[0]; Object.assign(it.sets[0], { w: '50', r: '9', done: true }); });
  v = await show(0);
  ok(v.w === '50', `after logging 50 today the next Regular set defaults to 50 — got "${v.w}"`);

  ok((await page.evaluate(() => JSON.stringify(WT.db.history))) === histBefore, 'history untouched by the workout screen');

  console.log('Progress chart distinguishes set types');
  await page.evaluate(() => { WT.db.active = null; WT.ui.prog = { tab: 'strength', ex: 'db-bench-press', metric: 'e1rm', period: '30d' }; WT.go('progress'); WT.rerender(); });
  await page.waitForTimeout(400);
  const opts = await page.locator('select[data-in="progType"] option').allInnerTexts();
  ok(opts.some((o) => /^Regular/.test(o)) && opts.some((o) => /^Heavy/.test(o)) && opts.includes('All set types'), 'set-type selector lists Regular, Heavy and All: ' + opts.join(' | '));
  ok(await page.locator('#progChart svg').count() === 1, 'chart renders');
  await page.selectOption('select[data-in="progType"]', { label: opts.find((o) => /^Heavy/.test(o)) });
  await page.waitForTimeout(300);
  ok(/heavy sets only/i.test(await page.locator('.section').filter({ hasText: 'Exercise detail' }).innerText()), 'choosing Heavy shows heavy sets only, with a note');
  ok(errors.length === 0, 'no console errors ' + errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
