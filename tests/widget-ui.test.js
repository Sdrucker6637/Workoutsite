/* Home Screen widget in the app (iPhone 13): Settings row and setup sheet, "Update widget" after saving a workout,
 * the optional automatic update, Home's and Food's out-of-date rows, today's protein — and that what Forge sends is
 * exactly what the Scriptable script accepts. Forge's own data (wt.data.v1) is never touched by any of it.
 * Run: node tests/run-browser.js widget-ui */
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const URL = process.env.URL || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/tmp/shots';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] }); await require('./serve').serve(ctx);
  const page = await ctx.newPage();
  const errors = [], sent = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_UNKNOWN_URL_SCHEME/.test(m.text()) && errors.push(m.text()));
  page.on('request', (r) => r.url().startsWith('scriptable:') && sent.push(r.url()));
  const settle = (ms = 350) => page.waitForTimeout(ms);
  const store = () => page.evaluate(() => localStorage.getItem('wt.data.v1'));
  const wstate = () => page.evaluate(() => JSON.parse(localStorage.getItem('forge.widget.v1') || 'null'));
  const lastSent = async () => { for (let i = 0; i < 20 && !sent.length; i++) await settle(100); return sent[sent.length - 1]; };

  await page.goto(URL); await page.evaluate(() => localStorage.clear());
  await page.goto(URL + '#/dashboard'); await settle();

  console.log('Before setup: nothing changes for people who don’t use it');
  ok((await page.locator('.widget-stale').count()) === 0, 'Home: no widget row');
  await page.goto(URL + '#/settings'); await settle();
  const row = page.locator('#widget [data-act="widgetSetup"]');
  ok((await row.count()) === 1 && /Not set up/.test(await row.innerText()), 'Settings: “Home Screen widget — Not set up”');
  ok((await page.locator('#widget [data-act="widgetSend"]').count()) === 0, 'no “Update now” before setup');

  console.log('\nSetup sheet');
  await row.click(); await settle(500);
  ok((await page.locator('.sheet .wstep').count()) === 4, 'four steps');
  ok(/Forge Widget/.test(await page.locator('.sheet').innerText()), 'names the script exactly');
  await page.screenshot({ path: path.join(SHOTS, 'widget-setup.png') });
  const scriptLink = await page.locator('.sheet a[href="widget/forge-widget.js"]').count();
  ok(scriptLink === 1, '“View the script” links to the served script');
  ok((await page.locator('.sheet a[href="docs/WIDGET.html"]').count()) === 1 && (await page.locator('.sheet a[href$=".md"]').count()) === 0, '“Full guide” links to the rendered docs/WIDGET.html');
  const res = await page.evaluate(async () => { const r = await fetch('widget/forge-widget.js'); return { ok: r.ok, start: (await r.text()).slice(0, 40) }; });
  ok(res.ok && res.start.startsWith('// Variables used by Scriptable.'), 'script is served with Scriptable’s header first');

  console.log('\nFirst update');
  const before = await store();
  await page.click('.sheet [data-act="widgetSend"]');
  const url1 = await lastSent();
  ok(url1 && url1.startsWith('scriptable:///run/Forge%20Widget?summary='), 'opens scriptable:///run/Forge%20Widget?summary=…');
  ok((await store()) === before, 'wt.data.v1 unchanged');
  const st1 = await wstate();
  ok(st1 && st1.setup === true && st1.auto === false && st1.sentAt, 'own state saved under forge.widget.v1');
  // The Scriptable script, loaded into this page with the stand-in, accepts exactly what was sent
  await page.addScriptTag({ path: path.join(__dirname, '..', 'widget', 'scriptable-shim.js') });
  await page.addScriptTag({ path: path.join(__dirname, '..', 'widget', 'forge-widget.js') });
  const acc = await page.evaluate((u) => { const v = ForgeWidget.validate(ForgeWidget.decode(new URL(u.replace('scriptable:', 'https:')).searchParams.get('summary'))); return { ok: v.ok, state: v.ok && ForgeWidget.model(v, Date.now()).state }; }, url1);
  ok(acc.ok && acc.state === 'empty', 'widget accepts it: Forge has no workouts → “empty”, not “missing”');
  await page.goto(URL + '#/settings'); await settle();
  const sentRow = await page.locator('#widget [data-act="widgetSetup"]').innerText();
  ok(/Last sent today at \d/.test(sentRow) && !/Up to date/.test(sentRow), 'Settings: “Last sent today at …”, never “Up to date”: ' + sentRow.replace(/\s+/g, ' '));
  ok((await page.locator('#widget [data-act="widgetSetup"] .sdot.ok').count()) === 0, 'neutral dot: a send isn’t shown as confirmed');
  ok((await page.locator('#widget [data-act="widgetSend"]').count()) === 1, '“Update widget now” appears');

  console.log('\nAfter a workout: “Update widget” on the saved sheet');
  const startWorkout = () => page.evaluate(() => {
    WT.ui.gen = WT.defaultSettings('push');
    const w = WT.generate(WT.ui.gen);
    WT.db.active = WT.sessionFromWorkout(w);
    WT.db.active.startedAt = new Date(Date.now() - 40 * 60e3).toISOString();
    WT.db.active.exercises.slice(0, 2).forEach((e) => e.sets.forEach((s) => Object.assign(s, { w: s.w || '30', r: s.r || '10', done: true })));
    WT.save(true);
  });
  await startWorkout();
  await page.goto(URL + '#/workout'); await settle();
  await page.locator('[data-act="woFinish"]').first().click(); await settle();
  const n0 = sent.length;
  await page.click('[data-act="woSave"]'); await settle(500);
  ok(sent.length === n0, 'auto is off → nothing opens by itself');
  const upd = page.locator('.sheet [data-act="widgetSendClose"]');
  ok((await upd.count()) === 1, '“Workout saved” offers Update widget');
  await page.screenshot({ path: path.join(SHOTS, 'widget-saved.png') });
  await upd.click();
  const url2 = await lastSent();
  ok(sent.length === n0 + 1, 'tapping it sends the summary');
  const s2 = await page.evaluate((u) => ForgeWidget.decode(new URL(u.replace('scriptable:', 'https:')).searchParams.get('summary')), url2);
  ok(s2.count === 1 && s2.last && s2.sessions.length === 1, 'the new summary includes the workout just saved');

  console.log('\nHome: out-of-date row');
  await page.goto(URL + '#/dashboard'); await settle();
  ok((await page.locator('.widget-stale').count()) === 0, 'just updated → no row');
  await page.evaluate(() => { const s = JSON.parse(JSON.stringify(WT.db.history[0])); s.id = 'copy1'; s.startedAt = new Date(Date.now() - 3 * 864e5).toISOString(); s.endedAt = s.startedAt; WT.db.history.push(s); WT.save(true); WT.rerender(); });
  await settle();
  const stale = page.locator('.widget-stale');
  ok((await stale.count()) === 1 && /out of date/.test(await stale.innerText()), 'a change in Forge → “Home Screen widget is out of date”');
  await page.screenshot({ path: path.join(SHOTS, 'widget-home-stale.png') });
  const n1 = sent.length;
  await stale.click(); await settle(600);
  ok(sent.length === n1 + 1 && (await page.locator('.widget-stale').count()) === 0, 'tap → update sent, row gone');

  console.log('\nOptional automatic update after each workout');
  await page.goto(URL + '#/settings'); await settle();
  await page.locator('#widget [data-act="widgetAuto"]').click(); await settle();
  ok((await wstate()).auto === true, 'toggle turns auto on');
  await startWorkout();
  await page.goto(URL + '#/workout'); await settle();
  await page.locator('[data-act="woFinish"]').first().click(); await settle();
  const n2 = sent.length;
  await page.click('[data-act="woSave"]'); await lastSent(); await settle(300);
  ok(sent.length === n2 + 1, 'saving a workout sends the summary by itself');
  ok((await page.locator('.sheet [data-act="widgetSendClose"]').count()) === 0, 'no extra button when auto is on');
  const s3 = await page.evaluate((u) => ForgeWidget.decode(new URL(u.replace('scriptable:', 'https:')).searchParams.get('summary')), sent[sent.length - 1]);
  ok(s3.count === 3 && s3.active === null, 'sent after the save: 3 workouts, none in progress');

  console.log('\nA widget failure never blocks the “Workout saved” sheet');
  await page.evaluate(() => WT.closeSheet(true)); await settle(); // the previous step's “Workout saved” sheet
  await startWorkout();
  await page.evaluate(() => { WT.widget._summary = WT.widget.summary; WT.widget.summary = () => { throw new Error('boom'); }; });
  await page.goto(URL + '#/workout'); await settle();
  await page.locator('[data-act="woFinish"]').first().click(); await settle();
  const n3 = sent.length, h3 = await page.evaluate(() => WT.db.history.length);
  await page.click('[data-act="woSave"]'); await settle(500);
  ok(/Workout saved/.test(await page.locator('.sheet').innerText()), 'summary throws during the automatic update → “Workout saved” still opens');
  ok((await page.evaluate(() => WT.db.history.length)) === h3 + 1 && (await page.evaluate(() => WT.db.active)) === null, 'the workout is saved');
  ok(sent.length === n3, 'nothing half-sent');
  ok(JSON.parse((await page.evaluate(() => localStorage.getItem('forge.widget.v1')))).sig !== (await page.evaluate(() => WT.widget.signature())), 'Forge records no send, so it shows as out of date');
  await page.evaluate(() => { WT.widget.summary = WT.widget._summary; delete WT.widget._summary; WT.closeSheet(true); });


  console.log('\nFood: protein in the summary, and a quiet out-of-date row (never opens Scriptable by itself)');
  const decode = (u) => page.evaluate((x) => ForgeWidget.decode(new URL(x.replace('scriptable:', 'https:')).searchParams.get('summary')), u);
  const foodP = () => page.evaluate(() => { const b = document.querySelector('.mac.p .mv b'); return b ? +b.textContent : null; });
  await page.goto(URL + '#/food'); await page.waitForSelector('#foodInput'); await settle();
  let frow = page.locator('.widget-stale');
  ok((await frow.count()) === 1 && /doesn’t update by itself/.test(await frow.innerText()), 'Food (today) shows the row while the widget is behind, saying it needs a manual update');
  let nf = sent.length;
  await frow.click(); await lastSent(); await settle(400);
  let sf = await decode(sent[sent.length - 1]);
  ok(sent.length === nf + 1 && sf.protein && sf.protein.n === 0 && sf.protein.day === (await page.evaluate(() => WT.nut.dayKey())), 'tap → sent; nothing logged yet → protein n = 0 for today');
  ok((await page.evaluate((x) => ForgeWidget.model(ForgeWidget.validate(x), Date.now()).protein.state, sf)) === 'empty', 'widget: “Nothing logged today”');
  ok((await page.locator('.widget-stale').count()) === 0, 'row gone once sent');
  nf = sent.length;
  await page.fill('#foodInput', '3 eggs'); await settle(250);
  await page.tap('#foodAddBtn'); await settle(500);
  ok(sent.length === nf && (await page.evaluate(() => location.hash)) === '#/food', 'logging food opens nothing and stays on Food');
  frow = page.locator('.widget-stale');
  ok((await frow.count()) === 1, 'after logging → the row appears');
  const below = await page.evaluate(() => { const r = document.querySelector('.widget-stale'), log = document.getElementById('foodLog'); return !!(log.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING) && [...document.querySelectorAll('.page > *')].indexOf(r) > [...document.querySelectorAll('.page > *')].indexOf(log) + 2; });
  ok(below, 'the row sits below the diary entries, so it never moves the food input');
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await frow.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'widget-food-row.png') });
  await page.fill('#foodInput', 'large iced protein latte with almond milk'); await settle(250);
  await page.tap('#foodAddBtn'); await settle(500);
  if (await page.locator('.sheet [data-act="rvLog"]').count()) { await page.tap('.sheet [data-act="rvLog"]'); await settle(400); }
  const est = await page.evaluate(() => WT.nut.entriesFor(WT.nut.dayKey()).map((e) => e.conf));
  ok(est.length === 2 && est.includes('estimated'), 'a rough café-drink estimate logged alongside: ' + est.join(', '));
  ok(sent.length === nf, 'still nothing opened');
  await page.locator('.widget-stale').click(); await lastSent(); await settle(400);
  sf = await decode(sent[sent.length - 1]);
  const shown = await foodP();
  ok(sf.protein.n === 2 && sf.protein.g === shown, `summary protein = the Food screen’s total (${sf.protein.g} g = ${shown} g)`);
  ok(sf.protein.target === (await page.evaluate(() => WT.nut.targets().p)), 'target = Food’s target (' + sf.protein.target + ' g)');
  const wm = await page.evaluate((x) => ForgeWidget.model(ForgeWidget.validate(x), Date.now()).protein, sf);
  ok(wm.main === shown + ' of ' + sf.protein.target + ' g', 'widget draws ' + wm.main + ' · ' + wm.right);
  // a past day: no row there, and its food doesn't make today's widget stale
  const yday = await page.evaluate(() => WT.nut.addDays(WT.nut.dayKey(), -1));
  await page.goto(URL + '#/food/' + yday); await page.waitForSelector('#foodInput'); await settle();
  await page.fill('#foodInput', '2 chicken breasts'); await settle(250);
  await page.tap('#foodAddBtn'); await settle(500);
  ok((await page.locator('.widget-stale').count()) === 0, 'logging on yesterday: no row there');
  await page.goto(URL + '#/food'); await settle();
  ok((await page.locator('.widget-stale').count()) === 0, '…and today is still up to date');
  await page.evaluate(() => { const e = WT.nut.entriesFor(WT.nut.dayKey())[0]; WT.nut.deleteEntry(e.id); WT.rerender(); }); await settle();
  ok((await page.locator('.widget-stale').count()) === 1, 'deleting today’s entry → row appears');
  await page.goto(URL + '#/dashboard'); await settle();
  ok((await page.locator('.widget-stale').count()) === 1, 'Home shows it too');

  console.log('\nForge’s data and reset');
  const db = await page.evaluate(() => JSON.parse(localStorage.getItem('wt.data.v1')));
  ok(!JSON.stringify(db).includes('forge.widget') && db.version === 8, 'nothing widget-related inside wt.data.v1 (still version 8)');
  ok((await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)), 'no horizontal overflow');
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));

  console.log(`\n${pass} checks passed, ${fail} failed`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
