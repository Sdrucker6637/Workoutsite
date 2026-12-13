/* Generator balance: direct trap work, randomized session demand, flat/incline vs decline pressing, and direct
 * arm work in full-body sessions. Statistical checks use generous bounds (hundreds of draws) so they don't flake.
 * Run: node tests/generator-balance.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./clock').freezeAt(20, 0);
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
WT.load();
WT.save = () => {};
const DAY = 864e5, NOW = Date.now();
const exOf = (i) => WT.ex(i.exId);
const gen = (type, extra) => WT.generate(Object.assign(WT.defaultSettings(type), extra || {}));
const directTraps = (w) => w.exercises.filter((i) => WT.trainsDirectly(exOf(i), 'traps')).length;
const hasArm = (w, m) => w.exercises.some((i) => exOf(i).primary === m);

/** Complete a generated plan as a finished session ending at time t (every planned set done). */
function complete(w, t) {
  const s = WT.sessionFromWorkout(w);
  s.startedAt = new Date(t - 3600e3).toISOString();
  s.endedAt = new Date(t).toISOString();
  s.durationSec = 3600;
  s.exercises.forEach((e) => (e.sets = Array.from({ length: e.targetSets }, () => ({ w: '20', r: '10', done: true }))));
  WT.db.history.push(s);
  return s;
}
/** Train `types` in turn on `days` of each week for `weeks` weeks, ending today. Returns the generated plans. */
function rolling(types, weeks, days, extra) {
  WT.db.history = [];
  const out = [];
  for (let wk = 0; wk < weeks; wk++)
    for (const d of days) {
      const t = NOW - (weeks * 7 - wk * 7 - d) * DAY;
      Date.now = () => t;
      const w = gen(types[out.length % types.length], extra);
      complete(w, t);
      out.push(w);
    }
  Date.now = () => NOW;
  return out;
}

/* ═════════ 1. Traps ═════════ */
section('Traps: library and classification');
{
  ['db-shrug', 'cable-shrug', 'bb-shrug', 'incline-db-shrug'].forEach((id) => ok(WT.ex(id) && WT.ex(id).primary === 'traps' && WT.ex(id).pattern === 'shrug', `${id} is a direct trap exercise`));
  ['farmers-carry', 'db-upright-row', 'cable-upright-row'].forEach((id) => {
    const e = WT.ex(id);
    ok(e.primary !== 'traps' && WT.trainsDirectly(e, 'traps'), `${id}: traps trained directly though another muscle is listed first`);
  });
  ['db-lateral-raise', 'face-pull', 'suitcase-carry', 'db-row'].forEach((id) => ok(!WT.trainsDirectly(WT.ex(id), 'traps'), `${id}: traps only a helper (not direct work)`));
  ok(WT.ex('db-lateral-raise').secondary.includes('traps'), 'secondary trap involvement is still recorded for weekly volume');
  ok(WT.ex('incline-db-shrug').how && WT.ex('bb-shrug').how, 'new shrugs have how-to descriptions');
}

