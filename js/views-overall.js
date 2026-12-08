/* Views: Home → Overall progress panel. Presentation only — the assessment comes from WT.intel.current()
 * (js/intel-data.js, js/intel.js, js/intel-training.js; contract in docs/INTEL_CONTRACT.md).
 *
 * Visual first, text for context:
 *   Collapsed: a status ring (one segment per area) with the headline and one sentence; six area tiles, each with a
 *              status, one key number and a micro-visual; the top two actions as compact metric cards.
 *   Expanded:  the action plan (metric card + one-line reason + link); weight / body-fat / lean charts; nutrition
 *              (today, the last 7 days, average vs target); training (weekly sessions vs plan, sets per muscle group,
 *              comparable lifts); recovery (training-load signals vs measured resting HR); then a closed
 *              "Full analysis" disclosure with the written assessment, evidence and horizons.
 *
 * Data integrity: every number comes from the assessment result or the snapshot it was computed from
 * (WT.intel.snapshot). Unlogged days are drawn as "not logged", never as zero or a miss. Charts only render when the
 * same minimum the trend rules use is met (6 days across 2 weeks); otherwise a compact "what's needed" row shows
 * progress toward that minimum. Body-fat and lean values are drawn hollow and labelled estimates; a lean series
 * calculated from weight × body fat is dashed and labelled calculated. Forge has no numeric weight or body-fat goal,
 * so those charts have no goal line; protein and sessions do have targets, and those are drawn.
 *
 * Open/closed survives re-renders via H.keepOpen('overall'). Never throws: any failure renders nothing. */
