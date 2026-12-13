/* Generate → Session: the Random option (iPhone 13). Random is offered next to Lighter / Standard / Demanding, the
 * plan shows which level was drawn, Regenerate draws again, the choice survives a reload, and the manual levels
 * still show as before.
 * Run: node tests/run-browser.js session-ui   (or serve the repo on :8765 and run node tests/session-ui.test.js) */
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
  const draft = () => page.evaluate(() => JSON.parse(JSON.stringify(WT.db.draft)));
  const meta = () => page.locator('.plan-meta').innerText();
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const settle = (ms = 480) => page.waitForTimeout(ms);
  const seg = (v) => page.locator(`[data-act="genSet"][data-k="load"][data-v="${v}"]`);

  await page.goto(URL); await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/generate'); await settle(200);
  await page.tap('[data-act="genType"][data-k="full"]'); await settle(100);

  console.log('Session control');
  const labels = await page.locator('[data-act="genSet"][data-k="load"]').allInnerTexts();
  ok(JSON.stringify(labels) === '["Lighter","Standard","Demanding","Random"]', 'four options: ' + labels.join(' / '));
  ok(await noOverflow(), 'the Session row fits the phone width');
  const segBox = await page.locator('[data-act="genSet"][data-k="load"][data-v="random"]').boundingBox();
  ok(segBox && segBox.x + segBox.width <= 390 + 1, 'Random is fully on screen');

  console.log('Manual levels unchanged');
  await seg('hard').tap(); await settle(100);
  await page.tap('[data-act="generate"]'); await settle();
  let d = await draft();
  ok(d.settings.load === 'hard' && !d.settings.loadChoice, 'Demanding → a demanding plan');
  ok(/· demanding$/.test((await meta()).trim()) && !/random/.test(await meta()), 'plan meta says demanding: ' + (await meta()));
  await seg('normal').tap(); await settle(100);
  await page.tap('[data-act="generate"]'); await settle();
  ok(!/demanding|lighter|random/.test(await meta()), 'Standard adds no label: ' + (await meta()));

  console.log('Random');
  await seg('random').tap(); await settle(100);
  ok((await seg('random').getAttribute('class')).includes('on'), 'Random is selected');
  ok(/draws lighter, standard or demanding/.test(await page.locator('main').innerText()), 'explains what Random does');
  await page.tap('[data-act="generate"]'); await settle();
  d = await draft();
  ok(['light', 'normal', 'hard'].includes(d.settings.load) && d.settings.loadChoice === 'random', 'the plan carries the drawn level: ' + d.settings.load);
  const name = { light: 'lighter', normal: 'standard', hard: 'demanding' };
  ok((await meta()).includes('random: ' + name[d.settings.load]), 'plan meta shows the drawn level: ' + (await meta()));
  ok((await page.locator('.plan-why li').first().innerText()).startsWith('Random session demand'), 'first plan note names it: ' + (await page.locator('.plan-why li').first().innerText()));
  await page.screenshot({ path: `${SHOTS}/session-random.png`, fullPage: false }).catch(() => {});

  // Regenerate draws again (up to 15 tries to see a second level)
  const drawn = new Set([d.settings.load]);
  for (let k = 0; k < 15 && drawn.size < 2; k++) {
    await page.tap('[data-act="regenerate"]'); await settle();
    d = await draft();
    ok(d.settings.loadChoice === 'random', 'regenerated plan is still random');
    drawn.add(d.settings.load);
    ok((await meta()).includes('random: ' + name[d.settings.load]), 'label follows the new draw');
  }
  ok(drawn.size >= 2, 'Regenerate lands on another level: ' + [...drawn].join(', '));
  ok((await seg('random').getAttribute('class')).includes('on'), 'Random stays selected after regenerating');

  console.log('Reload');
  await page.reload(); await page.goto(URL + '#/generate'); await settle(300);
  ok((await seg('random').getAttribute('class')).includes('on'), 'after a reload the Session choice is still Random (not the drawn level)');
  ok((await meta()).includes('random: '), 'the saved plan still shows its drawn level');

  ok(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
