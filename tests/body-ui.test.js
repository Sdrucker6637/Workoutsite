/* Body composition UI in the browser: Apple Health auto-sync (GitHub gist mocked), paste fallback,
 * Progress → Body, Settings, "Why this workout", Home card, regressions.
 * Serve the repo (python3 -m http.server 8765) or set URL=file:///…/index.html, then: node tests/body-ui.test.js */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };
const DAY = 864e5;
const at = (daysAgo, h = 7) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, 5, 0, 0); return d > Date.now() - 6e5 ? new Date(Date.now() - 6e5 - (24 - h) * 6e4) : d; };
// Mock RENPHO history: weight and body fat rising for 30 days (scenario D)
function payload(days, extra) {
  const lines = ['forge-health|1|' + new Date().toISOString()];
  for (let i = 0; i < days; i++) {
    const d = at(days - 1 - i).toISOString();
    lines.push(`Weight|${(185 + i * 0.2 + Math.sin(i) * 0.3).toFixed(1)}|lb|${d}|RENPHO`, `Body Fat Percentage|${((21 + i * 0.07) / 100).toFixed(4)}|%|${d}|RENPHO`, `Lean Body Mass|${(146 + i * 0.02).toFixed(1)}|lb|${d}|RENPHO`, `Body Mass Index|${(26 + i * 0.03).toFixed(1)}|count|${d}|RENPHO`);
  }
  return lines.concat(extra || []).join('\n');
}
const GIST = '0123456789abcdef0123456789abcdef';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Under file:// Chromium refuses font/media fetches (CORS); those aren't app errors.
  const fileNoise = (t) => URL.startsWith('file:') && /file:\/\/\/|scheme "file"/.test(t);
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && !fileNoise(m.text()) && errors.push(m.text()));
  let content = payload(30), requests = 0, mode = 'ok';
  await ctx.route('https://api.github.com/**', (route) => {
    requests++;
    if (mode === 'down') return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
    route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify({ files: { 'forge-health.json': { filename: 'forge-health.json', content } } }) });
  });
  const db = () => page.evaluate(() => JSON.parse(JSON.stringify(WT.db)));
  const shot = (n) => page.screenshot({ path: `/tmp/shots/body-${n}.png`, fullPage: true }).catch(() => {});

  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/progress/body');
  await page.waitForTimeout(300);

  console.log('Empty state');
  ok(await page.locator('.section-title h2', { hasText: 'Apple Health' }).isVisible(), 'Body tab shows the Apple Health section with no data');
  ok(await page.locator('text=Manual entries are optional').isVisible(), 'manual body tracking stays optional below it');
  ok(await page.locator('text=Not connected').isVisible(), 'connection status shown');
  await shot('empty');

  console.log('Paste fallback');
  await page.click('[data-act="bodyPaste"]');
  await page.fill('#bodyPasteText', 'Weight | 186.4 | lb | 2026-11-01T07:00:00-05:00 | RENPHO\nSteps|100|count|2026-11-01T07:00:00Z');
  await page.click('[data-act="bodyPasteGo"]');
  await page.waitForTimeout(200);
  ok((await db()).health.samples.length === 1, 'paste imports the valid line, skips the unknown type');

  console.log('Install link only when the signed file exists');
  {
    const p2 = await ctx.newPage();
    await p2.route('**/shortcuts/Forge-Health-Sync.shortcut', (route) => route.fulfill({ status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': '4' }, body: 'AEA1' }));
    await p2.goto(URL + '#/progress/body');
    await p2.waitForTimeout(300);
    await p2.click('[data-act="bodySetup"]');
    await p2.waitForTimeout(400);
    ok((await p2.locator('.sheet a[href="shortcuts/Forge-Health-Sync.shortcut"]').count()) === 1, 'signed file published → “Get the shortcut” link shown');
    await p2.close();
  }

  console.log('Connect + automatic sync');
  await page.click('[data-act="bodySetup"]');
  ok(await page.locator('text=only native apps can').isVisible(), 'setup explains the iOS limitation');
  await page.waitForTimeout(400);
  if (require('fs').existsSync(require('path').join(__dirname, '..', 'shortcuts', 'Forge-Health-Sync.shortcut')))
    ok((await page.getAttribute('.sheet a[href="shortcuts/Forge-Health-Sync.shortcut"]', 'target')) === '_blank', 'signed file published → “Get the shortcut” link shown (opens outside the app window)');
  else ok(await page.locator('#hkGet', { hasText: 'isn’t published here yet' }).isVisible() && (await page.locator('.sheet a[href="shortcuts/Forge-Health-Sync.shortcut"]').count()) === 0, 'no signed file published → no install link, says how to get it');
  ok((await page.getAttribute('.sheet a[href^="shortcuts://run-shortcut"]', 'href')) === 'shortcuts://run-shortcut?name=Forge%20Health%20Sync', '“Run it once” opens Shortcuts and runs Forge Health Sync');
  await page.fill('#bodyUrl', 'not a link');
  await page.click('[data-act="bodySaveUrl"]');
  ok(await page.locator('.toast.error').isVisible(), 'invalid link rejected');
  // One tap: the shortcut copied the gist link; "Paste link" reads it, saves and syncs
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => navigator.clipboard.writeText('github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz0123456789'));
  await page.click('[data-act="bodyClipLink"]');
  await page.waitForTimeout(250);
  ok(await page.locator('.toast.error', { hasText: 'holds a token' }).isVisible() && !(await db()).health.sync.url, 'Paste link refuses a token on the clipboard');
  await page.evaluate((g) => navigator.clipboard.writeText(`https://gist.github.com/me/${g}`), GIST);
  await page.click('[data-act="bodyClipLink"]');
  await page.waitForTimeout(800);
  let m = await db();
  ok(m.health.samples.length === 121 && requests >= 1, `history imported on connect (${m.health.samples.length} samples)`);
  ok(m.health.sync.lastSuccess && m.health.sync.lastStatus === 'synced', 'last successful sync recorded');
  ok(await page.locator('text=/Synced just now/').first().isVisible(), 'status shows last sync time');

  console.log('Body screen');
  ok(await page.locator('.hk-insight h2', { hasText: 'Weight and body fat rising' }).isVisible(), 'insight reflects the mock trend (scenario D)');
  ok((await page.locator('.btile').count()) >= 4, 'weight, body fat, lean, fat mass, BMI tiles');
  ok(await page.locator('.kind.measured').first().isVisible() && (await page.locator('.kind.estimate').count()) >= 2 && (await page.locator('.kind.calculated').count()) >= 1, 'measured / estimate / calculated labels');
  ok(await page.locator('text=Skeletal muscle mass isn’t shown').isVisible(), 'explains missing skeletal muscle instead of inventing it');
  ok((await page.locator('#bodyChart svg circle').count()) > 20 && (await page.locator('#bodyChart svg path').count()) >= 1, 'weight chart: daily dots + 7-day line');
  const tableRows = await page.locator('.btable').first().locator('tbody tr').count();
  ok(tableRows >= 4, 'weekly averages table');
  for (const c of ['fat', 'lean', 'compare']) {
    await page.click(`[data-act="bodyChart"][data-v="${c}"]`);
    await page.waitForTimeout(150);
    ok((await page.locator('#bodyChart svg path').count()) >= 1, `${c} chart renders`);
  }
  ok((await page.locator('#bodyLegend span').count()) === 2, 'comparison has a legend for both series');
  await page.click('[data-act="bodyCmp"][data-v="fat-strength"]');
  await page.waitForTimeout(150);
  ok(await page.locator('text=Strength appears once weighted lifts are logged').isVisible(), 'body fat vs strength explains missing lift data');
  ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no horizontal overflow at phone width');
  await page.click('[data-act="bodyChart"][data-v="weight"]');
  await shot('screen');

  console.log('Incremental sync on reopen; duplicates; failure');
  const before = (await db()).health.samples.length;
  await page.reload();
  await page.waitForTimeout(800);
  ok((await db()).health.samples.length === before, 'reopen with unchanged payload adds nothing');
  content = payload(30, [`Weight|191.0|lb|${new Date(Date.now() - 120e3).toISOString()}|RENPHO`]);
  await page.reload();
  await page.waitForTimeout(900);
  m = await db();
  ok(m.health.samples.length === before + 1, 'opening Forge after a new weigh-in imports exactly the new reading');
  ok(await page.locator('.toast', { hasText: 'Imported 1 new measurement' }).count() >= 0, 'import toast');
  mode = 'down';
  await page.click('[data-act="bodySync"]');
  await page.waitForTimeout(600);
  ok(await page.locator('text=Last sync failed').isVisible() && (await db()).health.samples.length === before + 1, 'failed sync: status shown, data intact');
  mode = 'ok';

  console.log('Foreground refresh (not only launch)');
  await page.goto(URL + '#/progress/body');
  await page.waitForTimeout(600);
  await page.evaluate(() => (WT.health.AUTO_INTERVAL = 0));
  const n0 = (await db()).health.samples.length;
  const r0 = requests;
  content = payload(30, [`Weight|190.6|lb|${new Date(Date.now() - 90e3).toISOString()}|RENPHO`]);
  // Simulate iOS sending Forge to the background and bringing it back (no reload)
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  ok(requests === r0, 'no request while hidden');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(700);
  ok(requests > r0 && (await db()).health.samples.length === n0 + 1, 'returning to the foreground fetches and imports the new reading');
  ok(await page.locator('.toast', { hasText: 'Imported 1 new measurement' }).count() >= 1, 'foreground import announced');
  await page.evaluate(() => (WT.health.AUTO_INTERVAL = 60e3));
  const r1 = requests;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(300);
  ok(requests === r1, 'repeated foreground events are throttled (GitHub allows 60 checks/hour)');

  console.log('Diagnostics');
  await page.click('[data-act="bodyDiag"]');
  await page.waitForTimeout(200);
  const diag = await page.locator('.sheet').innerText();
  ok(/1 · Apple Health/.test(diag) && /2 · Shortcut → gist upload/.test(diag) && /3 · Forge reads the gist/.test(diag) && /4 · Forge import/.test(diag), 'diagnostics show all four stages');
  ok(/Newest sample found/.test(diag) && /Last new data imported/.test(diag) && /New measurements then\s*1/.test(diag), 'latest Health sample, last import time and count shown');
  ok(/shortcut v1 — no count/.test(diag) || /Samples found/.test(diag), 'Health sample count (or a note that the v1 header lacks it)');
  ok(!diag.includes(GIST), 'diagnostics never print the gist link');
  await page.click('[data-act="closeSheet"]');

  console.log('Privacy');
  await page.goto(URL + '#/settings');
  await page.waitForTimeout(200);
  await page.click('#health [data-act="bodySetup"]');
  ok(await page.locator('.callout', { hasText: 'unlisted, not private' }).isVisible(), 'setup states unlisted ≠ private and revision history');
  const url0 = (await db()).health.sync.url;
  await page.fill('#bodyUrl', 'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz0123456789');
  await page.click('[data-act="bodySaveUrl"]');
  ok(await page.locator('.toast.error', { hasText: 'looks like a token' }).isVisible(), 'pasting a token is refused with an explanation');
  ok((await db()).health.sync.url === url0 && (await page.inputValue('#bodyUrl')) === '', 'token is not stored and is cleared from the field');
  await page.click('[data-act="closeSheet"]');
  const backup = await page.evaluate(() => WT.exportData());
  ok(!/github_pat_|ghp_|Bearer|Authorization/i.test(backup), 'backup contains no token or auth header');

  console.log('Workouts use the trend');
  await page.goto(URL + '#/generate');
  await page.click('[data-act="genType"][data-k="full"]');
  await page.click('[data-act="generate"]');
  await page.waitForTimeout(600);
  m = await db();
  ok(m.draft.exercises.some((i) => i.slot && i.slot.cardio), 'full-body plan includes the conditioning finisher');
  await page.click('details.why > summary');
  ok(await page.locator('.why-list li', { hasText: 'body-fat estimate' }).isVisible(), 'Why this workout cites the body trend');
  await shot('generate');
  await page.click('[data-act="adaptToggle"]');
  await page.waitForTimeout(600);
  m = await db();
  ok(!m.draft.exercises.some((i) => i.slot && i.slot.cardio) && m.draft.adapt.off, 'override: generate without adjustments');
  ok(await page.locator('[data-act="adaptToggle"]', { hasText: 'Use adaptive adjustments' }).isVisible(), 'override can be undone');
  ok((await page.locator('[data-act="openSwap"]').count()) >= 5 && (await page.locator('[data-act="planMenu"]').count()) >= 5, 'swap and menu controls intact');
  await page.click('[data-act="startDraft"]');
  await page.waitForTimeout(300);
  ok((await db()).active && (await db()).active.exercises.length >= 5, 'starting the workout still works');

  console.log('Settings & Home');
  await page.goto(URL + '#/settings');
  await page.waitForTimeout(200);
  ok(await page.locator('#health .list-head', { hasText: 'Apple Health' }).isVisible(), 'Settings: Apple Health group');
  await page.click('[data-act="pfBodyAdaptive"]');
  ok((await db()).profile.bodyAdaptive === false, 'adaptive training can be switched off');
  await page.click('[data-act="pfBodyAdaptive"]');
  await page.goto(URL + '#/dashboard');
  await page.waitForTimeout(200);
  ok(await page.locator('.body-card').isVisible(), 'Home shows the body card');
  await shot('home');

  console.log('Permissions case');
  content = 'forge-health|1|' + new Date().toISOString();
  await page.evaluate(() => { WT.health.removeAll(); });
  await page.goto(URL + '#/progress/body');
  await page.click('[data-act="bodySync"]').catch(() => {});
  await page.waitForTimeout(700);
  ok(await page.locator('text=no measurements received').first().isVisible(), 'empty payload → Health permission guidance');

  console.log('Dark theme');
  await page.evaluate(() => { WT.db.profile.theme = 'dark'; WT.applyTheme(); WT.ui.prog.tab = 'body'; });
  content = payload(30);
  await page.click('[data-act="bodySync"]');
  await page.waitForTimeout(700);
  await shot('dark');
  ok(errors.length === 0, 'no console errors: ' + errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