globalThis.WT = globalThis.WT || {};
WT.intel = WT.intel || {};
(function () {
  const WT = globalThis.WT;
  const esc = (s) => WT.esc(s == null ? '' : String(s));
  const I = (n, s) => (WT.icon ? WT.icon(n, s) : '');

  const ORDER = ['weight', 'body', 'nutrition', 'balance', 'strength', 'recovery'];
  const LABEL = { weight: 'Weight', body: 'Body composition', nutrition: 'Nutrition', balance: 'Training balance', strength: 'Strength', recovery: 'Recovery' };
  const SHORT = { weight: 'Weight', body: 'Body comp.', nutrition: 'Nutrition', balance: 'Balance', strength: 'Strength', recovery: 'Recovery' };
  const ICON = { weight: 'scale', body: 'body', nutrition: 'food', balance: 'sliders', strength: 'dumbbell', recovery: 'moon' };
  const STATUS = { positive: 'Improving', 'on-track': 'On track', neutral: 'Steady', attention: 'Needs focus', unknown: 'Needs data' };
  const CONF = { sufficient: '', limited: 'Limited data', insufficient: 'Not enough data', unavailable: 'No data yet' };
  const GOAL = { 'fat-loss': 'fat loss', 'muscle-gain': 'muscle gain', strength: 'strength', maintain: 'maintenance', general: 'general fitness' };
  const ACT = { homeFood: 'Log food', logWeight: 'Log weight', quickGen: 'Generate workout' };
  const TONE = { positive: 'positive', neutral: 'neutral', attention: 'attention' };
  const TONE_ICON = { positive: 'trendUp', neutral: 'equal', attention: 'target' };
  const GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const KG_LB = 2.20462;
  const CHART_DAYS = 56; // charts show 8 weeks; the trend overlay and its change chip are the assessment's 4 weeks

  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const known = (c) => c && c.status && c.status !== 'unknown' && c.confidence !== 'insufficient' && c.confidence !== 'unavailable';
  const stat = (s) => (STATUS[s] ? s : 'neutral');
  const st = (c) => (known(c) ? stat(c.status) : 'unknown');
  const list = (a) => (Array.isArray(a) ? a.filter((x) => x != null && x !== '') : []);
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const num = (v, dp) => {
    const f = 10 ** (dp || 0);
    const r = Math.round(v * f) / f;
    return (r === 0 ? 0 : r).toFixed(dp || 0);
  };
  const signed = (v, dp) => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), dp);
  const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
  const dayMs = (k) => { const [y, m, d] = String(k).split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (k, n) => { const x = new Date(dayMs(k) + n * 864e5); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`; };
  const daysBetween = (a, b) => Math.round((dayMs(b) - dayMs(a)) / 864e5);
  const fmtDay = (k) => `${MONTHS[+k.slice(5, 7) - 1]} ${+k.slice(8, 10)}`;
  const firstSentence = (s) => {
    const m = String(s || '').match(/^.+?[.!?](?=\s|$)/);
    return m ? m[0] : String(s || '');
  };

  /* ═════════════════════ VISUAL MODEL (pure: snapshot + result → numbers to draw) ═════════════════════ */
  /** Daily series → display units, the last CHART_DAYS days, plus the 4-week trend segment when the trend is valid. */
  function series(pts, trend, day, conv, kind) {
    const from = addDays(day, -(CHART_DAYS - 1));
    const p = (pts || []).filter((x) => x && isNum(x.v) && x.k >= from && x.k <= day).map((x) => ({ k: x.k, v: conv(x.v) }));
    const span = p.length > 1 ? daysBetween(p[0].k, p[p.length - 1].k) : 0;
    // Same minimum as the trend rules (health.js B.trend): ≥ 6 days across ≥ 14
    const enough = p.length >= 6 && span >= 14;
    let tr = null;
    // Only a real trend (up / down) gets a line: a "stable" fit within noise is not drawn as a slope
    if (enough && trend && (trend.dir === 'up' || trend.dir === 'down') && isNum(trend.from) && isNum(trend.to)) {
      const w = p.filter((x) => x.k >= addDays(day, -27));
      if (w.length >= 2) tr = { k0: w[0].k, k1: w[w.length - 1].k, v0: conv(trend.from), v1: conv(trend.to), dir: trend.dir };
    }
    return { pts: p, n: p.length, span, enough, trend: tr, kind, from, to: day };
  }

  WT.overallViz = function (snap, r) {
    if (!snap || typeof snap !== 'object' || !snap.day) return null;
    if (r && r.day && r.day !== snap.day) return null; // never mix days
    const day = snap.day;
    const u = snap.unit === 'kg' ? 'kg' : 'lb';
    const mass = (kg) => (u === 'kg' ? kg : kg * KG_LB);
    const same = (v) => v;
    const body = snap.body || {};
    const tr = body.trends || {};
    const v = { day, unit: u };
    v.weight = series(body.weight, tr.weight, day, mass, 'measured');
    v.fat = series(body.fat, tr.fat, day, same, 'estimate');
    v.lean = series(body.lean, tr.lean, day, mass, body.leanDerived ? 'calculated' : 'estimate');

    // Nutrition: the last 7 COMPLETE days (today excluded, as in the assessment) + today so far
    const nut = snap.nutrition || {};
    const tg = snap.targets || {};
    // Protein target: the profile target (WT.nut.targets().p, the same value the Food screen shows), read from the
    // assessment's nutrition metrics when present so every display uses the numbers the assessment judged with.
    // The "at target" band is WT.nut.band(target).lo (±10%), the rule the Food trends and the assessment both use.
    const nmx = (r && r.categories && r.categories.nutrition && r.categories.nutrition.metrics) || {};
    const target = isNum(nmx.target) && nmx.target > 0 ? nmx.target : isNum(tg.p) && tg.p > 0 ? tg.p : 150;
    const lo = isNum(nmx.bandLo) ? nmx.bandLo : WT.nut && WT.nut.band ? WT.nut.band(target).lo : Math.round((target * 0.9) / 5) * 5;
    const byDay = {};
    (nut.days || []).forEach((d) => d && d.n > 0 && (byDay[d.date] = d));
    const week = [];
    for (let i = 7; i >= 1; i--) {
      const k = addDays(day, -i);
      const d = byDay[k];
      const p = d ? +d.p || 0 : null;
      // Not logged ≠ zero; a day with < 2 entries and < 40% of target is "possibly incomplete" (assessment rule)
      const state = !d ? 'none' : d.n < 2 && p < target * 0.4 ? 'partial' : p >= lo ? 'hit' : 'under';
      week.push({ k, dow: DOW[new Date(dayMs(k)).getUTCDay()], state, p: d ? Math.round(p) : null });
    }
    const valid7 = week.filter((d) => d.state === 'hit' || d.state === 'under');
    v.nutrition = {
      everLogged: !!nut.everLogged || (nut.days || []).length > 0,
      target, lo, calTarget: isNum(tg.cal) && tg.cal > 0 ? tg.cal : null,
      week, hit7: valid7.filter((d) => d.state === 'hit').length, valid7: valid7.length,
      today: nut.today && nut.today.n > 0 ? { p: Math.round(+nut.today.p || 0), n: nut.today.n } : null,
    };

    // Training
    const t = snap.training;
    if (t && t.ever) {
      const f = t.frequency || {};
      const off = f.endsToday ? 0 : 1;
      const tracked = +t.trackedDays || 0;
      const plan = (f.plan && f.plan.strengthPerWeek) || (snap.plan && snap.plan.strengthPerWeek) || 3;
      // A rolling week counts as tracked only when it reaches past the first logged session (never "0" before you began)
      const buckets = (f.buckets || [0, 0, 0, 0]).map((n, i) => ({ n, tracked: tracked - off > (3 - i) * 7 }));
      v.training = {
        plan, perWeek: isNum(f.perWeek) ? f.perWeek : null, buckets, endsToday: !!f.endsToday,
        strength28: f.strength28 || 0, runs28: f.runs28 || 0,
        groups: (t.balance && t.balance.groups) || null,
        recovery: t.recovery || null,
      };
    } else v.training = null;
    const rhr = (snap.bio && snap.bio.rhr) || (t && t.rhr) || null;
    v.rhr = rhr && isNum(rhr.avg7) ? { avg7: Math.round(rhr.avg7), baseline: isNum(rhr.baseline) ? Math.round(rhr.baseline) : null, diff: isNum(rhr.diff) ? rhr.diff : null, n7: rhr.n7 } : null;
    return v;
  };

  /* ═════════════════════ SVG PRIMITIVES (strings; colours come from CSS classes) ═════════════════════ */
  /** Tiny line of daily values (tiles). Needs the same minimum as the charts. */
  function spark(s, cls) {
    if (!s || !s.enough) return '';
    const W = 52, H = 16, P = 2;
    const pts = s.pts.filter((x) => x.k >= addDays(s.to, -27));
    if (pts.length < 4) return '';
    const vs = pts.map((x) => x.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const x0 = pts[0].k, span = Math.max(1, daysBetween(x0, pts[pts.length - 1].k));
    const xy = pts.map((p) => `${(P + (daysBetween(x0, p.k) / span) * (W - 2 * P)).toFixed(1)},${(H - P - ((p.v - lo) / (hi - lo)) * (H - 2 * P)).toFixed(1)}`);
    const last = xy[xy.length - 1].split(',');
    return `<svg class="ov-spark ${cls || ''}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.join(' ')}"/><circle cx="${last[0]}" cy="${last[1]}" r="2"/></svg>`;
  }

  /** Trend chart: daily dots (hollow for estimates), a faint connecting line (dashed when calculated), the
   *  assessment's 4-week trend segment, and optional goal line. Labels are HTML so they don't scale with the SVG. */
  function chart(s, o) {
    const W = 320, H = 92, PX = 6, PT = 10, PB = 10;
    const vs = s.pts.map((p) => p.v).concat(s.trend ? [s.trend.v0, s.trend.v1] : []);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const minSpan = o.minSpan || 1;
    if (hi - lo < minSpan) { const m = (hi + lo) / 2; lo = m - minSpan / 2; hi = m + minSpan / 2; }
    const pad = (hi - lo) * 0.08;
    lo -= pad; hi += pad;
    // The axis runs from the first reading in the window (never blank weeks before you started) to today
    const x0 = s.pts[0].k;
    const span = Math.max(1, daysBetween(x0, s.to));
    const X = (k) => PX + (daysBetween(x0, k) / span) * (W - 2 * PX);
    const Y = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
    const line = s.pts.map((p) => `${X(p.k).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
    const hollow = s.kind !== 'measured';
    const dots = s.pts.map((p) => `<circle cx="${X(p.k).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="2.4"/>`).join('');
    const tr = s.trend ? `<line class="ov-c-trend" x1="${X(s.trend.k0).toFixed(1)}" y1="${Y(s.trend.v0).toFixed(1)}" x2="${X(s.trend.k1).toFixed(1)}" y2="${Y(s.trend.v1).toFixed(1)}"/>` : '';
    const mid = `<line class="ov-c-grid" x1="0" x2="${W}" y1="${(H / 2).toFixed(1)}" y2="${(H / 2).toFixed(1)}"/>`;
    const last = s.pts[s.pts.length - 1];
    const fmt = o.fmt || ((v) => num(v, 1));
    return `<div class="ov-chart ${o.cls || ''}">
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(o.aria)}">${mid}<polyline class="ov-c-line${s.kind === 'calculated' ? ' dash' : ''}" points="${line}"/>${tr}<g class="ov-c-dots${hollow ? ' hollow' : ''}">${dots}</g></svg>
      <div class="ov-c-x footnote t3 tnum"><span>${fmtDay(s.pts[0].k)}</span><span class="ov-c-r">${esc(fmt(Math.min(...s.pts.map((p) => p.v))))} – ${esc(fmt(Math.max(...s.pts.map((p) => p.v))))}</span><span>${last.k === s.to ? 'Today' : fmtDay(last.k)}</span></div>
    </div>`;
  }

  /** Horizontal meter: value against a max, with an optional target tick. Never drawn without a value. */
  function meter(value, max, o) {
    o = o || {};
    if (!isNum(value) || !isNum(max) || max <= 0) return '';
    const w = clamp01(value / max) * 100;
    const tick = isNum(o.mark) ? `<i class="ov-m-tick" style="left:${(clamp01(o.mark / max) * 100).toFixed(1)}%"></i>` : '';
    const band = o.band ? `<i class="ov-m-band" style="left:${(clamp01(o.band[0] / max) * 100).toFixed(1)}%;width:${((clamp01(o.band[1] / max) - clamp01(o.band[0] / max)) * 100).toFixed(1)}%"></i>` : '';
    const dot = o.dot ? `<i class="ov-m-dot" style="left:${w.toFixed(1)}%"></i>` : '';
    return `<div class="ov-meter ${o.tone || ''}${o.dot ? ' dotted' : ''}" role="img" aria-label="${esc(o.aria || '')}">${band}${o.dot ? '' : `<i class="ov-m-fill" style="width:${w.toFixed(1)}%"></i>`}${tick}${dot}</div>`;
  }

  /** A row of seven day markers for protein: hit, under, possibly incomplete, not logged. */
  function weekDots(n, small) {
    if (!n || !n.everLogged) return '';
    const TXT = { hit: 'at target', under: 'under target', partial: 'possibly incomplete', none: 'not logged' };
    // The small row (tiles, action cards) is spans, not a list: it sits inside list items of its own
    const [L, E] = small ? ['span', 'span'] : ['ol', 'li'];
    return `<${L} class="ov-week${small ? ' sm' : ''}" ${small ? 'role="img" ' : ''}aria-label="Protein, last 7 days${small ? ': ' + n.week.map((d) => TXT[d.state]).join(', ') : ''}">${n.week
      .map((d) => `<${E} class="ov-wk ${d.state}" title="${fmtDay(d.k)}: ${d.p != null ? d.p + ' g, ' : ''}${TXT[d.state]}">${small ? '' : `<span class="ov-wd">${d.dow}</span>`}<i></i>${small ? '' : `<span class="ov-wv tnum">${d.p != null ? d.p : '–'}</span><span class="sr">${fmtDay(d.k)}: ${d.p != null ? d.p + ' g, ' : ''}${TXT[d.state]}</span>`}</${E}>`)
      .join('')}</${L}>`;
  }

  /** Progress toward a minimum sample size (insufficient data), e.g. "2 of 6 weigh-in days". */
  function needRow(icon, have, min, unit, text) {
    const h = Math.max(0, Math.min(have || 0, min));
    return `<div class="ov-need">${I(icon, 15)}<div class="ov-need-b"><div class="ov-need-h"><span>${esc(text)}</span><span class="tnum t3">${h}/${min} ${esc(unit)}</span></div>${meter(h, min, { tone: 'muted', aria: `${h} of ${min} ${unit}` })}</div></div>`;
  }

  /* ═════════════════════ TILES (collapsed) ═════════════════════ */
  /** Minimum-sample progress for an area that can't be judged yet (counts straight from the metrics; 0 = none recorded). */
  function needOf(id, c) {
    const m = (c && c.metrics) || {};
    if (id === 'weight') return { have: m.days28 || 0, min: 6, unit: 'days' };
    if (id === 'body') return { have: Math.max(m.fatDays28 || 0, m.waistDays28 || 0), min: 6, unit: 'days' };
    if (id === 'nutrition') return { have: m.valid28 || 0, min: 5, unit: 'days' };
    if (id === 'strength') return { have: m.comparable || 0, min: 2, unit: 'lifts' };
    // Recovery's insufficient state carries the session count only in its evidence ("N strength sessions in …")
    const ev = /^(\d+) strength session/.exec((c && list(c.evidence)[0]) || '');
    return { have: isNum(m.strengthSessions28) ? m.strengthSessions28 : ev ? +ev[1] : 0, min: 3, unit: 'sessions' };
  }
  const arrow = (dir) => (dir === 'up' ? I('up', 12) : dir === 'down' ? I('down', 12) : I('equal', 12));

  function tileVisual(id, c, v) {
    const m = c.metrics || {};
    const cls = st(c);
    if (id === 'weight') {
      const val = isNum(m.change28) ? `${arrow(m.dir)}<b class="tnum">${signed(m.change28, 1)}</b><small>${esc(m.unit || '')} · 4 wk</small>` : '';
      return { val, vis: v ? spark(v.weight, cls) : '' };
    }
    if (id === 'body') {
      let val = '';
      if (m.leanLoss && isNum(m.leanChange28)) val = `${arrow('down')}<b class="tnum">${signed(m.leanChange28, 1)}</b><small>lean est.</small>`;
      else if (isNum(m.fatChange)) val = `${arrow(m.fatChange < 0 ? 'down' : 'up')}<b class="tnum">${signed(m.fatChange, 1)}</b><small>pts fat est.</small>`;
      else if (m.fatDir) val = `${arrow('stable')}<b>Steady</b><small>fat est.</small>`; // within scale noise
      else if (m.waistDir) val = `${arrow(m.waistDir)}<b>Waist</b><small>${m.waistDir === 'stable' ? 'steady' : m.waistDir}</small>`;
      return { val, vis: v ? spark(m.leanLoss ? v.lean : v.fat, cls) : '' };
    }
    if (id === 'nutrition') {
      const val = isNum(m.avgP) ? `<b class="tnum">${m.avgP}</b><small>/ ${m.target} g avg</small>` : '';
      return { val, vis: v ? weekDots(v.nutrition, true) : '' };
    }
    if (id === 'balance') {
      const gs = m.groups || {};
      const near = GROUPS.filter((g) => gs[g] && (gs[g].ratio || 0) >= 0.8).length;
      const bars = GROUPS.map((g) => `<i style="height:${Math.max(8, clamp01((gs[g] && gs[g].ratio) || 0) * 100).toFixed(0)}%" title="${g}"></i>`).join('');
      return { val: `<b class="tnum">${isNum(m.totalSets) ? m.totalSets : near}</b><small>${isNum(m.totalSets) ? 'sets · 28 d' : 'near target'}</small>`, vis: `<span class="ov-mbars" aria-hidden="true">${bars}</span>` };
    }
    if (id === 'strength') {
      const dir = m.up > m.down ? 'up' : m.down > m.up ? 'down' : 'stable';
      const val = isNum(m.medianPct) ? `${arrow(dir)}<b class="tnum">${signed(m.medianPct, 0)}%</b><small>median</small>` : '';
      const dots = list(m.lifts).slice(0, 6).map((l) => `<i class="${l.dir}"></i>`).join('');
      return { val, vis: dots ? `<span class="ov-ldots" aria-hidden="true">${dots}</span>` : '' };
    }
    if (id === 'recovery') {
      const sig = m.signals || 0;
      const val = sig ? `<b class="tnum">${sig}</b><small>${sig === 1 ? 'signal to watch' : 'strain signals'}</small>` : `${I('check', 12)}<b>None</b><small>strain signals</small>`;
      const vis = isNum(m.sets7) && isNum(m.typical) && m.typical > 0 ? `<span class="ov-tmeter">${meter(m.sets7, Math.max(m.sets7, m.typical) * 1.15, { mark: m.typical, tone: cls, aria: `${m.sets7} sets this week vs typical ${m.typical}` })}</span>` : '';
      return { val, vis };
    }
    return { val: '', vis: '' };
  }

  function tile(id, c, v) {
    const s = st(c);
    let body;
    if (s === 'unknown') {
      const n = needOf(id, c);
      body = `<span class="ov-tv"><b class="tnum">${Math.min(n.have, n.min)}/${n.min}</b><small>${esc(n.unit)} needed</small></span><span class="ov-tvis">${meter(Math.min(n.have, n.min), n.min, { tone: 'muted', aria: '' })}</span>`;
    } else {
      const t = tileVisual(id, c, v);
      body = `<span class="ov-tv">${t.val}</span>${t.vis ? `<span class="ov-tvis">${t.vis}</span>` : ''}`;
    }
    return `<li class="ov-ind ov-tile ${s}" title="${esc(LABEL[id])}: ${STATUS[s]}">
      <span class="ov-tt"><span class="ov-ti">${I(ICON[id], 14)}</span><span class="ov-il">${SHORT[id]}</span></span>
      ${body}
      <span class="ov-is ${s}"><i class="ov-dot ${s}" aria-hidden="true"></i>${STATUS[s]}</span>
    </li>`;
  }

  /** Status ring: one segment per area, coloured by its status; the centre icon follows the headline tone. */
  function ring(ids, cats, tone) {
    const R = 21, C = 2 * Math.PI * R, n = ids.length, gap = 3.2, seg = C / n - gap;
    const arcs = ids.map((id, i) => `<circle class="${st(cats[id])}" r="${R}" cx="26" cy="26" stroke-dasharray="${seg.toFixed(2)} ${(C - seg).toFixed(2)}" stroke-dashoffset="${(-(i * C) / n + C / 4 - gap / 2).toFixed(2)}"/>`).join('');
    const counts = {};
    ids.forEach((id) => (counts[st(cats[id])] = (counts[st(cats[id])] || 0) + 1));
    const aria = Object.keys(counts).map((k) => `${counts[k]} ${STATUS[k].toLowerCase()}`).join(', ');
    return `<span class="ov-ring tone-${tone}" role="img" aria-label="${esc(aria)}"><svg viewBox="0 0 52 52" width="52" height="52">${arcs}</svg><span class="ov-ring-i">${I(TONE_ICON[tone], 18)}</span></span>`;
  }

  /* ═════════════════════ ACTION CARDS ═════════════════════ */
  /** The metric that backs an action, drawn from the assessment's own numbers, as parts:
   *  { h: headline (number + context), r: right-hand note, bar, f: footnote, c: compact label }. Null when none applies. */
  function actionMetric(a, r, v) {
    const c = r.categories || {};
    const nm = (c.nutrition && c.nutrition.metrics) || {};
    const wm = (c.weight && c.weight.metrics) || {};
    const bm = (c.balance && c.balance.metrics) || {};
    const rm = (c.recovery && c.recovery.metrics) || {};
    const foot = (t) => `<span>${t}</span>`;
    const id = a.id || '';
    const n7 = v && v.nutrition && v.nutrition.valid7 ? v.nutrition : null;
    if (id === 'protein-consistency' && isNum(nm.avgP) && nm.target) {
      return {
        h: `<b class="tnum">${nm.avgP} g</b> avg <span class="t3">· target ${nm.target} g</span>`,
        r: n7 ? `${n7.hit7}/${n7.valid7} days ≥ ${nm.bandLo} g` : `${nm.hit28}/${nm.valid28} days ≥ ${nm.bandLo} g`,
        bar: meter(nm.avgP, nm.target, { mark: nm.bandLo, tone: 'attention', aria: `Average ${nm.avgP} g of ${nm.target} g` }),
        f: (v ? weekDots(v.nutrition, true) : '') + foot(n7 ? `${n7.hit7} of ${n7.valid7} logged days ≥ ${nm.bandLo} g this week` : `${nm.hit28} of ${nm.valid28} logged days ≥ ${nm.bandLo} g`),
        c: `${nm.avgP}/${nm.target} g avg`,
      };
    }
    if ((id === 'calorie-gap' || id === 'calorie-check' || id === 'eat-more') && isNum(nm.avgCal) && nm.calTarget) {
      return {
        h: `<b class="tnum">${nm.avgCal}</b> kcal avg <span class="t3">· target ${nm.calTarget}</span>`, r: '',
        bar: meter(nm.avgCal, Math.max(nm.avgCal, nm.calTarget) * 1.1, { mark: nm.calTarget, tone: 'neutral', aria: `Average ${nm.avgCal} kcal vs ${nm.calTarget}` }),
        f: foot(plural(nm.calDays, 'fully logged day')), c: `${nm.avgCal}/${nm.calTarget} kcal`,
      };
    }
    if (id === 'consistency' && v && v.training && isNum(v.training.perWeek)) {
      const t = v.training;
      return {
        h: `<b class="tnum">${num(t.perWeek, 1)}</b> sessions/wk <span class="t3">· plan ${t.plan}</span>`, r: '',
        bar: meter(t.perWeek, Math.max(t.plan, t.perWeek), { mark: t.plan, tone: 'attention', aria: `${num(t.perWeek, 1)} of ${t.plan} sessions a week` }),
        f: foot(`${plural(t.strength28, 'strength session')} in the last 28 days`), c: `${num(t.perWeek, 1)}/${t.plan} a wk`,
      };
    }
    if (/^focus-/.test(id)) {
      const g = id.slice(6), gs = (bm.groups || {})[g];
      if (gs && isNum(gs.sets) && gs.target > 0) return {
        h: `<b class="tnum">${num(gs.sets, 0)}</b> of ~${Math.round(gs.target)} sets <span class="t3">· ${esc(g)}, 28 days</span>`, r: '',
        bar: meter(gs.sets, gs.target, { tone: 'attention', aria: `${gs.sets} of ${gs.target} sets` }),
        f: gs.daysSince != null ? foot(`Last trained ${plural(gs.daysSince, 'day')} ago`) : '', c: `${num(gs.sets, 0)}/${Math.round(gs.target)} sets`,
      };
    }
    if ((id === 'upper-lower' || id === 'push-pull') && isNum(id === 'upper-lower' ? bm.upperShare : bm.pushShare)) {
      const sh = id === 'upper-lower' ? bm.upperShare : bm.pushShare;
      const [a1, b1] = id === 'upper-lower' ? ['Upper', 'Lower'] : ['Push', 'Pull'];
      return {
        h: `<b class="tnum">${a1} ${Math.round(sh * 100)}%</b>`, r: `${b1} ${Math.round((1 - sh) * 100)}%`,
        bar: `<div class="ov-split" role="img" aria-label="${a1} ${Math.round(sh * 100)}%, ${b1} ${Math.round((1 - sh) * 100)}% of sets, 28 days"><i style="width:${(sh * 100).toFixed(0)}%"></i><i></i></div>`,
        f: '', c: `${Math.round(sh * 100)}% ${a1.toLowerCase()}`,
      };
    }
    if (id === 'recovery-week' && isNum(rm.sets7)) {
      return {
        h: `<b class="tnum">${rm.sets7}</b> sets this week${isNum(rm.typical) ? ` <span class="t3">· typical ~${rm.typical}</span>` : ''}`, r: '',
        bar: isNum(rm.typical) ? meter(rm.sets7, Math.max(rm.sets7, rm.typical) * 1.15, { mark: rm.typical, tone: 'attention', aria: `${rm.sets7} sets vs typical ${rm.typical}` }) : '',
        f: foot(`${plural(rm.signals || 0, 'strain signal')} in your logs`), c: isNum(rm.typical) ? `${rm.sets7} vs ~${rm.typical} sets` : `${rm.sets7} sets`,
      };
    }
    if (id === 'ease-deficit' && isNum(wm.perWeekPct)) {
      const p = Math.abs(wm.perWeekPct);
      return {
        h: `<b class="tnum">${num(p, 2)}%</b> of bodyweight a week`, r: 'typical 0.5–1%',
        bar: meter(p, Math.max(1.6, p * 1.1), { band: [0.5, 1], dot: true, tone: 'attention', aria: `${num(p, 2)}% a week; typical 0.5 to 1%` }), f: '', c: `${num(p, 2)}%/wk`,
      };
    }
    if (id === 'log-food') {
      const have = nm.valid28 || 0;
      return { h: `<b class="tnum">${have}</b> of 28 days logged`, r: '', bar: meter(have, 18, { tone: 'muted', mark: 5, aria: `${have} logged days` }), f: '', c: `${have}/28 days` };
    }
    if (id === 'log-weight') {
      const have = wm.days28 || 0;
      return { h: `<b class="tnum">${have}</b> weigh-in days in 4 weeks`, r: '', bar: meter(Math.min(have, 10), 10, { tone: 'muted', mark: 6, aria: `${have} weigh-in days` }), f: '', c: `${have} days` };
    }
    return null;
  }

  function actionCard(a, i, r, v, opts, full) {
    const link = () => {
      if (!a.act || !ACT[a.act]) return '';
      if (a.act === 'quickGen' && !opts.genType) return '';
      return `<button type="button" class="btn-link footnote ov-go" data-act="${a.act}"${a.act === 'quickGen' ? ` data-k="${esc(opts.genType)}"` : ''}>${ACT[a.act]}${I('chevR', 13)}</button>`;
    };
    const cat = ICON[a.category] || 'target';
    const m = actionMetric(a, r, v);
    let mh = '';
    if (m && full) mh = `<div class="ov-am"><div class="ov-am-h"><span>${m.h}</span><span class="t3 tnum">${m.r || ''}</span></div>${m.bar}${m.f ? `<div class="ov-am-f footnote t3 tnum">${m.f}</div>` : ''}</div>`;
    else if (m && m.bar) mh = `<div class="ov-am-c">${m.bar}<span class="tnum">${m.c}</span></div>`; // collapsed: one bar + one number
    return `<li class="ov-act"><span class="ov-n" aria-hidden="true">${i + 1}</span><div class="ov-act-b">
      <div class="${full ? 'strong' : 'ov-act-t'}"><span class="ov-act-i" aria-hidden="true">${I(cat, 13)}</span>${esc(a.text)}</div>
      ${mh}
      ${full && a.why ? `<p class="ov-why-l">${esc(firstSentence(a.why))}</p>` : ''}
      ${full ? link() : ''}
    </div></li>`;
  }

  /* ═════════════════════ EXPANDED SECTIONS ═════════════════════ */
  const secHead = (icon, title, chips) => `<div class="ov-sh"><span class="ov-sh-t">${I(icon, 15)}${esc(title)}</span>${chips || ''}</div>`;
  const chip = (c) => (c ? `<span class="ov-chip ${st(c)}">${STATUS[st(c)]}</span>` : '');
  const kind = (k) => `<span class="ov-kind ${k}">${k === 'measured' ? 'Measured' : k === 'calculated' ? 'Calculated' : 'Estimate'}</span>`;

  function bodySection(r, v) {
    const c = r.categories || {};
    const W = c.weight, B = c.body;
    const wm = (W && W.metrics) || {}, bm = (B && B.metrics) || {};
    const u = v ? v.unit : wm.unit || 'lb';
    const cards = [];
    const card = (title, k, s, delta, cat, aria, fmt, minSpan, note) => {
      const head = `<div class="ov-cc-h"><span class="ov-cc-t"><i class="ov-dot ${st(cat)}" aria-hidden="true"></i>${esc(title)}</span>${kind(k)}</div>`;
      const last = s.pts[s.pts.length - 1];
      return `<div class="ov-cc">${head}<div class="ov-cc-v tnum"><b>${esc(fmt(last.v))}</b><small>${last.k === v.day ? 'today' : fmtDay(last.k)}</small>${delta}</div>${chart(s, { aria: `${title}, last 8 weeks`, fmt, minSpan, cls: st(cat) })}${note ? `<p class="ov-cc-n">${esc(note)}</p>` : ''}</div>`;
    };
    const dchip = (val, unit, tone, dir) => {
      if (dir === 'stable') return `<span class="ov-delta ${tone}">${arrow('stable')}Steady<small> · 4 wk</small></span>`;
      return isNum(val) && (dir === 'up' || dir === 'down') ? `<span class="ov-delta ${tone}">${arrow(dir)}${signed(val, 1)} ${unit}<small> · ${dir === bm.fatDir && unit === 'pts' && bm.fatOver ? esc(bm.fatOver.replace(' weeks', ' wk')) : '4 wk'}</small></span>` : '';
    };
    const needs = [];
    // Not enough for a chart: progress toward 6 days, or (with 6+) toward the 2-week spread the trend rules also need
    const chartNeed = (icon, ser, what) => (ser.n >= 6 ? needRow(icon, Math.min(ser.span, 14), 14, 'days', `${what}: readings need to span 2 weeks`) : needRow(icon, ser.n, 6, 'days', `${what}: readings on 6 days across 2 weeks`));
    // The trend line follows the assessment's verdict: where it calls an area steady (a change within scale noise or
    // below its meaningful threshold), no slope is drawn, even if the raw fit leans one way
    const keep = (ser, moving) => (ser && ser.trend && !moving ? Object.assign({}, ser, { trend: null }) : ser);
    if (v) v = Object.assign({}, v, {
      weight: keep(v.weight, known(W) && (wm.dir === 'up' || wm.dir === 'down')),
      fat: keep(v.fat, known(B) && !!(bm.fatDown || bm.fatUp)),
      lean: keep(v.lean, known(B) && (bm.leanDir === 'up' || bm.leanDir === 'down')),
    });
    if (v && v.weight.enough) cards.push(card('Weight', 'measured', v.weight, dchip(known(W) ? wm.change28 : null, u, st(W), known(W) ? wm.dir : null), W, 'Weight', (x) => `${num(x, 1)} ${u}`, u === 'kg' ? 1 : 2, ''));
    else if (v) needs.push(chartNeed('scale', v.weight, 'Weight chart'));
    if (v && v.fat.enough) cards.push(card('Body fat', 'estimate', v.fat, dchip(known(B) ? bm.fatChange : null, 'pts', st(B), !known(B) || !bm.fatDir ? null : bm.fatDown || bm.fatUp ? (bm.fatChange < 0 ? 'down' : 'up') : 'stable'), B, 'Body fat', (x) => `${num(x, 1)}%`, 1, bm.fatDir && !bm.fatDown && !bm.fatUp ? 'Within normal scale variation (±1–2 points).' : ''));
    else if (v && v.fat.n) needs.push(chartNeed('body', v.fat, 'Body-fat chart'));
    if (v && v.lean.enough) cards.push(card('Lean mass', v.lean.kind, v.lean, dchip(known(B) ? bm.leanChange28 : null, u, bm.leanLoss ? 'attention' : 'neutral', known(B) ? bm.leanDir : null), B, 'Lean mass', (x) => `${num(x, 1)} ${u}`, u === 'kg' ? 1 : 2, bm.leanLoss ? 'A falling lean estimate is possible muscle loss, not proof of it.' : v.lean.kind === 'calculated' ? 'Calculated from weight × (1 − body fat %).' : ''));
    if (!cards.length && !needs.length) return '';
    return `<section class="ov-sec-b">${secHead('scale', 'Weight & body composition', '')}
      ${cards.length ? `<div class="ov-ccs">${cards.join('')}</div><p class="ov-legend footnote t3"><span><i class="ov-lg dot"></i>Measured</span><span><i class="ov-lg ring"></i>Estimate</span><span><i class="ov-lg trend"></i>4-week trend</span><span>No numeric weight goal is set in Forge, so no goal line.</span></p>` : ''}
      ${needs.join('')}
    </section>`;
  }

  function nutritionSection(r, v) {
    const N = (r.categories || {}).nutrition;
    const m = (N && N.metrics) || {};
    const n = v && v.nutrition;
    if (!n || !n.everLogged) {
      return `<section class="ov-sec-b">${secHead('food', 'Nutrition', chip(N))}${needRow('food', 0, 5, 'days', 'Log food on 5 days to see protein patterns')}</section>`;
    }
    const today = n.today
      ? `<div class="ov-stat"><div class="ov-stat-h"><span>Today so far</span><span class="tnum"><b>${n.today.p}</b> / ${n.target} g</span></div>${meter(n.today.p, n.target, { mark: n.lo, tone: n.today.p >= n.lo ? 'positive' : 'neutral', aria: `${n.today.p} of ${n.target} g today` })}</div>`
      : `<div class="ov-stat"><div class="ov-stat-h"><span>Today so far</span><span class="t3">nothing logged yet</span></div></div>`;
    const avg = known(N) && isNum(m.avgP)
      ? `<div class="ov-stat"><div class="ov-stat-h"><span>Average, ${plural(m.valid28, 'logged day')}</span><span class="tnum"><b>${m.avgP}</b> / ${m.target} g</span></div>${meter(m.avgP, m.target, { mark: m.bandLo, tone: st(N), aria: `Average ${m.avgP} of ${m.target} g` })}<div class="ov-stat-f footnote t3 tnum">${m.hit28} of ${m.valid28} logged days ≥ ${m.bandLo} g${m.incomplete28 ? ` · ${plural(m.incomplete28, 'possibly incomplete day')} left out` : ''}</div></div>`
      : needRow('food', m.valid28 || 0, 5, 'days', 'Averages need 5 complete logged days in 4 weeks');
    const cal = known(N) && isNum(m.avgCal) && m.calTarget
      ? `<div class="ov-stat"><div class="ov-stat-h"><span>Calories, ${plural(m.calDays, 'fully logged day')}</span><span class="tnum"><b>${m.avgCal}</b> / ${m.calTarget}</span></div>${meter(m.avgCal, Math.max(m.avgCal, m.calTarget) * 1.1, { mark: m.calTarget, tone: Math.abs(m.calOff || 0) >= 0.12 ? 'attention' : 'positive', aria: `Average ${m.avgCal} kcal vs ${m.calTarget}` })}</div>`
      : '';
    return `<section class="ov-sec-b">${secHead('food', 'Nutrition', chip(N))}
      <div class="ov-stat"><div class="ov-stat-h"><span>Protein, last 7 days</span><span class="tnum t3">${n.valid7 ? `${n.hit7}/${n.valid7} logged days ≥ ${n.lo} g` : 'no complete days logged'}</span></div>${weekDots(n)}
      <p class="ov-legend footnote t3"><span><i class="ov-lg hit"></i>≥ ${n.lo} g</span><span><i class="ov-lg under"></i>Under</span><span><i class="ov-lg none"></i>Not logged</span><span><i class="ov-lg partial"></i>Possibly incomplete</span></p></div>
      ${today}${avg}${cal}
    </section>`;
  }

  function trainingSection(r, v) {
    const c = r.categories || {};
    const Bl = c.balance, S = c.strength;
    const t = v && v.training;
    if (!t) return `<section class="ov-sec-b">${secHead('dumbbell', 'Training', '')}${needRow('dumbbell', 0, 3, 'sessions', 'Log strength workouts to see frequency, balance and strength')}</section>`;
    // Weekly sessions vs plan (rolling 7-day blocks; untracked weeks are drawn empty, not as zero)
    const max = Math.max(t.plan, ...t.buckets.map((b) => b.n), 1) * 1.15;
    const labels = [3, 2, 1, 0].map((k) => (k === 0 ? (t.endsToday ? 'Last 7 d' : 'To yest.') : `${k} wk ago`));
    const bars = t.buckets
      .map((b, i) => `<li class="${b.tracked ? (b.n >= t.plan ? 'met' : 'below') : 'untracked'}"><span class="ov-wb-v tnum">${b.tracked ? b.n : '–'}</span><span class="ov-wb-c"><i style="height:${b.tracked ? Math.max(3, (b.n / max) * 100).toFixed(0) : 0}%"></i><b class="ov-wb-pl" style="bottom:${((t.plan / max) * 100).toFixed(1)}%"></b></span><span class="ov-wb-l">${labels[i]}</span></li>`)
      .join('');
    const freq = `<div class="ov-stat"><div class="ov-stat-h"><span>Strength sessions per week</span><span class="tnum">${isNum(t.perWeek) ? `<b>${num(t.perWeek, 1)}</b> avg · ` : ''}<span class="ov-wb-key"></span>plan ${t.plan}</span></div><div class="ov-wbars"><ol>${bars}</ol></div>${t.buckets.some((b) => !b.tracked) ? '<div class="ov-stat-f footnote t3">Weeks before your first logged session are left blank.</div>' : ''}</div>`;
    // Muscle groups: sets vs target over 28 days
    let groups = '';
    const gs = (Bl && Bl.metrics && Bl.metrics.groups) || t.groups;
    if (known(Bl) && gs) {
      groups = `<div class="ov-stat"><div class="ov-stat-h"><span>Sets per muscle group, 28 days</span>${chip(Bl)}</div><ul class="ov-gbars">${GROUPS.filter((g) => gs[g])
        .map((g) => {
          const x = gs[g], ratio = x.target ? x.sets / x.target : 0;
          const cls = ratio >= 0.8 ? 'positive' : ratio < 0.4 ? 'attention' : 'neutral';
          return `<li><span class="ov-gl">${WT.cap(g)}</span>${meter(x.sets, Math.max(x.target, x.sets), { mark: x.target, tone: cls, aria: `${WT.cap(g)} ${x.sets} of ${Math.round(x.target)} sets` })}<span class="ov-gv tnum">${num(x.sets, 0)}<small>/${Math.round(x.target)}</small></span></li>`;
        })
        .join('')}</ul></div>`;
    } else groups = needRow('sliders', needOf('balance', Bl).have, 3, 'sessions', 'Muscle balance needs 3 strength sessions in 28 days');
    // Comparable lifts: last 3 weeks vs the 5 before
    let lifts = '';
    if (known(S) && list(S.metrics && S.metrics.lifts).length) {
      const L = S.metrics.lifts.slice().sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 5);
      const lim = Math.max(10, ...L.map((l) => Math.abs(l.pct)));
      lifts = `<div class="ov-stat"><div class="ov-stat-h"><span>Comparable lifts</span>${chip(S)}</div><ul class="ov-lifts">${L.map((l) => {
        const w = (Math.abs(l.pct) / lim) * 50;
        return `<li class="${l.dir}"><span class="ov-ln">${esc(l.name)}</span><span class="ov-lb" role="img" aria-label="${signed(l.pct, 1)}%"><i style="${l.pct < 0 ? `right:50%;width:${w.toFixed(1)}%` : `left:50%;width:${w.toFixed(1)}%`}"></i></span><span class="ov-lv tnum">${signed(l.pct, 0)}%</span></li>`;
      }).join('')}</ul><div class="ov-stat-f footnote t3">Last 3 weeks vs the 5 before · ${L.some((l) => l.loaded) ? 'est. 1RM' : 'reps'}${L.some((l) => !l.loaded) && L.some((l) => l.loaded) ? ' or reps' : ''}. Per-exercise charts are in Progress → Strength.</div></div>`;
    } else lifts = needRow('dumbbell', needOf('strength', S).have, 2, 'lifts', 'Strength trend: 2 lifts logged twice in each of the last 3 and prior 5 weeks');
    return `<section class="ov-sec-b">${secHead('dumbbell', 'Training', '')}${freq}${groups}${lifts}</section>`;
  }

  function recoverySection(r, v) {
    const R = (r.categories || {}).recovery;
    const m = (R && R.metrics) || {};
    const rc = (v && v.training && v.training.recovery) || null;
    const rhr = v && v.rhr;
    if (!known(R) && !rhr) return `<section class="ov-sec-b">${secHead('moon', 'Recovery', chip(R))}${needRow('moon', needOf('recovery', R).have, 3, 'sessions', 'Recovery signals need 3 strength sessions in 28 days')}</section>`;
    const tiles = [];
    const src = known(R) ? m : rc || {};
    if (isNum(src.sets7)) tiles.push(`<div class="ov-mini"><span class="ov-mini-l">Sets, last 7 days</span><b class="tnum">${src.sets7}</b>${isNum(src.typical) ? `<small class="t3 tnum">typical ~${src.typical}</small>${meter(src.sets7, Math.max(src.sets7, src.typical) * 1.15, { mark: src.typical, tone: src.sets7 >= src.typical * 1.35 ? 'attention' : 'neutral', aria: '' })}` : '<small class="t3">no typical week yet</small>'}</div>`);
    if (isNum(src.streak) && isNum(src.streakLimit)) {
      const dots = Array.from({ length: src.streakLimit }, (_, i) => `<i class="${i < src.streak ? 'on' : ''}"></i>`).join('');
      tiles.push(`<div class="ov-mini"><span class="ov-mini-l">Days in a row</span><b class="tnum">${src.streak}</b><small class="t3 tnum">limit ${src.streakLimit}</small><span class="ov-streak${src.streak >= src.streakLimit ? ' over' : ''}" aria-hidden="true">${dots}</span></div>`);
    }
    if (isNum(src.longestGap28)) tiles.push(`<div class="ov-mini"><span class="ov-mini-l">Longest rest, 28 d</span><b class="tnum">${src.longestGap28}</b><small class="t3">${src.longestGap28 === 1 ? 'day' : 'days'}</small></div>`);
    if (isNum(src.daysSinceStrength)) tiles.push(`<div class="ov-mini"><span class="ov-mini-l">Since strength</span><b class="tnum">${src.daysSinceStrength}</b><small class="t3">${src.daysSinceStrength === 1 ? 'day' : 'days'}</small></div>`);
    const inferred = tiles.length ? `<div class="ov-src"><span class="ov-kind inferred">From your training logs</span></div><div class="ov-minis">${tiles.join('')}</div>` : '';
    const hr = rhr
      ? `<div class="ov-src"><span class="ov-kind imported">Imported resting HR</span><span class="footnote t3">from your heart &amp; activity paste · information only</span></div><div class="ov-minis"><div class="ov-mini"><span class="ov-mini-l">Resting HR, 7-day avg</span><b class="tnum">${rhr.avg7}</b><small class="t3">bpm${rhr.baseline != null ? ` · baseline ${rhr.baseline}` : ''}</small>${rhr.baseline != null && isNum(rhr.diff) ? `<span class="ov-delta ${rhr.diff >= 5 ? 'attention' : 'neutral'}">${arrow(rhr.diff > 0.5 ? 'up' : rhr.diff < -0.5 ? 'down' : 'stable')}${signed(rhr.diff, 0)} bpm</span>` : ''}</div></div>`
      : '';
    return `<section class="ov-sec-b">${secHead('moon', 'Recovery', chip(R))}${inferred}${hr}<p class="ov-legend footnote t3">Sleep and HRV are not available in Forge.</p></section>`;
  }

  /* The written assessment, behind its own disclosure */
  function goalLine(g) {
    if (!g) return '';
    const sec = list(g.secondary);
    const recomp = g.mode === 'fat-loss' && sec.includes('muscle-gain');
    const name = recomp ? 'fat loss, keeping muscle' : GOAL[g.mode] || 'general fitness';
    const from = g.source === 'goals' && g.line ? `from “${esc(g.line)}”` : g.source === 'none' ? 'no goal set' : 'no goal keyword matched';
    return `${I('target', 13)}<span>Goal: <b>${esc(name)}</b> · ${from}</span>`;
  }
  function evidence(conf, ev, stale) {
    const parts = [];
    if (CONF[conf]) parts.push(CONF[conf]);
    list(ev).slice(0, 3).forEach((e) => parts.push(esc(e)));
    if (stale) parts.push('earlier reading, no new data');
    return parts.length ? `<p class="ov-ev">${parts.join(' · ')}</p>` : '';
  }
  function analysisHtml(r) {
    const cats = r.categories || {};
    const rows = [];
    const row = (label, status, text, ev) => `<li class="ov-row"><i class="ov-dot ${stat(status)}" aria-hidden="true"></i><div class="ov-rb"><div class="ov-rh"><span class="ov-rl">${esc(label)}</span><span class="ov-rs ${stat(status)}">${STATUS[stat(status)]}</span></div>${text ? `<p>${esc(text)}</p>` : ''}${ev || ''}</div></li>`;
    if (r.trajectory && r.trajectory.text) rows.push(row('Overall trajectory', r.trajectory.status, r.trajectory.text, ''));
    if (r.alignment && r.alignment.text) rows.push(row('Goal alignment', r.alignment.status, r.alignment.text, ''));
    ORDER.forEach((id) => {
      const c = cats[id];
      if (!c) return;
      if (!known(c)) rows.push(row(c.label || LABEL[id], 'unknown', c.need || '', ''));
      else rows.push(row(c.label || LABEL[id], c.status, c.text, evidence(c.confidence, c.evidence, c.stale)));
    });
    const h = r.horizons || {};
    const hz = [['daily', 'Today'], ['weekly', 'This week'], ['monthly', 'This month']]
      .map(([k, l]) => [l, list(h[k]).slice(0, 2)])
      .filter(([, x]) => x.length)
      .map(([l, x]) => `<div class="ov-hz"><dt>${l}</dt><dd>${x.map(esc).join(' ')}</dd></div>`);
    return `<details class="ov-full" ${WT.h.keepOpen('overall-full')}><summary>${I('book', 14)}<span>Full analysis</span>${I('chevD', 14)}</summary>
      <ul class="ov-rows">${rows.join('')}</ul>
      ${hz.length ? `<h4 class="ov-sec">By horizon</h4><dl class="ov-hzs">${hz.join('')}</dl>` : ''}
    </details>`;
  }

  function assessedText(r) {
    const at = (WT.db && WT.db.intel && WT.db.intel.assessedAt) || r.at;
    if (!at || isNaN(new Date(at))) return '';
    const rel = WT.fmtRelDay(at);
    return `Assessed ${/^\d/.test(rel) || /ago$/.test(rel) ? rel : rel.replace(/^Today$/, 'today').replace(/^Yesterday$/, 'yesterday')}`;
  }

  /* ═════════════════════ RENDER ═════════════════════ */
  function emptyHtml(r) {
    const c = r.categories || {};
    const steps = [
      ['scale', 'Weigh in', needOf('weight', c.weight), 6, 'days'],
      ['food', 'Log food', needOf('nutrition', c.nutrition), 5, 'days'],
      ['dumbbell', 'Log strength workouts', needOf('balance', c.balance), 3, 'sessions'],
    ];
    return `<div class="panel ov-prog ov-empty"><div class="ov-top"><span class="ov-k">Overall progress</span></div>
      <p class="t2 footnote ov-sumtxt">Not enough logged data for an overall assessment yet. Each bar fills as you log; the first areas appear once one is full.</p>
      <ul class="ov-steps">${steps.map(([ic, t, n, min, unit]) => `<li><span class="ov-ti">${I(ic, 15)}</span><div class="ov-need-b"><div class="ov-need-h"><span>${t}</span><span class="tnum t3">${Math.min(n.have, min)}/${min} ${unit}</span></div>${meter(Math.min(n.have, min), min, { tone: n.have >= min ? 'positive' : 'muted', aria: `${Math.min(n.have, min)} of ${min} ${unit}` })}</div></li>`).join('')}</ul>
    </div>`;
  }

  function render(r, opts, v) {
    opts = opts || {};
    const cats = r.categories || {};
    const ids = ORDER.filter((id) => cats[id]);
    const shown = ids.filter((id) => known(cats[id]));
    const actions = list(r.actions).slice(0, 3);
    const date = assessedText(r);
    if (!shown.length) return emptyHtml(r);

    const tone = TONE[r.headline && r.headline.tone] || 'neutral';
    const tiles = ids.map((id) => tile(id, cats[id], v)).join('');
    const next = actions.length ? `<ol class="ov-next" aria-label="Suggestions">${actions.slice(0, 2).map((a, i) => actionCard(a, i, r, v, opts, false)).join('')}</ol>` : '';
    const plan = actions.length ? `<section class="ov-sec-b">${secHead('zap', 'Action plan', '')}<ol class="ov-plan">${actions.map((a, i) => actionCard(a, i, r, v, opts, true)).join('')}</ol></section>` : '';
    const goal = goalLine(r.goal);
    const summary = firstSentence(r.summary);

    return `<details class="panel ov-prog tone-${tone}" ${WT.h.keepOpen('overall')}>
      <summary class="ov-sum">
        <div class="ov-hero">${ring(ids, cats, tone)}<div class="ov-hero-t">
          <div class="ov-kr"><span class="ov-k">Overall progress</span><span class="ov-more"><span class="o">Details</span><span class="c">Hide</span>${I('chevD', 14)}</span></div>
          <div class="ov-head">${esc((r.headline && r.headline.text) || 'Your overall progress')}</div>
          ${summary ? `<p class="ov-sumtxt" title="${esc(summary)}">${esc(summary)}</p>` : ''}
        </div></div>
        <ul class="ov-inds" aria-label="Status by area">${tiles}</ul>
        ${next}
      </summary>
      <div class="ov-body">
        ${goal || date ? `<p class="ov-goal">${goal}${date ? `<span class="ov-at tnum">${esc(date)}</span>` : ''}</p>` : ''}
        ${plan}
        ${bodySection(r, v)}
        ${nutritionSection(r, v)}
        ${trainingSection(r, v)}
        ${recoverySection(r, v)}
        ${analysisHtml(r)}
        <p class="ov-basis">Calculated on this device from your logged data. Body-fat and lean-mass figures are estimates; days you don’t log are left out, never counted as zero.</p>
      </div>
    </details>`;
  }

  /** Home panel. opts.genType: the workout type Home recommends (for a “Generate workout” action link). */
  WT.overallHomeCard = function (opts) {
    try {
      const r = WT.intel && WT.intel.current ? WT.intel.current() : null;
      if (!r || typeof r !== 'object' || !r.categories) return '';
      let v = null;
      try {
        v = WT.intel.snapshot ? WT.overallViz(WT.intel.snapshot(), r) : null;
      } catch (e) {
        v = null; // visuals are optional: the panel still renders from the assessment alone
      }
      return render(r, opts || {}, v);
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('Overall progress panel', e);
      return '';
    }
  };
  WT.overallRender = render; // pure: (result, opts, viz?) → HTML (tests and fixtures)
})();
