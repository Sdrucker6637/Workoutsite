/* Heart & activity card in the browser (iPhone 13): empty state, paste import (mixed body + biometric lines),
 * charts, observations, range switch, removal from Settings, no horizontal overflow, no console errors.
 *   node tests/biometrics-ui.test.js     (serves the repo in-process; see tests/serve.js) */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };
const DAY = 864e5;
const at = (daysAgo, h = 6) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, 10, 0, 0); return d > Date.now() - 6e5 ? new Date(Date.now() - 6e5) : d; };
const dayStart = (daysAgo) => { const d = new Date(Date.now() - daysAgo * DAY); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
function payload() {
  const lines = ['forge-health|2|' + new Date().toISOString() + '|count=2', `Weight|186.4|lb|${at(2, 7).toISOString()}|RENPHO`, `Body Fat Percentage|21.2|%|${at(2, 7).toISOString()}|RENPHO`, 'forge-bio|1|' + new Date().toISOString()];
  for (let i = 120; i >= 0; i--) lines.push(`RestingHeartRate|${(61 + Math.sin(i) + (i < 7 ? 3 : 0)).toFixed(1)}|count/min|${at(i).toISOString()}|Apple Watch`);
  for (let i = 40; i >= 1; i--) lines.push(`ActiveEnergy|${400 + (i % 6) * 35}|kcal|${dayStart(i).toISOString()}|Apple Watch|end=${dayStart(i - 1).toISOString()}`);
  lines.push(`Workout|42|min|${at(2, 18).toISOString()}|Apple Watch|kcal=310|avgHr=128|kind=Traditional Strength Training`);
  return lines.join('\n');
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  const shot = (n) => page.screenshot({ path: `/tmp/shots/bio-${n}.png`, fullPage: true }).catch(() => {});
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/progress/body');
  await page.waitForTimeout(300);

  console.log('Empty state');
  ok(await page.locator('#bioCard h2', { hasText: 'Heart & activity' }).isVisible(), 'Heart & activity section shown in Progress → Body');
  ok(await page.locator('#bioCard .bio-empty').isVisible() && (await page.locator('#bioCard').innerText()).includes('nothing is uploaded'), 'empty state explains the clipboard-only import');
  ok(!(await overflow()), 'no horizontal overflow (empty)');
  await page.click('#bioCard [data-act="bioHowTo"]');
  await page.waitForTimeout(200);
  ok(await page.locator('.sheet', { hasText: 'copies them to your clipboard' }).isVisible(), '“How to export” sheet explains the shortcut');
  await page.click('.sheet [data-act="bodyPaste"]');
  await page.waitForTimeout(200);

  console.log('Paste import (body + heart & activity in one paste)');
  await page.fill('#bodyPasteText', payload());
  await page.click('[data-act="bodyPasteGo"]');
  await page.waitForTimeout(400);
  const db = await page.evaluate(() => ({ s: WT.db.health.samples.length, b: WT.db.health.bio && { r: WT.db.health.bio.rhr.length, d: WT.db.health.bio.daily.length, w: WT.db.health.bio.workouts.length } }));
  ok(db.s === 2 && db.b && db.b.r === 121 && db.b.d === 40 && db.b.w === 1, `both imported (body ${db.s}; rhr ${db.b && db.b.r}, days ${db.b && db.b.d}, workouts ${db.b && db.b.w})`);
  ok(await page.locator('.toast', { hasText: 'heart & activity' }).first().isVisible(), 'toast reports the heart & activity import');
  ok((await page.locator('#bioCard .btile').count()) === 4, 'four tiles: latest RHR, 7-day vs baseline, active energy, watch workouts');
  ok(await page.locator('#bioRhrChart svg').isVisible(), 'resting heart rate chart drawn');
  ok(await page.locator('#bioKcalChart svg').isVisible(), 'weekly active energy chart drawn');
  const card = await page.locator('#bioCard').innerText();
  ok(/bpm above your 90-day baseline/.test(card), 'observation compares the 7-day average with the baseline');
  ok(/not matched to your Forge sessions/.test(card) && /not medical advice/.test(card) && /single reading says little/.test(card), 'not a workout log; caveats shown');
  ok(!/overtrain|diagnos|you should|warning/i.test(card), 'no diagnoses or labels');
  ok(!(await overflow()), 'no horizontal overflow with data');
  await shot('card');
  await page.locator('#bioCard').screenshot({ path: '/tmp/shots/bio-card-only.png' }).catch(() => {});
  await page.click('#bioCard [data-act="bioRange"][data-v="365"]');
  await page.waitForTimeout(200);
  ok(await page.locator('#bioRhrChart svg').isVisible(), 'range switch redraws the chart');
  // Paste again: nothing new
  await page.click('#bioCard [data-act="bodyPaste"]');
  await page.fill('#bodyPasteText', payload());
  await page.click('[data-act="bodyPasteGo"]');
  await page.waitForTimeout(300);
  const db2 = await page.evaluate(() => WT.db.health.bio.rhr.length + WT.db.health.bio.daily.length + WT.db.health.samples.length);
  ok(db2 === 121 + 40 + 2, 're-pasting the same data adds nothing');

  console.log('Settings: removal and backup');
  await page.goto(URL + '#/settings');
  await page.waitForTimeout(300);
  ok(await page.locator('[data-act="bioRemoveAll"]').isVisible(), '“Remove heart & activity data” row in Settings');
  const exp = await page.evaluate(() => WT.exportData());
  ok(/"bio"/.test(exp) && !/ghp_|github_pat_|Authorization/.test(exp), 'backup includes heart & activity data and no token');
  await page.click('[data-act="bioRemoveAll"]');
  await page.waitForTimeout(200);
  await page.click('[data-act="confirmOk"]');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ bio: !!WT.db.health.bio, s: WT.db.health.samples.length }));
  ok(!after.bio && after.s === 2, 'heart & activity removed; body measurements kept');
  ok(!(await page.locator('[data-act="bioRemoveAll"]').count()), 'row disappears when there is nothing to remove');
  await page.goto(URL + '#/progress/body');
  await page.waitForTimeout(300);
  ok(await page.locator('#bioCard .bio-empty').isVisible(), 'card returns to its empty state');
  ok(!(await overflow()), 'no horizontal overflow after removal');
  ok(!errors.length, 'no console errors: ' + errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
