/* Views: Progress → Body, Apple Health sync UI, adaptive-training explanations. Logic lives in js/health.js. */
(function () {
  const WT = globalThis.WT;
  const B = WT.health;
  const I = WT.icon, esc = WT.esc, H = WT.h, A = WT.A;
  const DAY = 864e5;
  const ui = () => (WT.ui.body = WT.ui.body || { chart: 'weight', range: 90, cmp: 'weight-fat' });

  /* ───────── Sync status ───────── */
  WT.relTime = function (iso) {
    if (!iso) return 'never';
    const s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return WT.fmtRelDay(iso).replace(/^Today$/, 'today');
  };
  function syncState() {
    const s = WT.db.health.sync;
    const configured = !!B.resolveSource(s.url);
    if (!configured) return { tone: 'off', label: 'Not connected', sub: B.hasHealth() ? 'Measurements were imported by paste or backup. Connect Apple Health to import automatically.' : 'Connect Apple Health to import RENPHO measurements automatically.' };
    if (s.lastStatus === 'error') return { tone: 'bad', label: 'Last sync failed', sub: `${s.lastError || 'Unknown error'} · last success ${WT.relTime(s.lastSuccess)}` };
    if (s.lastStatus === 'empty' || (s.lastSuccess && !s.everReceived))
      return /Unknown measurement/.test(s.lastError || '')
        ? { tone: 'warn', label: 'Connected — wrong kind of samples received', sub: `${s.lastError} The shortcut read the wrong Apple Health type. Update it (Connect → Get the shortcut) or set its Find Health Samples actions to Weight, Body Fat Percentage, Body Mass Index and Lean Body Mass.` }
        : { tone: 'warn', label: 'Connected — no measurements received', sub: `${s.lastError ? s.lastError + ' ' : ''}Check Settings → Health → Data Access & Devices → Shortcuts (Weight, Body Fat %, Lean Body Mass, BMI on), and that the shortcut ran while the iPhone was unlocked.` };
    if (!s.lastSuccess) return { tone: 'off', label: 'Connected — waiting for first sync', sub: 'Forge checks every time it opens.' };
    const r = s.lastResult;
    if (r && r.gap) return { tone: 'warn', label: `Synced ${WT.relTime(s.lastSuccess)} — readings may be missing`, sub: `Nothing arrived between ${WT.fmtDate(r.gap.from, { month: 'short', day: 'numeric' })} and ${WT.fmtDate(r.gap.to, { month: 'short', day: 'numeric' })}. If you weighed in then, run the history shortcut once (or paste) to fill the gap.` };
    const up = s.gistUpdatedAt || (r && r.generatedAt);
    if (up && Date.now() - new Date(up) > 3 * 864e5) return { tone: 'warn', label: `No upload from the shortcut for ${Math.round((Date.now() - new Date(up)) / 864e5)} days`, sub: 'Forge is checking, but the gist hasn’t changed. Open Diagnostics to see each stage.' };
    return { tone: 'ok', label: `Synced ${WT.relTime(s.lastSuccess)}`, sub: r ? `Last import: ${r.added} new, ${r.duplicates} already here${r.rejected ? `, ${r.rejected} skipped` : ''}${r.generatedAt ? ` · shortcut ran ${WT.relTime(r.generatedAt)}` : ''}` : 'Up to date.' };
  }
  WT.bodySyncState = syncState;
  const dot = (tone) => `<span class="sdot ${tone}" aria-hidden="true"></span>`;

  /* ───────── Auto sync on open ───────── */
  // Automatic checks (open, return to foreground, back online) are throttled to one a minute: GitHub
  // allows 60 unauthenticated API requests per hour.
  let lastAuto = 0;
  B.AUTO_INTERVAL = 60e3;
  WT.bodyAutoSync = async function (why) {
    if (!B.resolveSource(WT.db.health.sync.url)) return;
    if (why !== 'manual' && Date.now() - lastAuto < B.AUTO_INTERVAL) return;
    lastAuto = Date.now();
    const r = await B.sync({ force: why === 'manual' });
    const quiet = !!document.querySelector('.scrim') || (WT.ui.route === 'workout' && WT.db.active);
    if (r.status === 'synced') {
      const nb = r.bio ? r.bio.added + r.bio.updated : 0;
      WT.toast(r.added || !nb ? `Imported ${r.added} new measurement${r.added === 1 ? '' : 's'} from Apple Health${nb ? ` · ${nb} heart & activity` : ''}` : `Imported ${nb} new heart & activity value${nb === 1 ? '' : 's'}`, 'good');
      if (!quiet && ['progress', 'dashboard', 'settings', 'generate'].includes(WT.ui.route)) WT.rerender();
    } else if (why === 'manual') {
      WT.toast(r.status === 'unchanged' ? 'Up to date — no new measurements' : r.status === 'empty' ? 'Connected, but no measurements were sent' : r.status === 'error' ? r.error : 'Set up Apple Health first', r.status === 'error' ? 'error' : '');
      if (!quiet) WT.rerender();
    } else if (!quiet && WT.ui.route === 'progress' && (WT.ui.prog || {}).tab === 'body') WT.rerender();
  };
  A.bodySync = () => WT.bodyAutoSync('manual');

  /** Payload in the URL (#health=…) — used when a shortcut opens Forge directly in Safari. */
  WT.bodyImportFromHash = function () {
    const m = location.hash.match(/^#health=(.+)$/);
    if (!m) return null;
    let text = '';
    try {
      text = decodeURIComponent(m[1]);
    } catch (e) {
      text = m[1];
    }
    const r = B.importText(text, 'link');
    history.replaceState(null, '', '#/progress/body');
    WT.ui.prog = Object.assign(WT.ui.prog || {}, { tab: 'body' });
    const got = r.received || (r.bio && r.bio.received);
    setTimeout(() => WT.toast(got ? `Imported ${r.added + (r.bio ? r.bio.added + r.bio.updated : 0)} new (${r.duplicates + (r.bio ? r.bio.duplicates : 0)} already here)` : 'The link contained no measurements', got ? 'good' : 'error'), 300);
    return r;
  };

  /* ───────── Progress → Body ───────── */
  const KIND_TAG = (type) => `<span class="kind ${B.TYPES[type].kind}">${B.KIND_LABEL[B.TYPES[type].kind]}</span>`;
  function tile(type, label, sum, extra) {
    if (!sum) return '';
    const big = sum.a7 != null ? sum.a7 : sum.latest.v;
    const ch = sum.change30;
    return `<div class="btile">
      <div class="k">${label} ${KIND_TAG(type)}</div>
      <div class="v">${B.fmt(type, big, { noUnit: true })}<small>${B.unitLabel(type)}</small></div>
      <div class="s">${sum.a7 != null ? '7-day average' : 'Latest reading'}${ch != null ? ` · <span class="tnum">${B.fmt(type, ch, { delta: true })}</span> vs 30 days ago` : ''}</div>
      ${extra || `<div class="s t3">Latest ${B.fmt(type, sum.latest.v)} · ${WT.fmtRelDay(sum.latest.t)}</div>`}
    </div>`;
  }
  const DIR_ICON = { up: '↑', down: '↓', stable: '→', insufficient: '·' };
  function trendRow(t, label) {
    if (!t) return '';
    const txt = t.dir === 'insufficient' ? `<span class="t3">${esc(t.reason || 'Not enough data')}</span>` : `${DIR_ICON[t.dir]} ${t.dir === 'stable' ? 'Stable' : t.dir === 'up' ? 'Rising' : 'Falling'} <span class="t3 tnum">· ${B.fmt(t.type, t.perWeek, { delta: true })}/week · ${t.n} days</span>`;
    return `<div class="trow"><span>${label}</span><span>${txt}</span></div>`;
  }

  WT.bodyView = () => bodyMain() + (WT.bioCard ? WT.bioCard() : '');
  function bodyMain() {
    const st = syncState();
    const has = B.hasData();
    const statusRow = `<div class="sync-row">${dot(st.tone)}<div class="grow"><div class="strong">${esc(st.label)}</div><div class="footnote t2">${esc(st.sub)}</div></div>
      ${B.resolveSource(WT.db.health.sync.url) ? `<button class="btn btn-secondary btn-sm" data-act="bodySync">${I('refresh', 14)}Sync</button>` : `<button class="btn btn-primary btn-sm" data-act="bodySetup">Connect</button>`}</div>
      ${B.resolveSource(WT.db.health.sync.url) || B.hasData() ? `<button class="btn-link footnote mt8" data-act="bodyDiag" style="margin-left:21px">Diagnostics</button>` : ''}`;
    if (!B.hasHealth()) {
      // Manual-only (or no) body data: Progress → Body keeps its own charts. Say so when manual weigh-ins are
      // already enough to shape workouts, since the adaptive layer reads them too.
      const ins = has ? WT.bodyInsights() : null;
      const trendNote = ins && ins.data.sufficient ? `<p class="footnote t2 mt8"><b>Trend from your weigh-ins:</b> ${esc(ins.title)}. ${WT.db.profile.bodyAdaptive === false ? 'Adaptive training is off.' : 'It shapes generated workouts — see “Why this workout”.'}</p>` : '';
      return `<div class="section-title"><h2>Apple Health</h2><span class="footnote t3">RENPHO and other smart scales</span></div>${statusRow}
        <p class="footnote t2 mt8" style="line-height:1.55">Weigh in with RENPHO (app open so it writes to Apple Health) and Forge imports the readings when it opens — no typing. Body-fat and lean-mass trends then shape your workouts.</p>
        ${trendNote}
        <div class="mt12 row wrap" style="gap:8px"><button class="btn btn-secondary btn-sm" data-act="bodyPaste">Paste measurements</button></div>`;
    }
    const ins = WT.bodyInsights();
    const sums = {};
    B.availableTypes().forEach((t) => (sums[t] = B.summary(t)));
    const fatMass = B.derivedDaily('fatmass');
    const fmLast = fatMass.length ? fatMass[fatMass.length - 1] : null;
    const leanCalc = !sums.lean && B.samples('fat').length ? B.derivedDaily('lean') : null;
    const u = ui();
    const charts = [['weight', 'Weight']].concat(sums.fat ? [['fat', 'Body fat']] : [], sums.lean || leanCalc ? [['lean', 'Lean mass']] : [], [['compare', 'Compare']]);
    if (!charts.find((c) => c[0] === u.chart)) u.chart = 'weight';
    const cmpOpts = [['weight-fat', 'Weight vs fat mass']].concat(sums.lean || leanCalc ? [['weight-lean', 'Weight vs lean']] : [], [['fat-strength', 'Body fat vs strength']]);
    if (!cmpOpts.find((c) => c[0] === u.cmp)) u.cmp = cmpOpts[0][0];
    const conf = { low: 'Low confidence', moderate: 'Moderate confidence' }[ins.confidence] || '';
    const findings = ins.findings.map((f) => `<li class="${f.kind}">${esc(f.text)}</li>`).join('');

    return `${statusRow}
      <div class="panel hk-insight mt16">
        <div class="kicker">Body trend · last 4 weeks${conf ? ` · ${conf}` : ''}</div>
        <h2>${esc(ins.title)}</h2>
        <p>${esc(ins.summary)}</p>
        ${findings ? `<ul class="findings">${findings}</ul>` : ''}
        <div class="trends">${trendRow(ins.trends.weight, 'Weight')}${sums.fat ? trendRow(ins.trends.fat, 'Body fat') : ''}${sums.lean || ins.data.leanDerived ? trendRow(ins.trends.lean, ins.data.leanDerived ? 'Lean (calculated)' : 'Lean mass') : ''}${trendRow({ type: 'weight', dir: ins.strength.status === 'improving' ? 'up' : ins.strength.status === 'declining' ? 'down' : ins.strength.status === 'stable' ? 'stable' : 'insufficient', reason: 'Not enough repeated lifts yet', perWeek: 0, n: 0 }, 'Strength').replace(/<span class="t3 tnum">.*?<\/span>/, ins.strength.n ? `<span class="t3 tnum">· ${ins.strength.up}↑ ${ins.strength.down}↓ of ${ins.strength.n} lifts</span>` : '')}</div>
        <p class="footnote t3 mt12">${WT.db.profile.bodyAdaptive === false ? 'Adaptive training is off — these insights don’t change your workouts. ' : 'These trends feed the workout generator. '}<a class="btn-link" href="#/settings">Settings</a></p>
      </div>

      <div class="btiles mt24">
        ${tile('weight', 'Weight', sums.weight)}
        ${tile('fat', 'Body fat', sums.fat)}
        ${sums.lean ? tile('lean', 'Lean mass', sums.lean) : leanCalc && leanCalc.length ? `<div class="btile"><div class="k">Lean mass <span class="kind calculated">Calculated</span></div><div class="v">${B.fmt('lean', leanCalc[leanCalc.length - 1].v, { noUnit: true })}<small>${B.unitLabel('lean')}</small></div><div class="s">Weight × (1 − body fat %)</div></div>` : ''}
        ${fmLast ? `<div class="btile"><div class="k">Fat mass <span class="kind calculated">Calculated</span></div><div class="v">${B.fmt('weight', fmLast.v, { noUnit: true })}<small>${B.unitLabel('weight')}</small></div><div class="s">Weight × body fat % · ${WT.fmtRelDay(fmLast.date)}</div></div>` : ''}
        ${tile('bmi', 'BMI', sums.bmi)}
        ${tile('muscle', 'Skeletal muscle', sums.muscle)}
        ${tile('waist', 'Waist', sums.waist)}
      </div>
      ${!sums.muscle ? `<p class="footnote t3 mt8">Skeletal muscle mass isn’t shown: Apple Health has no data type for it, so RENPHO keeps it in its own app.</p>` : ''}

      <section class="section">
        ${H.seg(charts, u.chart, 'bodyChart', '', 'full')}
        ${u.chart === 'compare' ? `<div class="mt12">${H.seg(cmpOpts, u.cmp, 'bodyCmp')}</div>` : ''}
        <div class="row between mt16"><span class="footnote t3" id="bodyChartLabel"></span>${H.seg([[30, '30d'], [90, '90d'], [365, '1y'], [0, 'All']], u.range, 'bodyRange')}</div>
        <div id="bodyChart" class="mt8"></div>
        <div id="bodyLegend" class="legend"></div>
      </section>

      <section class="section">
        <div class="section-title"><h2>Weekly averages</h2><span class="footnote t3">Mean of daily values</span></div>
        ${periodTable('week', 8)}
      </section>
      <section class="section">
        <div class="section-title"><h2>Monthly averages</h2></div>
        ${periodTable('month', 6)}
      </section>
      ${B.hasHealth() ? `<section class="section">
        <div class="section-title"><h2>Recent Apple Health readings</h2><button class="btn-link footnote" data-act="bodyPaste">Paste</button></div>
        ${recentReadings()}
      </section>` : ''}
      <p class="footnote t3 mt24" style="line-height:1.6">Weight is measured by the scale. Body fat %, lean mass and skeletal muscle are bioelectrical-impedance <em>estimates</em>: they shift with hydration, meals and time of day, and aren’t direct measurements of fat or muscle. BMI is calculated from weight and height. Forge uses rolling averages and 4-week trends, never single readings. Not medical advice.</p>`;
  }

  function periodTable(by, count) {
    const types = ['weight', 'fat', 'lean'].filter((t) => B.samples(t).length);
    const rows = {};
    types.forEach((t) =>
      B.periods(t, by, count).forEach((p) => {
        const k = p.start.getTime();
        (rows[k] = rows[k] || { start: p.start, days: 0 })[t] = p;
        rows[k].days = Math.max(rows[k].days, p.days);
      })
    );
    const list = Object.values(rows).sort((a, b) => b.start - a.start).slice(0, count);
    if (!list.length) return '<p class="t2">No data.</p>';
    const label = (d) => (by === 'month' ? d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : 'Wk of ' + WT.fmtDate(d, { month: 'short', day: 'numeric' }));
    const cell = (r, t) => (r[t] ? `${B.fmt(t, r[t].v, { noUnit: true })}${r[t].delta != null ? ` <span class="t3">${B.fmt(t, r[t].delta, { delta: true, noUnit: true })}</span>` : ''}` : '<span class="t3">—</span>');
    return `<div class="tbl-wrap"><table class="btable tnum"><thead><tr><th></th>${types.map((t) => `<th>${B.TYPES[t].short} <span class="t3">${B.unitLabel(t)}</span></th>`).join('')}<th>Days</th></tr></thead><tbody>
      ${list.map((r) => `<tr><td>${label(r.start)}</td>${types.map((t) => `<td>${cell(r, t)}</td>`).join('')}<td class="t3">${r.days}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function recentReadings() {
    // Group samples written together (one weigh-in writes several types within seconds)
    const all = B.samples().slice(-80).reverse();
    const groups = [];
    all.forEach((s) => {
      const t = Date.parse(s.t);
      const g = groups.find((x) => Math.abs(x.t - t) <= 120e3 && !x.v[s.type]);
      if (g) g.v[s.type] = s.v;
      else groups.push({ t, src: s.src, v: { [s.type]: s.v } });
    });
    const list = groups.slice(0, 10);
    const sameDay = {};
    list.forEach((g) => (sameDay[B.dayKey(g.t)] = (sameDay[B.dayKey(g.t)] || 0) + 1));
    return `<div class="list inset">${list
      .map((g) =>
        H.li({
          title: `<span class="tnum">${g.v.weight != null ? B.fmt('weight', g.v.weight) : Object.keys(g.v).map((t) => B.fmt(t, g.v[t])).join(' · ')}</span>`,
          sub: `<span class="tnum">${['fat', 'lean', 'bmi'].filter((t) => g.v[t] != null && g.v.weight != null).map((t) => `${B.TYPES[t].short} ${B.fmt(t, g.v[t])}`).join(' · ')}</span>${sameDay[B.dayKey(g.t)] > 1 ? '<br>Multiple readings this day — averaged in trends' : ''}`,
          trail: `<span class="footnote t3" style="text-align:right;white-space:nowrap">${WT.fmtRelDay(g.t)}<br>${new Date(g.t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>`,
        })
      )
      .join('')}</div>`;
  }

  WT.bodyAfter = function () {
    if (WT.bioAfter) WT.bioAfter();
    const el = document.getElementById('bodyChart');
    if (!el) return;
    const u = ui();
    const from = u.range ? WT.startOfDay(new Date()).getTime() - (u.range - 1) * DAY : 0;
    const inRange = (arr) => arr.filter((d) => d.date.getTime() >= from);
    const S1 = 'var(--s1)', S2 = 'var(--s2)';
    const label = document.getElementById('bodyChartLabel');
    const legend = document.getElementById('bodyLegend');
    const leg = (items) => (legend.innerHTML = items.map(([c, t, dots]) => `<span><i class="${dots ? 'dotkey' : ''}" style="background:${c}"></i>${t}</span>`).join(''));
    if (u.chart !== 'compare') {
      const t = u.chart;
      const daily = t === 'lean' && !B.samples('lean').length ? B.derivedDaily('lean') : B.daily(t);
      const r7 = B.rolling(daily, 7, 3);
      const dsp = (v) => B.display(t, v);
      WT.trendChart(el, [
        { label: 'Daily', style: 'dots', color: S1, points: inRange(daily).map((d) => ({ x: d.date, y: dsp(d.v) })) },
        { label: '7-day average', style: 'line', color: S1, points: inRange(r7).map((d) => ({ x: d.date, y: d.v == null ? null : dsp(d.v) })) },
      ], { fmt: (v, tick) => (tick ? WT.fmtNum(WT.round(v, 1)) : WT.fmtNum(WT.round(v, 1)) + (B.unitLabel(t) === '%' ? '%' : ' ' + B.unitLabel(t))) });
      label.textContent = `${B.TYPES[t].name}${t === 'lean' && !B.samples('lean').length ? ' (calculated)' : ''} · ${B.unitLabel(t)}`;
      leg([[S1, 'Daily reading', true], [S1, '7-day rolling average']]);
      return;
    }
    // Comparisons share ONE axis: change since the start of the range, in the same unit.
    const rel = (series, kind) => {
      const r = inRange(B.rolling(series, 7, 3)).filter((d) => d.v != null);
      if (!r.length) return [];
      const base = r[0].v;
      return r.map((d) => ({ x: d.date, y: kind === 'pct' ? ((d.v - base) / base) * 100 : B.display('weight', d.v - base) }));
    };
    const mu = B.unitLabel('weight');
    if (u.cmp === 'weight-fat' || u.cmp === 'weight-lean') {
      const other = u.cmp === 'weight-fat' ? B.derivedDaily('fatmass') : B.samples('lean').length ? B.daily('lean') : B.derivedDaily('lean');
      const oname = u.cmp === 'weight-fat' ? 'Fat mass (calc.)' : 'Lean mass (est.)';
      WT.trendChart(el, [
        { label: 'Weight', style: 'line', color: S1, points: rel(B.daily('weight')) },
        { label: oname, style: 'line', color: S2, points: rel(other) },
      ], { zero: true, fmt: (v, tick) => (v > 0 ? '+' : '') + WT.fmtNum(WT.round(v, 1)) + (tick ? '' : ' ' + mu) });
      label.textContent = `Change since start of range · ${mu} · 7-day averages`;
      leg([[S1, 'Weight'], [S2, oname]]);
      if (!other.length) el.insertAdjacentHTML('beforeend', '<p class="footnote t3" style="text-align:center">Needs body-fat readings on the same days as weight.</p>');
    } else {
      const si = B.strengthIndex(u.range ? Math.ceil(u.range / 7) : 104).filter((d) => d.date.getTime() >= from);
      const fat = rel(B.daily('fat'), 'pct');
      WT.trendChart(el, [
        { label: 'Body fat % (est.)', style: 'line', color: S1, points: fat },
        { label: 'Strength index', style: 'line', color: S2, points: si.map((d) => ({ x: d.date, y: d.v - 100 })) },
      ], { zero: true, fmt: (v) => (v > 0 ? '+' : '') + WT.fmtNum(WT.round(v, 1)) + '%' });
      label.textContent = '% change since start of range';
      leg([[S1, 'Body fat % (relative change)'], [S2, 'Strength (avg. est. 1RM change)']]);
      if (!si.length) el.insertAdjacentHTML('beforeend', '<p class="footnote t3" style="text-align:center">Strength appears once weighted lifts are logged in this range.</p>');
    }
  };
  A.bodyChart = (d) => ((ui().chart = d.v), WT.rerender());
  A.bodyCmp = (d) => ((ui().cmp = d.v), WT.rerender());
  A.bodyRange = (d) => ((ui().range = +d.v), WT.rerender());

  /* ───────── Setup, paste, settings ───────── */
  // Is the signed shortcut published next to the app? null = not checked yet. Only a real file (not an
  // HTML error page) counts, so the install link is shown only when it will work.
  let shortcutAvail = null;
  const SHORTCUT_FILE = 'shortcuts/Forge-Health-Sync.shortcut';
  WT.checkShortcutFile = () =>
    !globalThis.fetch || location.protocol === 'file:'
      ? Promise.resolve(false)
      : fetch(SHORTCUT_FILE, { method: 'HEAD', cache: 'no-store' })
          .then((r) => r.ok && !/text\/html/i.test(r.headers.get('content-type') || '') && +(r.headers.get('content-length') || 1) > 0)
          .catch(() => false);
  const getStep = () =>
    shortcutAvail === true
      ? `<b><a class="btn-link" href="${SHORTCUT_FILE}" target="_blank" rel="noopener">Get the shortcut</a></b> → <i>Download</i> → open it from Safari’s downloads (↓) → <i>Add Shortcut</i> → paste the token when asked. (Or AirDrop the file from the Mac that signed it.)`
      : shortcutAvail === false
        ? `<b>Install the shortcut</b> — the installable file isn’t published here yet. Sign it once on a Mac signed into iCloud (README → <i>Set up Apple Health sync</i>), AirDrop it to this iPhone, tap <i>Add Shortcut</i> and paste the token when asked.`
        : `<b>Install the shortcut</b> <span class="t3">· checking whether it’s available…</span>`;
  A.bodySetup = () =>
    WT.openSheet(() => ({
      title: 'Connect Apple Health',
      body: `<p class="t2" style="line-height:1.6">A web app can’t read Apple Health — only native apps can. The free <b>Forge Health Sync</b> shortcut reads your RENPHO measurements from Apple Health and saves them to a private GitHub gist it creates. Forge checks it whenever you open it.</p>
        <ol class="hk-steps mt16">
          <li><b>GitHub token</b> — <a class="btn-link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">create one</a>: any name, longest expiry, <i>Account permissions → Gists → Read and write</i>, nothing else. Copy it.</li>
          <li id="hkGet">${getStep()}</li>
          <li><b><a class="btn-link" href="shortcuts://run-shortcut?name=Forge%20Health%20Sync">Run it once</a></b> → <i>Allow</i> Apple Health (turn on all four). It creates the gist, sends your history and copies the gist link. Come back here.</li>
          <li><b>Tap “Paste link”</b> below.</li>
          <li><b>Two automations</b> in Shortcuts → <i>Automation</i> → <b>+</b>: <i>App</i> → RENPHO → <i>Is Closed</i> → <i>Run Immediately</i> → Forge Health Sync; and <i>Time of Day</i> → 9:00 PM → <i>Run Immediately</i> → Forge Health Sync. iOS has no way to add these for you.</li>
        </ol>
        <p class="footnote t3 mt12">Not yet verified end to end on an iPhone — Diagnostics shows each stage if something doesn’t arrive.</p>
        ${navigator.clipboard && navigator.clipboard.readText ? `<button class="btn btn-primary btn-block mt16" data-act="bodyClipLink">Paste link</button>` : ''}
        <label class="label mt16" for="bodyUrl">Gist link</label>
        <input id="bodyUrl" class="input mt8" placeholder="https://gist.github.com/you/…" value="${esc(WT.db.health.sync.url)}" data-in="bodyUrl" autocomplete="off" autocapitalize="off" spellcheck="false">
        <div class="callout warn mt12"><div><b>Privacy:</b> a secret gist is <i>unlisted, not private</i> — anyone who gets its link can read your measurements, and GitHub keeps every past upload in its history. Paste only the <i>gist link</i> here — never the token; Forge doesn’t need it and refuses it.</div></div>`,
      foot: `<button class="btn btn-secondary grow" data-act="bodyPaste">Paste instead</button><button class="btn btn-primary grow" data-act="bodySaveUrl">Save & sync</button>`,
      after: () => {
        if (shortcutAvail !== null) return;
        WT.checkShortcutFile().then((v) => {
          shortcutAvail = v;
          const li = document.querySelector('.sheet #hkGet');
          if (li) li.innerHTML = getStep();
        });
      },
    }));
  WT.I.bodyUrl = () => {};
  /** One tap: read the gist link the shortcut copied, save it and sync. */
  A.bodyClipLink = async () => {
    let t = '';
    try {
      t = (await navigator.clipboard.readText()).trim();
    } catch (e) {
      return WT.toast('Clipboard access was denied — long-press the Gist link box and choose Paste', 'error');
    }
    if (B.looksLikeSecret(t)) return WT.toast('The clipboard holds a token, not the gist link. Run the shortcut once — it copies the link.', 'error');
    if (!B.resolveSource(t)) return WT.toast('No gist link on the clipboard. Run the shortcut once — it copies the link.', 'error');
    const el = document.getElementById('bodyUrl');
    if (el) el.value = t;
    A.bodySaveUrl();
  };
  A.bodySaveUrl = () => {
    const el = document.getElementById('bodyUrl');
    const v = el ? el.value.trim() : '';
    if (B.looksLikeSecret(v)) {
      el.value = '';
      return WT.toast('That looks like a token or password. Forge only needs the gist link — keep the token in the Shortcut.', 'error');
    }
    if (v && !B.resolveSource(v)) return WT.toast('That isn’t a gist link or HTTPS URL', 'error');
    WT.db.health.sync.url = v;
    WT.db.health.sync.fingerprint = null;
    WT.db.health.sync.lastStatus = null;
    WT.save(true);
    WT.closeSheet(true);
    WT.rerender();
    if (v) WT.bodyAutoSync('manual');
  };
  A.bodyPaste = () => {
    WT.closeSheet(true);
    WT.openSheet(() => ({
      title: 'Paste measurements',
      body: `<p class="t2">Fallback for when sync isn’t set up: run the shortcut with “Copy to Clipboard” as its last step, then paste here. Duplicates are skipped automatically. Heart &amp; activity lines from the <b>Forge Biometrics</b> shortcut can be pasted here too, on their own or mixed with body measurements.</p>
        <textarea id="bodyPasteText" class="input mt16" style="min-height:140px;font-family:ui-monospace,monospace;font-size:12.5px" placeholder="Weight | 184.6 | lb | 2026-11-30T07:02:11-05:00 | RENPHO"></textarea>
        ${navigator.clipboard && navigator.clipboard.readText ? `<button class="btn btn-plain btn-sm mt8" data-act="bodyClip">${I('download', 14)}Paste from clipboard</button>` : ''}`,
      foot: `<button class="btn btn-secondary grow" data-act="closeSheet">Cancel</button><button class="btn btn-primary grow" data-act="bodyPasteGo">Import</button>`,
    }));
  };
  A.bodyClip = async () => {
    try {
      const t = await navigator.clipboard.readText();
      document.getElementById('bodyPasteText').value = t;
    } catch (e) {
      WT.toast('Clipboard access was denied — long-press the box and choose Paste', 'error');
    }
  };
  A.bodyPasteGo = () => {
    const t = (document.getElementById('bodyPasteText') || {}).value || '';
    const r = B.importText(t, 'paste');
    const bio = r.bio || { received: 0, added: 0, updated: 0, duplicates: 0, rejected: 0, rejectedSample: [] };
    if (!r.received && !bio.received) {
      const why = r.rejectedSample[0] || bio.rejectedSample[0];
      return WT.toast(why ? `Nothing imported — ${why.reason}` : 'No measurements found', 'error');
    }
    WT.closeSheet(true);
    WT.ui.prog = Object.assign(WT.ui.prog || {}, { tab: 'body' });
    WT.rerender();
    const skipped = r.rejected + bio.rejected;
    const parts = [];
    if (r.received) parts.push(`${r.added} new measurement${r.added === 1 ? '' : 's'}`);
    if (bio.received) parts.push(`${bio.added + bio.updated} new heart & activity`);
    WT.toast(`Imported ${parts.join(' · ')} · ${r.duplicates + bio.duplicates} already here${skipped ? ` · ${skipped} skipped` : ''}`, 'good');
  };
  A.bodyRemoveAll = () =>
    WT.confirm('Remove body data?', `This deletes ${B.samples().length} imported measurements from this device. Your sync link and Apple Health are untouched; the next sync re-imports whatever the shortcut sends.`, 'Remove', () => {
      B.removeAll();
      WT.rerender();
    }, true);
  A.pfBodyAdaptive = () => {
    WT.db.profile.bodyAdaptive = WT.db.profile.bodyAdaptive === false;
    WT.health.invalidate();
    WT.save();
    WT.ui.gen = null;
    WT.rerender();
  };

  WT.bodySettingsGroup = function () {
    const st = syncState();
    const p = WT.db.profile;
    const rows = `
      ${H.li({ act: 'bodySetup', lead: dot(st.tone), title: 'Apple Health (via Shortcuts)', sub: esc(st.label + (st.tone === 'ok' ? '' : ' — ' + st.sub)), chev: true })}
      ${B.resolveSource(WT.db.health.sync.url) || B.hasData() ? H.li({ act: 'bodyDiag', title: 'Sync diagnostics', sub: 'Each stage: Apple Health → Shortcut → gist → Forge', chev: true }) : ''}
      ${B.resolveSource(WT.db.health.sync.url) ? H.li({ act: 'bodySync', title: 'Sync now', sub: 'Forge also checks automatically every time it opens', trail: `<span class="t3">${I('refresh', 16)}</span>` }) : ''}
      ${H.li({ act: 'bodyPaste', title: 'Paste measurements', sub: 'Manual fallback' })}
      ${H.li({ title: 'Adaptive training', sub: 'Let body-composition and strength trends adjust generated workouts', trail: H.toggle(p.adaptive !== false, 'pfBodyAdaptive') })}
      ${B.hasData() ? H.li({ act: 'bodyRemoveAll', title: 'Remove body data', sub: `${B.samples().length} measurements stored`, cls: 'danger' }) : ''}
      ${WT.bio && WT.bio.hasData() ? H.li({ act: 'bioRemoveAll', title: 'Remove heart & activity data', sub: esc(bioCountText()), cls: 'danger' }) : ''}`;
    return `<div class="group" id="health"><div class="list-head">Apple Health &amp; adaptive training</div><div class="list inset">${rows}</div><div class="list-foot">Imported from Apple Health — never typed in. Every adjustment is explained on the generated workout and can be overridden.</div></div>`;
  };

  /* ───────── Diagnostics: one row per stage of RENPHO → Health → Shortcut → gist → Forge ───────── */
  const when = (iso) => (iso ? `${WT.fmtDate(iso, { month: 'short', day: 'numeric' })}, ${new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} <span class="t3">(${WT.relTime(iso)})</span>` : '<span class="t3">—</span>');
  WT.bodyDiagnostics = function () {
    const s = WT.db.health.sync;
    const r = s.lastResult;
    const fromSync = r && r.origin === 'sync';
    const configured = !!B.resolveSource(s.url);
    const stage = (tone, title, rows, err) => `<div class="diag"><div class="diag-h">${dot(tone)}<b>${title}</b></div><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${err ? `<p class="diag-err">${esc(err)}</p>` : ''}</div>`;
    const types = (o) => Object.entries(o || {}).map(([t, n]) => `${esc(B.TYPES[t].short)} ${n}`).join(' · ') || '—';
    const health = !fromSync
      ? stage('off', '1 · Apple Health (read by the Shortcut)', [['Status', configured ? 'No upload read yet' : 'Sync not connected']])
      : stage(r.healthCount === 0 || !r.received ? 'warn' : 'ok', '1 · Apple Health (read by the Shortcut)', [
          ['Newest sample found', when(r.healthLatest)],
          ['Samples found', r.healthCount != null ? String(r.healthCount) : `${r.received + r.rejected} <span class="t3">(shortcut v1 — no count)</span>`],
          ['By type', types(r.byType)],
        ], r.healthCount === 0 ? 'The shortcut found no samples. Either Shortcuts lacks Health read access (iOS never reports this — it just returns nothing) or it ran while the iPhone was locked, when Health data is unavailable.' : !r.received ? s.lastError : r.version !== 2 ? 'Update the shortcut header to version 2 (count and latest) for exact Health diagnostics.' : null);
    const gist = stage(s.gistUpdatedAt ? (Date.now() - new Date(s.gistUpdatedAt) > 3 * 864e5 ? 'warn' : 'ok') : 'off', '2 · Shortcut → gist upload', [
      ['Gist last updated', when(s.gistUpdatedAt)],
      ['Shortcut ran', when(r && fromSync ? r.generatedAt && !isNaN(Date.parse(r.generatedAt)) ? new Date(r.generatedAt).toISOString() : null : null)],
    ], s.gistUpdatedAt && Date.now() - new Date(s.gistUpdatedAt) > 3 * 864e5 ? 'No upload for over 3 days. Check Shortcuts → Automation (RENPHO “Is Closed”, Run Immediately) and that the shortcut’s last step succeeds — failures appear as a Shortcuts notification on the iPhone.' : null);
    const fetchSt = stage(s.lastStatus === 'error' ? 'bad' : s.lastSuccess ? 'ok' : 'off', '3 · Forge reads the gist', [
      ['Last check', when(s.lastAttempt)],
      ['Last successful check', when(s.lastSuccess)],
    ], s.lastStatus === 'error' ? s.lastError : null);
    const imp = stage(r && r.gap ? 'warn' : s.lastImportAt ? 'ok' : 'off', '4 · Forge import', [
      ['Last new data imported', when(s.lastImportAt)],
      ['New measurements then', s.lastImportCount != null ? String(s.lastImportCount) : '—'],
      ['Last payload', r ? `${r.received} read · ${r.added} new · ${r.duplicates} already stored · ${r.rejected} skipped` : '—'],
      ['Stored on this device', `${B.samples().length} <span class="t3">(${B.availableTypes().map((t) => `${B.TYPES[t].short} ${B.samples(t).length}`).join(' · ') || 'none'})</span>`],
      ['Newest stored reading', when(B.hasData() ? B.samples().slice(-1)[0].t : null)],
    ].concat(WT.bio && WT.bio.hasData() ? [['Heart &amp; activity stored', esc(bioCountText())]] : []).concat(r && r.bio ? [['Last payload (heart &amp; activity)', `${r.bio.received} read · ${r.bio.added} new · ${r.bio.updated} updated · ${r.bio.duplicates} already stored · ${r.bio.rejected} skipped`]] : []), r && r.gap ? `Possible gap: nothing between ${WT.fmtDate(r.gap.from)} and ${WT.fmtDate(r.gap.to)}.` : r && r.rejected ? `Skipped lines: ${r.rejectedSample.map((x) => x.reason).join('; ')}` : null);
    const logRows = (s.log || []).map((e) => `<li><span class="t3 tnum">${WT.fmtDate(e.at, { month: 'short', day: 'numeric' })} ${new Date(e.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span> ${esc(e.status)}${e.added ? ` · ${e.added} new` : ''}${e.error ? ` · ${esc(e.error)}` : ''}</li>`).join('');
    return `${health}${gist}${fetchSt}${imp}${logRows ? `<div class="label mt16">Recent checks</div><ul class="diag-log">${logRows}</ul>` : ''}
      <p class="footnote t3 mt16">Nothing here includes your measurements’ values, the gist link, or any token.</p>`;
  };
  A.bodyDiag = () => {
    WT.closeSheet(true);
    WT.openSheet(() => ({ title: 'Sync diagnostics', body: WT.bodyDiagnostics(), foot: B.resolveSource(WT.db.health.sync.url) ? `<button class="btn btn-secondary grow" data-act="closeSheet">Close</button><button class="btn btn-primary grow" data-act="bodyDiagSync">Check now</button>` : '' }));
  };
  A.bodyDiagSync = async () => {
    await B.sync({ force: true });
    WT.refreshSheet();
  };

  /* ───────── Generated workout: why ───────── */
  WT.adaptPanel = function (d) {
    const a = d && d.adapt;
    if (!a) return '';
    const items = a.reasons.concat(a.applied || []);
    const canToggle = WT.db.profile.bodyAdaptive !== false;
    return `<details class="why mt16" ${H.keepOpen('why')}><summary>${I('chevR', 14)}Why this workout${a.title && !a.off ? ` <span class="t3">· ${esc(a.title)}</span>` : ''}</summary>
      <ul class="why-list">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      ${canToggle ? `<button class="btn btn-plain btn-sm" data-act="adaptToggle" style="margin-left:-10px">${a.off ? 'Use adaptive adjustments' : 'Generate without adjustments'}</button>` : ''}
    </details>`;
  };
  A.adaptToggle = () => {
    const d = WT.db.draft;
    const off = !(d && d.adapt && d.adapt.off);
    WT.ui.gen = Object.assign(WT.ui.gen || WT.defaultSettings(d.type), { adaptive: !off });
    if (d && d.settings) d.settings.adaptive = !off;
    WT.A.regenerate();
  };

  /* ───────── Home card ───────── */
  WT.bodyHomeCard = function () {
    if (!B.hasHealth()) return '';
    const s = B.summary('weight');
    if (!s) return '';
    const ins = WT.bodyInsights();
    const f = B.summary('fat');
    return `<section class="section">
      <div class="section-title"><h2>Body</h2><a class="btn-link footnote" href="#/progress/body" data-act="bodyOpen">Details</a></div>
      <a class="panel body-card" href="#/progress/body" data-act="bodyOpen">
        <div><div class="v tnum">${B.fmt('weight', s.a7 != null ? s.a7 : s.latest.v, { noUnit: true })}<small>${B.unitLabel('weight')}</small></div><div class="k">${s.a7 != null ? '7-day avg' : 'Latest'}${s.change30 != null ? ` · ${B.fmt('weight', s.change30, { delta: true })} / 30d` : ''}</div></div>
        ${f ? `<div><div class="v tnum">${B.fmt('fat', f.a7 != null ? f.a7 : f.latest.v, { noUnit: true })}<small>%</small></div><div class="k">Body fat (est.)</div></div>` : ''}
        <div class="grow" style="min-width:0"><div class="strong ellipsis">${esc(ins.title)}</div><div class="footnote t2">Weighed ${WT.fmtRelDay(s.latest.t).toLowerCase()}</div></div>
      </a></section>`;
  };
  A.bodyOpen = () => {
    WT.ui.prog = Object.assign(WT.ui.prog || {}, { tab: 'body' });
    WT.go('progress', 'body');
  };

  /* ───────── Heart & activity (Apple Watch biometrics, js/biometrics.js) — informational only ───────── */
  const bioUi = () => (WT.ui.bio = WT.ui.bio || { range: 90 });
  const r0 = (v) => (v == null ? '—' : String(Math.round(v)));
  function bioCountText() {
    const n = (WT.db.health && WT.db.health.bio) || {};
    const c = (k) => (Array.isArray(n[k]) ? n[k].length : 0);
    return `${c('rhr')} resting heart rate · ${c('daily')} days of active energy · ${c('workouts')} watch workouts`;
  }
  const BIO_CAVEAT = 'Resting heart rate moves day to day with sleep, stress, illness, heat, caffeine, alcohol and timing, so a single reading says little — Forge only compares averages. Informational only: it never changes your workouts, and it is not medical advice.';
  WT.bioCard = function () {
    const Bi = WT.bio;
    if (!Bi) return '';
    const head = `<div class="section-title"><h2>Heart &amp; activity</h2><span class="footnote t3">Apple Watch · informational</span></div>`;
    if (!Bi.hasData())
      return `<div class="bio-block" id="bioCard">${head}
        <div class="panel bio-empty"><p class="t2" style="line-height:1.55">Resting heart rate, daily active energy and watch-recorded workouts can be shown here, for context only. Run the <b>Forge Biometrics</b> shortcut (it only copies to your clipboard — nothing is uploaded), then paste.</p>
        <div class="row wrap mt12" style="gap:8px"><button class="btn btn-secondary btn-sm" data-act="bodyPaste">Paste heart &amp; activity</button><button class="btn-link footnote" data-act="bioHowTo">How to export from Apple Health</button></div></div></div>`;
    const s = Bi.rhrSummary();
    const a = Bi.activity();
    const w = Bi.workoutSummary();
    const obs = Bi.observations();
    const tiles = [];
    if (s) {
      tiles.push(`<div class="btile"><div class="k">Resting heart rate</div><div class="v">${r0(s.latest.v)}<small>bpm</small></div><div class="s">Latest · ${WT.fmtRelDay(s.latest.t)}</div></div>`);
      tiles.push(`<div class="btile"><div class="k">7-day average</div><div class="v">${r0(s.avg7)}<small>bpm</small></div><div class="s">${s.baseline ? `${s.baseline.days}-day baseline ${r0(s.baseline.v)} bpm` : 'Baseline needs more days'}</div></div>`);
    }
    if (a) tiles.push(`<div class="btile"><div class="k">Active energy</div><div class="v">${r0(a.avg7)}<small>kcal/day</small></div><div class="s">${a.avg7 != null ? '7-day average' : 'Needs 4 complete days'}${a.avg28 != null ? ` · 28-day ${r0(a.avg28)}` : ''}${a.today != null ? `<br>Today so far ${r0(a.today)}` : ''}</div></div>`);
    if (w) tiles.push(`<div class="btile"><div class="k">Watch workouts</div><div class="v">${w.count}<small>in ${w.days} days</small></div><div class="s">${w.minutes} min${w.kcal != null ? ` · ${WT.fmtNum(w.kcal)} kcal` : ''}${w.avgHr != null ? ` · avg HR ${w.avgHr} bpm` : ''}</div></div>`);
    const u = bioUi();
    const last = w && w.last;
    return `<div class="bio-block" id="bioCard">${head}
      <div class="btiles">${tiles.join('')}</div>
      ${s ? `<div class="row between mt16 bio-rangebar"><span class="footnote t3">Resting heart rate · bpm</span>${H.seg([[90, '90d'], [365, '1y'], [0, 'All']], u.range, 'bioRange')}</div>
      <div id="bioRhrChart" class="mt8"></div><div class="legend"><span><i class="dotkey" style="background:var(--s1)"></i>Daily</span><span><i style="background:var(--s1)"></i>7-day average</span>${s.baseline ? `<span><i style="background:var(--s2)"></i>${s.baseline.days}-day baseline</span>` : ''}</div>` : ''}
      ${a && a.weeks.length ? `<div class="footnote t3 mt16">Active energy · average kcal per day, by week${a.weeks[0].current ? ' (this week so far)' : ''}</div><div id="bioKcalChart" class="mt8"></div>` : ''}
      ${obs.length ? `<ul class="bio-obs mt16">${obs.map((o) => `<li>${esc(o.text)}</li>`).join('')}</ul>` : ''}
      ${last ? `<p class="footnote t3 mt8">Latest watch workout: ${WT.fmtRelDay(last.start)}${last.kind ? ` · ${esc(last.kind)}` : ''} · ${Math.round(last.durMin)} min${last.kcal != null ? ` · ${last.kcal} kcal` : ''}${last.avgHr != null ? ` · avg ${last.avgHr} bpm${last.avgHrFrom === 'samples' ? ' (from samples)' : ''}` : ''}. As recorded by Apple Watch — not matched to your Forge sessions.</p>` : ''}
      <p class="footnote t3 mt12" style="line-height:1.55">${BIO_CAVEAT}</p>
      <div class="row wrap mt8" style="gap:8px"><button class="btn btn-secondary btn-sm" data-act="bodyPaste">Paste heart &amp; activity</button><button class="btn-link footnote" data-act="bioHowTo">How to export</button></div>
    </div>`;
  };
  WT.bioAfter = function () {
    const Bi = WT.bio;
    const el = document.getElementById('bioRhrChart');
    if (el && Bi) {
      const u = bioUi();
      const from = u.range ? WT.startOfDay(new Date()).getTime() - (u.range - 1) * DAY : 0;
      const daily = Bi.rhrDaily();
      const inR = (arr) => arr.filter((d) => d.date.getTime() >= from);
      const s = Bi.rhrSummary();
      const pts = inR(daily);
      const series = [
        { label: 'Daily', style: 'dots', color: 'var(--s1)', points: pts.map((d) => ({ x: d.date, y: d.v })) },
        { label: '7-day average', style: 'line', color: 'var(--s1)', points: inR(Bi.rolling(daily, 7, 3)).map((d) => ({ x: d.date, y: d.v })) },
      ];
      if (s && s.baseline && pts.length > 1) series.push({ label: `${s.baseline.days}-day baseline`, style: 'line', color: 'var(--s2)', points: pts.map((d) => ({ x: d.date, y: s.baseline.v })) }); // one point per day: the chart breaks lines across long gaps
      if (pts.length) WT.trendChart(el, series, { height: 190, fmt: (v, tick) => WT.fmtNum(Math.round(v)) + (tick ? '' : ' bpm') });
      else el.innerHTML = '<p class="footnote t3 chart-empty">No resting heart rate in this range.</p>';
    }
    const kc = document.getElementById('bioKcalChart');
    if (kc && Bi) {
      const a = Bi.activity();
      const weeks = a ? a.weeks.slice().reverse() : [];
      WT.barChart(kc, weeks.map((x, i) => ({ label: WT.fmtDate(x.start, { month: 'short', day: 'numeric' }), value: Math.round(x.avg), highlight: i === weeks.length - 1, tip: `<b>${WT.fmtNum(Math.round(x.avg))} kcal/day</b><br><span class="faint">${x.days} day${x.days === 1 ? '' : 's'} · week of ${WT.fmtDate(x.start, { month: 'short', day: 'numeric' })}${x.current ? ' · so far' : ''}</span>` })), { height: 160 });
    }
  };
  A.bioRange = (d) => ((bioUi().range = +d.v), WT.rerender());
  A.bioRemoveAll = () =>
    WT.confirm('Remove heart & activity data?', `This deletes ${bioCountText()} from this device. Body measurements, workouts and Apple Health itself are untouched.`, 'Remove', () => {
      WT.bio.removeAll();
      WT.rerender();
    }, true);
  A.bioHowTo = () => {
    WT.closeSheet(true);
    WT.openSheet(() => ({
      title: 'Heart & activity from Apple Health',
      body: `<p class="t2" style="line-height:1.6">The <b>Forge Biometrics</b> shortcut reads resting heart rate (newest 400 readings) and active energy (one total per day, newest 120 days) from Apple Health and <b>copies them to your clipboard</b>. It has no network actions: nothing is uploaded, and it is separate from the Forge Health Sync gist.</p>
        <ol class="hk-steps mt16">
          <li><b>Build it once</b> in Shortcuts (README → <i>Heart &amp; activity</i> lists the steps), or install a signed copy of <i>tools/shortcut/Forge-Biometrics.unsigned.shortcut</i>.</li>
          <li><b>Run it</b> → allow <i>Resting Heart Rate</i> and <i>Active Energy</i> when iOS asks.</li>
          <li>Come back and tap <b>Paste heart &amp; activity</b>. Running it again later only adds what’s new.</li>
        </ol>
        <p class="footnote t3 mt12">Workouts recorded by the watch can be pasted as <code>Workout|45|min|&lt;start&gt;|Apple Watch|end=…|kcal=…|avgHr=…</code> lines if you export them another way; stock Shortcuts may not offer workouts.</p>
        <div class="callout mt12"><div>${BIO_CAVEAT}</div></div>`,
      foot: `<button class="btn btn-secondary grow" data-act="closeSheet">Close</button><button class="btn btn-primary grow" data-act="bodyPaste">Paste</button>`,
    }));
  };
})();