section('Traps: distribution and volume');
{
  WT.db.history = [];
  const N = 200;
  const per = {};
  for (const t of ['full', 'upper', 'push', 'pull', 'shoulders', 'back']) {
    let n = 0, twice = 0;
    for (let k = 0; k < N; k++) {
      const w = gen(t);
      const d = directTraps(w);
      n += d > 0;
      if (d > 1) twice++;
      if (t === 'push') w.exercises.forEach((i) => ok(['chest', 'front-delts', 'side-delts', 'triceps'].includes(exOf(i).primary), 'push stays push muscles: ' + i.exId));
      if (t === 'shoulders' || t === 'back') w.exercises.forEach((i) => ok(i.exId !== 'farmers-carry', `${t}: no grip carry on a ${t} day`));
      if (['full', 'upper', 'push', 'pull'].includes(t)) ok(d <= 1, `${t}: at most one direct trap exercise in a multi-area session (${d})`);
    }
    per[t] = n / N;
    if (['full', 'upper', 'push', 'pull'].includes(t)) ok(twice === 0, `${t}: never two direct trap exercises`);
  }
  console.log('  sessions with direct trap work (fresh profile):', JSON.stringify(per));
  ok(per.pull >= 0.5, `pull days usually include direct trap work (${per.pull})`);
  ok(per.full >= 0.1 && per.full <= 0.7, `full-body days sometimes include it, not always (${per.full})`);
  ok(per.shoulders >= 0.5, `shoulder days include trap work (${per.shoulders})`);

  // Over a real schedule: about one direct trap exercise a week, never in every session
  let sessions = 0, withTraps = 0, maxGapDays = 0, gaps = 0, gapSum = 0;
  for (let r = 0; r < 6; r++) {
    const plans = rolling(['full'], 6, [0, 2, 4]);
    let last = null;
    plans.forEach((w, k) => {
      sessions++;
      const t = Math.floor(k / 3) * 7 + [0, 2, 4][k % 3];
      if (directTraps(w)) {
        withTraps++;
        if (last != null) { maxGapDays = Math.max(maxGapDays, t - last); gaps++; gapSum += t - last; }
        last = t;
      }
    });
  }
  console.log(`  full body 3×/week: ${withTraps}/${sessions} sessions with direct trap work; average gap ${(gapSum / gaps).toFixed(1)} days, longest ${maxGapDays}`);
  ok(withTraps / sessions >= 0.2 && withTraps / sessions <= 0.6, `full body 3×/week: direct trap work in some sessions, not all (${withTraps}/${sessions})`);
  // Due after 5 days without it; a full session can still crowd it out once, so the worst case is about two weeks
  ok(gapSum / gaps <= 7 && maxGapDays <= 14, `full body: direct trap work comes back about weekly (average ${(gapSum / gaps).toFixed(1)}, longest ${maxGapDays} days)`);

  // Already plenty of direct trap work this week → the trap slot steps back
  WT.db.history = [];
  const t0 = NOW - 1 * DAY;
  const s = WT.sessionFromWorkout({ type: 'pull', title: 'Pull', exercises: [Object.assign({ exId: 'db-shrug' }, WT.prescribe(WT.ex('db-shrug'), 'regular')), Object.assign({ exId: 'farmers-carry' }, WT.prescribe(WT.ex('farmers-carry'), 'regular'))] });
  s.startedAt = new Date(t0 - 3600e3).toISOString(); s.endedAt = new Date(t0).toISOString();
  s.exercises.forEach((e) => (e.sets = [0, 1, 2].map(() => ({ w: '40', r: '12', done: true }))));
  WT.db.history.push(s);
  ok(WT.directWork().traps.sets === 6, 'direct trap sets this week count shrugs and carries (' + WT.directWork().traps.sets + ')');
  let again = 0;
  for (let k = 0; k < 150; k++) again += directTraps(gen('full')) > 0;
  ok(again / 150 < 0.2, `full body right after a trap session rarely adds more (${again}/150)`);
  WT.db.history = [];

  // Bodyweight only: no trap exercise exists, and the plan doesn't report a shortfall because of it
  let shortNote = 0;
  for (const t of ['full', 'upper', 'push', 'shoulders']) for (let k = 0; k < 40; k++) shortNote += gen(t, { equipment: ['bw'] }).notes.some((n) => /^Only \d/.test(n));
  ok(shortNote === 0, `bodyweight-only plans don't report missing exercises because of trap / arm slots (${shortNote})`);
}

