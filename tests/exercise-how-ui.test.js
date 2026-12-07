/* Exercise descriptions in the browser (iPhone 13, plus a desktop pass): workout cards (plan, in-progress,
 * history) stay clean; tapping an exercise opens its description as bullet points (detail and demonstration
 * sheets, including custom exercises and the chosen variation). Fits the phone width.
 * Run: node tests/run-browser.js exercise-how-ui  (or serve the repo on :8765 and run node tests/exercise-how-ui.test.js) */
const { chromium, devices } = require('playwright');
const URL = process.env.URL || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';
require('fs').mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] }); await require('./serve').serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const settle = (ms = 250) => page.waitForTimeout(ms);
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

  await page.goto(URL); await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/generate'); await settle();

  const detailOk = async (exId) => {
    const r = await page.evaluate((id) => {
      const sh = [...document.querySelectorAll('.sheet')].pop();
      const ul = sh && sh.querySelector('ul.ex-how');
      return { title: sh && /How to do it/.test(sh.innerText), items: ul ? [...ul.querySelectorAll('li')].map((li) => li.textContent.trim()) : [], want: WT.exHowSteps(WT.ex(id)) };
    }, exId);
    return r.title && r.items.length >= 2 && r.want.every((t, i) => r.items[i] === t);
  };

  console.log('Generated plan: cards stay clean, tapping opens the description');
  await page.tap('[data-act="genType"][data-k="full"]');
  await page.tap('[data-act="generate"]'); await page.waitForSelector('.ex-row', { timeout: 5000 });
  ok((await page.locator('.ex-row').count()) >= 4 && (await page.locator('.ex-row .ex-how').count()) === 0, 'no description inside the exercise cards');
  const planEx = await page.evaluate(() => WT.db.draft.exercises[0].exId);
  await page.locator('.ex-row [data-act="exDetail"]').first().tap(); await settle();
  ok(await detailOk(planEx), 'tapping the exercise opens its description as bullet points');
  ok(await noOverflow(), 'fits the phone width');
  await page.locator('.sheet ul.ex-how').last().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/how-detail-phone.png` }).catch(() => {});
  await page.evaluate(() => WT.closeSheet(true)); await settle();

  console.log('In-progress workout');
  await page.evaluate(() => { WT.db.draft.exercises.forEach((i) => { if (WT.STAGED[i.intensity]) { delete i.stageCount; delete i.stageRest; Object.assign(i, WT.prescribe(WT.ex(i.exId), 'regular')); } }); WT.save(true); });
  await page.tap('.sticky-cta [data-act="startDraft"]'); await page.waitForSelector('.cur');
  ok((await page.locator('.cur .ex-how').count()) === 0, 'no description on the workout card');
  const curEx = await page.evaluate(() => WT.currentItem(WT.db.active).exId);
  await page.tap('.cur h2 [data-act="exDetail"]'); await settle();
  ok(await detailOk(curEx), 'tapping the exercise name mid-workout shows the bullet-point description');
  ok(!!(await page.locator('.cur').count()) && (await page.evaluate(() => !!WT.db.active)), 'the workout stays in progress behind the sheet');
  await page.evaluate(() => WT.closeSheet(true)); await settle();

  console.log('Saved workout (History)');
  await page.evaluate(() => { const a = WT.db.active; a.exercises.forEach((e) => e.sets.forEach((s) => { s.done = true; s.r = s.r || 8; s.w = s.w || 20; })); WT.save(true); });
  await page.evaluate(() => (document.querySelector('.mtop [data-act="woFinish"]') || document.querySelector('[data-act="woFinish"]')).click()); await settle();
  await page.click('[data-act="woSave"]'); await settle(400);
  await page.evaluate(() => WT.closeSheet && WT.closeSheet(true)); await settle();
  ok((await page.evaluate(() => location.hash.startsWith('#/history/') && !document.querySelector('.page .ex-how'))), 'history entry lists exercises without descriptions');
  const hEx = await page.evaluate(() => WT.db.history[0].exercises[0].exId);
  await page.locator('.page [data-act="exDetail"]').first().tap(); await settle();
  ok(await detailOk(hEx), 'tapping an exercise in history shows its description');
  await page.evaluate(() => WT.closeSheet(true)); await settle();

  console.log('Detail, demonstration, alternating wording');
  await page.evaluate(() => WT.A.exDetail({ id: 'alt-db-curl' })); await settle();
  ok(await detailOk('alt-db-curl') && (await page.locator('.sheet').last().innerText()).includes('Curl one dumbbell up to the shoulder and lower it, then curl the other'), 'alternating curl: its own steps');
  await page.evaluate(() => WT.closeSheet(true)); await settle();
  await page.evaluate(() => WT.A.openDemo({ id: 'pushup', v: 'knees' })); await settle();
  const demo = await page.evaluate(() => { const sh = [...document.querySelectorAll('.sheet')].pop(); return { n: sh.querySelectorAll('ul.ex-how li').length, t: sh.innerText }; });
  ok(demo.n >= 3 && demo.t.includes('From the knees:'), 'demonstration sheet: bullets plus the chosen variation');
  await page.evaluate(() => WT.closeSheet(true)); await settle();

  console.log('Custom exercise');
  await page.evaluate(() => WT.A.exEdit({})); await settle();
  await page.fill('.sheet [data-k="name"]', 'Band Pull-Apart');
  await page.fill('.sheet textarea[data-k="how"]', 'Hold a band at shoulder height with both hands. Pull the ends apart until it touches your chest.');
  await page.click('.sheet [data-act="exfSave"]'); await settle();
  const cid = await page.evaluate(() => (WT.exercises.find((x) => x.name === 'Band Pull-Apart') || {}).id);
  await page.evaluate((id) => { WT.closeSheet(true); WT.A.exDetail({ id }); }, cid); await settle();
  ok(cid && (await detailOk(cid)), 'a custom exercise’s description shows as bullets');
  await page.evaluate(() => WT.closeSheet(true));

  console.log('Desktop');
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await require('./serve').serve(desk);
  const dp = await desk.newPage();
  dp.on('pageerror', (e) => errors.push(e.message));
  await dp.goto(URL); await dp.evaluate(() => localStorage.clear());
  await dp.goto(URL + '#/generate'); await dp.waitForTimeout(250);
  await dp.click('[data-act="genType"][data-k="push"]'); await dp.click('[data-act="generate"]'); await dp.waitForSelector('.ex-row');
  ok((await dp.locator('.ex-row .ex-how').count()) === 0, 'desktop plan rows have no descriptions');
  await dp.locator('.ex-row [data-act="exDetail"]').first().click(); await dp.waitForTimeout(250);
  ok((await dp.locator('.sheet ul.ex-how li').count()) >= 2, 'desktop detail shows bullets');
  await dp.locator('.plan-list').first().screenshot({ path: `${SHOTS}/how-plan-desktop.png` }).catch(() => {});
  await desk.close();

  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
