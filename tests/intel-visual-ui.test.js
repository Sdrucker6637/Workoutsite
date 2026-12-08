/* Overall Progress visuals in the browser: status ring, area tiles, action metric cards, weight / body-fat / lean
 * charts, protein week row, weekly sessions, muscle-group bars, comparable lifts and recovery stats. Checks that every
 * visual is driven by the logged data (and updates when it changes), that missing data is drawn as missing (never
 * zero, never "missed"), that charts only appear above the trend minimum, phone and desktop layout, dark theme,
 * expand / collapse, and that nothing overflows.
 * node tests/run-browser.js intel-visual-ui    (or serve the repo on :8765 and run node tests/intel-visual-ui.test.js) */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

/** Runs in the page. Mock data through the app's own import / logging functions.
 *  kind: 'empty' | 'partial' (a few days of everything) | 'full' (8+ weeks, gaps in food logging, RHR) | 'long' (a year)
 *        | 'two' (as full, with protein under target on most logged days: two actions, protein + training balance) */
function seed(kind) {
  const DAY = 864e5;
  const at = (daysAgo, h) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, 5, 0, 0); return d > Date.now() - 6e5 ? new Date(Date.now() - 6e5 - (24 - h) * 6e4) : d; };
  WT.resetAll();
  WT.db.profile.unit = 'lb';
  WT.db.profile.goals = ['Lose fat and build muscle'];
  WT.db.profile.proteinTarget = 150;
  WT.db.profile.strengthPerWeek = 3;
  if (kind === 'empty') { WT.flush(); return; }
  const days = kind === 'long' ? 365 : kind === 'full' || kind === 'two' ? 70 : 4;
  const lines = ['forge-health|1|' + new Date().toISOString()];
  for (let i = days; i >= 1; i--) {
    if (kind !== 'partial' && i % 5 === 3) continue; // some days without a weigh-in
    const d = at(i, 7).toISOString();
    const w = 200 - (days - i) * 0.06 + Math.sin(i * 1.7) * 0.5;
    const bf = 26 - (days - i) * 0.025 + Math.sin(i * 2.1) * 0.4;
    lines.push(`Weight|${w.toFixed(1)}|lb|${d}|RENPHO`, `Body Fat Percentage|${(bf / 100).toFixed(4)}|%|${d}|RENPHO`, `Lean Body Mass|${(w * (1 - bf / 100)).toFixed(1)}|lb|${d}|RENPHO`);
    if (kind !== 'partial' && i <= 40) lines.push(`RestingHeartRate|${(58 + (i < 6 ? 3 : 0) + Math.sin(i) * 1.2).toFixed(0)}|count/min|${at(i, 6).toISOString()}|Apple Watch`);
  }
  WT.health.importText(lines.join('\n'), 't');
  const plans = [
    ['push', [['db-bench-press', 60], ['db-shoulder-press', 40], ['cable-pushdown', 40], ['db-lateral-raise', 15]]],
    ['pull', [['db-bent-row', 60], ['lat-pulldown', 100], ['db-curl', 25], ['face-pull', 30]]],
    ['legs', [['goblet-squat', 60], ['db-rdl', 60], ['db-calf-raise', 40], ['plank', 0]]],
  ];
  let n = 0;
  const trainDays = kind === 'partial' ? [3, 1] : [];
  if (kind !== 'partial') for (let d = Math.min(days, kind === 'long' ? 365 : 70); d >= 1; d--) if ([1, 3, 5].includes(d % 7) && !(d > 14 && d < 22 && d % 7 === 5)) trainDays.push(d);
  trainDays.forEach((d) => {
    const [type, lifts] = plans[n++ % 3];
    const t = at(d, 17);
    const prog = 1 + (days - d) * 0.0015;
    WT.db.history.push({ id: 'v' + d, type, title: type, startedAt: t.toISOString(), endedAt: new Date(t.getTime() + 3600e3).toISOString(), durationSec: 3600, totals: { sets: 12, volume: 4000 }, prs: [], meta: { plannedSets: 12 },
      exercises: lifts.map(([id, b]) => ({ uid: WT.uid(), exId: id, name: id, intensity: 'regular', targetSets: 3, repMin: 8, repMax: 12, rest: 90, sets: [0, 1, 2].map(() => ({ w: b ? String(Math.round((b * prog) / 2.5) * 2.5) : '', r: '10', done: true })) })) });
  });
  WT.db.history.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));
  const N = WT.nut;
  const foodDays = kind === 'partial' ? 3 : Math.min(days, 56);
  for (let i = 1; i <= foodDays; i++) {
    if (kind !== 'partial' && (i === 2 || i % 9 === 4)) continue; // unlogged days — must show as "not logged", not zero
    const p = kind === 'two' ? (i % 4 === 0 ? 150 : i % 4 === 1 ? 110 : 95) : i % 3 === 0 ? 155 : i % 3 === 1 ? 120 : 100;
    N.addItems([{ name: 'Meal', qty: 1, unit: 'serving', per: { p, cal: 2100, c: 200, f: 60 } }, { name: 'Snack', qty: 1, unit: 'serving', per: { p: 10, cal: 200 } }], N.addDays(N.dayKey(new Date()), -i));
  }
  N.addItems([{ name: 'Breakfast', qty: 1, unit: 'serving', per: { p: 42, cal: 500 } }], N.dayKey(new Date()));
  WT.health.invalidate();
  if (WT.intel && WT.intel.invalidate) WT.intel.invalidate();
  WT.flush();
}

