/* Weekly meal plan + grocery list in the browser (iPhone 13): make a plan, open a recipe, swap one meal,
 * use the grocery list (check off, add, remove, restore, staples), persistence across reload, phone layout.
 * Run: node tests/run-browser.js plan-ui   (or serve the repo on :8765 and run node tests/plan-ui.test.js) */
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] }); await require('./serve').serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('wt.data.v1')));
  const plan = () => page.evaluate(() => JSON.parse(JSON.stringify(WT.planner.current())));
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const shot = (n) => page.screenshot({ path: `${SHOTS}/plan-${n}.png`, fullPage: true }).catch(() => {});
  const settle = (ms = 200) => page.waitForTimeout(ms);

  await page.goto(URL); await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/food'); await settle();
  ok((await page.locator('main a[href="#/meals"]').innerText()).includes('Meal plan'), 'Food links to “Meal plan & groceries”');

  console.log('Setup');
  await page.goto(URL + '#/meals'); await settle(300);
  ok((await page.locator('[data-act="mlTab"][data-v="plan"].on').count()) === 1, 'opens on the Week plan tab');
  ok((await page.locator('[data-act="plCreate"]').count()) === 1, 'no plan yet → setup panel');
  await page.tap('[data-act="plSet"][data-k="days"][data-d="1"]');
  await page.tap('[data-act="plSet"][data-k="days"][data-d="1"]'); // 7 days
  await page.tap('[data-act="plSet"][data-k="people"][data-d="1"]'); await settle(100);
  ok(await noOverflow(), 'setup fits the phone width');
  await page.tap('[data-act="plCreate"]'); await settle(500);
  let p = await plan();
  ok(p && p.meals.length === 7 && p.settings.days === 7, 'a 7-day plan is created');
  ok((await page.locator('.plan-day').count()) === 7, 'seven days shown');
  const lunches = await page.evaluate(() => WT.planner.schedule(WT.planner.current()).filter((d) => d.lunch).length);
  ok((await page.locator('.plan-meal').count()) === 7 && (await page.locator('.plan-left').count()) === lunches && lunches >= 5, `7 dinners and ${lunches} leftover lunches`);
  ok(await noOverflow(), 'week view fits the phone width');
  await shot('week');

  console.log('Recipe details');
  await page.locator('.plan-meal [data-act="plOpen"]').first().tap(); await page.waitForSelector('.sheet ol.steps');
  const sheet = await page.locator('.sheet').innerText();
  ok(/Prep/.test(sheet) && /Cook/.test(sheet) && /Calories/.test(sheet) && /Protein/.test(sheet), 'recipe shows times and nutrition');
  ok(/Estimated|estimate/i.test(sheet), 'nutrition is labelled as an estimate');
  ok((await page.locator('.sheet ol.steps li').count()) >= 3, 'real cooking steps');
  ok(/fridge|freez|keeps/i.test(sheet), 'storage / leftover notes');
  const ingBefore = await page.locator('.sheet .ing-lines').innerText();
  await page.tap('.sheet [data-act="plServ"][data-d="1"]'); await settle(100);
  ok((await page.locator('.sheet .ing-lines').innerText()) !== ingBefore, 'changing servings rescales the ingredients');
  ok(await page.evaluate(() => [...document.querySelectorAll('.sheet-foot .btn')].every((b) => b.scrollWidth <= b.clientWidth + 1)), 'footer buttons fit');
  await page.screenshot({ path: `${SHOTS}/plan-recipe.png` }).catch(() => {});
  const nEntries = (await stored()).nutrition.entries.length;
  await page.tap('.sheet [data-act="plLog"]'); await settle(300);
  const s1 = await stored();
  ok(s1.nutrition.entries.length === nEntries + 1 && /Meal plan/.test(s1.nutrition.entries[s1.nutrition.entries.length - 1].note), 'Log 1 serving adds it to the food diary');
  await page.evaluate(() => WT.closeSheet(true)); await settle(100);

  console.log('Swap one meal');
  p = await plan();
  const before = p.meals.map((m) => m.recipe);
  await page.locator('[data-act="plRegen"][data-i="3"]').tap(); await settle(400);
  p = await plan();
  ok(p.meals[3].recipe !== before[3] && p.meals.every((m, i) => i === 3 || m.recipe === before[i]), 'refresh swaps only that meal');
  await page.locator('.plan-meal [data-act="plOpen"][data-i="0"]').tap(); await page.waitForSelector('.sheet [data-act="plSwap"]');
  await page.tap('.sheet [data-act="plSwap"]'); await page.waitForSelector('.sheet [data-act="plChoose"]');
  ok((await page.locator('.sheet [data-act="plChoose"]').count()) >= 4, 'swap sheet lists alternatives');
  const altId = await page.locator('.sheet [data-act="plChoose"]').first().getAttribute('data-id');
  await page.locator('.sheet [data-act="plChoose"]').first().tap(); await page.waitForSelector('.sheet [data-act="plPickThis"]');
  await page.tap('.sheet [data-act="plPickThis"]'); await settle(300);
  ok((await plan()).meals[0].recipe === altId, 'picking an alternative puts it in the plan');
  await page.tap('[data-act="plLock"][data-i="1"]'); await settle(150);
  ok((await plan()).meals[1].locked, 'lock a meal');

  console.log('Grocery list');
  await page.tap('[data-act="plView"][data-v="list"]'); await settle(300);
  const secs = await page.locator('.gl-sec').count();
  ok(secs >= 3, `grouped by aisle (${secs} sections)`);
  const names = await page.locator('.gl-row .ti').allInnerTexts();
  ok(names.length >= 15 && new Set(names.map((n) => n.toLowerCase())).size === names.length, `${names.length} rows, no duplicates`);
  ok(await noOverflow(), 'list fits the phone width');
  await shot('list');
  const firstId = await page.locator('.gl-row [data-act="plCheck"]').first().getAttribute('data-id');
  await page.tap(`[data-act="plCheck"][data-id="${firstId}"]`); await settle(150);
  ok((await page.locator(`.gl-row.done [data-act="plCheck"][data-id="${firstId}"]`).count()) === 1, 'check off an item (struck through)');
  ok(/1 of \d+/.test(await page.locator('.gl-top').innerText()), 'progress count updates');
  await page.fill('#plAddIn', '2 onions'); await page.tap('[data-act="plAdd"]'); await settle(200);
  ok((await page.locator('.gl-row .ti', { hasText: /^Onions$/ }).count()) === 1, 'adding “2 onions” merges into the Onions row');
  await page.fill('#plAddIn', 'paper towels'); await page.press('#plAddIn', 'Enter'); await settle(200);
  ok((await page.locator('.gl-row .ti', { hasText: 'Paper towels' }).count()) === 1, 'Enter adds an item of your own');
  await page.tap('[data-act="plRemove"][data-id="onion"]'); await settle(150);
  ok((await page.locator('.gl-row .ti', { hasText: /^Onions$/ }).count()) === 0, 'remove an item you already have');
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  await page.tap('[data-act="plRestore"][data-id="onion"]'); await settle(150);
  ok((await page.locator('.gl-row .ti', { hasText: /^Onions$/ }).count()) === 1, 'restore it');
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  const staple = await page.locator('[data-act="plNeed"]').first().getAttribute('data-id');
  await page.tap(`[data-act="plNeed"][data-id="${staple}"]`); await settle(200);
  ok((await page.locator(`.gl-row [data-act="plCheck"][data-id="${staple}"]`).count()) === 1, 'a pantry staple you’re out of moves onto the list');

  console.log('List follows the plan');
  const rowsBefore = await page.locator('.gl-row').count();
  await page.tap('[data-act="plView"][data-v="week"]'); await settle(150);
  await page.locator('[data-act="plRegen"][data-i="5"]').tap(); await settle(400);
  await page.tap('[data-act="plView"][data-v="list"]'); await settle(200);
  const want = await page.evaluate(() => { const P = WT.planner; return P.buyItems(P.recipe(P.current().meals[5].recipe)).filter((g) => !P.item(g).staple).map((g) => P.item(g).name); });
  const shown = await page.locator('.gl-row .ti').allInnerTexts();
  ok(want.length && want.every((n) => shown.includes(n)) && rowsBefore > 0, 'the grocery list recalculates for the swapped meal: ' + want.join(', '));
  ok((await page.locator(`.gl-row.done [data-act="plCheck"][data-id="${firstId}"]`).count()) + (await page.locator('.gl-row', { hasText: 'needs more' }).count()) >= 1, 'earlier ticks are kept');

  console.log('Persistence');
  const saved = await plan();
  await page.reload(); await settle(400);
  const again = await plan();
  ok(again && again.id === saved.id && again.meals.map((m) => m.recipe).join() === saved.meals.map((m) => m.recipe).join(), 'plan survives a reload');
  ok(JSON.stringify(again.list) === JSON.stringify(saved.list), 'and so do ticks, removals and added items');
  ok(again.meals[1].locked, 'and locks');
  ok((await stored()).meals.schema === 3, 'stored as meals schema 3');

  console.log('Settings and start over');
  await page.tap('[data-act="plView"][data-v="week"]').catch(() => {}); await settle(150);
  const keepRecipes = (await plan()).meals.map((m) => m.recipe).join();
  await page.tap('[data-act="plSettings"]'); await page.waitForSelector('.sheet [data-act="plApply"]');
  await page.tap('.sheet [data-act="plSet"][data-k="people"][data-d="1"]'); await settle(100);
  await page.tap('.sheet [data-act="plApply"]'); await settle(300);
  ok((await plan()).settings.people === 4 && (await plan()).meals.map((m) => m.recipe).join() === keepRecipes, 'changing only people keeps the recipes');
  await page.tap('[data-act="plClear"]'); await settle(200);
  await page.locator('.sheet .btn-danger, .sheet [data-act="confirmOk"]').last().tap(); await settle(300);
  ok((await plan()) === null && (await page.locator('[data-act="plCreate"]').count()) === 1, 'start over returns to setup');

  console.log('Desktop');
  await ctx.close();
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 860 } }); await require('./serve').serve(dctx);
  const dp = await dctx.newPage();
  dp.on('pageerror', (e) => errors.push(e.message));
  await dp.goto(URL + '#/meals'); await dp.waitForTimeout(300);
  await dp.click('[data-act="plCreate"]'); await dp.waitForTimeout(400);
  await dp.click('[data-act="plView"][data-v="list"]'); await dp.waitForTimeout(200);
  ok((await dp.locator('.gl-row').count()) > 10, 'works on desktop too');
  await dp.screenshot({ path: `${SHOTS}/plan-desktop.png` }).catch(() => {});

  ok(!errors.length, 'no console errors ' + errors.join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
