/* Techniques: execution methods that coexist with a set type (see docs/ENHANCEMENT_CONTRACT.md).
 * Owned by Agent 2. Helper names WT.TECH / techOf / techSig / techLabel / setTypeOf are fixed. Pure logic — no DOM.
 *
 * Vocabulary
 *   exercise   item.exId                 what you do
 *   variation  item.variation (ex.mods)  a different version of the same exercise (knee push-up, reduced range…)
 *   set type   item.intensity            heavy / regular / burnout / standard / drop / buildup (load + rep range)
 *   technique  item.technique {id,params} HOW the reps are performed (slow negatives, pause, tempo, partials,
 *                                         rest-pause, mechanical drop). Never changes the set type's rep range.
 *   execution  params                    eccentric seconds, pause seconds + position, tempo string, ROM,
 *                                         mini-sets + rest, sequence of variants
 *   per set    set.tech                  override for one set ({id:'none'} = this set without the technique)
 *   mini-sets  set.mini [{r,w?,label?,done?}]  rest-pause / mechanical-drop segments after the main w × r
 * A drop set is the staged `drop` SET TYPE (set.stages), not a technique; choosing "Drop set" in the technique
 * picker sets item.intensity = 'drop'. Techniques never sit on top of drop / build-up sets.
 *
 * Prescription rules (documented, deliberately small):
 *   - A technique never changes sets, rep range or the rest between sets.
 *   - Rest-pause adds its own short mini-set rests (params.rest) inside a set; mechanical drop sets have none.
 *   - Time estimates (WT.techExtraSeconds) account for the slower reps and the mini-sets.
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});

  const KNOWN_TYPES = ['heavy', 'regular', 'burnout', 'standard', 'drop', 'buildup'];
  const POS = { bottom: 'bottom', mid: 'middle', top: 'top' };
  const ROM = {
    lengthened: { name: 'lengthened', cue: 'Work only the stretched half of the range (from the bottom to halfway).' },
    shortened: { name: 'shortened', cue: 'Work only the contracted half of the range (from halfway to the top).' },
    half: { name: 'half range', cue: 'Move through the middle half of the range, under control.' },
    top: { name: 'top half', cue: 'Stay in the top half of the range.' },
    bottom: { name: 'bottom half', cue: 'Stay in the bottom half of the range.' },
  };
  const tt = (ex) => (ex ? WT.trackType(ex) : 'weight');
  const st = (setType) => (setType === 'legacy' || setType == null ? 'regular' : setType);
  const risky = (ex) => (WT.fatigueRisky ? WT.fatigueRisky(ex) : false);
  const has = (ex, tag) => !!(ex && ex.tags && ex.tags.includes(tag));
  const machineLike = (ex) => ex && (ex.load === 'machine' || ex.load === 'cable');

  /**
   * Shared rule: techniques belong on rep-based strength work only — not cardio, not timed holds or seconds-based
   * work, not explosive / plyometric movements, and never on top of a staged drop / build-up set.
   */
  function repBased(ex, setType) {
    if (!ex) return false;
    const t = tt(ex);
    if (t !== 'weight' && t !== 'reps') return false;
    if (ex.unit === 'sec' || ex.category === 'cardio') return false;
    if (has(ex, 'power') || has(ex, 'isometric') || ex.pattern === 'plyo') return false;
    if (KNOWN_TYPES.includes(setType) && WT.STAGED && WT.STAGED[setType]) return false;
    return true;
  }

  /** Default mechanical-drop sequence for an exercise (hardest variant first), or null when there is no sensible one. */
  WT.mechSeq = function (ex) {
    if (!ex) return null;
    const id = ex.id, p = ex.pattern, L = ex.load;
    if (['pushup', 'wide-pushup'].includes(id)) return ['Feet elevated', 'Flat', 'Kneeling'];
    if (['db-bench-press', 'db-incline-press', 'db-decline-press'].includes(id)) return ['Incline', 'Flat', 'Decline'];
    if (p === 'fly' && L === 'db') return ['Fly', 'Squeeze press'];
    if (p === 'fly' && L === 'cable' && ex.primary === 'chest') return ['Fly', 'Cable press'];
    if (p === 'curl' && ['db', 'cable', 'bb'].includes(L)) return ['Reverse grip', 'Hammer grip', 'Palms up'];
    if (p === 'stretch-curl' && L === 'db') return ['Incline curl', 'Seated curl', 'Hammer curl'];
    if (p === 'lateral' && L === 'db') return ['Straight-arm raise', 'Bent-arm raise', 'Upright row'];
    if (p === 'lateral' && L === 'cable') return ['Lateral raise', 'Upright row'];
    if (p === 'pushdown' && L === 'cable') return ['Overhead extension', 'Pushdown'];
    if (p === 'tri-ext' && L === 'db' && /skullcrusher/.test(id)) return ['Skull crusher', 'Close-grip press'];
    if (['pullup', 'neutral-pullup'].includes(id)) return ['Wide grip', 'Neutral grip', 'Chin-up'];
    if (['lat-pulldown', 'wide-grip-pulldown'].includes(id)) return ['Wide grip', 'Close grip', 'Underhand'];
    return null;
  };

  /* ───────── Registry ─────────
   * params: defaults (unchanged from the contract). spec: editable parameters for the picker.
   * setTypes: set types the technique may coexist with ('legacy' history counts as regular).
   * suits(ex, setType): may this technique be used on this exercise at this set type at all (manual or automatic).
   * auto(ex, setType, o): relative odds for the generator (0 = never), o = { pos, fatigued, beginner, superset }.
   */
  WT.TECH = {
    'slow-neg': {
      id: 'slow-neg',
      name: 'Slow negatives',
      params: { ecc: 4 },
      spec: [{ k: 'ecc', type: 'num', label: 'Lowering', unit: 's', min: 2, max: 8 }],
      setTypes: ['heavy', 'regular', 'standard'],
      desc: 'Control the lowering phase for several seconds every rep; lift normally.',
      cue: (p) => `Lower each rep over ${p.ecc} s, then lift normally.`,
      suits(ex, setType) {
        return repBased(ex, setType) && this.setTypes.includes(st(setType));
      },
      auto(ex, setType, o) {
        let v = 1;
        if (st(setType) === 'heavy') v *= 0.5;
        v *= o.pos < 0.6 ? 1.2 : 0.8;
        if (o.fatigued) v *= 0.5;
        return v;
      },
    },
    pause: {
      id: 'pause',
      name: 'Pause reps',
      params: { pause: 2, at: 'bottom' },
      spec: [
        { k: 'pause', type: 'num', label: 'Pause', unit: 's', min: 1, max: 5 },
        { k: 'at', type: 'choice', label: 'Where', options: [['bottom', 'Bottom'], ['mid', 'Middle'], ['top', 'Top']] },
      ],
      setTypes: ['heavy', 'regular', 'standard'],
      desc: 'A dead stop in one position each rep — no bounce, no momentum.',
      cue: (p) => `Pause ${p.pause} s at the ${POS[p.at] || p.at} of every rep — no bounce.`,
      suits(ex, setType) {
        return repBased(ex, setType) && this.setTypes.includes(st(setType));
      },
      auto(ex, setType, o) {
        let v = ex.category === 'compound' ? 1 : 0.6;
        if (st(setType) === 'heavy') v *= ex.category === 'compound' ? 1.3 : 0.6;
        v *= o.pos < 0.6 ? 1.2 : 0.7;
        return v;
      },
    },
    tempo: {
      id: 'tempo',
      name: 'Tempo reps',
      params: { tempo: '3-1-1-0' },
      spec: [{ k: 'tempo', type: 'tempo', label: 'Tempo', parts: ['Down', 'Pause', 'Up', 'Top'] }],
      setTypes: ['regular', 'standard'],
      desc: 'Every rep follows a set rhythm: seconds down – pause – up – pause at the top.',
      cue: (p) => {
        const [a, b, c, d] = String(p.tempo).split('-');
        return `Tempo ${p.tempo}: ${a} s down, ${b} s pause, ${c} s up${+d ? `, ${d} s at the top` : ''}.`;
      },
      suits(ex, setType) {
        return repBased(ex, setType) && this.setTypes.includes(st(setType));
      },
      auto(ex, setType, o) {
        let v = 0.8;
        if (o.beginner) v *= 1.3; // control before load
        v *= o.pos < 0.7 ? 1 : 0.7;
        return v;
      },
    },
    partial: {
      id: 'partial',
      name: 'Partial reps',
      params: { rom: 'lengthened' },
      spec: [{ k: 'rom', type: 'choice', label: 'Range', options: [['lengthened', 'Stretched'], ['shortened', 'Contracted'], ['half', 'Middle'], ['top', 'Top'], ['bottom', 'Bottom']] }],
      setTypes: ['regular', 'burnout', 'standard'],
      desc: 'Reps through part of the range — usually the stretched half, where the muscle is longest.',
      cue: (p) => (ROM[p.rom] || ROM.half).cue,
      suits(ex, setType) {
        if (!repBased(ex, setType) || !this.setTypes.includes(st(setType))) return false;
        if (has(ex, 'spinal-load')) return false;
        return !(risky(ex) && tt(ex) === 'weight');
      },
      auto(ex, setType, o) {
        let v = 0.7;
        if (ex.category === 'isolation') v *= 1.3;
        if (machineLike(ex)) v *= 1.2;
        if (st(setType) === 'burnout') v *= 1.3;
        v *= o.pos >= 0.5 ? 1.4 : 0.4;
        if (o.beginner) v *= 0.3;
        return v;
      },
    },
    'rest-pause': {
      id: 'rest-pause',
      name: 'Rest-pause',
      params: { mini: 2, rest: 15 },
      spec: [
        { k: 'mini', type: 'num', label: 'Mini-sets', unit: '', min: 1, max: 4 },
        { k: 'rest', type: 'num', label: 'Rest between', unit: 's', min: 5, max: 30, step: 5 },
      ],
      mini: true,
      setTypes: ['regular', 'burnout', 'standard', 'heavy'],
      desc: 'Take the set close to failure, rest a few breaths, then squeeze out short mini-sets with the same weight.',
      cue: (p) => `After the set, rest ${p.rest} s and do ${p.mini} mini-set${p.mini === 1 ? '' : 's'} with the same weight.`,
      suits(ex, setType) {
        if (!repBased(ex, setType) || !this.setTypes.includes(st(setType))) return false;
        if (has(ex, 'spinal-load') || risky(ex)) return false; // never on heavy spinal-loaded / free-weight squat & hinge lifts
        if (st(setType) === 'heavy') return machineLike(ex); // heavy rest-pause only where the load is guided
        return true;
      },
      auto(ex, setType, o) {
        if (o.superset) return 0;
        let v = 0.8;
        if (machineLike(ex)) v *= 1.4;
        if (st(setType) === 'burnout') v *= 1.4;
        if (st(setType) === 'heavy') v *= 0.4;
        v *= o.pos >= 0.5 ? 1.5 : 0.3;
        if (o.beginner) v *= 0.2;
        if (o.fatigued) v *= 0.3;
        return v;
      },
    },
    'mech-drop': {
      id: 'mech-drop',
      name: 'Mechanical drop set',
      params: { seq: [] },
      spec: [{ k: 'seq', type: 'seq', label: 'Sequence' }],
      mini: true,
      setTypes: ['regular', 'burnout', 'standard'],
      desc: 'Same weight, no rest: switch to an easier version of the movement each time you near failure.',
      cue: (p) => ((p.seq || []).length > 1 ? `No rest: ${p.seq.join(' → ')} — switch when you near failure.` : 'No rest: switch to an easier version when you near failure.'),
      suits(ex, setType) {
        if (!repBased(ex, setType) || !this.setTypes.includes(st(setType))) return false;
        if (has(ex, 'spinal-load') || risky(ex)) return false;
        return !!WT.mechSeq(ex);
      },
      auto(ex, setType, o) {
        if (o.superset) return 0;
        let v = 0.6;
        v *= o.pos >= 0.5 ? 1.5 : 0.3;
        if (o.beginner) v *= 0.2;
        if (o.fatigued) v *= 0.3;
        return v;
      },
    },
  };
  WT.TECH_IDS = ['slow-neg', 'pause', 'tempo', 'partial', 'rest-pause', 'mech-drop'];

  /** The set type of an item; anything missing or unknown is 'legacy' (never guessed). */
  WT.setTypeOf = (item) => (item && KNOWN_TYPES.includes(item.intensity) ? item.intensity : 'legacy');

  const valid = (t) => !!(t && typeof t === 'object' && WT.TECH[t.id]);
  /** Effective technique of a set: the set's own override wins; { id: 'none' } means "done without". */
  WT.techOf = function (item, set) {
    if (set && set.tech && typeof set.tech === 'object') return set.tech.id === 'none' ? null : valid(set.tech) ? set.tech : null;
    const t = item && item.technique;
    return valid(t) ? t : null;
  };

  /** Stable signature: equal signatures = same execution method and parameters. */
  WT.techSig = function (t) {
    if (!valid(t)) return '';
    const p = Object.assign({}, WT.TECH[t.id].params, t.params || {});
    return t.id + ':' + Object.keys(p).sort().map((k) => k + '=' + (Array.isArray(p[k]) ? p[k].join('/') : p[k])).join(',');
  };

  WT.techLabel = function (t) {
    if (!valid(t)) return '';
    const p = Object.assign({}, WT.TECH[t.id].params, t.params || {});
    const def = WT.TECH[t.id];
    if (t.id === 'slow-neg') return `${def.name} · ${p.ecc} s down`;
    if (t.id === 'pause') return `${def.name} · ${p.pause} s ${p.at}`;
    if (t.id === 'tempo') return `${def.name} · ${p.tempo}`;
    if (t.id === 'partial') return `${def.name} · ${p.rom}`;
    if (t.id === 'rest-pause') return `${def.name} · +${p.mini} × ${p.rest} s`;
    return def.name;
  };

  /* ───────── Parameters ───────── */
  /** Effective parameters (registry defaults + the technique's own). */
  WT.techParams = (t) => (valid(t) ? Object.assign({}, WT.TECH[t.id].params, t.params || {}) : {});
  /** Execution instruction for a technique ("Lower each rep over 4 s, then lift normally."). */
  WT.techCue = (t) => (valid(t) ? WT.TECH[t.id].cue(WT.techParams(t)) : '');
  /** Rest-pause and mechanical drops log mini-sets after the main set. */
  WT.techUsesMini = (t) => !!(valid(t) && WT.TECH[t.id].mini);
  /** Whether a set's mini-sets are in use: its effective technique (item + per-set override) has mini-sets. */
  WT.minisActive = (item, set) => WT.techUsesMini(WT.techOf(item, set));

  const int = (v, lo, hi, d) => {
    const n = Math.round(+v);
    return Number.isFinite(n) && v !== '' && v != null && typeof v !== 'boolean' ? Math.min(hi, Math.max(lo, n)) : d;
  };
  /** Clean one parameter set; unknown keys are dropped, bad values fall back to the default. */
  function cleanParams(id, p) {
    const def = WT.TECH[id].params;
    p = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    const out = {};
    if (id === 'slow-neg' && p.ecc != null) out.ecc = int(p.ecc, 1, 10, def.ecc);
    if (id === 'pause') {
      if (p.pause != null) out.pause = int(p.pause, 1, 10, def.pause);
      if (p.at != null) out.at = POS[p.at] ? p.at : def.at;
    }
    if (id === 'tempo' && p.tempo != null) out.tempo = /^\d{1,2}-\d{1,2}-\d{1,2}-\d{1,2}$/.test(String(p.tempo)) ? String(p.tempo) : def.tempo;
    if (id === 'partial' && p.rom != null) out.rom = ROM[p.rom] ? p.rom : def.rom;
    if (id === 'rest-pause') {
      if (p.mini != null) out.mini = int(p.mini, 1, 6, def.mini);
      if (p.rest != null) out.rest = int(p.rest, 0, 120, def.rest);
    }
    if (id === 'mech-drop' && p.seq != null) out.seq = (Array.isArray(p.seq) ? p.seq : []).filter((x) => typeof x === 'string' || typeof x === 'number').map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 6);
    return out;
  }
  /** Sanitise a technique object: returns a clean { id, params } (or { id: 'none' } when allowed), or null. */
  WT.sanitizeTech = function (t, allowNone) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
    if (allowNone && t.id === 'none') return { id: 'none' };
    if (!WT.TECH[t.id]) return null;
    return { id: t.id, params: cleanParams(t.id, t.params) };
  };
  /** A technique with the defaults filled in for this exercise (the mechanical-drop sequence is exercise-specific). */
  WT.techDefaults = function (id, ex) {
    if (!WT.TECH[id]) return null;
    const params = JSON.parse(JSON.stringify(WT.TECH[id].params));
    if (id === 'mech-drop') params.seq = (WT.mechSeq(ex) || []).slice();
    return { id, params };
  };

  /* ───────── Suitability ───────── */
  /** Does a variation already do what the technique does? (A "Slow negatives" variation + slow-negative technique.) */
  WT.techVariationConflict = function (ex, variation, id) {
    if (!ex) return false;
    const own = `${ex.id} ${ex.name}`.toLowerCase();
    if (/negative|eccentric/.test(own) && (id === 'slow-neg' || id === 'tempo')) return true;
    if (!variation) return false;
    if (id === 'mech-drop') return true; // the sequence of variants IS the variation choice
    const m = WT.modOf ? WT.modOf(ex, variation) : null;
    const s = `${variation} ${(m && m.name) || ''}`.toLowerCase();
    const hit = [];
    if (/eccentric|negative|slow/.test(s)) hit.push('slow-neg', 'tempo');
    if (/tempo/.test(s)) hit.push('tempo', 'slow-neg', 'pause');
    if (/paus/.test(s)) hit.push('pause', 'tempo');
    if (/partial|reduced range|half|one-and-half|1½/.test(s)) hit.push('partial');
    return hit.includes(id);
  };
  /** Suitability of a technique for an exercise / set type (registry rule only). */
  WT.techSuits = (id, ex, setType) => !!(WT.TECH[id] && ex && WT.TECH[id].suits(ex, setType));
  /** Why a technique can't be used here ('' when it can). Also checks the item's variation. */
  WT.techWhyNot = function (id, ex, setType, variation) {
    const def = WT.TECH[id];
    if (!def || !ex) return 'Unknown';
    if (!repBased(ex, KNOWN_TYPES.includes(setType) ? setType : 'regular')) return WT.STAGED && WT.STAGED[setType] ? `Not on a ${WT.STAGED[setType].name.toLowerCase()}` : 'Only for rep-based strength work';
    if (!def.setTypes.includes(st(setType))) return `Not with ${(WT.INTENSITY_INFO && WT.INTENSITY_INFO[setType] ? WT.INTENSITY_INFO[setType].name : setType).toLowerCase()} sets`;
    if (!def.suits(ex, setType)) return id === 'mech-drop' && !WT.mechSeq(ex) ? 'No easier variants to drop to' : 'Not safe on this lift';
    if (WT.techVariationConflict(ex, variation, id)) return 'Your variation already covers this';
    return '';
  };
  /** Suits AND does not duplicate the chosen variation. */
  WT.techAllowed = (id, ex, setType, variation) => WT.techSuits(id, ex, setType) && !WT.techVariationConflict(ex, variation, id);

  /** Drop an item's technique if it no longer fits (after a set-type or variation change). Returns true if removed. */
  WT.reconcileTechnique = function (item) {
    if (!item || item.technique === undefined) return false;
    const t = item.technique;
    if (t && WT.techAllowed(t.id, WT.ex(item.exId), WT.setTypeOf(item), item.variation)) return false;
    delete item.technique;
    return !!t;
  };
  /** The technique carried over when an exercise is swapped: kept if it suits the new exercise, else dropped. */
  WT.techForSwap = function (t, ex, setType, variation) {
    if (!valid(t) || !WT.techAllowed(t.id, ex, setType, variation)) return null;
    const out = JSON.parse(JSON.stringify({ id: t.id, params: t.params || {} }));
    if (t.id === 'mech-drop') out.params.seq = (WT.mechSeq(ex) || []).slice(); // the variants are exercise-specific
    return out;
  };

  /* ───────── Mini-sets (rest-pause / mechanical drop) ───────── */
  /** Empty mini-set rows for a technique: rest-pause → `mini` rows; mechanical drop → one per later variant. */
  WT.miniFor = function (t) {
    if (!WT.techUsesMini(t)) return null;
    const p = WT.techParams(t);
    if (t.id === 'rest-pause') return Array.from({ length: Math.max(1, +p.mini || 1) }, () => ({ r: '', done: false }));
    const seq = p.seq || [];
    return seq.length > 1 ? seq.slice(1).map((label) => ({ r: '', label, done: false })) : [{ r: '', done: false }];
  };
  /**
   * Bring an unlogged plain set's mini rows in line with its effective technique. Never loses entered data:
   *  - technique without mini-sets → the rows stay as they are (not shown, not counted) and come back when a
   *    mini-set technique is chosen again;
   *  - otherwise typed / logged values are kept by position, and rows beyond the new count are kept if they had
   *    been logged (a set that was logged, then undone).
   * Logged sets and staged sets are left alone.
   */
  WT.syncSetMini = function (item, set) {
    if (!set || set.done || (WT.isStagedSet && WT.isStagedSet(set)) || set.stages) return set;
    const want = WT.miniFor(WT.techOf(item, set));
    if (!want) return set;
    const old = Array.isArray(set.mini) ? set.mini : [];
    const typed = (m) => m && m.r !== '' && m.r != null;
    const keep = (m) => {
      const o = { r: m.r };
      ['w', 'done', 'at'].forEach((f) => m[f] !== undefined && (o[f] = m[f]));
      return o;
    };
    set.mini = want
      .map((m, k) => Object.assign(m, typed(old[k]) ? keep(old[k]) : {}))
      .concat(old.slice(want.length).filter((m) => typed(m) && (m.done || m.at)));
    return set;
  };
  /** On finishing: keep only the mini-sets actually performed; drop malformed technique data. */
  WT.cleanTechSets = function (e) {
    (e && Array.isArray(e.sets) ? e.sets : []).forEach((s) => {
      if (!s || typeof s !== 'object') return;
      if (s.mini !== undefined) {
        if (!Array.isArray(s.mini) || s.stages) delete s.mini;
        else {
          s.mini = s.mini.filter((m) => m && m.done && +m.r > 0);
          if (!s.mini.length) delete s.mini;
        }
      }
      if (s.tech !== undefined) {
        const t = WT.sanitizeTech(s.tech, true);
        if (t) s.tech = t;
        else delete s.tech;
      }
    });
    return e;
  };
  /** Compact text for logged mini-sets: rest-pause "+ 4 + 3", mechanical drop "→ 6 → 5". */
  WT.miniSummary = function (set, item) {
    if (item && !WT.minisActive(item, set)) return ''; // technique turned off: kept, not shown or counted
    const ms = (set && Array.isArray(set.mini) ? set.mini : []).filter((m) => m && m.r !== '' && m.r != null && (!set.done || m.done || +m.r > 0));
    if (!ms.length) return '';
    const t = WT.techOf(item, set);
    const mech = (t && t.id === 'mech-drop') || ms.some((m) => m.label);
    return ms.map((m) => (mech ? '→ ' : '+ ') + m.r).join(' ');
  };

  /* ───────── Time ───────── */
  /** Extra seconds one set takes with its technique (slow reps, pauses, mini-sets) — used by time estimates. */
  WT.techExtraSeconds = function (item) {
    const t = WT.techOf(item, null);
    if (!t) return 0;
    const p = WT.techParams(t);
    const reps = ((+item.repMin || 8) + (+item.repMax || +item.repMin || 12)) / 2;
    if (t.id === 'slow-neg') return Math.round(reps * Math.max(0, p.ecc - 1.5));
    if (t.id === 'pause') return Math.round(reps * p.pause);
    if (t.id === 'tempo') return Math.round(reps * Math.max(0, String(p.tempo).split('-').reduce((a, x) => a + (+x || 0), 0) - 3));
    if (t.id === 'rest-pause') return (+p.mini || 1) * ((+p.rest || 0) + 10);
    if (t.id === 'mech-drop') return Math.max(1, (p.seq || []).length - 1) * 20;
    return 0;
  };

  /* ───────── Normalisation (called from core.js migrate / import) ─────────
   * Only touches fields that are present, so data without techniques stays byte-identical.
   */
  WT.normalizeTechItem = function (e) {
    if (!e || typeof e !== 'object') return e;
    if (e.technique !== undefined && e.technique !== null) {
      const t = WT.sanitizeTech(e.technique, false);
      if (t) e.technique = t;
      else delete e.technique;
    }
    (Array.isArray(e.sets) ? e.sets : []).forEach((s) => {
      if (!s || typeof s !== 'object') return;
      if (s.tech !== undefined) {
        const t = WT.sanitizeTech(s.tech, true);
        if (t) s.tech = t;
        else delete s.tech;
      }
      if (s.mini !== undefined) {
        if (!Array.isArray(s.mini) || Array.isArray(s.stages)) return delete s.mini;
        s.mini = s.mini
          .filter((m) => m && typeof m === 'object' && !Array.isArray(m))
          .map((m) => {
            const o = { r: m.r == null || typeof m.r === 'object' ? '' : String(m.r).replace(/[^0-9.]/g, '') };
            if (m.w != null && typeof m.w !== 'object' && m.w !== '') o.w = String(m.w).replace(/[^0-9.]/g, '');
            if (m.label != null && typeof m.label !== 'object' && String(m.label).trim()) o.label = String(m.label).trim().slice(0, 40);
            if (m.done != null) o.done = !!m.done;
            if (m.at && typeof m.at === 'string') o.at = m.at;
            return o;
          });
        if (!s.mini.length) delete s.mini;
      }
    });
    return e;
  };

  /* ───────── Automatic techniques (generator) ─────────
   * Sparing by design. Per workout: a gate decides whether ANY technique appears (frequency setting × experience ×
   * session demand); then one (exercise, technique) pair is drawn from suitability weights. A second one is possible
   * only on long sessions (or with the "more" setting). Never on drop / build-up sets, timed or cardio work, joint
   * trials, the conditioning finisher, or exercises whose variation already does the same thing; rest-pause and
   * mechanical drops never go into supersets. Locked items keep theirs (and count toward the cap). The fatigue
   * budget of WT.intensityCaps().techniques (heavy + burnout + drop + build-up) is shared: a technique needs room in it.
   */
  WT.TECH_FREQ = {
    off: { name: 'Off', p: 0, cap: 0, longCap: 0, second: 0 },
    few: { name: 'Rarely', p: 0.15, cap: 1, longCap: 1, second: 0 },
    some: { name: 'Sometimes', p: 0.35, cap: 1, longCap: 2, second: 0.35 },
    more: { name: 'Often', p: 0.7, cap: 2, longCap: 2, second: 0.5 },
  };
  WT.techFreq = () => {
    const f = WT.db && WT.db.profile ? WT.db.profile.techniqueFreq : null;
    return WT.TECH_FREQ[f] ? f : 'some';
  };

  WT.assignTechniques = function (items, ctx, rnd, opts) {
    rnd = rnd || Math.random;
    opts = opts || {};
    ctx = ctx || {};
    const p = (WT.db && WT.db.profile) || {};
    const freq = WT.TECH_FREQ[opts.freq] ? opts.freq : WT.techFreq();
    const F = WT.TECH_FREQ[freq];
    const n = items.length;
    // Unlocked items are re-decided; locked ones keep whatever they have
    items.forEach((i) => !i.locked && i.technique !== undefined && delete i.technique);
    let count = items.filter((i) => i.locked && valid(i.technique)).length;
    if (!F.p || !n || opts.type === 'cardio') return count;
    const long = (+opts.duration || 0) >= 75 || n >= 8;
    const cap = long ? F.longCap : F.cap;
    if (count >= cap) return count;
    const exp = p.experience === 'beginner' ? 0.35 : p.experience === 'advanced' ? 1.2 : 1;
    const load = opts.load === 'light' ? 0.5 : opts.load === 'hard' ? 1.2 : 1;
    if (rnd() >= Math.min(0.95, F.p * exp * load)) return count;
    const budget = WT.intensityCaps ? WT.intensityCaps(n).techniques : Infinity;
    const used = () => items.filter((i) => (WT.TECHNIQUES || []).includes(i.intensity)).length + items.filter((i) => valid(i.technique)).length;
    let picks = 0;
    for (let round = 0; count < cap; round++) {
      if (round > 0 && rnd() >= F.second) break;
      if (used() >= budget) break;
      const cands = [];
      items.forEach((i, idx) => {
        if (i.locked || valid(i.technique) || i.trial || (i.slot && i.slot.cardio)) return;
        const ex = WT.ex(i.exId);
        if (!ex) return;
        // one per muscle and per superset: a second technique goes somewhere else
        if (items.some((o) => o !== i && valid(o.technique) && ((o.superset && o.superset === i.superset) || WT.ex(o.exId).primary === ex.primary))) return;
        const setType = WT.setTypeOf(i);
        const o = {
          pos: n > 1 ? idx / (n - 1) : 0,
          fatigued: !!(ctx.fatigue && (ctx.fatigue[ex.primary] || 0) >= 8),
          beginner: p.experience === 'beginner',
          superset: !!i.superset,
        };
        WT.TECH_IDS.forEach((id) => {
          if (!WT.techAllowed(id, ex, setType, i.variation)) return;
          let w = WT.TECH[id].auto(ex, setType, o);
          if (ex.difficulty === 'advanced') w *= 0.6;
          if (w > 0) cands.push({ i, id, w, ex });
        });
      });
      if (!cands.length) break;
      let r = rnd() * cands.reduce((a, c) => a + c.w, 0);
      let pick = cands[cands.length - 1];
      for (const c of cands) {
        r -= c.w;
        if (r <= 0) {
          pick = c;
          break;
        }
      }
      pick.i.technique = WT.techDefaults(pick.id, pick.ex);
      count++;
      picks++;
    }
    return count;
  };
})();
