/* Food search sheet stability (iPhone 13, iPhone SE, 320 px, desktop): the search field never moves while results
 * load, fail or come back empty; focus and caret survive every update; results scroll in their own area; the
 * "keyboard" (a shorter visual viewport) keeps the field in place; picking a result is predictable; Starbucks and
 * outage / empty / estimate states read correctly. Network is mocked.
 * Run: node tests/run-browser.js search-ui   (or serve the repo on :8765 and run node tests/search-ui.test.js) */
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

const FDC = { foods: Array.from({ length: 12 }, (_, i) => ({ fdcId: 9000 + i, description: `PROTEIN LATTE VARIETY ${i + 1}`, dataType: 'Branded', brandOwner: 'Starbucks Coffee Company', brandName: 'STARBUCKS', servingSize: 325, servingSizeUnit: 'ml', foodNutrients: [{ nutrientId: 1008, unitName: 'KCAL', value: 40 + i }, { nutrientId: 1003, unitName: 'G', value: 6 }, { nutrientId: 1005, unitName: 'G', value: 3 }, { nutrientId: 1004, unitName: 'G', value: 0.6 }] })) };
const OFF = { hits: [{ code: '0012000204420', product_name: 'Vanilla Latte', brands: 'Starbucks', serving_size: '405 ml', serving_quantity: 405, nutriments: { 'energy-kcal_100g': 47, proteins_100g: 2.2, carbohydrates_100g: 7.4, fat_100g: 1 } }] };

