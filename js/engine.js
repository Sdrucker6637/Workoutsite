/* Engine: history, progressive overload, workout generation, statistics. Pure logic — no DOM. */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});

  /* ═════════════════════ HISTORY ═════════════════════ */
  WT.sessions = () => WT.db.history.slice().sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));

  const validSet = (s, tt) =>
    s && s.done && (tt === 'cardio' ? +s.time > 0 || +s.dist > 0 : tt === 'time' ? +s.r > 0 : +s.r > 0);

  /** 'drop' | 'buildup' for a multi-stage set, 'straight' for a plain set. */
  WT.setKind = (s) => (WT.isStagedSet(s) ? s.type : 'straight');
  WT.kindOf = (intensity) => (WT.STAGED[intensity] ? intensity : 'straight');

  /* ───────── Set type & technique awareness (see docs/ENHANCEMENT_CONTRACT.md) ───────── */
  const techOfSet = (item, set) => (WT.techOf ? WT.techOf(item, set) : null);
  const sigOf = (t) => (t && WT.techSig ? WT.techSig(t) : '');
  /** Partial reps cover only part of the range of motion: never a strength or rep record against full reps. */
  const isPartialTech = (t) => !!(t && t.id === 'partial');
  WT.isPartialTech = isPartialTech;
  const typeOf = (item) => (WT.setTypeOf ? WT.setTypeOf(item) : 'legacy');
  /** Human name of a set type; 'legacy' = logged before set types were recorded. */
  WT.setTypeName = (t) => (t === 'legacy' ? 'Earlier log (no set type)' : (WT.INTENSITY_INFO && WT.INTENSITY_INFO[t] && WT.INTENSITY_INFO[t].name) || 'Standard');
  /** Short label of a technique, '' for none. */
  const techName = (t) => (t && WT.techLabel ? WT.techLabel(t) : '');

  /**
   * The performed sets of one logged exercise, flattened. Plain sets → { w, r, time, dist, tech[, mini] };
   * each stage of a drop / build-up set → { w, r, time: 0, dist: 0, g, k, tr, tech: null } and `groups` holds
   * the staged sets as arrays of their stages. Rest-pause / mechanical-drop segments stay in `mini` and
   * are never separate sets. kind (optional) filters as in exerciseHistory.
   */
  function flatSets(e, tt, kind) {
    const sets = [], groups = [];
    let g = 0, gtype = null;
    (e.sets || []).forEach((x) => {
      if (kind && WT.setKind(x) !== kind) return;
      if (WT.isStagedSet(x)) {
        if (!x.done) return;
        const parts = x.stages.filter((st) => validSet(st, tt)).map((st, k) => ({ w: +st.w || 0, r: +st.r || 0, time: 0, dist: 0, g, k, tr: +st.tr || null, tech: null }));
        if (!parts.length) return;
        parts.forEach((p) => sets.push(p));
        parts.type = x.type;
        groups.push(parts);
        gtype = gtype || x.type;
        g++;
      } else if (validSet(x, tt)) {
        const f = { w: +x.w || 0, r: +x.r || 0, time: +x.time || 0, dist: +x.dist || 0, tech: techOfSet(e, x) || null };
        if (Array.isArray(x.mini) && (!WT.minisActive || WT.minisActive(e, x))) {
          const mini = x.mini
            .filter((m) => m && m.done !== false && +m.r > 0)
            .map((m) => Object.assign({ w: m.w != null && m.w !== '' ? +m.w || 0 : f.w, r: +m.r || 0 }, m.label ? { label: m.label } : {}));
          if (mini.length) f.mini = mini;
        }
        sets.push(f);
      }
    });
    return { sets, groups, gtype };
  }

  /**
   * All completed performances of one exercise, oldest → newest.
   * kind (optional): 'straight' keeps only plain sets, 'drop' / 'buildup' only that kind of staged set,
   * so a drop set is never compared with plain sets as if its stages were separate sets.
   * Each entry's `sets` is flat ({w, r, …}); a stage carries g (its set's index) and k (stage index).
   * `groups` lists the staged sets as arrays of their stages.
   * Each entry also carries `setType` (WT.setTypeOf: 'legacy' when the log has no set type — never guessed)
   * and `technique` (item-level, or null); each plain flat set carries its effective `tech` and any `mini`.
   * Use WT.comparability / WT.splitHistory / WT.likeForLike before comparing entries with each other.
   * before (optional ISO time): only sessions that started earlier — the records as they stood then.
   */
  WT.exerciseHistory = function (exId, excludeSessionId, kind, before) {
    const ex = WT.ex(exId);
    const tt = ex ? WT.trackType(ex) : 'weight';
    const out = [];
    const cut = before ? new Date(before).getTime() : null;
    WT.sessions().forEach((s) => {
      if (s.id === excludeSessionId) return;
      if (cut != null && !(new Date(s.startedAt).getTime() < cut)) return;
      s.exercises.forEach((e) => {
        if (e.exId !== exId || e.skipped) return;
        const { sets, groups, gtype } = flatSets(e, tt, kind);
        if (!sets.length) return;
        const nSets = groups.length + sets.filter((x) => x.g == null).length;
        out.push({
          date: s.endedAt || s.startedAt,
          sessionId: s.id,
          sets,
          groups,
          kind: !groups.length ? 'straight' : sets.some((x) => x.g == null) ? 'mixed' : gtype,
          intensity: e.intensity,
          setType: typeOf(e),
          technique: techOfSet(e, null) || null,
          variation: e.variation || null,
          repMin: e.repMin,
          repMax: e.repMax,
          targetSets: e.targetSets || nSets,
          effort: e.effort || null,
          metrics: sessionMetrics(sets, tt),
        });
      });
    });
    return out;
  };

  /*
   * Comparison keys. A key describes HOW a performance was done: set type, technique signature
   * (WT.techSig, includes tempo / parameters) and variation. Accepted inputs: a key string, a history entry
   * (optionally with one of its flat sets), a session / plan item (optionally with one of its sets), a plan
   * { intensity, technique, variation }, or { type, tech, variation }.
   */
  function keyParts(x, set) {
    if (!x) return { type: 'legacy', tech: '', variation: null };
    if (typeof x === 'string') {
      try {
        const [type, tech, variation] = JSON.parse(x);
        return { type, tech, variation };
      } catch (err) {
        return { type: 'legacy', tech: '', variation: null };
      }
    }
    if (x.setType !== undefined || (x.sets && x.metrics)) {
      const t = set ? (set.g != null ? null : set.tech) : x.technique;
      return { type: x.setType || typeOf(x), tech: sigOf(t), variation: x.variation || null };
    }
    if (x.type !== undefined && x.tech !== undefined && x.intensity === undefined && x.exId === undefined)
      return { type: x.type || 'legacy', tech: x.tech || '', variation: x.variation === undefined ? undefined : x.variation || null };
    return { type: typeOf(x), tech: sigOf(set && WT.isStagedSet(set) ? null : techOfSet(x, set)), variation: x.variation === undefined ? undefined : x.variation || null };
  }
  WT.compareKey = (x, set) => {
    const k = keyParts(x, set);
    return JSON.stringify([k.type, k.tech, k.variation === undefined ? null : k.variation]);
  };
  WT.compareParts = keyParts;
  /**
   * How two performances may be compared:
   *  'direct'     — same set type, same technique & parameters (and same variation): compare numbers freely;
   *  'flag'       — same set type but a different technique / tempo: show side by side, flagged, never a regression;
   *  'contextual' — different set types (heavy vs regular…), a different variation, or a legacy log with no
   *                 set type: context or a labelled estimate only, never an increase / decrease / regression.
   */
  WT.comparability = function (a, b) {
    const ka = typeof a === 'object' && a && a.type !== undefined && a.tech !== undefined && a.exId === undefined && a.intensity === undefined ? a : keyParts(a);
    const kb = typeof b === 'object' && b && b.type !== undefined && b.tech !== undefined && b.exId === undefined && b.intensity === undefined ? b : keyParts(b);
    if (ka.type === 'legacy' || kb.type === 'legacy') return 'contextual';
    if (ka.type !== kb.type) return 'contextual';
    if (ka.variation !== undefined && kb.variation !== undefined && (ka.variation || null) !== (kb.variation || null)) return 'contextual';
    if ((ka.tech || '') !== (kb.tech || '')) return 'flag';
    return 'direct';
  };

  /** A copy of a history entry that keeps only some of its sets (metrics recomputed). Stored history is never touched. */
  function narrowEntry(entry, sets, tt, cmp) {
    if (sets.length === entry.sets.length) return Object.assign({}, entry, { comparability: cmp });
    const gs = new Set(sets.filter((s) => s.g != null).map((s) => s.g));
    return Object.assign({}, entry, { sets, groups: entry.groups.filter((grp, i) => gs.has(i)), metrics: sessionMetrics(sets, tt), comparability: cmp });
  }
  /**
   * Split history entries by how they compare with `want` (a key, item, plan or { type, tech, variation };
   * variation undefined = any). Entries are narrowed per set, so an entry whose sets used different
   * techniques contributes to more than one bucket. → { direct, flag, legacy, other } — legacy and other
   * (a different set type or variation) are both 'contextual'.
   */
  WT.splitHistory = function (hist, want, exId) {
    const ex = exId ? WT.ex(exId) : null;
    const tt = ex ? WT.trackType(ex) : 'weight';
    const w = keyParts(want);
    const out = { direct: [], flag: [], legacy: [], other: [] };
    hist.forEach((h) => {
      const by = { direct: [], flag: [], legacy: [], other: [] };
      h.sets.forEach((s) => {
        const k = keyParts(h, s);
        if (k.type === 'legacy') return by.legacy.push(s);
        const c = WT.comparability(k, w.variation === undefined ? Object.assign({}, w, { variation: k.variation }) : w);
        by[c === 'contextual' ? 'other' : c].push(s);
      });
      Object.keys(by).forEach((b) => by[b].length && out[b].push(narrowEntry(h, by[b], tt, b === 'legacy' || b === 'other' ? 'contextual' : b)));
    });
    return out;
  };
  /** History grouped by comparison key: [{ key, n (entries), last (index of latest entry), entries (narrowed) }]. */
  WT.historyGroups = function (hist, exId) {
    const ex = exId ? WT.ex(exId) : null;
    const tt = ex ? WT.trackType(ex) : 'weight';
    const groups = new Map();
    hist.forEach((h, i) => {
      const per = new Map();
      h.sets.forEach((s) => {
        const k = WT.compareKey(h, s);
        if (!per.has(k)) per.set(k, []);
        per.get(k).push(s);
      });
      per.forEach((sets, k) => {
        if (!groups.has(k)) groups.set(k, { key: k, n: 0, last: -1, entries: [] });
        const g = groups.get(k);
        g.n++;
        g.last = i;
        g.entries.push(narrowEntry(h, sets, tt, keyParts(k).type === 'legacy' ? 'contextual' : 'direct'));
      });
    });
    return [...groups.values()];
  };
  /**
   * Like-for-like series: the entries (narrowed to matching sets) of the most common — ties: most recent —
   * set type + technique + variation in `hist`. Legacy logs are used only when nothing typed exists, and the
   * result is then marked `contextual` (a trend can be shown, never a regression).
   */
  WT.likeForLike = function (hist, exId) {
    if (!hist.length) return { key: null, entries: [], type: null, tech: '', contextual: false };
    const all = WT.historyGroups(hist, exId);
    const typed = all.filter((g) => keyParts(g.key).type !== 'legacy');
    const pool = typed.length ? typed : all;
    pool.sort((a, b) => b.n - a.n || b.last - a.last);
    const best = pool[0];
    const k = keyParts(best.key);
    return { key: best.key, entries: best.entries, type: k.type, tech: k.tech, variation: k.variation, contextual: k.type === 'legacy', groups: all.length };
  };
  /** Label for a comparison key / entry: "Regular", "Heavy · Slow negatives · 4 s down", "Earlier log (no set type)". */
  WT.compareLabel = function (x, set) {
    const k = keyParts(x, set);
    let tl = '';
    const id = k.tech ? k.tech.split(':')[0] : '';
    if (id && WT.TECH && WT.TECH[id]) {
      const params = {};
      (k.tech.slice(id.length + 1) || '').split(',').forEach((kv) => {
        const i = kv.indexOf('=');
        if (i < 1) return;
        const a = kv.slice(0, i), b = kv.slice(i + 1);
        params[a] = a === 'seq' ? (b ? b.split('/') : []) : b !== '' && !isNaN(+b) ? +b : b;
      });
      tl = techName({ id, params });
    }
    return WT.setTypeName(k.type) + (tl ? ' · ' + tl : '');
  };

  function sessionMetrics(sets, tt) {
    const m = { topWeight: 0, topReps: 0, e1rm: 0, volume: 0, bestReps: 0, totalReps: 0, time: 0, dist: 0 };
    // Partial-range sets never set the strength numbers (e1RM, best reps), and set the top weight only when
    // nothing else was done. Rest-pause / mechanical-drop mini-sets (set.mini) add to volume and total reps only.
    const full = sets.filter((s) => !isPartialTech(s.tech));
    const base = full.length ? full : sets;
    base.forEach((s) => {
      if (s.w > m.topWeight || (s.w === m.topWeight && s.r > m.topReps)) {
        m.topWeight = s.w;
        m.topReps = s.r;
      }
    });
    full.forEach((s) => {
      m.e1rm = Math.max(m.e1rm, WT.e1rm(s.w, s.r));
      m.bestReps = Math.max(m.bestReps, s.r);
    });
    sets.forEach((s) => {
      m.volume += s.w * s.r;
      m.totalReps += s.r;
      // Mini-sets are work done (volume, total reps) but never a record or a strength estimate
      (Array.isArray(s.mini) ? s.mini : []).forEach((x) => {
        if (!x || !(+x.r > 0) || x.done === false) return;
        m.volume += (x.w != null && x.w !== '' ? +x.w || 0 : s.w) * +x.r;
        m.totalReps += +x.r;
      });
      m.time += s.time;
      m.dist += s.dist;
    });
    if (!full.length && sets.length) m.partialOnly = true;
    if (tt === 'time') m.bestHold = m.bestReps;
    return m;
  }
  WT.sessionMetrics = sessionMetrics;
  WT.flatSets = flatSets;

  /**
   * Personal records for an exercise. The overall records (heaviest, e1rm, reps, volume — same shape as
   * before, each now also naming its set `type`) span every set type; `byType[type]` holds the same records
   * per set type ('legacy' for logs without one). Excluded so they can't produce bogus records:
   * partial-range sets (best one kept separately in `partial`), rest-pause / mechanical-drop mini-sets,
   * pre-fatigued drop-set stages (for e1RM) and every stage of a staged set (for reps).
   */
  WT.personalRecords = function (exId, excludeSessionId, before) {
    const h = WT.exerciseHistory(exId, excludeSessionId, undefined, before);
    const blank = () => ({ heaviest: null, e1rm: null, reps: null, volume: null, count: 0 });
    const pr = Object.assign(blank(), { count: h.length, last: h[h.length - 1] || null, byType: {}, partial: null });
    h.forEach((entry) => {
      const type = entry.setType || 'legacy';
      const bt = (pr.byType[type] = pr.byType[type] || blank());
      bt.count++;
      entry.sets.forEach((s) => {
        if (isPartialTech(s.tech)) {
          if (s.w > 0 && (!pr.partial || s.w > pr.partial.w || (s.w === pr.partial.w && s.r > pr.partial.r))) pr.partial = { w: s.w, r: s.r, date: entry.date, type };
          return;
        }
        const grp = s.g != null ? entry.groups[s.g] : null;
        const fresh = !grp || grp.type === 'buildup' || s.k === 0;
        [pr, bt].forEach((p) => {
          if (s.w > 0 && (!p.heaviest || s.w > p.heaviest.w || (s.w === p.heaviest.w && s.r > p.heaviest.r))) p.heaviest = { w: s.w, r: s.r, date: entry.date, type };
          const e = fresh ? WT.e1rm(s.w, s.r) : 0;
          if (e > 0 && (!p.e1rm || e > p.e1rm.v)) p.e1rm = { v: e, w: s.w, r: s.r, date: entry.date, type };
          if (!grp && s.r > 0 && (!p.reps || s.r > p.reps.r)) p.reps = { r: s.r, w: s.w, date: entry.date, type };
        });
      });
      [pr, bt].forEach((p) => {
        if (entry.metrics.volume > 0 && (!p.volume || entry.metrics.volume > p.volume.v)) p.volume = { v: entry.metrics.volume, date: entry.date, type };
      });
    });
    return pr;
  };

  /* ═════════════════════ LOAD INCREMENTS ═════════════════════ */
  WT.dumbbellWeights = function () {
    const d = WT.db.profile.dumbbells;
    const set = new Set();
    for (let w = +d.min; w <= +d.max + 1e-6; w += +d.step || 5) set.add(WT.round(w, 2));
    if (d.microLoad) for (let w = +d.min + 2.5; w < +d.max; w += 5) set.add(WT.round(w, 2));
    return [...set].sort((a, b) => a - b);
  };

  /** Next load up/down, respecting available equipment. Returns {w, capped, note}. */
  WT.stepLoad = function (ex, w, dir, big) {
    const region = WT.region(ex);
    const p = WT.db.profile;
    if (ex.load === 'db') {
      const ws = WT.dumbbellWeights();
      if (dir > 0) {
        const want = region === 'lower' ? w + (big ? 10 : 5) : w + (p.dumbbells.microLoad && w < 30 ? 2.5 : 5);
        const above = ws.filter((x) => x > w);
        if (!above.length) return { w, capped: true };
        const fit = above.filter((x) => x <= want + 1e-6);
        return { w: fit.length ? fit[fit.length - 1] : above[0] };
      }
      const target = w * 0.9;
      const below = ws.filter((x) => x < w);
      if (!below.length) return { w, capped: true };
      const fit = below.filter((x) => x <= target + 1e-6);
      return { w: fit.length ? fit[fit.length - 1] : below[below.length - 1] };
    }
    let step;
    if (ex.load === 'cable' || ex.load === 'machine') step = (+p.cableStep || 5) * (region === 'lower' ? 2 : 1);
    else if (ex.load === 'bb') step = region === 'lower' ? 10 : 5;
    else if (ex.load === 'kb') step = 5;
    else if (ex.load === 'mb') step = 2;
    else step = 5;
    if (p.unit === 'kg') step = Math.max(1, step / 2);
    if (dir > 0) return { w: w + step * (big && region === 'lower' ? 2 : 1) };
    const down = Math.max(step, Math.round((w * 0.1) / step) * step);
    return { w: Math.max(0, w - down) };
  };
  WT.snapLoad = function (ex, w) {
    if (ex.load === 'db') {
      const ws = WT.dumbbellWeights();
      let best = ws[0];
      ws.forEach((x) => {
        if (x <= w + 1e-6) best = x;
      });
      return best;
    }
    const step = ex.load === 'cable' || ex.load === 'machine' ? +WT.db.profile.cableStep || 5 : WT.db.profile.unit === 'kg' ? 1 : 2.5;
    return Math.floor(w / step) * step;
  };

  /* ═════════════════════ PROGRESSIVE OVERLOAD ═════════════════════ */
  /**
   * Recommendation for the next performance of an exercise.
   * plan: { repMin, repMax, sets, intensity }
   * Returns { action, weight, reps, headline, reasons[], basis } — never applied without user approval.
   */
  WT.recommend = function (exId, plan, excludeSessionId) {
    const rec = recommendBase(exId, plan, excludeSessionId);
    if (rec) rec.exId = exId;
    return adaptRecommendation(rec);
  };
  /**
   * Adaptive layer: when recent performance shows accumulated fatigue (see WT.bodyInsights), a
   * load increase becomes "hold" with the reason stated. Never changes anything else.
   */
  function adaptRecommendation(rec) {
    if (!rec || rec.action !== 'increase' || !WT.adaptivePlan) return rec;
    const a = WT.adaptivePlan();
    if (!a.adjust || !a.adjust.holdProgression) return rec;
    // A lift that is itself still improving keeps its increase — only stalled or slipping lifts are held.
    const own = a.strength && (a.strength.lifts || []).find((l) => rec.basis && l.id === rec.exId);
    if (own && own.dir === 'up') return rec;
    if (!rec.basis) return rec;
    const w = rec.stages ? (rec.basis.sets.find((x) => x.g === 0 && x.k === 0) || {}).w : rec.basis.sets && rec.basis.sets.length ? Math.max(...rec.basis.sets.map((x) => x.w || 0)) : null;
    const u = WT.db.profile.unit;
    return Object.assign({}, rec, {
      action: 'hold',
      adaptive: true,
      suggested: rec.weight,
      weight: w > 0 ? w : rec.weight,
      stages: rec.stages ? rec.stages.map((st, k) => { const prev = (rec.basis.sets || []).find((x) => x.g === 0 && x.k === k); return { w: prev ? prev.w : st.w, r: st.r }; }) : undefined,
      headline: w > 0 ? `Hold ${WT.fmtNum(w)} ${u} this week` : rec.headline,
      reasons: rec.reasons.concat(`Normally the next step would be ${rec.headline}. Forge is holding loads for now because recent performance suggests accumulated fatigue (${a.strength && a.strength.n >= 2 ? `${a.strength.down} of ${a.strength.n} tracked lifts declined over 3 weeks` : 'several recent sets fell short of their targets'}). You can still apply the increase — or turn adaptive training off in Settings.`),
    });
  }
  function recommendBase(exId, plan, excludeSessionId) {
    const ex = WT.ex(exId);
    if (!ex) return null;
    const tt = WT.trackType(ex);
    const u = WT.db.profile.unit;
    const planGiven = !!plan;
    plan = plan || { repMin: ex.repMin, repMax: ex.repMax, sets: ex.sets, intensity: ex.intensity };
    if (WT.STAGED[plan.intensity] && WT.canStage(ex)) return recommendStaged(ex, plan, excludeSessionId);
    // Plain sets are compared only with plain sets: stages of a drop/build-up set are not separate sets.
    let hist = WT.exerciseHistory(exId, excludeSessionId, 'straight');
    // A modification (knee push-ups, partial squats…) is compared only with the same modification.
    const vWant = plan.variation === undefined ? undefined : plan.variation || null;
    if (vWant !== undefined && hist.length && (ex.mods || []).length) {
      const same = hist.filter((h) => (h.variation || null) === vWant);
      if (!same.length) {
        const prev = hist[hist.length - 1];
        const label = (id) => (WT.modOf(ex, id) || { name: 'as written' }).name.toLowerCase();
        return {
          action: 'new',
          headline: tt === 'time' ? `Hold ${plan.repMin}–${plan.repMax}s` : `Aim for ${plan.repMin}–${plan.repMax} reps`,
          reasons: [`First time ${vWant ? `with the “${label(vWant)}” variation` : 'doing it as written'}. Last time you did it ${label(prev.variation)} (${prev.sets.map((x) => x.r).join(', ')}${tt === 'time' ? ' s' : ' reps'}).`, 'Stop each set 1–2 reps short of failure; this becomes the baseline for this variation.'],
        };
      }
      hist = same;
    }

    if (!hist.length && tt === 'weight') {
      const staged = WT.exerciseHistory(exId, excludeSessionId).filter((h) => h.groups.length);
      const e = stagedE1rm(staged);
      if (e > 0) {
        const w = WT.snapLoad(ex, e / (1 + plan.repMax / 30));
        return {
          action: 'new',
          weight: w,
          reps: `${plan.repMin}–${plan.repMax}`,
          headline: `${WT.fmtNum(w)} ${u} × ${plan.repMin}–${plan.repMax}`,
          reasons: [`No plain sets logged yet. From your drop/build-up sets your estimated 1-rep max is ~${WT.fmtNum(Math.round(e))} ${u}.`, `${WT.fmtNum(w)} ${u} should land you in the ${plan.repMin}–${plan.repMax} range — adjust after the first set.`],
        };
      }
    }

    // Set type & technique: progression compares only performances done the same way (same set type, same
    // technique & parameters). Other set types give a labelled estimate; never an increase / decrease against them.
    let cmp = 'direct';
    if (hist.length && tt !== 'cardio') {
      const lastAny = hist[hist.length - 1];
      const derived = !planGiven; // no plan (e.g. exercise detail): aim at whatever was done most recently
      const want = {
        type: derived ? lastAny.setType : typeOf(plan),
        tech: derived ? sigOf(lastAny.technique) : sigOf(techOfSet(plan, null)),
        variation: undefined,
      };
      const sp = WT.splitHistory(hist, want, exId);
      if (want.type === 'legacy') {
        // Untyped plan or untyped latest log: the untyped logs are the only possible basis (contextual).
        hist = sp.legacy.length ? sp.legacy : hist;
        cmp = 'contextual';
      } else if (sp.direct.length) hist = sp.direct;
      else if (sp.flag.length) return recommendFlagged(ex, plan, sp.flag, want, tt, u);
      else {
        const lastLegacy = sp.legacy[sp.legacy.length - 1], lastOther = sp.other[sp.other.length - 1];
        if (lastLegacy && (!lastOther || new Date(lastLegacy.date) >= new Date(lastOther.date))) {
          hist = sp.legacy;
          cmp = 'contextual';
        } else return recommendAcross(ex, plan, sp.other, want, tt, u);
      }
    }
    const rec = progressFrom(ex, exId, tt, u, plan, hist, vWant, cmp === 'direct');
    if (rec && cmp !== 'direct' && rec.reasons) {
      rec.comparability = 'contextual';
      rec.reasons.push('Compared with sessions logged before set types were recorded, using the rep range as the guide.');
    } else if (rec && hist.length) rec.comparability = 'direct';
    return rec;
  }

  /** Same set type, different technique / tempo last time: a flagged starting point, never a progression step. */
  function recommendFlagged(ex, plan, flagged, want, tt, u) {
    const last = flagged[flagged.length - 1];
    const days = WT.daysBetween(last.date, new Date());
    const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    const oldTech = (last.sets.find((s) => s.g == null) || {}).tech || null;
    const was = oldTech ? techName(oldTech) || 'a different technique' : 'normal reps';
    const nowT = want.tech ? WT.compareLabel(JSON.stringify([want.type, want.tech, null])).split(' · ').slice(1).join(' · ') || 'a different technique' : 'normal reps';
    const typeN = WT.setTypeName(want.type).toLowerCase();
    const range = `${plan.repMin}–${plan.repMax}`;
    const topW = last.metrics.topWeight;
    const repsStr = last.sets.filter((s) => s.w === topW).map((s) => s.r).join(', ');
    const loaded = tt === 'weight' || topW > 0;
    const lastStr = loaded ? `${WT.fmtNum(topW)} ${u} × ${repsStr}` : `${repsStr}${tt === 'time' ? ' s' : ' reps'}`;
    const basis = { date: last.date, sets: last.sets, days, comparability: 'flag' };
    const note = `Last ${typeN} session ${when} used ${was} (${lastStr}); this time it's ${nowT}. A different execution method isn't compared directly, so no increase or decrease is implied.`;
    if (loaded && topW > 0) {
      if (isPartialTech(oldTech) && !want.tech.startsWith('partial:'))
        return { action: 'new', comparability: 'flag', headline: 'Find your working weight', reasons: [note, `Partial reps allow more load than full-range reps, so ${WT.fmtNum(topW)} ${u} is likely too heavy — start lighter and aim for ${range} reps.`], basis };
      return { action: 'hold', comparability: 'flag', weight: topW, reps: range, headline: `Start near ${WT.fmtNum(topW)} ${u} × ${range}`, reasons: [note, 'Start near that weight and adjust after the first set; this session becomes the baseline for this method.'], basis };
    }
    return { action: 'hold', comparability: 'flag', headline: tt === 'time' ? `Hold ${range}s` : `Aim for ${range} reps`, reasons: [note, 'Stop 1–2 reps short of failure; this session becomes the baseline for this method.'], basis };
  }

  /** Only other set types logged (e.g. heavy sets, now regular): a clearly labelled estimate from est. 1RM. */
  function recommendAcross(ex, plan, other, want, tt, u) {
    const last = other[other.length - 1];
    const days = WT.daysBetween(last.date, new Date());
    const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    const lt = WT.compareLabel(last, last.sets[0]).toLowerCase();
    const nt = WT.setTypeName(want.type).toLowerCase();
    const range = `${plan.repMin}–${plan.repMax}`;
    const topW = last.metrics.topWeight;
    const repsStr = last.sets.filter((s) => s.w === topW).map((s) => s.r).join(', ');
    const loaded = tt === 'weight' || topW > 0;
    const lastStr = loaded ? `${WT.fmtNum(topW)} ${u} × ${repsStr}` : `${repsStr}${tt === 'time' ? ' s' : ' reps'}`;
    const techTxt = want.tech ? ` with ${WT.compareLabel(JSON.stringify([want.type, want.tech, null])).split(' · ').slice(1).join(' · ').toLowerCase()}` : '';
    const note = `No ${nt} sets logged yet${techTxt}. Your last ${lt} session ${when} was ${lastStr} — a different set type, so it's context, not a comparison.`;
    const basis = { date: last.date, sets: last.sets, days, comparability: 'contextual' };
    // Use the most recent full-range estimate (partials never feed an estimate).
    const e = loaded ? (other.slice().reverse().find((h) => h.metrics.e1rm > 0) || { metrics: { e1rm: 0 } }).metrics.e1rm : 0;
    if (e > 0) {
      const w = WT.snapLoad(ex, e / (1 + plan.repMax / 30));
      if (w > 0)
        return {
          action: 'new',
          estimate: true,
          comparability: 'contextual',
          weight: w,
          reps: range,
          headline: `About ${WT.fmtNum(w)} ${u} × ${range} (estimate)`,
          reasons: [note, `Your estimated 1-rep max is ~${WT.fmtNum(Math.round(e))} ${u}, which suggests about ${WT.fmtNum(w)} ${u} for ${range} reps. Treat it as a starting estimate and adjust after the first set.`],
          basis,
        };
    }
    return {
      action: 'new',
      comparability: 'contextual',
      headline: tt === 'time' ? `Hold ${range}s` : loaded ? 'Find your starting weight' : `Aim for ${range} reps`,
      reasons: [note, loaded ? `Pick a weight you can lift for ${plan.repMax} reps with about 2 reps left in the tank; this becomes the ${nt} baseline.` : `Stop 1–2 reps short of failure; this becomes the ${nt} baseline.`],
      basis,
    };
  }

  /** Progression from a like-for-like history (direct, or untyped legacy logs when `direct` is false). */
  function progressFrom(ex, exId, tt, u, plan, hist, vWant, direct) {
    if (!hist.length) {
      if (tt === 'cardio') return { action: 'new', headline: 'First logged session', reasons: ['Log time and distance — future sessions will show your pace trend.'] };
      if (tt === 'time') return { action: 'new', headline: `Hold ${plan.repMin}–${plan.repMax}s`, reasons: ['No history yet. Stop each hold just before your form breaks — that becomes your baseline.'] };
      if (tt === 'reps' && ex.load === 'bw')
        return { action: 'new', headline: `Aim for ${plan.repMin}–${plan.repMax} reps`, reasons: ['No history yet. Do clean reps and stop 1–2 short of failure; your result becomes the baseline.'] };
      return {
        action: 'new',
        headline: 'Find your starting weight',
        reasons: [`No history yet. Pick a weight you can lift for ${plan.repMax} reps with about 2 reps left in the tank. Your first session becomes the baseline for future recommendations.`],
      };
    }

    const last = hist[hist.length - 1];
    const prev = hist[hist.length - 2];
    const days = WT.daysBetween(last.date, new Date());
    const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    const basis = { date: last.date, sets: last.sets, days };

    if (tt === 'cardio') {
      const m = last.metrics;
      const pace = m.dist > 0 && m.time > 0 ? m.time / m.dist : null;
      return {
        action: 'info',
        headline: `Last: ${m.time ? WT.fmtRunTime(m.time) : '—'}${m.dist ? ' · ' + WT.fmtNum(m.dist) + ' mi' : ''}`,
        reasons: [
          pace ? `Average pace ${WT.fmtPace(pace)} /mi ${when}.` : `Logged ${when}.`,
          'Progress runs gradually: add ~5–10% total distance per week, or one extra interval.',
        ],
        basis,
      };
    }

    const lastMin = last.repMin || plan.repMin;
    const lastMax = last.repMax || plan.repMax;
    const targetSets = Math.min(last.targetSets || plan.sets, Math.max(plan.sets, 1));

    if (tt === 'time') {
      const best = last.metrics.bestReps;
      const allTop = last.sets.length >= targetSets && last.sets.every((s) => s.r >= lastMax);
      if (allTop)
        return { action: 'increase', reps: best + 10, headline: `Hold ${best + 5}–${best + 10}s`, reasons: [`You held ${lastMax}s+ on every set ${when}. Add 5–10 seconds, or progress to a harder variation.`], basis };
      return { action: 'hold', reps: best, headline: `Match ${best}s, then beat it`, reasons: [`Your best hold ${when} was ${best}s. Aim to reach ${lastMax}s on every set before progressing.`], basis };
    }

    // Weight of the working sets = heaviest weight used last time
    const topW = last.metrics.topWeight;
    const workSets = last.sets.filter((s) => s.w === topW);
    const repsStr = workSets.map((s) => s.r).join(', ');
    const loaded = tt === 'weight' || topW > 0;

    // Intensity changed (e.g. last time 8–12 regular, now heavy 5–8) → derive from estimated 1RM
    if (loaded && topW > 0 && Math.abs((lastMin + lastMax) / 2 - (plan.repMin + plan.repMax) / 2) >= 3) {
      const e = Math.max(...last.sets.map((s) => WT.e1rm(s.w, s.r)));
      const targetReps = plan.repMax;
      const w = WT.snapLoad(ex, e / (1 + targetReps / 30));
      return {
        // Only a like-for-like basis can call this an increase / decrease; otherwise it is an estimate.
        action: !direct ? 'new' : w > topW ? 'increase' : w < topW ? 'decrease' : 'hold',
        ...(direct ? {} : { estimate: true }),
        weight: w,
        reps: `${plan.repMin}–${plan.repMax}`,
        headline: `${WT.fmtNum(w)} ${u} × ${plan.repMin}–${plan.repMax}`,
        reasons: [
          `Different rep target than last time (${lastMin}–${lastMax}). Based on ${WT.fmtNum(topW)} ${u} × ${workSets[0].r} ${when}, your estimated 1-rep max is ~${WT.fmtNum(Math.round(e))} ${u}.`,
          `${WT.fmtNum(w)} ${u} should land you in the ${plan.repMin}–${plan.repMax} range. Adjust after the first set if needed.`,
        ],
        basis,
      };
    }

    const completedEnough = workSets.length >= targetSets;
    const allTop = completedEnough && workSets.every((s) => s.r >= lastMax);
    const allMin = completedEnough && workSets.every((s) => s.r >= lastMin);
    const exceeded = allTop && workSets.every((s) => s.r >= lastMax + 3);
    const avgReps = workSets.reduce((a, s) => a + s.r, 0) / workSets.length;
    const easy = last.effort === 'easy';
    const hard = last.effort === 'hard';
    const prevStruggled = prev && prev.metrics.topWeight === topW && !(prev.sets.filter((s) => s.w === topW).every((s) => s.r >= (prev.repMin || lastMin)));
    const prevTop = prev && prev.metrics.topWeight === topW && prev.sets.filter((s) => s.w === topW).length >= targetSets && prev.sets.filter((s) => s.w === topW).every((s) => s.r >= (prev.repMax || lastMax));
    const lastStr = loaded ? `${WT.fmtNum(topW)} ${u} × ${repsStr}` : `${repsStr} reps`;

    // Long layoff → conservative restart
    if (days > 28) {
      if (!loaded) return { action: 'return', reps: Math.max(lastMin, Math.round(avgReps * 0.8)), headline: `Ease back in: ~${Math.max(lastMin, Math.round(avgReps * 0.8))} reps`, reasons: [`It's been ${days} days. Last time: ${lastStr}. Start around 80% of those reps and rebuild over 1–2 sessions.`], basis };
      const w = days > 56 ? WT.stepLoad(ex, topW, -1).w : topW;
      return {
        action: 'return',
        weight: w,
        reps: `${plan.repMin}–${plan.repMax}`,
        headline: `${WT.fmtNum(w)} ${u} × ${plan.repMin}–${plan.repMax}`,
        reasons: [
          `It's been ${days} days since you did this (${lastStr}).`,
          days > 56 ? 'After a long break, start a step lighter and work back up — strength returns quickly.' : 'Start at your last working weight and see how it feels before progressing.',
        ],
        basis,
      };
    }

    // Bodyweight (no external load)
    if (!loaded) {
      const harder = ex.harder && WT.ex(ex.harder);
      const nextMod = vWant !== undefined && WT.stepVariation ? WT.stepVariation(ex, vWant, +1) : null;
      if (allTop && nextMod && WT.modOf(ex, vWant) && WT.modOf(ex, vWant).level < 0) {
        const reasons = [`You hit ${lastMax}+ reps on all ${workSets.length} sets ${when} (${repsStr}).`, `Move one step up to “${nextMod.id ? nextMod.name : 'as written'}” — progress the variation before adding reps.`];
        return { action: 'progress', reps: lastMin, nextVariation: nextMod.id, headline: `Try ${nextMod.id ? nextMod.name.toLowerCase() : 'the full version'}`, reasons, basis };
      }
      if (allTop) {
        const reasons = [`You hit ${lastMax}+ reps on all ${workSets.length} sets ${when} (${repsStr}).`];
        if (prevTop) reasons.push('That is two sessions in a row at the top of the range.');
        if (ex.load === 'bwl') reasons.push(`Add a small load (e.g. a 5 ${u} dumbbell or vest) and work back up through the range${harder ? `, or progress to ${harder.name}` : ''}.`);
        else if (harder) reasons.push(`Progress to ${harder.name}, or add 1–2 reps per set.`);
        else reasons.push('Add 1–2 reps per set, slow the lowering phase to 3 seconds, or add a set.');
        return { action: ex.load === 'bwl' || harder ? 'progress' : 'reps', reps: lastMax + 2, harder: harder ? harder.id : null, headline: ex.load === 'bwl' ? `Add load: ${5} ${u}` : harder ? `Try ${harder.name}` : `Aim for ${lastMax + 2} reps`, addLoad: ex.load === 'bwl' ? 5 : 0, reasons, basis };
      }
      if (allMin || avgReps >= lastMin) {
        return { action: 'reps', reps: Math.min(lastMax, Math.round(avgReps) + 1), headline: `Beat ${repsStr}: +1 rep per set`, reasons: [`Last time ${when}: ${repsStr} reps. Add a rep to each set until all ${targetSets} sets reach ${lastMax}.`], basis };
      }
      const reasons = [`Last time ${when}: ${repsStr} reps — below the ${lastMin}-rep target.`];
      if (exId.includes('pullup') || exId === 'chinup') reasons.push('Keep the same target and add 2–3 slow negatives after your last set to build strength.');
      else reasons.push('Repeat the same target; consistency will get you there.');
      return { action: 'hold', reps: lastMin, headline: `Match ${repsStr} and push for ${lastMin}`, reasons, basis };
    }

    // Weighted exercise — look at several recent sessions, not just the last one.
    const recentH = hist.filter((h) => WT.daysBetween(h.date, new Date()) <= 56).slice(-4);
    const fmtH = (h) => {
      const tw = h.metrics.topWeight;
      return `${WT.fmtDate(h.date, { month: 'short', day: 'numeric' })}: ${WT.fmtNum(tw)}×${h.sets.filter((x) => x.w === tw).map((x) => x.r).join(',')}`;
    };
    const histLine = recentH.length > 1 ? `Recent sessions — ${recentH.slice(-3).map(fmtH).join(' · ')}.` : null;
    const withHist = (r) => {
      if (histLine && !r.reasons.includes(histLine)) r.reasons.push(histLine);
      r.history = recentH.slice(-3).map((h) => ({ date: h.date, sets: h.sets.filter((x) => x.w === h.metrics.topWeight).map((x) => ({ w: x.w, r: x.r })) }));
      return r;
    };
    const hardRecent = recentH.slice(-3).filter((h) => h.effort === 'hard').length;
    const prevNearTop = prev && prev.metrics.topWeight === topW && WT.daysBetween(prev.date, last.date) <= 21 && (() => {
      const ps = prev.sets.filter((x) => x.w === topW);
      return ps.length >= targetSets && ps.reduce((a, x) => a + x.r, 0) / ps.length >= (prev.repMax || lastMax) - 1;
    })();
    const declining = direct && recentH.length >= 3 && recentH.slice(-3).every((h, i, a) => i === 0 || h.metrics.e1rm < a[i - 1].metrics.e1rm - 0.01);
    const stale = days > 21; // a 3-week-old comparison is a check-in, not a basis for adding load
    if (allTop && hardRecent >= 2)
      return withHist({ action: 'hold', weight: topW, headline: `Repeat ${WT.fmtNum(topW)} ${u}`, reasons: [`You reached the top of the range ${when} (${lastStr}), but rated this exercise hard in ${hardRecent} of your last ${Math.min(3, recentH.length)} sessions.`, 'Hold the weight until it feels solid — consistent hard ratings mean the load is already challenging.'], basis });
    if (allTop && !hard) {
      const step = WT.stepLoad(ex, topW, +1, exceeded);
      if (step.capped)
        return withHist({
          action: 'reps',
          weight: topW,
          headline: `Stay at ${WT.fmtNum(topW)} ${u} — add reps or tempo`,
          reasons: [`You hit ${lastMax}+ reps on all sets ${when} (${lastStr}), but ${WT.fmtNum(topW)} ${u} is your heaviest available ${ex.load === 'db' ? 'dumbbell' : 'load'}.`, 'Progress with 1–2 more reps per set, a 3-second lowering phase, a pause at the stretch, or an extra set.'],
          basis,
        });
      // One good day isn't enough: add weight only when it's confirmed — the session before was also at (or one
      // rep from) the top at this weight, you rated it easy, or every set clearly overshot the range.
      const confirmed = prevTop || prevNearTop || easy || exceeded;
      if (!confirmed || stale)
        return withHist({
          action: 'hold',
          weight: topW,
          reps: `${lastMax}`,
          repTargets: workSets.map(() => lastMax).slice(0, targetSets),
          headline: `Repeat ${WT.fmtNum(topW)} ${u} — confirm ${lastMax} reps`,
          reasons: stale
            ? [`You hit the top of the range last time (${lastStr}), but that was ${days} days ago.`, 'Repeat the weight as a check-in; if it still feels this good, the next session adds load.']
            : [`You hit the top of the ${lastMin}–${lastMax} range on every set ${when} (${lastStr}).`, `Match it once more at ${WT.fmtNum(topW)} ${u}. Two sessions at the top confirm you're ready — weight isn't raised on a single good day.`],
          basis,
        });
      const inc = WT.round(step.w - topW, 2);
      // Realistic dumbbell jumps: when the next dumbbell is a big relative jump on upper-body work, earn it with reps first.
      const jump = inc / Math.max(1, topW);
      const bestReps = Math.min(...workSets.map((x) => x.r));
      if (ex.load === 'db' && WT.region(ex) !== 'lower' && jump > 0.2 && bestReps < lastMax + 2)
        return withHist({
          action: 'reps',
          weight: topW,
          reps: `${lastMax + 2}`,
          repTargets: workSets.map(() => lastMax + 2).slice(0, targetSets),
          headline: `Stay at ${WT.fmtNum(topW)} ${u} — build to ${lastMax + 2} reps`,
          reasons: [`You're at the top of the range (${lastStr}). The next dumbbell, ${WT.fmtNum(step.w)} ${u}, is a ${Math.round(jump * 100)}% jump.`, `Build to ${lastMax + 2} reps on every set first so the heavier dumbbell lands back in range.`],
          basis,
        });
      const reasons = [`You completed all ${workSets.length} sets at the top of the ${lastMin}–${lastMax} range ${when} (${lastStr}).`];
      if (prevTop || prevNearTop) reasons.push('Your previous session at this weight was there too — the progress is consistent.');
      else if (exceeded) reasons.push(`Every set went at least 3 reps past ${lastMax}, so the weight is clearly light for this range.`);
      if (easy) reasons.push('You also rated it easy.');
      reasons.push(`Add ${WT.fmtNum(inc)} ${u}${ex.load === 'db' ? ' (next available dumbbell)' : ''} and expect reps to drop toward ${lastMin}–${lastMin + 2}; build back up from there.`);
      return withHist({ action: 'increase', weight: step.w, reps: `${lastMin}–${lastMax}`, headline: `${WT.fmtNum(step.w)} ${u} × ${lastMin}–${lastMax}`, delta: inc, reasons, basis });
    }
    if (allTop && hard)
      return withHist({ action: 'hold', weight: topW, headline: `Repeat ${WT.fmtNum(topW)} ${u}`, reasons: [`You hit every rep ${when} (${lastStr}) but rated it a grind. Repeat it once more so it feels solid before adding weight.`], basis });

    if (easy && allMin && avgReps >= (lastMin + lastMax) / 2 && prev && prev.effort === 'easy' && !stale) {
      const step = WT.stepLoad(ex, topW, +1);
      if (!step.capped)
        return withHist({
          action: 'increase',
          weight: step.w,
          reps: `${lastMin}–${lastMax}`,
          headline: `${WT.fmtNum(step.w)} ${u} × ${lastMin}–${lastMax}`,
          delta: WT.round(step.w - topW, 2),
          reasons: [`You rated this easy two sessions running (latest ${lastStr}, averaging ${WT.fmtNum(avgReps)} reps).`, `A small jump to ${WT.fmtNum(step.w)} ${u} is reasonable.`],
          basis,
        });
    }
    if (declining && !allMin) {
      const step = WT.stepLoad(ex, topW, -1);
      return withHist({
        action: 'decrease',
        weight: step.w,
        reps: `${lastMin}–${lastMax}`,
        headline: `Ease to ${WT.fmtNum(step.w)} ${u} × ${lastMin}–${lastMax}`,
        reasons: [`Your last three sessions have trended down (latest ${lastStr}).`, `A lighter session at ${WT.fmtNum(step.w)} ${u} lets you recover and rebuild; sleep and food matter as much as load.`],
        basis,
      });
    }

    if (allMin) {
      const targets = repTargets(workSets.map((x) => x.r), lastMin, lastMax, targetSets);
      return withHist({
        action: 'hold',
        weight: topW,
        reps: targets.join(', '),
        repTargets: targets,
        headline: `Maintain ${WT.fmtNum(topW)} ${u} — aim for ${targets.join(', ')}`,
        reasons: [`Last time ${when}: ${lastStr}. Every set was in the ${lastMin}–${lastMax} range, but not all at the top.`, `Keep the weight and bring each set up by about a rep. Once all ${targetSets} sets reach ${lastMax}, the next step is a weight increase.`],
        basis,
      });
    }

    // Struggled
    if (prevStruggled) {
      const step = WT.stepLoad(ex, topW, -1);
      return withHist({
        action: 'decrease',
        weight: step.w,
        reps: `${lastMin}–${lastMax}`,
        headline: `Drop to ${WT.fmtNum(step.w)} ${u} × ${lastMin}–${lastMax}`,
        reasons: [`You fell short of ${lastMin} reps at ${WT.fmtNum(topW)} ${u} in your last two sessions (latest: ${repsStr}).`, `Drop to ${WT.fmtNum(step.w)} ${u}, own the full range for a couple of sessions, then build back up.`],
        basis,
      });
    }
    const targets = repTargets(workSets.map((x) => x.r), lastMin, lastMax, targetSets).map((r) => Math.max(lastMin, r));
    return withHist({
      action: 'hold',
      weight: topW,
      reps: targets.join(', '),
      repTargets: targets,
      headline: `Maintain ${WT.fmtNum(topW)} ${u} — aim for ${targets.join(', ')}`,
      reasons: [`Last time ${when}: ${lastStr} — some sets fell short of ${lastMin} reps${workSets.length < targetSets ? ` and only ${workSets.length} of ${targetSets} sets were completed` : ''}.`, 'Repeat this weight and aim to hit the minimum on every set. If it happens again, the app will suggest backing off.'],
      basis,
    });
  }

  /**
   * Estimated 1RM from staged sets, using only fresh stages: the first stage of a drop set (later
   * stages are pre-fatigued) and every stage of a build-up set.
   */
  function stagedE1rm(entries) {
    let e = 0;
    entries.forEach((h) => h.groups.forEach((grp) => {
      (grp.type === 'buildup' ? grp : grp.slice(0, 1)).forEach((st) => (e = Math.max(e, WT.e1rm(st.w, st.r))));
    }));
    return e;
  }

  /** Default rep target for each stage. Drop: steady reps (last stage a little higher). Build-up: reps fall as load rises. */
  WT.stageReps = function (kind, n, repMin, repMax) {
    const out = [];
    for (let k = 0; k < n; k++) {
      if (kind === 'buildup') out.push(n === 1 ? repMax : Math.round(repMax - ((repMax - repMin) * k) / (n - 1)));
      else out.push(k > 0 && k === n - 1 ? Math.min(repMax, repMin + 2) : repMin);
    }
    return out;
  };
  /** Next stage's load: drop sets go ~20% lighter (at least one step), build-up sets one step heavier. */
  WT.stageLoad = function (ex, w, kind) {
    w = +w || 0;
    if (!(w > 0)) return '';
    if (kind === 'buildup') return WT.stepLoad(ex, w, +1).w;
    let x = w;
    for (let i = 0; i < 8; i++) {
      const nx = WT.stepLoad(ex, x, -1).w;
      if (nx >= x) break;
      x = nx;
      if (x <= w * 0.8 + 1e-6) break;
    }
    return x < w ? x : '';
  };

  /**
   * Progression for drop / build-up sets. Compares each stage with the SAME stage of the last set of
   * the same kind (stage 1 with stage 1, stage 2 with stage 2…): a stage that beat its rep target by
   * 2+ reps moves up one load step; otherwise it holds. Loads stay ordered (drop: each stage
   * lighter; build-up: each heavier). Returns per-stage targets in `stages: [{w, r}]`.
   */
  function recommendStaged(ex, plan, excludeSessionId) {
    const kind = plan.intensity;
    const info = WT.STAGED[kind];
    const u = WT.db.profile.unit;
    const n = Math.max(1, plan.stages || 3);
    const reps = WT.stageReps(kind, n, plan.repMin, plan.repMax);
    const same = WT.exerciseHistory(ex.id, excludeSessionId, kind);
    const last = same[same.length - 1];
    const order = (ws) => {
      for (let k = 1; k < ws.length; k++) {
        if (!(ws[k - 1] > 0)) continue;
        const ok = kind === 'drop' ? ws[k] > 0 && ws[k] < ws[k - 1] : ws[k] > ws[k - 1];
        if (!ok) ws[k] = WT.stageLoad(ex, ws[k - 1], kind) || ws[k];
      }
      return ws;
    };
    const fmtW = (ws) => ws.map((w) => WT.fmtNum(w)).join(' → ') + ' ' + u;

    if (last) {
      const days = WT.daysBetween(last.date, new Date());
      const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
      const grp = last.groups[0];
      const hard = last.effort === 'hard';
      const reasons = [];
      let up = 0, held = 0;
      const ws = [];
      const rs = [];
      for (let k = 0; k < n; k++) {
        const st = grp[k];
        const tr = (st && st.tr) || reps[k];
        rs.push(tr);
        if (!st) {
          ws.push(k ? WT.stageLoad(ex, ws[k - 1], kind) || 0 : 0);
          continue;
        }
        if (days > 28) {
          ws.push(st.w);
          held++;
        } else if (st.r >= tr + 2 && !hard) {
          // Clearly beat the stage's target (like reaching the top of a rep range) → one load step
          const step = WT.stepLoad(ex, st.w, +1);
          ws.push(step.capped ? st.w : step.w);
          if (!step.capped) {
            up++;
            reasons.push(`Stage ${k + 1}: ${WT.fmtNum(st.w)} ${u} × ${st.r} beat the ${tr}-rep target → ${WT.fmtNum(step.w)} ${u}.`);
          } else {
            held++;
            reasons.push(`Stage ${k + 1}: ${WT.fmtNum(st.w)} ${u} is your heaviest available load — add reps instead.`);
          }
        } else {
          ws.push(st.w);
          held++;
          reasons.push(
            st.r >= tr
              ? `Stage ${k + 1}: ${WT.fmtNum(st.w)} ${u} × ${st.r} hit the target — stay here; ${tr + 2}+ reps moves it up.`
              : `Stage ${k + 1}: ${WT.fmtNum(st.w)} ${u} × ${st.r} — stay here and aim for ${tr} reps.`
          );
        }
      }
      order(ws);
      const done = grp.length;
      const lastStr = grp.map((st) => `${WT.fmtNum(st.w)}×${st.r}`).join(' → ');
      reasons.unshift(`Last ${info.name.toLowerCase()} ${when}: ${lastStr}${done < n ? ` (${done} of ${n} stages)` : ''}. Each stage is compared with the same stage last time.`);
      if (days > 28) reasons.push(`It's been ${days} days, so start at last time's loads.`);
      if (hard) reasons.push('You rated it hard, so loads hold this time.');
      return {
        action: up ? 'increase' : 'hold',
        kind,
        stages: ws.map((w, k) => ({ w: w > 0 ? w : null, r: rs[k] })),
        weight: ws[0] > 0 ? ws[0] : null,
        headline: `${info.name}: ${fmtW(ws.filter((w) => w > 0))}`,
        reasons,
        basis: { date: last.date, sets: last.sets, days },
      };
    }

    // No set of this kind yet: start from the best estimate of strength available.
    const all = WT.exerciseHistory(ex.id, excludeSessionId);
    let e = 0;
    all.forEach((h) => h.sets.forEach((st) => st.g == null && !isPartialTech(st.tech) && (e = Math.max(e, WT.e1rm(st.w, st.r)))));
    if (!e) e = stagedE1rm(all.filter((h) => h.groups.length));
    if (e > 0) {
      const ws = [];
      if (kind === 'drop') {
        ws.push(WT.snapLoad(ex, e / (1 + reps[0] / 30)));
        for (let k = 1; k < n; k++) ws.push(WT.stageLoad(ex, ws[k - 1], kind) || 0);
      } else {
        // build-up: top stage near a hard set for its reps, earlier stages from the same estimate
        for (let k = 0; k < n; k++) ws.push(WT.snapLoad(ex, (e / (1 + reps[k] / 30)) * (k === n - 1 ? 0.95 : 0.85)));
        order(ws);
      }
      return {
        action: 'new',
        kind,
        stages: ws.map((w, k) => ({ w: w > 0 ? w : null, r: reps[k] })),
        weight: ws[0] > 0 ? ws[0] : null,
        headline: `${info.name}: ${fmtW(ws.filter((w) => w > 0))}`,
        reasons: [`First ${info.name.toLowerCase()} for this exercise. Loads are estimated from your best set (~${WT.fmtNum(Math.round(e))} ${u} 1-rep max).`, `${info.verb}; reps ${reps.join(', ')}.`],
      };
    }
    return {
      action: 'new',
      kind,
      stages: reps.map((r) => ({ w: null, r })),
      weight: null,
      headline: 'Find your starting weight',
      reasons: [`No history yet. ${info.verb} (${info.rest}); aim for ${reps.join(', ')} reps. This first ${info.name.toLowerCase()} becomes the baseline.`],
    };
  }

  /** Conservative per-set rep goals: lift lagging sets toward your best set; +1 when all sets are equal. */
  function repTargets(reps, lo, hi, n) {
    const r = reps.slice(0, n);
    while (r.length < n) r.push(r[r.length - 1] || lo);
    const best = Math.max(...r);
    const allEqual = r.every((x) => x === best);
    return r.map((x) => Math.max(lo, Math.min(hi, allEqual ? x + 1 : Math.max(x, Math.min(best, x + 1)))));
  }
  WT.repTargets = repTargets;

  WT.fmtPace = (minPerMile) => {
    const m = Math.floor(minPerMile);
    const s = Math.round((minPerMile - m) * 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  /* ═════════════════════ TRAINING LOAD ANALYSIS ═════════════════════ */
  /** Completed sets per muscle (primary = 1, secondary = 0.5) within the last `hours`. */
  WT.muscleLoad = function (hours, now) {
    now = now || Date.now();
    const load = {};
    WT.db.history.forEach((s) => {
      const t = new Date(s.endedAt || s.startedAt).getTime();
      if (now - t > hours * 3600e3 || t > now) return;
      s.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        if (!ex || e.skipped) return;
        const n = (e.sets || []).filter((x) => x.done).length;
        if (!n) return;
        load[ex.primary] = (load[ex.primary] || 0) + n;
        ex.secondary.forEach((m) => (load[m] = (load[m] || 0) + n * 0.5));
      });
    });
    return load;
  };
  WT.weeklyTarget = function (m) {
    const p = WT.db.profile;
    if (m === 'cardio') return 0;
    if (['calves', 'forearms', 'adductors', 'lower-back', 'traps'].includes(m)) return 4;
    if (p.prioritize.includes(m)) return 14;
    return 10;
  };

  /* ───────── Direct vs indirect work ─────────
   * Weekly volume (WT.muscleLoad) credits a muscle half a set whenever it only helps (rows → biceps, presses →
   * triceps, lateral raises → traps). That is real stimulus, but it is not the same as training the muscle on
   * purpose, so a few muscles that compounds mostly train indirectly also track their DIRECT work: sets of
   * exercises whose primary muscle it is, or that are tagged `direct-<muscle>` because the muscle does much of the
   * work even though another one is listed first (farmer's carries and upright rows for the traps).
   * DIRECT_MIN is the direct work a week should include before those muscles are left to compounds alone: about two
   * exercises (3 sets each) on separate days. Traps were 4 (one exercise a week, which in practice landed at ~3 sets);
   * with no deadlifts in the plan they get little indirect work, so 6 is the floor for actually developing them.
   * DIRECT_OVERDUE_DAYS: a muscle with no direct work for this long is due wherever it has a slot, and in a short
   * session (< 45 min; at 45 min the traps only) whose set budget is full it may claim one 2-set slot — so a 30- or
   * 45-minute upper / lower rotation still trains it every week or two.
   */
  const DIRECT_MIN = { biceps: 6, triceps: 6, traps: 6 };
  const DIRECT_OVERDUE_DAYS = 7;
  /** Direct work for a muscle again only after this long (small muscles recover in about two days). */
  const DIRECT_REST_H = 44;
  WT.DIRECT_MIN = DIRECT_MIN;
  WT.trainsDirectly = (ex, m) => !!ex && (ex.primary === m || ex.tags.includes('direct-' + m));
  /** Direct sets in the last 7 days and when each muscle was last trained directly, plus whether the most recent
   *  full-body session (last 10 days) had direct arm work (null when there was none). */
  WT.directWork = function (now) {
    now = now || Date.now();
    const out = {};
    Object.keys(DIRECT_MIN).forEach((m) => (out[m] = { sets: 0, last: null }));
    let lastFull = null;
    WT.db.history.forEach((s) => {
      const t = new Date(s.endedAt || s.startedAt).getTime();
      if (t > now || now - t > 10 * 864e5) return;
      let arms = false;
      s.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        const n = !ex || e.skipped ? 0 : (e.sets || []).filter((x) => x.done).length;
        if (!n) return;
        Object.keys(out).forEach((m) => {
          if (!WT.trainsDirectly(ex, m)) return;
          if (now - t <= 7 * 864e5) out[m].sets += n;
          if (!out[m].last || out[m].last < t) out[m].last = t;
          if (m !== 'traps') arms = true;
        });
      });
      if (s.type === 'full' && (!lastFull || lastFull.t < t)) lastFull = { t, arms };
    });
    out.lastFullArms = lastFull ? lastFull.arms : null;
    return out;
  };
  /** Which arm a full-body session trains directly first: the one with less direct work this week, then the one
   *  trained directly longest ago — so biceps and triceps take turns. */
  WT.armRotation = function (direct, rnd, now) {
    const b = direct.biceps, t = direct.triceps;
    // An arm trained directly in the last ~2 days steps aside for the other one
    const fresh = (x) => !x.last || (now || Date.now()) - x.last >= DIRECT_REST_H * 3600e3;
    if (fresh(b) !== fresh(t)) return fresh(b) ? 'biceps' : 'triceps';
    if (b.sets !== t.sets) return b.sets < t.sets ? 'biceps' : 'triceps';
    if ((b.last || 0) !== (t.last || 0)) return (b.last || 0) < (t.last || 0) ? 'biceps' : 'triceps';
    return (rnd || Math.random)() < 0.5 ? 'biceps' : 'triceps';
  };

  /* ═════════════════════ GENERATOR ═════════════════════ */
  const S = (label, m, p, o) => Object.assign({ label, m, p }, o || {});
  const ARM_P = { biceps: ['curl', 'hammer-curl', 'stretch-curl', 'peak-curl'], triceps: ['tri-overhead', 'pushdown', 'tri-ext', 'tri-press'] };
  /** Direct trap work: shrugs, plus the carries and upright rows tagged direct-traps. At most one per multi-area
   *  session. `p` narrows it where a carry (grip work) or a shrug would leave the day's muscle groups. */
  const TRAPS = (p) => S('Traps', ['traps'], p || ['shrug', 'carry', 'upright'], { direct: 'traps' });
  const SLOTS = {
    chest: [
      S('Chest press', ['chest'], ['h-push'], { heavy: true }),
      S('Incline press', ['chest'], ['incline-push']),
      S('Lower-chest press', ['chest'], ['decline-push', 'dip'], { tag: 'lower-chest' }),
      S('Chest fly', ['chest'], ['fly']),
      S('Lower-chest fly', ['chest'], ['fly'], { tag: 'lower-chest' }),
      // Flat / incline variation only: decline work has its own lower-chest slots above, so it never stands in for them
      S('Press variation', ['chest'], ['h-push', 'incline-push', 'plyo']),
      S('Chest accessory', ['chest'], null),
    ],
    back: [
      S('Vertical pull', ['lats', 'upper-back'], ['v-pull'], { heavy: true }),
      S('Horizontal row', ['lats', 'upper-back'], ['h-pull'], { heavy: true }),
      S('Second vertical pull', ['lats'], ['v-pull']),
      S('Single-arm row', ['lats', 'upper-back'], ['h-pull']),
      S('Lat isolation', ['lats'], ['pullover']),
      S('Rear delts', ['rear-delts'], ['rear-fly']),
      TRAPS(['shrug', 'upright']),
    ],
    shoulders: [
      S('Overhead press', ['front-delts'], ['v-push'], { heavy: true }),
      S('Lateral raise', ['side-delts'], ['lateral']),
      S('Rear delts', ['rear-delts'], ['rear-fly']),
      S('Second lateral', ['side-delts'], ['lateral', 'upright']),
      S('Front delts', ['front-delts'], ['front-raise', 'v-push']),
      TRAPS(['shrug', 'upright']),
      S('Rear delts (2)', ['rear-delts'], ['rear-fly']),
    ],
    biceps: [
      S('Biceps curl', ['biceps'], ['curl'], { heavy: true }),
      S('Hammer curl', ['biceps'], ['hammer-curl']),
      S('Stretch curl', ['biceps'], ['stretch-curl']),
      S('Peak curl', ['biceps'], ['peak-curl']),
      S('Curl variation', ['biceps'], ['curl', 'hammer-curl']),
      S('Forearms', ['forearms'], ['wrist']),
    ],
    triceps: [
      S('Close-grip press / dip', ['triceps'], ['tri-press'], { heavy: true }),
      S('Overhead extension', ['triceps'], ['tri-overhead']),
      S('Pushdown', ['triceps'], ['pushdown']),
      S('Triceps extension', ['triceps'], ['tri-ext']),
      S('Pushdown variation', ['triceps'], ['pushdown', 'tri-overhead']),
      S('Triceps finisher', ['triceps'], ['tri-press', 'tri-ext', 'pushdown']),
    ],
    forearms: [S('Wrist work', ['forearms'], ['wrist']), S('Grip / carry', ['forearms'], ['carry']), S('Forearms (2)', ['forearms'], ['wrist'])],
    quads: [S('Squat', ['quads'], ['squat'], { heavy: true }), S('Single-leg', ['quads'], ['lunge']), S('Quad isolation', ['quads'], ['knee-ext']), S('Squat variation', ['quads'], ['squat', 'lunge'])],
    hamstrings: [S('Leg curl', ['hamstrings'], ['knee-flexion']), S('Hip extension', ['glutes', 'hamstrings'], ['hinge']), S('Leg curl (2)', ['hamstrings'], ['knee-flexion'])],
    glutes: [S('Hip thrust / bridge', ['glutes'], ['hinge'], { heavy: true }), S('Single-leg', ['quads', 'glutes', 'adductors'], ['lunge']), S('Glute accessory', ['glutes'], ['hinge'])],
    calves: [S('Calves', ['calves'], ['calf']), S('Calves (2)', ['calves'], ['calf'])],
    core: [
      S('Anti-extension', ['abs'], ['anti-ext']),
      S('Loaded crunch / leg raise', ['abs'], ['flexion', 'leg-raise']),
      S('Rotation', ['obliques'], ['rotation', 'anti-rot'], { tag: 'love-handles' }),
      S('Side / lateral', ['obliques'], ['lateral-flex', 'carry']),
      S('Lower abs', ['abs'], ['leg-raise']),
      S('Core finisher', ['abs', 'obliques'], null),
    ],
    cardio: [
      S('Main cardio', ['cardio'], ['run', 'steady'], { cardio: true }),
      S('Conditioning', ['cardio', 'abs', 'quads', 'glutes'], ['conditioning', 'plyo'], { cardio: true }),
      S('Conditioning', ['cardio', 'abs', 'quads', 'glutes'], ['conditioning', 'plyo'], { cardio: true }),
      S('Conditioning', ['cardio', 'abs', 'quads', 'glutes'], ['conditioning', 'plyo'], { cardio: true }),
      S('Conditioning', ['cardio', 'abs', 'quads', 'glutes'], ['conditioning', 'plyo'], { cardio: true }),
      S('Conditioning', ['cardio', 'abs', 'quads', 'glutes'], ['conditioning', 'plyo'], { cardio: true }),
    ],
  };
  const W = (slot, weight, essential) => Object.assign({}, slot, { weight, essential: !!essential });
  /** Session types that train several muscle groups (the rest focus on one area). */
  WT.MULTI_TYPES = ['full', 'upper', 'lower', 'push', 'pull', 'legs', 'custom'];
  const isFocused = (type) => !WT.MULTI_TYPES.includes(type);

  function templateFor(type, targets) {
    switch (type) {
      case 'full':
        return [
          W(SLOTS.quads[0], 10, true),
          // The main press is a flat or incline press; decline work (lower chest) has its own accessory slot below
          W(S('Chest press', ['chest'], ['h-push', 'incline-push'], { heavy: true }), 10, true),
          W(S('Back pull', ['lats', 'upper-back'], ['v-pull', 'h-pull'], { heavy: true }), 10, true),
          W(S('Hips & hamstrings', ['glutes', 'hamstrings'], ['hinge', 'knee-flexion']), 5),
          // Direct arm work. WT.generate turns these two into one biceps and one triceps slot, the arm whose turn it
          // is first (see WT.armRotation), and makes the first one due when the last full-body day had no arm work.
          W(S('Arms', ['biceps', 'triceps'], null, { arm: 1 }), 4.5),
          W(S('Core', ['abs', 'obliques'], ['anti-ext', 'flexion', 'leg-raise', 'rotation', 'anti-rot', 'lateral-flex'], { core: true }), 4),
          W(S('Shoulders', ['side-delts', 'rear-delts'], ['lateral', 'rear-fly']), 3.5),
          W(S('Second pull', ['lats', 'upper-back'], ['h-pull', 'v-pull']), 3),
          W(S('Chest accessory', ['chest'], ['fly', 'decline-push', 'dip'], { tag: 'lower-chest' }), 3),
          W(S('Arms (2)', ['biceps', 'triceps'], null, { arm: 2 }), 2.5),
          W(TRAPS(), 2),
          W(SLOTS.quads[1], 2),
          W(SLOTS.calves[0], 1.5),
        ];
      case 'upper':
        // A horizontal press, a row and a vertical pull anchor the session; an overhead press completes the four
        // upper-body movement planes; then side delts and one direct biceps / triceps exercise each. Extra chest,
        // rear-delt or arm work only comes in when the volume budget has room (see planSlots).
        return [
          W(S('Chest press', ['chest'], ['h-push', 'incline-push'], { heavy: true }), 10, true),
          W(S('Row', ['lats', 'upper-back'], ['h-pull'], { heavy: true }), 10, true),
          W(S('Vertical pull', ['lats'], ['v-pull']), 9, true),
          W(SLOTS.shoulders[0], 8),
          W(S('Biceps', ['biceps'], ARM_P.biceps, { direct: 'biceps' }), 7),
          W(S('Triceps', ['triceps'], ARM_P.triceps, { direct: 'triceps' }), 7),
          W(SLOTS.shoulders[1], 6),
          W(S('Rear delts', ['rear-delts'], ['rear-fly']), 4.5),
          W(S('Incline / lower-chest', ['chest'], ['incline-push', 'decline-push', 'dip', 'fly'], { tag: 'lower-chest' }), 4),
          W(S('Arms (2)', ['biceps', 'triceps'], null), 2.5),
          W(TRAPS(), 2),
        ];
      case 'lower':
        // Balanced lower body: a knee-dominant squat and a hip-dominant hinge / thrust as the two anchors, then
        // single-leg work, knee flexion for the hamstrings and calves — every lower-body muscle, no core filler.
        return [
          W(SLOTS.quads[0], 10, true),
          W(S('Hip hinge', ['hamstrings'], ['hinge'], { heavy: true }), 10, true),
          W(S('Hip thrust / bridge', ['glutes'], ['hinge']), 8.5),
          W(S('Single-leg', ['quads', 'glutes'], ['lunge']), 8),
          W(SLOTS.calves[0], 7),
          W(S('Hamstring curl', ['hamstrings'], ['knee-flexion']), 5.5),
          W(SLOTS.quads[2], 5),
          W(S('Glute accessory', ['glutes'], ['abduction']), 2),
          W(S('Adductors', ['adductors'], ['adduction', 'lunge']), 2.5),
          W(SLOTS.calves[1], 1),
        ];
      case 'push':
        return [
          W(SLOTS.chest[0], 10, true),
          W(SLOTS.shoulders[0], 10, true),
          W(S('Triceps', ['triceps'], ['tri-press', 'tri-overhead', 'pushdown', 'tri-ext']), 9, true),
          W(SLOTS.chest[2], 6),
          W(SLOTS.shoulders[1], 5.5),
          W(SLOTS.chest[3], 5),
          W(S('Triceps (2)', ['triceps'], ['tri-overhead', 'pushdown', 'tri-ext']), 4.5),
          W(SLOTS.chest[1], 4),
          W(SLOTS.shoulders[3], 3),
          // Upper traps on a push day: an upright row (side delts first), never a shrug — the day stays push muscles
          W(TRAPS(['upright']), 2.5),
          W(SLOTS.chest[5], 2),
        ];
      case 'pull':
        return [
          W(SLOTS.back[0], 10, true),
          W(SLOTS.back[1], 10, true),
          W(S('Biceps', ['biceps'], ['curl', 'stretch-curl', 'peak-curl']), 9, true),
          W(SLOTS.back[5], 6),
          W(SLOTS.biceps[1], 5.5),
          W(SLOTS.back[3], 5),
          W(SLOTS.back[4], 4),
          W(TRAPS(), 3),
          W(SLOTS.biceps[2], 3),
          W(SLOTS.forearms[0], 2),
        ];
      case 'legs':
        return [
          W(SLOTS.quads[0], 10, true),
          W(SLOTS.glutes[0], 10, true),
          W(SLOTS.quads[1], 8, true),
          W(SLOTS.hamstrings[0], 6),
          W(SLOTS.quads[2], 5.5),
          W(SLOTS.calves[0], 5),
          W(S('Adductors', ['adductors'], ['lunge', 'adduction', 'lateral-flex']), 3),
          W(SLOTS.core[0], 2.5),
          W(SLOTS.glutes[2], 2),
          W(SLOTS.calves[1], 1),
        ];
      case 'arms': {
        const out = [];
        for (let i = 0; i < 5; i++) {
          out.push(W(SLOTS.biceps[i], 10 - i * 2, i === 0));
          out.push(W(SLOTS.triceps[i], 9.9 - i * 2, i === 0));
        }
        out.push(W(SLOTS.forearms[0], 0.5));
        return out;
      }
      case 'custom': {
        const ts = targets && targets.length ? targets : ['chest', 'back'];
        const out = [];
        const max = Math.max(...ts.map((t) => (SLOTS[t] || []).length));
        for (let i = 0; i < max; i++)
          ts.forEach((t, j) => {
            const s = (SLOTS[t] || [])[i];
            if (s) out.push(W(s, 10 - i * 2 - j * 0.01, i === 0));
          });
        return out;
      }
      default: {
        const list = SLOTS[type] || SLOTS.chest;
        return list.map((s, i) => W(s, 10 - i, i < 2));
      }
    }
  }
  WT.templateFor = templateFor;

  /* ───────── Intensity model ─────────
   * Four classes: heavy (5–8), regular (8–12), burnout (12–20+), standard (exercise's own
   * recommendation, no designation). By default each exercise is drawn INDEPENDENTLY from
   * configurable odds, weighted by how suitable the exercise is for each class. There is no
   * fixed per-workout formula: 0 heavy / 0 burnout / all-regular / 3 heavy… are all possible.
   */
  WT.INTENSITIES = ['heavy', 'regular', 'burnout', 'standard'];
  WT.INTENSITY_INFO = {
    heavy: { name: 'Heavy', reps: '5–8 reps', text: 'Higher load, longer rest. Reserved for movements that load safely.' },
    regular: { name: 'Regular', reps: '8–12 reps', text: 'Classic hypertrophy work — the backbone of most sessions.' },
    burnout: { name: 'Burnout', reps: '12–20+ reps', text: 'Lighter weight, short rest, last set close to failure.' },
    standard: { name: 'Standard', reps: 'As recommended', text: 'The exercise’s own recommended sets and reps. No special designation.' },
    drop: { name: 'Drop set', reps: '3 stages', text: 'Each set runs through stages at decreasing weight with little or no rest. Counts as one set.' },
    buildup: { name: 'Build-up set', reps: '3 stages', text: 'Each set climbs through stages at increasing weight, reps falling as the load rises. Rest between stages as needed.' },
  };
  /** Every set type a user can choose. Generation still only draws from WT.INTENSITIES. */
  WT.SET_TYPES = ['heavy', 'regular', 'burnout', 'standard', 'drop', 'buildup'];
  /** Drop / build-up sets need a load to change: weighted, rep-based exercises only. */
  WT.canStage = (ex) => !!ex && WT.trackType(ex) === 'weight' && ex.unit !== 'sec';

  /** Every set type the generator may draw automatically (drop / build-up only on weighted exercises). */
  WT.AUTO_TYPES = ['heavy', 'regular', 'burnout', 'standard', 'drop', 'buildup'];
  /** Fatigue-heavy techniques: these are budgeted together so a workout never stacks too many. */
  WT.TECHNIQUES = ['heavy', 'burnout', 'drop', 'buildup'];

  /**
   * Movements where piling on fatigue (a burnout or drop set) costs technique before it builds muscle:
   * spinal loading, explosive work, free-weight squats / hinges / lunges, and advanced compound lifts.
   */
  WT.fatigueRisky = function (ex) {
    if (!ex) return true;
    if (ex.tags.includes('spinal-load') || ex.tags.includes('power') || ex.pattern === 'plyo') return true;
    if (['hinge', 'squat', 'lunge'].includes(ex.pattern) && ['db', 'bb', 'kb'].includes(ex.load)) return true;
    if (ex.category === 'compound' && (ex.load === 'bb' || ex.difficulty === 'advanced')) return true;
    return false;
  };

  /** Relative odds of each eligible intensity for one exercise (0 = not allowed). */
  WT.intensityWeights = function (ex, opts) {
    opts = opts || {};
    const p = WT.db.profile;
    const odds = p.intensityOdds || {};
    const comp = ex.category === 'compound';
    const tt = WT.trackType(ex);
    const pos = opts.position;
    const w = {};
    ex.intensities.forEach((k) => {
      let v = Math.max(0, +odds[k] || 0);
      if (k === 'heavy') {
        v *= comp ? 1 : 0.35; // heavy loading belongs on compounds
        if (tt !== 'weight') v *= 0.6; // bodyweight / timed work is called "heavy" less often
        if (ex.difficulty === 'advanced') v *= 0.6;
        if (p.experience === 'beginner') v *= 0.5;
        if (opts.fatigued) v *= 0.4; // muscle hammered in the last 48h
        if (pos != null) v *= pos < 0.5 ? 1.25 : 0.7; // early in the session → heavier
        if (opts.bias) v *= opts.bias.heavyBias || 1; // body-composition layer (fatigue → fewer heavy sets)
      } else if (k === 'burnout') {
        if (!p.burnouts) v = 0;
        v *= comp ? 0.35 : 1; // burnouts favour safer isolation / bodyweight work
        if (ex.tags.includes('spinal-load')) v = 0;
        // A near-failure set on a loaded squat, hinge or barbell compound adds injury risk for little gain
        else if (WT.fatigueRisky(ex) && tt === 'weight') v = 0;
        if (pos != null) v *= pos >= 0.5 ? 1.3 : 0.6; // finishers come late
        if (opts.bias) v *= opts.bias.burnoutBias || 1;
      }
      w[k] = v;
    });
    // Drop and build-up sets: only weighted, rep-based exercises (they need a load to change).
    if (WT.canStage(ex)) {
      const beginner = p.experience === 'beginner';
      let d = Math.max(0, +odds.drop || 0);
      if (d) {
        if (WT.fatigueRisky(ex)) d = 0; // stripping weight to failure on these compromises technique
        d *= comp ? 0.25 : 1; // isolation work first
        if (ex.load === 'cable' || ex.load === 'machine') d *= 1.3; // quick, safe weight changes
        if (pos != null) d *= pos >= 0.5 ? 1.5 : 0.25; // end of the workout
        if (opts.fatigued) d *= 0.5;
        if (beginner) d *= 0.3;
        w.drop = d;
      }
      let b = Math.max(0, +odds.buildup || 0);
      if (b) {
        if (ex.tags.includes('power') || ex.pattern === 'plyo') b = 0;
        if (ex.tags.includes('spinal-load')) b *= 0.5;
        b *= comp ? 1 : 0.35; // pyramids suit compound lifts
        if (ex.difficulty === 'advanced') b *= 0.6;
        if (pos != null) b *= pos < 0.6 ? 1.2 : 0.4; // early-to-middle, while fresh
        if (opts.fatigued) b *= 0.5;
        if (beginner) b *= 0.4;
        w.buildup = b;
      }
    }
    return w;
  };
  function drawWeighted(w, rnd) {
    const keys = Object.keys(w).filter((k) => w[k] > 0);
    if (!keys.length) return 'standard';
    const total = keys.reduce((a, k) => a + w[k], 0);
    let r = (rnd || Math.random)() * total;
    for (const k of keys) {
      r -= w[k];
      if (r <= 0) return k;
    }
    return keys[keys.length - 1];
  }
  WT.drawWeighted = drawWeighted;

  /** Per-workout limits so techniques are balanced rather than stacked. */
  WT.intensityCaps = function (n) {
    return {
      heavy: Math.max(1, Math.ceil(n / 2)),
      burnout: Math.max(1, Math.ceil(n / 3)),
      drop: 1,
      buildup: 1,
      staged: n >= 7 ? 2 : 1, // drop + build-up together
      techniques: Math.max(2, Math.ceil(n * 0.6)), // heavy + burnout + drop + build-up together
    };
  };
  const tallyKey = (items) => WT.AUTO_TYPES.map((k) => items.filter((i) => i.intensity === k).length).join('/');

  /**
   * Independently randomise intensities for a list of workout items (locked items keep theirs).
   * Each draw is weighted by suitability (position, compound vs isolation, fatigue, safety), then capped so
   * one workout never piles up techniques. If the result repeats the pattern of BOTH of your last two
   * workouts of this type, it's drawn again (up to a few times) so sessions don't settle into a template.
   */
  /** Heavy / burnout odds multipliers: the body-composition layer times the session's demand. */
  function intensityBias(ctx) {
    const a = (ctx.bodyPlan && ctx.bodyPlan.adjust) || {};
    const load = ctx.settings && ctx.settings.load;
    const k = load === 'light' ? { h: 0.5, b: 0.6 } : load === 'hard' ? { h: 1.2, b: 1.1 } : { h: 1, b: 1 };
    return { heavyBias: (a.heavyBias || 1) * k.h, burnoutBias: (a.burnoutBias || 1) * k.b };
  }
  WT.randomizeIntensities = function (items, ctx, rnd) {
    const n = items.length;
    const cap = WT.intensityCaps(n);
    const avoid = (ctx && ctx.recentTallies) || [];
    const fixed = items.filter((i) => i.locked && i.intensity);
    const draw = () => {
      const used = { heavy: 0, burnout: 0, drop: 0, buildup: 0 };
      fixed.forEach((i) => used[i.intensity] != null && used[i.intensity]++);
      const order = WT.shuffle(items.filter((i) => !(i.locked && i.intensity)));
      order.forEach((i) => {
        const ex = WT.ex(i.exId);
        const pos = n > 1 ? items.indexOf(i) / (n - 1) : 0;
        const fatigued = ctx && ctx.fatigue ? (ctx.fatigue[ex.primary] || 0) >= 8 : false;
        const w = WT.intensityWeights(ex, { position: i.slot && i.slot.heavy ? 0 : pos, fatigued, bias: ctx ? intensityBias(ctx) : null });
        const tech = used.heavy + used.burnout + used.drop + used.buildup;
        ['heavy', 'burnout', 'drop', 'buildup'].forEach((k) => used[k] >= cap[k] && (w[k] = 0));
        if (used.drop + used.buildup >= cap.staged) w.drop = w.buildup = 0;
        if (tech >= cap.techniques) WT.TECHNIQUES.forEach((k) => (w[k] = 0));
        i.intensity = drawWeighted(w, rnd);
        if (used[i.intensity] != null) used[i.intensity]++;
      });
    };
    draw();
    for (let t = 0; avoid.length >= 2 && t < 3 && avoid.every((a) => a === tallyKey(items)); t++) draw();
    return items;
  };

  /** Default counts for manual (non-random) mode. */
  function autoIntensity(type, n) {
    const f = WT.db.profile.intensityFixed || { heavy: 2, burnout: 1 };
    const heavy = Math.min(n, type === 'cardio' ? 0 : +f.heavy || 0);
    const burnout = Math.min(n - heavy, type === 'cardio' ? 0 : +f.burnout || 0);
    const drop = Math.min(n - heavy - burnout, type === 'cardio' ? 0 : +f.drop || 0);
    const buildup = Math.min(n - heavy - burnout - drop, type === 'cardio' ? 0 : +f.buildup || 0);
    return { heavy, burnout, drop, buildup, regular: Math.max(0, n - heavy - burnout - drop - buildup) };
  }
  WT.autoIntensity = autoIntensity;

  /** Closest allowed intensity when an exercise can't take the requested one (used by swaps). */
  WT.nearestIntensity = function (ex, want) {
    if (WT.STAGED[want]) return WT.canStage(ex) ? want : ex.intensities.includes('regular') ? 'regular' : 'standard';
    const pref = { heavy: ['heavy', 'regular', 'standard'], burnout: ['burnout', 'standard', 'regular'], regular: ['regular', 'standard'], standard: ['standard'] }[want] || ['standard'];
    return pref.find((k) => ex.intensities.includes(k)) || 'standard';
  };

  /** Session demand: the three manual levels. "random" (Generate → Session → Random) draws one of them per workout. */
  WT.LOADS = ['light', 'normal', 'hard'];
  WT.LOAD_NAMES = { light: 'Lighter', normal: 'Standard', hard: 'Demanding', random: 'Random' };
  WT.defaultSettings = function (type) {
    const p = WT.db.profile;
    return {
      type: type || p.preferredType || 'full',
      count: p.defaultCount,
      // 'auto': the session decides how many exercises it needs; 'fixed': exactly `count`. `autoCount` (fit to
      // duration) is the older third option and still wins when on.
      countMode: p.countMode === 'fixed' ? 'fixed' : 'auto',
      autoCount: false,
      // Session demand: 'light' | 'normal' | 'hard' | 'random' (one of the three, drawn per generation; the drawn one is
      // stored in the workout's settings.load with loadChoice 'random'). Home's recommendation sets it when the data calls for it.
      load: 'normal',
      duration: p.defaultDuration,
      equipment: p.equipment.slice(),
      intensityMode: p.intensityRandom === false ? 'manual' : 'random',
      heavy: (p.intensityFixed || {}).heavy != null ? +p.intensityFixed.heavy : 2,
      burnout: (p.intensityFixed || {}).burnout != null ? +p.intensityFixed.burnout : 1,
      drop: +(p.intensityFixed || {}).drop || 0,
      buildup: +(p.intensityFixed || {}).buildup || 0,
      prioritize: p.prioritize.slice(),
      avoidMuscles: p.avoidMuscles.slice(),
      supersets: p.supersets,
      targets: ['chest', 'biceps', 'triceps'],
    };
  };

  /** Context (fatigue, weekly volume, exercise / pattern recency, progress, learned habits) used by scoring. */
  function buildContext(settings) {
    const p = WT.db.profile;
    const now = Date.now();
    const fatigue = WT.muscleLoad(48);
    const weekly = WT.muscleLoad(24 * 7);
    const lastDone = {}, patternLast = {}, exCount14 = {}, muscleLast = {};
    WT.db.history.forEach((s) => {
      const t = new Date(s.endedAt || s.startedAt).getTime();
      s.exercises.forEach((e) => {
        if (e.skipped || !(e.sets || []).some((x) => x.done)) return;
        if (!lastDone[e.exId] || lastDone[e.exId] < t) lastDone[e.exId] = t;
        const ex = WT.ex(e.exId);
        if (ex && (!patternLast[ex.pattern] || patternLast[ex.pattern] < t)) patternLast[ex.pattern] = t;
        if (ex && (!muscleLast[ex.primary] || muscleLast[ex.primary] < t)) muscleLast[ex.primary] = t;
        if (now - t < 14 * 864e5) exCount14[e.exId] = (exCount14[e.exId] || 0) + 1;
      });
    });
    const trends = {};
    const adapt = p.adaptive !== false ? WT.adaptStats() : null;
    // Intensity patterns of the last two workouts of this type (so a third in a row can be avoided)
    const sameType = WT.sessions().filter((s) => s.type === settings.type && s.plan).slice(-2);
    return {
      p,
      settings,
      now,
      fatigue,
      weekly,
      lastDone,
      patternLast,
      muscleLast,
      exCount14,
      hasHistory: WT.db.history.length > 0,
      trend: (id) => (trends[id] !== undefined ? trends[id] : (trends[id] = WT.progressTrend(id))),
      adapt,
      recentTallies: sameType.map((s) => WT.AUTO_TYPES.map((k) => +s.plan[k] || 0).join('/')),
      equipment: settings.equipment || p.equipment,
      prioritize: new Set(settings.prioritize || p.prioritize),
      avoid: new Set(settings.avoidMuscles || p.avoidMuscles),
      excluded: new Set(p.excluded),
      favorites: new Set(p.favorites),
      emphasis: new Set(p.emphasisTags || []),
      prefs: WT.learnedPrefs ? WT.learnedPrefs() : null,
      adjustments: [],
      bodyPlan: WT.adaptivePlan ? WT.adaptivePlan(settings) : null, // body-composition layer (js/health.js)
    };
  }
  WT.buildContext = buildContext;

  /**
   * Is the user progressing on an exercise? Looks at up to the last 4 plain-set sessions in the past 10 weeks.
   * 'up' — estimated strength (or best reps for bodyweight work) rose across them; 'down' — it fell;
   * 'flat' — no real change; null — not enough recent history to tell.
   */
  WT.progressTrend = function (exId) {
    const ex = WT.ex(exId);
    if (!ex || WT.trackType(ex) === 'cardio') return null;
    // Like-for-like only (same set type + technique): a heavy session is never read as progress over a burnout one.
    const lf = WT.likeForLike(WT.exerciseHistory(exId, null, 'straight').filter((x) => WT.daysBetween(x.date, new Date()) <= 70), exId);
    const h = lf.entries.slice(-4);
    if (h.length < 3) return null;
    const v = h.map((x) => (x.metrics.e1rm > 0 ? x.metrics.e1rm : x.metrics.bestReps));
    const first = v[0], last = v[v.length - 1];
    const rises = v.slice(1).filter((x, i) => x > v[i] + 1e-6).length;
    const falls = v.slice(1).filter((x, i) => x < v[i] - 1e-6).length;
    if (last > first * 1.02 && rises >= falls + 1) return 'up';
    if (last < first * 0.97 && falls >= rises + 1) return lf.contextual ? 'flat' : 'down';
    return 'flat';
  };
  const effOf = (ex, ctx) => (ctx.prefs ? WT.prefEffect(ex, ctx.prefs) : null);

  function eligible(ex, ctx, used) {
    if (used && used.has(ex.id)) return false;
    if (ctx.excluded.has(ex.id)) return false;
    if (WT.isRestricted(ex, ctx.p)) return false;
    if (!WT.hasEquipment(ex, ctx.equipment)) return false;
    if (ctx.avoid.has(ex.primary)) return false;
    // Exercises your notes say to avoid (strong dislike, recurring pain) — unless nothing else fits.
    if (!ctx.allowAvoided && ctx.prefs && effOf(ex, ctx).avoid) return false;
    // A movement your notes flag as uncomfortable (e.g. push-ups on sore wrists) appears at most twice.
    if (ctx.prefs && ctx.chosen && effOf(ex, ctx).cap && ctx.chosen.filter((c) => (c.families || []).some((f) => (ex.families || []).includes(f))).length >= 2) return false;
    // A sore joint gets one trial of a joint-friendly modification per workout, so you can tell what works.
    if (ctx.prefs && ctx.chosen && ctx.trialUsed && effOf(ex, ctx).trialOnly) return false;
    return true;
  }

  function slotMatch(ex, slot, level, type) {
    if (slot.cardio) {
      const isCardio = ex.primary === 'cardio' || ex.tags.includes('conditioning');
      if (!isCardio) return false;
      return level >= 1 || !slot.p || slot.p.includes(ex.pattern);
    }
    if (ex.category === 'cardio' && !slot.core) return false;
    if (ex.tags.includes('conditioning')) return false;
    // A direct-work slot also takes exercises tagged for that muscle (a farmer's carry or upright row for the traps)
    const target = slot.m.includes(ex.primary) || (!!slot.direct && ex.tags.includes('direct-' + slot.direct));
    if (level === 0) return target && (!slot.p || slot.p.includes(ex.pattern));
    if (level === 1) return target;
    // Widest level: same muscle group — but a push day never falls back to biceps work, nor a pull day to triceps.
    if (type === 'push' && ex.primary === 'biceps') return false;
    if (type === 'pull' && ex.primary === 'triceps') return false;
    const groups = new Set(slot.m.map((m) => (WT.MUSCLES[m] || {}).group));
    return groups.has((WT.MUSCLES[ex.primary] || {}).group);
  }

  /* ───────── Bodyweight vs loaded work ─────────
   * No fixed share. A no-equipment exercise is simply the right tool when nothing you own does the same job
   * (same muscle, same movement), for core and conditioning work, and when it is hard enough for you. It
   * steps back only when an equivalent loaded exercise is available AND the bodyweight version is below
   * your level (a bodyweight squat for an intermediate lifter who owns dumbbells). Notes such as "I prefer
   * bodyweight" (feedback.js) and dropping exercises from plans (adaptive learning) shift it further.
   */
  const RANK = { beginner: 0, intermediate: 1, advanced: 2 };
  function loadedTwin(ex, ctx) {
    ctx.twin = ctx.twin || {};
    if (ctx.twin[ex.id] === undefined)
      ctx.twin[ex.id] = WT.exercises.some((o) => o !== ex && o.primary === ex.primary && o.pattern === ex.pattern && !['bw', 'bwl', 'time', 'cardio'].includes(o.load) && WT.hasEquipment(o, ctx.equipment) && !ctx.excluded.has(o.id) && !WT.isRestricted(o, ctx.p));
    return ctx.twin[ex.id];
  }
  WT.bodyweightFit = function (ex, ctx) {
    if (!WT.isEquipmentFree(ex)) return 0;
    const region = WT.region(ex);
    if (region === 'core' || region === 'cardio' || !loadedTwin(ex, ctx)) return 0;
    const gap = Math.max(0, (RANK[ctx.p.experience] ?? 1) - (RANK[ex.difficulty] ?? 0));
    return -1.5 * gap - (ex.tags.includes('low-load') ? 2 : 0);
  };

  /**
   * Score one candidate for a slot. Returns { s, why } where `why` holds short, human reasons ordered by
   * importance — never the raw arithmetic.
   */
  function scoreExercise(ex, slot, ctx, chosen, focused, jitter) {
    const reasons = []; // [priority, text]
    const why = (pr, t) => reasons.push([pr, t]);
    let s = 10;
    const p = ctx.p;
    const now = ctx.now || Date.now();
    if (slot.tag && ex.tags.includes(slot.tag)) {
      s += 3;
    }
    const emph = ex.tags.filter((t) => ctx.emphasis.has(t));
    if (emph.length) {
      s += 1.5;
      why(3, { 'lower-chest': 'Lower-chest emphasis (your goal)', 'arm-size': 'Arm-size builder (your goal)', 'love-handles': 'Targets obliques / love handles (your goal)' }[emph[0]] || 'Matches your goals');
    }
    if (ctx.prioritize.has(ex.primary)) {
      s += 1.5;
      if (!emph.length) why(2, `${WT.muscleName(ex.primary)} is a priority muscle`);
    }
    if (ctx.favorites.has(ex.id)) {
      s += 2.5;
      why(3.5, 'One of your favorites');
    }
    if (ex.tags.includes('staple')) s += 1;
    if (slot.heavy && ex.intensities.includes('heavy')) s += 1.5;
    if (ex.tags.includes('spinal-load')) s -= 1.5;
    if (ex.tags.includes('back-friendly')) s += 0.5;
    if ((ex.tags.includes('power') || ex.pattern === 'plyo') && !slot.cardio) {
      s -= 2;
      // One explosive movement per strength session is plenty
      if (chosen.some((c) => c.pattern === 'plyo' || c.tags.includes('power'))) s -= 6;
    }
    // Self-resisted / very light floor work is the right call without equipment, not instead of real load.
    s += WT.bodyweightFit(ex, ctx);
    const exp = p.experience;
    if (ex.difficulty === 'advanced' && exp !== 'advanced') s -= exp === 'beginner' ? 5 : 2;
    if (ex.difficulty === 'intermediate' && exp === 'beginner') s -= 1;
    if (ex.tags.includes('skill') && exp !== 'advanced') s -= 4; // balance skills (freestanding handstands) need practice first
    ex.secondary.forEach((m) => {
      if (ctx.avoid.has(m)) s -= 2;
    });

    // Weekly volume: muscles that are behind get a boost, muscles already at target step aside
    const target = WT.weeklyTarget(ex.primary);
    if (target) {
      const done = ctx.weekly[ex.primary] || 0;
      const deficit = WT.clamp((target - done) / target, -0.5, 1);
      s += deficit * 2.5;
      if (deficit > 0.5 && ctx.hasHistory) why(5, `${WT.muscleName(ex.primary)} is due for more weekly volume (${WT.fmtNum(done)} of ${target} sets)`);
    }
    // Recent fatigue (last 48h)
    const f = ctx.fatigue[ex.primary] || 0;
    if (f >= 3) {
      s -= Math.min(5, f / 2.5);
    }
    if (!slot.cardio && ctx.hasHistory) {
      // Movement pattern recency: rotate patterns across the week rather than repeating yesterday's
      const pt = ctx.patternLast && ctx.patternLast[ex.pattern];
      const pdays = pt ? (now - pt) / 864e5 : null;
      if (pdays != null && pdays < 2) s -= 1.2;
      else if (pdays != null && pdays >= 7) s += 0.6;
      // Exercise recency and frequency
      const t = ctx.lastDone[ex.id];
      const n14 = (ctx.exCount14 && ctx.exCount14[ex.id]) || 0;
      // Done a lot lately — let something else have a turn. Capped, and halved for favorites, so an exercise you
      // love is rotated rather than shut out.
      // (Not stacked on top of the "done in the last 3 days" penalty below — that already covers it.)
      const recentlyDone = t && (now - t) / 864e5 < 3;
      if (n14 >= 3 && !recentlyDone) s -= Math.min(2.5, (n14 - 1) * 1) * (ctx.favorites.has(ex.id) ? 0.5 : 1);
      if (t) {
        const days = (now - t) / 864e5;
        if (days < 3) s -= 2;
        else {
          s += 0.75;
          if (days >= 10) why(2.5, 'This exercise hasn’t appeared in your recent workouts');
        }
      }
      // Progress: keep what's working in rotation; a long stall makes room for a variation
      const tr = ctx.trend ? ctx.trend(ex.id) : null;
      if (tr === 'up') {
        s += 1.5;
        why(4, 'You’ve made consistent progress on this exercise');
      } else if (tr === 'down') s -= 0.5;
      // Learned behaviour: repeatedly skipped / removed → suggested less; reliably completed → kept
      const ad = ctx.adapt && ctx.adapt.ex[ex.id];
      if (ad) {
        if (ad.penalty) s -= ad.penalty;
        if (ad.completed >= 3 && !ad.penalty) s += 0.5;
      }
    }
    // Overlap within this workout: avoid two exercises that do essentially the same job
    chosen.forEach((c) => {
      if (c.primary === ex.primary) s -= focused ? 0.4 : 2;
      if (c.pattern === ex.pattern) s -= focused ? 2.5 : 1.5;
      if (!focused && c.primary === ex.primary && c.pattern === ex.pattern) s -= 3; // near-duplicate
      // Same movement family (a second push-up variant in a full-body day) reads as repetition
      if (!focused && (c.families || []).some((f) => (ex.families || []).includes(f))) s -= 2.5;
      if (focused && c.pattern === ex.pattern && c.equipment.join() === ex.equipment.join()) s -= 1;
      if (c.secondary.includes(ex.primary) || ex.secondary.includes(c.primary)) s -= 0.3;
      if (c.equipment.join() === ex.equipment.join() && focused) s -= 0.3;
      if (['row', 'lat'].some((st) => c.equipment.includes(st) && ex.equipment.includes(st))) s -= 2.5;
    });
    // What your notes say about it (pain, likes, too hard / easy…) — see feedback.js
    let pref = 0;
    const eff = effOf(ex, ctx);
    if (eff) {
      pref += eff.delta;
      if (eff.cap && chosen.some((c) => c.families && c.families.some((f) => (ex.families || []).includes(f)))) pref -= 8;
      const boost = WT.progressionBoost(ex, ctx.prefs);
      if (boost) {
        pref += boost.delta;
        reasons.push([20, boost.why]);
      }
      if (eff.reasons.length && Math.abs(eff.delta) >= 0.5) reasons.push([30, eff.reasons[0]]);
    }
    s += pref;
    s += Math.random() * (jitter == null ? 1.2 : jitter);
    return { s, why: reasons.sort((a, b) => b[0] - a[0]).map((r) => r[1]), pref };
  }

  /**
   * Choose an exercise for a slot. Rather than always taking the single top score, it samples among the
   * candidates close to the best (weighted toward the best), so effective choices dominate while workouts
   * still vary from one generation to the next.
   */
  function pickForSlot(slot, ctx, used, chosen, focused, jitter) {
    // A direct-work slot takes only its own movements: it never falls back to the muscle at large (a carry on a shoulder
    // day) or to the whole group (a trap slot to a row, an arm slot to forearms). Nothing suitable → no exercise.
    for (let level = 0; level <= (slot.direct ? 0 : 2); level++) {
      const cands = WT.exercises.filter((ex) => eligible(ex, ctx, used) && slotMatch(ex, slot, level, ctx.settings && ctx.settings.type));
      if (cands.length) {
        const scored = cands.map((ex) => Object.assign({ ex }, scoreExercise(ex, slot, ctx, chosen, focused, jitter))).sort((a, b) => b.s - a.s);
        const best = scored[0].s;
        const pool = scored.filter((x) => x.s >= best - 1.5).slice(0, 4);
        const weights = pool.map((x) => Math.exp((x.s - best) / 0.8));
        let r = Math.random() * weights.reduce((a, x) => a + x, 0);
        let pick = pool[0];
        for (let k = 0; k < pool.length; k++) {
          r -= weights[k];
          if (r <= 0) {
            pick = pool[k];
            break;
          }
        }
        // Same slot, same muscles — but your notes moved the choice: say what was replaced and why.
        if (ctx.prefs && level === 0) {
          const raw = scored.reduce((m, x) => (!m || x.s - x.pref > m.s - m.pref ? x : m), null);
          const avoided = WT.exercises.filter((ex) => !used.has(ex.id) && slotMatch(ex, slot, 0) && effOf(ex, ctx).avoid && WT.hasEquipment(ex, ctx.equipment) && !ctx.excluded.has(ex.id) && !WT.isRestricted(ex, ctx.p));
          const top = raw && raw.ex !== pick.ex && raw.pref < -1 ? raw.ex : avoided.find((ex) => ex.tags.includes('staple') || ctx.lastDone[ex.id]);
          if (top && top !== pick.ex) pick.sub = { from: top.id, to: pick.ex.id, why: effOf(top, ctx).reasons[0] || '' };
        }
        return pick;
      }
    }
    // Nothing else fits? Leave the slot empty rather than bring back what your notes rule out —
    // the plan says why (see the "Only N suitable exercises" note).
    return null;
  }

  /** Prescribe sets / reps / rest for an exercise at an intensity. */
  WT.prescribe = function (ex, intensity) {
    const p = WT.db.profile;
    const tt = WT.trackType(ex);
    if (!ex.intensities.includes(intensity)) intensity = WT.nearestIntensity(ex, intensity);
    const comp = ex.category === 'compound';
    let sets, repMin, repMax, rest, note = '';
    if (tt === 'cardio') return { intensity: 'standard', sets: 1, repMin: ex.repMin, repMax: ex.repMax, rest: 0, note: 'Minutes' };
    if (WT.STAGED[intensity]) {
      // Only reached when canStage(ex) — nearestIntensity() maps unsuitable exercises to regular.
      if (intensity === 'drop')
        return { intensity, sets: 2, stageCount: 3, stageRest: 0, repMin: 8, repMax: 12, rest: comp ? p.rest.heavy : p.rest.regular, note: 'Drop set — lower the weight each stage, little or no rest' };
      return { intensity, sets: 2, stageCount: 3, stageRest: 60, repMin: 6, repMax: 12, rest: comp ? p.rest.heavy : p.rest.regular, note: 'Build-up set — add weight each stage, rest as needed' };
    }
    if (intensity === 'heavy') {
      sets = comp ? 4 : 3;
      if (tt === 'reps') {
        repMin = Math.max(3, ex.repMin - 2);
        repMax = Math.max(repMin + 2, ex.repMin + 1);
        note = 'Strict reps — add load if you exceed the range';
      } else if (tt === 'time') {
        repMin = ex.repMax;
        repMax = Math.round(ex.repMax * 1.3);
      } else {
        repMin = comp ? 5 : 6;
        repMax = 8;
        if (ex.unit === 'sec') {
          repMin = 20;
          repMax = 30;
        }
      }
      rest = comp ? p.rest.heavy : Math.round(p.rest.heavy * 0.8);
      note = note || 'Heavy — leave 1–2 reps in reserve';
    } else if (intensity === 'burnout') {
      sets = 2;
      if (tt === 'time') {
        repMin = ex.repMax;
        repMax = Math.round(ex.repMax * 1.5);
      } else {
        repMin = ex.repMax <= 15 ? 15 : 20;
        repMax = repMin + (repMin === 15 ? 5 : 10);
      }
      rest = p.rest.burnout;
      note = 'Burnout — final set close to failure';
    } else if (intensity === 'regular') {
      sets = 3;
      if (tt === 'weight' && ex.unit !== 'sec' && ex.repMin <= 12) {
        repMin = 8;
        repMax = 12;
      } else {
        repMin = ex.repMin;
        repMax = ex.repMax;
      }
      rest = comp ? p.rest.regular : Math.round((p.rest.regular * 0.75) / 5) * 5;
    } else {
      // standard — the exercise's own recommendation
      sets = ex.sets || 3;
      repMin = ex.repMin;
      repMax = ex.repMax;
      rest = Math.round(((ex.rest || 75) * p.rest.regular) / 90 / 5) * 5;
    }
    return { intensity, sets, repMin, repMax, rest, note };
  };

  function workSeconds(item) {
    const ex = WT.ex(item.exId);
    const tt = ex ? WT.trackType(ex) : 'weight';
    if (tt === 'cardio') return ((item.repMin + item.repMax) / 2) * 60;
    if (tt === 'time' || (ex && ex.unit === 'sec')) return (item.repMin + item.repMax) / 2 + 15;
    const one = Math.min(75, 15 + ((item.repMin + item.repMax) / 2) * 3);
    if (WT.STAGED[item.intensity]) {
      const k = item.stageCount || 3;
      return k * (one - 5) + (k - 1) * ((item.stageRest || 0) + 10); // a staged set runs its stages back to back
    }
    return one + (WT.techExtraSeconds ? WT.techExtraSeconds(item) : 0); // slow reps, pauses, mini-sets
  }
  WT.estimateMinutes = function (items) {
    let sec = 300; // warm-up
    const groups = groupBlocks(items);
    groups.forEach((g) => {
      const sets = Math.max(...g.map((i) => i.sets));
      const round = g.reduce((a, i) => a + workSeconds(i), 0) + (g.length > 1 ? 20 : 0);
      const rest = g[g.length - 1].rest || 0;
      sec += sets * round + Math.max(0, sets - 1) * rest + 60; // + setup / transition
    });
    return Math.round(sec / 60);
  };
  function groupBlocks(items) {
    const out = [];
    items.forEach((i) => {
      const last = out[out.length - 1];
      if (i.superset && last && last[0].superset === i.superset) last.push(i);
      else out.push([i]);
    });
    return out;
  }
  WT.groupBlocks = groupBlocks;

  const ANTAGONIST = { chest: ['back'], back: ['chest', 'shoulders'], shoulders: ['back', 'legs'], legs: ['shoulders', 'chest', 'back', 'arms'], core: ['arms', 'shoulders', 'chest', 'back', 'legs'] };
  function pairScore(a, b) {
    const ea = WT.ex(a.exId), eb = WT.ex(b.exId);
    if (!ea || !eb || ea.primary === eb.primary) return -1;
    if (ea.equipment.includes('lat') && eb.equipment.includes('lat')) return -1;
    if (ea.equipment.includes('row') && eb.equipment.includes('row')) return -1;
    const ga = WT.MUSCLES[ea.primary].group, gb = WT.MUSCLES[eb.primary].group;
    const pa = ea.primary, pb = eb.primary;
    if ((pa === 'biceps' && pb === 'triceps') || (pa === 'triceps' && pb === 'biceps')) return 5;
    if ((pa === 'quads' && pb === 'hamstrings') || (pa === 'hamstrings' && pb === 'quads')) return 4;
    if ((ga === 'chest' && gb === 'back') || (ga === 'back' && gb === 'chest')) return 4;
    if (ea.secondary.includes(pb) || eb.secondary.includes(pa)) return 0.5;
    if (ga !== gb && (ANTAGONIST[ga] || []).includes(gb)) return 3;
    if (ga !== gb) return 2;
    return 0.8; // same group, different muscle (e.g. side delt + rear delt)
  }

  /** Order exercises sensibly and (optionally) form supersets. Mutates items' superset field. */
  WT.arrange = function (items, supersets, type) {
    const rank = (i) => {
      const ex = WT.ex(i.exId);
      if (!ex) return 5;
      if (type === 'cardio') return ex.pattern === 'run' || ex.pattern === 'steady' ? 0 : 2;
      if (i.slot && i.slot.cardio) return 5; // conditioning finisher closes a strength session
      if (i.intensity === 'heavy') return ex.category === 'compound' ? 0 : 0.5;
      if (i.intensity === 'burnout' || i.intensity === 'drop') return 4;
      if (i.intensity === 'buildup') return ex.category === 'compound' ? 0.75 : 1.5;
      if (WT.region(ex) === 'core' && type !== 'core') return 3;
      return ex.category === 'compound' ? 1 : 2;
    };
    items.forEach((i) => {
      if (i.ownRest != null) i.rest = i.ownRest;
      delete i.ownRest;
      i.superset = null;
    });
    const sorted = items.map((it, idx) => ({ it, idx })).sort((a, b) => rank(a.it) - rank(b.it) || a.idx - b.idx).map((x) => x.it);
    let blocks = sorted.map((i) => [i]);
    if (supersets && type !== 'cardio') {
      const pool = sorted.filter((i) => i.intensity !== 'heavy' && !WT.STAGED[i.intensity] && WT.trackType(WT.ex(i.exId) || {}) !== 'cardio' && !(i.slot && i.slot.cardio && type !== 'cardio') && !(i.slot && i.slot.solo));
      const paired = new Set();
      const pairs = [];
      pool.forEach((a, ai) => {
        if (paired.has(a.uid)) return;
        let best = null;
        pool.forEach((b, bi) => {
          if (bi <= ai || paired.has(b.uid)) return;
          if ((a.intensity === 'burnout') !== (b.intensity === 'burnout')) return;
          const sc = pairScore(a, b) - Math.abs(ai - bi) * 0.15;
          if (sc > 0 && (!best || sc > best.sc)) best = { b, sc };
        });
        if (best) {
          paired.add(a.uid);
          paired.add(best.b.uid);
          pairs.push([a, best.b]);
        }
      });
      blocks = [];
      sorted.forEach((i) => {
        if (!paired.has(i.uid)) blocks.push([i]);
        else {
          const pr = pairs.find((p) => p[0] === i);
          if (pr) blocks.push(pr);
        }
      });
      blocks.sort((a, b) => Math.min(...a.map(rank)) - Math.min(...b.map(rank)));
    }
    // Avoid back-to-back singles hitting the same primary muscle
    for (let k = 1; k < blocks.length - 1; k++) {
      const prev = WT.ex(blocks[k - 1][blocks[k - 1].length - 1].exId);
      const cur = WT.ex(blocks[k][0].exId);
      const nxt = WT.ex(blocks[k + 1][0].exId);
      if (prev && cur && nxt && prev.primary === cur.primary && nxt.primary !== cur.primary && rank(blocks[k][0]) === rank(blocks[k + 1][0]))
        [blocks[k], blocks[k + 1]] = [blocks[k + 1], blocks[k]];
    }
    let letter = 0;
    const out = [];
    const ssRest = WT.db.profile.rest.superset;
    blocks.forEach((b) => {
      if (b.length > 1) {
        const L = String.fromCharCode(65 + letter++);
        b.forEach((i, j) => {
          i.superset = L;
          if (j === b.length - 1) {
            i.ownRest = i.rest;
            i.rest = Math.max(i.rest, ssRest);
          }
        });
      }
      out.push(...b);
    });
    return WT.matchSupersetSets(out);
  };

  /** The item plus its superset partners: set counts change together so a superset never has unequal sets. */
  const blockOf = (items, it) => (it.superset ? items.filter((x) => x.superset === it.superset) : [it]);
  const minSets = (i) => (i.intensity === 'heavy' ? 3 : 2);
  const notCardio = (i) => WT.trackType(WT.ex(i.exId) || {}) !== 'cardio';
  /**
   * Cardio sessions: the main piece (run, ride, row…) takes the time the other pieces leave, between 10 minutes
   * and its usual maximum; supporting pieces are dropped from the end while the session would run long.
   */
  function fitCardio(items, duration) {
    if (!duration) return;
    const isMain = (i) => WT.trackType(WT.ex(i.exId) || {}) === 'cardio';
    const main = items.find(isMain);
    if (!main) return;
    const span = Math.max(0, main.repMax - main.repMin);
    const fit = () => {
      const others = WT.estimateMinutes(items.filter((i) => i !== main)) - 5; // the warm-up is counted once
      const room = +duration - 5 - Math.max(0, others) - 1;
      const lo = WT.clamp(Math.round(room - span / 2), 10, main.repMin);
      main.repMin = lo;
      main.repMax = Math.max(lo, Math.min(main.repMax, lo + span));
    };
    fit();
    let guard = 0;
    while (WT.estimateMinutes(items) > +duration + 3 && items.length > (+duration <= 20 ? 1 : 2) && guard++ < 6) {
      const k = items.map((i, x) => [i, x]).reverse().find(([i]) => !isMain(i));
      if (!k) break;
      items.splice(k[1], 1);
      fit();
    }
  }
  function fitDuration(items, duration, noGrow, maxSets) {
    if (!duration) return;
    let est = WT.estimateMinutes(items);
    // Too long: trim sets from the end (burnouts/isolations first), never below 2 — a superset loses a round
    let guard = 0;
    while (est > duration + 3 && guard++ < 30) {
      const cand = items
        .slice()
        .reverse()
        .find((i) => notCardio(i) && blockOf(items, i).every((x) => x.sets > minSets(x)));
      if (!cand) break;
      blockOf(items, cand).forEach((x) => x.sets--);
      est = WT.estimateMinutes(items);
    }
    // Too short: add a set to compounds (max 4) — to every member when it's in a superset
    guard = 0;
    const total = () => items.filter(notCardio).reduce((a, i) => a + i.sets, 0);
    while (!noGrow && est < duration - 10 && !(maxSets && total() >= maxSets) && guard++ < 20) {
      const cand = items.find((i) => {
        const ex = WT.ex(i.exId);
        return ex && ex.category === 'compound' && notCardio(i) && blockOf(items, i).every((x) => x.sets < 4 && !x.capped && !WT.STAGED[x.intensity]);
      });
      if (!cand) break;
      blockOf(items, cand).forEach((x) => x.sets++);
      est = WT.estimateMinutes(items);
    }
  }

  const listJoin = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  WT.listJoin = listJoin;
  /** How much a slot's muscles still need this week: 1 = nothing done yet, 0 = at target, < 0 = past it. */
  function slotNeed(muscles, ctx) {
    const vals = muscles.map((m) => {
      const t = WT.weeklyTarget(m);
      return t ? WT.clamp((t - (ctx.weekly[m] || 0)) / t, -0.5, 1) : 0;
    });
    return vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : 0;
  }
  const FAMILY = { chest: 'push', 'front-delts': 'push', 'side-delts': 'push', triceps: 'push', lats: 'pull', 'upper-back': 'pull', 'rear-delts': 'pull', biceps: 'pull', traps: 'pull', quads: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs', adductors: 'legs' };
  const MAIN_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core'];
  /**
   * Week-level picture used for workout selection and explanations: which groups are behind (`due`),
   * already covered (`covered`), still recovering (`recovering`), and what the last session emphasized.
   */
  WT.trainingAnalysis = function (ctx) {
    ctx = ctx || { weekly: WT.muscleLoad(24 * 7), fatigue: WT.muscleLoad(48) };
    const groups = {};
    MAIN_GROUPS.forEach((g) => (groups[g] = { done: 0, target: 0, fatigue: 0 }));
    Object.keys(WT.MUSCLES).forEach((m) => {
      const g = WT.MUSCLES[m].group;
      if (!groups[g]) return;
      groups[g].done += ctx.weekly[m] || 0;
      groups[g].target += WT.weeklyTarget(m);
      groups[g].fatigue = Math.max(groups[g].fatigue, ctx.fatigue[m] || 0);
    });
    const ratio = (g) => (groups[g].target ? groups[g].done / groups[g].target : 1);
    const due = MAIN_GROUPS.filter((g) => ratio(g) < 0.5 && groups[g].fatigue < 8).sort((a, b) => ratio(a) - ratio(b));
    const covered = MAIN_GROUPS.filter((g) => ratio(g) >= 1);
    const recovering = MAIN_GROUPS.filter((g) => groups[g].fatigue >= 8).sort((a, b) => groups[b].fatigue - groups[a].fatigue);
    // Emphasis of the most recent strength session (within 4 days): push / pull / legs if one took ≥ 55% of the sets
    let lastEmphasis = null;
    const last = WT.sessions().filter((x) => x.type !== 'cardio').slice(-1)[0];
    if (last && Date.now() - new Date(last.endedAt || last.startedAt) < 4 * 864e5) {
      const fam = { push: 0, pull: 0, legs: 0 };
      let tot = 0;
      last.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        const n = e.skipped ? 0 : (e.sets || []).filter((x) => x.done).length;
        if (!ex || !n) return;
        tot += n;
        if (FAMILY[ex.primary]) fam[FAMILY[ex.primary]] += n;
      });
      const top = Object.entries(fam).sort((a, b) => b[1] - a[1])[0];
      if (tot >= 6 && top[1] / tot >= 0.55) lastEmphasis = top[0];
    }
    return { groups, due, covered, recovering, lastEmphasis, familyOf: (m) => FAMILY[m] || null };
  };

  /* ───────── Adaptive learning (all on-device) ─────────
   * Signals: exercises skipped in finished workouts, exercises removed or swapped out of a plan before
   * starting (WT.recordDrop), workout types picked instead of the suggestion, actual vs planned duration and
   * how much of each plan was completed. Every signal needs repetition — one skipped exercise or one odd
   * session changes nothing.
   */
  WT.recordDrop = function (exId) {
    if (!exId || !WT.db.learn) return;
    const d = WT.db.learn.dropped;
    d[exId] = (d[exId] || []).concat(new Date().toISOString()).slice(-10);
  };
  let adaptCache = null;
  WT.adaptStats = function () {
    const h = WT.db.history;
    const key = h.length + ':' + (h.length ? h[h.length - 1].id + (h[h.length - 1].endedAt || '') : '') + ':' + JSON.stringify((WT.db.learn || {}).dropped || {}).length;
    if (adaptCache && adaptCache.key === key && adaptCache.db === WT.db) return adaptCache.v;
    const now = Date.now();
    const W = 60 * 864e5;
    const ex = {};
    const get = (id) => (ex[id] = ex[id] || { seen: 0, skipped: 0, dropped: 0, completed: 0, penalty: 0 });
    const ss = WT.sessions();
    ss.filter((s) => now - new Date(s.startedAt) < W).forEach((s) =>
      s.exercises.forEach((e) => {
        const r = get(e.exId);
        r.seen++;
        const done = (e.sets || []).filter((x) => x.done).length;
        if (e.skipped || !done) r.skipped++;
        else if (done >= (e.targetSets || done)) r.completed++;
      })
    );
    Object.entries(((WT.db.learn || {}).dropped) || {}).forEach(([id, list]) => {
      const n = (list || []).filter((t) => now - new Date(t) < W).length;
      if (n) get(id).dropped += n;
    });
    Object.values(ex).forEach((r) => {
      const misses = r.skipped + r.dropped;
      // At least two misses before anything changes, scaled by how often it's missed when offered
      if (misses >= 2) r.penalty = WT.round(Math.min(4, (misses / (r.seen + r.dropped)) * 4 + (misses - 2) * 0.25), 2);
    });
    // Workout types chosen over the suggestion (last 8 sessions that recorded a suggestion)
    const withSug = ss.filter((s) => s.meta && s.meta.suggested && s.type !== 'cardio').slice(-8);
    const overrides = {};
    withSug.forEach((s) => s.type !== s.meta.suggested && (overrides[s.type] = (overrides[s.type] || 0) + 1));
    const pref = Object.entries(overrides).sort((a, b) => b[1] - a[1])[0];
    const preferredType = pref && pref[1] >= 3 && pref[1] / withSug.length >= 0.4 ? pref[0] : null;
    // Duration and completion of recent strength sessions
    const recent = ss.filter((s) => s.type !== 'cardio' && s.durationSec > 0 && !(s.meta && s.meta.source === 'run')).slice(-6);
    const med = (a) => (a.length ? a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] : null);
    const actualMin = recent.length >= 4 ? med(recent.map((s) => s.durationSec / 60)) : null;
    const planned = recent.filter((s) => s.meta && s.meta.plannedSets > 0);
    const completion = planned.length >= 3 ? planned.reduce((a, s) => a + Math.min(1, ((s.totals && s.totals.sets) || 0) / s.meta.plannedSets), 0) / planned.length : null;
    const v = { ex, preferredType, overrides, actualMin, completion, samples: recent.length };
    adaptCache = { key, db: WT.db, v };
    return v;
  };
  /** Suggested session length from what you actually complete; null when there's no consistent signal. */
  WT.suggestedDuration = function () {
    const p = WT.db.profile;
    if (p.adaptive === false) return null;
    const a = WT.adaptStats();
    const def = +p.defaultDuration || 60;
    let est = null;
    if (a.actualMin != null && a.actualMin < def * 0.8) est = a.actualMin;
    if (a.completion != null && a.completion < 0.75) est = Math.min(est || def, def * Math.max(0.6, a.completion + 0.1));
    if (est == null) return null;
    const opts = [30, 45, 60, 75, 90];
    const pick = opts.reduce((b, o) => (Math.abs(o - est) < Math.abs(b - est) ? o : b), opts[0]);
    return pick < def ? pick : null;
  };

  /* ───────── How many exercises: a volume budget, not a target count ─────────
   * A session gets a budget of hard sets (by type, scaled to the time available, experience and the session's
   * demand), and slots are taken in rank order until the session is complete and the budget is spent:
   *   1. essentials (the main lifts of the type),
   *   2. coverage — every area the type promises (upper body: chest, back, shoulders, biceps, triceps; lower
   *      body: quads, hamstrings, glutes, calves…) gets its best-ranked slot,
   *   3. the remaining slots by rank while they still fit the budget and add something: a slot whose areas
   *      already have plenty of sets in this session is skipped rather than stacked.
   * So four substantial exercises can be the whole plan, and eight only happen when the type, time and budget
   * call for them. A fixed count is still available (Settings / Generate → Exercises).
   */
  const SESSION_SETS = { full: [16, 22], upper: [17, 23], lower: [15, 21], push: [15, 20], pull: [15, 20], legs: [15, 21], arms: [14, 19], custom: [14, 20], core: [10, 14] };
  const COVER = {
    full: ['legs', 'chest', 'back'],
    upper: ['chest', 'back', 'shoulders', 'biceps', 'triceps'],
    lower: ['quads', 'hamstrings', 'glutes', 'calves'],
    push: ['chest', 'shoulders', 'triceps'],
    pull: ['back', 'biceps'],
    legs: ['quads', 'glutes', 'hamstrings'],
    arms: ['biceps', 'triceps'],
  };
  // Biceps and triceps count as their own areas (an upper-body day needs both); so do the traps, which rows and
  // pulldowns barely train — a shrug is not "more back" on top of them. Everything else by group.
  const areaOf = (m) => (['biceps', 'triceps', 'forearms', 'traps', 'quads', 'hamstrings', 'glutes', 'calves', 'adductors'].includes(m) ? m : (WT.MUSCLES[m] || {}).group || m);
  const covers = (slot, key) => slot.m.some((m) => m === key || (WT.MUSCLES[m] || {}).group === key);
  /** Typical working sets a slot turns into once prescribed (heavy compounds 4, most work 3, finishers 2–3). */
  const slotSets = (slot) => (slot.cardio ? 1 : slot.heavy ? 3.6 : slot.core || slot.m.every((m) => ['calves', 'forearms', 'adductors'].includes(m)) ? 2.7 : 3);
  /** Hard-set budget for one session; also used by tests and the plan summary. */
  WT.sessionBudget = function (settings, rnd) {
    const type = settings.type;
    const r = SESSION_SETS[type] || (type === 'cardio' ? null : [12, 17]);
    if (!r) return null;
    let b = r[0] + (rnd || Math.random)() * (r[1] - r[0]);
    const exp = WT.db.profile.experience;
    if (exp === 'beginner') b *= 0.85;
    else if (exp === 'advanced') b *= 1.08;
    if (settings.load === 'light') b *= 0.75;
    else if (settings.load === 'hard') b *= 1.12;
    // What the time allows: about 2.7 min per set with normal rest, ~2.2 when supersets share rest.
    // Longer sessions earn a little more volume (at most 6 sets more at 90+ minutes) — not lighter ones
    if (settings.duration > 45 && settings.load !== 'light') b = Math.min(b + Math.min(6, (settings.duration - 45) / 7), Math.max(b, r[1] + 2));
    if (settings.duration) b = Math.min(b, Math.max(settings.duration <= 25 ? 6 : 8, (settings.duration - 7) / (settings.supersets ? 2.2 : 2.7)));
    return b;
  };
  function planSlots(tmpl, settings, ctx) {
    const type = settings.type;
    const rnd = Math.random;
    // Small random spread on optional slots so the same week doesn't always produce the same session shape
    const ranked = tmpl.map((s) => Object.assign({}, s, { rank: s.essential ? s.rank : s.rank + (rnd() - 0.5) * 1.5 })).sort((a, b) => b.rank - a.rank);
    if (type === 'cardio') {
      const d = +settings.duration || 45;
      const n = (d <= 30 ? 3 : d <= 60 ? 4 : 5) + (rnd() < 0.35 && d >= 45 ? 1 : 0);
      return ranked.slice(0, Math.min(6, n));
    }
    // A conditioning finisher (body-composition layer) never takes resistance volume: it is only kept when
    // the session has time to spare (see WT.generate)
    const budget = WT.sessionBudget(settings, rnd);
    const focused = isFocused(type);
    const maxN = focused ? 7 : 8;
    // Fixed intensity counts (heavy / burnout / drop / build-up) need that many exercises plus a regular one
    const fixedSpecial = settings.intensityMode === 'manual' ? ['heavy', 'burnout', 'drop', 'buildup'].reduce((a, k) => a + (+settings[k] || 0), 0) : 0;
    // Four exercises make a complete session; at 25 minutes or less three substantial ones fit the time
    const short = settings.duration && +settings.duration <= 25;
    const minN = Math.min(maxN, Math.max(type === 'core' || short ? 3 : 4, fixedSpecial ? fixedSpecial + 2 : 0));
    // Per-area ceiling inside one session: a multi-area day spreads its sets; a single-area day is meant to stack.
    const areaCap = focused || type === 'custom' ? Infinity : ['push', 'pull', 'legs', 'lower'].includes(type) ? 10 : 7.5;
    const picked = [];
    const area = {};
    let sets = 0;
    const live = (s) => s.rank > -5; // ranked far down = every muscle avoided
    const add = (s) => {
      picked.push(s);
      const est = slotSets(s);
      sets += est;
      const keys = [...new Set(s.m.map(areaOf))];
      keys.forEach((k) => (area[k] = (area[k] || 0) + est / keys.length));
    };
    const crowded = (s) => {
      const keys = [...new Set(s.m.map(areaOf))].filter((k) => k !== 'cardio');
      return keys.length > 0 && keys.every((k) => (area[k] || 0) + slotSets(s) / keys.length > areaCap);
    };
    ranked.filter((s) => s.essential).forEach(add);
    (COVER[type] || []).forEach((key) => {
      if (picked.some((s) => covers(s, key))) return;
      // An area whose main lift stepped aside (recovering, or already at its weekly target) isn't forced back in
      if (tmpl.some((x) => x.aside && covers(x, key))) return;
      const muscles = Object.keys(WT.MUSCLES).filter((m) => m === key || WT.MUSCLES[m].group === key);
      if (muscles.length && muscles.every((m) => ctx.avoid.has(m))) return;
      const s = ranked.find((x) => !picked.includes(x) && covers(x, key) && live(x));
      // Coverage outranks the budget by a little; on a short or lighter session the compounds cover the rest
      if (s && picked.length < maxN && (picked.length < minN || sets + slotSets(s) <= budget + 3)) add(s);
    });
    // Direct work that is due (see WT.generate) counts as coverage: in after the main lifts, before optional extras,
    // under the same budget rule — so it never pushes out a compound, and a very short session can still skip it.
    ranked
      .filter((s) => s.due && !picked.includes(s) && live(s))
      .forEach((s) => picked.length < maxN && (picked.length < minN || sets + slotSets(s) <= budget + 3) && add(s));
    // One overdue muscle (a week without direct work) still gets in as a 2-set exercise — the one waiting longest, so
    // biceps, triceps and traps take turns in short sessions; the others wait for the next session.
    const dur = +settings.duration;
    const late = ranked
      .filter((s) => s.overdue && !picked.includes(s) && live(s) && (dur < 45 ? s.due : dur === 45 && s.direct === 'traps'))
      .sort((a, b) => b.overdueDays - a.overdueDays)[0];
    // Only where the time is short: longer sessions already fit due work within their budget, and their spare time
    // belongs to what the session is for (e.g. a conditioning finisher). At exactly 45 minutes only the traps qualify:
    // that budget fits the arm slots of an upper day but never its trap slot, so upper / lower would otherwise go
    // without direct trap work for good. It comes after the main lifts (never instead of one), as 2 straight sets,
    // and WT.generate drops it again if the session would then run over or a compound would lose a set to fit it.
    if (late && picked.length < maxN && sets + 2 <= budget + 6) add(Object.assign(late, { short: true, solo: dur >= 45 || undefined }));
    for (const s of ranked) {
      if (picked.length >= maxN) break;
      if (picked.includes(s) || !live(s)) continue;
      const est = slotSets(s);
      const fits = sets + est <= budget + 1.5;
      // Once the session is complete, optional work for still-recovering muscles is left out rather than added
      if (picked.length >= minN && (!fits || crowded(s) || s.rank < 1 || (s.hot && !focused))) continue;
      add(s);
    }
    return picked;
  }

  /**
   * Generate a workout.
   * settings: see WT.defaultSettings. keep: optional array of locked items to preserve.
   */
  WT.generate = function (settings, keep) {
    settings = Object.assign(WT.defaultSettings(settings && settings.type), settings || {});
    // Session demand "Random": drawn afresh on every generation (so Regenerate can land on another one). The drawn
    // value replaces settings.load, so everything downstream (set budget, heavy / burnout odds, techniques, time
    // fitting) treats it exactly like the manual choice; loadChoice remembers that it was random.
    settings.loadChoice = settings.load === 'random' ? 'random' : null;
    if (settings.loadChoice) settings.load = WT.LOADS[Math.floor((settings.rnd || Math.random)() * WT.LOADS.length) % WT.LOADS.length];
    const type = settings.type;
    const ctx = buildContext(settings);
    const countMode = settings.autoCount ? 'duration' : settings.countMode === 'fixed' ? 'fixed' : 'auto';
    let n = countMode === 'duration' ? WT.clamp(Math.round((settings.duration - 5) / (settings.supersets ? 7.5 : 9)), 3, 10) : WT.clamp(+settings.count || 6, 1, 12);
    if (type === 'cardio') n = Math.min(n, 6);
    const focused = isFocused(type);
    const notes = [];

    const analysis = WT.trainingAnalysis(ctx);
    const balance = type === 'full' && ctx.hasHistory; // full body: balance across the week, not every muscle every time
    // Rank slots: essentials first, then weight + priority bonus + weekly need − fatigue penalty
    // Body-composition layer (js/health.js). Muscle balance across the week is handled above by
    // trainingAnalysis / slotNeed, so this layer only adds what body trends call for.
    const adj = ctx.bodyPlan ? ctx.bodyPlan.adjust : null;
    const applied = [];
    const base = templateFor(type, settings.targets);
    // Direct work for muscles that compounds mostly train indirectly (traps, and arms on full-body days)
    const direct = WT.directWork(ctx.now);
    let armFirst = null;
    if (type === 'full') {
      armFirst = WT.armRotation(direct, settings.rnd, ctx.now);
      // The arm whose turn it is must have something you can do (bodyweight-only: no curl without a bar)
      const doable = (m) => WT.exercises.some((ex) => ex.primary === m && ARM_P[m].includes(ex.pattern) && eligible(ex, ctx));
      const other = armFirst === 'biceps' ? 'triceps' : 'biceps';
      if (!doable(armFirst) && doable(other)) armFirst = other;
      const armOf = { 1: armFirst, 2: armFirst === 'biceps' ? 'triceps' : 'biceps' };
      base.forEach((s, i) => {
        if (!s.arm) return;
        const m = armOf[s.arm];
        base[i] = Object.assign({}, s, { label: WT.muscleName(m), m: [m], p: ARM_P[m], direct: m });
        // Due when the last full-body session trained no arm directly and this arm is short of direct work: arms
        // then appear at least every other full-body day, alternating biceps and triceps.
        const rested = !direct[m].last || ctx.now - direct[m].last >= DIRECT_REST_H * 3600e3;
        if (s.arm === 1 && rested && direct.lastFullArms !== true && direct[m].sets < DIRECT_MIN[m]) base[i].due = true;
        // The optional second arm slot steps back for an arm trained directly in the last ~2 days
        if (!rested) base[i].weight -= 3;
      });
    }
    // A direct-work slot with nothing you can do for it (no shrug without weights) is left out before planning
    for (let i = base.length - 1; i >= 0; i--) if (base[i].direct && !WT.exercises.some((ex) => eligible(ex, ctx) && slotMatch(ex, base[i], 0, type))) base.splice(i, 1);
    // Traps: short of direct work this week → the trap slot ranks higher. It becomes due (like a coverage area) on
    // pull, back and shoulder days, where it belongs, and on any other day once nothing has trained the traps
    // directly for 3 days — about two trap exercises a week, at least two days apart, never one in every session.
    base.forEach((s, i) => {
      if (s.direct !== 'traps') return;
      const d = direct.traps;
      const days = d.last ? (ctx.now - d.last) / 864e5 : Infinity;
      if (d.sets < DIRECT_MIN.traps && days >= DIRECT_REST_H / 24) {
        const due = ctx.hasHistory && (['pull', 'back', 'shoulders'].includes(type) || days >= 3);
        // (Shoulder and back days already rank their trap slot by position; the extra weight is for multi-area days.)
        base[i] = Object.assign({}, s, { weight: s.weight + (focused ? 0 : 2.5), due: due || undefined });
      } else if (d.sets >= DIRECT_MIN.traps && !focused) base[i] = Object.assign({}, s, { weight: s.weight - 1.5 });
    });
    // Overdue: no direct work for a week. Due, and allowed past a full set budget as one 2-set exercise in sessions
    // up to 45 minutes (see planSlots) — the weekly safety net for short sessions, not extra volume on long ones.
    // Only the muscle waiting longest is due, so a history with no direct work at all adds one exercise, not three .
    // (All overdue slots are flagged: a 45-minute session may squeeze in overdue traps even when an arm waited longer.)
    if (ctx.hasHistory) {
      let late = -1, lateDays = 0;
      base.forEach((s, i) => {
        const d = s.direct && direct[s.direct];
        const days = d ? (d.last ? (ctx.now - d.last) / 864e5 : 99) : 0;
        if (days < DIRECT_OVERDUE_DAYS) return;
        base[i] = Object.assign({}, s, { overdue: true, overdueDays: days });
        if (days > lateDays) (late = i), (lateDays = days);
      });
      if (late >= 0) base[late].due = true;
    }
    // A sustained rise in weight and body fat adds ONE conditioning finisher to session types where it fits
    // (full body, legs). It replaces the lowest-ranked optional slot — never adds a workout.
    if (adj && adj.conditioning && (type === 'full' || type === 'legs' || type === 'lower') && (countMode === 'auto' || n >= 4))
      base.push(W(S('Conditioning finisher', ['cardio'], ['conditioning', 'plyo'], { cardio: true }), 12));
    const tmpl = base.map((s, i) => {
      let w = s.weight;
      let essential = s.essential;
      const need = slotNeed(s.m, ctx);
      const fat = Math.max(...s.m.map((m) => ctx.fatigue[m] || 0));
      // Days since any of this slot's muscles was last a main target (Infinity if never)
      const since = Math.min(...s.m.map((m) => (ctx.muscleLast[m] ? (ctx.now - ctx.muscleLast[m]) / 864e5 : Infinity)));
      // A full-body essential (squat / press / pull) can step aside while its muscles are still recovering, or
      // when they already have the week's volume AND were trained in the last 3 days. Once recovered it comes
      // back — a big session must not keep a muscle out of full-body plans for the rest of the week.
      let aside = false;
      if (balance && essential && (fat >= 8 || (need <= 0 && since < 3))) {
        essential = false;
        aside = true;
        w -= 3;
      }
      // Due direct work steps back while its muscle is still recovering
      const due = !!s.due && fat < 8;
      if (due) w += 3;
      if (!essential) {
        if (s.m.some((m) => ctx.prioritize.has(m))) w += 1.5;
        if (ctx.hasHistory) w += need * 3;
        // Rotation: muscles that haven't been a main target for a while come around, even when every area is behind
        if (balance && since >= 6) w += since >= 10 ? 3.5 : 2;
        if (fat >= 8 && !focused) w -= 2.5;
        if (balance && analysis.lastEmphasis && s.m.every((m) => analysis.familyOf(m) === analysis.lastEmphasis)) w -= 1.5;
        if (s.m.every((m) => ctx.avoid.has(m))) w -= 20;
      }
      return Object.assign({}, s, { essential, aside, due, hot: fat >= 8, rank: essential ? 100 - i : w, order: i });
    });
    let slots;
    if (countMode === 'auto') {
      slots = planSlots(tmpl, settings, ctx);
      // A locked exercise keeps its slot even if this plan would have left that slot out
      (keep || []).forEach((k) => {
        const t = k.tmplOrder != null ? tmpl.find((x) => x.order === k.tmplOrder) : null;
        if (t && !slots.some((x) => x.order === t.order)) slots.push(t);
      });
      n = slots.length;
    } else slots = tmpl.slice().sort((a, b) => b.rank - a.rank).slice(0, n);
    // Pad if more exercises requested than template slots (fixed count only)
    let pad = 0;
    while (countMode !== 'auto' && slots.length < n && pad < 20) {
      const base = tmpl[pad % tmpl.length];
      slots.push(Object.assign({}, base, { label: base.label + ' (extra)', p: null, essential: false, order: 100 + pad }));
      pad++;
    }
    slots.sort((a, b) => a.order - b.order);

    // Short explanations of the session as a whole
    if (ctx.hasHistory) {
      const inPlan = (g) => slots.some((sl) => sl.m.some((m) => (WT.MUSCLES[m] || {}).group === g));
      const due = analysis.due.filter(inPlan).slice(0, 2);
      if (due.length) notes.push(`${listJoin(due.map((g) => WT.GROUPS[g]))} ${due.length > 1 ? 'are' : 'is'} due for more weekly volume.`);
      if (analysis.recovering.length) notes.push(`Your ${listJoin(analysis.recovering.slice(0, 2).map((g) => WT.GROUPS[g].toLowerCase()))} may benefit from more recovery.`);
      if (balance && analysis.lastEmphasis) notes.push(`Your last session emphasized ${analysis.lastEmphasis === 'legs' ? 'legs' : analysis.lastEmphasis + 'ing movements'}, so this one leans elsewhere.`);
      const covered = analysis.covered.filter((g) => !inPlan(g)).slice(0, 2);
      if (balance && covered.length) notes.push(`${listJoin(covered.map((g) => WT.GROUPS[g]))} already ${covered.length > 1 ? 'have' : 'has'} enough work this week.`);
    }

    // Intensity plan
    const randomMode = settings.intensityMode !== 'manual';
    const plan = randomMode ? null : { heavy: +settings.heavy || 0, burnout: +settings.burnout || 0, drop: +settings.drop || 0, buildup: +settings.buildup || 0 };

    // Fill slots
    const used = new Set();
    const chosen = [];
    ctx.chosen = chosen;
    const items = [];
    const keepBySlot = {};
    const keepByOrder = {};
    let redundant = 0;
    (keep || []).forEach((k) => {
      if (k.tmplOrder != null) keepByOrder[k.tmplOrder] = k;
      else if (k.slotIndex != null) keepBySlot[k.slotIndex] = k;
      used.add(k.exId);
    });
    slots.forEach((slot, idx) => {
      const kept = keepByOrder[slot.order] || (countMode !== 'auto' ? keepBySlot[idx] : null);
      if (kept && WT.ex(kept.exId)) {
        chosen.push(WT.ex(kept.exId));
        items.push(Object.assign({}, kept, { slot: stripSlot(slot), slotIndex: idx, tmplOrder: slot.order }));
        return;
      }
      // One direct trap exercise per multi-area session: a carry or upright row already in the plan fills the trap
      // slot. (A shoulder or back day may pair an upright row with a shrug.) Not a shortfall, so not counted as one.
      if (slot.direct === 'traps' && !focused && chosen.some((c) => WT.trainsDirectly(c, 'traps'))) return void redundant++;
      const pick = pickForSlot(slot, ctx, used, chosen, focused);
      if (!pick) return;
      if (pick.sub && WT.ex(pick.sub.from)) ctx.adjustments.push(`${WT.ex(pick.sub.from).name} → ${pick.ex.name}${pick.sub.why ? ' · ' + pick.sub.why : ''}`);
      used.add(pick.ex.id);
      chosen.push(pick.ex);
      const pe = effOf(pick.ex, ctx);
      const trialPick = !!(pe && pe.trial && !ctx.trialUsed);
      if (trialPick) ctx.trialUsed = true;
      items.push({ uid: WT.uid(), exId: pick.ex.id, slot: stripSlot(slot), slotIndex: idx, tmplOrder: slot.order < 100 ? slot.order : null, why: pick.why.slice(0, 2), locked: false, trialPick });
    });
    // Locked items whose slot no longer exists → append
    (keep || []).forEach((k) => {
      if (!items.find((i) => i.uid === k.uid) && WT.ex(k.exId)) items.push(Object.assign({}, k));
    });

    if (randomMode) WT.randomizeIntensities(items, ctx);
    else assignIntensities(items, plan);
    // The adaptive conditioning finisher is always a short, standard-intensity piece — never "heavy".
    items.forEach((i) => i.slot && i.slot.cardio && type !== 'cardio' && !i.locked && (i.intensity = 'standard'));
    items.forEach((i) => {
      if (i.locked && i.sets) return;
      Object.assign(i, WT.prescribe(WT.ex(i.exId), i.intensity));
      if (i.slot && i.slot.short && i.sets > 2) i.sets = 2; // overdue direct work squeezed into a full session
    });
    // Variations and volume, shaped by history and notes
    items.forEach((i) => {
      const ex = WT.ex(i.exId);
      if (!(i.locked && i.variation !== undefined) && WT.pickVariation) {
        const v = WT.pickVariation(ex, ctx.prefs, ctx.equipment, { trial: i.trialPick });
        i.variation = v.id || null;
        if (v.trial) {
          i.trial = v.trial;
          i.why = [v.why].concat(i.why || []).slice(0, 2);
          ctx.adjustments.push(`${ex.name} · ${WT.modOf(ex, v.id).name.toLowerCase()}: a trial for your ${WT.JOINT_NAMES[v.trial.joint]} — after your sets you’ll be asked how it felt`);
        } else if (v.id && v.why) {
          i.why = [v.why].concat(i.why || []).slice(0, 2);
          if (/notes/.test(v.why)) ctx.adjustments.push(`${ex.name}: ${WT.modOf(ex, v.id).name.toLowerCase()} (${v.why.replace(/^.*?— /, '').replace(/ \(from your notes\)/, '')})`);
        }
      }
      delete i.trialPick;
      const eff = effOf(ex, ctx);
      if (eff && eff.cap && !i.locked && i.sets > 2 && WT.trackType(ex) !== 'cardio') {
        i.sets--;
        i.capped = true;
        ctx.adjustments.push(`${ex.name}: one set fewer · ${eff.reasons[0] || 'from your notes'}`);
      }
    });
    let arranged = WT.arrange(items, settings.supersets, type);
    const vf = adj && adj.volumeFactor < 1 ? adj.volumeFactor : 1;
    if (type === 'cardio') fitCardio(arranged, settings.duration);
    // Advanced techniques (js/techniques.js): sparing, suitability-based. Assigned before the finisher check and
    // before time fitting, so both see the extra time slower reps and mini-sets take.
    if (WT.assignTechniques) WT.assignTechniques(arranged, ctx, settings.rnd, { duration: settings.duration, load: settings.load, type });
    // The conditioning finisher is extra work, never a replacement for resistance sets: when the session
    // already fills the time, it is left out instead of trimming lifting sets to make room for it.
    // An overdue exercise squeezed into a full session (planSlots) is extra too. Time fitting is tried with and
    // without it: it stays only if the session still fits its time and no compound loses a set to make room.
    // (Under 45 minutes the squeeze may still cost a later set or two: there it's the only direct work the week gets.)
    const sq = arranged.find((i) => i.slot && i.slot.short && i.slot.solo);
    if (sq && settings.duration) {
      const trial = (list) => {
        const c = list.filter((i) => !(i.slot && i.slot.cardio)).map((i) => Object.assign({}, i));
        fitDuration(c, settings.duration, true, null);
        return c;
      };
      const compSets = (c) => c.filter((i) => (WT.ex(i.exId) || {}).category === 'compound').reduce((a, i) => a + i.sets, 0);
      const withIt = trial(arranged), without = trial(arranged.filter((i) => i !== sq));
      if (WT.estimateMinutes(withIt) > +settings.duration + 3 || compSets(withIt) < compSets(without)) {
        arranged = arranged.filter((i) => i !== sq);
        WT.relabelSupersets(arranged);
      }
    }
    const fin = type !== 'cardio' ? arranged.find((i) => i.slot && i.slot.cardio) : null;
    if (fin && settings.duration && WT.estimateMinutes(arranged) > +settings.duration + 3) {
      arranged = arranged.filter((i) => i !== fin);
      WT.relabelSupersets(arranged);
      applied.push('No conditioning finisher today — the session already fills your time.');
    }
    // Auto count sized the session to its volume budget (capped by the time available). Time then trims, and
    // for 60+ minute sessions may add a set to compounds — never extra exercises, and never on lighter days.
    // A long session still stays within sensible per-session volume (about 26 hard sets)
    fitDuration(arranged, settings.duration, vf < 1 || settings.load === 'light' || (countMode === 'auto' && !(+settings.duration >= 60)), countMode === 'auto' ? 26 : null);
    if (vf < 1) {
      const removed = reduceVolume(arranged, vf);
      if (removed) applied.push(`Volume reduced by ${removed} set${removed === 1 ? '' : 's'} (about ${Math.round((1 - vf) * 100)}%) while performance recovers.`);
    }
    WT.matchSupersetSets(arranged);
    if (arranged.some((i) => i.slot && i.slot.cardio) && type !== 'cardio') applied.push('Added a short conditioning finisher at the end.');

    if (items.length + redundant < n) {
      const sore = ctx.prefs ? Object.keys(ctx.prefs.joints).filter((j) => ctx.prefs.joints[j].lasting) : [];
      notes.push(`Only ${items.length} suitable exercises were found with your equipment and exclusions${ctx.adjustments.length || sore.length ? ' — and what your notes rule out' : ''}.`);
      if (sore.length && (ctx.equipment || []).every((q) => q === 'bw'))
        notes.push(`Without equipment most options load your ${sore.map((j) => WT.JOINT_NAMES[j]).join(' and ')}. Equipment → My equipment opens up dumbbell and cable work; or try a modification and tell Forge how it felt.`);
    }
    const supersetCount = new Set(arranged.filter((i) => i.superset).map((i) => i.superset)).size;
    if (supersetCount) notes.push(`${supersetCount} superset${supersetCount > 1 ? 's' : ''} pair non-competing muscles to save time.`);
    if (ctx.adjustments.length) notes.push(`Personalized from your notes: ${ctx.adjustments.length} adjustment${ctx.adjustments.length > 1 ? 's' : ''}.`);
    if (type === 'full') {
      const armsIn = ['biceps', 'triceps'].filter((m) => arranged.some((i) => WT.trainsDirectly(WT.ex(i.exId), m)));
      if (armsIn.length === 1) notes.push(`Direct ${armsIn[0]} work today; arms alternate between full-body sessions.`);
      else if (!armsIn.length) notes.push(['biceps', 'triceps'].every((m) => direct[m].sets >= DIRECT_MIN[m]) ? 'No direct arm work today: your arms already have their direct sets this week.' : 'No direct arm work today: the presses and pulls train them indirectly, and direct arm work is due next full-body session.');
    }
    const random = settings.loadChoice === 'random' && type !== 'cardio' ? 'Random session demand — ' : '';
    if (settings.load === 'light' && type !== 'cardio') notes.unshift(`${random}Lighter session: fewer exercises and sets, and fewer heavy sets.`);
    else if (settings.load === 'hard' && type !== 'cardio') notes.unshift(`${random}Demanding session: a fuller set budget.`);
    else if (random) notes.unshift(`${random}Standard session: the usual set budget.`);
    let adapt = describeAdaptation(ctx, settings, arranged, applied);
    // Why this type today (from Home's recommendation) — shown first under "Why this workout"
    const why = Array.isArray(settings.why) && settings.suggested === type ? settings.why.filter((x) => typeof x === 'string') : [];
    if (why.length) {
      adapt = adapt || { off: false, scenario: null, title: null, reasons: [], applied: [] };
      // The recommendation's own "Based on …" line already says what body data was used; don't repeat it
      const based = why.some((x) => /^Based on your training history/.test(x));
      adapt.reasons = why.concat(adapt.reasons.filter((x) => !(based && /^Body data:/.test(x))));
    }

    return {
      id: WT.uid(),
      type,
      title: type === 'custom' ? 'Custom: ' + (settings.targets || []).map((t) => WT.CUSTOM_TARGETS[t]).join(', ') : WT.typeName(type),
      createdAt: new Date().toISOString(),
      settings,
      plan: WT.intensityTally(arranged),
      intensityMode: randomMode ? 'random' : 'manual',
      generated: true,
      suggested: settings.suggested || null,
      notes,
      adjustments: ctx.adjustments,
      exercises: arranged,
      estimatedMin: WT.estimateMinutes(arranged),
      countMode,
      adapt,
    };
  };

  /** Remove sets (isolation / burnout / late items first, never below 2 or 3 for heavy) to hit factor × total. */
  function reduceVolume(items, factor) {
    const work = items.filter((i) => !i.locked && notCardio(i));
    const total = work.reduce((a, i) => a + i.sets, 0);
    const target = Math.round(total * factor);
    let removed = 0, guard = 0;
    while (total - removed > target && guard++ < 40) {
      const order = work.slice().reverse().sort((a, b) => (WT.ex(a.exId).category === 'compound') - (WT.ex(b.exId).category === 'compound') || (b.intensity === 'burnout') - (a.intensity === 'burnout'));
      // Superset partners drop a set together (one round), so pairs stay matched
      const c = order.find((i) => blockOf(items, i).every((x) => !x.locked && x.sets > minSets(x)));
      if (!c) break;
      blockOf(items, c).forEach((x) => {
        x.sets--;
        removed++;
      });
    }
    return removed;
  }

  /** Explanation block attached to a generated workout — only statements backed by data. */
  function describeAdaptation(ctx, settings, items, applied) {
    const a = ctx.bodyPlan;
    if (!a) return null;
    const out = { off: !!a.off, scenario: a.scenario || null, title: a.title || null, reasons: [], applied };
    if (a.off) {
      out.reasons.push(WT.db.profile.bodyAdaptive === false ? 'Adaptive training is off in Settings. This workout uses your settings and history only.' : 'Generated without adaptive adjustments (your override).');
      return out;
    }
    (a.explanations || []).forEach((e) => out.reasons.push(e.text));
    // Goal emphasis that actually shows up in this workout
    const pri = [...ctx.prioritize].filter((m) => items.some((i) => (WT.ex(i.exId) || {}).primary === m));
    if (pri.length) out.reasons.push(`${pri.map(WT.muscleName).join(', ')} ${pri.length === 1 ? 'is a priority' : 'are priorities'} from your goals, so ${pri.length === 1 ? 'it gets' : 'they get'} extra selection weight.`);
    if (a.adjust && a.adjust.heavyBias > 1 && settings.intensityMode !== 'manual') out.reasons.push('Heavy sets are slightly more likely on compound lifts to support muscle retention.');
    return out;
  }
  WT.intensityTally = (items) => {
    const t = { heavy: 0, regular: 0, burnout: 0, standard: 0, drop: 0, buildup: 0 };
    items.forEach((i) => (t[i.intensity] = (t[i.intensity] || 0) + 1));
    return t;
  };
  const stripSlot = (s) => ({ label: s.label, m: s.m, p: s.p, tag: s.tag, cardio: s.cardio, core: s.core, heavy: s.heavy, direct: s.direct, short: s.short, solo: s.solo });

  function assignIntensities(items, plan) {
    const fresh = items.filter((i) => !i.locked || !i.intensity);
    fresh.forEach((i) => (i.intensity = null));
    let heavyLeft = plan.heavy - items.filter((i) => i.locked && i.intensity === 'heavy').length;
    let burnLeft = plan.burnout - items.filter((i) => i.locked && i.intensity === 'burnout').length;
    const exOf = (i) => WT.ex(i.exId);
    // Heavy → heavy-capable, compounds first, earliest slot first
    fresh
      .filter((i) => exOf(i).intensities.includes('heavy'))
      .sort((a, b) => (exOf(b).category === 'compound') - (exOf(a).category === 'compound') || (b.slot && b.slot.heavy) - (a.slot && a.slot.heavy) || a.slotIndex - b.slotIndex)
      .forEach((i) => {
        if (heavyLeft > 0) {
          i.intensity = 'heavy';
          heavyLeft--;
        }
      });
    // Burnout → burnout-capable, isolations/bodyweight first, latest slot first
    fresh
      .filter((i) => !i.intensity && exOf(i).intensities.includes('burnout'))
      // When drop sets are also requested, leave the drop-capable exercises for them where possible
      .sort((a, b) => (+plan.drop > 0 ? (WT.canStage(exOf(a)) && !WT.fatigueRisky(exOf(a))) - (WT.canStage(exOf(b)) && !WT.fatigueRisky(exOf(b))) : 0) || (exOf(b).category !== 'compound') - (exOf(a).category !== 'compound') || b.slotIndex - a.slotIndex)
      .forEach((i) => {
        if (burnLeft > 0) {
          i.intensity = 'burnout';
          burnLeft--;
        }
      });
    // Build-up → stageable compounds early on; drop → stageable, lower-risk isolation late.
    let buildLeft = (+plan.buildup || 0) - items.filter((i) => i.locked && i.intensity === 'buildup').length;
    fresh
      .filter((i) => !i.intensity && WT.canStage(exOf(i)) && !exOf(i).tags.includes('power'))
      .sort((a, b) => (exOf(b).category === 'compound') - (exOf(a).category === 'compound') || a.slotIndex - b.slotIndex)
      .forEach((i) => {
        if (buildLeft > 0) {
          i.intensity = 'buildup';
          buildLeft--;
        }
      });
    let dropLeft = (+plan.drop || 0) - items.filter((i) => i.locked && i.intensity === 'drop').length;
    fresh
      .filter((i) => !i.intensity && WT.canStage(exOf(i)) && !WT.fatigueRisky(exOf(i)))
      .sort((a, b) => (exOf(b).category !== 'compound') - (exOf(a).category !== 'compound') || b.slotIndex - a.slotIndex)
      .forEach((i) => {
        if (dropLeft > 0) {
          i.intensity = 'drop';
          dropLeft--;
        }
      });
    fresh.forEach((i) => {
      if (!i.intensity) {
        const ex = exOf(i);
        i.intensity = ex.intensities.includes('regular') ? 'regular' : 'standard';
      }
    });
  }

  /** Alternatives for swapping an item in a workout. */
  WT.alternatives = function (workout, uid, opts) {
    opts = opts || {};
    const item = workout.exercises.find((e) => e.uid === uid);
    if (!item) return [];
    const cur = WT.ex(item.exId);
    const settings = Object.assign(WT.defaultSettings(workout.type), workout.settings || {});
    const ctx = buildContext(settings);
    const used = new Set(workout.exercises.map((e) => e.exId));
    const chosen = workout.exercises.filter((e) => e.uid !== uid).map((e) => WT.ex(e.exId)).filter(Boolean);
    const slot = item.slot || { m: [cur.primary], p: null };
    const focused = isFocused(workout.type);
    const out = [];
    WT.exercises.forEach((ex) => {
      if (!eligible(ex, ctx, used)) return;
      const level = slotMatch(ex, slot, 0) ? 0 : slotMatch(ex, slot, 1) || ex.primary === cur.primary ? 1 : slotMatch(ex, slot, 2) ? 2 : -1;
      if (level < 0 || (level === 2 && !opts.wide)) return;
      const r = scoreExercise(ex, slot, ctx, chosen, focused, 0);
      const loaded = (e) => !['bw', 'bwl', 'time', 'cardio'].includes(e.load);
      let bonus = loaded(ex) === loaded(cur) ? 1.5 : 0;
      if (item.intensity && ex.intensities.includes(item.intensity)) bonus += 1;
      out.push({ ex, score: r.s - level * 3 + bonus, level, why: r.why, samePattern: ex.pattern === cur.pattern });
    });
    return out.sort((a, b) => b.score - a.score);
  };

  /** Replace an exercise inside a workout/session item, keeping structure. */
  WT.applySwap = function (item, newExId) {
    const ex = WT.ex(newExId);
    item.exId = newExId;
    item.name = ex.name;
    const intensity = WT.nearestIntensity(ex, item.intensity || 'standard');
    const pr = WT.prescribe(ex, intensity);
    const keepSets = item.sets && typeof item.sets === 'number' ? item.sets : null;
    Object.assign(item, pr);
    if (keepSets && WT.trackType(ex) !== 'cardio') item.sets = keepSets;
    item.variation = WT.pickVariation ? WT.pickVariation(ex, WT.learnedPrefs ? WT.learnedPrefs() : null).id || null : null;
    delete item.capped;
    delete item.trial;
    // A technique stays only if it suits the new exercise (and its variation); otherwise it is dropped
    if (item.technique !== undefined) {
      const t = WT.techForSwap ? WT.techForSwap(item.technique, ex, item.intensity, item.variation) : null;
      if (t) item.technique = t;
      else delete item.technique;
    }
    item.why = ['Swapped in'];
    return item;
  };

  /* ═════════════════════ PLAN EDITING: order & supersets ═════════════════════
   * A plan is a flat list; adjacent items sharing a `superset` letter form one block. These helpers
   * keep that invariant, re-letter supersets A, B, C… in order, and keep each item's own rest
   * (`ownRest`) so separating a superset restores it.
   */
  WT.relabelSupersets = function (list) {
    list.forEach((e, k) => {
      if (!e.superset) return;
      const adj = (list[k - 1] && list[k - 1].superset === e.superset) || (list[k + 1] && list[k + 1].superset === e.superset);
      if (!adj) {
        if (e.ownRest != null) e.rest = e.ownRest;
        delete e.ownRest;
        e.superset = null;
      }
    });
    const map = {};
    let n = 0;
    WT.groupBlocks(list).forEach((b) => {
      if (b.length < 2) return;
      const L = String.fromCharCode(65 + n++);
      b.forEach((e) => (map[e.uid] = L));
    });
    list.forEach((e) => e.superset && (e.superset = map[e.uid] || null));
    return list;
  };
  /**
   * Superset partners always share one set count — you alternate them round by round, so unequal counts would
   * leave a lone set at the end. Reconciling:
   *   - `leadUid` given (you just changed that exercise's sets or intensity): the others follow it;
   *   - a locked member: its count is kept;
   *   - otherwise the larger count, limited by what the members' set types allow (a burnout, drop or build-up
   *     set is a finisher — at most 3 of those), and never below 2 for normal work.
   * Reps, intensity, load progression and rest stay per exercise; superset rest stays on the last member.
   */
  const ssCeiling = (i) => (WT.STAGED[i.intensity] || i.intensity === 'burnout' ? 3 : 5);
  WT.supersetSets = function (block, leadUid) {
    const lead = (leadUid && block.find((i) => i.uid === leadUid)) || block.find((i) => i.locked && +i.sets > 0);
    if (lead) return Math.max(1, +lead.sets || 1);
    const counts = block.map((i) => +i.sets || 0).filter((x) => x > 0);
    if (!counts.length) return null;
    return Math.max(Math.min(...counts), Math.min(Math.max(...counts), ...block.map(ssCeiling)), 1);
  };
  WT.matchSupersetSets = function (list, leadUid) {
    WT.groupBlocks(list).forEach((b) => {
      if (b.length < 2) return;
      const n = WT.supersetSets(b, b.some((i) => i.uid === leadUid) ? leadUid : null);
      if (n) b.forEach((i) => typeof i.sets === 'number' && (i.sets = n));
    });
    return list;
  };
  /** Same rule for a workout in progress: shorter members get empty sets added; logged sets are never removed. */
  WT.matchActiveSuperset = function (list, label) {
    WT.groupBlocks(list).forEach((b) => {
      if (b.length < 2 || (label && b[0].superset !== label)) return;
      const n = Math.max(...b.map((e) => (e.sets || []).length));
      b.forEach((e) => {
        if (!Array.isArray(e.sets)) return;
        while (e.sets.length < n) e.sets.push(WT.newSet(e, e.sets.length && e.sets[e.sets.length - 1].stages ? e.sets[e.sets.length - 1].stages.length : e.stageCount));
        e.targetSets = n;
      });
    });
    return list;
  };
  /** Applied on load and import: reconcile the draft and the active workout saved by older versions. */
  WT.normalizeSupersets = function (db) {
    try {
      if (db.draft && Array.isArray(db.draft.exercises)) {
        WT.matchSupersetSets(db.draft.exercises);
        db.draft.estimatedMin = WT.estimateMinutes(db.draft.exercises);
      }
      if (db.active && Array.isArray(db.active.exercises)) WT.matchActiveSuperset(db.active.exercises);
    } catch (e) {
      console.warn('Superset check skipped', e);
    }
    return db;
  };
  /** Superset rest goes on the last member of each block; everyone else keeps their own rest. */
  WT.applySupersetRest = function (list) {
    const ssRest = WT.db.profile.rest.superset;
    WT.groupBlocks(list).forEach((b) => {
      b.forEach((e) => {
        if (e.ownRest != null) e.rest = e.ownRest;
        delete e.ownRest;
      });
      if (b.length < 2) return;
      const last = b[b.length - 1];
      last.ownRest = last.rest;
      last.rest = Math.max(last.rest || 0, ssRest);
    });
    return list;
  };
  /** Move block `from` to position `to` (block indices). Returns the new list. */
  WT.moveBlock = function (list, from, to) {
    const blocks = WT.groupBlocks(list);
    if (from < 0 || from >= blocks.length) return list;
    to = WT.clamp(to, 0, blocks.length - 1);
    const [b] = blocks.splice(from, 1);
    blocks.splice(to, 0, b);
    return WT.applySupersetRest(WT.relabelSupersets([].concat(...blocks)));
  };
  /** Separate a superset into independent exercises (sets, reps and intensity are untouched). */
  WT.unpairItem = function (list, uid) {
    const it = list.find((e) => e.uid === uid);
    if (!it || !it.superset) return list;
    const L = it.superset;
    list.forEach((e) => {
      if (e.superset !== L) return;
      if (e.ownRest != null) e.rest = e.ownRest;
      delete e.ownRest;
      e.superset = null;
    });
    return WT.applySupersetRest(WT.relabelSupersets(list));
  };
  /** Pair two exercises into a superset; b moves directly after a. Either may already be in a superset (b joins a's). */
  WT.pairItems = function (list, uidA, uidB) {
    const a = list.find((e) => e.uid === uidA), b = list.find((e) => e.uid === uidB);
    if (!a || !b || a === b) return list;
    if (b.superset) WT.unpairItem(list, b.uid);
    const out = list.filter((e) => e !== b);
    const blocks = WT.groupBlocks(out);
    const bi = blocks.findIndex((blk) => blk.includes(a));
    const L = a.superset || '_new';
    blocks[bi].forEach((e) => (e.superset = L));
    b.superset = L;
    blocks[bi].push(b);
    return WT.matchSupersetSets(WT.applySupersetRest(WT.relabelSupersets([].concat(...blocks))));
  };
  /** Reverse the order inside a superset (who goes first). */
  WT.flipSuperset = function (list, uid) {
    const it = list.find((e) => e.uid === uid);
    if (!it || !it.superset) return list;
    const blocks = WT.groupBlocks(list).map((b) => (b.includes(it) ? b.slice().reverse() : b));
    return WT.applySupersetRest([].concat(...blocks));
  };

  /* ═════════════════════ SESSIONS ═════════════════════ */
  WT.sessionFromWorkout = function (w) {
    const now = new Date().toISOString();
    return {
      id: WT.uid(),
      type: w.type,
      title: w.title,
      startedAt: now,
      settings: w.settings || null,
      notes: '',
      exercises: w.exercises.map((i) => WT.sessionItem(i.exId, i)),
      // What was planned — lets recommendations learn from what actually happens (stays on this device)
      meta: { source: w.source || (w.generated ? 'generated' : 'plan'), suggested: w.suggested || null, plannedSets: w.exercises.reduce((a, i) => a + (+i.sets || +i.targetSets || 0), 0), plannedMin: w.estimatedMin || null },
      plan: w.generated ? WT.intensityTally(w.exercises) : undefined,
    };
  };
  /** A new, empty set for an exercise item: plain, or staged with one empty stage per planned stage. */
  WT.newSet = function (item, stageCount) {
    if (!WT.STAGED[item.intensity]) {
      const mini = WT.miniFor ? WT.miniFor(WT.techOf(item, null)) : null; // rest-pause / mechanical-drop rows
      return mini ? { w: '', r: '', done: false, mini } : { w: '', r: '', done: false };
    }
    const n = Math.max(1, stageCount || item.stageCount || 3);
    const reps = WT.stageReps(item.intensity, n, item.repMin, item.repMax);
    return { type: item.intensity, done: false, stages: reps.map((tr) => ({ w: '', r: '', tr, done: false })) };
  };
  WT.sessionItem = function (exId, base) {
    const ex = WT.ex(exId);
    const pr = base && base.repMin ? base : WT.prescribe(ex, ex.intensity);
    const nSets = pr.sets || 3;
    const staged = WT.STAGED[pr.intensity] ? { stageCount: pr.stageCount || 3, stageRest: pr.stageRest != null ? pr.stageRest : WT.prescribe(ex, pr.intensity).stageRest } : {};
    const item = Object.assign({
      uid: WT.uid(),
      exId,
      name: ex.name,
      intensity: pr.intensity,
      targetSets: nSets,
      repMin: pr.repMin,
      repMax: pr.repMax,
      rest: pr.rest,
      superset: base ? base.superset || null : null,
      variation: base && base.variation ? base.variation : null,
      ...(base && base.trial ? { trial: base.trial } : {}),
      ...(base && base.ownRest != null ? { ownRest: base.ownRest } : {}),
      ...(base && base.technique && WT.sanitizeTech && WT.sanitizeTech(base.technique) && !WT.STAGED[pr.intensity] ? { technique: WT.sanitizeTech(base.technique) } : {}),
      note: pr.note || '',
      notes: '',
      effort: null,
      skipped: false,
    }, staged);
    item.sets = Array.from({ length: nSets }, () => WT.newSet(item));
    return item;
  };
  /** Rebuild a workout draft from a past session (repeat / template). */
  WT.workoutFromSession = function (s) {
    return {
      id: WT.uid(),
      type: s.type,
      title: s.title,
      createdAt: new Date().toISOString(),
      settings: s.settings || WT.defaultSettings(s.type),
      notes: [`Based on your ${WT.fmtDate(s.startedAt)} session.`],
      exercises: s.exercises
        .filter((e) => WT.ex(e.exId))
        .map((e, idx) => ({
          uid: WT.uid(),
          exId: e.exId,
          intensity: e.intensity,
          ...(WT.STAGED[e.intensity] ? { stageCount: e.stageCount || Math.max(1, ...(e.sets || []).map((x) => (x.stages || []).length)), stageRest: e.stageRest != null ? e.stageRest : 0 } : {}),
          sets: e.targetSets || Math.max(1, (e.sets || []).length),
          repMin: e.repMin,
          repMax: e.repMax,
          rest: e.rest,
          superset: e.superset || null,
          variation: e.variation || null,
          ...(e.ownRest != null ? { ownRest: e.ownRest } : {}),
          ...(WT.techOf && WT.techOf(e, null) ? { technique: WT.sanitizeTech(e.technique) } : {}),
          slot: { label: WT.muscleName(WT.ex(e.exId).primary), m: [WT.ex(e.exId).primary], p: null },
          slotIndex: idx,
          why: [],
        })),
    };
  };

  /** Record badges one finished exercise earns against `before` (WT.personalRecords as they stood). */
  function itemPrs(e, tt, flat, groups, before) {
    const prs = [];
    if (before.count === 0 || tt === 'cardio') return prs; // first time = baseline, not a PR
    // Records use the same rules as WT.personalRecords: no partial-range sets, no mini-sets (they are not
    // flat sets), no pre-fatigued drop stages for e1RM and no stages at all for rep records.
    const full = flat.filter((x) => !isPartialTech(x.tech));
    const fresh = full.filter((x) => x.g == null || x.k === 0 || (groups[x.g] || {}).type === 'buildup');
    const plain = full.filter((x) => x.g == null);
    const top = full.reduce((b, x) => (x.w > b.w || (x.w === b.w && x.r > b.r) ? x : b), { w: 0, r: 0 });
    const e1 = Math.max(0, ...fresh.map((x) => WT.e1rm(x.w, x.r)));
    const bestReps = Math.max(0, ...plain.map((x) => x.r));
    const unit = WT.db.profile.unit;
    const n0 = prs.length;
    if (top.w > 0 && (!before.heaviest || top.w > before.heaviest.w)) prs.push({ exId: e.exId, kind: 'Heaviest weight', value: `${WT.fmtNum(top.w)} ${unit} × ${top.r}` });
    else if (e1 > 0 && before.e1rm && e1 > before.e1rm.v + 0.01) prs.push({ exId: e.exId, kind: 'Est. 1RM', value: `${WT.fmtNum(Math.round(e1))} ${unit}` });
    if ((tt === 'reps' || tt === 'time') && top.w === 0 && before.reps && bestReps > before.reps.r)
      prs.push({ exId: e.exId, kind: tt === 'time' ? 'Longest hold' : 'Most reps', value: `${bestReps}${tt === 'time' ? 's' : ' reps'}` });
    // Per set type: the best Regular / Heavy / … set, only when it isn't already an overall record and that
    // set type has been logged before (the first of a type is its baseline). Legacy logs never get one.
    const type = typeOf(e);
    const bt = before.byType[type];
    if (prs.length === n0 && type !== 'legacy' && bt && bt.count) {
      const tn = WT.setTypeName(type);
      if (top.w > 0 && bt.heaviest && top.w > bt.heaviest.w) prs.push({ exId: e.exId, kind: `Heaviest ${tn.toLowerCase()} set`, value: `${WT.fmtNum(top.w)} ${unit} × ${top.r}`, type });
      else if (top.w === 0 && bt.reps && bestReps > bt.reps.r) prs.push({ exId: e.exId, kind: `${tt === 'time' ? 'Longest hold' : 'Most reps'} · ${tn.toLowerCase()}`, value: `${bestReps}${tt === 'time' ? 's' : ' reps'}`, type });
    }
    return prs;
  }
  /** Finalise an active session → returns the saved session including PRs. */
  WT.finishSession = function (session) {
    const end = new Date();
    session.endedAt = end.toISOString();
    session.durationSec = Math.round((end - new Date(session.startedAt)) / 1000) - (session.pausedSec || 0);
    const prs = [];
    let sets = 0, volume = 0;
    session.exercises.forEach((e) => {
      const ex = WT.ex(e.exId);
      const tt = ex ? WT.trackType(ex) : 'weight';
      e.sets = (e.sets || []).filter((s) => s.done);
      if (WT.cleanTechSets) WT.cleanTechSets(e); // keep only performed mini-sets (rest-pause / mechanical drop)
      // A staged set keeps only the stages actually performed (sequences can end early).
      e.sets.forEach((s) => WT.isStagedSet(s) && (s.stages = s.stages.filter((st) => st.done)));
      e.sets = e.sets.filter((s) => !Array.isArray(s.stages) || s.stages.length);
      if (!e.sets.length) e.skipped = true;
      if (e.skipped || !ex) return;
      const before = WT.personalRecords(e.exId, session.id);
      const fs = flatSets(e, tt);
      const flat = fs.sets;
      const m = sessionMetrics(flat, tt);
      sets += e.sets.length;
      volume += m.volume;
      itemPrs(e, tt, flat, fs.groups, before).forEach((p) => prs.push(p));
    });
    session.totals = { sets, volume: Math.round(volume) };
    session.prs = prs;
    return session;
  };
  /**
   * After a technique edit on a completed session (History → Techniques): bring that session's stored volume and
   * the edited exercise's record badges in line with the edit. `prev` is a copy of the exercise before the edit.
   *  - Only this session changes; other sessions keep their stored totals and badges.
   *  - Volume moves by exactly the edited exercise's difference (the rest of the stored total is not re-derived).
   *  - Badges are recomputed only for this exercise, and only when its record-relevant sets changed (a set now
   *    counted as partial reps, …), against the records as they stood before this session.
   * Returns true when anything changed.
   */
  WT.refreshEditedSession = function (session, prev, item) {
    const ex = item && WT.ex(item.exId);
    if (!session || !ex || !prev || item.skipped) return false;
    const tt = WT.trackType(ex);
    const a = flatSets(prev, tt), b = flatSets(item, tt);
    let changed = false;
    const dv = sessionMetrics(b.sets, tt).volume - sessionMetrics(a.sets, tt).volume;
    if (dv && session.totals) {
      session.totals = Object.assign({}, session.totals, { volume: Math.max(0, Math.round((+session.totals.volume || 0) + dv)) });
      changed = true;
    }
    const recordKey = (fs) => JSON.stringify(fs.sets.map((x) => [x.w, x.r, x.g, x.k, isPartialTech(x.tech)]));
    if (recordKey(a) !== recordKey(b)) {
      const before = WT.personalRecords(item.exId, session.id, session.startedAt);
      const fresh = [];
      session.exercises.forEach((e) => {
        if (e.exId !== item.exId || e.skipped) return;
        const fs = flatSets(e, tt);
        itemPrs(e, tt, fs.sets, fs.groups, before).forEach((p) => fresh.push(p));
      });
      const old = Array.isArray(session.prs) ? session.prs : [];
      const next = old.filter((p) => p.exId !== item.exId).concat(fresh);
      if (JSON.stringify(next) !== JSON.stringify(old)) {
        session.prs = next;
        changed = true;
      }
    }
    return changed;
  };

  /* ═════════════════════ STATISTICS ═════════════════════ */
  WT.stats = function () {
    const ss = WT.sessions();
    const now = new Date();
    const totalSets = ss.reduce((a, s) => a + s.exercises.reduce((b, e) => b + (e.skipped ? 0 : (e.sets || []).filter((x) => x.done).length), 0), 0);
    const totalVolume = ss.reduce((a, s) => a + s.exercises.reduce((b, e) => b + (e.sets || []).filter((x) => x.done).reduce((c, x) => c + WT.setVolume(x, e), 0), 0), 0);
    const totalTime = ss.reduce((a, s) => a + (s.durationSec || 0), 0);
    // Weekly buckets (last 12 weeks)
    const weeks = [];
    const thisWeek = WT.startOfWeek(now);
    for (let i = 11; i >= 0; i--) {
      const start = new Date(thisWeek);
      start.setDate(start.getDate() - i * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      const inWeek = ss.filter((s) => new Date(s.startedAt) >= start && new Date(s.startedAt) < end);
      weeks.push({
        start,
        count: inWeek.length,
        strength: inWeek.filter((s) => s.type !== 'cardio').length,
        cardio: inWeek.filter((s) => s.type === 'cardio').length,
        volume: inWeek.reduce((a, s) => a + ((s.totals && s.totals.volume) || 0), 0),
        sets: inWeek.reduce((a, s) => a + ((s.totals && s.totals.sets) || 0), 0),
      });
    }
    const firstDate = ss.length ? new Date(ss[0].startedAt) : now;
    const weeksSpan = Math.max(1, Math.min(12, Math.ceil((now - WT.startOfWeek(firstDate)) / (7 * 864e5))));
    const recentWeeks = weeks.slice(-weeksSpan);
    const avgPerWeek = ss.length ? recentWeeks.reduce((a, w) => a + w.count, 0) / weeksSpan : 0;
    // Day map for consistency heatmap (last 20 weeks)
    const days = {};
    ss.forEach((s) => {
      const k = WT.startOfDay(s.startedAt).toDateString();
      days[k] = (days[k] || 0) + 1;
    });
    // Muscle-group sets last 30 days
    const groupSets = {};
    Object.keys(WT.GROUPS).forEach((g) => (groupSets[g] = 0));
    const muscleSets = WT.muscleLoad(24 * 30);
    Object.entries(muscleSets).forEach(([m, v]) => {
      const g = (WT.MUSCLES[m] || {}).group;
      if (g) groupSets[g] += v;
    });
    // Last trained per group
    const lastTrained = {};
    ss.forEach((s) =>
      s.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        if (!ex || e.skipped || !(e.sets || []).some((x) => x.done)) return;
        const g = WT.MUSCLES[ex.primary].group;
        lastTrained[g] = s.startedAt;
      })
    );
    // Streak: consecutive weeks (ending this or last week) meeting strength goal
    const goal = WT.db.profile.strengthPerWeek || 3;
    let streak = 0;
    for (let i = weeks.length - 1; i >= 0; i--) {
      if (weeks[i].strength >= goal) streak++;
      else if (i === weeks.length - 1) continue;
      else break;
    }
    // All PRs (recent)
    const prs = [];
    ss.forEach((s) => (s.prs || []).forEach((p) => prs.push(Object.assign({ date: s.startedAt, sessionId: s.id }, p))));
    prs.reverse();
    return { count: ss.length, totalSets, totalVolume, totalTime, weeks, avgPerWeek, days, groupSets, muscleSets, lastTrained, streak, prs };
  };

  /** Exercises that have logged history, most frequent first. */
  WT.trackedExercises = function () {
    const counts = {};
    WT.db.history.forEach((s) =>
      s.exercises.forEach((e) => {
        if (!e.skipped && (e.sets || []).some((x) => x.done)) counts[e.exId] = (counts[e.exId] || 0) + 1;
      })
    );
    return Object.entries(counts)
      .filter(([id]) => WT.ex(id))
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => ({ ex: WT.ex(id), n }));
  };

  /** Does a session contain a logged run? */
  WT.isRunSession = (s) => !!s && s.exercises.some((e) => !e.skipped && WT.ex(e.exId) && WT.ex(e.exId).tags.includes('run') && (e.sets || []).some((x) => x.done));
  WT.isStrengthSession = (s) => !!s && s.type !== 'cardio' && !WT.isRunSession(s);

  const SPLIT_MUSCLES = {
    push: ['chest', 'front-delts', 'side-delts', 'triceps'],
    pull: ['lats', 'upper-back', 'rear-delts', 'biceps'],
    legs: ['quads', 'hamstrings', 'glutes', 'calves'],
    upper: ['chest', 'lats', 'upper-back', 'front-delts', 'side-delts', 'rear-delts', 'biceps', 'triceps'],
    lower: ['quads', 'hamstrings', 'glutes', 'calves', 'adductors'],
    full: ['chest', 'lats', 'upper-back', 'quads', 'glutes', 'hamstrings', 'side-delts', 'biceps', 'triceps', 'abs'],
  };
  WT.SPLIT_MUSCLES = SPLIT_MUSCLES;
  const STRENGTH_TYPES = ['upper', 'lower', 'push', 'pull', 'legs', 'full'];
  const STYLE_OF = { push: 'ppl', pull: 'ppl', legs: 'ppl', upper: 'ul', lower: 'ul', full: 'full' };
  const DAY = 864e5;
  const AREA_NAME = { upper: 'upper body', lower: 'lower body', push: 'pushing muscles', pull: 'pulling muscles', legs: 'legs', full: 'whole body' };

  /**
   * Completed sets by region and movement family over the last `days` (primary muscle = 1 set), plus cardio /
   * conditioning sessions. Used for longer-term balance: upper vs lower and push vs pull.
   */
  WT.trainingBalance = function (days, now) {
    now = now || Date.now();
    const out = { upper: 0, lower: 0, core: 0, push: 0, pull: 0, legs: 0, cardioSessions: 0, strengthSessions: 0, days };
    WT.db.history.forEach((s) => {
      const t = new Date(s.endedAt || s.startedAt).getTime();
      if (t > now || now - t > days * DAY) return;
      let cardio = s.type === 'cardio';
      let strengthSets = 0;
      s.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        const n = e.skipped ? 0 : (e.sets || []).filter((x) => x.done).length;
        if (!ex || !n) return;
        if (ex.primary === 'cardio' || ex.tags.includes('conditioning')) return void (cardio = true);
        const r = WT.region(ex);
        if (out[r] != null) out[r] += n;
        if (FAMILY[ex.primary]) out[FAMILY[ex.primary]] += n;
        strengthSets += n;
      });
      if (cardio) out.cardioSessions++;
      if (strengthSets && s.type !== 'cardio') out.strengthSessions++;
    });
    out.total = out.upper + out.lower;
    out.upperShare = out.total ? out.upper / out.total : null;
    out.pushShare = out.push + out.pull ? out.push / (out.push + out.pull) : null;
    return out;
  };

  /**
   * What to do next — a strength type, cardio / a run, or recovery — scored from the whole recent picture rather
   * than defaulting to one type. Every candidate (Upper, Lower, Push, Pull, Legs, Full Body) is scored on:
   *   - weekly volume still owed to its muscles (7 days),
   *   - recovery: overlap with what you trained in the last 30 / 48 hours,
   *   - 14-day balance: upper vs lower body and push vs pull,
   *   - the split you actually follow (recent session types + your preferred type, a small nudge only),
   *   - Full Body's own merits: few sessions per week, a long gap since lifting, or the week running out —
   *     never because nothing else could be decided,
   *   - not repeating the last strength type.
   * Cardio comes from weekly run goals compared per remaining day, recovery, and — when there is enough Apple
   * Health data for a trend — a sustained rise in weight and body-fat estimate (conditioning) or a weight-loss
   * phase (resistance first). Session demand (lighter / standard / demanding) comes from training volume vs your
   * typical week, strength trends, effort ratings and consecutive days.
   * Returns { type, kind: 'strength' | 'run' | 'cardio' | 'recovery', reason, reasons[], load, basis, scores, duration }.
   * Every reason states the data it came from. `type` is always something the generator can build.
   */
  WT.suggestNext = function () {
    const ss = WT.sessions();
    const p = WT.db.profile;
    const pref = p.preferredType || 'full';
    const duration = WT.suggestedDuration ? WT.suggestedDuration() : null;
    const B = WT.health;
    const bodyOn = p.bodyAdaptive !== false && !!WT.bodyInsights;
    const body = bodyOn ? WT.bodyInsights() : null;
    const bodyAdj = (body && body.adjust) || {};
    // What the recommendation was based on, said plainly (measured vs estimated, or none)
    let basis;
    if (!B || !B.hasData || !B.hasData()) basis = 'Based on your training history — no body measurements are synced.';
    else if (!bodyOn) basis = 'Based on your training history — adaptive training from body data is off in Settings.';
    else if (!body.data.sufficient) basis = `Based on your training history — body data (${body.data.recentDays} weigh-in day${body.data.recentDays === 1 ? '' : 's'} in the last 4 weeks) isn’t enough for a trend yet.`;
    else if (!bodyAdj.resistanceFirst && !bodyAdj.conditioning && !(bodyAdj.volumeFactor < 1) && body.scenario !== 'retention') basis = 'Based on your training history. Your 4-week body trends were checked and call for no change.';
    else basis = `Based on your training history and 4-week body trends (weight is measured; body fat and lean mass are scale estimates).`;
    const out = (o) => {
      const r = Object.assign({ reasons: [], load: 'normal', duration, basis }, o);
      r.signals = [r.reason].concat(r.reasons).filter(Boolean);
      return r;
    };
    if (!ss.length)
      return out({ type: pref, kind: 'strength', reason: `No workouts logged yet, so Forge starts with your preferred workout (${WT.typeName(pref)}). Recommendations rotate once there’s history to balance.` });
    const now = Date.now();
    const t = (s) => new Date(s.endedAt || s.startedAt).getTime();
    // Weekly goals use the calendar week (Mon–Sun), exactly like Home's "This week" counts
    const weekStart = WT.startOfWeek(new Date()).getTime();
    const week = ss.filter((s) => new Date(s.startedAt).getTime() >= weekStart);
    const strength7 = week.filter(WT.isStrengthSession).length;
    const runs7 = week.filter(WT.isRunSession).length;
    const strengthSessions = ss.filter(WT.isStrengthSession);
    const lastStrength = strengthSessions.slice(-1)[0];
    const hoursSinceStrength = lastStrength ? (now - t(lastStrength)) / 3600e3 : Infinity;
    const lastRun = ss.filter(WT.isRunSession).slice(-1)[0];
    const hoursSinceRun = lastRun ? (now - t(lastRun)) / 3600e3 : Infinity;
    // Consecutive days trained, ending today or yesterday
    const days = new Set(ss.map((s) => WT.startOfDay(s.startedAt).getTime()));
    let streak = 0;
    const d0 = WT.startOfDay(new Date());
    if (!days.has(d0.getTime())) d0.setDate(d0.getDate() - 1);
    while (days.has(d0.getTime())) {
      streak++;
      d0.setDate(d0.getDate() - 1);
    }
    const today0 = WT.startOfDay(new Date()).getTime();
    const trainedToday = days.has(today0);
    const liftedToday = !!lastStrength && WT.startOfDay(lastStrength.startedAt).getTime() === today0;
    const goalS = +p.strengthPerWeek || 3, goalR = +p.runsPerWeek || 0;
    const ctx = { weekly: WT.muscleLoad(24 * 7), fatigue: WT.muscleLoad(48) };
    const recent30 = WT.muscleLoad(30);
    const an = WT.trainingAnalysis(ctx);
    const runsBehind = goalR > 0 && runs7 < goalR;
    const strengthBehind = strength7 < goalS;
    const groupList = (gs) => WT.listJoin(gs.map((g) => WT.GROUPS[g]));
    const dow = (new Date().getDay() + 6) % 7; // Monday = 0
    const daysLeft = 7 - dow; // including today

    // 1. Recovery: several days in a row. A plan of 5+ sessions a week needs more consecutive days, and muscle-level
    // fatigue below already keeps a rotation from hitting the same muscles back to back.
    const streakLimit = goalS >= 6 ? 6 : goalS >= 5 || goalS + goalR >= 6 ? 5 : 4;
    if (streak >= streakLimit || (streak >= streakLimit - 1 && !strengthBehind)) {
      return out({ type: pref === 'cardio' ? 'full' : pref, kind: 'recovery', reason: `You've trained ${streak} days in a row. A rest day or an easy walk will help you come back stronger.`, reasons: an.recovering.length ? [`${groupList(an.recovering)} ${an.recovering.length > 1 ? 'are' : 'is'} still recovering.`] : [] });
    }

    /* ── Score each strength type ── */
    const muscleLast = {};
    WT.db.history.forEach((s) => {
      const ts = t(s);
      s.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        if (!ex || e.skipped || (e.sets || []).filter((x) => x.done).length < 2) return;
        if (!muscleLast[ex.primary] || muscleLast[ex.primary] < ts) muscleLast[ex.primary] = ts;
      });
    });
    const bal = WT.trainingBalance(14, now);
    const lastSets = {};
    if (lastStrength)
      lastStrength.exercises.forEach((e) => {
        const ex = WT.ex(e.exId);
        if (!ex || e.skipped) return;
        const n = (e.sets || []).filter((x) => x.done).length;
        lastSets[ex.primary] = (lastSets[ex.primary] || 0) + n;
        (ex.secondary || []).forEach((m) => (lastSets[m] = (lastSets[m] || 0) + n * 0.5));
      });
    const recentTypes = strengthSessions.slice(-6).map((s) => s.type);
    const votes = { ppl: 0, ul: 0, full: 0 };
    recentTypes.forEach((k) => STYLE_OF[k] && votes[STYLE_OF[k]]++);
    if (STYLE_OF[pref]) votes[STYLE_OF[pref]] += 2;
    const topStyle = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    // Recent types are largely Forge's own suggestions, so at 3–4 sessions a week a push / pull / legs style only
    // counts when it is your preferred type — otherwise a couple of P/P/L days would lock in once-a-week muscles.
    // (Choosing another type over the suggestion again and again is still learned — see adaptStats below.)
    const style = topStyle[1] >= 3 && topStyle[0] !== 'full' && !(topStyle[0] === 'ppl' && goalS < 5 && STYLE_OF[pref] !== 'ppl') ? topStyle[0] : null;
    const remainingS = Math.max(0, goalS - strength7);
    const share = (ms, f) => ms.filter(f).length / ms.length;
    const scores = {};
    const why = {};
    STRENGTH_TYPES.forEach((k) => {
      const ms = SPLIT_MUSCLES[k];
      const r = [];
      const add = (v, text) => r.push({ v, text });
      const need = ms.reduce((a, m) => {
        const tg = WT.weeklyTarget(m) || 1;
        return a + WT.clamp((tg - (ctx.weekly[m] || 0)) / tg, -0.5, 1);
      }, 0) / ms.length;
      let sc = need;
      const done = ms.reduce((a, m) => a + (ctx.weekly[m] || 0), 0), target = ms.reduce((a, m) => a + WT.weeklyTarget(m), 0);
      const plural = ['legs', 'push', 'pull'].includes(k);
      if (need >= 0.55) r.push({ v: need * 0.6, text: done < 1 ? `Your ${AREA_NAME[k]} ${plural ? 'haven’t' : 'hasn’t'} been trained yet this week.` : `Your ${AREA_NAME[k]} ${plural ? 'are' : 'is'} furthest behind this week's target, so ${plural ? 'they come' : 'it comes'} first.` });
      const hot30 = share(ms, (m) => (recent30[m] || 0) >= 2);
      const hot48 = share(ms, (m) => (ctx.fatigue[m] || 0) >= 4);
      const fried = share(ms, (m) => (ctx.fatigue[m] || 0) >= 8);
      sc -= hot30 * 1.0 + hot48 * 0.5 + fried * 0.6;
      const lastT = Math.max(0, ...ms.map((m) => muscleLast[m] || 0));
      const since = lastT ? (now - lastT) / DAY : Infinity;
      if (hot30 + hot48 < 0.15 && since >= 2 && since < 60) add(0.3, `Your ${AREA_NAME[k]} ${plural ? 'were' : 'was'} last trained ${Math.floor(since)} days ago, so ${plural ? 'they’re' : 'it’s'} recovered.`);
      // Overlap with the last session by muscle, not by name: after an upper-body day, push and pull days repeat the
      // same muscles just as much as another upper day would. A repeated full body counts half once 48 h have passed.
      if (lastStrength && hoursSinceStrength < 24 * 5) {
        const overlap = lastStrength.type === k ? 1 : ms.reduce((a, m) => a + Math.min(1, (lastSets[m] || 0) / 3), 0) / ms.length;
        // …but never three full-body sessions in a row
        const fullTwice = k === 'full' && strengthSessions.slice(-2).length === 2 && strengthSessions.slice(-2).every((x) => x.type === 'full');
        sc -= 0.7 * overlap * (k === 'full' && hoursSinceStrength >= 48 && !fullTwice ? 0.5 : 1);
      }
      // Longer-term balance (14 days, needs enough sets to mean something)
      if (bal.upperShare != null && bal.total >= 20 && bal.strengthSessions >= 3) {
        const u = bal.upperShare;
        if (u > 0.72 && (k === 'lower' || k === 'legs')) {
          sc += Math.min(0.6, (u - 0.62) * 2.5);
          add(0.9, `Your last two weeks leaned heavily toward upper body, so this evens it out with lower body.`);
        } else if (u > 0.72 && ['upper', 'push', 'pull'].includes(k)) sc -= Math.min(0.3, (u - 0.62) * 1.2);
        else if (u < 0.45 && ['upper', 'push', 'pull'].includes(k)) {
          sc += Math.min(0.6, (0.55 - u) * 2.5);
          add(0.9, `Your last two weeks leaned heavily toward lower body, so this evens it out with upper body.`);
        } else if (u < 0.45 && (k === 'lower' || k === 'legs')) sc -= Math.min(0.3, (0.55 - u) * 1.2);
      }
      if (bal.pushShare != null && bal.push + bal.pull >= 12 && bal.strengthSessions >= 3) {
        const ps = bal.pushShare;
        if (ps > 0.62 && k === 'pull') {
          sc += Math.min(0.5, (ps - 0.5) * 2.5);
          add(0.8, `You've done more pushing than pulling over the last two weeks — a pull session evens it out.`);
        } else if (ps < 0.38 && k === 'push') {
          sc += Math.min(0.5, (0.5 - ps) * 2.5);
          add(0.8, `You've done more pulling than pushing over the last two weeks — a push session evens it out.`);
        }
      }
      // Split style: the split you follow gets a small nudge; with no clear style, the weekly frequency decides
      if (style && STYLE_OF[k] === style) {
        sc += 0.2;
        add(0.15, `Keeps your ${style === 'ppl' ? 'push / pull / legs' : 'upper / lower'} rotation going.`);
      } else if (!style) {
        // With no settled split, 3–4 sessions a week favour sessions that reach each muscle about twice a week
        // (full body or upper / lower); push / pull / legs at that frequency trains each muscle once.
        if (goalS >= 5 && STYLE_OF[k] === 'ppl') sc += 0.06;
        else if (goalS >= 3 && goalS < 5 && STYLE_OF[k] === 'ppl') sc -= 0.3;
        else if (goalS >= 3 && goalS < 5 && (STYLE_OF[k] === 'ul' || k === 'full')) {
          sc += k === 'full' ? 0.15 : 0.3;
          add(0.2, `At ${goalS} sessions a week, ${k === 'full' ? 'full-body sessions train' : 'alternating upper and lower body trains'} each muscle about twice a week.`);
        }
      }
      // A split only works if its cycle fits the week: push / pull / legs needs 3 sessions, upper / lower 2.
      // With fewer planned, that split would leave an area untrained for the whole week.
      const cycle = STYLE_OF[k] === 'ppl' ? 3 : STYLE_OF[k] === 'ul' ? 2 : 1;
      if (goalS < cycle) sc -= 0.5;
      if (k === 'legs' && style !== 'ul') sc += 0.03;
      if (k === 'lower' && style === 'ul') sc += 0.03;
      if (k === 'full') {
        // Full body earns its place: low weekly frequency, a long break, or one session left for several areas
        sc -= 0.1;
        if (goalS <= 2) {
          sc += goalS === 1 ? 0.6 : 0.45;
          add(0.6, `With ${goalS} strength session${goalS === 1 ? '' : 's'} a week planned, a full-body session covers every area each time.`);
        }
        if (hoursSinceStrength >= 72 && hoursSinceStrength < 24 * 30) {
          sc += 0.15;
          add(0.5, `It's been ${Math.floor(hoursSinceStrength / 24)} days since your last strength session, so every area is recovered.`);
        }
        if (remainingS === 1 && an.due.length >= 3) {
          sc += 0.25;
          add(0.7, `One workout is left this week and ${groupList(an.due.slice(0, 3)).toLowerCase()} are all behind — full body covers them together.`);
        }
      }
      if (k === pref) sc += 0.1;
      scores[k] = WT.round(sc, 3);
      why[k] = r;
    });
    const ranked = STRENGTH_TYPES.slice().sort((a, b) => scores[b] - scores[a]);
    let type = ranked[0];
    const best = scores[type];
    const strengthBlocked = liftedToday || best < -0.35;

    /* ── Cardio / runs ── */
    const runRate = goalR > 0 ? (goalR - runs7) / daysLeft : 0;
    const strRate = remainingS / daysLeft;
    const gainingFat = bodyOn && body && body.scenario === 'gaining-fat' && bodyAdj.conditioning;
    const resistanceFirst = bodyOn && body && bodyAdj.resistanceFirst;
    const tie = Math.abs(runRate - strRate) < 1e-9;
    if (runsBehind) {
      let runWhy = null;
      if (liftedToday) runWhy = 'You already lifted today — a run fits better than a second strength session.';
      else if (strengthBlocked) runWhy = 'The muscles every strength option would train are still recovering — a run keeps you moving.';
      else if (!strengthBehind) runWhy = `You've done your ${goalS} workouts this week.`;
      else if (runRate > strRate + 1e-9) runWhy = `Runs are furthest behind for the days left this week (${goalR - runs7} run${goalR - runs7 === 1 ? '' : 's'}, ${remainingS} workout${remainingS === 1 ? '' : 's'}, ${daysLeft} day${daysLeft === 1 ? '' : 's'}).`;
      else if (tie && !resistanceFirst && hoursSinceStrength < 30 && hoursSinceRun >= 48 && best < 0.45) runWhy = 'Runs and workouts are equally behind and you lifted yesterday, so today alternates to a run.';
      if (runWhy) {
        const reasons = [];
        if (goalS + goalR > 6) reasons.push(`${goalS} workouts and ${goalR} runs a week leave little room for rest days, so some runs may not fit — Settings → Weekly goals can change the plan.`);
        return out({ type: 'cardio', kind: 'run', reason: `${runWhy} ${runs7} of ${goalR} runs this week.`, reasons });
      }
    }
    // Weekly goals met → optional session, nothing is due
    if (!strengthBehind && !runsBehind) {
      if (gainingFat && bal.cardioSessions === 0 && hoursSinceStrength >= 20)
        return out({ type: 'cardio', kind: 'cardio', reason: `You've met this week's goals. If you want to do more, an optional conditioning session fits — you've had no cardio in 14 days.`, reasons: ['Your weight (measured) and the scale’s body-fat estimate have both risen over 4 weeks. Scale body-fat readings are rough estimates; nutrition matters more for this trend than extra exercise, and your strength training stays unchanged.'] });
      return out({ type: ranked[0], kind: 'recovery', reason: `You've met this week's goals (${strength7} workouts${goalR ? `, ${runs7} runs` : ''}). Rest, or train lightly if you feel like it.`, reasons: [`If you do train: ${WT.typeName(ranked[0])} fits best right now.`] });
    }

    // Lifted today with no run due → rest; the alternative would be training the same muscles twice
    if (liftedToday || (strengthBlocked && hoursSinceStrength < 20)) {
      return out({ type: type, kind: 'recovery', reason: liftedToday ? 'You already did a strength session today. Rest, walk or stretch — the next session will build on it.' : 'Every strength option overlaps muscles you trained in the last day — a run, conditioning or rest lets you recover.' });
    }
    /* ── Strength: explain the choice ── */
    const reasons = [];
    let reason;
    // Learned preference: a type you keep choosing instead of the suggestion (needs 3+ times)
    const ad = p.adaptive !== false ? WT.adaptStats() : null;
    const learned = ad && ad.preferredType && ad.preferredType !== type && WT.WORKOUT_TYPES.some((x) => x.id === ad.preferredType) && SPLIT_MUSCLES[ad.preferredType] && !SPLIT_MUSCLES[ad.preferredType].some((m) => (ctx.fatigue[m] || 0) >= 8);
    if (learned) {
      type = ad.preferredType;
      reason = `You've often chosen ${WT.typeName(type)} over the suggestion, so Forge suggests it.`;
    } else {
      const own = why[type].slice().sort((a, b) => b.v - a.v);
      // Name what the other options were up against when that is what decided it
      const recentOther = lastStrength && lastStrength.type !== type && hoursSinceStrength < 48 && SPLIT_MUSCLES[lastStrength.type] ? lastStrength.type : null;
      if (own.length) reason = own[0].text;
      else reason = `${WT.typeName(type)} scores best on weekly volume and recovery right now.`;
      own.slice(1, 3).forEach((x) => reasons.push(x.text));
      if (recentOther && !own.some((x) => /recovered/.test(x.text))) reasons.push(`Your last session (${WT.typeName(lastStrength.type)}, ${WT.fmtRelDay(lastStrength.startedAt).toLowerCase()}) trained different muscles.`);
      if (an.recovering.length) reasons.push(`Your ${groupList(an.recovering.slice(0, 2)).toLowerCase()} may benefit from more recovery.`);
    }
    if (resistanceFirst && runsBehind) reasons.push('Your weight is trending down, so resistance training stays first to help keep muscle.');

    /* ── Session demand ── */
    let load = 'normal';
    const sets = (from, to) => WT.db.history.filter((s) => { const ts = t(s); return ts > now - from * DAY && ts <= now - to * DAY && s.type !== 'cardio'; }).reduce((a, s) => a + ((s.totals && s.totals.sets) || 0), 0);
    const sets7 = sets(7, 0);
    const prior = WT.db.history.filter((s) => { const ts = t(s); return ts > now - 35 * DAY && ts <= now - 7 * DAY && s.type !== 'cardio'; });
    // Average week over the history that exists (up to 4 weeks) — dividing by 4 with only 2 weeks logged
    // would halve "typical" and make every normal week look like a spike
    const first = strengthSessions.length ? t(strengthSessions[0]) : now;
    const priorWeeks = WT.clamp((now - 7 * DAY - first) / (7 * DAY), 1, 4);
    const typical = prior.length >= 3 ? Math.round(sets(35, 7) / priorWeeks) : null;
    const tr = B && B.training ? B.training() : null;
    if (bodyOn && bodyAdj.volumeFactor < 1) {
      load = 'light';
      const st = body.strength || {};
      reasons.unshift(st.status === 'declining' ? `${st.down} of ${st.n} tracked lifts dipped over the last 3 weeks while you trained regularly — today is a lighter session.` : 'Several recent exercises fell short of their rep targets while you trained regularly — today is a lighter session.');
    } else if (typical >= 15 && sets7 >= typical * 1.35 && sets7 - typical >= 10) {
      load = 'light';
      reasons.unshift(`Your last 7 days had ${sets7} sets, about ${Math.round((sets7 / typical - 1) * 100)}% more than your typical week (~${typical}), so today is a lighter session.`);
    } else if (streak >= streakLimit - 1) {
      load = 'light';
      reasons.unshift(`This would be your ${streak + (trainedToday ? 0 : 1)}${streak + (trainedToday ? 0 : 1) === 3 ? 'rd' : 'th'} training day in a row, so today is a lighter session.`);
    } else if (tr && tr.hardShare != null && tr.hardShare >= 0.6) {
      load = 'light';
      reasons.unshift(`You rated ${Math.round(tr.hardShare * 100)}% of recently rated exercises as hard, so today is a lighter session.`);
    } else if (hoursSinceStrength >= 72 && hoursSinceStrength < 24 * 14 && typical != null && sets7 < typical * 0.7 && !(body && body.strength && body.strength.status === 'declining')) {
      load = 'hard';
      reasons.push(`You're rested (${Math.floor(hoursSinceStrength / 24)} days since lifting) and below your typical weekly volume (${sets7} vs ~${typical} sets), so a fuller session fits.`);
    }
    if (duration) reasons.push(`Your recent workouts run about ${duration} minutes, so the plan is sized to fit.`);
    if (trainedToday) reasons.push('You already trained today — keep it short if you go again.');
    // A close runner-up is worth naming, so the choice doesn't look like the only option
    const alt = ranked.find((k) => k !== type && scores[k] >= scores[type] - 0.15 && !(lastStrength && lastStrength.type === k && hoursSinceStrength < 48));
    const shown = reasons.slice(0, alt ? 4 : 5);
    if (alt) shown.push(`${WT.typeName(alt)} would also be a reasonable choice today.`);
    return out({ type, kind: 'strength', reason, reasons: shown, load, scores, alt: alt || null });
  };
})();
