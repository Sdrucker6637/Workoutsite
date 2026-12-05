/* Techniques: execution methods that coexist with a set type (see docs/ENHANCEMENT_CONTRACT.md).
 * Stub created by the lead; Agent 2 owns and extends it. Helper names are fixed. Pure logic — no DOM. */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});

  WT.TECH = {
    'slow-neg': { id: 'slow-neg', name: 'Slow negatives', params: { ecc: 4 } },
    pause: { id: 'pause', name: 'Pause reps', params: { pause: 2, at: 'bottom' } },
    tempo: { id: 'tempo', name: 'Tempo reps', params: { tempo: '3-1-1-0' } },
    partial: { id: 'partial', name: 'Partial reps', params: { rom: 'lengthened' } },
    'rest-pause': { id: 'rest-pause', name: 'Rest-pause', params: { mini: 2, rest: 15 } },
    'mech-drop': { id: 'mech-drop', name: 'Mechanical drop set', params: { seq: [] } },
  };

  const KNOWN_TYPES = ['heavy', 'regular', 'burnout', 'standard', 'drop', 'buildup'];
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
})();