/* ═════════ 2. Session demand: Random ═════════ */
section('Session demand: Random');
{
  WT.db.history = [];
  ok(JSON.stringify(WT.LOADS) === '["light","normal","hard"]', 'three manual levels');
  // Manual levels behave as before: kept as chosen, never marked random
  for (const load of WT.LOADS) {
    const w = gen('full', { load });
    ok(w.settings.load === load && !w.settings.loadChoice, `manual ${load} stays ${load}`);
    ok(!w.notes.some((n) => /Random/.test(n)), `manual ${load}: no random note`);
  }
  const seen = {};
  for (let k = 0; k < 300; k++) {
    const w = gen('full', { load: 'random' });
    ok(WT.LOADS.includes(w.settings.load) && w.settings.loadChoice === 'random', 'random resolves to one of the three levels');
    seen[w.settings.load] = (seen[w.settings.load] || 0) + 1;
    ok(/^Random session demand — (Lighter|Standard|Demanding) session/.test(w.notes[0]), 'the drawn level is the first plan note: ' + w.notes[0]);
    ok({ light: /Lighter/, normal: /Standard/, hard: /Demanding/ }[w.settings.load].test(w.notes[0]), 'note names the drawn level');
  }
  console.log('  300 random draws:', JSON.stringify(seen));
  WT.LOADS.forEach((l) => ok(seen[l] >= 60, `${l} is drawn regularly (${seen[l]})`));
  // The drawn level really drives the session: same budgets / odds as choosing it by hand
  const stat = (w) => ({ ex: w.exercises.length, sets: w.exercises.reduce((a, i) => a + i.sets, 0) });
  const byLevel = { light: [], normal: [], hard: [] };
  for (let k = 0; k < 450; k++) {
    const w = gen('full', { load: 'random' });
    byLevel[w.settings.load].push(stat(w));
  }
  const avg = (a, k) => a.reduce((x, y) => x + y[k], 0) / a.length;
  console.log('  random → sets:', Object.entries(byLevel).map(([l, a]) => `${l} ${avg(a, 'sets').toFixed(1)}`).join(', '));
  ok(avg(byLevel.light, 'sets') < avg(byLevel.normal, 'sets') - 3 && avg(byLevel.normal, 'sets') < avg(byLevel.hard, 'sets'), 'drawn lighter < standard < demanding in total sets');
  ok(avg(byLevel.light, 'ex') < avg(byLevel.normal, 'ex'), 'drawn lighter has fewer exercises');
  const manualLight = Array.from({ length: 150 }, () => stat(gen('full', { load: 'light' })));
  ok(Math.abs(avg(manualLight, 'sets') - avg(byLevel.light, 'sets')) < 1.5, `drawn lighter ≈ manual lighter (${avg(byLevel.light, 'sets').toFixed(1)} vs ${avg(manualLight, 'sets').toFixed(1)} sets)`);
  // Deterministic draw with an injected random source
  ok(gen('full', { load: 'random', rnd: () => 0.01 }).settings.load === 'light' && gen('full', { load: 'random', rnd: () => 0.99 }).settings.load === 'hard', 'draw uses the settings random source');
  // Regeneration (as the Generate screen does it: the stored plan's settings, "random" restored) draws again
  let d = gen('full', { load: 'random' });
  const draws = new Set([d.settings.load]);
  for (let k = 0; k < 30; k++) {
    d = WT.generate(Object.assign({}, d.settings, d.settings.loadChoice === 'random' ? { load: 'random' } : {}));
    ok(d.settings.loadChoice === 'random', 'regenerated plan is still random');
    draws.add(d.settings.load);
  }
  ok(draws.size >= 2, 'regenerating can land on a different level: ' + [...draws].join(', '));
  // Cardio has no session-demand control; a random choice there changes nothing visible
  const c = gen('cardio', { load: 'random' });
  ok(!c.notes.some((n) => /Random session demand/.test(n)), 'cardio: no session-demand note');
}