async function run(browser, name, ctxOpts) {
  console.log(`\n${name}`);
  const ctx = await browser.newContext(ctxOpts); await require('./serve').serve(ctx);
  const net = { mode: 'ok', delay: 700 };
  await ctx.route('https://api.nal.usda.gov/**', async (route) => {
    await new Promise((r) => setTimeout(r, net.delay));
    if (net.mode === 'down') return route.abort('failed');
    if (net.mode === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"foods":[]}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FDC) });
  });
  await ctx.route(/openfoodfacts\.org/, async (route) => {
    await new Promise((r) => setTimeout(r, net.delay));
    if (net.mode === 'down') return route.abort('failed');
    if (net.mode === 'empty') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"hits":[],"products":[]}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(OFF) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL); await page.evaluate(() => { localStorage.clear(); });
  // existing custom foods and history that must survive everything below untouched
  await page.goto(URL + '#/food'); await page.waitForTimeout(250);
  const seeded = await page.evaluate(() => {
    const N = WT.nut;
    const f = N.saveFood({ name: 'Grandma oat cookies', unit: 'cookie', qty: 1, per: { cal: 140, p: 2, c: 20, f: 6 }, status: 'user', source: { name: 'Entered by you' } }, true);
    N.addItems([{ name: 'Grandma oat cookies', qty: 2, unit: 'cookie', per: { cal: 140, p: 2, c: 20, f: 6 }, foodId: 'my:' + f.id, src: 'my', conf: 'user' }], '2026-12-01', 'snack');
    WT.save(); WT.flush && WT.flush();
    return { food: JSON.stringify(WT.db.nutrition.foods.find((x) => x.id === f.id)), entry: JSON.stringify(WT.db.nutrition.entries[0]) };
  });
  await page.reload(); await page.waitForTimeout(250);

  const geo = () => page.evaluate(() => {
    const q = document.getElementById('srQ'), sh = document.querySelector('.sheet.search-sheet'), list = document.getElementById('srList'), bar = document.getElementById('srOnlineBar');
    const off = window.visualViewport ? visualViewport.offsetTop : 0; // positions as seen on screen
    const r = (el) => { const b = el.getBoundingClientRect(); return { top: Math.round((b.top - off) * 10) / 10, h: Math.round(b.height * 10) / 10, bottom: Math.round((b.bottom - off) * 10) / 10 }; };
    return { q: r(q), sheet: r(sh), list: r(list), bar: r(bar), sheetScroll: sh.scrollTop, focus: document.activeElement && document.activeElement.id, sel: [q.selectionStart, q.selectionEnd], val: q.value, vw: innerWidth, sw: document.documentElement.scrollWidth, listScroll: list.scrollHeight > list.clientHeight + 4 };
  });
  const typeQ = async (text) => {
    await page.locator('#srQ').pressSequentially(text, { delay: 8 });
  };

  await page.click('[data-act="foodSearch"]');
  await page.waitForSelector('#srQ'); await page.waitForTimeout(400); // open animation
  const g0 = await geo();
  ok(g0.focus === 'srQ', 'search field focused on open');
  ok(g0.sw <= g0.vw + 1, `no sideways overflow (${g0.sw} ≤ ${g0.vw})`);

  // states: typing (local only) → loading → results → error → empty; the field and sheet must not move
  const samples = [];
  const sample = async (label) => samples.push(Object.assign({ label }, await geo()));
  await typeQ('Starbucks sugar free vanilla protein latte');
  await page.waitForTimeout(200); await sample('typed (local results)');
  await page.click('[data-act="srOnline"]'); await page.waitForTimeout(150); await sample('loading');
  ok(await page.locator('#srOnlineBar.busy').count() === 1, 'loading shows in the status bar (no extra rows)');
  await page.waitForTimeout(net.delay + 500); await sample('online results');
  ok(/Starbucks Sugar-Free Vanilla Protein Latte/.test(await page.textContent('#srList')), 'Starbucks item listed');
  ok(/Online · USDA FoodData Central/.test(await page.textContent('#srList')), 'online results arrive below');
  const top = await page.locator('#srList [data-act="srPick"][data-j="0"]').innerText();
  ok(/Sugar-Free Vanilla Protein Latte/.test(top) && /Estimate/.test(top), 'first result is the exact Starbucks item, tagged Estimate: ' + top.split('\n')[0]);
  ok((await geo()).listScroll, 'many results scroll inside the results area');
  ok((await geo()).focus === 'srQ', 'focus kept after results arrive');

  net.mode = 'down';
  await page.fill('#srQ', ''); await typeQ('zz unknown cafe drink'); await page.waitForTimeout(200);
  await page.click('[data-act="srOnline"]'); await page.waitForTimeout(net.delay * 2 + 700); await sample('both services down');
  const downTxt = await page.textContent('#srList');
  ok(/didn’t respond/.test(downTxt) && !/Couldn’t reach USDA FoodData Central\.?$/m.test(await page.textContent('#srOnlineBar')), 'outage explained in the results area: ' + downTxt.slice(0, 90).replace(/\s+/g, ' '));
  ok(await page.locator('#srList [data-act="srManual"]').count() === 1, 'manual entry offered during an outage');

  net.mode = 'empty';
  await page.fill('#srQ', ''); await typeQ('qqzz nothing'); await page.waitForTimeout(200);
  await page.click('[data-act="srOnline"]'); await page.waitForTimeout(net.delay * 3 + 700); await sample('no results');
  ok(/No online match/.test(await page.textContent('#srList')) && !/didn’t respond/.test(await page.textContent('#srList')), 'empty results are not shown as an error');

  net.mode = 'ok';
  await page.fill('#srQ', ''); await typeQ('dunkin sugar free vanilla oat latte'); await page.waitForTimeout(300); await sample('estimate');
  ok(/Estimate from ingredients/.test(await page.textContent('#srList')) && /Built from ingredients/.test(await page.textContent('#srList')), 'ingredient estimate listed with its assumptions');

  const tops = samples.map((s) => s.q.top), heights = samples.map((s) => s.sheet.h), bars = samples.map((s) => s.bar.top), lists = samples.map((s) => s.list.top);
  ok(Math.max(...tops) - Math.min(...tops) < 0.6, `search field never moves: tops ${[...new Set(tops)].join(', ')}`);
  ok(Math.max(...heights) - Math.min(...heights) < 0.6, `sheet keeps one size across ${samples.length} states: ${[...new Set(heights)].join(', ')}`);
  ok(Math.max(...bars) - Math.min(...bars) < 0.6 && Math.max(...lists) - Math.min(...lists) < 0.6, 'status line and results area stay put');
  ok(samples.every((s) => s.sheetScroll === 0), 'the sheet itself never scrolls (only the results do)');
  ok(samples.every((s) => s.focus === 'srQ'), 'focus stays in the field through every state');
  const last = await geo();
  ok(last.sel[0] === last.val.length, 'caret stays at the end while results update');

  // keyboard: a shorter visible viewport (as when the iOS keyboard opens) keeps the field where it was
  if (ctxOpts.isMobile) {
    const vp = page.viewportSize();
    const before = await geo();
    await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * 0.55) });
    await page.waitForTimeout(250);
    const kb = await geo();
    ok(Math.abs(kb.q.top - before.q.top) < 0.6, `keyboard open: field stays at ${kb.q.top}px (was ${before.q.top})`);
    ok(kb.sheet.bottom <= Math.round(vp.height * 0.55) + 1, `keyboard open: sheet fits above it (bottom ${kb.sheet.bottom})`);
    ok(kb.list.h > 40, 'results area still usable with the keyboard up: ' + kb.list.h + 'px');
    ok(kb.focus === 'srQ', 'focus kept when the keyboard opens');
    await page.setViewportSize(vp);
    await page.waitForTimeout(250);
    const after = await geo();
    ok(Math.abs(after.q.top - before.q.top) < 0.6 && Math.abs(after.sheet.h - before.sheet.h) < 1, 'keyboard closed: back to the same size and place');
  }
  await page.screenshot({ path: `${SHOTS}/search-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});

  // selection is predictable: tap → the review for exactly that item
  await page.fill('#srQ', ''); await typeQ('Starbucks protein latte sugar-free vanilla'); await page.waitForTimeout(300);
  const label = (await page.locator('#srList [data-act="srPick"][data-j="0"] .ti').innerText()).split('\n')[0];
  await page.locator('#srList [data-act="srPick"][data-j="0"]').tap ? await page.locator('#srList [data-act="srPick"][data-j="0"]').click() : null;
  await page.waitForTimeout(350);
  const rv = await page.evaluate(() => { const sh = [...document.querySelectorAll('.sheet')].pop(); return sh.innerText + ' ' + [...sh.querySelectorAll('input,select')].map((i) => i.value).join(' '); });
  ok(/Sugar-Free Vanilla Protein Latte/.test(rv) && /Grande|medium/i.test(rv), 'picking opens the review for that item: ' + label.trim());
  await page.click('.sheet [data-act="rvLog"]'); await page.waitForTimeout(250);
  const logged = await page.evaluate(() => WT.db.nutrition.entries.slice(-1)[0]);
  ok(logged && /Sugar-Free Vanilla Protein Latte/.test(logged.name) && logged.conf === 'estimated', 'logged as an estimate: ' + (logged && logged.name));

  // estimate → review shows its assumptions and lets you edit
  await page.click('[data-act="foodSearch"]'); await page.waitForSelector('#srQ'); await page.waitForTimeout(350);
  await typeQ('dunkin sugar free vanilla oat latte'); await page.waitForTimeout(300);
  await page.click('#srList [data-act="srPick"][data-j="0"]'); await page.waitForTimeout(350);
  const est = await page.evaluate(() => [...document.querySelectorAll('.sheet')].pop().innerText);
  ok(/not a published value/.test(est) && /oat milk/.test(est), 'estimate review lists its assumptions');
  ok(await page.locator('.sheet [data-in="rvNum"][data-k="v-cal"]').count() >= 1, 'estimated calories are editable');
  await page.click('.sheet [data-act="closeSheet"]').catch(() => {});

  if (name === 'iPhone 13') {
    // a correction in the review is kept, keeps its origin, and wins next time
    await page.click('[data-act="foodSearch"]'); await page.waitForSelector('#srQ'); await page.waitForTimeout(350);
    await typeQ('Starbucks sugar free vanilla protein latte'); await page.waitForTimeout(300);
    await page.click('#srList [data-act="srPick"][data-j="0"]'); await page.waitForTimeout(350);
    await page.click('.sheet .rv[data-i="0"] .rv-fix summary');
    await page.fill('.sheet [data-in="rvNum"][data-i="0"][data-k="v-cal"]', '215');
    await page.dispatchEvent('.sheet [data-in="rvNum"][data-i="0"][data-k="v-cal"]', 'change'); await page.waitForTimeout(200);
    await page.click('.sheet [data-act="rvLog"]'); await page.waitForTimeout(300);
    const saved = await page.evaluate(() => WT.db.nutrition.foods.find((f) => f.basedOn === 'r:starbucks:sf-vanilla-protein-latte'));
    ok(saved && saved.status === 'user' && Math.round(saved.per.cal) === 215 && saved.correctedFrom && saved.correctedFrom.status === 'estimated' && saved.unit === 'medium', 'review correction saved as yours, with its origin and Grande size');
    await page.click('[data-act="foodSearch"]'); await page.waitForSelector('#srQ'); await page.waitForTimeout(350);
    await typeQ('protein latte sugar-free vanilla starbucks'); await page.waitForTimeout(300);
    const first = await page.locator('#srList [data-act="srPick"][data-j="0"]').innerText();
    ok(/Your foods/.test(await page.locator('#srList .sr-kind').first().innerText()) && /Confirmed by you/.test(first) && /22[0-9] cal|21[0-9] cal/.test(first), 'next search (other word order) lists your corrected values first: ' + first.replace(/\s+/g, ' '));
    await page.click('.sheet [data-act="closeSheet"]');
  }
  const after = await page.evaluate(() => ({ foods: WT.db.nutrition.foods.map((f) => JSON.stringify(f)), entries: WT.db.nutrition.entries.map((e) => JSON.stringify(e)) }));
  ok(after.foods.includes(seeded.food), 'your existing custom food is unchanged');
  ok(after.entries.includes(seeded.entry), 'your existing nutrition history is unchanged');
  ok(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  await run(browser, 'iPhone 13', { ...devices['iPhone 13'] });
  await run(browser, 'iPhone SE', { ...devices['iPhone SE'] });
  await run(browser, 'Narrow 320', { viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  await run(browser, 'Desktop', { viewport: { width: 1280, height: 860 } });
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
