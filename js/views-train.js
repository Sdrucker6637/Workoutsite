/* Views: Home, Generate, Train (active workout) + shared sheets. */
(function () {
  const WT = globalThis.WT;
  const I = WT.icon, esc = WT.esc, H = WT.h, A = WT.A, V = WT.V;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  WT.plural = plural;
  const toggleIn = (arr, k) => (arr.includes(k) ? arr.filter((x) => x !== k) : arr.concat(k));
  const doneSets = (s) => s.exercises.reduce((a, e) => a + (e.skipped ? 0 : e.sets.filter((x) => x.done).length), 0);
  const totalSets = (s) => s.exercises.reduce((a, e) => a + (e.skipped ? 0 : e.sets.length), 0);

  /** What weight to show next to an exercise in a plan — from history, never invented. */
  WT.suggestedLoad = function (exId, item) {
    const ex = WT.ex(exId);
    const tt = WT.trackType(ex);
    const u = WT.db.profile.unit;
    if (tt === 'cardio' || tt === 'time') return '';
    const rec = WT.recommend(exId, { repMin: item.repMin, repMax: item.repMax, sets: item.sets || item.targetSets, intensity: item.intensity, stages: item.stageCount, variation: item.variation || null, technique: item.technique || null });
    if (rec && rec.stages) {
      const ws = rec.stages.map((x) => x.w).filter((w) => w > 0);
      return ws.length ? `${ws.map((w) => WT.fmtNum(w)).join(' → ')} ${u}` : '';
    }
    // An estimate from another set type is marked as one (~), never shown as if it were a logged weight.
    if (rec && rec.weight != null && rec.weight > 0) return `${rec.estimate ? '~' : ''}${WT.fmtNum(rec.weight)} ${u}`;
    if (tt === 'reps') return rec && rec.addLoad ? `+${rec.addLoad} ${u}` : 'Bodyweight';
    return '';
  };

  /** The data behind Home's recommendation: each reason, then what it was based on (measured vs estimated). */
  function whyList(sugg) {
    const items = (sugg.reasons || []).filter(Boolean);
    if (!items.length && !sugg.basis) return '';
    return `<details class="why sugg-why mt8" ${H.keepOpen('suggWhy')}><summary>${I('chevR', 13)}Why this recommendation</summary>
      ${items.length ? `<ul class="why-list">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${sugg.basis ? `<p class="footnote t3 mt8">${esc(sugg.basis)}</p>` : ''}</details>`;
  }

  /* ═════════════════════ HOME ═════════════════════ */
  V.dashboard = function () {
    const p = WT.db.profile;
    const st = WT.stats();
    const ss = WT.sessions();
    const active = WT.db.active;
    const now = new Date();
    const week = st.weeks[st.weeks.length - 1];
    const runs = runsThisWeek();
    const sugg = WT.suggestNext();
    const h = now.getHours();
    const greet = `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}${p.name ? ', ' + esc(p.name) : ''}`;

    // Focal action
    const runBtn = (cls) => `<button class="btn ${cls || 'btn-secondary'} btn-lg" data-act="runRecord">${I('cardio', 18)}Record a run</button>`;
    let hero;
    if (active)
      hero = `<div class="panel hero">
          <div class="kicker">In progress</div>
          <h2>${esc(active.title)}</h2>
          <p class="tnum">${doneSets(active)} of ${totalSets(active)} sets · <span id="dashClock">${WT.fmtClock((Date.now() - new Date(active.startedAt)) / 1000)}</span></p>
          <div class="actions"><a class="btn btn-primary btn-lg" href="#/workout">Resume workout</a>${runBtn('btn-plain')}</div></div>`;
    else if (sugg.kind === 'run')
      hero = `<div class="panel hero">
          <div class="kicker">Up next</div>
          <h2>Run day</h2>
          <p>${esc(sugg.reason)}</p>
          ${whyList(sugg)}
          <div class="actions">${runBtn('btn-primary')}
            <button class="btn btn-secondary btn-lg" data-act="quickGen" data-k="cardio">${I('sparkles', 18)}Generate cardio</button>
            <a class="btn btn-plain" href="#/generate">Choose another type</a>
          </div></div>`;
    else if (sugg.kind === 'recovery')
      hero = `<div class="panel hero">
          <div class="kicker">Up next</div>
          <h2>Recovery</h2>
          <p>${esc(sugg.reason)}</p>
          ${whyList(sugg)}
          <div class="actions">${runBtn()}
            <button class="btn btn-plain" data-act="quickGen" data-k="${sugg.type}">Generate ${esc(WT.typeName(sugg.type))} anyway</button>
          </div></div>`;
    else
      hero = `<div class="panel hero">
          <div class="kicker">Up next${sugg.load === 'light' ? ' · lighter session' : sugg.load === 'hard' ? ' · demanding session' : ''}</div>
          <h2>${WT.typeName(sugg.type)}</h2>
          <p>${esc(sugg.reason)}</p>
          ${whyList(sugg)}
          <div class="actions">
            <button class="btn btn-primary btn-lg" data-act="quickGen" data-k="${sugg.type}">${I('sparkles', 18)}Generate workout</button>
            ${runBtn()}
            <a class="btn btn-plain" href="#/generate">Choose another type</a>
          </div></div>`;

    // Week
    const start = WT.startOfWeek(now);
    const today = WT.startOfDay(now);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      const sess = ss.filter((s) => WT.startOfDay(s.startedAt).getTime() === d.getTime());
      const strength = sess.find((s) => s.type !== 'cardio');
      const run = sess.find((s) => s.type === 'cardio');
      const s = strength || run;
      const cls = strength ? 'done' : run ? 'run' : '';
      const letter = d.toLocaleDateString(undefined, { weekday: 'narrow' });
      days.push(`<div class="wd ${d.getTime() === today.getTime() ? 'today' : ''}"><span class="l">${letter}</span>${
        s ? `<a class="dot ${cls}" href="#/history/${s.id}" title="${esc(s.title)}">${d.getDate()}</a>` : `<span class="dot">${d.getDate()}</span>`
      }</div>`);
    }

    // Recent
    const recent = ss.slice(-3).reverse();
    const recentHtml = recent.length
      ? `<div class="list inset">${recent
          .map((s) =>
            H.li({
              href: `#/history/${s.id}`,
              title: esc(s.title),
              sub: `${WT.fmtRelDay(s.startedAt)} · ${WT.fmtDuration(s.durationSec)} · ${plural((s.totals && s.totals.sets) || 0, 'set')}`,
              trail: (s.prs || []).length ? `<span class="badge-pr">${plural(s.prs.length, 'PR')}</span>` : '',
              chev: true,
            })
          )
          .join('')}</div>`
      : `<p class="t2">Workouts you finish will appear here.</p>`;

    // Minimal summary: last 30 days
    const mStart = new Date(Date.now() - 30 * 864e5);
    const monthSess = ss.filter((s) => new Date(s.startedAt) >= mStart);
    const monthVol = monthSess.reduce((a, s) => a + ((s.totals && s.totals.volume) || 0), 0);
    const monthPRs = monthSess.reduce((a, s) => a + (s.prs || []).length, 0);
    const vol = monthVol >= 10000 ? WT.fmtNum(WT.round(monthVol / 1000, 1)) + '<small>k ' + p.unit + '</small>' : WT.fmtNum(monthVol) + `<small>${p.unit}</small>`;

    // Shortcuts: the four things you do most
    const sc = (attrs, icon, label) => `<${attrs.startsWith('href') ? 'a' : 'button'} class="shortcut" ${attrs}>${I(icon, 19)}<span>${label}</span></${attrs.startsWith('href') ? 'a' : 'button'}>`;
    const shortcuts = `<div class="shortcuts" role="group" aria-label="Shortcuts">
        ${sc('href="#/food" data-act="homeFood"', 'food', 'Log food')}
        ${active ? sc('href="#/workout"', 'activity', 'Resume') : sc(`data-act="quickGen" data-k="${sugg.type}"`, 'dumbbell', 'Start workout')}
        ${sc('data-act="recordRun"', 'run', 'Record run')}
        ${sc('data-act="logWeight"', 'scale', 'Log weight')}
      </div>`;

    // Recent cardio
    const lastRun = WT.cardioSummary ? WT.cardioSummary(WT.periodRange('30d')).last : null;
    const cardioHtml = lastRun
      ? `<a class="panel run-card" href="#/progress/cardio"><div class="run-i">${I('run', 18)}</div><div class="grow"><div class="strong">${esc(lastRun.name)} · ${WT.fmtRelDay(lastRun.date)}</div><div class="footnote t2 tnum">${lastRun.dist ? WT.fmtNum(WT.round(lastRun.dist, 2)) + ' mi' : ''}${lastRun.dist && lastRun.time ? ' · ' : ''}${lastRun.time ? WT.fmtRunTime(lastRun.time) : ''}${lastRun.pace ? ' · ' + WT.fmtPace(lastRun.pace) : ''}</div></div>
          <div class="run-wk tnum"><b>${runs}</b><span>/ ${p.runsPerWeek || '—'} this week</span></div></a>`
      : `<div class="panel run-card none"><div class="run-i">${I('run', 18)}</div><div class="grow"><div class="strong">No runs yet</div><div class="footnote t2">Record distance and time to track pace and weekly mileage.</div></div><button class="btn btn-secondary btn-sm" data-act="recordRun">Record</button></div>`;

    // Progress summary: one insight from your own data, plus the last 30 days in three numbers
    const ins = WT.insights ? WT.insights('30d') : { items: [] };
    const top = ins.items.find((x) => x.kind === 'up') || ins.items[0];
    // The Overall progress panel (js/views-overall.js) sits under the recommendation; when it renders, it already says this.
    const overall = WT.overallHomeCard ? WT.overallHomeCard({ genType: sugg.type }) : '';
    const insight = top && !(overall && !overall.includes('ov-empty')) ? `<a class="panel ins-mini ${top.kind}" href="#/progress">${I(top.kind === 'up' ? 'trendUp' : top.kind === 'down' ? 'info' : 'equal', 16)}<span>${esc(top.text)}</span></a>` : '';

    return `<div class="page">
      <div class="head"><div class="over">${now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div><h1 class="large-title">${greet}</h1></div>
      ${hero}
      ${WT.widgetHomeRow ? WT.widgetHomeRow() : ''}
      ${overall}
      ${shortcuts}
      ${WT.foodHomeSummary ? WT.foodHomeSummary('Today’s nutrition') : ''}
      <section class="section">
        <div class="section-title"><h2>This week</h2><span class="footnote t2 tnum">${week.strength} of ${p.strengthPerWeek} workouts${p.runsPerWeek ? ` · ${runs} of ${p.runsPerWeek} runs` : ''}</span></div>
        <div class="week">${days.join('')}</div>
        ${WT.runList().length ? `<div class="row between mt12"><span class="footnote t3">${lastRunLine()}</span><button class="btn-link footnote" data-act="runList">All runs</button></div>` : ''}
      </section>
      ${WT.bodyHomeCard ? WT.bodyHomeCard() : ''}
      <section class="section">
        <div class="section-title"><h2>Cardio</h2>${lastRun ? `<a class="btn-link footnote" href="#/progress/cardio">Trends</a>` : ''}</div>
        ${cardioHtml}
      </section>
      ${
        ss.length
          ? `<section class="section">
        <div class="section-title"><h2>Last 30 days</h2><a class="btn-link footnote" href="#/progress">Progress</a></div>
        ${insight}
        <div class="summary ${insight ? 'mt16' : ''}">
          <div class="metric"><div class="v">${monthSess.length}</div><div class="k">Workouts</div></div>
          <div class="metric"><div class="v">${vol}</div><div class="k">Volume</div></div>
          <div class="metric"><div class="v">${monthPRs}</div><div class="k">Personal records</div></div>
        </div></section>`
          : ''
      }
      <section class="section">
        <div class="section-title"><h2>Recent workouts</h2>${ss.length ? `<a class="btn-link footnote" href="#/history">See all</a>` : ''}</div>
        ${recentHtml}
      </section>
    </div>`;
  };
  A.homeFood = (d, el, ev) => {
    if (ev) ev.preventDefault();
    WT.ui.food = Object.assign(WT.ui.food || {}, { tab: 'diary', meal: null });
    WT.go('food');
    requestAnimationFrame(() => {
      const ta = document.getElementById('foodInput');
      if (ta) ta.focus();
    });
  };
  function lastRunLine() {
    const r = WT.runList()[0];
    if (!r) return '';
    return `Last run ${WT.fmtRelDay(r.s.startedAt).toLowerCase()} · ${r.dist ? WT.fmtNum(r.dist) + ' mi' : ''}${r.dist && r.time ? ' in ' : ''}${r.time ? WT.fmtRunTime(r.time) : ''}${r.dist && r.time ? ` · ${WT.fmtPace(r.time / r.dist)} /mi` : ''}`;
  }
  function runsThisWeek() {
    const start = WT.startOfWeek(new Date());
    return WT.db.history.filter((s) => new Date(s.startedAt) >= start && s.exercises.some((e) => !e.skipped && WT.ex(e.exId) && WT.ex(e.exId).tags.includes('run'))).length;
  }

  /** Carry Home's recommendation into the generator: the type it suggested, why, and how demanding. */
  function applySuggestion(g, sugg) {
    const match = sugg.type === g.type && sugg.kind !== 'recovery';
    g.suggested = sugg.kind === 'strength' || sugg.kind === 'cardio' ? sugg.type : null;
    g.why = match ? sugg.signals.concat(sugg.basis ? [sugg.basis] : []) : null;
    if (match && sugg.load) g.load = sugg.load;
    return g;
  }
  A.quickGen = (d) => {
    const sugg = WT.suggestNext();
    WT.ui.gen = WT.defaultSettings(d.k);
    if (sugg.duration && d.k !== 'cardio') WT.ui.gen.duration = sugg.duration; // sized to what you usually complete
    applySuggestion(WT.ui.gen, sugg);
    WT.db.draft = WT.generate(WT.ui.gen);
    WT.save();
    WT.go('generate');
  };
  A.logRun = () => {
    const begin = () => {
      const w = { type: 'cardio', title: 'Run', exercises: [Object.assign({ exId: 'outdoor-run' }, WT.prescribe(WT.ex('outdoor-run'), 'standard'))] };
      WT.db.active = WT.sessionFromWorkout(w);
      WT.save(true);
      WT.go('workout');
    };
    if (WT.db.active) WT.confirm('Replace current workout?', 'A workout is in progress. Starting a run will discard it.', 'Discard and start', begin, true);
    else begin();
  };

  /* ═════════════════════ RECORD A RUN ═════════════════════
   * A recorded run is a normal history session (type 'cardio', one run exercise, one set with time in decimal
   * minutes and distance in miles) — exactly what the live "Log a run" flow saves, so history, the week strip,
   * stats, recommendations and achievements all treat both the same way.
   */
  const RUN_KINDS = [['outdoor-run', 'Outdoor'], ['treadmill-run', 'Treadmill'], ['interval-run', 'Intervals']];
  // WT.runList and WT.saveRun live in analytics.js (data only, shared with Progress and the tests)
  function runForm(id) {
    const N = WT.nut;
    const ex0 = id ? WT.runList().find((r) => r.s.id === id) : null;
    const t = ex0 ? Math.round(ex0.time * 60) : 0;
    const f = ex0
      ? { id, date: N.dayKey(new Date(ex0.s.startedAt)), h: t >= 3600 ? String(Math.floor(t / 3600)) : '', m: t ? String(Math.floor((t % 3600) / 60)) : '', s: t ? String(t % 60).padStart(2, '0') : '', dist: ex0.dist ? String(ex0.dist) : '', kind: ex0.e.exId, effort: ex0.e.effort || '', notes: ex0.s.notes || '' }
      : { id: null, date: N.dayKey(), h: '', m: '', s: '', dist: '', kind: 'outdoor-run', effort: '', notes: '' };
    const paceText = () => {
      const sec = (+f.h || 0) * 3600 + (+f.m || 0) * 60 + (+f.s || 0);
      const dist = parseFloat(String(f.dist).replace(',', '.')) || 0;
      return sec > 0 && dist > 0 ? `${WT.fmtPace(sec / 60 / dist)} /mi average pace` : 'Pace appears once you enter distance and time';
    };
    WT.openSheet(() => ({
      eyebrow: f.id ? 'Edit run' : 'Record a run',
      title: f.id ? 'Run' : 'New run',
      body: `<div class="stack" style="gap:18px">
          ${H.seg(RUN_KINDS.filter(([k]) => WT.ex(k)), f.kind, 'runKind', '', 'full')}
          <div class="row" style="gap:12px;align-items:flex-end">
            <label class="stack grow" style="gap:6px"><span class="label">Distance</span><span class="row" style="gap:8px"><input class="input tnum run-in" id="runDist" type="text" inputmode="decimal" data-in="runF" data-k="dist" value="${esc(f.dist)}" placeholder="0.0" aria-label="Distance in miles" autocomplete="off"><span class="footnote t3">mi</span></span></label>
            <label class="stack grow" style="gap:6px"><span class="label">Date</span><input class="input" type="date" data-in="runF" data-k="date" value="${esc(f.date)}" max="${N.dayKey()}" aria-label="Date"></label>
          </div>
          <div class="stack" style="gap:6px"><span class="label">Duration</span>
            <div class="row run-time" style="gap:6px"><input class="input tnum" type="text" inputmode="numeric" data-in="runF" data-k="h" value="${esc(f.h)}" placeholder="0" aria-label="Hours"><span class="t3">h</span><input class="input tnum" type="text" inputmode="numeric" data-in="runF" data-k="m" value="${esc(f.m)}" placeholder="00" aria-label="Minutes"><span class="t3">m</span><input class="input tnum" type="text" inputmode="numeric" data-in="runF" data-k="s" value="${esc(f.s)}" placeholder="00" aria-label="Seconds"><span class="t3">s</span></div>
            <span class="footnote t2 tnum" id="runPace">${paceText()}</span></div>
          <div class="stack" style="gap:8px"><span class="label">How did it feel? <span class="t3">· optional</span></span>${H.seg([['easy', 'Easy'], ['good', 'Solid'], ['hard', 'Hard']], f.effort, 'runEffort', '', 'full')}</div>
          <label class="stack" style="gap:6px"><span class="label">Notes <span class="t3">· optional</span></span><textarea class="input" data-in="runF" data-k="notes" style="min-height:64px" placeholder="Route, weather, how your legs felt…">${esc(f.notes)}</textarea></label>
        </div>`,
      foot: `${f.id ? `<button class="btn btn-plain btn-sm" style="color:var(--danger)" data-act="runDelete">Delete</button><span class="grow"></span>` : ''}<button class="btn btn-primary ${f.id ? '' : 'btn-lg btn-block'}" data-act="runSave">${f.id ? 'Save changes' : 'Save run'}</button>`,
      after: (sheet) => {
        if (!f.id && !f._focused) {
          f._focused = true;
          const el = sheet.querySelector('#runDist');
          if (el) setTimeout(() => el.focus(), 60);
        }
      },
    }));
    WT.I.runF = (el) => {
      let v = el.value;
      if (['h', 'm', 's'].includes(el.dataset.k)) {
        v = v.replace(/[^0-9]/g, '').slice(0, 3);
        if (v !== el.value) el.value = v;
      }
      if (el.dataset.k === 'dist') {
        v = v.replace(/[^0-9.,]/g, '');
        if (v !== el.value) el.value = v;
      }
      f[el.dataset.k] = v;
      const pe = document.getElementById('runPace');
      if (pe) pe.textContent = paceText();
    };
    A.runKind = (d) => {
      f.kind = d.v;
      WT.refreshSheet();
    };
    A.runEffort = (d) => {
      f.effort = f.effort === d.v ? '' : d.v;
      WT.refreshSheet();
    };
    A.runSave = () => {
      try {
        const s = WT.saveRun(f);
        WT.closeSheet(true);
        WT.rerender();
        const r = WT.runList().find((x) => x.s.id === s.id);
        WT.toast(f.id ? 'Run updated' : `Run saved${r && r.dist && r.time ? ` · ${WT.fmtPace(r.time / r.dist)} /mi` : ''}`, 'good');
      } catch (e) {
        WT.toast(e.message, 'error');
      }
    };
    A.runDelete = () =>
      WT.confirm('Delete run?', 'It will be removed from your history and statistics.', 'Delete', () => {
        WT.db.history = WT.db.history.filter((x) => x.id !== f.id);
        WT.save(true);
        WT.closeSheet(true);
        if (WT.ui.route === 'history' && WT.ui.param === f.id) WT.go('history');
        else WT.rerender();
        WT.toast('Run deleted');
      }, true);
  }
  WT.runForm = runForm;
  A.runRecord = () => runForm(null);
  A.runEdit = (d) => {
    WT.closeSheet(true);
    runForm(d.id);
  };
  A.runList = () => {
    WT.openSheet(() => {
      const list = WT.runList();
      return {
        title: 'Runs',
        body: list.length
          ? `<div class="list inset">${list
              .map((r) => H.li({
                act: 'runEdit',
                attrs: `data-id="${r.s.id}"`,
                title: `${r.dist ? WT.fmtNum(r.dist) + ' mi' : WT.ex(r.e.exId).name}${r.time ? ` · ${WT.fmtRunTime(r.time)}` : ''}`,
                sub: `${WT.fmtDate(r.s.startedAt, { weekday: 'short', month: 'short', day: 'numeric' })}${r.dist && r.time ? ` · ${WT.fmtPace(r.time / r.dist)} /mi` : ''}${r.e.effort ? ` · ${{ easy: 'Easy', good: 'Solid', hard: 'Hard' }[r.e.effort]}` : ''}`,
                trail: `<span class="t3">${I('edit', 15)}</span>`,
              }))
              .join('')}</div><p class="footnote t3 mt12">Tap a run to edit or delete it.</p>`
          : `<p class="t2">No runs yet.</p>`,
        foot: `<button class="btn btn-primary btn-block" data-act="runRecord">${I('plus', 15)}Record a run</button>`,
      };
    });
  };

  /* ═════════════════════ GENERATE ═════════════════════ */
  const GEN_TYPES = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'chest', 'back', 'shoulders', 'arms', 'core', 'cardio', 'custom'];
  function gen() {
    if (!WT.ui.gen) WT.ui.gen = WT.db.draft && WT.db.draft.settings ? Object.assign(WT.defaultSettings(), WT.db.draft.settings, randomLoad(WT.db.draft.settings)) : WT.defaultSettings();
    if (WT.ui.gen.intensityMode === 'auto') WT.ui.gen.intensityMode = 'random';
    return WT.ui.gen;
  }
  /** A plan drawn with Session → Random keeps "Random" as the choice (its settings.load holds the drawn level). */
  const randomLoad = (st) => (st && st.loadChoice === 'random' ? { load: 'random' } : {});
  /** Session demand shown on the plan: the drawn level for Random, otherwise only when it isn't Standard. */
  function loadLabel(d) {
    const st = d.settings || {};
    if (d.type === 'cardio' || !st.load) return '';
    const name = (WT.LOAD_NAMES[st.load] || '').toLowerCase();
    if (st.loadChoice === 'random') return ` · <span class="load-pick" title="Session demand drawn at random — Regenerate draws again">random: ${name}</span>`;
    return st.load !== 'normal' ? ` · ${name}` : '';
  }
  V.generate = function () {
    const g = gen();
    const p = WT.db.profile;
    const random = g.intensityMode !== 'manual';
    const muscles = Object.fromEntries(Object.entries(WT.MUSCLES).filter(([k]) => k !== 'cardio').map(([k, v]) => [k, v.name]));
    const types = GEN_TYPES.concat(GEN_TYPES.includes(g.type) ? [] : [g.type])
      .map((t) => `<button class="chip ${g.type === t ? 'on' : ''}" data-act="genType" data-k="${t}" aria-pressed="${g.type === t}">${WT.typeName(t)}</button>`)
      .join('');
    const reg = Math.max(0, g.count - (+g.heavy || 0) - (+g.burnout || 0) - (+g.drop || 0) - (+g.buildup || 0));

    const advanced = `
      <details class="adv mt24" ${H.keepOpen('genAdv')}><summary>${I('chevR', 14)}More options</summary>
        <div class="adv-body">
          <div class="adv-block"><span class="label">Intensity</span>
            <div class="row between wrap" style="gap:12px">${H.seg([['random', 'Randomized'], ['manual', 'Fixed']], random ? 'random' : 'manual', 'genSet', 'intensityMode')}
            ${random ? `<span class="footnote t3 tnum">${['heavy', 'regular', 'burnout', 'drop', 'buildup'].filter((k) => +p.intensityOdds[k] > 0).map((k) => `${H.pct(p.intensityOdds, k)}% ${k === 'buildup' ? 'build-up' : k}`).join(' · ')}</span>` : ''}</div>
            ${
              random
                ? `<p class="footnote t3 mt12">Each exercise is drawn from your odds, weighted by what suits it: heavy and build-up sets go to compound lifts early on, burnout and drop sets to safer isolation work near the end, and a workout never stacks too many techniques. <a class="btn-link" href="#/settings">Adjust odds</a></p>`
                : `<div class="row between mt16"><span class="int heavy">Heavy</span>${H.stepper(g.heavy, 'genStep', 'heavy', 0, 12)}</div>
                   <div class="row between mt12"><span class="int burnout">Burnout</span>${H.stepper(g.burnout, 'genStep', 'burnout', 0, 12)}</div>
                   <div class="row between mt12"><span class="int drop">Drop set</span>${H.stepper(g.drop || 0, 'genStep', 'drop', 0, 3)}</div>
                   <div class="row between mt12"><span class="int buildup">Build-up set</span>${H.stepper(g.buildup || 0, 'genStep', 'buildup', 0, 3)}</div>
                   <p class="footnote t3 mt12">${reg} regular.</p>`
            }</div>
          <div class="adv-block"><div class="row between"><div><div class="strong" style="font-size:14.5px">Supersets</div><div class="footnote t3">Pair non-competing exercises</div></div>${H.toggle(g.supersets, 'genToggle', 'data-k="supersets"')}</div>
            <div class="row between mt16"><div><div class="strong" style="font-size:14.5px">Fit to duration</div><div class="footnote t3">Choose the exercise count automatically</div></div>${H.toggle(g.autoCount, 'genToggle', 'data-k="autoCount"')}</div></div>
          <div class="adv-block"><span class="label">Prioritize</span>${H.chipGroup(muscles, g.prioritize, 'genPrio', 'sm')}</div>
          <div class="adv-block"><span class="label">Equipment</span>${H.chipGroup(WT.EQUIPMENT, g.equipment, 'genEquip', 'sm')}</div>
          <div class="adv-block"><span class="label">Avoid</span>${H.chipGroup(muscles, g.avoidMuscles, 'genAvoid', 'avoid sm')}</div>
          <div class="adv-block"><button class="row between" style="width:100%" data-act="openExcluded"><span><span class="strong" style="font-size:14.5px">Excluded exercises</span><span class="footnote t3" style="display:block">${p.excluded.length} excluded · ${p.restrictions.length} restrictions</span></span><span class="t3">${I('chevR', 16)}</span></button></div>
        </div></details>`;

    const d = WT.db.draft;
    let plan = '';
    if (WT.ui.composing) plan = `<section class="section"><div class="plan-list skeleton" aria-busy="true"><i style="width:35%"></i><i style="width:80%"></i><i style="width:65%"></i><i style="width:75%"></i><i style="width:55%"></i></div></section>`;
    else if (d) {
      const sets = d.exercises.reduce((a, i) => a + (i.sets || 0), 0);
      plan = `<section class="section" id="planCol" style="scroll-margin-top:72px">
        <div class="plan-head"><div><h2 class="title2">${esc(d.title)}</h2><div class="plan-meta">${plural(d.exercises.length, 'exercise')} · ${sets} sets · about ${d.estimatedMin} min${loadLabel(d)}</div></div>
          <div class="row" style="gap:2px"><button class="icon-btn" data-act="rerollIntensity" title="Re-roll intensities" aria-label="Re-roll intensities">${I('zap', 17)}</button><button class="icon-btn" data-act="regenerate" title="Regenerate" aria-label="Regenerate">${I('refresh', 17)}</button><button class="icon-btn" data-act="clearDraft" title="Discard" aria-label="Discard plan">${I('x', 18)}</button></div></div>
        ${(d.notes || []).length ? `<ul class="plan-why">${d.notes.slice(0, 4).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${planAbout(d)}
        <div class="plan-list fade-in" id="planList">${planRows(d)}</div>
        ${(d.adjustments || []).length ? `<details class="adv learned mt12" ${H.keepOpen('genLearned')}><summary>${I('chevR', 13)}Personalized from your notes · ${d.adjustments.length}</summary><ul class="learned-list">${d.adjustments.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></details>` : ''}
        <div class="row between mt12"><button class="btn btn-plain btn-sm" data-act="openAdd" data-ctx="draft" style="margin-left:-10px">${I('plus', 15)}Add exercise</button></div>
        ${WT.adaptPanel ? WT.adaptPanel(d) : ''}
        <div class="sticky-cta"><button class="btn btn-primary btn-lg btn-block" data-act="startDraft">Start workout</button></div>
      </section>`;
    }

    const act = WT.db.active;
    return `<div class="page">
      <div class="head"><h1 class="large-title">Generate</h1><p class="sub">Built from your goals, equipment and recent training.</p></div>
      ${act ? `<a class="callout mb24" href="#/workout" style="margin-bottom:24px">${I('activity', 15)}<span class="grow"><span class="strong">${esc(act.title)}</span> is in progress</span><span class="btn-link footnote">Resume</span></a>` : ''}
      <div class="types">${types}</div>
      ${g.type === 'custom' ? `<div class="mt16"><div class="label" style="margin-bottom:10px">Muscle groups</div>${H.chipGroup(WT.CUSTOM_TARGETS, g.targets, 'genTarget', 'sm')}</div>` : ''}
      <div class="opts mt32">
        <span class="opt-label">Exercises</span><div>${g.autoCount ? `<span class="t2">Fit to duration</span>` : `<div class="row wrap" style="gap:10px">${H.seg([['auto', 'Auto'], ['fixed', 'Fixed']], g.countMode === 'fixed' ? 'fixed' : 'auto', 'genSet', 'countMode')}${g.countMode === 'fixed' ? H.stepper(g.count, 'genStep', 'count', 1, 12) : `<span class="footnote t3">As many as a complete ${esc(WT.typeName(g.type).toLowerCase())} session needs</span>`}</div>`}</div>
        ${g.type !== 'cardio' ? `<span class="opt-label">Session</span><div>${H.seg([['light', 'Lighter'], ['normal', 'Standard'], ['hard', 'Demanding'], ['random', 'Random']], g.load || 'normal', 'genSet', 'load')}${g.load === 'random' ? `<div class="footnote t3 mt8">Each generation draws lighter, standard or demanding; the plan shows which.</div>` : ''}</div>` : ''}
        <span class="opt-label">Duration</span><div>${H.seg([[30, '30'], [45, '45'], [60, '60'], [75, '75'], [90, '90 min']], g.duration, 'genSet', 'duration')}</div>
        <span class="opt-label">Equipment</span><div>${H.seg([['mine', 'My equipment'], ['none', 'None']], bwOnly(g) ? 'none' : 'mine', 'genEquipMode', '')}</div>
      </div>
      ${advanced}
      ${d ? `<button class="btn btn-secondary mt24" data-act="generate">${I('sparkles', 16)}Generate again</button>` : `<button class="btn btn-primary btn-lg btn-block mt24" data-act="generate">${I('sparkles', 18)}Generate workout</button>`}
      ${plan}
      ${d ? '' : `<div class="row wrap mt16" style="gap:4px 8px"><button class="btn btn-plain btn-sm" data-act="startEmpty" style="margin-left:-10px">${I('plus', 15)}Start an empty workout</button><button class="btn btn-plain btn-sm" data-act="runRecord">${I('cardio', 15)}Record a run</button><button class="btn btn-plain btn-sm" data-act="logRun">${I('timer', 15)}Track a run live</button></div>`}
    </div>`;
  };

  /** Agent 3 — "About this workout": WT.describeWorkout computed from the current draft on every render, so
   * swaps, removals, reorders and set-type changes are reflected immediately. Open unless the user closed it. */
  function planAbout(d) {
    const w = WT.describeWorkout && d.exercises.length ? WT.describeWorkout(d) : null;
    if (!w) return '';
    const row = (k, t) => `<div class="about-row"><dt>${k}</dt><dd>${esc(t)}</dd></div>`;
    return `<details class="adv plan-about" data-keep="genAbout" ${WT.ui.open.genAbout === false ? '' : 'open'}><summary>${I('chevR', 13)}About this workout</summary>
      <dl class="about-list">${row('Purpose', w.purpose)}${row('Why these exercises', w.selection)}${row('Focus on', w.focus)}</dl>${w.bio ? `<p class="about-bio footnote t3">${esc(w.bio)}</p>` : ''}</details>`;
  }
  function planRows(d) {
    let n = 0;
    const blocks = WT.groupBlocks(d.exercises);
    return blocks
      .map((b, bi) => {
        const ss = b.length > 1 ? b[0].superset : null;
        const rows = b.map((it) => planRow(it, ++n, ss, bi, d.exercises.length)).join('');
        return `<div class="plan-block${ss ? ' ss' : ''}" data-block="${bi}">${rows}</div>`;
      })
      .join('');
  }
  function planRow(it, n, ss, bi, total) {
    const ex = WT.ex(it.exId);
    if (!ex) return '';
    const load = WT.suggestedLoad(ex.id, it);
    const mod = WT.modOf(ex, it.variation);
    return `<div class="ex-row ${it.locked ? 'locked' : ''}" data-uid="${it.uid}">
      <button type="button" class="n drag" data-drag="${bi}" title="Drag to reorder" aria-label="Reorder ${esc(ex.name)}, exercise ${n} of ${total}. Drag, or use the arrow keys">${I('grip', 16)}</button>
      ${H.demo(ex.id, 'sm', { variation: it.variation })}
      <div style="min-width:0">
        <button class="nm" data-act="exDetail" data-id="${ex.id}">${it.locked ? `<span class="lock-ic" title="Locked">${I('lock', 12)}</span>` : ''}${esc(ex.name)}</button>
        <div class="meta"><span>${WT.muscleName(ex.primary)}</span><span class="rx">${H.target(it, ex)}</span>${mod ? `<button class="var-tag" data-act="pickVariation" data-ctx="draft" data-uid="${it.uid}" aria-label="Variation: ${esc(mod.name)}. Change">${esc(mod.name)}</button>` : ''}${it.trial ? `<span class="trial-tag" title="A trial for your ${esc(WT.JOINT_NAMES[it.trial.joint])}: you’ll be asked how it felt">Trial · ${esc(WT.JOINT_NAMES[it.trial.joint])}</span>` : ''}${load ? `<span>${load}</span>` : ''}${it.intensity !== 'standard' ? H.intensity(it.intensity, 'pickIntensity', it.uid, 'draft') : ''}${WT.techTagHtml(it, 'draft')}${ss ? `<button class="ss-tag" data-act="ssMenu" data-uid="${it.uid}" aria-label="Superset ${ss} options">Superset ${ss}</button>` : ''}</div>
        ${it.why && it.why[0] && !['Swapped in', 'Added by you'].includes(it.why[0]) ? `<div class="why">${esc(it.why[0])}</div>` : ''}
      </div>
      <div class="acts">
        <a class="icon-btn sm" href="${esc(WT.videoUrl(ex))}" target="_blank" rel="noopener" title="Watch tutorial" aria-label="Watch ${esc(ex.name)} tutorial">${I('play', 15)}</a>
        <button class="icon-btn sm" data-act="openSwap" data-ctx="draft" data-uid="${it.uid}" title="Swap" aria-label="Swap ${esc(ex.name)}">${I('swap', 16)}</button>
        <button class="icon-btn sm" data-act="planMenu" data-uid="${it.uid}" aria-label="More options for ${esc(ex.name)}">${I('more', 17)}</button>
      </div></div>`;
  }
  const bwOnly = (g) => (g.equipment || []).every((q) => q === 'bw');
  A.genEquipMode = (d) => {
    const g = gen();
    if (d.v === 'none') {
      if (!bwOnly(g)) g.prevEquipment = g.equipment.slice();
      g.equipment = ['bw'];
    } else g.equipment = (g.prevEquipment || WT.db.profile.equipment).slice();
    WT.rerender();
  };

  /* ───────── Reordering: drag a block by its handle (mouse, touch or pen), or arrow keys ───────── */
  A.planMoveBlock = (d) => {
    const dr = WT.db.draft;
    if (!dr) return;
    const n = WT.groupBlocks(dr.exercises).length;
    const from = +d.from, to = WT.clamp(+d.to, 0, n - 1);
    if (to === from) return;
    dr.exercises = WT.moveBlock(dr.exercises, from, to);
    dr.userArranged = true;
    dr.estimatedMin = WT.estimateMinutes(dr.exercises);
    WT.save();
    WT.closeSheet(true);
    WT.rerender();
    // The re-render is synchronous, so focus can move with the block right away (keyboard reordering).
    if (d.focus) {
      const h = document.querySelector(`[data-drag="${to}"]`);
      if (h) h.focus();
    }
  };
  (function dragToReorder() {
    if (typeof document === 'undefined') return;
    let st = null;
    const pageY = (e) => e.clientY + window.scrollY;
    document.addEventListener('pointerdown', (e) => {
      const h = e.target.closest && e.target.closest('[data-drag]');
      if (!h || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const list = h.closest('.plan-list');
      if (!list) return;
      e.preventDefault();
      const blocks = [...list.children].filter((b) => b.classList.contains('plan-block'));
      const from = +h.dataset.drag;
      if (!blocks[from]) return;
      const rects = blocks.map((b) => {
        const r = b.getBoundingClientRect();
        return { top: r.top + window.scrollY, h: r.height };
      });
      st = { list, blocks, from, to: from, rects, y0: pageY(e), pid: e.pointerId, moved: false, h };
      try {
        h.setPointerCapture(e.pointerId);
      } catch (err) {}
    });
    document.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.pid) return;
      const dy = pageY(e) - st.y0;
      if (!st.moved && Math.abs(dy) < 4) return;
      if (!st.moved) {
        st.moved = true;
        st.list.classList.add('dragging');
        st.blocks[st.from].classList.add('lifted');
      }
      st.blocks[st.from].style.transform = `translateY(${dy}px)`;
      const r0 = st.rects[st.from];
      // Leading edge decides: a tall superset block moves as soon as its top (or bottom) passes a neighbour's middle.
      const topY = r0.top + dy, botY = r0.top + r0.h + dy;
      let to = st.from;
      st.rects.forEach((r, i) => {
        const c = r.top + r.h / 2;
        if (i < st.from && topY < c) to = Math.min(to, i);
        if (i > st.from && botY > c) to = Math.max(to, i);
      });
      st.to = to;
      st.blocks.forEach((b, i) => {
        if (i === st.from) return;
        const shift = st.from < to && i > st.from && i <= to ? -r0.h : st.from > to && i >= to && i < st.from ? r0.h : 0;
        b.style.transform = shift ? `translateY(${shift}px)` : '';
      });
      // Keep the dragged block in view
      if (e.clientY < 70) window.scrollBy(0, -12);
      else if (e.clientY > innerHeight - 90) window.scrollBy(0, 12);
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.pid) return;
      const s = st;
      st = null;
      s.list.classList.remove('dragging');
      s.blocks.forEach((b) => {
        b.style.transform = '';
        b.classList.remove('lifted');
      });
      if (s.moved && s.to !== s.from && e.type === 'pointerup') A.planMoveBlock({ from: s.from, to: s.to });
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    document.addEventListener('keydown', (e) => {
      const h = e.target && e.target.closest && e.target.closest('[data-drag]');
      if (!h || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const from = +h.dataset.drag;
      A.planMoveBlock({ from, to: from + (e.key === 'ArrowUp' ? -1 : 1), focus: true });
    });
  })();

  A.genType = (d) => {
    gen().type = d.k;
    WT.rerender();
  };
  A.genTarget = (d) => {
    gen().targets = toggleIn(gen().targets, d.k);
    WT.rerender();
  };
  A.genStep = (d) => {
    const g = gen();
    g[d.k] = WT.clamp((+g[d.k] || 0) + +d.d, +d.min, +d.max);
    if (d.k === 'count') {
      g.heavy = Math.min(g.heavy, g.count);
      g.burnout = Math.min(g.burnout, g.count - g.heavy);
    }
    const fixedKeys = ['heavy', 'burnout', 'drop', 'buildup'];
    if (fixedKeys.includes(d.k)) {
      const others = fixedKeys.filter((k) => k !== d.k).reduce((a, k) => a + (+g[k] || 0), 0);
      if (others + g[d.k] > g.count) g[d.k] = Math.max(0, g.count - others);
    }
    WT.rerender();
  };
  A.genSet = (d) => {
    gen()[d.k] = isNaN(+d.v) ? d.v : +d.v;
    WT.rerender();
  };
  A.genToggle = (d) => {
    gen()[d.k] = !gen()[d.k];
    WT.rerender();
  };
  A.genEquip = (d) => {
    gen().equipment = toggleIn(gen().equipment, d.k);
    WT.rerender();
  };
  A.genPrio = (d) => {
    gen().prioritize = toggleIn(gen().prioritize, d.k);
    WT.rerender();
  };
  A.genAvoid = (d) => {
    gen().avoidMuscles = toggleIn(gen().avoidMuscles, d.k);
    WT.rerender();
  };
  function compose(make, msg) {
    WT.ui.composing = true;
    WT.rerender();
    setTimeout(() => {
      WT.ui.composing = false;
      WT.db.draft = make();
      WT.save();
      WT.render(true);
      document.getElementById('main').classList.remove('calm');
      const el = document.getElementById('planCol');
      if (el && el.getBoundingClientRect().top > innerHeight * 0.6) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (msg) WT.toast(msg);
    }, 380);
  }
  A.generate = () => {
    const g = gen();
    if (g.type === 'custom' && !g.targets.length) return WT.toast('Choose at least one muscle group', 'error');
    const sugg = WT.suggestNext();
    // Remembered so Forge can learn which types you prefer; the reasons only travel with the suggested type
    g.suggested = sugg.kind === 'strength' || sugg.kind === 'cardio' ? sugg.type : null;
    g.why = sugg.type === g.type && sugg.kind !== 'recovery' ? sugg.signals.concat(sugg.basis ? [sugg.basis] : []) : null;
    compose(() => WT.generate(g));
  };
  A.regenerate = () => {
    const d = WT.db.draft;
    if (!d) return A.generate();
    const keep = d.exercises.filter((i) => i.locked);
    // Random session demand is drawn again on every regeneration
    compose(() => WT.generate(Object.assign({}, d.settings, randomLoad(d.settings), gen().type === d.type ? gen() : {}), keep), keep.length ? `Kept ${plural(keep.length, 'locked exercise')}` : null);
  };
  A.rerollIntensity = () => {
    const d = WT.db.draft;
    const before = JSON.stringify(WT.intensityTally(d.exercises));
    const st = Object.assign(WT.defaultSettings(d.type), d.settings || {}, { type: d.type });
    const bctx = WT.buildContext(st);
    let tries = 0;
    do {
      d.exercises.forEach((i) => !i.locked && (i.intensity = null));
      WT.randomizeIntensities(d.exercises, bctx);
    } while (JSON.stringify(WT.intensityTally(d.exercises)) === before && ++tries < 6);
    d.exercises.forEach((i) => {
      if (i.locked && i.sets) return;
      if (!WT.STAGED[i.intensity]) {
        delete i.stageCount;
        delete i.stageRest;
      }
      if (i.ownRest != null) delete i.ownRest;
      Object.assign(i, WT.prescribe(WT.ex(i.exId), i.intensity));
    });
    // Keep an order / supersets you arranged yourself; otherwise re-arrange around the new intensities.
    d.exercises = d.userArranged ? WT.matchSupersetSets(WT.applySupersetRest(d.exercises)) : WT.arrange(d.exercises, (d.settings || {}).supersets !== false, d.type);
    // Techniques follow the new set types: unlocked items are re-decided, locked ones keep theirs
    WT.assignTechniques(d.exercises, bctx, null, { duration: st.duration, load: st.load, type: d.type });
    d.plan = WT.intensityTally(d.exercises);
    d.estimatedMin = WT.estimateMinutes(d.exercises);
    WT.save();
    WT.rerender();
    WT.toast('Intensities re-rolled');
  };
  A.clearDraft = () => {
    WT.db.draft = null;
    WT.save();
    WT.rerender();
  };
  const draftItem = (uid) => WT.db.draft && WT.db.draft.exercises.find((i) => i.uid === uid);
  A.planMenu = (d) => {
    WT.closeSheet(true);
    WT.openSheet(() => {
      const dr = WT.db.draft;
      const it = draftItem(d.uid);
      if (!it) return { title: '' };
      const ex = WT.ex(it.exId);
      const blocks = WT.groupBlocks(dr.exercises);
      const bi = blocks.findIndex((b) => b.includes(it));
      const u = `data-uid="${it.uid}"`;
      const hasVar = (ex.mods || []).length || ex.easier || ex.harder;
      return {
        eyebrow: WT.muscleName(ex.primary),
        title: esc(ex.name),
        body: `<div class="list inset">
          ${H.li({ act: 'openSwap', attrs: `data-ctx="draft" ${u}`, title: 'Swap exercise', chev: true })}
          ${hasVar ? H.li({ act: 'pickVariation', attrs: `data-ctx="draft" ${u}`, title: 'Variation', trail: `<span class="footnote t2">${esc((WT.modOf(ex, it.variation) || { name: 'As written' }).name)}</span>`, chev: true }) : ''}
          ${H.li({ act: 'pickIntensity', attrs: `data-ctx="draft" ${u}`, title: 'Intensity', trail: `<span class="footnote t2">${WT.INTENSITY_INFO[it.intensity].name}</span>`, chev: true })}
          ${techMenuRow(it, 'draft')}
          ${WT.STAGED[it.intensity] ? H.li({ title: 'Stages per set', sub: `${WT.stageReps(it.intensity, it.stageCount || 3, it.repMin, it.repMax).join(' / ')} reps${WT.suggestedLoad(ex.id, it) ? ' · ' + esc(WT.suggestedLoad(ex.id, it)) : ''} — loads and reps stay editable during the workout`, trail: H.stepper(it.stageCount || 3, 'planStages', it.uid, 2, 5) }) : ''}
          ${WT.trackType(ex) !== 'cardio' ? H.li({ title: 'Sets', sub: it.superset ? `Superset ${it.superset}: every exercise in it follows` : '', trail: H.stepper(it.sets || 2, 'planSets', it.uid, 1, WT.STAGED[it.intensity] ? 4 : 6) }) : ''}
          ${H.li({ act: 'exDetail', attrs: `data-id="${ex.id}"`, title: 'Details and history', chev: true })}
        </div>
        <div class="list inset mt16">
          ${bi > 0 ? H.li({ act: 'planMoveBlock', attrs: `data-from="${bi}" data-to="${bi - 1}"`, title: it.superset ? 'Move superset up' : 'Move up' }) : ''}
          ${bi < blocks.length - 1 ? H.li({ act: 'planMoveBlock', attrs: `data-from="${bi}" data-to="${bi + 1}"`, title: it.superset ? 'Move superset down' : 'Move down' }) : ''}
          ${it.superset ? H.li({ act: 'planUnpair', attrs: u, title: 'Separate superset', sub: 'Each exercise keeps its sets, reps and intensity, with its own rest' }) + H.li({ act: 'planFlip', attrs: u, title: 'Swap order within superset' }) : ''}
          ${dr.exercises.length > 1 ? H.li({ act: 'planPairPick', attrs: u, title: it.superset ? 'Add an exercise to this superset' : 'Superset with…', chev: true }) : ''}
        </div>
        <div class="list inset mt16">
          ${H.li({ act: 'planLock', attrs: u, title: it.locked ? 'Unlock' : 'Lock', sub: 'Locked exercises stay when you regenerate' })}
          ${H.li({ act: 'planRemove', attrs: u, title: 'Remove', cls: 'danger' })}
        </div>`,
      };
    });
  };
  /* Supersets: separate, flip, create */
  A.ssMenu = (d) => {
    const dr = WT.db.draft;
    const it = draftItem(d.uid);
    if (!it || !it.superset) return;
    const members = dr.exercises.filter((e) => e.superset === it.superset).map((e) => WT.ex(e.exId).name);
    WT.closeSheet(true);
    WT.openSheet(() => ({
      eyebrow: members.map(esc).join(' + '),
      title: 'Superset ' + it.superset,
      body: `<div class="list inset">
        ${H.li({ act: 'planUnpair', attrs: `data-uid="${it.uid}"`, title: 'Separate into individual exercises', sub: 'Sets, reps and intensity stay the same; each gets its own rest' })}
        ${H.li({ act: 'planFlip', attrs: `data-uid="${it.uid}"`, title: 'Swap order', sub: `Start with ${esc(members[members.length - 1])}` })}
      </div>`,
    }));
  };
  const planChanged = (msg) => {
    const dr = WT.db.draft;
    dr.userArranged = true;
    dr.estimatedMin = WT.estimateMinutes(dr.exercises);
    WT.save();
    WT.closeSheet(true);
    WT.rerender();
    if (msg) WT.toast(msg);
  };
  A.planUnpair = (d) => {
    const dr = WT.db.draft;
    dr.exercises = WT.unpairItem(dr.exercises, d.uid);
    planChanged('Superset separated');
  };
  A.planFlip = (d) => {
    const dr = WT.db.draft;
    dr.exercises = WT.flipSuperset(dr.exercises, d.uid);
    planChanged();
  };
  A.planPairPick = (d) => {
    const uid = d.uid;
    WT.closeSheet(true);
    WT.openSheet(() => {
      const dr = WT.db.draft;
      const it = draftItem(uid);
      if (!it) return { title: '' };
      const others = dr.exercises.filter((e) => e !== it && (!it.superset || e.superset !== it.superset));
      return {
        eyebrow: esc(WT.ex(it.exId).name),
        title: 'Superset with',
        body: `<div class="list inset">${others.map((o) => { const ox = WT.ex(o.exId); return H.li({ act: 'planPair', attrs: `data-a="${uid}" data-b="${o.uid}"`, lead: H.demo(ox.id, 'sm', { static: true }), title: esc(ox.name), sub: `${WT.muscleName(ox.primary)} · ${H.target(o, ox)}${o.superset ? ` · leaves superset ${o.superset}` : ''}` }); }).join('')}</div>
          <p class="footnote t3 mt12">The exercise you pick moves next to ${esc(WT.ex(it.exId).name)}. You alternate between them and rest after each round.</p>`,
      };
    });
  };
  A.planPair = (d) => {
    const dr = WT.db.draft;
    dr.exercises = WT.pairItems(dr.exercises, d.a, d.b);
    const a = draftItem(d.a);
    planChanged(`Superset created${a ? ` · ${plural(a.sets, 'set')} each` : ''}`);
  };
  A.planStages = (d) => {
    const it = draftItem(d.k);
    if (!it) return;
    it.stageCount = WT.clamp((it.stageCount || 3) + +d.d, 2, 5);
    WT.db.draft.estimatedMin = WT.estimateMinutes(WT.db.draft.exercises);
    WT.save();
    WT.refreshSheet();
    WT.rerender();
  };
  A.planSets = (d) => {
    const it = draftItem(d.k);
    if (!it) return;
    it.sets = WT.clamp((it.sets || 2) + +d.d, 1, WT.STAGED[it.intensity] ? 4 : 6);
    WT.matchSupersetSets(WT.db.draft.exercises, it.uid); // superset partners follow
    WT.db.draft.estimatedMin = WT.estimateMinutes(WT.db.draft.exercises);
    WT.save();
    WT.refreshSheet();
    WT.rerender();
  };
  A.planLock = (d) => {
    const it = draftItem(d.uid);
    it.locked = !it.locked;
    WT.save();
    WT.closeSheet(true);
    WT.rerender();
  };
  A.planRemove = (d) => {
    const dr = WT.db.draft;
    const gone = dr.exercises.find((i) => i.uid === d.uid);
    if (gone && !gone.locked) WT.recordDrop(gone.exId); // learning: removed before starting
    dr.exercises = WT.applySupersetRest(WT.relabelSupersets(dr.exercises.filter((i) => i.uid !== d.uid)));
    dr.estimatedMin = WT.estimateMinutes(dr.exercises);
    WT.save();
    WT.closeSheet(true);
    WT.rerender();
  };

  /* Intensity picker */
  A.pickIntensity = (d) => {
    const ctx = d.ctx, uid = d.uid;
    WT.closeSheet(true);
    WT.openSheet(() => {
      const w = ctx === 'active' ? WT.db.active : WT.db.draft;
      const it = w && w.exercises.find((e) => e.uid === uid);
      if (!it) return { title: '' };
      const ex = WT.ex(it.exId);
      return {
        eyebrow: esc(ex.name),
        title: 'Intensity',
        body: `<div class="list inset">${WT.SET_TYPES.map((k) => {
          const ok = WT.STAGED[k] ? WT.canStage(ex) : ex.intensities.includes(k);
          const pr = ok ? WT.prescribe(ex, k) : null;
          const info = WT.INTENSITY_INFO[k];
          return H.li({
            act: 'setIntensity',
            cls: it.intensity === k ? 'on' : '',
            attrs: `data-k="${k}" ${ok ? '' : 'disabled'}`,
            title: `<span class="int ${k}" style="font-size:15px">${info.name}</span>`,
            sub: ok ? `${H.target(Object.assign({}, pr, { targetSets: pr.sets }), ex)}${WT.STAGED[k] ? ` · ${WT.stageReps(k, pr.stageCount, pr.repMin, pr.repMax).join(' / ')} reps` : ''}${pr.rest ? ` · ${WT.fmtClock(pr.rest)} rest` : ''} — ${info.text}` : WT.STAGED[k] ? 'Needs a weighted exercise' : 'Not suitable for this exercise',
            trail: it.intensity === k ? `<span class="accent">${I('check', 18)}</span>` : '',
          });
        }).join('')}</div>`,
      };
    });
    A.setIntensity = (dd) => setItemIntensity(ctx, uid, dd.k);
  };
  /** Change an item's set type (plan or active workout). A technique that no longer fits is dropped. */
  function setItemIntensity(ctx, uid, k) {
    const w = ctx === 'active' ? WT.db.active : WT.db.draft;
    const it = w.exercises.find((e) => e.uid === uid);
    const pr = WT.prescribe(WT.ex(it.exId), k);
    const staged = !!WT.STAGED[pr.intensity];
    if (staged) Object.assign(it, { stageCount: pr.stageCount, stageRest: pr.stageRest });
    else {
      delete it.stageCount;
      delete it.stageRest;
    }
    if (ctx === 'active') {
      Object.assign(it, { intensity: pr.intensity, repMin: pr.repMin, repMax: pr.repMax, rest: pr.rest, note: pr.note, recApplied: false });
      // Logged sets keep their shape; unlogged sets take the new set type.
      it.sets = it.sets.map((x) => {
        if (x.done) return x;
        if (staged) return WT.isStagedSet(x) && x.type === pr.intensity ? x : WT.newSet(it);
        return WT.isStagedSet(x) ? { w: '', r: '', done: false } : x;
      });
      it.edit = null;
      it.stageSel = null;
    } else {
      Object.assign(it, pr);
      WT.matchSupersetSets(w.exercises, it.uid); // a superset keeps one set count: partners follow this change
    }
    const t = WT.techOf(it, null);
    const lost = t && !WT.techAllowed(t.id, WT.ex(it.exId), it.intensity, it.variation);
    setItemTech(ctx, it, lost ? null : t);
    if (ctx !== 'active') w.estimatedMin = WT.estimateMinutes(w.exercises);
    WT.save();
    WT.closeSheet();
    WT.rerender();
    if (lost) WT.toast(`${WT.TECH[t.id].name} removed — it doesn’t fit ${WT.STAGED[it.intensity] ? 'a ' + WT.STAGED[it.intensity].name.toLowerCase() : WT.INTENSITY_INFO[it.intensity].name.toLowerCase() + ' sets'}`);
  }

  /* ═════════════════════ TECHNIQUES (js/techniques.js) ═════════════════════
   * A technique (slow negatives, pause / tempo reps, partials, rest-pause, mechanical drop) changes HOW the reps
   * are done; the set type still decides load and rep range. Chosen per exercise in the plan, the active workout
   * or a saved workout, with a per-set override while logging. Rest-pause and mechanical drops add compact
   * mini-set rows to the set editor; everything else keeps the one-tap "Complete set".
   */
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const techWorkout = (ctx) => (String(ctx || '').startsWith('hist:') ? WT.db.history.find((x) => x.id === String(ctx).slice(5)) : ctx === 'active' ? WT.db.active : WT.db.draft);
  /** Small tag for an item's technique (a button that opens the picker when `ctx` is given). */
  WT.techTagHtml = function (it, ctx) {
    const t = WT.techOf(it, null);
    if (!t) return '';
    const label = esc(WT.techLabel(t));
    return ctx && it.uid
      ? `<button class="tech-tag" data-act="pickTechnique" data-ctx="${esc(ctx)}" data-uid="${esc(it.uid)}" title="${esc(WT.techCue(t))}" aria-label="Technique: ${label}. Change">${label}</button>`
      : `<span class="tech-tag" title="${esc(WT.techCue(t))}">${label}</span>`;
  };
  /** "Technique" row in the plan / active-workout exercise menus. */
  function techMenuRow(it, ctx) {
    const ex = WT.ex(it.exId);
    const t = WT.techOf(it, null);
    const any = t || WT.TECH_IDS.some((id) => WT.techAllowed(id, ex, WT.setTypeOf(it), it.variation)) || (ctx !== 'hist' && WT.canStage(ex));
    if (!any) return '';
    return H.li({ act: 'pickTechnique', attrs: `data-ctx="${ctx}" data-uid="${it.uid}"`, title: 'Technique', trail: `<span class="footnote t2">${t ? esc(WT.TECH[t.id].name) : 'None'}</span>`, chev: true });
  }
  /** Marker on a set line when that set differs from the exercise's technique. */
  function techMark(it, s) {
    if (!s || !s.tech) return '';
    if (s.tech.id === 'none') return WT.techOf(it, null) ? ' <span class="tech-mark off">no technique</span>' : '';
    const t = WT.techOf(it, s);
    return t ? ` <span class="tech-mark">${esc(WT.TECH[t.id].name)}</span>` : '';
  }
  /** Execution cue for the set being logged, with "skip for this set" / "change". */
  function techCue(it, i) {
    const s = it.sets[i];
    const base = WT.techOf(it, null);
    const t = WT.techOf(it, s);
    if (!base && !t) return '';
    const a = `data-uid="${it.uid}" data-i="${i}"`;
    if (!t)
      return `<div class="tech-cue off"><span class="tech-tag">${esc(WT.TECH[base.id].name)}</span><span class="grow">Not on this set</span><button class="btn-link footnote" data-act="woSetTech" ${a}>Use on this set</button></div>`;
    const own = s.tech && s.tech.id !== 'none';
    return `<div class="tech-cue"><span class="tech-tag">${esc(WT.techLabel(t))}</span><span class="grow">${esc(WT.techCue(t))}</span>
      <span class="tech-acts"><button class="btn-link footnote" data-act="pickTechnique" data-ctx="active" ${a}>Change</button><button class="btn-link footnote" data-act="woSetTech" ${a}>${own ? 'Reset' : 'Skip this set'}</button></span></div>`;
  }
  /** Shown reps for a mini-set: typed → same mini earlier today → last time → a share of the main set's reps. */
  function miniDefault(it, i, k, ctx, d) {
    const prev = it.sets.slice(0, i).reverse().find((x) => x.done && Array.isArray(x.mini) && x.mini[k] && +x.mini[k].r > 0);
    if (prev) return prev.mini[k].r;
    const lsets = ctx && ctx.last && Array.isArray(ctx.last.sets) ? ctx.last.sets : null;
    const ls = lsets && lsets.length ? lsets[Math.min(i, lsets.length - 1)] : null;
    if (ls && Array.isArray(ls.mini) && ls.mini[k] && +ls.mini[k].r > 0) return ls.mini[k].r;
    const main = +val(it.sets[i], 'r', d || {}) || +it.repMax || 8;
    const t = WT.techOf(it, it.sets[i]);
    return Math.max(1, Math.round(main * (t && t.id === 'mech-drop' ? 0.6 : k === 0 ? 0.4 : 0.3)));
  }
  /** Compact mini-set rows (rest-pause / mechanical drop) under the main set's fields. */
  function miniEditor(it, i, ctx, d) {
    const s = it.sets[i];
    const t = WT.techOf(it, s);
    if (!WT.techUsesMini(t) || !Array.isArray(s.mini) || !s.mini.length) return '';
    const p = WT.techParams(t);
    const head =
      t.id === 'rest-pause'
        ? `<div class="mini-head"><span>Then ${s.mini.length} mini-set${s.mini.length === 1 ? '' : 's'}, same weight · ${p.rest} s between</span><button class="btn btn-plain btn-sm" data-act="woMiniRest" data-s="${p.rest}" aria-label="Start a ${p.rest} second rest">${I('timer', 14)}${p.rest} s</button></div>`
        : `<div class="mini-head"><span>${(p.seq || [])[0] ? `Start: ${esc(p.seq[0])} · ` : ''}then, no rest</span></div>`;
    const rows = s.mini
      .map((m, k) => {
        const v = m.r !== '' && m.r != null ? m.r : miniDefault(it, i, k, ctx, d);
        const a = `data-uid="${it.uid}" data-i="${i}" data-m="${k}"`;
        const label = m.label || (t.id === 'rest-pause' ? `Mini-set ${k + 1}` : `Variant ${k + 2}`);
        return `<div class="mini-row"><span class="ml">${esc(label)}</span><div class="field-num mini">
          <button data-act="miniAdj" ${a} data-d="-1" aria-label="Fewer reps, ${esc(label)}">${I('minus', 16)}</button>
          <input type="text" inputmode="numeric" data-in="miniVal" ${a} value="${esc(v)}" aria-label="${esc(label)} reps" autocomplete="off">
          <span class="u">reps</span>
          <button data-act="miniAdj" ${a} data-d="1" aria-label="More reps, ${esc(label)}">${I('plus', 16)}</button></div></div>`;
      })
      .join('');
    return `<div class="minis ${t.id}">${head}${rows}<p class="footnote t3">Set a mini-set to 0 if you didn’t do it.</p></div>`;
  }
  /**
   * Set (or clear) an item's technique. In a workout in progress, sets already logged keep the technique they were
   * done with (pinned as a per-set override) and unlogged sets get matching mini-set rows. In a saved workout the
   * change corrects the record for every set without its own override.
   */
  function setItemTech(ctx, it, t) {
    const old = WT.techOf(it, null);
    const live = ctx === 'active';
    if (live && WT.techSig(old) !== WT.techSig(t)) (it.sets || []).forEach((x) => x && x.done && !WT.isStagedSet(x) && x.tech === undefined && (x.tech = old ? clone(old) : { id: 'none' }));
    if (t) it.technique = clone({ id: t.id, params: t.params || {} });
    else delete it.technique;
    if (Array.isArray(it.sets))
      it.sets.forEach((x) => {
        if (x && x.tech && (x.tech.id === 'none' ? !it.technique : WT.techSig(x.tech) === WT.techSig(it.technique))) delete x.tech;
        if (live) WT.syncSetMini(it, x);
      });
  }
  /** Per-set override: 'inherit' = as the exercise, null = this set without, or a technique. */
  function setSetTech(it, x, t) {
    const base = WT.techOf(it, null);
    if (t === 'inherit' || (t && WT.techSig(t) === WT.techSig(base)) || (!t && !base)) delete x.tech;
    else x.tech = t ? clone({ id: t.id, params: t.params || {} }) : { id: 'none' };
    WT.syncSetMini(it, x);
  }
  A.woSetTech = (d) => {
    const it = actItem(d.uid);
    const x = it && it.sets[+d.i];
    if (!x) return;
    setSetTech(it, x, x.tech ? 'inherit' : null);
    WT.save();
    WT.rerender();
  };
  A.woMiniRest = (d) => WT.startTimer(+d.s || 15, 'Rest-pause');
  A.miniAdj = (d) => {
    const it = actItem(d.uid);
    const x = it && it.sets[+d.i];
    const m = x && Array.isArray(x.mini) ? x.mini[+d.m] : null;
    if (!m) return;
    const cur = m.r !== '' && m.r != null ? +m.r : miniDefault(it, +d.i, +d.m, ctxFor(it), defaults(it, +d.i, ctxFor(it)));
    m.r = String(Math.max(0, (+cur || 0) + +d.d));
    WT.save();
    WT.rerender();
  };
  WT.I.miniVal = (el) => {
    const it = actItem(el.dataset.uid);
    const x = it && it.sets[+el.dataset.i];
    const m = x && Array.isArray(x.mini) ? x.mini[+el.dataset.m] : null;
    if (!m) return;
    const v = el.value.replace(/[^0-9]/g, '');
    if (v !== el.value) el.value = v;
    m.r = v;
    WT.save();
  };

  /** Technique picker: for an exercise in the plan / workout / a saved workout, or (with data-i) one set. */
  A.pickTechnique = (d) => {
    const ctx = d.ctx, uid = d.uid;
    const si = d.i != null && d.i !== '' ? +d.i : null;
    const hist = String(ctx || '').startsWith('hist:');
    const get = () => {
      const w = techWorkout(ctx);
      return w && w.exercises.find((e) => e.uid === uid);
    };
    const curOf = (it) => (si != null ? WT.techOf(it, it.sets[si]) : WT.techOf(it, null));
    const commit = (t, close) => {
      const it = get();
      if (!it) return;
      const prev = hist ? clone(it) : null;
      if (si != null) setSetTech(it, it.sets[si], t);
      else setItemTech(hist ? 'hist' : ctx, it, t);
      const w = techWorkout(ctx);
      if (hist) WT.refreshEditedSession(w, prev, it); // stored volume / record badges follow the correction
      if (ctx === 'draft') w.estimatedMin = WT.estimateMinutes(w.exercises);
      WT.save();
      if (close) WT.closeSheet();
      else WT.refreshSheet();
      WT.rerender();
    };
    WT.closeSheet(true);
    WT.openSheet(() => {
      const it = get();
      if (!it) return { title: '' };
      const ex = WT.ex(it.exId);
      const setType = WT.setTypeOf(it);
      const cur = curOf(it);
      const set = si != null ? it.sets[si] : null;
      const base = WT.techOf(it, null);
      const check = `<span class="accent">${I('check', 18)}</span>`;
      const rows = [];
      if (set && base) rows.push(H.li({ act: 'techChoose', cls: !set.tech ? 'on' : '', attrs: 'data-k="inherit"', title: `As the exercise · ${esc(WT.techLabel(base))}`, trail: !set.tech ? check : '' }));
      rows.push(H.li({ act: 'techChoose', cls: !cur && !(set && !set.tech && base) ? 'on' : '', attrs: 'data-k=""', title: set ? 'Without a technique (this set)' : 'None', sub: set ? '' : 'Plain reps for the set type', trail: !cur && !(set && !set.tech && base) ? check : '' }));
      WT.TECH_IDS.forEach((id) => {
        const def = WT.TECH[id];
        const why = ex ? WT.techWhyNot(id, ex, setType, it.variation) : 'Unknown exercise';
        const on = cur && cur.id === id && !(set && !set.tech && base);
        rows.push(H.li({ act: 'techChoose', cls: on ? 'on' : '', attrs: `data-k="${id}" ${why ? 'disabled' : ''}`, title: esc(def.name), sub: why ? esc(why) : esc(def.desc), trail: on ? check : '' }));
      });
      // A drop set is a set type (staged sets), offered here for convenience
      const drop = !hist && si == null && ex && WT.canStage(ex) && it.intensity !== 'drop'
        ? `<div class="list inset mt16">${H.li({ act: 'techDrop', title: '<span class="int drop" style="font-size:15px">Drop set</span>', sub: 'A set type: each set runs through 3 stages at decreasing weight. Replaces the current set type and technique.', chev: true })}</div>`
        : '';
      // Parameters of the selected technique
      let params = '';
      if (cur && !(set && !set.tech && base)) {
        const p = WT.techParams(cur);
        const spec = WT.TECH[cur.id].spec || [];
        const lines = [];
        spec.forEach((f) => {
          if (f.type === 'num') lines.push(H.li({ title: esc(f.label), trail: `<span class="tech-num">${H.stepper(`${p[f.k]}${f.unit ? ' ' + f.unit : ''}`, 'techParam', f.k, f.min, f.max)}</span>` }));
          else if (f.type === 'choice') lines.push(H.li({ title: esc(f.label), trail: H.seg(f.options, p[f.k], 'techParamSet', f.k) }));
          else if (f.type === 'tempo') {
            const parts = String(p.tempo).split('-');
            f.parts.forEach((lab, k) => lines.push(H.li({ title: `${esc(lab)} <span class="t3 footnote">${k === 0 ? 'lowering' : k === 2 ? 'lifting' : 'pause'}</span>`, trail: `<span class="tech-num">${H.stepper(`${parts[k]} s`, 'techParam', 'tempo' + k, 0, 9)}</span>` })));
          } else if (f.type === 'seq') {
            (p.seq || []).forEach((lab, k) =>
              lines.push(`<div class="li"><span class="footnote t3 tnum" style="width:20px">${k + 1}</span><input class="input grow" style="height:34px" data-in="techSeq" data-n="${k}" value="${esc(lab)}" aria-label="Variant ${k + 1}"><button class="icon-btn sm" data-act="techSeqDel" data-n="${k}" aria-label="Remove variant ${k + 1}" ${(p.seq || []).length < 3 ? 'disabled' : ''}>${I('x', 15)}</button></div>`)
            );
            lines.push(H.li({ act: 'techSeqAdd', title: '<span class="accent">+ Add a variant</span>', attrs: (p.seq || []).length >= 6 ? 'disabled' : '' }));
          }
        });
        params = `<div class="list-head mt24" style="padding-left:0">How to do it</div>
          <div class="callout">${I('info', 15)}<span>${esc(WT.techCue(cur))}</span></div>
          ${lines.length ? `<div class="list inset mt12">${lines.join('')}</div>` : ''}`;
      }
      return {
        eyebrow: esc(ex ? ex.name : it.name || '') + (si != null ? ` · Set ${si + 1}` : ''),
        title: 'Technique',
        body: `<div class="list inset">${rows.join('')}</div>${params}${drop}
          <p class="footnote t3 mt12">A technique changes how you perform the reps. The set type (${esc(setType === 'legacy' ? 'not recorded' : (WT.INTENSITY_INFO[setType] || { name: setType }).name)}) still sets the load and rep range, and a variation is a different version of the exercise.${si == null && ctx === 'active' ? ' Sets you already logged keep the technique they were done with.' : ''}</p>`,
      };
    });
    A.techChoose = (dd) => {
      const it = get();
      if (!it) return;
      if (dd.k === 'inherit') return commit('inherit', true);
      if (!dd.k) return commit(null, true);
      const cur = curOf(it);
      if (cur && cur.id === dd.k) return commit(cur, false); // keep its parameters
      commit(WT.techDefaults(dd.k, WT.ex(it.exId)), false);
    };
    const edit = (fn) => {
      const it = get();
      const cur = it && curOf(it);
      if (!cur) return;
      const next = { id: cur.id, params: WT.techParams(cur) };
      fn(next.params);
      commit(WT.sanitizeTech(next), false);
    };
    A.techParam = (dd) =>
      edit((p) => {
        const f = (WT.TECH[get() && curOf(get()).id].spec || []).find((x) => x.k === dd.k);
        if (/^tempo\d$/.test(dd.k)) {
          const parts = String(p.tempo).split('-').map(Number);
          const k = +dd.k.slice(5);
          parts[k] = WT.clamp((parts[k] || 0) + +dd.d, 0, 9);
          p.tempo = parts.join('-');
        } else if (f) p[f.k] = WT.clamp((+p[f.k] || 0) + +dd.d * (f.step || 1), f.min, f.max);
      });
    A.techParamSet = (dd) => edit((p) => (p[dd.k] = dd.v));
    A.techSeqAdd = () => edit((p) => (p.seq = (p.seq || []).concat('Variant ' + ((p.seq || []).length + 1))));
    A.techSeqDel = (dd) => edit((p) => (p.seq = (p.seq || []).filter((x, k) => k !== +dd.n)));
    WT.I.techSeq = (el, ev) => {
      if (ev.type !== 'change') return;
      const it = get();
      const cur = it && curOf(it);
      if (!cur) return;
      const next = { id: cur.id, params: WT.techParams(cur) };
      next.params.seq = (next.params.seq || []).slice();
      next.params.seq[+el.dataset.n] = el.value.trim() || next.params.seq[+el.dataset.n];
      const t = WT.sanitizeTech(next);
      const x = get();
      const prev = hist ? clone(x) : null;
      if (si != null) setSetTech(x, x.sets[si], t);
      else setItemTech(hist ? 'hist' : ctx, x, t);
      if (hist) WT.refreshEditedSession(techWorkout(ctx), prev, x);
      WT.save();
      WT.rerender();
    };
    A.techDrop = () => setItemIntensity(ctx, uid, 'drop');
  };

  A.startDraft = () => {
    const d = WT.db.draft;
    if (!d || !d.exercises.length) return WT.toast('Generate a workout first', 'error');
    const begin = () => {
      WT.db.active = WT.sessionFromWorkout(d);
      WT.warmDemos(d.exercises.map((e) => e.exId));
      WT.db.draft = null;
      WT.unlockAudio();
      WT.save(true);
      WT.go('workout');
    };
    if (WT.db.active) WT.confirm('Replace current workout?', 'A workout is already in progress. Starting this one will discard it.', 'Discard and start', begin, true);
    else begin();
  };

  A.openExcluded = () => {
    WT.closeSheet(true);
    WT.openSheet(() => {
      const p = WT.db.profile;
      const list = p.excluded.map((id) => WT.ex(id)).filter(Boolean);
      return {
        title: 'Exclusions',
        body: `<div class="list-head" style="padding-left:0">Movement restrictions</div>
          <div class="list inset">${Object.entries(WT.RESTRICTION_TAGS).map(([k, v]) => H.li({ title: esc(v), trail: H.toggle(p.restrictions.includes(k), 'toggleRestriction', `data-k="${k}"`) })).join('')}</div>
          <div class="list-head mt24" style="padding-left:0">Excluded exercises</div>
          ${list.length ? `<div class="list inset">${list.map((ex) => H.li({ title: esc(ex.name), sub: WT.muscleName(ex.primary), trail: `<button class="btn btn-plain btn-sm" data-act="unexclude" data-id="${ex.id}">Restore</button>` })).join('')}</div>` : `<p class="footnote t3">None. You can exclude exercises from Exercises or when swapping.</p>`}`,
      };
    });
  };
  A.toggleRestriction = (d) => {
    const p = WT.db.profile;
    p.restrictions = toggleIn(p.restrictions, d.k);
    WT.save();
    WT.refreshSheet();
    WT.rerender();
  };
  A.unexclude = (d) => {
    WT.db.profile.excluded = WT.db.profile.excluded.filter((x) => x !== d.id);
    WT.save();
    WT.refreshSheet();
    WT.rerender();
  };

  /* ═════════════════════ SWAP & ADD ═════════════════════ */
  const ctxWorkout = (ctx) => (ctx === 'active' ? WT.db.active : WT.db.draft);
  /** Replace an exercise in the plan or the active workout, keeping its place, set count and intensity. */
  function swapItem(ctx, uid, newId) {
    const w = ctxWorkout(ctx);
    const idx = w.exercises.findIndex((e) => e.uid === uid);
    if (idx < 0) return;
    const old = w.exercises[idx];
    if (ctx === 'active') {
      const ex = WT.ex(newId);
      const cardio = WT.trackType(ex) === 'cardio';
      const logged = (old.sets || []).filter((x) => x.done);
      const open = (old.sets || []).length - logged.length;
      const pr = WT.prescribe(ex, WT.nearestIntensity(ex, old.intensity || 'standard'));
      // The replacement takes over the sets still to do, so a superset keeps matched remaining rounds
      if (!cardio) pr.sets = logged.length ? open || old.targetSets || logged.length : old.targetSets;
      pr.variation = WT.pickVariation(ex, WT.learnedPrefs()).id;
      const tq = WT.techForSwap(old.technique, ex, pr.intensity, pr.variation); // kept only if it suits the new exercise
      if (tq) pr.technique = tq;
      const ni = WT.sessionItem(newId, pr);
      // A cardio piece can't alternate with lifting sets, so it leaves the superset
      ni.superset = cardio || (logged.length && !open) ? null : old.superset;
      if (old.ownRest != null) ni.ownRest = old.ownRest;
      if (ni.superset) ni.rest = Math.max(ni.rest, old.rest);
      if (!logged.length) {
        ni.uid = old.uid;
        w.exercises[idx] = ni;
      } else {
        // Logged sets are never thrown away: the old exercise stays as a finished entry with only those sets,
        // placed just before its superset so the replacement can stay next to its partners
        old.sets = logged;
        old.targetSets = logged.length;
        old.edit = null;
        const block = old.superset ? w.exercises.filter((e) => e.superset === old.superset) : [old];
        old.superset = null;
        w.exercises.splice(idx, 1, ni);
        const at = w.exercises.indexOf(block[0] === old ? ni : block[0]);
        w.exercises.splice(at, 0, old);
        w.focus = ni.uid;
      }
    } else {
      const ownRest = old.ownRest;
      WT.applySwap(old, newId);
      if (ownRest != null) WT.applySupersetRest(w.exercises);
      w.estimatedMin = WT.estimateMinutes(w.exercises);
    }
    WT.save();
    WT.rerender();
  }

  /** For a sore joint: mark which joint-friendly modifications work for you (the same answer as after a trial). */
  function jointCheck(ex, it) {
    const prefs = WT.learnedPrefs();
    const rows = [];
    Object.keys(prefs.joints).forEach((j) => {
      if (!(ex.joints || []).includes(j)) return;
      [{ id: null, name: 'As written' }].concat(WT.easingMods(ex, j)).forEach((m) => {
        const st = WT.trialStatus(j, ex, m.id, prefs);
        rows.push(H.li({ title: `${esc(m.name)}${m.id === (it.variation || null) ? ' <span class="lvl">Current</span>' : ''}`, sub: st === 'ok' ? 'Works for you' : st === 'bad' ? 'Doesn’t work for you' : 'Not tried yet', trail: H.seg([['1', 'Works'], ['0', 'Doesn’t']], st === 'ok' ? '1' : st === 'bad' ? '0' : '', 'varTrial', `${j}|${m.id || ''}`) }));
      });
    });
    return rows.length ? `<div class="list-head mt24" style="padding-left:0">Your ${esc(WT.JOINT_NAMES[Object.keys(prefs.joints).find((j) => (ex.joints || []).includes(j))])}</div><div class="list inset">${rows.join('')}</div>` : '';
  }

  /* ───────── Variations: modifications of the same exercise, and progressions to other exercises ───────── */
  A.pickVariation = (d) => {
    const ctx = d.ctx, uid = d.uid;
    WT.closeSheet(true);
    WT.openSheet(() => {
      const w = ctxWorkout(ctx);
      const it = w && w.exercises.find((e) => e.uid === uid);
      if (!it) return { title: '' };
      const ex = WT.ex(it.exId);
      const eq = (ctx === 'draft' && w.settings && w.settings.equipment) || WT.db.profile.equipment;
      const opts = [{ id: '', name: 'As written', level: 0, cue: WT.exHow(ex) ? WT.exHow(ex).split('. ')[0].replace(/\.?$/, '.') : 'The standard version of the exercise.' }].concat((ex.mods || []).slice().sort((a, b) => a.level - b.level));
      const tag = (m) => [m.level < 0 ? `<span class="lvl easier">Easier</span>` : m.level > 0 ? `<span class="lvl harder">Harder</span>` : '', m.wrist ? '<span class="lvl">Wrist-friendly</span>' : '', m.needs ? `<span class="lvl">Uses a ${esc((WT.EQUIPMENT[m.needs] || m.needs).toLowerCase())}</span>` : ''].join('');
      const cur = it.variation || '';
      const prog = (id, label) => {
        const o = id && WT.ex(id);
        if (!o) return '';
        const can = WT.hasEquipment(o, eq);
        return H.li({ act: 'variationSwap', attrs: `data-id="${o.id}" ${can ? '' : 'disabled'}`, lead: H.demo(o.id, 'sm', { static: true }), title: esc(o.name), sub: `${label} · ${WT.cap(o.difficulty)}${can ? '' : ' · needs ' + o.equipment.filter((q) => q !== 'bw').map((q) => WT.EQUIPMENT[q]).join(', ')}`, chev: can });
      };
      const rec = WT.recommend(ex.id, planOf(Object.assign({ targetSets: it.targetSets || it.sets }, it)), ctx === 'active' ? w.id : undefined);
      return {
        eyebrow: esc(ex.name),
        title: 'Variation',
        body: `${rec && rec.nextVariation !== undefined && rec.action === 'progress' ? `<div class="callout mt4">${I('trendUp', 15)}<span>${esc(rec.reasons[rec.reasons.length - 1])}</span></div>` : ''}
          <div class="list inset ${rec && rec.action === 'progress' ? 'mt12' : ''}">${opts.map((m) => H.li({ act: 'setVariation', cls: cur === (m.id || '') ? 'on' : '', attrs: `data-k="${m.id}"`, title: `${esc(m.name)} ${tag(m)}`, sub: esc(m.cue || ''), trail: cur === (m.id || '') ? `<span class="accent">${I('check', 18)}</span>` : '' })).join('')}</div>
          ${jointCheck(ex, it)}
          ${ex.easier || ex.harder ? `<div class="list-head mt24" style="padding-left:0">Progressions · a different exercise</div><div class="list inset">${prog(ex.easier, 'One step easier')}${prog(ex.harder, 'One step harder')}</div>` : ''}
          <p class="footnote t3 mt12">A variation changes leverage, range or hand position of the same exercise; your history is tracked per variation. A progression swaps in the next exercise.</p>`,
      };
    });
    A.setVariation = (dd) => {
      const w = ctxWorkout(ctx);
      const it = w.exercises.find((e) => e.uid === uid);
      it.variation = dd.k || null;
      if (it.trial && it.trial.mod !== it.variation) delete it.trial; // no longer the trial version
      if (ctx === 'active') it.recApplied = false;
      const tq = WT.techOf(it, null);
      if (tq && !WT.techAllowed(tq.id, WT.ex(it.exId), it.intensity, it.variation)) setItemTech(ctx, it, null); // the variation already does it
      WT.save();
      WT.closeSheet();
      WT.rerender();
      const ex = WT.ex(it.exId);
      WT.toast(dd.k ? `${ex.name}: ${WT.modOf(ex, dd.k).name.toLowerCase()}` : `${ex.name}: as written`);
    };
    A.varTrial = (dd) => {
      const w = ctxWorkout(ctx);
      const it = w.exercises.find((e) => e.uid === uid);
      const [j, mod] = dd.k.split('|');
      WT.recordTrial(j, it.exId, mod || null, dd.v === '1');
      WT.refreshSheet();
      WT.rerender();
    };
    A.variationSwap = (dd) => {
      swapItem(ctx, uid, dd.id);
      WT.closeSheet();
      WT.toast('Swapped in ' + WT.ex(dd.id).name);
    };
  };

  A.openSwap = (d) => {
    const state = { wide: false };
    const ctx = d.ctx, uid = d.uid;
    WT.closeSheet(true);
    WT.openSheet(() => {
      const w = ctxWorkout(ctx);
      const item = w && w.exercises.find((e) => e.uid === uid);
      if (!item) return { title: 'Swap' };
      const cur = WT.ex(item.exId);
      const alts = WT.alternatives(w, uid, { wide: state.wide }).slice(0, 40);
      const doneCount = ctx === 'active' ? item.sets.filter((s) => s.done).length : 0;
      return {
        eyebrow: 'Replace ' + esc(cur.name),
        title: 'Swap exercise',
        body: `${H.seg([[0, 'Same movement'], [1, 'Same muscle group']], state.wide ? 1 : 0, 'swapWide', '', 'full')}
          ${doneCount ? `<div class="callout mt12">${I('info', 15)}<span>Your ${plural(doneCount, 'logged set')} of ${esc(cur.name)} ${doneCount === 1 ? 'stays' : 'stay'} in this workout; the new exercise takes over the ${item.sets.length - doneCount > 0 ? plural(item.sets.length - doneCount, 'remaining set') : 'next sets'}.</span></div>` : ''}
          <div class="list inset mt16">${
            alts.length
              ? alts.map((a) => H.li({ act: 'doSwap', attrs: `data-id="${a.ex.id}"`, lead: H.demo(a.ex.id, 'sm', { static: true }), title: esc(a.ex.name) + (WT.db.profile.favorites.includes(a.ex.id) ? ' <span class="star on">★</span>' : ''), sub: `${WT.muscleName(a.ex.primary)} · ${a.ex.equipment.map((q) => WT.EQUIPMENT[q]).join(', ')}` })).join('')
              : `<div class="li"><div class="grow su">No alternatives with your equipment and exclusions.</div></div>`
          }</div>
          <p class="footnote t3 mt12">Keeps its place, set count and intensity where suitable. <button class="btn-link" data-act="excludeFromSwap" data-id="${cur.id}">Never suggest ${esc(cur.name)}</button></p>`,
      };
    });
    A.swapWide = (dd) => {
      state.wide = dd.v === '1';
      WT.refreshSheet();
    };
    A.doSwap = (dd) => {
      const w = ctxWorkout(ctx);
      const old = w.exercises.find((e) => e.uid === uid);
      if (ctx === 'draft' && old && !old.locked && (old.why || [])[0] !== 'Swapped in') WT.recordDrop(old.exId); // learning: generated pick swapped out
      swapItem(ctx, uid, dd.id);
      WT.closeSheet();
      WT.toast('Swapped in ' + WT.ex(dd.id).name);
    };
    A.excludeFromSwap = (dd) => {
      const p = WT.db.profile;
      if (!p.excluded.includes(dd.id)) p.excluded.push(dd.id);
      WT.save();
      WT.toast('Won’t be suggested again');
      WT.refreshSheet();
    };
  };

  A.openAdd = (d) => {
    const state = { q: '', mine: true };
    const ctx = d.ctx;
    WT.closeSheet(true);
    WT.openSheet(() => {
      const q = state.q.toLowerCase();
      const list = WT.exercises
        .filter((ex) => (!state.mine || (WT.hasEquipment(ex) && !WT.isRestricted(ex))) && (!q || ex.name.toLowerCase().includes(q) || WT.muscleName(ex.primary).toLowerCase().includes(q)))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, 60);
      return {
        title: 'Add exercise',
        body: `<div class="search"><span>${I('search', 16)}</span><input class="input" id="addSearch" placeholder="Search" value="${esc(state.q)}" data-in="addSearch" autocomplete="off"></div>
          <div class="row between mt12"><span class="footnote t2">Only what I can do</span>${H.toggle(state.mine, 'addMine')}</div>
          <div class="list inset mt12">${list.map((ex) => H.li({ act: 'doAdd', attrs: `data-id="${ex.id}"`, lead: H.demo(ex.id, 'sm', { static: true }), title: esc(ex.name), sub: WT.muscleName(ex.primary), trail: `<span class="t3">${I('plus', 16)}</span>` })).join('') || '<div class="li"><div class="su">No matches.</div></div>'}</div>`,
        after: (sheet) => {
          const inp = sheet.querySelector('#addSearch');
          if (state.focus && inp) {
            inp.focus();
            inp.setSelectionRange(inp.value.length, inp.value.length);
          }
        },
      };
    });
    WT.I.addSearch = (el, ev) => {
      if (ev.type !== 'input') return;
      state.q = el.value;
      state.focus = true;
      WT.refreshSheet();
    };
    A.addMine = () => {
      state.mine = !state.mine;
      WT.refreshSheet();
    };
    A.doAdd = (dd) => {
      const ex = WT.ex(dd.id);
      if (ctx === 'active') {
        const it = WT.sessionItem(ex.id);
        WT.db.active.exercises.push(it);
        WT.db.active.focus = it.uid;
      } else {
        if (!WT.db.draft) WT.db.draft = { id: WT.uid(), type: gen().type, title: WT.typeName(gen().type), createdAt: new Date().toISOString(), settings: gen(), notes: [], exercises: [] };
        WT.db.draft.exercises.push(Object.assign({ uid: WT.uid(), exId: ex.id, slot: { label: WT.muscleName(ex.primary), m: [ex.primary], p: null }, slotIndex: 99, why: ['Added by you'], locked: true }, WT.prescribe(ex, ex.intensity)));
        WT.db.draft.estimatedMin = WT.estimateMinutes(WT.db.draft.exercises);
      }
      WT.save();
      WT.closeSheet();
      WT.rerender();
      WT.toast('Added ' + ex.name);
    };
  };

  /* ═════════════════════ TRAIN ═════════════════════ */
  const actItem = (uid) => WT.db.active && WT.db.active.exercises.find((e) => e.uid === uid);
  function currentItem(a) {
    const f = a.exercises.find((e) => e.uid === a.focus && !e.skipped);
    if (f) return f;
    return a.exercises.find((e) => !e.skipped && e.sets.some((s) => !s.done)) || a.exercises.find((e) => !e.skipped) || null;
  }
  WT.currentItem = currentItem;
  const editIndex = (it) => (it.edit != null && it.sets[it.edit] ? it.edit : it.sets.findIndex((s) => !s.done));

  /**
   * Values shown in the editor when a field is blank: applied recommendation → previous set today (same
   * technique first) → last time this set type was done the same way → same set type with another technique
   * (flagged in the label; not across a partial-range switch) → targets. Never raises weight on its own and
   * never copies a weight from a different set type (a Regular set is never defaulted to a Heavy weight) or
   * from a log without a set type — those appear only as labelled context and as the recommendation's estimate.
   */
  function defaults(it, i, ctx) {
    const ex = WT.ex(it.exId);
    const tt = WT.trackType(ex);
    const set = it.sets[i];
    const key = WT.compareKey(it, set);
    const before = it.sets.slice(0, i).reverse().filter((s) => s.done && !WT.isStagedSet(s));
    const prevSet = before.find((s) => WT.compareKey(it, s) === key) || before[0];
    const pick = lastFor(it, i, ctx);
    const src = pick.last || pick.flagUsable;
    const plain = src ? src.sets.filter((x) => x.g == null) : [];
    const ls = plain.length ? plain[Math.min(i, plain.length - 1)] : null;
    const rec = ctx.rec;
    let w = '';
    if (it.recApplied && rec && (rec.weight != null || rec.addLoad)) w = rec.weight != null ? rec.weight : rec.addLoad;
    else if (prevSet && prevSet.w !== '' && prevSet.w != null) w = prevSet.w;
    else if (ls && ls.w) w = ls.w;
    else if (tt === 'reps') w = 0;
    const recTargets = rec && rec.repTargets && rec.comparability !== 'contextual' && rec.comparability !== 'flag' ? rec.repTargets : null;
    let r = recTargets && recTargets[i] != null ? recTargets[i] : ls ? ls.r : it.repMax;
    if (tt === 'time') r = ls ? ls.r : it.repMax;
    return { w, r, time: ls ? ls.time || it.repMax : it.repMax, dist: ls ? ls.dist || '' : '' };
  }
  /**
   * The previous performance that set i of an item is compared with:
   * { last: same set type + technique (direct), flag: same type, other technique, flagUsable: flag when its
   * weight transfers (no partial-range switch), context: most recent legacy / other-type log (label only) }.
   */
  function lastFor(it, i, ctx) {
    if (!ctx.forSet) return { last: ctx.last };
    return ctx.forSet(it.sets[i]);
  }
  /** "Last time …" label for the set editor, saying how the previous performance compares. */
  function lastLabel(it, i, ctx, fmt) {
    const pick = lastFor(it, i, ctx);
    const src = pick.last || pick.flag || pick.context;
    if (!src) return '';
    const plain = src.sets.filter((x) => x.g == null);
    const ls = plain.length ? plain[Math.min(i, plain.length - 1)] : null;
    if (!ls) return '';
    if (pick.last) return `<span class="t3">Last time ${fmt(ls, {})}</span>`;
    if (pick.flag) {
      const t = ls.tech ? WT.techLabel(ls.tech) : 'normal reps';
      return `<span class="t3 cmp-flag" title="Same set type, different technique — not compared directly">Last time ${fmt(ls, {})} · ${esc(t)}</span>`;
    }
    if (src.setType === 'legacy') return `<span class="t3 cmp-ctx" title="Logged before set types were recorded — shown for context, not compared">Last time ${fmt(ls, {})} · no set type</span>`;
    return `<span class="t3 cmp-ctx" title="A different set type — shown for context, not compared">Last ${esc(WT.compareLabel(src, ls).toLowerCase())} ${fmt(ls, {})}</span>`;
  }
  const val = (s, f, d) => (s[f] !== '' && s[f] != null ? s[f] : d[f]);

  /* ───────── Multi-stage sets (drop / build-up) ───────── */
  const planOf = (it) => ({ repMin: it.repMin, repMax: it.repMax, sets: it.targetSets, intensity: it.intensity, stages: it.stageCount, variation: it.variation || null, technique: it.technique || null });
  /**
   * Last performance + recommendation, comparing like with like: staged sets with the same staged kind;
   * plain sets with the same set type and technique (WT.splitHistory). ctx.last is the direct match only;
   * ctx.flag / ctx.context hold a same-type-other-technique / other-type performance for labels.
   */
  function histCtx(it, a) {
    const kind = WT.kindOf(it.intensity);
    const hist = WT.exerciseHistory(it.exId, a.id, kind);
    const rec = WT.recommend(it.exId, planOf(it), a.id);
    const ex = WT.ex(it.exId);
    if (kind !== 'straight' || !ex || WT.trackType(ex) === 'cardio') return { last: hist[hist.length - 1], rec };
    const cache = {};
    const forSet = (set) => {
      const key = WT.compareKey(it, set && !WT.isStagedSet(set) ? set : undefined);
      if (cache[key]) return cache[key];
      const sp = WT.splitHistory(hist, key, it.exId);
      const last = sp.direct[sp.direct.length - 1] || null;
      const flag = !last && sp.flag.length ? sp.flag[sp.flag.length - 1] : null;
      const partial = (t) => !!(t && t.id === 'partial');
      const want = WT.compareParts(key);
      const flagTech = flag ? (flag.sets.find((x) => x.g == null) || {}).tech : null;
      const flagUsable = flag && partial(flagTech) === want.tech.startsWith('partial:') ? flag : null;
      const ctxs = [sp.legacy[sp.legacy.length - 1], sp.other[sp.other.length - 1]].filter(Boolean).sort((x, y) => new Date(y.date) - new Date(x.date));
      return (cache[key] = { last, flag, flagUsable, context: !last && !flag ? ctxs[0] || null : null });
    };
    return Object.assign({ rec, forSet }, forSet(undefined));
  }
  /**
   * Values shown for a stage when blank: applied recommendation → same stage of the previous set
   * today → same stage last time → derived from the stage before (drop: lighter, build-up: heavier).
   */
  function stageDefaults(it, i, k, ctx) {
    const ex = WT.ex(it.exId);
    const set = it.sets[i];
    const st = set.stages[k];
    const recSt = ctx.rec && ctx.rec.stages && ctx.rec.kind === set.type ? ctx.rec.stages[k] : null;
    const prevSeq = it.sets.slice(0, i).reverse().find((x) => x.done && x.type === set.type && x.stages && x.stages[k] && x.stages[k].done);
    const lg = ctx.last && ctx.last.groups && ctx.last.groups.length ? ctx.last.groups[Math.min(i, ctx.last.groups.length - 1)] : null;
    const ls = lg ? lg[k] : null;
    const before = k > 0 ? set.stages[k - 1] : null;
    // If the stage before was logged at a different load than last time, follow today's load instead.
    const chainBroken = before && before.done && lg && lg[k - 1] && +lg[k - 1].w !== +before.w;
    let w = '';
    if (it.recApplied && recSt && recSt.w > 0) w = recSt.w;
    else if (prevSeq) w = prevSeq.stages[k].w;
    else if (ls && !chainBroken) w = ls.w;
    if ((w === '' || w == null) && k > 0) w = WT.stageLoad(ex, val(before, 'w', stageDefaults(it, i, k - 1, ctx)), set.type);
    const r = st.tr || (recSt && recSt.r) || (ls && ls.r) || it.repMax;
    return { w: w == null ? '' : w, r };
  }
  /** Stage being logged in a staged set: the one the user picked, else the first not yet logged. */
  function stageIndex(it, i) {
    const set = it.sets[i];
    const sel = typeof it.stageSel === 'string' && it.stageSel.split(':');
    if (sel && +sel[0] === i && set.stages[+sel[1]]) return +sel[1];
    return set.stages.findIndex((st) => !st.done);
  }
  function stagedSummary(it, i, ctx) {
    const u = WT.db.profile.unit;
    const set = it.sets[i];
    let anyW = false;
    const parts = set.stages
      .map((st, k) => {
        if (set.done && !st.done) return null;
        const d = stageDefaults(it, i, k, ctx);
        const w = val(st, 'w', d);
        if (w !== '') anyW = true;
        return `${w === '' ? '—' : WT.fmtNum(+w)}×${val(st, 'r', d)}`;
      })
      .filter(Boolean);
    return parts.join(' → ') + (anyW ? ' ' + u : '');
  }
  function stagedEditor(it, i, ctx, field) {
    const ex = WT.ex(it.exId);
    const u = WT.db.profile.unit;
    const set = it.sets[i];
    const info = WT.STAGED[set.type];
    const cur = stageIndex(it, i);
    const doneN = set.stages.filter((st) => st.done).length;
    const lines = set.stages
      .map((st, k) => {
        const d = stageDefaults(it, i, k, ctx);
        const w = val(st, 'w', d);
        const fresh = WT.ui.justSet === `${it.uid}:${i}:${k}`;
        const cls = `${st.done ? 'done' : 'todo'} ${k === cur ? 'editing' : ''} ${fresh ? 'fresh' : ''}`;
        const dir = k ? `<span class="dir" aria-hidden="true">${I(set.type === 'drop' ? 'trendDown' : 'trendUp', 13)}</span>` : '';
        return `<button class="set-line stage ${cls}" data-act="woStageSel" data-uid="${it.uid}" data-i="${i}" data-k="${k}" aria-label="Stage ${k + 1}${st.done ? ', logged' : ''}" ${k === cur ? 'aria-current="step"' : ''}><span class="sn">${k + 1}</span><span class="sv">${dir}${w === '' ? '—' : WT.fmtNum(+w) + ' ' + u} × ${val(st, 'r', d)}</span><span class="ck">${st.done ? I('check', 13) : ''}</span></button>`;
      })
      .join('');
    let fields = '', warn = '';
    if (cur >= 0) {
      const st = set.stages[cur];
      const d = stageDefaults(it, i, cur, ctx);
      fields = `<div class="fields mt12">${field('w', u, 1, 'decimal', cur, val(st, 'w', d))}${field('r', 'reps', 1, 'numeric', cur, val(st, 'r', d))}</div>`;
      if (cur > 0) {
        const pw = +val(set.stages[cur - 1], 'w', stageDefaults(it, i, cur - 1, ctx));
        const cw = +val(st, 'w', d);
        if (pw > 0 && cw > 0 && (set.type === 'drop' ? cw >= pw : cw <= pw))
          warn = `<p class="stage-warn">${I('info', 14)}<span>${set.type === 'drop' ? `Not lighter than stage ${cur} — a drop set lowers the weight each stage.` : `Not heavier than stage ${cur} — a build-up set adds weight each stage.`}</span></p>`;
      }
    }
    const st = cur >= 0 ? set.stages[cur] : null;
    let primary;
    if (st && !st.done) primary = `<button class="btn btn-primary btn-lg btn-block complete" data-act="woStageCheck" data-uid="${it.uid}" data-i="${i}" data-k="${cur}">${I('check', 19)}Log stage ${cur + 1}</button>`;
    else if (!set.done) primary = `<button class="btn btn-primary btn-lg btn-block complete" data-act="woStageFinish" data-uid="${it.uid}" data-i="${i}">${I('check', 19)}Complete set</button>`;
    else primary = `<div class="row complete" style="gap:8px"><button class="btn btn-secondary btn-lg grow" data-act="woUndoSet" data-uid="${it.uid}" data-i="${i}">Mark not done</button><button class="btn btn-primary btn-lg grow" data-act="woStageDone" data-uid="${it.uid}">Save</button></div>`;
    const lg = ctx.last && ctx.last.groups && ctx.last.groups.length ? ctx.last.groups[Math.min(i, ctx.last.groups.length - 1)] : null;
    const a = `data-uid="${it.uid}" data-i="${i}"`;
    return `<div class="editor staged ${set.type}">
        <div class="editor-label"><span>${set.done ? `Edit ${info.name.toLowerCase()} ${i + 1}` : `${info.name} ${i + 1} of ${it.sets.length}`}${cur >= 0 ? ` · Stage ${cur + 1} of ${set.stages.length}` : ''}</span>${lg ? `<span class="t3">Last ${lg.map((x) => `${WT.fmtNum(x.w)}×${x.r}`).join(' → ')}</span>` : ''}</div>
        <p class="stage-hint">${I(set.type === 'drop' ? 'trendDown' : 'trendUp', 14)}<span>${info.verb} · ${info.rest}</span></p>
        <div class="sets stages">${lines}</div>
        ${fields}${warn}
        ${primary}
        <div class="stage-actions">
          <button class="btn btn-plain btn-sm" data-act="woStageAdd" ${a}>${I('plus', 15)}Add stage</button>
          ${set.stages.length > 1 && cur >= 0 ? `<button class="btn btn-plain btn-sm" data-act="woStageRemove" ${a} data-k="${cur}">Remove stage ${cur + 1}</button>` : ''}
          ${!set.done && doneN && st && !st.done ? `<button class="btn btn-plain btn-sm" data-act="woStageFinish" ${a}>End set after ${doneN} stage${doneN === 1 ? '' : 's'}</button>` : ''}
        </div>
      </div>`;
  }

  V.workout = function () {
    const a = WT.db.active;
    if (!a)
      return `<div class="page"><div class="head"><h1 class="large-title">Train</h1><p class="sub">No workout in progress.</p></div>
        <div class="row wrap" style="gap:10px">
          ${WT.db.draft ? `<button class="btn btn-primary btn-lg" data-act="startDraft">Start ${esc(WT.db.draft.title)}</button>` : `<a class="btn btn-primary btn-lg" href="#/generate">${I('sparkles', 18)}Generate workout</a>`}
          <button class="btn btn-secondary btn-lg" data-act="startEmpty">Empty workout</button>
          <button class="btn btn-plain btn-lg" data-act="logRun">Log a run</button>
        </div></div>`;
    const done = doneSets(a), total = totalSets(a);
    const it = currentItem(a);
    const ask = a.askEffort && actItem(a.askEffort);

    const next = a.exercises
      .map((e, k) => {
        const ex = WT.ex(e.exId);
        if (!ex) return '';
        const d = e.sets.filter((s) => s.done).length;
        const complete = e.sets.length && d === e.sets.length;
        const cls = e.skipped ? 'skipped' : complete ? 'done' : e === it ? 'current' : '';
        return `<button class="next-row ${cls}" data-act="woFocus" data-uid="${e.uid}">
          <span class="state">${complete ? I('check', 13) : k + 1}</span>
          <div style="min-width:0"><div class="ti ellipsis">${esc(WT.itemName(e))}</div><div class="su">${e.skipped ? 'Skipped' : H.target({ sets: e.targetSets, repMin: e.repMin, repMax: e.repMax, intensity: e.intensity, stageCount: e.stageCount }, ex)}${WT.techOf(e, null) ? ` · ${esc(WT.TECH[WT.techOf(e, null).id].name)}` : ''}${e.superset ? ` · Superset ${e.superset}` : ''}</div></div>
          <span class="cnt">${e.skipped ? '' : `${d}/${e.sets.length}`}</span></button>`;
      })
      .join('');

    return `<div class="page">
      <div class="train-head"><div><div class="footnote t3">${esc(WT.typeName(a.type))}</div><h1 class="title2">${esc(a.title)}</h1></div>
        <div class="row" style="gap:6px"><span class="clock t2" id="woClock" style="margin-right:8px">${WT.fmtClock((Date.now() - new Date(a.startedAt)) / 1000)}</span>
          <button class="icon-btn" data-act="woTimerMenu" title="Rest timer" aria-label="Rest timer">${I('timer', 18)}</button>
          <button class="btn btn-primary" data-act="woFinish">Finish</button></div></div>
      <div class="progress" role="progressbar" aria-label="Sets completed" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${total}"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
      <div class="footnote t3 tnum mt8">${done} of ${total} sets</div>
      ${ask ? (ask.trial && ask.trialOk == null ? trialPrompt(ask) : effortPrompt(ask)) : ''}
      <div class="mt16">${it ? current(it, a) : `<div class="empty"><h3>Empty workout</h3><p>Add an exercise to start logging.</p></div>`}</div>
      <section class="section">
        <div class="section-title"><h2>Exercises</h2><button class="btn-link footnote" data-act="openAdd" data-ctx="active">Add</button></div>
        <div class="list">${next}</div>
      </section>
      <section class="section">
        <textarea class="input" data-in="sessionNotes" placeholder="Workout notes — Forge learns from what you write here" style="min-height:72px">${esc(a.notes || '')}</textarea>
        <button class="btn btn-primary btn-lg btn-block mt16" data-act="woFinish">Finish workout</button>
        <div style="text-align:center" class="mt12"><button class="btn btn-plain btn-sm" data-act="woDiscard">Discard workout</button></div>
      </section>
    </div>`;
  };

  /** After a trial of a joint-friendly modification: did it work? The answer shapes future plans. */
  function trialPrompt(it) {
    return `<div class="effort trial fade-in"><span>How did your <span class="strong" style="color:var(--text)">${esc(WT.JOINT_NAMES[it.trial.joint])}</span> feel on ${esc(WT.itemName(it))}?</span>${H.seg([['1', 'Fine'], ['0', 'Not good']], '', 'woTrial', it.uid)}<button class="icon-btn sm" data-act="dismissEffort" aria-label="Answer later">${I('x', 15)}</button></div>`;
  }
  function trialRow(it) {
    if (!it.trial) return '';
    const j = esc(WT.JOINT_NAMES[it.trial.joint]);
    if (it.trialOk != null) return `<p class="footnote t2 mt12">${I('check', 13)} Noted: ${esc((WT.modOf(WT.ex(it.exId), it.variation) || { name: 'this version' }).name.toLowerCase())} ${it.trialOk ? 'works' : 'doesn’t work'} for your ${j}.</p>`;
    return `<div class="row between wrap mt12" style="gap:8px"><span class="footnote t2">Trial — how did your ${j} feel?</span>${H.seg([['1', 'Fine'], ['0', 'Not good']], '', 'woTrial', it.uid)}</div>`;
  }
  A.woTrial = (d) => {
    const it = actItem(d.k);
    if (!it || !it.trial) return;
    it.trialOk = d.v === '1';
    WT.recordTrial(it.trial.joint, it.exId, it.variation, it.trialOk);
    WT.save();
    WT.rerender();
    WT.toast(it.trialOk ? 'Good to know — it can come back in future plans' : 'Noted — Forge will try something else next time');
  };
  function effortPrompt(it) {
    const ex = WT.ex(it.exId);
    return `<div class="effort fade-in"><span>How did <span class="strong" style="color:var(--text)">${esc(ex.name)}</span> feel?</span>${H.seg([['easy', 'Easy'], ['good', 'Solid'], ['hard', 'Hard']], it.effort || '', 'woEffort', it.uid)}<button class="icon-btn sm" data-act="dismissEffort" aria-label="Dismiss">${I('x', 15)}</button></div>`;
  }

  function current(it, a) {
    const ex = WT.ex(it.exId);
    if (!ex) return '';
    const tt = WT.trackType(ex);
    const u = WT.db.profile.unit;
    const ctx = histCtx(it, a);
    const { last, rec } = ctx;
    const ei = editIndex(it);
    const secUnit = tt === 'time' || ex.unit === 'sec';
    const allDone = it.sets.length && it.sets.every((s) => s.done);
    const fmt = (s, d) => {
      if (tt === 'cardio') return `${WT.fmtRunTime(val(s, 'time', d)) || '–'}${val(s, 'dist', d) ? ' · ' + val(s, 'dist', d) + ' mi' : ''}`;
      if (tt === 'time') return `${val(s, 'r', d)} s`;
      const w = +val(s, 'w', d);
      if (tt === 'reps') return `${w ? '+' + WT.fmtNum(w) + ' ' + u + ' × ' : ''}${val(s, 'r', d)} reps`;
      return `${val(s, 'w', d) === '' ? '—' : WT.fmtNum(w) + ' ' + u} × ${val(s, 'r', d)}${secUnit ? 's' : ''}`;
    };

    const setLines = it.sets
      .map((s, i) => {
        if (WT.isStagedSet(s)) {
          const cls = `${s.done ? 'done' : 'todo'} ${i === ei ? 'editing' : ''} ${WT.ui.justSet === it.uid + ':' + i ? 'fresh' : ''}`;
          return `<button class="set-line ${cls}" data-act="woEditSet" data-uid="${it.uid}" data-i="${i}" aria-label="${WT.STAGED[s.type].name} ${i + 1}"><span class="sn">${i + 1}</span><span class="sv">${stagedSummary(it, i, ctx)}</span><span class="ck">${s.done ? I('check', 13) : ''}</span></button>`;
        }
        const d = defaults(it, i, ctx);
        const editing = i === ei;
        const fresh = WT.ui.justSet === it.uid + ':' + i;
        const cls = `${s.done ? 'done' : 'todo'} ${editing ? 'editing' : ''} ${fresh ? 'fresh' : ''}`;
        return `<button class="set-line ${cls}" data-act="woEditSet" data-uid="${it.uid}" data-i="${i}" aria-label="Set ${i + 1}"><span class="sn">${i + 1}</span><span class="sv">${fmt(s, d)}${s.done && WT.miniSummary(s, it) ? ` <span class="mini-sum">${esc(WT.miniSummary(s, it))}</span>` : ''}${techMark(it, s)}</span><span class="ck">${s.done ? I('check', 13) : ''}</span></button>`;
      })
      .join('');

    let editor = '';
    if (ei >= 0 && WT.isStagedSet(it.sets[ei])) {
      const stField = (f, label, step, mode, k, v) => `<div class="field-num">
          <button data-act="adj" data-uid="${it.uid}" data-i="${ei}" data-k="${k}" data-f="${f}" data-d="-1" aria-label="Decrease ${label}">${I('minus', 20)}</button>
          <input type="text" inputmode="${mode}" data-in="setVal" data-uid="${it.uid}" data-i="${ei}" data-k="${k}" data-f="${f}" value="${esc(v)}" aria-label="Stage ${k + 1} ${label}" autocomplete="off">
          <span class="u">${label}</span>
          <button data-act="adj" data-uid="${it.uid}" data-i="${ei}" data-k="${k}" data-f="${f}" data-d="1" aria-label="Increase ${label}">${I('plus', 20)}</button></div>`;
      editor = stagedEditor(it, ei, ctx, stField);
    } else if (ei >= 0) {
      const s = it.sets[ei];
      const d = defaults(it, ei, ctx);
      const field = (f, label, step, mode) => `<div class="field-num">
          <button data-act="adj" data-uid="${it.uid}" data-i="${ei}" data-f="${f}" data-d="-1" aria-label="Decrease ${label}">${I('minus', 20)}</button>
          <input type="text" inputmode="${mode || 'decimal'}" data-in="setVal" data-uid="${it.uid}" data-i="${ei}" data-f="${f}" value="${esc(val(s, f, d))}" aria-label="${label}" autocomplete="off">
          <span class="u">${label}</span>
          <button data-act="adj" data-uid="${it.uid}" data-i="${ei}" data-f="${f}" data-d="1" aria-label="Increase ${label}">${I('plus', 20)}</button></div>`;
      let fields;
      if (tt === 'cardio') {
        const tv = val(s, 'time', d);
        const secs = tv === '' || tv == null ? null : Math.round(+tv * 60);
        const part = (p, v, label) => `<input type="text" inputmode="numeric" data-in="runTime" data-part="${p}" data-uid="${it.uid}" data-i="${ei}" value="${v}" aria-label="${label}" autocomplete="off">`;
        const time = `<div class="field-num time">
            <button data-act="adj" data-uid="${it.uid}" data-i="${ei}" data-f="time" data-d="-1" aria-label="One minute less">${I('minus', 20)}</button>
            <div class="hms">${part('m', secs == null ? '' : Math.floor(secs / 60), 'Minutes')}<span class="colon">:</span>${part('s', secs == null ? '' : String(secs % 60).padStart(2, '0'), 'Seconds')}</div>
            <span class="u">min : sec</span>
            <button data-act="adj" data-uid="${it.uid}" data-i="${ei}" data-f="time" data-d="1" aria-label="One minute more">${I('plus', 20)}</button></div>`;
        fields = `<div class="fields one">${time}${field('dist', 'miles')}</div>`;
      }
      else if (tt === 'time') fields = `<div class="fields one">${field('r', 'seconds', 1, 'numeric')}</div>`;
      else if (ex.load === 'bw') fields = `<div class="fields one">${field('r', 'reps', 1, 'numeric')}</div>`;
      else fields = `<div class="fields">${field('w', tt === 'reps' ? 'added ' + u : u)}${field('r', secUnit ? 'seconds' : 'reps', 1, 'numeric')}</div>`;
      const editingDone = s.done;
      editor = `<div class="editor">
        <div class="editor-label"><span>${editingDone ? 'Edit set ' + (ei + 1) : 'Set ' + (ei + 1) + ' of ' + it.sets.length}</span>${lastLabel(it, ei, ctx, fmt)}</div>
        ${techCue(it, ei)}
        ${fields}
        ${miniEditor(it, ei, ctx, d)}
        ${
          editingDone
            ? `<div class="row complete" style="gap:8px"><button class="btn btn-secondary btn-lg grow" data-act="woUndoSet" data-uid="${it.uid}" data-i="${ei}">Mark not done</button><button class="btn btn-primary btn-lg grow" data-act="woCheck" data-uid="${it.uid}" data-i="${ei}">Save</button></div>`
            : `<button class="btn btn-primary btn-lg btn-block complete" data-act="woCheck" data-uid="${it.uid}" data-i="${ei}">${I('check', 19)}Complete set</button>`
        }</div>`;
    } else if (allDone) {
      const nxt = a.exercises.find((e) => !e.skipped && e.sets.some((s) => !s.done));
      editor = `<div class="editor"><div class="row between wrap" style="gap:12px"><span class="strong accent">${I('check', 16).replace('<svg', '<svg style="display:inline;vertical-align:-3px;margin-right:6px"')}Exercise complete</span>
        ${nxt ? `<button class="btn btn-primary" data-act="woFocus" data-uid="${nxt.uid}">Next: ${esc(WT.ex(nxt.exId).name)}</button>` : `<button class="btn btn-primary" data-act="woFinish">Finish workout</button>`}</div>${trialRow(it)}</div>`;
    }

    const recIcon = { increase: 'trendUp', progress: 'trendUp', decrease: 'trendDown', hold: 'equal', reps: 'plus', return: 'refresh' }[rec.action] || 'info';
    const lastTop = last ? last.metrics.topWeight : null;
    const canApply = rec.stages
      ? rec.stages.some((x) => x.w > 0)
      : (rec.weight != null && rec.weight !== lastTop && (tt === 'weight' || (tt === 'reps' && rec.weight > 0))) || (rec.addLoad && tt === 'reps');
    const advice =
      allDone || it.skipped
        ? ''
        : `<div class="advice ${rec.action}"><span class="ic">${I(recIcon, 17)}</span><div class="grow"><div class="h">${esc(rec.headline)}</div>
          <details><summary>Why</summary>${rec.reasons.map((r) => `<p>${esc(r)}</p>`).join('')}</details></div>
          ${canApply ? (it.recApplied ? `<span class="applied">Applied</span>` : `<button class="btn btn-secondary btn-sm" data-act="woApplyRec" data-uid="${it.uid}">Apply</button>`) : ''}</div>`;

    return `<div class="panel cur" id="ex-${it.uid}">
      <div class="cur-top"><div class="grow">
          ${it.superset ? `<div class="cur-over">Superset ${it.superset}</div>` : ''}
          <h2><button data-act="exDetail" data-id="${ex.id}">${esc(ex.name)}</button></h2>
          <div class="cur-meta"><span class="rx">${H.target({ sets: it.targetSets, repMin: it.repMin, repMax: it.repMax, intensity: it.intensity, stageCount: it.stageCount }, ex)}</span>${(ex.mods || []).length ? `<button class="var-tag" data-act="pickVariation" data-ctx="active" data-uid="${it.uid}" aria-label="Variation: ${esc((WT.modOf(ex, it.variation) || { name: 'As written' }).name)}. Change">${esc((WT.modOf(ex, it.variation) || { name: 'As written' }).name)}</button>` : ''}${it.rest ? `<span>${WT.fmtClock(it.rest)} rest</span>` : ''}${H.intensity(it.intensity, 'pickIntensity', it.uid, 'active')}${WT.techTagHtml(it, 'active')}</div>
        </div>
        <div class="row" style="gap:0;margin:-6px -8px 0 0">
          <button class="icon-btn" data-act="openSwap" data-ctx="active" data-uid="${it.uid}" title="Swap" aria-label="Swap exercise">${I('swap', 18)}</button>
          <button class="icon-btn" data-act="woMenu" data-uid="${it.uid}" aria-label="More options">${I('more', 19)}</button>
        </div></div>
      ${WT.db.profile.trainDemos !== false ? `<div class="cur-demo">${H.demo(ex.id, 'md', { variation: it.variation })}${H.demoCredit(ex.id, it.variation)}</div>` : ''}
      ${advice}
      <div class="sets">${setLines}</div>
      ${editor}
      ${it.showNotes || it.notes ? `<textarea class="input mt12" style="min-height:60px" data-in="exNotes" data-uid="${it.uid}" placeholder="Notes for this exercise — e.g. “too easy”, “hard on my wrists”, “love these”. Future workouts adapt.">${esc(it.notes || '')}</textarea>` : ''}
    </div>`;
  }
  function fmtSets(sets, tt, ex) {
    if (sets.some((s) => s.g != null)) {
      const plain = sets.filter((s) => s.g == null);
      const groups = [];
      sets.forEach((s) => s.g != null && (groups[s.g] = groups[s.g] || []).push(s));
      const staged = groups.map((g) => g.map((s) => `${WT.fmtNum(s.w)}×${s.r}`).join(' → ')).join(' · ');
      return plain.length ? fmtSets(plain, tt, ex) + ' · ' + staged : staged;
    }
    if (tt === 'cardio') return sets.map((s) => `${WT.fmtRunTime(s.time) || '–'}${s.dist ? ' · ' + s.dist + ' mi' : ''}`).join(', ');
    if (tt === 'time' || (ex && ex.unit === 'sec' && !sets.some((s) => s.w))) return sets.map((s) => s.r + 's').join(', ');
    const allSameW = sets.every((s) => s.w === sets[0].w);
    if (!sets[0].w && allSameW) return sets.map((s) => s.r).join(', ') + ' reps';
    if (allSameW) return `${WT.fmtNum(sets[0].w)} × ${sets.map((s) => s.r).join(', ')}`;
    return sets.map((s) => `${WT.fmtNum(s.w)}×${s.r}`).join(', ');
  }
  WT.fmtSets = fmtSets;

  const ctxFor = (it) => histCtx(it, WT.db.active);
  /** Step a value up/down: dumbbells move to the next one you own; reps by one. */
  function stepValue(ex, f, v, dir) {
    v = +v || 0;
    if (f === 'r') return Math.max(0, v + dir * (WT.trackType(ex) === 'time' ? 5 : 1));
    if (f === 'time') return Math.max(0, WT.round(v + dir, 4));
    if (f === 'dist') return Math.max(0, WT.round(v + dir * 0.1, 1));
    if (ex.load === 'db') {
      const ws = WT.dumbbellWeights();
      if (dir > 0) return ws.find((x) => x > v + 1e-6) != null ? ws.find((x) => x > v + 1e-6) : v;
      const below = ws.filter((x) => x < v - 1e-6);
      return below.length ? below[below.length - 1] : 0;
    }
    const p = WT.db.profile;
    const step = ex.load === 'cable' || ex.load === 'machine' ? +p.cableStep || 5 : ex.load === 'mb' ? 2 : p.unit === 'kg' ? 2.5 : 5;
    return Math.max(0, WT.round(v + dir * step, 2));
  }
  A.adj = (d) => {
    const it = actItem(d.uid);
    const staged = d.k != null && d.k !== '' && WT.isStagedSet(it.sets[+d.i]);
    const s = staged ? it.sets[+d.i].stages[+d.k] : it.sets[+d.i];
    if (!s) return;
    const cur = val(s, d.f, staged ? stageDefaults(it, +d.i, +d.k, ctxFor(it)) : defaults(it, +d.i, ctxFor(it)));
    s[d.f] = String(stepValue(WT.ex(it.exId), d.f, cur, +d.d));
    WT.save();
    WT.rerender();
  };
  WT.I.setVal = (el) => {
    const it = actItem(el.dataset.uid);
    if (!it) return;
    const v = el.value.replace(',', '.').replace(/[^0-9.]/g, '');
    if (v !== el.value) el.value = v;
    const set = it.sets[+el.dataset.i];
    const k = el.dataset.k;
    const target = k != null && k !== '' && WT.isStagedSet(set) ? set.stages[+k] : set;
    if (target) target[el.dataset.f] = v;
    WT.save();
  };
  /** Run time typed as minutes and seconds; stored as decimal minutes (unchanged data format). */
  WT.I.runTime = (el) => {
    const it = actItem(el.dataset.uid);
    if (!it) return;
    const v = el.value.replace(/[^0-9]/g, '');
    if (v !== el.value) el.value = v;
    const wrap = el.closest('.hms');
    const m = wrap.querySelector('[data-part="m"]').value, sec = wrap.querySelector('[data-part="s"]').value;
    const set = it.sets[+el.dataset.i];
    set.time = m === '' && sec === '' ? '' : String(WT.round(((+m || 0) * 60 + (+sec || 0)) / 60, 4));
    WT.save();
  };
  WT.I.exNotes = (el) => {
    const it = actItem(el.dataset.uid);
    if (it) {
      it.notes = el.value;
      WT.save();
    }
  };
  WT.I.sessionNotes = (el) => {
    if (WT.db.active) {
      WT.db.active.notes = el.value;
      WT.save();
    }
  };
  A.woFocus = (d) => {
    WT.db.active.focus = d.uid;
    const it = actItem(d.uid);
    if (it.skipped) it.skipped = false;
    it.edit = null;
    WT.save();
    WT.rerender();
    const el = document.getElementById('ex-' + d.uid);
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  A.woEditSet = (d) => {
    const it = actItem(d.uid);
    const i = +d.i;
    it.edit = it.sets[i].done || i !== it.sets.findIndex((s) => !s.done) ? i : null;
    it.stageSel = null;
    WT.save();
    WT.rerender();
  };
  A.woUndoSet = (d) => {
    const it = actItem(d.uid);
    it.sets[+d.i].done = false;
    it.edit = null;
    it.stageSel = null;
    WT.ui.justSet = null;
    WT.save();
    WT.rerender();
  };
  A.woCheck = (d) => {
    WT.unlockAudio();
    const it = actItem(d.uid);
    const ex = WT.ex(it.exId);
    const tt = WT.trackType(ex);
    const i = +d.i;
    const s = it.sets[i];
    const df = defaults(it, i, ctxFor(it));
    ['w', 'r', 'time', 'dist'].forEach((f) => {
      if ((s[f] === '' || s[f] == null) && df[f] !== '' && df[f] != null) s[f] = String(df[f]);
    });
    if (tt === 'weight' && (s.w === '' || s.w == null)) return WT.toast('Enter the weight', 'error');
    if (tt !== 'cardio' && !(+s.r > 0)) return WT.toast(tt === 'time' ? 'Enter seconds held' : 'Enter reps', 'error');
    if (tt === 'cardio' && !(+s.time > 0) && !(+s.dist > 0)) return WT.toast('Enter time or distance', 'error');
    // Rest-pause / mechanical-drop mini-sets are logged with the set (blank rows take their shown value; 0 = not done)
    if (Array.isArray(s.mini) && WT.techUsesMini(WT.techOf(it, s))) {
      const at = new Date().toISOString();
      s.mini.forEach((m, k) => {
        if (m.r === '' || m.r == null) m.r = String(miniDefault(it, i, k, ctxFor(it), df));
        m.done = +m.r > 0;
        if (m.done) m.at = m.at || at;
      });
    }
    completeSet(it, i);
  };
  /** Mark set i done and run the shared flow: rest timer, superset alternation, next exercise. */
  function completeSet(it, i) {
    const a = WT.db.active;
    const tt = WT.trackType(WT.ex(it.exId));
    const s = it.sets[i];
    const wasEditing = s.done;
    s.done = true;
    s.at = s.at || new Date().toISOString();
    it.edit = null;
    it.stageSel = null;
    if (wasEditing) {
      WT.save();
      WT.rerender();
      return WT.toast('Set updated');
    }
    WT.ui.justSet = it.uid + ':' + i;
    a.askEffort = null;
    if (tt !== 'cardio' && !WT.isStagedSet(s) && s.w !== '') it.sets.slice(i + 1).forEach((x) => !x.done && !WT.isStagedSet(x) && (x.w === '' || x.w == null) && (x.w = s.w));
    const exComplete = it.sets.every((x) => x.done);
    const remaining = a.exercises.some((e) => !e.skipped && e.sets.some((x) => !x.done));

    // Supersets alternate: go to the partner that's behind; rest once the round is complete
    let rest = it.rest && tt !== 'cardio';
    if (it.superset) {
      const group = a.exercises.filter((e) => e.superset === it.superset && !e.skipped && e.sets.some((x) => !x.done));
      const doneOf = (e) => e.sets.filter((x) => x.done).length;
      const behind = group.filter((e) => e !== it && doneOf(e) < doneOf(it));
      if (behind.length) {
        a.focus = behind[0].uid;
        rest = false;
        WT.toast('Now ' + WT.ex(behind[0].exId).name);
      } else if (group.length) a.focus = group.sort((x, y) => doneOf(x) - doneOf(y))[0].uid;
    }
    if (exComplete) {
      if (tt !== 'cardio') a.askEffort = it.uid;
      const nxt = a.exercises.find((e) => !e.skipped && e.sets.some((x) => !x.done) && (!it.superset || e.superset !== it.superset || true));
      if (nxt && (!it.superset || !a.exercises.some((e) => e.superset === it.superset && e.sets.some((x) => !x.done)))) a.focus = nxt.uid;
    }
    if (!remaining) {
      rest = false;
      WT.toast('All sets done — finish when you’re ready');
    }
    if (rest) WT.startTimer(exComplete ? Math.min(it.rest, 120) : it.rest, exComplete ? 'Next exercise' : 'Rest');
    WT.save();
    WT.rerender();
  }

  /* Stage actions (drop / build-up sets) */
  A.woStageSel = (d) => {
    const it = actItem(d.uid);
    it.stageSel = `${+d.i}:${+d.k}`;
    if (it.sets[+d.i].done) it.edit = +d.i;
    WT.save();
    WT.rerender();
  };
  A.woStageCheck = (d) => {
    WT.unlockAudio();
    const it = actItem(d.uid);
    const i = +d.i, k = +d.k;
    const set = it.sets[i];
    const st = set && set.stages[k];
    if (!st) return;
    const df = stageDefaults(it, i, k, ctxFor(it));
    ['w', 'r'].forEach((f) => (st[f] === '' || st[f] == null) && df[f] !== '' && df[f] != null && (st[f] = String(df[f])));
    if (st.w === '' || st.w == null) return WT.toast('Enter the weight', 'error');
    if (!(+st.r > 0)) return WT.toast('Enter reps', 'error');
    st.done = true;
    st.at = st.at || new Date().toISOString();
    it.stageSel = null;
    WT.ui.justSet = `${it.uid}:${i}:${k}`;
    if (!set.done && set.stages.every((x) => x.done)) return completeSet(it, i);
    if (!set.done && set.type === 'buildup' && it.stageRest > 0) WT.startTimer(it.stageRest, 'Rest · stage ' + (set.stages.findIndex((x) => !x.done) + 1));
    WT.save();
    WT.rerender();
  };
  /** End a sequence early (or complete it after edits): keeps the logged stages, unlogged ones are dropped on save. */
  A.woStageFinish = (d) => {
    const it = actItem(d.uid);
    const set = it.sets[+d.i];
    if (!set.stages.some((x) => x.done)) return WT.toast('Log at least one stage', 'error');
    completeSet(it, +d.i);
  };
  A.woStageDone = (d) => {
    const it = actItem(d.uid);
    it.edit = null;
    it.stageSel = null;
    WT.save();
    WT.rerender();
  };
  /** Add / remove a stage. The new count carries to later sets of this exercise that have no stage logged yet. */
  function restage(it, i, n) {
    it.stageCount = n;
    it.sets.forEach((x, j) => {
      if (j <= i || x.done || !WT.isStagedSet(x) || x.stages.some((st) => st.done)) return;
      x.stages = WT.newSet(it, n).stages;
    });
  }
  A.woStageAdd = (d) => {
    const it = actItem(d.uid);
    const i = +d.i;
    const set = it.sets[i];
    const n = set.stages.length + 1;
    const tr = WT.stageReps(set.type, n, it.repMin, it.repMax)[n - 1];
    set.stages.push({ w: '', r: '', tr: set.type === 'drop' ? Math.max(tr, +set.stages[n - 2].tr || 0) : Math.min(tr, +set.stages[n - 2].tr || tr), done: false });
    restage(it, i, n);
    it.stageSel = `${i}:${n - 1}`;
    if (set.done) it.edit = i;
    WT.save();
    WT.rerender();
  };
  A.woStageRemove = (d) => {
    const it = actItem(d.uid);
    const i = +d.i, k = +d.k;
    const set = it.sets[i];
    if (!set || set.stages.length < 2) return;
    set.stages.splice(k, 1);
    restage(it, i, set.stages.length);
    it.stageSel = null;
    if (set.done) it.edit = i;
    WT.save();
    WT.rerender();
  };
  A.dismissEffort = () => {
    WT.db.active.askEffort = null;
    WT.save();
    WT.rerender();
  };
  A.woEffort = (d) => {
    const it = actItem(d.k);
    it.effort = it.effort === d.v ? null : d.v;
    WT.db.active.askEffort = null;
    WT.save();
    WT.rerender();
  };
  A.woApplyRec = (d) => {
    const it = actItem(d.uid);
    const rec = WT.recommend(it.exId, planOf(it), WT.db.active.id);
    if (rec.stages) {
      it.sets.forEach((s) => !s.done && WT.isStagedSet(s) && s.stages.forEach((st, k) => !st.done && rec.stages[k] && rec.stages[k].w > 0 && (st.w = String(rec.stages[k].w))));
      it.recApplied = true;
      WT.save();
      WT.rerender();
      return WT.toast('Stage loads set');
    }
    const w = rec.weight != null ? rec.weight : rec.addLoad || null;
    if (w == null) return;
    it.sets.forEach((s) => {
      if (!s.done) s.w = String(w);
    });
    it.recApplied = true;
    WT.save();
    WT.rerender();
    WT.toast(`Set to ${WT.fmtNum(w)} ${WT.db.profile.unit}`);
  };
  // In a superset a set is a round: adding or removing one applies to every exercise in it, so they stay matched
  const roundOf = (it) => (it.superset ? WT.db.active.exercises.filter((e) => e.superset === it.superset) : [it]);
  A.woAddSet = (d) => {
    const it = actItem(d.uid);
    roundOf(it).forEach((e) => {
      const lastSet = e.sets[e.sets.length - 1];
      if (WT.STAGED[e.intensity]) e.sets.push(WT.newSet(e, lastSet && lastSet.stages ? lastSet.stages.length : e.stageCount));
      else e.sets.push(WT.syncSetMini(e, { w: lastSet && !WT.isStagedSet(lastSet) ? lastSet.w : '', r: '', done: false }));
      if (e.superset) e.targetSets = e.sets.length; // the superset's shown prescription follows its rounds
    });
    WT.db.active.focus = it.uid;
    WT.closeSheet(true);
    WT.save();
    WT.rerender();
  };
  A.woRemoveSet = (d) => {
    const it = actItem(d.uid);
    const round = roundOf(it);
    if (round.some((e) => e.sets.length < 2)) return;
    // In a superset only an unlogged round can go (a logged set is never deleted from a partner); on its own the
    // last set goes, as before
    if (round.length > 1 && !round.every((e) => e.sets.some((x) => !x.done))) return WT.toast('An exercise in this superset has every set logged — split the superset to change the others');
    round.forEach((e) => {
      let idx = -1;
      for (let k = e.sets.length - 1; k >= 0; k--)
        if (!e.sets[k].done) {
          idx = k;
          break;
        }
      if (idx < 0) idx = e.sets.length - 1;
      e.sets.splice(idx, 1);
      if (e.superset) e.targetSets = e.sets.length;
      e.edit = null;
    });
    WT.closeSheet(true);
    WT.save();
    WT.rerender();
  };
  A.woNoteToggle = (d) => {
    const it = actItem(d.uid);
    it.showNotes = true;
    WT.db.active.focus = it.uid;
    WT.closeSheet(true);
    WT.save();
    WT.rerender();
    setTimeout(() => {
      const t = document.querySelector(`[data-in="exNotes"][data-uid="${d.uid}"]`);
      if (t) t.focus();
    }, 40);
  };
  A.woSkip = (d) => {
    const a = WT.db.active;
    const it = actItem(d.uid);
    it.skipped = !it.skipped;
    if (it.skipped && a.focus === it.uid) a.focus = null;
    WT.closeSheet(true);
    WT.save();
    WT.rerender();
  };
  A.woMenu = (d) => {
    const it = actItem(d.uid);
    const ex = WT.ex(it.exId);
    const a = WT.db.active;
    const blocks = liveBlocks(a.exercises);
    const bi = blocks.findIndex((b) => b.includes(it));
    const u = `data-uid="${it.uid}"`;
    WT.openSheet(() => ({
      eyebrow: WT.muscleName(ex.primary),
      title: esc(ex.name),
      body: `<div class="list inset">
          ${H.li({ act: 'openSwap', attrs: `data-ctx="active" ${u}`, title: 'Replace exercise', chev: true })}
          ${H.li({ act: 'exDetail', attrs: `data-id="${ex.id}"`, title: 'Video, details and history', chev: true })}
          ${(ex.mods || []).length || ex.easier || ex.harder ? H.li({ act: 'pickVariation', attrs: `data-ctx="active" ${u}`, title: 'Variation', trail: `<span class="footnote t2">${esc((WT.modOf(ex, it.variation) || { name: 'As written' }).name)}</span>`, chev: true }) : ''}
          ${H.li({ act: 'pickIntensity', attrs: `data-ctx="active" ${u}`, title: 'Intensity', trail: `<span class="footnote t2">${WT.INTENSITY_INFO[it.intensity] ? WT.INTENSITY_INFO[it.intensity].name : ''}</span>`, chev: true })}
          ${techMenuRow(it, 'active')}
        </div>
        <div class="list inset mt16">
          ${H.li({ act: 'woAddSet', attrs: u, title: it.superset ? 'Add a round' : 'Add a set', sub: it.superset ? `One more set of each exercise in superset ${it.superset}` : '' })}
          ${it.sets.length > 1 ? H.li({ act: 'woRemoveSet', attrs: u, title: it.superset ? 'Remove a round' : 'Remove a set', sub: it.superset ? `One set fewer of each exercise in superset ${it.superset}` : '' }) : ''}
          ${H.li({ act: 'woNoteToggle', attrs: u, title: 'Add a note' })}
          ${H.li({ act: 'toggleTrainDemos', title: WT.db.profile.trainDemos !== false ? 'Hide demonstrations' : 'Show demonstrations', sub: 'While training' })}
          ${bi > 0 ? H.li({ act: 'woMove', attrs: `${u} data-d="-1"`, title: it.superset ? 'Move superset up' : 'Move up' }) : ''}
          ${bi < blocks.length - 1 ? H.li({ act: 'woMove', attrs: `${u} data-d="1"`, title: it.superset ? 'Move superset down' : 'Move down' }) : ''}
          ${it.superset ? H.li({ act: 'woUnpair', attrs: u, title: 'Split superset' }) : ''}
        </div>
        <div class="list inset mt16">
          ${H.li({ act: 'woSkip', attrs: u, title: it.skipped ? 'Restore exercise' : 'Skip exercise' })}
          ${H.li({ act: 'woRemove', attrs: u, title: 'Remove from workout', cls: 'danger' })}
        </div>`,
    }));
  };
  A.toggleTrainDemos = () => {
    WT.db.profile.trainDemos = WT.db.profile.trainDemos === false;
    WT.save();
    WT.closeSheet(true);
    WT.rerender();
  };
  /** Adjacent items sharing a superset letter form one block; moving an exercise in a superset moves the block. */
  const liveBlocks = (list) => list.reduce((bs, e) => {
    const last = bs[bs.length - 1];
    if (last && e.superset && last[0].superset === e.superset) last.push(e);
    else bs.push([e]);
    return bs;
  }, []);
  A.woMove = (d) => {
    const a = WT.db.active;
    const bs = liveBlocks(a.exercises);
    const i = bs.findIndex((b) => b.some((e) => e.uid === d.uid));
    const j = i + +d.d;
    if (i < 0 || j < 0 || j >= bs.length) return;
    [bs[i], bs[j]] = [bs[j], bs[i]];
    a.exercises = bs.flat();
    fixSupersets(a.exercises);
    WT.closeSheet();
    WT.save();
    WT.rerender();
  };
  function fixSupersets(list) {
    list.forEach((e, k) => {
      if (!e.superset) return;
      const adj = (list[k - 1] && list[k - 1].superset === e.superset) || (list[k + 1] && list[k + 1].superset === e.superset);
      if (!adj) e.superset = null;
    });
  }
  A.woUnpair = (d) => {
    const L = actItem(d.uid).superset;
    WT.db.active.exercises.forEach((e) => {
      if (e.superset === L) e.superset = null;
    });
    WT.closeSheet();
    WT.save();
    WT.rerender();
  };
  A.woRemove = (d) => {
    const a = WT.db.active;
    a.exercises = a.exercises.filter((e) => e.uid !== d.uid);
    if (a.focus === d.uid) a.focus = null;
    fixSupersets(a.exercises);
    WT.closeSheet(true);
    WT.save();
    WT.rerender();
  };
  A.woTimerMenu = () => {
    const p = WT.db.profile;
    WT.openSheet(() => ({
      title: 'Rest timer',
      body: `<p class="t2">Starts automatically after each set. Or start one now.</p>
        <div class="row wrap mt16" style="gap:8px">${[30, 60, 90, 120, 150, 180].map((s) => `<button class="btn btn-secondary tnum" style="min-width:72px" data-act="timerPreset" data-s="${s}">${WT.fmtClock(s)}</button>`).join('')}</div>
        <div class="list inset mt24">${H.li({ title: 'Sound and vibration', trail: H.toggle(p.timerSound, 'toggleSound') })}</div>`,
    }));
  };
  A.timerPreset = (d) => {
    WT.startTimer(+d.s, 'Rest');
    WT.closeSheet();
  };
  A.toggleSound = () => {
    WT.db.profile.timerSound = !WT.db.profile.timerSound;
    WT.save();
    WT.refreshSheet();
  };
  A.startEmpty = () => {
    WT.db.active = { id: WT.uid(), type: 'custom', title: 'Workout', startedAt: new Date().toISOString(), notes: '', exercises: [] };
    WT.save(true);
    WT.rerender();
    A.openAdd({ ctx: 'active' });
  };
  A.woDiscard = () =>
    WT.confirm('Discard workout?', 'All sets logged in this workout will be lost.', 'Discard', () => {
      WT.db.active = null;
      WT.save(true);
      WT.go('dashboard');
    }, true);

  A.woFinish = () => {
    const a = WT.db.active;
    if (!a) return;
    const done = doneSets(a), total = totalSets(a);
    let volume = 0;
    a.exercises.forEach((e) => e.sets.forEach((s) => s.done && (volume += WT.setVolume(s, e))));
    WT.openSheet(() => ({
      title: 'Finish workout?',
      body: `<div class="summary">
          <div class="metric"><div class="v">${WT.fmtDuration((Date.now() - new Date(a.startedAt)) / 1000)}</div><div class="k">Duration</div></div>
          <div class="metric"><div class="v">${done}<small>/ ${total}</small></div><div class="k">Sets</div></div>
          <div class="metric"><div class="v">${WT.fmtNum(volume)}<small>${WT.db.profile.unit}</small></div><div class="k">Volume</div></div></div>
        ${done < total ? `<div class="callout mt24">${I('info', 15)}<span>${plural(total - done, 'unfinished set')} won’t be saved.</span></div>` : ''}`,
      foot: `<button class="btn btn-secondary btn-lg grow" data-act="closeSheet">Keep going</button><button class="btn btn-primary btn-lg grow" data-act="woSave" ${done === 0 ? 'disabled' : ''}>Save workout</button>`,
    }));
  };
  A.woSave = () => {
    const a = WT.db.active;
    a.timer = null;
    const s = WT.finishSession(JSON.parse(JSON.stringify(a)));
    s.exercises.forEach((e) => {
      delete e.showNotes;
      delete e.expanded;
      delete e.edit;
      delete e.stageSel;
    });
    delete s.timer;
    delete s.focus;
    delete s.askEffort;
    WT.db.history.push(s);
    WT.db.active = null;
    WT.ui.justSet = null;
    WT.save(true);
    WT.closeSheet(true);
    WT.go('history', s.id);
    const widget = WT.widgetAfterSave ? WT.widgetAfterSave() : { button: '' }; // js/views-widget.js (opt-in)
    WT.openSheet(() => ({
      title: 'Workout saved',
      body: `<div class="summary">
          <div class="metric"><div class="v">${WT.fmtDuration(s.durationSec)}</div><div class="k">Duration</div></div>
          <div class="metric"><div class="v">${s.totals.sets}</div><div class="k">Sets</div></div>
          <div class="metric"><div class="v">${s.prs.length}</div><div class="k">Personal records</div></div></div>
        ${s.prs.length ? `<div class="list inset mt24">${s.prs.map((r) => H.li({ title: esc(WT.ex(r.exId).name), sub: r.kind, trail: `<span class="tnum strong">${esc(r.value)}</span>` })).join('')}</div>` : `<p class="t2 mt24">Next time, each exercise will suggest where to go from today’s numbers.</p>`}`,
      foot: widget.button ? `${widget.button}<button class="btn btn-primary btn-lg grow" data-act="closeSheet">Done</button>` : `<button class="btn btn-primary btn-lg btn-block" data-act="closeSheet">Done</button>`,
    }));
  };
})();