/* ═════════ 3. Bench angles ═════════ */
section('Pressing: flat / incline vs decline');
{
  WT.db.history = [];
  const all = ['bb', 'bench', 'db', 'cable', 'bw', 'dip', 'machine'];
  const isDecline = (e) => e.pattern === 'decline-push' || e.pattern === 'dip';
  for (const eq of [null, all]) {
    for (const t of ['full', 'upper']) {
      let main = 0, mainDecline = 0, anyLower = 0;
      for (let k = 0; k < 200; k++) {
        const w = gen(t, eq ? { equipment: eq } : {});
        const m = w.exercises.find((i) => i.slot && i.slot.label === 'Chest press');
        if (m) { main++; mainDecline += isDecline(exOf(m)); }
        anyLower += w.exercises.some((i) => exOf(i).primary === 'chest' && (isDecline(exOf(i)) || exOf(i).tags.includes('lower-chest')));
      }
      const lbl = `${t}${eq ? ' (barbell, dip station)' : ''}`;
      ok(main >= 190, `${lbl}: has its main chest press (${main}/200)`);
      ok(mainDecline === 0, `${lbl}: the main press is always flat or incline, never decline / dips (${mainDecline})`);
      if (t === 'full') ok(anyLower >= 30, `${lbl}: decline / lower-chest work still appears as an accessory (${anyLower}/200)`);
    }
  }
  // Push and chest days keep a dedicated decline (lower-chest) slot next to the flat press
  for (const t of ['push', 'chest']) {
    let flatFirst = 0, decl = 0;
    for (let k = 0; k < 150; k++) {
      const w = gen(t, { equipment: all });
      const m = w.exercises.find((i) => i.slot && i.slot.label === 'Chest press');
      flatFirst += !!m && exOf(m).pattern === 'h-push';
      decl += w.exercises.some((i) => i.slot && i.slot.label === 'Lower-chest press' && isDecline(exOf(i)));
      const v = w.exercises.find((i) => i.slot && i.slot.label === 'Press variation');
      if (v) ok(!isDecline(exOf(v)), `${t}: the press variation slot is flat / incline, not decline (${v.exId})`);
    }
    ok(flatFirst === 150, `${t}: main press is a flat press (${flatFirst}/150)`);
    ok(decl >= 75, `${t}: decline-focused work still generated in its own slot (${decl}/150)`);
  }
  // Flat / incline selection doesn't depend on decline exercises being available
  const P = WT.db.profile;
  const saved = P.excluded.slice();
  P.excluded = saved.concat(WT.exercises.filter((e) => e.primary === 'chest' && isDecline(e)).map((e) => e.id));
  let ok1 = 0;
  for (let k = 0; k < 60; k++) {
    const m = gen('full').exercises.find((i) => i.slot && i.slot.label === 'Chest press');
    ok1 += !!m && ['h-push', 'incline-push'].includes(exOf(m).pattern);
  }
  ok(ok1 === 60, `with every decline exercise excluded, full body still gets a flat / incline press (${ok1}/60)`);
  P.excluded = saved;
}

