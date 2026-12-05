/* Workout descriptions: deterministic, rule-based explanation of a workout (Agent 3).
 * See docs/ENHANCEMENT_CONTRACT.md. Pure logic — no DOM, no randomness, no clock, no writes.
 *
 * WT.describeWorkout(workout) → { purpose, selection, focus, tags, bio } built only from the workout's own
 * facts: the exercises in it (muscles, pattern, category, load), each item's set type, rep range, rest,
 * superset letter and technique. Every sentence is composed from those facts, so a plan edited by the user
 * (swap, add, remove, reorder, change a set type) gets a matching description on the next render. Nothing
 * here claims a reason the generator did not use (recovery, history, goals stay in `workout.notes`).
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});

  const LOAD = { db: 'dumbbell', bb: 'barbell', cable: 'cable', machine: 'machine', kb: 'kettlebell', mb: 'medicine-ball' };
  const BODYWEIGHT = ['bw', 'bwl', 'time'];
  /** Areas: arm and leg muscles stand alone (a push day needs triceps named), the rest by group. */
  const OWN_AREA = ['biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'adductors'];
  const TYPE_LEAD = {
    full: 'Full-body session',
    upper: 'Upper-body session',
    lower: 'Lower-body session',
    push: 'Push session',
    pull: 'Pull session',
    legs: 'Leg session',
    chest: 'Chest session',
    back: 'Back session',
    shoulders: 'Shoulder session',
    arms: 'Arm session',
    biceps: 'Biceps session',
    triceps: 'Triceps session',
    core: 'Core session',
    custom: 'Custom session',
  };

  const SINGLE_AREA = ['chest', 'back', 'shoulders', 'arms', 'biceps', 'triceps', 'core'];
  const lc = (s) => String(s || '').toLowerCase();
  const join = (a) => (WT.listJoin ? WT.listJoin(a) : a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const word = (n) => NUM[n] || String(n);
  const muscle = (m) => (WT.muscleName ? WT.muscleName(m) : m);
  const groupOf = (m) => ((WT.MUSCLES || {})[m] || {}).group || m;
  const areaOf = (m) => (OWN_AREA.includes(m) ? m : groupOf(m));
  const areaName = (a) => lc(OWN_AREA.includes(a) || !(WT.GROUPS || {})[a] ? muscle(a) : WT.GROUPS[a]);
  const setCount = (it) => (Array.isArray(it.sets) ? it.sets.length : Math.max(0, +it.sets || 0)) || 1;
  const range = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
  const trackOf = (ex) => (WT.trackType ? WT.trackType(ex) : ex.load === 'cardio' ? 'cardio' : 'weight');
  const isCardioEx = (ex) => trackOf(ex) === 'cardio';
  const isConditioning = (ex) => ex.category === 'cardio' && !isCardioEx(ex);
  const typeOf = (it) => (WT.setTypeOf ? WT.setTypeOf(it) : it.intensity || 'legacy');

  /** Techniques on an item: item-level plus any per-set overrides (contract: item.technique / set.tech). */
  function techniquesOf(it) {
    const out = [];
    const add = (t) => t && t.id && !out.some((x) => (WT.techSig ? WT.techSig(x) === WT.techSig(t) : x.id === t.id)) && out.push(t);
    const own = WT.techOf ? WT.techOf(it, null) : it.technique && it.technique.id ? it.technique : null;
    add(own);
    if (Array.isArray(it.sets)) it.sets.forEach((s) => s && s.tech && add(WT.techOf ? WT.techOf(it, s) : s.tech.id !== 'none' ? s.tech : null));
    return out.filter((t) => !WT.TECH || WT.TECH[t.id]);
  }
  const techParams = (t) => Object.assign({}, ((WT.TECH || {})[t.id] || {}).params || {}, t.params || {});

  /** The rep range an item is prescribed (session items carry their sets as an array). */
  function repsOf(it, ex) {
    let lo = +it.repMin, hi = +it.repMax;
    if (!(lo > 0)) lo = ex.repMin;
    if (!(hi >= lo)) hi = Math.max(lo, ex.repMax || lo);
    return [lo, hi];
  }

  /** Training-quality bucket of one item's sets, from its set type and its actual rep range. */
  function bucketOf(it, ex) {
    if (isCardioEx(ex) || isConditioning(ex)) return 'conditioning';
    const t = typeOf(it);
    if (t === 'heavy') return 'strength';
    if (t === 'burnout') return 'endurance';
    if (t === 'drop' || t === 'buildup' || t === 'regular') return 'hypertrophy';
    if (trackOf(ex) === 'time' || ex.unit === 'sec') return 'endurance'; // holds are timed endurance work
    const [lo, hi] = repsOf(it, ex);
    const mid = (lo + hi) / 2;
    return hi <= 6 ? 'strength' : mid >= 15 ? 'endurance' : 'hypertrophy';
  }

  /** Every fact the sentences are built from. Exposed (read-only) for tests. */
  function facts(workout) {
    const items = ((workout && workout.exercises) || []).map((it) => ({ it, ex: WT.ex ? WT.ex(it.exId) : null })).filter((x) => x.ex);
    const type = (workout && workout.type) || 'custom';
    // In a cardio session every supporting piece (jumps, slams, carries…) is conditioning work
    const condOf = (ex) => isConditioning(ex) || (type === 'cardio' && !isCardioEx(ex));
    const lifts = items.filter((x) => !isCardioEx(x.ex) && !condOf(x.ex));
    const cardio = items.filter((x) => isCardioEx(x.ex));
    const cond = items.filter((x) => condOf(x.ex));
    // Set-weighted training emphasis (resistance work only; cardio pieces counted separately)
    const buckets = { strength: 0, hypertrophy: 0, endurance: 0 };
    const sets = { heavy: 0, regular: 0, burnout: 0, standard: 0, drop: 0, buildup: 0, legacy: 0 };
    lifts.forEach(({ it, ex }) => {
      const n = setCount(it);
      buckets[bucketOf(it, ex)] += n;
      sets[typeOf(it)] = (sets[typeOf(it)] || 0) + n;
    });
    const liftSets = lifts.reduce((a, x) => a + setCount(x.it), 0);
    // Muscles: primaries weighted by sets (resistance work; conditioning only when there is nothing else)
    const area = {};
    const prim = {};
    const sec = {};
    (lifts.length ? lifts : cond).forEach(({ it, ex }) => {
      const n = setCount(it);
      if (ex.primary !== 'cardio') {
        area[areaOf(ex.primary)] = (area[areaOf(ex.primary)] || 0) + n;
        prim[ex.primary] = (prim[ex.primary] || 0) + n;
      }
      ex.secondary.forEach((m) => m !== 'cardio' && (sec[m] = (sec[m] || 0) + 1));
    });
    const byWeight = (o) => Object.keys(o).sort((a, b) => o[b] - o[a] || (a < b ? -1 : 1));
    const supersets = [];
    (WT.groupBlocks ? WT.groupBlocks(items.map((x) => x.it)) : []).forEach((b) => {
      if (b.length > 1) supersets.push({ letter: b[0].superset, items: b.map((it) => ({ it, ex: WT.ex(it.exId) })).filter((x) => x.ex) });
    });
    const techs = [];
    items.forEach(({ it, ex }) => techniquesOf(it).forEach((t) => techs.push({ t, it, ex })));
    return { type, items, lifts, cardio, cond, buckets, sets, liftSets, area, areas: byWeight(area), prim, prims: byWeight(prim), sec, supersets, techs };
  }

  /** Strength / hypertrophy / endurance emphasis from the set-weighted buckets. */
  function emphasisOf(f) {
    const b = f.buckets;
    const total = b.strength + b.hypertrophy + b.endurance;
    if (!total) return { key: null, total };
    const order = ['strength', 'hypertrophy', 'endurance'].sort((x, y) => b[y] - b[x]);
    const top = order[0], second = order[1];
    const share = b[top] / total;
    const mixed = share < 0.6 && b[second] / total >= 0.3;
    return { key: mixed ? top + '+' + second : top, top, second, share, total, mixed };
  }

  /** The rep range most sets of a list use (by sets; timed work excluded) — "8–12", "15–20"… */
  function commonRange(list) {
    const tally = {};
    list
      .filter((x) => trackOf(x.ex) !== 'time' && x.ex.unit !== 'sec')
      .forEach((x) => {
        const k = range(...repsOf(x.it, x.ex));
        tally[k] = (tally[k] || 0) + setCount(x.it);
      });
    const keys = Object.keys(tally).sort((a, b) => tally[b] - tally[a] || (a < b ? -1 : 1));
    return keys[0] || '';
  }
  const ofType = (f, t) => f.lifts.filter((x) => typeOf(x.it) === t);
  const ofBucket = (f, k) => f.lifts.filter((x) => bucketOf(x.it, x.ex) === k);

  /* ───────── Purpose ───────── */
  function targetsPhrase(f) {
    // A single-area session (shoulders, back, core, arms…) names its muscles; otherwise the areas.
    const groups = [...new Set(f.prims.map(groupOf))];
    const byMuscle = f.prims.length > 1 && (groups.length === 1 || SINGLE_AREA.includes(f.type));
    const keys = byMuscle ? f.prims : f.areas;
    const nm = keys.slice(0, 4).map(byMuscle ? (m) => lc(muscle(m)) : areaName);
    return keys.length > 4 ? nm.join(', ') + ' and more' : join(nm);
  }
  function helpersPhrase(f) {
    // Secondary muscles worked by at least two exercises that are not trained directly here
    const helpers = Object.keys(f.sec)
      .filter((m) => f.sec[m] >= 2 && !f.prim[m] && !['core', 'cardio'].includes(groupOf(m)) && m !== 'forearms')
      .sort((a, b) => f.sec[b] - f.sec[a] || (a < b ? -1 : 1))
      .slice(0, 2);
    return helpers.length ? `, with ${join(helpers.map((m) => lc(muscle(m))))} assisting` : '';
  }
  function emphasisSentence(f) {
    const e = emphasisOf(f);
    if (!e.key) return '';
    const s = f.sets;
    const R = (k) => commonRange(ofBucket(f, k));
    const label = {
      strength: () => (s.heavy ? `heavy ${commonRange(ofType(f, 'heavy')) || '5–8'}-rep sets` : `low-rep ${R('strength')} sets`),
      hypertrophy: () => (R('hypertrophy') ? `${R('hypertrophy')}-rep work` : 'moderate-rep work'),
      endurance: () => (R('endurance') ? `${R('endurance')}-rep work` : 'timed holds'),
    };
    const NAME = { strength: 'strength', hypertrophy: 'hypertrophy', endurance: 'muscular endurance' };
    let out;
    if (e.mixed) out = `Sets split between ${label[e.top]()} (${f.buckets[e.top]}) and ${label[e.second]()} (${f.buckets[e.second]}): a mix of ${NAME[e.top]} and ${NAME[e.second]}`;
    else if (e.top === 'strength') out = `${cap(label.strength())} make up ${f.buckets.strength} of ${f.liftSets} sets, so it is strength-oriented`;
    else if (e.top === 'hypertrophy') out = `Mostly ${label.hypertrophy()} — a hypertrophy (muscle-building) emphasis`;
    else out = `Mostly ${label.endurance()} — a muscular-endurance emphasis`;
    const extra = [];
    const idx = (pred) => f.lifts.map((x, i) => (pred(typeOf(x.it)) ? i : -1)).filter((i) => i >= 0);
    const heavyAt = idx((t) => t === 'heavy'), restAt = idx((t) => t !== 'heavy'), burnAt = idx((t) => t === 'burnout'), notBurnAt = idx((t) => t !== 'burnout');
    const first = heavyAt.length && (!restAt.length || Math.max(...heavyAt) < Math.min(...restAt));
    const last = burnAt.length && (!notBurnAt.length || Math.min(...burnAt) > Math.max(...notBurnAt.filter((i) => typeOf(f.lifts[i].it) !== 'drop')));
    if (s.heavy && !/strength/.test(e.key)) extra.push(`${plural(s.heavy, 'heavy set')}${first ? ' up front' : ''}`);
    if (s.burnout && !/endurance/.test(e.key)) extra.push(`${plural(s.burnout, 'burnout')}${last ? ' to finish' : ''}`);
    return out + (extra.length ? `, with ${join(extra)}` : '') + '.';
  }
  function cardioPurpose(f) {
    const main = f.cardio[0];
    const mins = (x) => range(+x.it.repMin || x.ex.repMin, +x.it.repMax || x.ex.repMax);
    const extras = f.cardio.slice(1).length + f.cond.length + f.lifts.length;
    const interval = main && /interval/i.test(main.ex.id + main.ex.name);
    let s = main
      ? `Cardio session built around ${mins(main)} min of ${lc(main.ex.name)}${interval && !/interval/i.test(main.ex.name) ? ' (intervals)' : ''}`
      : `Conditioning session of ${plural(f.cond.length + f.lifts.length, 'circuit-style exercise')}`;
    if (main && extras) s += `, plus ${plural(extras, 'conditioning piece')}`;
    s += '.';
    const goal = interval ? 'aerobic capacity and speed' : main ? 'aerobic base' : 'work capacity';
    const extra = main && f.cond.length ? ', with full-body conditioning on top' : '';
    return `${s} The goal is ${goal}${extra}.`;
  }
  function purpose(f) {
    if (!f.items.length) return 'No exercises yet — add one to see what this session trains.';
    if (f.type === 'cardio' || (f.cardio.length && !f.lifts.length)) return cardioPurpose(f);
    const lead = TYPE_LEAD[f.type] || 'Session';
    let first;
    if (f.items.length === 1) {
      const x = f.items[0];
      first = `A single-exercise session: ${x.ex.name} for ${lc(muscle(x.ex.primary))}${helpersPhrase(f)}.`;
    } else if (['full', 'upper', 'lower'].includes(f.type) && f.areas.length >= 3) {
      // Distribution: how the sets are spread across areas
      const top = f.areas.slice(0, 4);
      const more = f.areas.length - top.length;
      first = `${lead}: ${f.liftSets} sets spread across ${join(top.map((a) => `${areaName(a)} (${f.area[a]})`))}${more ? `, plus ${plural(more, 'more area')}` : ''}.`;
    } else if (f.areas.length === 1 && lc(TYPE_LEAD[f.type] || '').startsWith(areaName(f.areas[0]).replace(/s$/, ''))) {
      first = `${lead}: every exercise targets the ${areaName(f.areas[0])}${helpersPhrase(f)}.`;
    } else first = `${lead} for ${targetsPhrase(f)}${helpersPhrase(f)}.`;
    const out = [first, emphasisSentence(f)];
    if (f.cond.length && f.type !== 'cardio') out.push(`${f.cond.length === 1 ? 'A conditioning finisher' : `${cap(word(f.cond.length))} conditioning pieces`} add${f.cond.length === 1 ? 's' : ''} a cardio element.`);
    else if (f.cardio.length) out.push(`${cap(lc(f.cardio[0].ex.name))} adds aerobic work.`);
    return out.filter(Boolean).join(' ');
  }

  /* ───────── Selection ───────── */
  function patternName(p) {
    return lc((WT.PATTERNS || {})[p] || p);
  }
  function pairKind(a, b) {
    const pa = a.primary, pb = b.primary;
    const ga = groupOf(pa), gb = groupOf(pb);
    const set = [pa, pb].sort().join('/');
    if (set === 'biceps/triceps') return { k: 'opposing', label: 'biceps with triceps' };
    if (set === 'hamstrings/quads') return { k: 'opposing', label: 'quads with hamstrings' };
    if ((ga === 'chest' && gb === 'back') || (ga === 'back' && gb === 'chest')) return { k: 'opposing', label: 'chest with back' };
    if (pa === pb) return { k: 'same', label: lc(muscle(pa)) };
    if (ga === gb) return { k: 'group', label: lc(WT.GROUPS[ga] || ga) };
    return { k: 'other', label: `${areaName(areaOf(pa))} with ${areaName(areaOf(pb))}` };
  }
  function supersetSentence(f) {
    const ss = f.supersets.filter((s) => s.items.length >= 2);
    if (!ss.length) return '';
    const kinds = ss.map((s) => pairKind(s.items[0].ex, s.items[1].ex));
    if (ss.length === 1) {
      const s = ss[0], k = kinds[0];
      const names = s.items.map((x) => x.ex.name);
      const tail = { opposing: 'opposing muscles, so each recovers while the other works', other: 'non-competing muscles, which saves rest time', group: `two different ${k.label} muscles back to back`, same: `${k.label} twice in a row for extra fatigue` }[k.k];
      return `Superset ${s.letter} pairs ${join(names)} (${k.label}): ${tail}.`;
    }
    const opp = kinds.filter((k) => k.k === 'opposing');
    const non = kinds.filter((k) => k.k === 'other');
    const rest = kinds.length - opp.length - non.length;
    const bits = [];
    const cnt = (n) => (n === kinds.length ? (n === 2 ? 'both' : 'all') : word(n));
    const v = (n, one, many) => (n === 1 && n !== kinds.length ? one : many);
    if (opp.length) bits.push(`${cnt(opp.length)} ${v(opp.length, 'pairs', 'pair')} opposing muscles (${join([...new Set(opp.map((k) => k.label))])})`);
    if (non.length) bits.push(`${cnt(non.length)} ${v(non.length, 'pairs', 'pair')} non-competing areas`);
    if (rest) bits.push(`${cnt(rest)} ${v(rest, 'stacks', 'stack')} the same area`);
    return `${cap(word(ss.length))} supersets: ${join(bits)} to save time.`;
  }
  function equipmentSentence(f) {
    const all = f.lifts.concat(f.cond);
    if (!all.length) return '';
    if (all.every((x) => BODYWEIGHT.includes(x.ex.load) || x.ex.load === 'cardio')) return 'Everything is bodyweight, so no equipment is needed.';
    const loads = {};
    all.forEach((x) => LOAD[x.ex.load] && (loads[LOAD[x.ex.load]] = (loads[LOAD[x.ex.load]] || 0) + 1));
    const keys = Object.keys(loads).sort((a, b) => loads[b] - loads[a] || (a < b ? -1 : 1));
    const bw = all.filter((x) => BODYWEIGHT.includes(x.ex.load)).length;
    if (!keys.length) return '';
    return `Loading is mostly ${join(keys.slice(0, 2))}${bw ? ` with ${plural(bw, 'bodyweight move')}` : ''}.`;
  }
  function editsSentence(f) {
    const sw = f.items.filter((x) => (x.it.why || [])[0] === 'Swapped in').length;
    const add = f.items.filter((x) => (x.it.why || [])[0] === 'Added by you').length;
    const bits = [];
    if (sw) bits.push(`${plural(sw, 'exercise')} you swapped in`);
    if (add) bits.push(`${plural(add, 'exercise')} you added`);
    return bits.length ? `Includes ${join(bits)}.` : '';
  }
  function compositionSentence(f) {
    const comp = f.lifts.filter((x) => x.ex.category === 'compound');
    const iso = f.lifts.filter((x) => x.ex.category === 'isolation');
    const first = f.items[0];
    const pats = (list) => [...new Set(list.map((x) => patternName(x.ex.pattern)))];
    if (f.items.length === 1) return `${first.ex.name} is a${/^[aeiou]/i.test(first.ex.category) ? 'n' : ''} ${first.ex.category} ${patternName(first.ex.pattern)} movement.`;
    if (f.type === 'full') {
      // Full body: how the main patterns are covered
      const has = (g) => f.lifts.some((x) => groupOf(x.ex.primary) === g);
      const covered = ['legs', 'chest', 'back'].filter(has);
      const cover = covered.length === 3 ? 'Covers the lower body, a press and a pull' : covered.length ? `Covers ${join(covered.map((g) => lc(WT.GROUPS[g])))}` : 'Covers several areas';
      const parts = [];
      if (comp.length) parts.push(`${plural(comp.length, 'compound lift')} (${join(pats(comp).slice(0, 3))})`);
      if (iso.length) parts.push(`${plural(iso.length, 'isolation move')} for ${join([...new Set(iso.map((x) => areaName(areaOf(x.ex.primary))))].slice(0, 3))}`);
      return `${cover}${parts.length ? ': ' + join(parts) : ''}.`;
    }
    const opener = first.ex.name;
    if (comp.length && iso.length) {
      const isoT = [...new Set(iso.map((x) => lc(muscle(x.ex.primary))))].slice(0, 3);
      return `${opener} opens; ${plural(comp.length, 'compound')} (${join(pats(comp).slice(0, 3))}) build${comp.length === 1 ? 's' : ''} the base and ${plural(iso.length, 'isolation move')} target${iso.length === 1 ? 's' : ''} ${join(isoT)}.`;
    }
    if (comp.length) return `All ${plural(comp.length, 'compound movement')} (${join(pats(comp).slice(0, 4))}), opening with ${opener}.`;
    if (iso.length) return `${cap(plural(iso.length, 'isolation exercise'))} cover${iso.length === 1 ? 's' : ''} ${join(pats(iso).slice(0, 4))}${pats(iso).length >= 3 ? ', training the area from several angles' : ''}.`;
    return '';
  }
  function cardioSelection(f) {
    const main = f.cardio[0];
    const others = f.cardio.slice(1).concat(f.cond, f.lifts);
    const bits = [];
    if (main) bits.push(`${main.ex.name} comes first as the main piece`);
    if (others.length) {
      const pats = [...new Set(others.map((x) => (x.ex.pattern === 'plyo' ? 'jumping' : x.ex.pattern === 'conditioning' ? 'conditioning' : patternName(x.ex.pattern))))];
      const nm = others.slice(0, 3).map((x) => x.ex.name);
      bits.push(`${others.length > 3 ? nm.join(', ') + ' and more' : join(nm)} add ${join(pats)} work`);
    }
    return bits.length ? `${cap(join(bits))}.` : '';
  }
  function selection(f) {
    if (!f.items.length) return 'Nothing has been selected yet.';
    const out = [];
    const cardioDay = f.type === 'cardio' || (f.cardio.length && !f.lifts.length);
    if (cardioDay) out.push(cardioSelection(f));
    else out.push(compositionSentence(f));
    const eq = equipmentSentence(f);
    const bwOnly = /bodyweight, so/.test(eq);
    const ss = supersetSentence(f);
    out.push(ss || (cardioDay && !bwOnly ? '' : eq));
    out.push(editsSentence(f) || (ss && bwOnly ? eq : ''));
    return out.filter(Boolean).slice(0, 3).join(' ');
  }

  /* ───────── Execution focus ───────── */
  const names = (list, n) => {
    const u = [...new Set(list.map((x) => x.ex.name))];
    const k = n || 2;
    return u.length > k ? u.slice(0, k).join(', ') + ' and others' : join(u);
  };
  function techSentence(t, ex) {
    const p = techParams(t);
    const n = ex.name;
    switch (t.id) {
      case 'slow-neg':
        return `Slow negatives on ${n}: take ${p.ecc || 4} s to lower each rep, under control all the way.`;
      case 'pause':
        return `Pause reps on ${n}: hold ${p.pause || 2} s ${p.at === 'mid' ? 'mid-range' : 'at the ' + (p.at || 'bottom')} without bouncing.`;
      case 'tempo':
        return `Tempo ${p.tempo || '3-1-1-0'} on ${n}: count each phase (down-pause-up-pause), no momentum.`;
      case 'partial':
        return `Partials on ${n}: stay in the ${p.rom || 'lengthened'} part of the range and keep tension on.`;
      case 'rest-pause':
        return `Rest-pause on ${n}: after the main set, rest ${p.rest || 15} s and add ${word(p.mini || 2)} mini-set${(p.mini || 2) === 1 ? '' : 's'} at the same weight.`;
      case 'mech-drop':
        return `Mechanical drop on ${n}: ${Array.isArray(p.seq) && p.seq.length ? `move ${p.seq.join(' → ')}` : 'switch to an easier variation'} at the same weight with no rest.`;
      default:
        return '';
    }
  }
  function focus(f) {
    if (!f.items.length) return 'Add exercises to see what to focus on.';
    // Candidates in priority order; the first three are kept. Techniques and burnouts come first because they
    // change how the reps are done; the generic fallbacks only fill space that's left.
    const out = [];
    const seen = new Set();
    const tech = [];
    f.techs.forEach(({ t, ex }) => {
      if (seen.has(t.id)) return;
      seen.add(t.id);
      tech.push(techSentence(t, ex));
    });
    // More than two techniques: one compact sentence so nothing else is crowded out
    if (tech.length > 2) out.push(`Techniques: ${join(f.techs.filter((x, i, a) => a.findIndex((y) => y.t.id === x.t.id) === i).map(({ t, ex }) => `${lc(WT.techLabel ? WT.techLabel(t) : t.id)} on ${ex.name}`))} — follow each one's cue.`);
    else out.push(...tech);
    const of = (t) => ofType(f, t);
    const burn = of('burnout');
    if (burn.length) out.push(`${names(burn)} ${burn.length === 1 ? 'is' : 'are'} higher-rep finishing work (${commonRange(burn) || '15–20+'} reps): ${burn.some((x) => trackOf(x.ex) === 'weight') ? 'lighter load, ' : ''}short rest, last set near failure.`);
    const heavy = of('heavy');
    if (heavy.length) {
      const rest = Math.max(...heavy.map((x) => +x.it.rest || 0));
      const rs = rest >= 90 ? `${Math.round(rest / 30) / 2} min` : `${rest} s`;
      out.push(`Heavy sets (${names(heavy)}): brace, leave 1–2 reps in reserve${rest ? `, rest the full ${rs}` : ''}.`);
    }
    const drop = of('drop');
    if (drop.length) out.push(`Drop set on ${names(drop)}: strip the weight each stage, little or no rest.`);
    const build = of('buildup');
    if (build.length) out.push(`Build-up on ${names(build)}: add weight each stage as the reps fall.`);
    if (f.cardio.length) {
      const main = f.cardio[0];
      const interval = /interval/i.test(main.ex.id + main.ex.name);
      out.push(interval ? `${main.ex.name}: make the hard efforts truly hard and the easy ones easy enough to recover.` : `${main.ex.name}: hold a steady pace you could talk at.`);
    }
    if (f.cond.length) out.push(`${f.type === 'cardio' ? 'Conditioning' : 'The finisher'} (${names(f.cond)}): keep moving with clean reps, and slow down before form breaks.`);
    if (f.supersets.length) out.push('Supersets: go straight from one exercise to the other, then rest.');
    const reg = of('regular');
    if (reg.length && out.length < 2) out.push(`On the ${commonRange(reg) || '8–12'}-rep sets, control the lowering and stop with a rep or two left.`);
    const holds = f.lifts.filter((x) => trackOf(x.ex) === 'time' || x.ex.unit === 'sec');
    if (holds.length && out.length < 3) out.push(`For timed work (${names(holds)}), stay braced and stop when your position slips.`);
    const std = f.lifts.filter((x) => ['standard', 'legacy'].includes(typeOf(x.it)) && !holds.includes(x));
    if (std.length && out.length < 2) out.push(`On ${names(std)}, use the listed reps and keep every rep smooth through a full range.`);
    if (!out.length) out.push('Move with control through a full range of motion on every rep.');
    return out.filter(Boolean).slice(0, 3).join(' ');
  }

  /* ───────── Tags + biometrics (informational only) ───────── */
  function tagsOf(f) {
    const e = emphasisOf(f);
    const t = [];
    if (f.type === 'cardio' || (f.cardio.length && !f.lifts.length)) t.push('cardio');
    else if (e.key) t.push(...e.key.split('+'));
    if (f.supersets.length) t.push('supersets');
    if (f.sets.burnout) t.push('finishers');
    if (f.techs.length) t.push('techniques');
    const all = f.lifts.concat(f.cond);
    if (all.length && all.every((x) => BODYWEIGHT.includes(x.ex.load))) t.push('bodyweight');
    return t;
  }
  function bioNote() {
    try {
      const c = WT.bio && typeof WT.bio.context === 'function' ? WT.bio.context() : null;
      const r = c && c.rhr;
      if (!r || !(r.baseline > 0) || !(r.n >= 14)) return '';
      // 7-day average vs the weeks before it (WT.bio.rhrSummary) — a sustained shift, not one reading.
      const diff = r.diff != null ? r.diff : r.avg7 > 0 ? r.avg7 - r.baseline : null;
      if (diff != null && diff >= 3)
        return 'Resting heart rate has been above your recent baseline lately — informational only; this plan was not changed for it.';
      return '';
    } catch (e) {
      return '';
    }
  }

  /** → { purpose, selection, focus, tags, bio }. Deterministic; reads the workout, never writes it. */
  WT.describeWorkout = function (workout) {
    if (!workout || !Array.isArray(workout.exercises)) return null;
    const f = facts(workout);
    return { purpose: purpose(f), selection: selection(f), focus: focus(f), tags: tagsOf(f), bio: bioNote() };
  };
  /** Internal facts, for tests only. */
  WT.describeWorkout.facts = (w) => {
    const f = facts(w);
    return { emphasis: emphasisOf(f), sets: f.sets, areas: f.areas, prims: f.prims, supersets: f.supersets.length, techs: f.techs.map((x) => x.t.id) };
  };
})();
