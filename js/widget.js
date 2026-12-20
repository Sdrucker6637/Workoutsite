/* Home Screen widget handoff (docs/WIDGET.md).
 *
 * A web app's localStorage is sealed off from every other app on iOS, so no widget can read Forge's data. This file
 * builds a small, disposable SUMMARY of what Home and Food already show — up next, recovery, this week, last workout,
 * today's protein — and
 * hands it to the free Scriptable app, whose "Forge Widget" script (widget/forge-widget.js) saves it on the phone
 * and draws the widget from it.
 *
 * Isolation rules:
 *  - Read-only over WT.db: everything comes from functions Home and Food already use (WT.suggestNext,
 *    WT.trainingAnalysis, WT.muscleLoad, WT.sessions, WT.nut.dayTotals, WT.nut.targets). Nothing here writes to
 *    WT.db, so the data model and its migrations are untouched.
 *  - Its own small state (when a summary was last sent, the auto-update choice) lives under its OWN localStorage
 *    key, never inside wt.data.v1. A reset or a backup restore of Forge leaves it alone, and losing it costs nothing.
 *  - The summary leaves Forge only through a scriptable:// link on this phone. No network, no account, no token.
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  const W = (WT.widget = {});
  const DAY = 864e5;

  W.VERSION = 1; // summary format; the widget refuses versions it doesn't know instead of guessing
  W.SCRIPT_NAME = 'Forge Widget'; // must match the script's name in Scriptable
  W.STATE_KEY = 'forge.widget.v1';
  W.HISTORY_DAYS = 42; // sessions carried so the widget can redraw the week and "days since" on its own

  /* ───────── Own state (separate key) ───────── */
  const store = () => globalThis.localStorage || { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  W.state = function () {
    let s = null;
    try {
      s = JSON.parse(store().getItem(W.STATE_KEY));
    } catch (e) {}
    s = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
    return {
      sentAt: typeof s.sentAt === 'string' && !isNaN(Date.parse(s.sentAt)) ? s.sentAt : null,
      sig: typeof s.sig === 'string' ? s.sig : null,
      auto: s.auto === true,
      setup: s.setup === true,
    };
  };
  W.setState = function (patch) {
    const next = Object.assign(W.state(), patch || {});
    try {
      store().setItem(W.STATE_KEY, JSON.stringify(next));
    } catch (e) {}
    return next;
  };

  /* ───────── Summary ───────── */
  const ms = (d) => (d ? new Date(d).getTime() : NaN);
  const endOf = (s) => ms(s.endedAt || s.startedAt);
  const hasRun = (s) => s.exercises.some((e) => !e.skipped && WT.ex(e.exId) && WT.ex(e.exId).tags.includes('run'));
  const doneSets = (s) => s.exercises.reduce((a, e) => a + (e.skipped ? 0 : (e.sets || []).filter((x) => x.done).length), 0);
  /** First sentence, kept short enough for a widget line. */
  function short(text, max) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    const first = (t.match(/^.*?[.!?](?=\s|$)/) || [t])[0];
    return first.length <= max ? first : first.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
  }

  /**
   * Muscle groups Forge counts as recovering right now, each with the moment it stops counting. Uses Forge's own rule
   * (WT.trainingAnalysis over a 48 h muscle load). Load only falls when a session leaves the 48 h window, so those
   * moments are the only times a group can come off the list: check each one in turn.
   */
  W.recovery = function (now) {
    now = now || Date.now();
    const at = (t) => WT.trainingAnalysis({ weekly: {}, fatigue: WT.muscleLoad(48, t) }).recovering;
    const current = at(now);
    if (!current.length) return [];
    const drops = WT.db.history
      .map(endOf)
      .filter((t) => t <= now && now - t <= 48 * 3600e3)
      .map((t) => t + 48 * 3600e3)
      .sort((a, b) => a - b);
    const until = {};
    for (const d of drops) {
      const still = at(d + 1);
      current.forEach((g) => !until[g] && !still.includes(g) && (until[g] = d + 1));
      if (current.every((g) => until[g])) break;
    }
    return current.map((g) => ({ g, name: WT.GROUPS[g] || g, until: until[g] || (drops.length ? drops[drops.length - 1] + 1 : now) }));
  };

  /** Home's recommendation, reduced to what a widget shows. */
  function nextOf(sugg) {
    const kind = sugg.kind;
    const name = kind === 'run' ? 'Run' : kind === 'recovery' ? 'Recovery' : kind === 'cardio' ? 'Conditioning' : WT.typeName(sugg.type);
    return {
      kind,
      type: sugg.type || null,
      name,
      load: sugg.load || 'normal',
      reason: short(sugg.reason, 110),
      duration: kind === 'strength' && +sugg.duration > 0 ? Math.round(+sugg.duration) : null,
      alt: kind === 'recovery' && sugg.type ? WT.typeName(sugg.type) : null, // "Generate … anyway" on Home
    };
  }

  /**
   * Today's protein, read through the Food screen's own functions — WT.nut.dayTotals for the local calendar day,
   * WT.nut.targets for the target, WT.nut.rp for whole grams — so the widget shows exactly what Food shows. Nothing is
   * recalculated or stored here. `n` is the number of entries: 0 means "nothing logged", never "0 g eaten".
   *   g       — Food's whole grams (WT.nut.rp)
   *   reached — at or above 100% of the target, as on the Food screen (not the 90% trend/achievement range)
   *   left    — target − g, so the grams shown and the grams to go always add up to the target; 0 once reached
   *   pct     — from the grams shown; at most 99 until the target is reached, so "100%" always means reached
   *   close   — within half a gram of the target: g already reads as the target, but it isn't reached yet
   *             (left and pct are null; the widget says "Under 1 g to go")
   */
  W.protein = function (now) {
    const N = WT.nut;
    if (!N || typeof N.dayTotals !== 'function' || typeof N.targets !== 'function' || !WT.db.nutrition) return null;
    const day = N.dayKey(new Date(now || Date.now()));
    const t = N.dayTotals(day);
    const tg = +N.targets().p;
    const target = isFinite(tg) && tg > 0 ? tg : null;
    const g = N.rp(t.p);
    const reached = target ? t.p >= target : null;
    const close = !!target && !reached && g >= target;
    return {
      day,
      g,
      n: t.n,
      target,
      left: !target || close ? null : reached ? 0 : target - g,
      pct: !target || close ? null : reached ? Math.floor((g / target) * 100) : Math.min(99, Math.floor((g / target) * 100)),
      reached,
      close,
    };
  };

  /**
   * The whole summary. Plain data, no functions, a few hundred bytes. `count` is the number of sessions in Forge, so the
   * widget can tell "Forge has no workouts" (count 0, a real fact) from "no summary yet" (no file at all).
   */
  W.summary = function (now) {
    now = now || Date.now();
    const p = WT.db.profile || {};
    const ss = WT.sessions();
    const since = now - W.HISTORY_DAYS * DAY;
    const last = ss[ss.length - 1] || null;
    const active = WT.db.active && WT.db.active.startedAt ? WT.db.active : null;
    return {
      app: 'forge',
      v: W.VERSION,
      generatedAt: new Date(now).toISOString(),
      count: ss.length,
      goals: { strength: +p.strengthPerWeek || 3, runs: +p.runsPerWeek || 0 },
      // [startedAt ms, ended ms, 1 when it counts as strength on Home (type ≠ cardio), 1 when it holds a run]
      sessions: ss.filter((s) => ms(s.startedAt) >= since && ms(s.startedAt) <= now).map((s) => [ms(s.startedAt), endOf(s), s.type !== 'cardio' ? 1 : 0, hasRun(s) ? 1 : 0]),
      last: last
        ? { title: String(last.title || WT.typeName(last.type) || 'Workout').slice(0, 40), type: last.type || null, at: endOf(last), min: Math.round((+last.durationSec || 0) / 60), sets: doneSets(last), prs: (last.prs || []).length, run: hasRun(last) ? 1 : 0 }
        : null,
      active: active ? { title: String(active.title || 'Workout').slice(0, 40), startedAt: ms(active.startedAt) } : null,
      next: nextOf(WT.suggestNext()),
      recovering: W.recovery(now),
      protein: W.protein(now),
    };
  };

  /**
   * What changed in Forge since the last send — workouts, goals, an in-progress session, today's food entries and the
   * protein target. Food on other days doesn't count: the widget only shows today's protein. Only today's entries,
   * not the date itself, go in, so a new day changes it only if the day before had food logged.
   */
  W.signature = function () {
    const p = WT.db.profile || {};
    const ss = WT.db.history || [];
    const lastEdit = ss.reduce((a, s) => a + '|' + s.id + ':' + (s.endedAt || '') + ':' + doneSets(s), '');
    const N = WT.nut;
    const hasFood = N && typeof N.entriesFor === 'function' && WT.db.nutrition;
    const food = hasFood ? N.entriesFor(N.dayKey()).map((e) => e.id + ':' + e.qty + ':' + (+(e.per && e.per.p) || 0)).join(',') : '';
    const target = hasFood && typeof N.targets === 'function' ? N.targets().p : '';
    let h = 0;
    const str = [ss.length, p.strengthPerWeek, p.runsPerWeek, p.preferredType, WT.db.active ? WT.db.active.id : '', lastEdit, target, food].join('#');
    for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
    return 'h' + (h >>> 0).toString(36);
  };

  /* ───────── Handoff ───────── */
  // base64url so the summary survives a URL without escaping surprises
  W.encode = function (obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  W.decode = function (str) {
    const bin = atob(String(str).replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  };
  W.url = function (summary) {
    return 'scriptable:///run/' + encodeURIComponent(W.SCRIPT_NAME) + '?summary=' + W.encode(summary || W.summary());
  };
  /** The widget has been set up and Forge's data changed since the last summary was sent. */
  W.outOfDate = function () {
    const s = W.state();
    return s.setup && s.sig !== W.signature();
  };
  /**
   * Send the summary now. Must run inside a tap: iOS only lets a page open another app in response to one.
   * Forge can't see whether you allowed iOS's "Open in Scriptable?" prompt, so this records the send as done. If you
   * cancel it, the widget itself still says "Not updated today", and Settings → Update widget now resends.
   */
  W.send = function (opts) {
    if (WT.flush) WT.flush();
    const url = W.url();
    W.setState({ sentAt: new Date().toISOString(), sig: W.signature(), setup: true });
    if (!(opts && opts.dryRun)) globalThis.location.href = url;
    return url;
  };
})();