/* ═════════ 4. Arms in full-body sessions ═════════ */
section('Arms in full-body sessions');
{
  WT.db.history = [];
  // Rotation picks the arm with less direct work, then the one trained directly longest ago
  ok(WT.armRotation({ biceps: { sets: 6, last: 1 }, triceps: { sets: 0, last: null } }) === 'triceps', 'fewer direct sets → that arm first');
  ok(WT.armRotation({ biceps: { sets: 3, last: 5 }, triceps: { sets: 3, last: 9 } }) === 'biceps', 'tie → the one trained longest ago');
  for (const [label, extra, minAny] of [['60 min', {}, 0.8], ['45 min', { duration: 45 }, 0.55], ['45 min, arms not prioritized', { duration: 45, prioritize: ['chest', 'abs'] }, 0.45]]) {
    let n = 0, bi = 0, tri = 0, any = 0, maxRun = 0, both = 0, alternated = 0, pairs = 0, noCompound = 0;
    for (let r = 0; r < 6; r++) {
      const plans = rolling(['full'], 6, [0, 2, 4], extra);
      let run = 0, prev = null;
      plans.forEach((w) => {
        n++;
        const b = hasArm(w, 'biceps'), t = hasArm(w, 'triceps');
        bi += b; tri += t; any += b || t; both += b && t;
        run = b || t ? 0 : run + 1;
        maxRun = Math.max(maxRun, run);
        // single-arm sessions after a single-arm session switch arms
        const only = b && !t ? 'biceps' : t && !b ? 'triceps' : null;
        if (only && prev) { pairs++; alternated += only !== prev; }
        if (b || t) prev = only || prev;
        const groups = w.exercises.map((i) => WT.MUSCLES[exOf(i).primary].group);
        if (!(groups.includes('legs') && groups.includes('chest') && groups.includes('back'))) noCompound++;
      });
    }
    console.log(`  ${label}: biceps ${Math.round((bi / n) * 100)}% · triceps ${Math.round((tri / n) * 100)}% · any arm ${Math.round((any / n) * 100)}% · both ${Math.round((both / n) * 100)}% · longest run without arms ${maxRun} · alternated ${alternated}/${pairs} · main lift set aside ${noCompound}/${n}`);
    ok(maxRun <= 1, `${label}: never two full-body sessions in a row without direct arm work (${maxRun})`);
    ok(any / n >= minAny, `${label}: direct arm work in most sessions (${any}/${n})`);
    ok(any < n || label === '60 min', `${label}: not forced into every session (${any}/${n})`);
    ok(bi / n >= 0.2 && tri / n >= 0.2 && Math.abs(bi - tri) / n < 0.2, `${label}: biceps and triceps get similar attention (${bi} / ${tri})`);
    ok(pairs === 0 || alternated / pairs >= 0.7, `${label}: single-arm sessions alternate biceps and triceps (${alternated}/${pairs})`);
    // A main lift may still step aside while its muscles recover or already have the week's volume (the existing
    // full-body balance rule: ~2% of sessions on average, up to ~7% in an unlucky run, before and after this change) — arms never push one out otherwise.
    ok(noCompound / n <= 0.08, `${label}: squat, press and pull stay in nearly every session (${noCompound}/${n} set aside for recovery)`);
  }
  // Short sessions keep the compounds first: at 30 minutes the three main lifts always stay
  let kept = 0;
  WT.db.history = [];
  for (let k = 0; k < 100; k++) {
    const g = gen('full', { duration: 30 }).exercises.map((i) => WT.MUSCLES[exOf(i).primary].group);
    kept += g.includes('legs') && g.includes('chest') && g.includes('back');
  }
  ok(kept === 100, `30-minute full body keeps squat, press and pull (${kept}/100)`);
  // Plenty of direct arm work this week (an arms day yesterday) → full body isn't made to add more
  WT.db.history = [];
  const t0 = NOW - DAY;
  const arms = WT.sessionFromWorkout({ type: 'arms', title: 'Arms', exercises: ['db-curl', 'hammer-curl', 'cable-pushdown', 'db-overhead-ext'].map((id) => Object.assign({ exId: id }, WT.prescribe(WT.ex(id), 'regular'))) });
  arms.startedAt = new Date(t0 - 3600e3).toISOString(); arms.endedAt = new Date(t0).toISOString();
  arms.exercises.forEach((e) => (e.sets = [0, 1, 2].map(() => ({ w: '20', r: '10', done: true }))));
  WT.db.history.push(arms);
  const dw = WT.directWork();
  ok(dw.biceps.sets === 6 && dw.triceps.sets === 6, `direct arm sets counted (${dw.biceps.sets} / ${dw.triceps.sets})`);
  let armsAfter = 0, noteOk = 0;
  for (let k = 0; k < 100; k++) {
    const w = gen('full', { duration: 45 });
    const a = hasArm(w, 'biceps') || hasArm(w, 'triceps');
    armsAfter += a;
    if (!a) noteOk += w.notes.some((x) => /already have their direct sets this week/.test(x));
  }
  ok(armsAfter < 60, `after an arms day, full body adds direct arm work less often (${armsAfter}/100)`);
  ok(noteOk === 100 - armsAfter, 'a plan without arm work says why');
  WT.db.history = [];
  // Explanations
  const w = gen('full');
  const armIn = ['biceps', 'triceps'].filter((m) => hasArm(w, m));
  if (armIn.length === 1) ok(w.notes.some((x) => x.includes(`Direct ${armIn[0]} work today`)), 'plan says which arm is trained today');
  w.exercises.filter((i) => i.slot && i.slot.direct).forEach((i) => ok(WT.trainsDirectly(exOf(i), i.slot.direct), `direct slot ${i.slot.label} holds direct work (${i.exId})`));
}

