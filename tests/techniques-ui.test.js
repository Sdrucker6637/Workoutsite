/* Techniques in the app: plan picker, logging slow negatives, rest-pause and mechanical-drop mini-sets, per-set
 * override, supersets, persistence, History display and editing, and the Settings switch.
 * node tests/techniques-ui.test.js   (requires playwright; served in-process by tests/serve.js) */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const db = () => page.evaluate(() => JSON.parse(JSON.stringify(WT.db)));
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const draftItem = async (exId) => (await db()).draft.exercises.find((e) => e.exId === exId);
  const actItem = async (exId) => (await db()).active.exercises.find((e) => e.exId === exId);
  const closeSheets = async () => { await page.evaluate(() => WT.closeSheet(true)); await wait(); };
  const focus = async (exId) => { const it = await actItem(exId); await page.tap(`[data-act="woFocus"][data-uid="${it.uid}"]`); await wait(); return it.uid; };
  const clearTimer = () => page.evaluate(() => { WT.db.active.timer = null; WT.renderTimer(); });

  await page.goto(URL);
  await wait(300);
  await page.evaluate(() => { localStorage.clear(); WT.resetAll(); });
  await page.reload();
  await wait(300);

  /* ───────── Settings: frequency switch ───────── */
  console.log('Settings');
  await page.goto(URL + '#/settings');
  await wait(300);
  ok((await page.locator('#techFreq .seg button.on').innerText()).trim() === 'Sometimes', 'Settings → Intensity shows "Advanced techniques", default Sometimes');
  await page.tap('#techFreq [data-v="off"]');
  await wait();
  ok((await db()).profile.techniqueFreq === 'off', 'can be turned off');
  const offGen = await page.evaluate(() => { let n = 0; for (let k = 0; k < 40; k++) n += WT.generate({ type: 'arms' }).exercises.filter((e) => e.technique).length; return n; });
  ok(offGen === 0, 'off: generated workouts get no techniques');
  await page.tap('#techFreq [data-v="some"]');
  await wait();

  /* ───────── Plan: manual selection ───────── */
  console.log('Plan');
  await page.evaluate(() => {
    const mk = (exId, int, extra) => Object.assign({ uid: 'p-' + exId, exId, slot: { label: 'x', m: [WT.ex(exId).primary], p: null }, slotIndex: 0, why: [], locked: false }, WT.prescribe(WT.ex(exId), int), extra || {});
    WT.db.profile.techniqueFreq = 'off';
    WT.db.draft = { id: 'd1', type: 'arms', title: 'Arms', createdAt: new Date().toISOString(), settings: WT.defaultSettings('arms'), notes: [], generated: true,
      exercises: [mk('db-curl', 'regular', { superset: 'A' }), mk('db-overhead-ext', 'regular', { superset: 'A' }), mk('cable-curl', 'burnout'), mk('db-lateral-raise', 'regular'), mk('pushup', 'regular', { variation: 'eccentric' })] };
    WT.db.draft.estimatedMin = WT.estimateMinutes(WT.db.draft.exercises);
    WT.save(true);
  });
  await page.goto(URL + '#/generate');
  await wait(300);
  const est0 = (await db()).draft.estimatedMin;
  await page.tap('[data-act="planMenu"][data-uid="p-db-curl"]');
  await wait(300);
  ok((await page.locator('.sheet [data-act="pickTechnique"]').innerText()).includes('None'), 'plan menu has a Technique row (None)');
  await page.tap('.sheet [data-act="pickTechnique"]');
  await wait(300);
  const rows = await page.locator('.sheet [data-act="techChoose"] .ti').allInnerTexts();
  ok(['None', 'Slow negatives', 'Pause reps', 'Tempo reps', 'Partial reps', 'Rest-pause', 'Mechanical drop set'].every((n) => rows.some((r) => r.includes(n))), 'picker lists None + six techniques');
  ok(await page.locator('.sheet [data-act="techDrop"]').count() === 1, 'picker offers Drop set (as a set type)');
  await page.tap('.sheet [data-act="techChoose"][data-k="slow-neg"]');
  await wait(250);
  ok((await draftItem('db-curl')).technique.id === 'slow-neg', 'choosing Slow negatives sets the item technique');
  ok((await page.locator('.sheet .callout').innerText()).includes('Lower each rep over 4 s'), 'execution cue shown with default 4 s');
  await page.tap('.sheet [data-act="techParam"][data-k="ecc"][data-d="1"]');
  await wait(200);
  ok((await draftItem('db-curl')).technique.params.ecc === 5, 'parameter adjustable in the picker (4 → 5 s)');
  await closeSheets();
  ok((await page.locator('[data-uid="p-db-curl"] .tech-tag').innerText()).includes('Slow negatives · 5 s down'), 'plan row shows a technique tag');
  ok((await db()).draft.estimatedMin >= est0, 'time estimate accounts for the technique');
  const d0 = await draftItem('db-curl');
  ok(d0.repMin === 8 && d0.repMax === 12 && d0.intensity === 'regular', 'set type and rep range unchanged');
  // rest-pause on the burnout cable curl, via the tag-less menu
  await page.tap('[data-act="planMenu"][data-uid="p-cable-curl"]');
  await wait(300);
  await page.tap('.sheet [data-act="pickTechnique"]');
  await wait(300);
  ok(await page.locator('.sheet [data-act="techChoose"][data-k="slow-neg"]').isDisabled(), 'slow negatives not offered with burnout sets');
  await page.tap('.sheet [data-act="techChoose"][data-k="rest-pause"]');
  await wait(250);
  ok((await draftItem('cable-curl')).technique.id === 'rest-pause', 'Burnout + rest-pause');
  await closeSheets();
  // mechanical drop on lateral raises
  await page.tap('[data-act="planMenu"][data-uid="p-db-lateral-raise"]');
  await wait(300);
  await page.tap('.sheet [data-act="pickTechnique"]');
  await wait(300);
  await page.tap('.sheet [data-act="techChoose"][data-k="mech-drop"]');
  await wait(250);
  let lat = await draftItem('db-lateral-raise');
  ok(lat.technique.id === 'mech-drop' && lat.technique.params.seq.join('|') === 'Straight-arm raise|Bent-arm raise|Upright row', 'mechanical drop gets the exercise’s variant sequence');
  ok(await page.locator('.sheet [data-in="techSeq"]').count() === 3, 'sequence editable in the picker');
  await page.fill('.sheet [data-in="techSeq"][data-n="2"]', 'Partial raise');
  await page.locator('.sheet [data-in="techSeq"][data-n="2"]').dispatchEvent('change');
  await wait(200);
  ok((await draftItem('db-lateral-raise')).technique.params.seq[2] === 'Partial raise', 'variant renamed');
  await closeSheets();
  // a variation that already is slow negatives does not get the duplicate
  await page.tap('[data-act="planMenu"][data-uid="p-pushup"]');
  await wait(300);
  await page.tap('.sheet [data-act="pickTechnique"]');
  await wait(300);
  ok(await page.locator('.sheet [data-act="techChoose"][data-k="slow-neg"]').isDisabled(), 'push-up with the "Slow negatives" variation: slow-neg technique disabled');
  ok((await page.locator('.sheet [data-act="techChoose"][data-k="slow-neg"]').innerText()).includes('variation already'), '…with the reason');
  await closeSheets();
  // switching the curl to Drop set from its intensity removes the technique (no technique on a drop set)
  await page.evaluate(() => { const it = WT.db.draft.exercises.find((e) => e.exId === 'db-overhead-ext'); it.technique = { id: 'pause', params: { pause: 2, at: 'bottom' } }; WT.save(true); WT.rerender(); });
  await page.tap('[data-act="pickIntensity"][data-uid="p-db-overhead-ext"]');
  await wait(300);
  await page.tap('.sheet [data-act="setIntensity"][data-k="drop"]');
  await wait(300);
  let oh = await draftItem('db-overhead-ext');
  ok(oh.intensity === 'drop' && !('technique' in oh), 'set type → drop set removes the technique');
  await page.tap('[data-act="pickIntensity"][data-uid="p-db-overhead-ext"]');
  await wait(300);
  await page.tap('.sheet [data-act="setIntensity"][data-k="regular"]');
  await wait(300);

  /* ───────── Workout: logging ───────── */
  console.log('Logging');
  await page.tap('[data-act="startDraft"]');
  await wait(400);
  let a = await db();
  ok(a.active && a.active.exercises.find((e) => e.exId === 'db-curl').technique.params.ecc === 5, 'technique carried into the workout');
  let uid = await focus('db-curl');
  await clearTimer();
  ok((await page.locator('.cur .tech-tag').first().innerText()).includes('Slow negatives · 5 s down'), 'active exercise shows the technique tag');
  ok((await page.locator('.cur .tech-cue').innerText()).includes('Lower each rep over 5 s'), 'set editor shows the execution cue');
  ok(await page.locator('.cur .minis').count() === 0, 'no mini-set rows for slow negatives');
  await page.fill('.cur [data-in="setVal"][data-f="w"]', '25');
  await page.fill('.cur [data-in="setVal"][data-f="r"]', '10');
  await page.tap(`[data-act="woCheck"][data-uid="${uid}"]`); // one tap, as before
  await wait();
  let cu = await actItem('db-curl');
  ok(cu.sets[0].done && cu.sets[0].w === '25' && !('tech' in cu.sets[0]) && !('mini' in cu.sets[0]), 'slow-neg set logged with one tap; plain set shape');
  a = await db();
  ok(a.active.focus === a.active.exercises.find((e) => e.exId === 'db-overhead-ext').uid, 'superset still alternates to the partner');
  // per-set override on set 2
  uid = await focus('db-curl');
  await page.tap('.cur [data-act="woSetTech"]');
  await wait();
  cu = await actItem('db-curl');
  ok(JSON.stringify(cu.sets[1].tech) === '{"id":"none"}', '"Skip this set" stores { id: none } on that set only');
  ok((await page.locator('.cur .tech-cue.off').innerText()).includes('Not on this set'), 'editor says the set is without the technique');
  await page.fill('.cur [data-in="setVal"][data-f="r"]', '11');
  await page.tap(`[data-act="woCheck"][data-uid="${uid}"]`);
  await wait();
  await focus('db-curl');
  ok((await page.locator('.cur .set-line').nth(1).innerText()).includes('no technique'), 'set line marks the override');

  // rest-pause
  console.log('Rest-pause');
  uid = await focus('cable-curl');
  await clearTimer();
  ok(await page.locator('.cur .minis.rest-pause .mini-row').count() === 2, 'two compact mini-set rows');
  ok((await page.locator('.cur .mini-head').innerText()).includes('15 s between'), 'mini-set rest shown');
  await page.tap('.cur [data-act="woMiniRest"]');
  await wait();
  ok(await page.evaluate(() => WT.db.active.timer && WT.db.active.timer.label === 'Rest-pause' && WT.db.active.timer.total === 15), 'mini-set rest timer (15 s)');
  await clearTimer();
  await page.fill('.cur [data-in="setVal"][data-f="w"]', '30');
  await page.fill('.cur [data-in="setVal"][data-f="r"]', '15');
  await page.fill('.cur [data-in="miniVal"][data-m="0"]', '5');
  await page.tap('.cur [data-act="miniAdj"][data-m="1"][data-d="1"]');
  await wait();
  const shown1 = +(await page.locator('.cur [data-in="miniVal"][data-m="1"]').inputValue());
  await page.tap(`[data-act="woCheck"][data-uid="${uid}"]`);
  await wait();
  let rp = await actItem('cable-curl');
  ok(rp.sets[0].done && rp.sets[0].mini.length === 2 && rp.sets[0].mini[0].r === '5' && rp.sets[0].mini[0].done && +rp.sets[0].mini[1].r === shown1, 'main set + mini-sets logged together');
  ok(await page.evaluate(() => WT.db.active.timer && WT.db.active.timer.label === 'Rest'), 'normal rest after the whole set');
  uid = await focus('cable-curl');
  ok((await page.locator('.cur .set-line').first().innerText()).includes(`+ 5 + ${shown1}`), 'set line shows the mini-sets');
  ok(+(await page.locator('.cur [data-in="miniVal"][data-m="0"]').inputValue()) === 5, 'next set suggests the same mini-set reps');
  // set a mini to 0 = not done
  await page.fill('.cur [data-in="setVal"][data-f="r"]', '13');
  await page.fill('.cur [data-in="miniVal"][data-m="1"]', '0');
  await page.tap(`[data-act="woCheck"][data-uid="${uid}"]`);
  await wait();
  rp = await actItem('cable-curl');
  ok(rp.sets[1].mini[1].done === false, 'a mini-set at 0 is not done');

  // mechanical drop
  console.log('Mechanical drop');
  uid = await focus('db-lateral-raise');
  await clearTimer();
  const labels = await page.locator('.cur .mini-row .ml').allInnerTexts();
  ok(labels.join('|') === 'Bent-arm raise|Partial raise', 'mini rows labelled with the later variants');
  ok((await page.locator('.cur .mini-head').innerText()).includes('Start: Straight-arm raise'), 'first variant named');
  await page.fill('.cur [data-in="setVal"][data-f="w"]', '15');
  await page.fill('.cur [data-in="setVal"][data-f="r"]', '10');
  await page.tap(`[data-act="woCheck"][data-uid="${uid}"]`); // minis take their shown values
  await wait();
  lat = await actItem('db-lateral-raise');
  ok(lat.sets[0].done && lat.sets[0].mini.every((m) => m.done && +m.r > 0 && m.label), 'one tap logs the main set and every variant');

  // change the technique mid-workout: logged sets keep what they were done with
  console.log('Change mid-workout');
  uid = await focus('db-curl');
  await page.tap(`.cur [data-act="woMenu"]`);
  await wait(300);
  await page.tap('.sheet [data-act="pickTechnique"]');
  await wait(300);
  await page.tap('.sheet [data-act="techChoose"][data-k="pause"]');
  await wait(250);
  await closeSheets();
  cu = await actItem('db-curl');
  ok(cu.technique.id === 'pause', 'exercise technique changed from the active-workout menu');
  ok(cu.sets[0].tech && cu.sets[0].tech.id === 'slow-neg' && cu.sets[0].tech.params.ecc === 5, 'logged set 1 keeps slow negatives');
  ok(cu.sets[1].tech && cu.sets[1].tech.id === 'none', 'logged set 2 keeps "without"');
  ok(!('tech' in cu.sets[2]), 'unlogged set follows the new technique');
  // per-set change via "Change"
  await page.tap('.cur .tech-cue [data-act="pickTechnique"]');
  await wait(300);
  ok((await page.locator('.sheet .over').innerText()).includes('Set 3'), 'per-set picker');
  await page.tap('.sheet [data-act="techChoose"][data-k="tempo"]');
  await wait(250);
  await closeSheets();
  cu = await actItem('db-curl');
  ok(cu.sets[2].tech && cu.sets[2].tech.id === 'tempo', 'set 3 uses tempo reps');
  await page.fill('.cur [data-in="setVal"][data-f="r"]', '9');
  await page.tap(`[data-act="woCheck"][data-uid="${uid}"]`);
  await wait();

  /* ───────── Persistence ───────── */
  console.log('Persistence');
  const beforeReload = JSON.stringify((await db()).active.exercises.map((e) => [e.technique || null, e.sets]));
  await page.evaluate(() => WT.save(true));
  await page.reload();
  await wait(400);
  ok(JSON.stringify((await db()).active.exercises.map((e) => [e.technique || null, e.sets])) === beforeReload, 'techniques, overrides and mini-sets survive a reload');
  ok((await page.locator('.cur .tech-tag').count()) >= 0 && errors.length === 0, 'renders after reload without errors');

  /* ───────── Finish → History ───────── */
  console.log('History');
  await page.evaluate(() => WT.A.woFinish());
  await wait(300);
  await page.tap('.sheet [data-act="woSave"]');
  await wait(500);
  const h = (await db()).history.slice(-1)[0];
  const hc = h.exercises.find((e) => e.exId === 'db-curl');
  const hr = h.exercises.find((e) => e.exId === 'cable-curl');
  ok(hc.technique.id === 'pause' && hc.sets.length === 3 && hc.sets[0].tech.id === 'slow-neg' && hc.sets[2].tech.id === 'tempo', 'history keeps item + per-set techniques');
  ok(hr.sets[0].mini.length === 2 && hr.sets[1].mini.length === 1, 'history keeps only performed mini-sets');
  await closeSheets();
  ok(page.url().includes('#/history/'), 'on the History detail');
  const detail = await page.locator('.page').innerText();
  ok(detail.includes('Rest-pause · +2 × 15 s') && detail.includes('Mechanical drop set') && detail.includes('Pause reps'), 'History detail shows technique tags');
  ok(detail.includes(`+ 5 + ${shown1}`), 'History detail shows rest-pause mini-sets');
  ok(detail.includes('Bent-arm raise ×') && detail.includes('no technique') && detail.includes('Slow negatives · 5 s down'), 'mech-drop variants and per-set overrides shown');

  /* ───────── Edit in History ───────── */
  console.log('Edit history');
  await page.tap(`[data-act="histMenu"]`);
  await wait(300);
  await page.tap('.sheet [data-act="histTech"]');
  await wait(300);
  await page.tap(`.sheet [data-act="pickTechnique"][data-uid="${hr.uid}"]`);
  await wait(300);
  await page.tap('.sheet [data-act="techChoose"][data-k="partial"]');
  await wait(250);
  await closeSheets();
  const h2 = (await db()).history.slice(-1)[0].exercises.find((e) => e.exId === 'cable-curl');
  ok(h2.technique.id === 'partial' && h2.sets[0].mini.length === 2 && h2.sets[0].w === '30', 'technique corrected in a saved workout; logged sets untouched');
  ok((await page.locator('.page').innerText()).includes('Partial reps · lengthened'), 'detail updates');
  // tag in the detail is a shortcut to the same picker
  await page.tap(`.page .tech-tag[data-uid="${hr.uid}"]`);
  await wait(300);
  await page.tap('.sheet [data-act="techChoose"][data-k=""]');
  await wait(250);
  ok(!('technique' in (await db()).history.slice(-1)[0].exercises.find((e) => e.exId === 'cable-curl')), 'technique removed from a saved workout');
  // repeat carries item-level techniques
  await page.tap('[data-act="histRepeat"]');
  await wait(400);
  const rep = (await db()).active;
  ok(rep && rep.exercises.find((e) => e.exId === 'db-curl').technique.id === 'pause' && rep.exercises.find((e) => e.exId === 'db-lateral-raise').sets[0].mini.length === 2, 'repeat workout: techniques and fresh mini rows');
  ok(rep.exercises.every((e) => e.sets.every((s) => !('tech' in s))), 'repeat: per-set overrides not carried');

  /* ───────── Generator in the app ───────── */
  console.log('Generator');
  const gen = await page.evaluate(() => { WT.db.profile.techniqueFreq = 'more'; let n = 0, w = 0; for (let k = 0; k < 60; k++) { const g = WT.generate({ type: 'upper' }); const t = g.exercises.filter((e) => e.technique).length; n += t; w += t ? 1 : 0; } return { n, w }; });
  ok(gen.w > 10, `"Often" adds techniques to some generated workouts (${gen.w}/60)`);

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