async function run() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.on('console', (m) => m.type() === 'warning' && /Overall/.test(m.text()) && errors.push('warn: ' + m.text()));
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  const outside = () => page.evaluate(() => [...document.querySelectorAll('.ov-prog *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).map((e) => e.className && e.className.baseVal != null ? e.className.baseVal : e.className || e.tagName).slice(0, 5));
  const home = async () => { await page.goto(URL + '#/dashboard'); await page.waitForTimeout(400); };
  const load = async (kind) => { await page.goto(URL); await page.evaluate(seed, kind); await page.reload(); await home(); };
  const open = async () => { if (!(await page.locator('details.ov-prog').evaluate((d) => d.open))) { await page.tap('.ov-prog > summary'); await page.waitForTimeout(250); } };
  const txt = (sel) => page.locator(sel).innerText();
  const bad = /\b(NaN|undefined|Infinity|null)\b|\[object/;

  console.log('Empty: visual starter checklist, no fake charts');
  await load('empty');
  ok((await page.locator('.ov-prog.ov-empty').count()) === 1, 'empty state');
  ok((await page.locator('.ov-steps li').count()) === 3, 'three starter steps');
  ok((await page.locator('.ov-steps .ov-m-fill').evaluateAll((els) => els.every((e) => parseFloat(e.style.width) === 0))), 'starter bars are empty (0 of the minimum)');
  ok((await page.locator('.ov-chart, .ov-spark, .ov-wbars').count()) === 0, 'no charts for a new user');
  ok(!(await overflow()), 'no overflow (empty)');

  console.log('Partial data: insufficient areas say what they need');
  await load('partial');
  const pTxt = await txt('.ov-prog');
  ok(!bad.test(pTxt), 'no NaN / undefined (partial)');
  const tilesP = await page.locator('.ov-tile').count();
  if (await page.locator('.ov-prog.ov-empty').count()) {
    ok(/\d\/6 days/.test(pTxt) && /\d\/5 days/.test(pTxt) && /2\/3 sessions/.test(pTxt), 'empty-state bars show real progress (weigh-ins, food days, 2 of 3 sessions): ' + pTxt.replace(/\s+/g, ' ').slice(0, 200));
  } else {
    ok(tilesP === 6, 'six tiles');
    ok((await page.locator('.ov-tile.unknown').count()) >= 1, 'insufficient areas drawn as "Needs data"');
    await open();
    ok((await page.locator('.ov-chart').count()) === 0, 'no chart below 6 days across 2 weeks');
    ok((await page.locator('.ov-need').count()) >= 1, 'compact "what is needed" rows instead');
  }

  console.log('Full data: collapsed');
  await load('full');
  ok((await page.locator('details.ov-prog').count()) === 1 && !(await page.locator('details.ov-prog').evaluate((d) => d.open)), 'collapsed by default');
  ok((await page.locator('.ov-ring > svg circle').count()) === 6, 'status ring has one segment per area');
  const ringAria = await page.locator('.ov-ring').getAttribute('aria-label');
  ok(/\d/.test(ringAria), 'ring is labelled for screen readers: ' + ringAria);
  ok((await page.locator('.ov-ind').count()) === 6, 'six area tiles');
  ok((await page.locator('.ov-tile .ov-spark').count()) >= 2, 'weight and body tiles have sparklines');
  ok((await page.locator('.ov-tile .ov-week.sm .ov-wk').count()) === 7, 'nutrition tile has a 7-day row');
  ok((await page.locator('.ov-tile .ov-mbars i').count()) === 6, 'balance tile has 6 muscle-group bars');
  const statuses = await page.locator('.ov-tile .ov-is').allInnerTexts();
  ok(statuses.every((s) => /^(Improving|On track|Steady|Needs focus|Needs data)$/.test(s.trim())), 'tile statuses use the four (+Improving) labels: ' + statuses.join(', '));
  ok((await page.locator('.ov-next li').count()) <= 2, 'at most two action cards collapsed');
  const collapsedH = await page.locator('.ov-prog').evaluate((e) => e.getBoundingClientRect().height);
  ok(collapsedH < 600, `collapsed panel compact on a phone (${Math.round(collapsedH)} px)`);
  const sumLines = await page.locator('.ov-sumtxt').evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
  ok(sumLines <= 3, `summary is short (${sumLines} lines)`);
  const fTxt = await txt('.ov-prog');
  ok(!bad.test(fTxt), 'no NaN / undefined (full)');
  ok(!/\bmissed\b/i.test(fTxt), 'never says "missed"');

  console.log('Full data: expanded charts and data integrity');
  await open();
  ok(await page.locator('.ov-body').isVisible(), 'details open');
  ok(!(await page.locator('.ov-next').isVisible()), 'collapsed action cards hide when open (no duplicate)');
  ok((await page.locator('.ov-plan li').count()) >= 1 && (await page.locator('.ov-plan li').count()) <= 3, 'action plan 1–3 cards');
  const plan = await page.locator('.ov-plan li .strong').allInnerTexts();
  ok(new Set(plan).size === plan.length, 'no duplicate actions');
  ok((await page.locator('.ov-cc .ov-chart').count()) === 3, 'weight, body-fat and lean charts');
  const kinds = await page.locator('.ov-cc .ov-kind').allInnerTexts();
  ok(kinds[0] === 'Measured' && kinds.slice(1).every((k) => /estimate|Calculated/i.test(k)), 'weight measured, body-fat and lean labelled estimates: ' + kinds.join(', '));
  ok((await page.locator('.ov-cc').nth(1).locator('.ov-c-dots.hollow').count()) === 1 && (await page.locator('.ov-cc').nth(0).locator('.ov-c-dots.hollow').count()) === 0, 'estimates drawn hollow, measurements solid');
  // The weight chart has one dot per weigh-in day in the last 8 weeks — computed independently here
  const exp = await page.evaluate(() => {
    const day = WT.nut.dayKey(new Date());
    const from = WT.nut.addDays(day, -55);
    return WT.health.daily('weight').filter((d) => d.k >= from && d.k <= day).length;
  });
  const dots = await page.locator('.ov-cc').nth(0).locator('.ov-c-dots circle').count();
  ok(dots === exp, `weight chart: one dot per weigh-in day in 8 weeks (${dots} vs ${exp})`);
  ok((await page.locator('.ov-cc').nth(0).locator('.ov-c-trend').count()) === 1, 'weight chart shows the 4-week trend');
  const latest = await page.evaluate(() => { const d = WT.health.daily('weight'); return (d[d.length - 1].v * 2.20462).toFixed(1); });
  ok((await page.locator('.ov-cc').nth(0).locator('.ov-cc-v b').innerText()).startsWith(latest), 'latest weight matches the data: ' + latest);
  // Protein week row: unlogged day (yesterday-1 = 2 days ago) is "not logged", not zero / under
  const week = await page.locator('.ov-body .ov-week:not(.sm) li').evaluateAll((els) => els.map((e) => e.className.replace('ov-wk ', '')));
  ok(week.length === 7, '7-day protein row');
  ok(week[5] === 'none', 'an unlogged day shows as not logged: ' + week.join(','));
  ok(week.filter((c) => c === 'none').length >= 1 && !week.includes('missed'), 'no day is drawn as zero');
  const todayTxt = await page.locator('.ov-stat', { hasText: 'Today so far' }).innerText();
  ok(/42\s*\/\s*150 g/.test(todayTxt), 'today so far matches the log (42 / 150 g): ' + todayTxt.replace(/\s+/g, ' '));
  ok((await page.locator('.ov-wbars li').count()) === 4, 'four weekly session bars');
  ok((await page.locator('.ov-wb-pl').count()) === 4, 'plan line across the weekly bars');
  ok((await page.locator('.ov-gbars li').count()) === 6, 'six muscle-group bars');
  ok((await page.locator('.ov-lifts li').count()) >= 2, 'comparable-lift bars');
  ok((await page.locator('.ov-kind.inferred').count()) === 1 && (await page.locator('.ov-kind.imported', { hasText: 'Imported resting HR' }).count()) === 1, 'recovery separates training-log signals from imported resting HR');
  ok(!(await page.locator('details.ov-full').evaluate((d) => d.open)), 'full written analysis closed by default');
  await page.tap('.ov-full > summary'); await page.waitForTimeout(200);
  ok((await page.locator('.ov-full .ov-row').count()) >= 6, 'full analysis has the written assessment');
  ok(/estimate/i.test(await txt('.ov-body')), 'estimates are named');
  ok(!(await overflow()), 'no horizontal overflow expanded (iPhone 13)');
  const off = await outside();
  ok(!off.length, 'every element inside the viewport: ' + off.join(', '));
  await page.evaluate(() => WT.rerender()); await page.waitForTimeout(150);
  ok(await page.locator('details.ov-prog').evaluate((d) => d.open) && await page.locator('details.ov-full').evaluate((d) => d.open), 'open states survive re-render');

  console.log('Visuals follow the data');
  const before = await page.locator('.ov-cc').nth(0).locator('.ov-c-dots circle').count();
  const todayBefore = await page.locator('.ov-stat', { hasText: 'Today so far' }).innerText();
  await page.evaluate(() => {
    WT.health.importText(['forge-health|1|' + new Date().toISOString(), `Weight|190.0|lb|${new Date(Date.now() - 6e4).toISOString()}|RENPHO`].join('\n'), 't');
    WT.nut.addItems([{ name: 'Shake', qty: 1, unit: 'serving', per: { p: 30, cal: 150 } }], WT.nut.dayKey(new Date()));
    WT.health.invalidate();
    WT.flush();
    WT.rerender();
  });
  await page.waitForTimeout(300);
  const after = await page.locator('.ov-cc').nth(0).locator('.ov-c-dots circle').count();
  const hadToday = await page.evaluate(() => { const d = WT.health.daily('weight'); return d.length; });
  ok(after >= before, `weight chart updates with a new weigh-in (${before} → ${after} dots)`);
  ok((await page.locator('.ov-cc').nth(0).locator('.ov-cc-v b').innerText()).startsWith('190'), 'latest weight updates to 190');
  ok(/72\s*\/\s*150 g/.test(await page.locator('.ov-stat', { hasText: 'Today so far' }).innerText()), 'today’s protein updates (42 → 72 g); was ' + todayBefore.replace(/\s+/g, ' ') + ` (${hadToday})`);

  console.log('Protein target: one source for every display');
  await load('two');
  for (const tgt of [150, 160]) {
    await page.evaluate((t) => { WT.db.profile.proteinTarget = t; WT.flush(); WT.intel.invalidate(); }, tgt);
    await page.reload(); await home(); await open();
    const P = await page.evaluate(() => {
      const r = WT.intel.current();
      const m = r.categories.nutrition.metrics;
      const t = WT.nut.targets().p;
      const q = (sel) => [...document.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
      return {
        t, band: WT.nut.band(t).lo, mt: m.target, mlo: m.bandLo,
        food: q('.food-mini'), tile: q('.ov-tile.ov-ind')[2], card: q('.ov-plan .ov-act').find((x) => /protein/i.test(x)) || '',
        compact: q('.ov-next .ov-am-c'), stats: q('.ov-sec-b .ov-stat'), action: (r.actions.find((a) => a.id === 'protein-consistency') || {}).text || '',
      };
    });
    ok(P.t === tgt && P.mt === tgt && P.mlo === P.band, `target ${tgt}: assessment uses the profile target (${P.mt}) and the Food band (≥ ${P.mlo} g = WT.nut.band ${P.band})`);
    ok(P.food.some((x) => x.includes(`/ ${tgt} g`)), `target ${tgt}: Home food summary shows / ${tgt} g`);
    ok(P.tile.includes(`/ ${tgt} g`), `target ${tgt}: nutrition tile shows / ${tgt} g: ` + P.tile);
    ok(P.card.includes(`target ${tgt} g`) && P.card.includes(`≥ ${P.band} g`), `target ${tgt}: action card shows target ${tgt} g and the ≥ ${P.band} g band: ` + P.card.slice(0, 160));
    ok(!P.action || P.action.includes(`${P.band} g`), `target ${tgt}: the action text names the same band (${P.action})`);
    ok(P.compact.some((x) => x.includes(`/${tgt} g`)), `target ${tgt}: collapsed action card shows /${tgt} g: ` + P.compact.join(' | '));
    const today = P.stats.find((x) => /^Today so far/.test(x)) || '', avg = P.stats.find((x) => /^Average/.test(x)) || '', week = P.stats.find((x) => /^Protein, last 7 days/.test(x)) || '';
    ok(today.includes(`/ ${tgt} g`) && avg.includes(`/ ${tgt} g`), `target ${tgt}: today and average show / ${tgt} g`);
    ok(week.includes(`≥ ${P.band} g`), `target ${tgt}: 7-day row uses the ≥ ${P.band} g band`);
    const states = await page.evaluate(() => [...document.querySelectorAll('.ov-body .ov-week:not(.sm) li')].map((e) => [e.className.replace('ov-wk ', ''), e.querySelector('.ov-wv').textContent]));
    const band = P.band;
    ok(states.every(([c, v]) => c === 'none' ? v === '–' : c === 'partial' || (c === 'hit') === (+v >= band)), `target ${tgt}: each day's colour matches its grams vs ${band} g: ` + states.map((x) => x.join(':')).join(' '));
  }
  await page.evaluate(() => { WT.db.profile.proteinTarget = 150; WT.flush(); WT.intel.invalidate(); });

  console.log('Resting heart rate: no device attribution');
  await page.reload(); await home(); await open();
  const hrSrc = await page.evaluate(() => WT.bio.rhrSummary().latest.src);
  const body = await txt('.ov-prog');
  ok(hrSrc === 'Apple Watch' && !/Apple Watch/i.test(body), 'the import says “Apple Watch” (free text), the panel does not repeat it');
  ok((await page.locator('.ov-kind.imported', { hasText: 'Imported resting HR' }).count()) === 1, 'resting HR labelled “Imported resting HR”');
  ok(!/Measured · /.test(body) && !/Scale estimate/.test(body), 'no device or scale attribution the data cannot confirm');

  console.log('Long history');
  await load('long');
  await open();
  const lTxt = await txt('.ov-prog');
  ok(!bad.test(lTxt), 'no NaN / undefined (a year of data)');
  const range = await page.locator('.ov-cc').nth(0).locator('.ov-c-x').innerText();
  const firstDot = await page.evaluate(() => { const day = WT.nut.dayKey(new Date()); return WT.health.daily('weight').filter((d) => d.k >= WT.nut.addDays(day, -55))[0].k; });
  ok(range.replace(/\s+/g, ' ').includes(WT_fmt(firstDot)), `chart range is the last 8 weeks (${range.replace(/\s+/g, ' ')}; first ${firstDot})`);
  ok((await page.locator('.ov-wbars li.untracked').count()) === 0, 'no untracked weeks with a long history');
  ok(!(await overflow()), 'no overflow (long history)');

  console.log('Dark theme and desktop');
  await page.evaluate(() => { WT.db.profile.theme = 'dark'; WT.flush(); });
  await page.reload(); await home(); await open();
  const dark = await page.evaluate(() => {
    const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const bg = getComputedStyle(document.querySelector('.panel')).backgroundColor;
    const tile = getComputedStyle(document.querySelector('.ov-tile')).backgroundColor;
    const st = [...document.querySelectorAll('.ov-tile .ov-is')].map((e) => ratio(getComputedStyle(e).color, tile));
    return { head: ratio(getComputedStyle(document.querySelector('.ov-head')).color, bg), minStatus: Math.min(...st) };
  });
  ok(dark.head >= 4.5, `headline contrast in dark (${dark.head.toFixed(1)})`);
  ok(dark.minStatus >= 3, `tile status colours readable in dark (min ${dark.minStatus.toFixed(1)})`);
  ok(!(await overflow()), 'no overflow (dark)');

  console.log('Two actions on small phones');
  for (const vp of [{ width: 390, height: 664 }, { width: 375, height: 667 }]) {
    const c = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    await serve(c);
    const pg = await c.newPage();
    pg.on('pageerror', (e) => errors.push(`${vp.width}: ` + e.message));
    await pg.goto(URL); await pg.evaluate(seed, 'two'); await pg.reload(); await pg.goto(URL + '#/dashboard'); await pg.waitForTimeout(400);
    const M = await pg.evaluate(() => {
      const box = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const p = box('.ov-prog'), top = box('.mtop'), tab = box('.tabs');
      const r = WT.intel.current();
      return {
        actions: r.actions.length, ids: r.actions.map((a) => a.id), h: Math.round(p.height), top: Math.round(p.top),
        topBar: top ? Math.round(top.bottom) : 0, tabTop: tab ? Math.round(tab.top) : innerHeight, vh: innerHeight,
        cards: document.querySelectorAll('.ov-next li').length, inds: document.querySelectorAll('.ov-ind').length,
        metrics: [...document.querySelectorAll('.ov-next .ov-am-c')].map((e) => e.textContent.trim()),
        over: document.documentElement.scrollWidth > innerWidth + 1,
        clipped: [...document.querySelectorAll('.ov-prog .ov-tv, .ov-prog .ov-is, .ov-next .ov-at')].some((e) => e.scrollWidth > e.clientWidth + 1),
        collide: [...document.querySelectorAll('.ov-ind')].filter((t) => { const a = t.querySelector('.ov-is'), b = t.querySelector('.ov-tvis > *'); return a && b && b.offsetWidth && a.getBoundingClientRect().right > b.getBoundingClientRect().left + 0.5; }).map((t) => t.textContent.trim().slice(0, 12)),
      };
    });
    ok(M.actions >= 2 && M.cards === 2, `${vp.width}×${vp.height}: two action cards (${M.ids.join(', ')})`);
    ok(M.inds === 6, `${vp.width}×${vp.height}: all six indicators`);
    ok(M.metrics.length === 2 && M.metrics.every((x) => /\d/.test(x)), `${vp.width}×${vp.height}: each card keeps its number: ` + M.metrics.join(' | '));
    ok(M.h <= 520, `${vp.width}×${vp.height}: collapsed panel ${M.h}px ≤ 520`);
    const room = M.tabTop - M.topBar;
    ok(M.h <= room, `${vp.width}×${vp.height}: whole collapsed panel fits between top bar and tab bar (${M.h} ≤ ${room})`);
    ok(!M.over && !M.clipped, `${vp.width}×${vp.height}: no overflow or clipped tile text`);
    ok(M.collide.length === 0, `${vp.width}×${vp.height}: tile status words clear of their visuals` + (M.collide.length ? ': ' + M.collide.join(', ') : ''));
    console.log(`    panel ${M.h}px, starts at y=${M.top} on load; visible on load ${Math.max(0, Math.min(M.top + M.h, M.tabTop) - M.top)}px; space between bars ${room}px`);
    await c.close();
  }

  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await serve(desk);
  const dp = await desk.newPage();
  dp.on('pageerror', (e) => errors.push('desktop: ' + e.message));
  await dp.goto(URL); await dp.evaluate(seed, 'full'); await dp.reload(); await dp.goto(URL + '#/dashboard'); await dp.waitForTimeout(400);
  const cols = await dp.locator('.ov-inds').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  ok(cols === 3, 'desktop: tiles in 3 columns');
  await dp.click('.ov-prog > summary'); await dp.waitForTimeout(250);
  const ccTops = await dp.locator('.ov-cc').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  ok(new Set(ccTops).size < ccTops.length, 'desktop: charts sit side by side: ' + ccTops.join(','));
  await desk.close();

  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WT_fmt = (k) => `${MONTHS[+k.slice(5, 7) - 1]} ${+k.slice(8, 10)}`;

module.exports = { seed };
if (require.main === module) run().catch((e) => { console.error('Error', e); process.exit(1); });
