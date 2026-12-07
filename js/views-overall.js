/* Views: Home → Overall progress panel. Presentation only — the assessment comes from WT.intel.current()
 * (js/intel-data.js, js/intel.js, js/intel-training.js; contract in docs/INTEL_CONTRACT.md).
 * Collapsed: headline, one-sentence summary, one status per category, the top 2 suggestions (all ≤ 3 in the plan).
 * Expanded: trajectory, goal alignment, each category with its evidence, the action plan, horizons and basis.
 * Open/closed survives re-renders via H.keepOpen('overall'). Never throws: any failure renders nothing. */
globalThis.WT = globalThis.WT || {};
WT.intel = WT.intel || {};
(function () {
  const WT = globalThis.WT;
  const esc = (s) => WT.esc(s == null ? '' : String(s));
  const I = (n, s) => (WT.icon ? WT.icon(n, s) : '');

  const ORDER = ['weight', 'body', 'nutrition', 'balance', 'strength', 'recovery'];
  const LABEL = { weight: 'Weight', body: 'Body composition', nutrition: 'Nutrition', balance: 'Workout balance', strength: 'Strength', recovery: 'Recovery' };
  const SHORT = { weight: 'Weight', body: 'Body', nutrition: 'Nutrition', balance: 'Balance', strength: 'Strength', recovery: 'Recovery' };
  const STATUS = { positive: 'Improving', 'on-track': 'On track', neutral: 'Steady', attention: 'Needs attention', unknown: 'Not enough data' };
  const BRIEF = Object.assign({}, STATUS, { attention: 'Needs focus', unknown: 'Needs data' }); // collapsed grid: fits a third of a phone
  const CONF = { sufficient: '', limited: 'Limited data', insufficient: 'Not enough data', unavailable: 'No data yet' };
  const GOAL = { 'fat-loss': 'fat loss', 'muscle-gain': 'muscle gain', strength: 'strength', maintain: 'maintenance', general: 'general fitness' };
  const ACT = { homeFood: 'Log food', logWeight: 'Log weight', quickGen: 'Generate workout' };
  const TONE = { positive: 'positive', neutral: 'neutral', attention: 'attention' };

  const known = (c) => c && c.status && c.status !== 'unknown' && c.confidence !== 'insufficient' && c.confidence !== 'unavailable';
  const stat = (s) => (STATUS[s] ? s : 'neutral');
  const dot = (s) => `<i class="ov-dot ${stat(s)}" aria-hidden="true"></i>`;
  const list = (a) => (Array.isArray(a) ? a.filter((x) => x != null && x !== '') : []);

  function goalLine(g) {
    if (!g) return '';
    const sec = list(g.secondary);
    const recomp = g.mode === 'fat-loss' && sec.includes('muscle-gain');
    const name = recomp ? 'fat loss, keeping muscle' : GOAL[g.mode] || 'general fitness';
    const from = g.source === 'goals' && g.line ? `from “${esc(g.line)}”` : g.source === 'none' ? 'no goal set' : 'no goal keyword matched';
    return `Goal: ${esc(name)} · ${from}`;
  }

  function assessedText(r) {
    const at = (WT.db && WT.db.intel && WT.db.intel.assessedAt) || r.at;
    if (!at || isNaN(new Date(at))) return '';
    const rel = WT.fmtRelDay(at);
    return `Assessed ${/^\d/.test(rel) || /ago$/.test(rel) ? rel : rel.replace(/^Today$/, 'today').replace(/^Yesterday$/, 'yesterday')}`;
  }

  /** Evidence footnote: confidence label first (when not sufficient), then the evidence strings. */
  function evidence(conf, ev, stale) {
    const parts = [];
    if (CONF[conf]) parts.push(CONF[conf]);
    list(ev).slice(0, 3).forEach((e) => parts.push(esc(e)));
    if (stale) parts.push('earlier reading, no new data');
    return parts.length ? `<p class="ov-ev">${parts.join(' · ')}</p>` : '';
  }

  function rowsHtml(r) {
    const cats = r.categories || {};
    const rows = [];
    const row = (cls, label, status, text, ev) =>
      `<li class="ov-row ${cls}">${dot(status)}<div class="ov-rb"><div class="ov-rh"><span class="ov-rl">${esc(label)}</span><span class="ov-rs ${stat(status)}">${STATUS[stat(status)]}</span></div>${text ? `<p>${esc(text)}</p>` : ''}${ev || ''}</div></li>`;
    if (r.trajectory && r.trajectory.text) rows.push(row('lead', 'Overall trajectory', r.trajectory.status, r.trajectory.text, ''));
    if (r.alignment && r.alignment.text) rows.push(row('lead', 'Goal alignment', r.alignment.status, r.alignment.text, ''));
    const missing = [];
    ORDER.forEach((id) => {
      const c = cats[id];
      if (!c) return;
      if (!known(c)) {
        missing.push({ label: c.label || LABEL[id], need: c.need });
        return;
      }
      rows.push(row('', c.label || LABEL[id], c.status, c.text, evidence(c.confidence, c.evidence, c.stale)));
    });
    return { rows, missing };
  }

  function missingHtml(missing, r) {
    const names = missing.map((m) => esc(m.label));
    const needs = (list(r.missing).length ? list(r.missing) : missing.map((m) => m.need).filter(Boolean)).slice(0, 4).map((t) => esc(String(t).replace(/\.$/, '')));
    if (!names.length && !needs.length) return '';
    const a = names.length ? `Not assessed yet: ${names.join(', ')}.` : '';
    const b = needs.length ? ` What would help: ${needs.join('; ')}.` : '';
    return `<p class="ov-miss">${I('info', 14)}<span>${a}${b}</span></p>`;
  }

  function planHtml(actions, opts) {
    if (!actions.length) return '';
    const link = (a) => {
      if (!a.act || !ACT[a.act]) return '';
      if (a.act === 'quickGen' && !opts.genType) return '';
      return `<button type="button" class="btn-link footnote ov-go" data-act="${a.act}"${a.act === 'quickGen' ? ` data-k="${esc(opts.genType)}"` : ''}>${ACT[a.act]}${I('chevR', 13)}</button>`;
    };
    return `<h4 class="ov-sec">Action plan</h4><ol class="ov-plan">${actions
      .map((a, i) => `<li><span class="ov-n" aria-hidden="true">${i + 1}</span><div class="ov-rb"><div class="strong">${esc(a.text)}</div>${a.why ? `<p>${esc(a.why)}</p>` : ''}${evidence('', a.evidence)}${link(a)}</div></li>`)
      .join('')}</ol>`;
  }

  function horizonsHtml(h) {
    if (!h) return '';
    const rows = [['daily', 'Today'], ['weekly', 'This week'], ['monthly', 'This month']]
      .map(([k, l]) => [l, list(h[k]).slice(0, 2)])
      .filter(([, v]) => v.length)
      .map(([l, v]) => `<div class="ov-hz"><dt>${l}</dt><dd>${v.map(esc).join(' ')}</dd></div>`);
    return rows.length ? `<h4 class="ov-sec">By horizon</h4><dl class="ov-hzs">${rows.join('')}</dl>` : '';
  }

  function render(r, opts) {
    const cats = r.categories || {};
    const ids = ORDER.filter((id) => cats[id]);
    const shown = ids.filter((id) => known(cats[id]));
    const actions = list(r.actions).slice(0, 3);
    const date = assessedText(r);
    const goal = goalLine(r.goal);

    if (!shown.length) {
      const need = list(r.missing)[0];
      return `<div class="panel ov-prog ov-empty"><div class="ov-top"><span class="ov-k">Overall progress</span></div>
        <p class="t2 footnote ov-sumtxt">Not enough logged data for an overall assessment yet${need ? ` — ${esc(need.charAt(0).toLowerCase() + need.slice(1)).replace(/\.$/, '')}` : ''}.</p></div>`;
    }

    const tone = TONE[r.headline && r.headline.tone] || 'neutral';
    const inds = ids
      .map((id) => {
        const st = known(cats[id]) ? stat(cats[id].status) : 'unknown';
        return `<li class="ov-ind" title="${esc(LABEL[id])}: ${STATUS[st]}">${dot(st)}<span class="ov-il">${SHORT[id]}</span><span class="ov-is ${st}">${BRIEF[st]}</span></li>`;
      })
      .join('');
    const sugg = actions.length ? `<ol class="ov-next" aria-label="Suggestions">${actions.slice(0, 2).map((a) => `<li>${esc(a.text)}</li>`).join('')}</ol>` : '';
    const { rows, missing } = rowsHtml(r);

    return `<details class="panel ov-prog tone-${tone}" ${WT.h.keepOpen('overall')}>
      <summary class="ov-sum">
        <div class="ov-top"><span class="ov-k">Overall progress</span>${date ? `<span class="footnote t3 tnum">${esc(date)}</span>` : ''}</div>
        <div class="ov-head">${esc((r.headline && r.headline.text) || 'Your overall progress')}</div>
        ${r.summary ? `<p class="ov-sumtxt">${esc(r.summary)}</p>` : ''}
        <ul class="ov-inds" aria-label="Status by area">${inds}</ul>
        ${sugg}
        <div class="ov-foot"><span></span><span class="ov-more"><span class="o">Details</span><span class="c">Hide details</span>${I('chevD', 14)}</span></div>
      </summary>
      <div class="ov-body">
        ${goal ? `<p class="ov-goal">${goal}</p>` : ''}
        <ul class="ov-rows">${rows.join('')}</ul>
        ${missingHtml(missing, r)}
        ${planHtml(actions, opts)}
        ${horizonsHtml(r.horizons)}
        <p class="ov-basis">Calculated on this device from your logged data. Scale body-fat and lean mass are estimates.</p>
      </div>
    </details>`;
  }

  /** Home panel. opts.genType: the workout type Home recommends (for a “Generate workout” action link). */
  WT.overallHomeCard = function (opts) {
    try {
      const r = WT.intel && WT.intel.current ? WT.intel.current() : null;
      if (!r || typeof r !== 'object' || !r.categories) return '';
      return render(r, opts || {});
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('Overall progress panel', e);
      return '';
    }
  };
  WT.overallRender = render; // pure: result → HTML (tests and fixtures)
})();