/* ═════════ 5. Weekly direct volume and recovery ═════════ */
section('Weekly direct volume and recovery');
{
  ok(WT.DIRECT_MIN.traps === 6 && WT.DIRECT_MIN.biceps === 6 && WT.DIRECT_MIN.triceps === 6, 'weekly direct floor: 6 sets (about two exercises) for traps, biceps and triceps');
  // An arm trained directly in the last ~2 days steps aside, even with fewer sets this week
  ok(WT.armRotation({ biceps: { sets: 3, last: NOW - DAY }, triceps: { sets: 6, last: NOW - 4 * DAY } }, null, NOW) === 'triceps', 'arm trained yesterday waits; the other goes first');
  ok(WT.armRotation({ biceps: { sets: 3, last: NOW - 3 * DAY }, triceps: { sets: 6, last: NOW - 4 * DAY } }, null, NOW) === 'biceps', 'both rested → fewer sets first');

  // Weekly direct sets over a real schedule, and no direct work for the same muscle on consecutive days
  const weekly = (types, days, extra) => {
    const tot = { traps: 0, biceps: 0, triceps: 0 }, b2b = { traps: 0, biceps: 0, triceps: 0 };
    const R = 4, WK = 4;
    for (let r = 0; r < R; r++) {
      const plans = rolling(types, WK, days, extra);
      const lastDay = {};
      plans.forEach((w, k) => {
        const day = Math.floor(k / days.length) * 7 + days[k % days.length];
        Object.keys(tot).forEach((m) => {
          const n = w.exercises.filter((i) => WT.trainsDirectly(exOf(i), m)).reduce((a, i) => a + i.sets, 0);
          if (!n) return;
          tot[m] += n;
          if (lastDay[m] === day - 1) b2b[m]++;
          lastDay[m] = day;
        });
      });
    }
    Object.keys(tot).forEach((m) => (tot[m] /= R * WK));
    return { tot, b2b };
  };
  const f3 = weekly(['full'], [0, 2, 4]);
  console.log('  full body 3×/week, 60 min, direct sets/week:', JSON.stringify(f3.tot));
  ok(f3.tot.traps >= 3.5, `full body 3×/week: traps get two exercises most weeks (${f3.tot.traps.toFixed(1)} sets/week)`);
  ok(f3.tot.biceps >= 3 && f3.tot.triceps >= 3 && Math.abs(f3.tot.biceps - f3.tot.triceps) <= 1.5, `full body 3×/week: biceps and triceps balanced (${f3.tot.biceps.toFixed(1)} / ${f3.tot.triceps.toFixed(1)})`);
  ok(f3.tot.traps <= 10 && f3.tot.biceps <= 10 && f3.tot.triceps <= 10, 'full body 3×/week: direct work stays a top-up, not a specialization block');
  const f4 = weekly(['full'], [0, 1, 3, 5]);
  console.log('  full body 4×/week (Mon/Tue/Thu/Sat) — same muscle trained directly on consecutive days:', JSON.stringify(f4.b2b));
  ok(f4.b2b.biceps + f4.b2b.triceps <= 4, `full body 4×/week: an arm trained directly yesterday rarely gets direct work again (${f4.b2b.biceps + f4.b2b.triceps} in 64 sessions)`);
  ok(f4.b2b.traps <= 2, `full body 4×/week: no direct trap work on consecutive days (${f4.b2b.traps})`);

  // Upper-body arm slots are direct slots like full body's
  WT.db.history = [];
  for (let k = 0; k < 40; k++)
    gen('upper').exercises.filter((i) => i.slot && ['biceps', 'triceps'].includes(i.slot.direct)).forEach((i) => ok(exOf(i).primary === i.slot.direct, `upper ${i.slot.direct} slot holds a ${i.slot.direct} exercise (${i.exId})`));

  // Overdue safety net: no direct work for over a week → one short (2-set) exercise squeezed into a short session
  WT.db.history = [];
  const legs = WT.sessionFromWorkout({ type: 'lower', title: 'Lower', exercises: ['goblet-squat'].filter((id) => WT.ex(id)).map((id) => Object.assign({ exId: id }, WT.prescribe(WT.ex(id), 'regular'))) });
  const t1 = NOW - 2 * DAY;
  legs.startedAt = new Date(t1 - 3600e3).toISOString(); legs.endedAt = new Date(t1).toISOString();
  legs.exercises.forEach((e) => (e.sets = [0, 1, 2].map(() => ({ w: '20', r: '10', done: true }))));
  WT.db.history.push(legs);
  let maxDirect = 0, shortOk = 0, shortN = 0;
  for (let k = 0; k < 60; k++) {
    const w = gen('upper', { duration: 30 });
    const d = w.exercises.filter((i) => i.slot && i.slot.direct);
    maxDirect = Math.max(maxDirect, d.length);
    w.exercises.filter((i) => i.slot && i.slot.short && !i.superset).forEach((i) => { shortN++; shortOk += i.sets <= 2; });
  }
  ok(shortOk === shortN, `an overdue exercise squeezed into a short session is capped at 2 sets unless a superset partner sets the count (${shortOk}/${shortN})`);
  ok(maxDirect <= 2, `a 30-minute upper session with everything overdue adds at most two direct exercises (${maxDirect})`);
  // 45 minutes: overdue traps (and only traps) may be squeezed in, as 2 straight sets, after the main lifts and
  // within the session's time
  const upperMain = (w) => { const g = w.exercises.map((i) => WT.MUSCLES[exOf(i).primary].group); return g.includes('chest') && g.includes('back'); };
  let sq45 = 0, sqTraps = 0, sqSets = 0, sqTime = 0, sqMain = 0, sqSolo = 0;
  for (let k = 0; k < 80; k++) {
    const w = gen('upper', { duration: 45 });
    const s = w.exercises.filter((i) => i.slot && i.slot.short);
    if (!s.length) continue;
    sq45++;
    sqTraps += s.every((i) => WT.trainsDirectly(exOf(i), 'traps'));
    sqSets += s.every((i) => i.sets === 2);
    sqSolo += s.every((i) => !i.superset);
    sqTime += WT.estimateMinutes(w.exercises) <= 48;
    sqMain += upperMain(w);
  }
  console.log(`  45-minute upper day with traps a week overdue: trap exercise squeezed in ${sq45}/80`);
  ok(sq45 >= 40, `45-minute upper day: overdue traps usually get in (${sq45}/80)`);
  ok(sqTraps === sq45, `45-minute squeeze is for the traps only (${sqTraps}/${sq45})`);
  ok(sqSets === sq45 && sqSolo === sq45, `45-minute squeeze: one 2-set exercise, not padded by a superset (${sqSets}, ${sqSolo} / ${sq45})`);
  ok(sqTime === sq45, `45-minute squeeze never runs the session more than 3 minutes over (${sqTime}/${sq45})`);
  ok(sqMain === sq45, `45-minute squeeze keeps the horizontal press and pull (${sqMain}/${sq45})`);
  // Traps trained directly yesterday → nothing squeezed in (recovery spacing), even with arms a week overdue
  const shr = WT.sessionFromWorkout({ type: 'pull', title: 'Pull', exercises: [Object.assign({ exId: 'db-shrug' }, WT.prescribe(WT.ex('db-shrug'), 'regular'))] });
  shr.startedAt = new Date(NOW - DAY - 3600e3).toISOString(); shr.endedAt = new Date(NOW - DAY).toISOString();
  shr.exercises.forEach((e) => (e.sets = [0, 1, 2].map(() => ({ w: '40', r: '12', done: true }))));
  WT.db.history.push(shr);
  let sqAfter = 0, trapAfter = 0;
  for (let k = 0; k < 60; k++) {
    const w = gen('upper', { duration: 45 });
    sqAfter += w.exercises.some((i) => i.slot && i.slot.short);
    trapAfter += directTraps(w) > 0;
  }
  ok(sqAfter === 0 && trapAfter === 0, `45 minutes after a trap day: nothing squeezed in, no direct trap work (${sqAfter}, ${trapAfter})`);
  WT.db.history = WT.db.history.filter((x) => x !== shr);
  let long3 = 0;
  for (let k = 0; k < 60; k++) long3 += gen('full').exercises.filter((i) => i.slot && i.slot.short).length;
  ok(long3 === 0, `60-minute sessions never squeeze in extra short slots (${long3})`);
  WT.db.history = [];
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
