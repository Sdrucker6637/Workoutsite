/* Exercise descriptions in the browser (iPhone 13, plus a desktop pass): generated plan rows (two lines, tap to
 * expand, stays open across re-renders), the in-progress exercise card (full text + chosen variation), the saved
 * workout in History, the exercise detail and demonstration sheets, and custom exercises. Fits the phone width.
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

  console.log('Generated plan');
  await page.tap('[data-act="genType"][data-k="full"]');
  await page.tap('[data-act="generate"]'); await page.waitForSelector('.ex-row .ex-how', { timeout: 5000 });
  const rows = await page.evaluate(() => [...document.querySelectorAll('.ex-row')].map((r) => {
    const it = WT.db.draft.exercises.find((i) => i.uid === r.dataset.uid);
    const how = r.querySelector('.ex-how');
    return { exId: it.exId, text: how ? how.textContent.trim() : '', want: WT.exHow(WT.ex(it.exId)) };
  }));
  ok(rows.length >= 4 && rows.every((r) => r.text && r.text.startsWith(r.want)), `every plan row shows its own exercise's description (${rows.length} rows)`);
  const sizes = await page.evaluate(() => {
    const r = document.querySelector('.ex-row');
    const how = r.querySelector('.ex-how'), nm = r.querySelector('.nm');
    const cs = getComputedStyle(how);
    return { how: parseFloat(cs.fontSize), name: parseFloat(getComputedStyle(nm).fontSize), lh: parseFloat(cs.lineHeight), h: how.getBoundingClientRect().height, color: cs.color, nameColor: getComputedStyle(nm).color };
  });
  ok(sizes.how < sizes.name && sizes.color !== sizes.nameColor, `visually secondary to the name (${sizes.how}px muted vs ${sizes.name}px)`);
  ok(sizes.h <= sizes.lh * 2 + 2, `compact: clamped to two lines in the list (${Math.round(sizes.h)}px)`);
  ok(await noOverflow(), 'plan fits the phone width');
  await page.locator('.plan-list').first().screenshot({ path: `${SHOTS}/how-plan-phone.png` }).catch(() => {});

  const first = page.locator('.ex-row .ex-how').first();
  await first.tap(); await settle(100);
  const opened = await page.evaluate(() => { const b = document.querySelector('.ex-row .ex-how'); return { h: b.getBoundingClientRect().height, exp: b.getAttribute('aria-expanded') }; });
  ok(opened.exp === 'true' && opened.h > sizes.h, `tap expands the full description in place (${Math.round(sizes.h)} → ${Math.round(opened.h)}px)`);
  ok(page.url().includes('#/generate') && !(await page.locator('.sheet').count()), 'expanding does not navigate away or open a sheet');
  await page.evaluate(() => WT.rerender()); await settle(100);
  ok((await page.locator('.ex-row .ex-how').first().getAttribute('aria-expanded')) === 'true', 'stays open after a re-render');
  await page.locator('.ex-row .ex-how').first().tap(); await settle(100);
  ok((await page.locator('.ex-row .ex-how').first().getAttribute('aria-expanded')) === 'false', 'tap again collapses it');

  console.log('Swap keeps descriptions in step');
  const before = await page.evaluate(() => WT.db.draft.exercises[0].exId);
  await page.locator('.ex-row [data-act="openSwap"]').first().tap();
  await page.locator('[data-act="doSwap"]').first().tap(); await settle();
  const after = await page.evaluate(() => { const it = WT.db.draft.exercises[0]; return { id: it.exId, text: document.querySelector(`.ex-row[data-uid="${it.uid}"] .ex-how`).textContent.trim(), want: WT.exHow(WT.ex(it.exId)) }; });
  ok(after.id !== before && after.text.startsWith(after.want), 'a swapped-in exercise shows its own description');

  console.log('In-progress workout');
  await page.evaluate(() => { WT.db.draft.exercises.forEach((i) => { if (WT.STAGED[i.intensity]) { delete i.stageCount; delete i.stageRest; Object.assign(i, WT.prescribe(WT.ex(i.exId), 'regular')); } }); WT.save(true); });
  await page.tap('.sticky-cta [data-act="startDraft"]'); await page.waitForSelector('.cur');
  const cur = await page.evaluate(() => { const it = WT.currentItem(WT.db.active); const el = document.querySelector('.cur .ex-how'); return { text: el && el.textContent.trim(), want: WT.exHow(WT.ex(it.exId)), clamp: el && el.classList.contains('clamp') }; });
  ok(cur.text && cur.text.startsWith(cur.want) && !cur.clamp, 'the current exercise shows its full description on the workout screen');
  const box = await page.locator('.cur .ex-how').boundingBox();
  const vw = await page.evaluate(() => innerWidth);
  ok(box && box.x >= 0 && box.x + box.width <= vw + 1, `description stays inside the viewport (${box && Math.round(box.width)} / ${vw})`);
  ok(await noOverflow(), 'workout screen fits the phone width');
  await page.locator('.cur').screenshot({ path: `${SHOTS}/how-workout-phone.png` }).catch(() => {});
  const otherUid = await page.evaluate(() => WT.db.active.exercises[2].uid);
  await page.evaluate((u) => document.querySelector(`[data-act="woFocus"][data-uid="${u}"]`).click(), otherUid); await settle();
  const cur2 = await page.evaluate((u) => { const it = WT.db.active.exercises.find((e) => e.uid === u); return { text: document.querySelector('.cur .ex-how').textContent.trim(), want: WT.exHow(WT.ex(it.exId)) }; }, otherUid);
  ok(cur2.text.startsWith(cur2.want), 'switching exercise switches the description');
  // A variation's own instruction follows the description
  const varRes = await page.evaluate(() => {
    const it = WT.currentItem(WT.db.active);
    it.exId = 'pushup'; it.variation = 'knees'; WT.save(true); WT.rerender();
    const m = WT.modOf(WT.ex('pushup'), 'knees');
    return { text: document.querySelector('.cur .ex-how').textContent, name: m.name, cue: m.cue };
  });
  ok(varRes.text.includes(varRes.name) && varRes.text.includes(varRes.cue), 'the chosen variation’s instruction is shown with the description');
  await page.locator('.cur').screenshot({ path: `${SHOTS}/how-workout-variation-phone.png` }).catch(() => {});

  console.log('Saved workout (History)');
  await page.evaluate(() => { const a = WT.db.active; a.exercises.forEach((e) => e.sets.forEach((s) => { s.done = true; s.r = s.r || 8; s.w = s.w || 20; })); WT.save(true); });
  await page.evaluate(() => (document.querySelector('.mtop [data-act="woFinish"]') || document.querySelector('[data-act="woFinish"]')).click()); await settle();
  await page.click('[data-act="woSave"]'); await settle(400);
  await page.evaluate(() => WT.closeSheet && WT.closeSheet(true)); await settle();
  const hist = await page.evaluate(() => {
    const s = WT.db.history[0];
    const shown = [...document.querySelectorAll('.page .ex-how')].map((el) => el.textContent.trim());
    return { url: location.hash, n: s.exercises.length, shown, want: s.exercises.map((e) => WT.exHow(WT.ex(e.exId))) };
  });
  ok(hist.url.startsWith('#/history/') && hist.shown.length === hist.n && hist.want.every((w, i) => hist.shown[i].startsWith(w)), `the saved workout lists each exercise's description (${hist.shown.length}/${hist.n})`);
  ok(await noOverflow(), 'history entry fits the phone width');
  await page.screenshot({ path: `${SHOTS}/how-history-phone.png` }).catch(() => {});

  console.log('Exercise details and demonstration');
  await page.evaluate(() => WT.A.exDetail({ id: 'alt-db-curl' })); await settle();
  const det = await page.locator('.sheet').last().innerText();
  ok(/How to do it/.test(det) && det.includes('Curl one dumbbell up to the shoulder and lower it, then curl the other'), 'detail sheet: “How to do it” with the alternating instruction');
  await page.locator('.sheet').last().screenshot({ path: `${SHOTS}/how-detail-phone.png` }).catch(() => {});
  await page.evaluate(() => WT.closeSheet(true)); await settle();
  await page.evaluate(() => WT.A.openDemo({ id: 'hammer-curl' })); await settle();
  const demo = await page.locator('.sheet').last().innerText();
  ok(demo.includes('palms facing each other (like holding hammers)') && /brachialis/.test(demo), 'demonstration sheet: description plus the extra tip');
  await page.evaluate(() => WT.closeSheet(true)); await settle();

  console.log('Custom exercise');
  await page.evaluate(() => WT.A.exEdit({})); await settle();
  await page.fill('.sheet [data-k="name"]', 'Band Pull-Apart');
  await page.fill('.sheet textarea[data-k="how"]', 'Hold a band at shoulder height with both hands and pull the ends apart until it touches your chest.');
  await page.click('.sheet [data-act="exfSave"]'); await settle();
  const cust = await page.evaluate(() => { const e = WT.exercises.find((x) => x.name === 'Band Pull-Apart'); return e && WT.exHow(e); });
  ok(/pull the ends apart/.test(cust || ''), 'a new custom exercise saves and shows its own description');
  const builtinEdit = await page.evaluate(() => { WT.closeSheet(true); WT.A.exEdit({ id: 'db-curl' }); return document.querySelector('.sheet textarea[data-k="how"]').value === WT.ex('db-curl').how; });
  ok(builtinEdit, 'editing a built-in exercise shows its description in “How to do it”');
  await page.evaluate(() => WT.closeSheet(true));

  console.log('Desktop');
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await require('./serve').serve(desk);
  const dp = await desk.newPage();
  dp.on('pageerror', (e) => errors.push(e.message));
  await dp.goto(URL); await dp.evaluate(() => localStorage.clear());
  await dp.goto(URL + '#/generate'); await dp.waitForTimeout(250);
  await dp.click('[data-act="genType"][data-k="push"]'); await dp.click('[data-act="generate"]'); await dp.waitForSelector('.ex-row .ex-how');
  ok((await dp.locator('.ex-row .ex-how').count()) === (await dp.locator('.ex-row').count()), 'desktop plan rows show descriptions too');
  await dp.locator('.plan-list').first().screenshot({ path: `${SHOTS}/how-plan-desktop.png` }).catch(() => {});
  await desk.close();

  ok(!errors.length, 'no page errors: ' + errors.join(' | '));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
