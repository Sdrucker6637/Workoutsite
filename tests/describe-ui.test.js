/* "About this workout" in the Generate view (iPhone 13): the description is shown for a generated plan, fits the
 * phone width, and follows edits (swap, remove). Run: node tests/run-browser.js describe-ui
 * (or serve the repo on :8765 and run node tests/describe-ui.test.js) */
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
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const about = () => page.locator('details.plan-about').innerText();
  const settle = (ms = 250) => page.waitForTimeout(ms);

  await page.goto(URL); await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/generate'); await settle();

  console.log('Generate');
  await page.tap('[data-act="genType"][data-k="push"]');
  await page.tap('[data-act="generate"]'); await page.waitForSelector('details.plan-about', { timeout: 5000 });
  ok((await page.locator('details.plan-about[open]').count()) === 1, 'the description is shown (open) under the plan header');
  let text = await about();
  ok(/Purpose/i.test(text) && /Why these exercises/i.test(text) && /Focus on/i.test(text), 'purpose, selection and focus are labelled');
  ok(/Push session/.test(text) && /chest/i.test(text), 'the text is about this push plan');
  const expected = await page.evaluate(() => WT.describeWorkout(WT.db.draft));
  ok(text.includes(expected.purpose) && text.includes(expected.selection) && text.includes(expected.focus), 'it is the description of the current draft');
  ok(!/undefined|NaN|null/.test(text), 'no placeholder text');
  ok(await noOverflow(), 'fits the phone width (no horizontal overflow)');
  const box = await page.locator('.about-list').boundingBox();
  const vw = await page.evaluate(() => innerWidth);
  ok(box && box.x >= 0 && box.x + box.width <= vw + 1, `the description box stays inside the viewport (${box && Math.round(box.width)} / ${vw})`);
  await page.locator('details.plan-about').screenshot({ path: `${SHOTS}/describe-push.png` }).catch(() => {});
  const stored = await page.evaluate(() => JSON.stringify(WT.db.draft));
  ok(!/About this workout|"purpose"/.test(stored), 'nothing is written into the saved draft (computed on render)');

  console.log('Edits update the description');
  const before = await about();
  const last = await page.evaluate(() => { const e = WT.db.draft.exercises; return e[e.length - 1].uid; });
  await page.locator(`.ex-row[data-uid="${last}"] [data-act="openSwap"]`).tap(); await page.waitForSelector('[data-act="doSwap"]');
  const altName = (await page.locator('[data-act="doSwap"]').first().innerText()).split('\n')[0].trim();
  await page.locator('[data-act="doSwap"]').first().tap(); await settle(400);
  text = await about();
  ok(text !== before, 'the description changes after a swap');
  ok(/you swapped in/.test(text), 'the swap is acknowledged: ' + (text.match(/Includes[^.]*\./) || [''])[0]);
  ok(text.includes((await page.evaluate(() => WT.describeWorkout(WT.db.draft).selection))), `matches the edited draft (swapped in ${altName})`);

  const first = await page.evaluate(() => ({ uid: WT.db.draft.exercises[0].uid, name: WT.ex(WT.db.draft.exercises[0].exId).name }));
  await page.locator(`.ex-row[data-uid="${first.uid}"] [data-act="planMenu"]`).tap(); await page.waitForSelector('[data-act="planRemove"]');
  await page.locator('[data-act="planRemove"]').tap(); await settle(400);
  text = await about();
  const exp2 = await page.evaluate(() => WT.describeWorkout(WT.db.draft));
  ok(text.includes(exp2.purpose) && text.includes(exp2.focus), 'after removing an exercise the description matches the new plan');
  ok(!new RegExp(first.name.replace(/[()]/g, '.') + ' opens').test(text), `the removed opener (${first.name}) is no longer described as opening`);
  ok(await noOverflow(), 'still fits after edits');

  console.log('Collapse state and other types');
  await page.locator('details.plan-about > summary').tap(); await settle(150);
  ok((await page.locator('details.plan-about[open]').count()) === 0, 'can be collapsed');
  await page.tap('[data-act="genType"][data-k="cardio"]'); await page.tap('[data-act="generate"]'); await settle(500);
  ok((await page.locator('details.plan-about[open]').count()) === 0, 'stays collapsed across re-renders once closed');
  await page.locator('details.plan-about > summary').tap(); await settle(150);
  text = await about();
  ok(/Cardio session/.test(text) && !/strength-oriented/.test(text), 'cardio plan gets its own description');
  ok(await noOverflow(), 'cardio description fits the phone width');

  ok(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  console.log(`\n${pass} passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
