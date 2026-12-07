/* Overall Progress panel on Home, in the browser (independent QA): position under the recommendation, collapsed /
 * expanded, open state across re-renders, phone layout, dark theme, empty state, persistence across reloads, existing
 * Home elements intact, and no style leaks into the Progress overview.
 * node tests/run-browser.js intel-ui    (or serve the repo on :8765 and run node tests/intel-ui.test.js) */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

/** Runs in the page: realistic data built through the app's own functions (mock values only). */
function seed(kind) {
  const DAY = 864e5;
  const at = (daysAgo, h) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, 5, 0, 0); return d > Date.now() - 6e5 ? new Date(Date.now() - 6e5 - (24 - h) * 6e4) : d; };
  WT.resetAll();
  WT.db.profile.unit = 'lb';
  WT.db.profile.goals = ['Reduce body fat and get leaner'];
  WT.db.profile.proteinTarget = 160;
  WT.db.profile.strengthPerWeek = 3;
  if (kind === 'empty') { WT.flush(); return; }
  const lines = ['forge-health|1|' + new Date().toISOString()];
  for (let i = 0; i < 30; i++) {
    const d = at(30 - i, 7).toISOString();
    lines.push(`Weight|${(195 - i * 0.25 + Math.sin(i * 2.3) * 0.2).toFixed(1)}|lb|${d}|RENPHO`, `Body Fat Percentage|${((25 - i * 0.02) / 100).toFixed(4)}|%|${d}|RENPHO`, `Lean Body Mass|${(146 - i * 0.12).toFixed(1)}|lb|${d}|RENPHO`);
  }
  WT.health.importText(lines.join('\n'), 't');
  const lifts = [['db-bench-press', 50], ['db-row', 55], ['goblet-squat', 60]];
  for (let d = 42; d >= 1; d -= 2) {
    const t = at(d, 17);
    const f = d > 21 ? 1 : 0.93;
    WT.db.history.push({ id: 'q' + d, type: 'full', title: 'Full Body', startedAt: t.toISOString(), endedAt: new Date(t.getTime() + 3600e3).toISOString(), durationSec: 3600, totals: { sets: 9, volume: 1000 }, prs: [],
      exercises: lifts.map(([id, b]) => ({ uid: WT.uid(), exId: id, name: id, intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, rest: 90, sets: [0, 1, 2].map(() => ({ w: String(Math.round((b * f) / 2.5) * 2.5), r: '10', done: true })) })) });
  }
  WT.db.history.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
  const N = WT.nut;
  for (let i = 1; i <= 28; i++) N.addItems([{ name: 'Meal', qty: 1, unit: 'serving', per: { p: i % 3 ? 95 : 160, cal: 2000, c: 200, f: 60 } }, { name: 'Snack', qty: 1, unit: 'serving', per: { p: 0, cal: 0 } }], N.addDays(N.dayKey(new Date()), -i));
  WT.health.invalidate();
  if (WT.intel && WT.intel.invalidate) WT.intel.invalidate();
  WT.flush();
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.on('console', (m) => m.type() === 'warning' && /Overall/.test(m.text()) && errors.push('warn: ' + m.text()));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  const home = async () => { await page.goto(URL + '#/dashboard'); await page.waitForTimeout(400); };

  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());

  console.log('Fresh user');
  await page.evaluate(seed, 'empty');
  await page.reload(); await home();
  ok((await page.locator('.ov-prog').count()) === 1, 'the panel is on Home for a new user');
  ok((await page.locator('.ov-prog.ov-empty').count()) === 1, 'empty state, not a fake assessment');
  ok(/Not enough logged data/.test(await page.locator('.ov-prog').innerText()), 'empty state says what is missing: ' + (await page.locator('.ov-prog').innerText()).replace(/\s+/g, ' ').slice(0, 140));
  ok(!(await overflow()), 'no horizontal overflow (empty)');

  console.log('Panel with data');
  await page.evaluate(seed, 'data');
  await page.reload(); await home();
  const order = await page.evaluate(() => {
    const p = document.querySelector('.ov-prog');
    return p ? [p.previousElementSibling && p.previousElementSibling.className, p.nextElementSibling && p.nextElementSibling.className] : null;
  });
  ok(order && /\bhero\b/.test(order[0]) && /\bshortcuts\b/.test(order[1]), 'panel sits directly after .hero and before .shortcuts: ' + JSON.stringify(order));
  ok(await page.locator('details.ov-prog').count() === 1 && !(await page.locator('details.ov-prog').evaluate((d) => d.open)), 'collapsed by default');
  const head = (await page.locator('.ov-head').innerText()).trim();
  ok(head.length > 0 && head.length <= 60, 'headline shown (≤ 60 chars): ' + head);
  ok((await page.locator('.ov-ind').count()) === 6, 'six status indicators when collapsed');
  ok((await page.locator('.ov-next li').count()) <= 2, 'at most two suggestions when collapsed');
  ok(!(await page.locator('.ov-body').isVisible()), 'details hidden when collapsed');
  const collapsedH = await page.locator('.ov-prog').evaluate((e) => e.getBoundingClientRect().height);
  ok(collapsedH < 520, `collapsed panel stays compact on a phone (${Math.round(collapsedH)} px)`);
  const txt = await page.locator('.ov-prog').innerText();
  ok(!/\b(NaN|undefined|Infinity|null)\b|\[object/.test(txt), 'no NaN / undefined in the panel');
  ok(!/\bmissed\b/i.test(txt), 'never says "missed"');

  console.log('Existing Home intact');
  ok((await page.locator('.shortcut').count()) === 4, '4 shortcuts');
  ok((await page.locator('.hero [data-act="quickGen"]').count()) === 1, 'the hero still has one Generate button');
  ok((await page.locator('.food-mini').count()) === 1, 'food summary still on Home');
  ok(await page.locator('.body-card').isVisible(), 'body card still on Home');
  ok((await page.locator('.ins-mini').count()) === 0, 'the 30-day insight card is dropped when the panel renders');
  ok((await page.locator('.section-title h2', { hasText: 'This week' }).count()) === 1, '"This week" section intact');

  console.log('Expand / collapse');
  await page.tap('.ov-prog > summary');
  await page.waitForTimeout(250);
  ok(await page.locator('details.ov-prog').evaluate((d) => d.open), 'tap opens the panel');
  ok(await page.locator('.ov-body').isVisible(), 'details visible');
  ok((await page.locator('.ov-plan li').count()) <= 3, 'action plan ≤ 3: ' + (await page.locator('.ov-plan li').count()));
  const planTexts = await page.locator('.ov-plan li .strong').allInnerTexts();
  ok(new Set(planTexts).size === planTexts.length, 'no duplicate actions: ' + planTexts.join(' | '));
  ok(/estimate/i.test(await page.locator('.ov-body').innerText()), 'scale values labelled estimates');
  ok(!(await overflow()), 'no horizontal overflow expanded (iPhone 13)');
  const offenders = await page.evaluate(() => [...document.querySelectorAll('.ov-prog *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className || e.tagName).slice(0, 5));
  ok(!offenders.length, 'every panel element inside the viewport: ' + offenders.join(', '));
  const hasGo = await page.locator('.ov-go').count();
  if (hasGo) {
    const goBox = await page.locator('.ov-go').first().boundingBox();
    ok(goBox && goBox.height >= 24, `action links are tappable (${goBox && Math.round(goBox.height)} px high)`);
  }
  await page.evaluate(() => WT.rerender());
  await page.waitForTimeout(150);
  ok(await page.locator('details.ov-prog').evaluate((d) => d.open), 'open state survives WT.rerender()');
  await page.goto(URL + '#/history'); await page.waitForTimeout(200); await home();
  ok(await page.locator('details.ov-prog').evaluate((d) => d.open), 'open state survives leaving and returning to Home');
  await page.tap('.ov-prog > summary'); await page.waitForTimeout(200);
  await page.evaluate(() => WT.rerender()); await page.waitForTimeout(150);
  ok(!(await page.locator('details.ov-prog').evaluate((d) => d.open)), 'closed state survives WT.rerender()');

  console.log('Persistence across reloads');
  const s1 = await page.evaluate(() => JSON.parse(JSON.stringify(WT.db.intel)));
  ok(s1.last && s1.assessedAt && s1.history.length === 1, 'assessment stored in WT.db.intel');
  const stored1 = await page.evaluate(() => localStorage.getItem('wt.data.v1'));
  await page.reload(); await home();
  await page.waitForTimeout(400);
  const s2 = await page.evaluate(() => JSON.parse(JSON.stringify(WT.db.intel)));
  ok(s2.assessedAt === s1.assessedAt, 'assessedAt unchanged after reload');
  ok(JSON.stringify(s2.last) === JSON.stringify(s1.last), 'the stored assessment is reused, not recomputed');
  ok(s2.history.length === 1, 'no new history entry');
  const writes = await page.evaluate(async () => {
    let n = 0;
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k) { if (k === 'wt.data.v1') n++; return orig.apply(this, arguments); };
    for (let i = 0; i < 5; i++) WT.rerender();
    await new Promise((r) => setTimeout(r, 400));
    Storage.prototype.setItem = orig;
    return n;
  });
  ok(writes === 0, `re-rendering Home with no new data writes nothing (${writes} writes)`);
  ok((await page.evaluate(() => localStorage.getItem('wt.data.v1'))).includes('"assessedAt":"' + s1.assessedAt), 'stored assessedAt matches');
  ok(stored1.length > 0, 'stored');

  console.log('New data re-assesses');
  await page.tap('[data-act="logWeight"]');
  await page.waitForTimeout(300);
  const wIn = page.locator('#wtIn');
  if (await wIn.count()) {
    await wIn.fill('186.2');
    const save = page.locator('[data-act="wtSave"]');
    await save.click();
    await page.waitForTimeout(500);
    await home();
    const s3 = await page.evaluate(() => JSON.parse(JSON.stringify(WT.db.intel)));
    ok(s3.assessedAt !== s1.assessedAt, 'a logged weight re-assesses (assessedAt moves)');
    ok(s3.history.length === 1, 'still one history entry today');
    ok(s3.last.changed.includes('weight'), 'weight marked changed: ' + s3.last.changed);
    // The save the weigh-in scheduled carries the assessment: reload → same assessedAt, no re-stamp
    await page.waitForTimeout(400);
    const disk = await page.evaluate(() => JSON.parse(localStorage.getItem('wt.data.v1')).intel);
    ok(disk.assessedAt === s3.assessedAt && disk.last && disk.last.at === s3.last.at, 'the weigh-in’s own save persisted the new assessment (before any reload)');
    await page.reload(); await home(); await page.waitForTimeout(300);
    const s4 = await page.evaluate(() => JSON.parse(JSON.stringify(WT.db.intel)));
    ok(s4.assessedAt === s3.assessedAt && JSON.stringify(s4.last) === JSON.stringify(s3.last), 'after reload: assessedAt preserved, no re-assessment stamp');
  } else ok(false, 'log weight sheet opens');

  console.log('Fresh install: rendering never writes storage');
  {
    const fctx = await browser.newContext({ ...devices['iPhone 13'] });
    await serve(fctx);
    await fctx.addInitScript(() => {
      window.__writes = 0; window.__saves = [];
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k) { if (k === 'wt.data.v1') window.__writes++; return orig.apply(this, arguments); };
      document.addEventListener('DOMContentLoaded', () => { const f = WT.save; WT.save = function () { window.__saves.push((new Error().stack || '').split('\n').slice(2, 8).join(' / ')); return f.apply(this, arguments); }; });
    });
    const fp = await fctx.newPage();
    fp.on('pageerror', (e) => errors.push('fresh: ' + e.message));
    await fp.goto(URL + '#/dashboard');
    await fp.waitForTimeout(1200);
    ok((await fp.locator('.ov-prog').count()) === 1, 'fresh install shows the panel');
    const f = await fp.evaluate(() => ({ writes: window.__writes, saves: window.__saves }));
    ok(!f.saves.some((x) => /intel|views-overall|overallHomeCard/.test(x)), 'no save is requested by the Overall Progress code on a fresh install: ' + f.saves.join(' | ').slice(0, 300));
    ok(f.saves.every((x) => /achievements\.js/.test(x)) && f.writes <= 1, `the only fresh-install write is the existing first-run achievements save (as on dd71f09): ${f.writes} writes; ${f.saves.join(' | ').slice(0, 200)}`);
    const n0 = f.writes;
    await fp.evaluate(() => { for (let i = 0; i < 5; i++) WT.rerender(); });
    await fp.waitForTimeout(500);
    ok((await fp.evaluate(() => window.__writes)) === n0, 'further Home renders on a fresh install write nothing');
    await fctx.close();
  }

  console.log('Desktop and dark theme');
  await page.evaluate(() => { WT.db.profile.theme = 'dark'; WT.flush(); });
  await page.reload(); await home();
  ok((await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark', 'dark theme on');
  const contrast = await page.evaluate(() => {
    const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    let el = document.querySelector('.ov-prog'), bg = 'rgba(0, 0, 0, 0)';
    while (el && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { bg = getComputedStyle(el).backgroundColor; el = el.parentElement; }
    if (/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) bg = getComputedStyle(document.body).backgroundColor;
    const fg = getComputedStyle(document.querySelector('.ov-head')).color;
    const a = lum(fg), b = lum(bg);
    return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), fg, bg };
  });
  ok(contrast.ratio >= 4.5, `headline readable in dark theme (contrast ${contrast.ratio.toFixed(1)}: ${contrast.fg} on ${contrast.bg})`);
  ok(!(await overflow()), 'no overflow in dark theme');
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await serve(desk);
  const dp = await desk.newPage();
  dp.on('pageerror', (e) => errors.push('desktop: ' + e.message));
  await dp.goto(URL); await dp.evaluate(seed, 'data'); await dp.reload(); await dp.goto(URL + '#/dashboard'); await dp.waitForTimeout(400);
  const dbox = await dp.locator('.ov-prog').boundingBox();
  const hbox = await dp.locator('.hero').boundingBox();
  ok(dbox && hbox && Math.abs(dbox.width - hbox.width) < 2, `desktop: panel as wide as the hero (${dbox && Math.round(dbox.width)} vs ${hbox && Math.round(hbox.width)})`);

  console.log('No style leaks into Progress → Overview');
  await dp.goto(URL + '#/progress'); await dp.waitForTimeout(400);
  const ovh = await dp.evaluate(() => { const e = document.querySelector('.ov-card .ov-h'); return e ? { mt: getComputedStyle(e).marginTop, fw: getComputedStyle(e).fontWeight } : null; });
  ok(!ovh || ovh.mt === '0px', 'the Progress overview card titles (.ov-h) get no margin from the new panel CSS: ' + JSON.stringify(ovh));
  await desk.close();

  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('Error', e); process.exit(1); });
