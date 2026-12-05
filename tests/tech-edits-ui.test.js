/* Technique edits never lose logged data, and stored totals / record badges follow edits to a completed workout.
 *  - Live workout: turning a technique off, changing it and turning it back on for a logged, an unlogged (typed)
 *    and an undone set keeps every mini-set entry; volume counts mini-sets only while the technique uses them.
 *  - Saved (completed) workout: changing an exercise's technique moves the stored volume by exactly that
 *    exercise's difference and recomputes only its record badges; other sessions stay byte-identical.
 *  - Reload, backup → restore and "repeat workout" keep all of it; editing the repeat never touches history.
 * Drives the app's own action handlers (the ones the buttons call).
 * node tests/tech-edits-ui.test.js   (requires playwright; served in-process by tests/serve.js) */
const { chromium, devices } = require('playwright');
const { URL, serve } = require('./serve');
let pass = 0, fail = 0;
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((q) => [q, v[q]])) : v));
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await serve(ctx);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await page.goto(URL);
  await wait(300);
  await ev(() => { localStorage.clear(); WT.resetAll(); WT.db.profile.onboarded = true; WT.db.profile.unit = 'lb'; WT.save(true); });
  await page.reload();
  await wait(300);

  // Earlier history: one plain cable-fly session (so the next one can earn a record badge) and a later, unrelated session
  await ev(() => {
    const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
    const mk = (id, d, exId, sets, extra) => ({ id, type: 'chest', title: 'Chest', startedAt: ago(d), endedAt: ago(d - 0.04), durationSec: 3000, prs: [], totals: { sets: sets.length, volume: sets.reduce((a, s) => a + s[0] * s[1], 0) },
      exercises: [Object.assign({ uid: id + 'e', exId, name: WT.ex(exId).name, intensity: 'regular', targetSets: sets.length, repMin: 8, repMax: 12, sets: sets.map(([w, r]) => ({ w: String(w), r: String(r), done: true })) }, extra || {})] });
    WT.db.history.push(mk('older', 9, 'cable-fly', [[40, 10], [40, 10]]));
    WT.save(true);
  });

  /* ───────── Live workout ───────── */
  console.log('Live workout: disable / change / re-enable');
  const U = await ev(() => {
    const w = { id: 'p', type: 'chest', title: 'Chest', exercises: [Object.assign({ uid: 'x', exId: 'cable-fly', superset: null, slot: { label: 'Chest', m: ['chest'], p: null }, why: [] }, WT.prescribe(WT.ex('cable-fly'), 'regular'), { technique: { id: 'rest-pause', params: { mini: 2, rest: 15 } } })] };
    WT.db.active = WT.sessionFromWorkout(w);
    const it = WT.db.active.exercises[0];
    it.sets.forEach((s) => { s.w = '50'; s.r = '10'; });
    WT.save(true);
    return it.uid;
  });
  await page.goto(URL + '#/workout');
  await wait(300);
  const st = () => ev(() => { const it = WT.db.active.exercises[0]; return { sets: JSON.parse(JSON.stringify(it.sets)), vol: it.sets.reduce((a, s) => a + (s.done ? WT.setVolume(s, it) : 0), 0), shown: [...document.querySelectorAll('.mini-sum')].map((e) => e.textContent.trim()) }; });
  const act = (name, d) => ev(([n, x]) => WT.A[n](x), [name, d]);
  const pick = async (d, k) => { await act('pickTechnique', Object.assign({ ctx: 'active' }, d)); await wait(); await act('techChoose', { k }); await wait(); await ev(() => WT.closeSheet(true)); await wait(); };

  // Log set 1 with two rest-pause mini-sets (4 and 3 reps)
  await ev((uid) => { const s = WT.db.active.exercises[0].sets[0]; s.mini[0].r = '4'; s.mini[1].r = '3'; WT.save(); }, U);
  await act('woCheck', { uid: U, i: '0' });
  await wait();
  let s = await st();
  const MINI = [['4', true], ['3', true]];
  const minisOf = (set) => (set.mini || []).map((m) => [m.r, !!m.done]);
  ok(s.sets[0].done && JSON.stringify(minisOf(s.sets[0])) === JSON.stringify(MINI), 'set 1 logged with mini-sets 4 + 3');
  ok(s.vol === 50 * (10 + 4 + 3), `volume counts the mini-sets (${s.vol})`);

  await act('woSetTech', { uid: U, i: '0' }); // "Skip this set": technique off for the logged set
  s = await st();
  ok(s.sets[0].tech && s.sets[0].tech.id === 'none', 'logged set: technique turned off');
  ok(JSON.stringify(minisOf(s.sets[0])) === JSON.stringify(MINI), 'logged set, technique off: mini-set data kept');
  ok(s.vol === 500, `… and not counted while off (${s.vol})`);

  await pick({ uid: U, i: '0' }, 'slow-neg'); // change the logged set to another technique
  s = await st();
  ok(s.sets[0].tech && s.sets[0].tech.id === 'slow-neg' && JSON.stringify(minisOf(s.sets[0])) === JSON.stringify(MINI), 'logged set changed to slow negatives: mini-set data kept');
  ok(s.vol === 500, 'slow negatives has no mini-sets: not counted');

  await pick({ uid: U, i: '0' }, 'inherit'); // back to the exercise's rest-pause
  s = await st();
  ok(!s.sets[0].tech && JSON.stringify(minisOf(s.sets[0])) === JSON.stringify(MINI), 're-enabled: the same mini-sets are back');
  ok(s.vol === 850, `… and counted again (${s.vol})`);

  // Unlogged set with typed mini reps: off → on keeps them
  await ev(() => { const s2 = WT.db.active.exercises[0].sets[1]; s2.mini[0].r = '5'; s2.mini[1].r = '2'; WT.save(); });
  await act('woSetTech', { uid: U, i: '1' });
  await act('woSetTech', { uid: U, i: '1' });
  s = await st();
  ok(s.sets[1].mini && s.sets[1].mini.map((m) => m.r).join() === '5,2', 'unlogged set: typed mini reps survive technique off → on');

  // Logged set undone, technique off, then on: the logged mini-sets survive
  await act('woUndoSet', { uid: U, i: '0' });
  await act('woSetTech', { uid: U, i: '0' });
  s = await st();
  ok(!s.sets[0].done && s.sets[0].mini && s.sets[0].mini.map((m) => m.r).join() === '4,3', 'undone set, technique off: the logged mini-sets are kept');
  await act('woSetTech', { uid: U, i: '0' });
  await act('woCheck', { uid: U, i: '0' });
  s = await st();
  ok(s.sets[0].done && JSON.stringify(minisOf(s.sets[0])) === JSON.stringify(MINI), 'technique on again and re-logged: 4 + 3 as before');

  // Item-level change mid-workout: the logged set keeps rest-pause (pinned) and its mini-sets still count
  await pick({ uid: U }, 'slow-neg');
  s = await st();
  ok(s.sets[0].tech && s.sets[0].tech.id === 'rest-pause' && s.vol === 850, 'exercise switched to slow negatives: the logged rest-pause set keeps its technique and its counted mini-sets');
  await pick({ uid: U }, 'rest-pause');
  s = await st();
  ok(!s.sets[0].tech && s.vol === 850, 'switched back: the pin is cleared, nothing lost');

  // Finish: set 2 logged too; set 3 logged with technique off (its typed rows are never logged)
  await act('woCheck', { uid: U, i: '1' });
  await act('woSetTech', { uid: U, i: '2' });
  await act('woCheck', { uid: U, i: '2' });
  s = await st();
  const liveVol = s.vol;
  ok(liveVol === 50 * 10 * 3 + 50 * (4 + 3) + 50 * (5 + 2), `live volume: three sets + the mini-sets of sets 1 and 2 (${liveVol})`);
  await act('woFinish', {});
  await wait();
  await act('woSave', {});
  await wait(300);
  const sid = await ev(() => WT.db.history[WT.db.history.length - 1].id);
  const saved = await ev((id) => JSON.parse(JSON.stringify(WT.db.history.find((x) => x.id === id))), sid);
  ok(saved.totals.volume === liveVol, `saved volume = the volume shown while logging (${saved.totals.volume})`);
  ok(saved.prs.some((p) => p.exId === 'cable-fly' && p.kind === 'Heaviest weight'), 'record badge: heaviest weight (50 after 40)');
  const hm = await ev(() => { const h = WT.exerciseHistory('cable-fly'); const e = h[h.length - 1]; return { total: e.metrics.totalReps, best: e.metrics.bestReps, minis: e.sets.map((x) => (x.mini || []).length) }; });
  ok(hm.total === 30 + 7 + 7 && hm.best === 10 && hm.minis.join() === '2,2,0', 'history entry: mini-sets in total reps only, never best reps');

  /* ───────── Saved (completed) workout ───────── */
  console.log('Saved workout: edits update stored totals and badges');
  await ev(() => {
    const t = new Date(Date.now() + 60e3).toISOString();
    WT.db.history.push({ id: 'later', type: 'back', title: 'Back', startedAt: t, endedAt: t, durationSec: 1000, prs: [{ exId: 'cable-fly', kind: 'Heaviest weight', value: 'x' }], totals: { sets: 1, volume: 600 },
      exercises: [{ uid: 'le', exId: 'cable-fly', name: 'Cable fly', intensity: 'regular', targetSets: 1, repMin: 8, repMax: 12, sets: [{ w: '60', r: '10', done: true }] }] });
    WT.save(true);
  });
  const others = () => ev((id) => JSON.stringify(WT.db.history.filter((x) => x.id !== id)), sid);
  const othersBefore = await others();
  const histPick = async (k, i) => { await act('pickTechnique', Object.assign({ ctx: 'hist:' + sid, uid: saved.exercises[0].uid }, i != null ? { i: String(i) } : {})); await wait(); await act('techChoose', { k }); await wait(); await ev(() => WT.closeSheet(true)); await wait(); };
  const cur = () => ev((id) => JSON.parse(JSON.stringify(WT.db.history.find((x) => x.id === id))), sid);
  await page.goto(URL + '#/history/' + sid);
  await wait(300);

  await histPick('slow-neg');
  let c = await cur();
  ok(c.exercises[0].technique.id === 'slow-neg', 'saved workout: exercise corrected to slow negatives');
  ok(JSON.stringify(c.exercises[0].sets.map(minisOf)) === JSON.stringify(saved.exercises[0].sets.map(minisOf)), 'every logged mini-set is still stored');
  ok(c.totals.volume === saved.totals.volume - 50 * 14 && c.totals.sets === saved.totals.sets, `stored volume drops by the mini-sets no longer counted (${c.totals.volume})`);
  ok(c.prs.some((p) => p.kind === 'Heaviest weight'), 'record badge unchanged (the main sets did not change)');
  ok((await page.locator('.mini-sum').count()) === 0, 'History no longer shows mini-sets for this exercise');

  await histPick('partial');
  c = await cur();
  ok(c.prs.some((p) => p.kind === 'Heaviest weight'), 'changed to partial reps: badge kept — set 3 was logged without the technique (full range)');
  ok(c.totals.volume === saved.totals.volume - 50 * 14, 'volume of the main sets unchanged');
  await histPick('inherit', 2); // set 3 follows the exercise too: now every set is partial
  c = await cur();
  ok(!c.prs.some((p) => p.exId === 'cable-fly'), 'every set partial: the weight badge is withdrawn (partials never set records)');
  await histPick('', 2); // set 3 back to "without technique", as logged
  c = await cur();
  ok(c.prs.some((p) => p.kind === 'Heaviest weight') && c.exercises[0].sets[2].tech && c.exercises[0].sets[2].tech.id === 'none', 'set 3 back to normal reps: badge returns');

  await histPick('rest-pause');
  c = await cur();
  ok(c.totals.volume === saved.totals.volume, `back to rest-pause: stored volume restored (${c.totals.volume})`);
  ok(JSON.stringify(c.prs) === JSON.stringify(saved.prs), 'record badges restored exactly');
  ok(canon(c.exercises[0].sets) === canon(saved.exercises[0].sets), 'sets identical to when saved (every value; key order aside)');
  ok((await others()) === othersBefore, 'every other session (earlier and later) byte-identical throughout');

  // Leave it edited (slow negatives) for the persistence checks
  await histPick('slow-neg');
  const edited = await cur();
  await page.reload();
  await wait(300);
  ok(JSON.stringify(await cur()) === JSON.stringify(edited), 'reload: the edited session is unchanged');
  const restored = await ev(() => { const txt = WT.exportData(); WT.resetAll(); WT.importData(txt, 'replace'); return JSON.stringify(WT.db.history); });
  ok(restored === (await ev(() => JSON.stringify(WT.db.history))) && JSON.stringify(await cur()) === JSON.stringify(edited), 'backup → restore: history identical, mini-sets kept');
  const statVol = await ev(() => { const st = WT.stats(); return st.totalVolume; });
  ok(statVol === 800 + 600 + edited.totals.volume, `all-time volume agrees with the stored session totals (${statVol})`);

  /* ───────── Repeat workout ───────── */
  console.log('Repeat: editing the copy never touches history');
  const histBefore = await ev(() => JSON.stringify(WT.db.history));
  await act('histRepeat', { id: sid });
  await wait(200);
  await ev(() => WT.closeSheet(true));
  const draft = await ev(() => (WT.db.draft ? { uid: WT.db.draft.exercises[0].uid, t: WT.db.draft.exercises[0].technique } : null));
  if (draft) {
    ok(draft.t && draft.t.id === 'slow-neg', 'the repeat starts from the saved technique');
    await act('pickTechnique', { ctx: 'draft', uid: draft.uid });
    await wait();
    await act('techChoose', { k: '' });
    await ev(() => WT.closeSheet(true));
    ok(!(await ev(() => WT.db.draft.exercises[0].technique)), 'technique removed from the repeat');
  } else {
    const a = await ev(() => WT.db.active && { uid: WT.db.active.exercises[0].uid });
    ok(!!a, 'the repeat opened as a workout');
    await act('pickTechnique', { ctx: 'active', uid: a.uid });
    await wait();
    await act('techChoose', { k: '' });
    await ev(() => WT.closeSheet(true));
  }
  ok((await ev(() => JSON.stringify(WT.db.history))) === histBefore, 'completed history byte-identical after editing the repeat');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
