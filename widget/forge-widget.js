// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-green; icon-glyph: dumbbell;
/*
 * Forge Widget — a Scriptable script (https://scriptable.app). Name it exactly "Forge Widget".
 * Setup and the full story: docs/WIDGET.md in the Forge repository.
 *
 * How it works
 *  - Forge (Settings → Home Screen widget, or the "Update widget" button after a workout) opens
 *    scriptable:///run/Forge%20Widget?summary=… — this script saves that summary on this phone and shows a preview.
 *  - On the Home Screen, the widget reads the saved summary and redraws from it. Week, "days since" and recovery
 *    are recomputed from the saved dates every time iOS refreshes the widget, so they stay right as days pass.
 *  - The summary never leaves the phone: it is stored in Scriptable's local (not iCloud) documents folder.
 *
 * Honesty rules (the widget never presents old data as today's):
 *  - no summary            → "Connect Forge"                    (nothing is guessed)
 *  - unreadable summary    → "Update from Forge"
 *  - Forge has 0 workouts  → "No workouts logged yet"           (a real fact, not missing data)
 *  - summary from today    → Up next, recovery, this week, last workout, today's protein
 *  - from an earlier day   → "NOT UPDATED TODAY", the old suggestion dimmed and dated, counts marked "as of"
 *  - 7+ days old           → "Out of date": no suggestion and no recovery shown at all
 *
 * Protein (Forge's Food screen numbers, for the calendar day they were sent):
 *  - sent today, food logged  → "96 of 150 g", bar, "64% · 54 g to go" (or "Target reached · 112%")
 *  - within half a gram       → "150 of 150 g", "Under 1 g to go" — reached only at 100%, as on Food
 *  - sent today, nothing yet  → "Nothing logged today" — never "0 g"
 *  - sent on an earlier day   → "Not updated today" — yesterday's grams are never shown
 *  - no target in the summary → grams only, "No target set"
 *  - older Forge, no protein  → "Update from Forge"
 */

// Optional: what tapping the widget opens. Leave empty to open Scriptable. See docs/WIDGET.md → "Tapping the widget".
const TAP_URL = '';

const FW = (function () {
  const DAY = 864e5;
  const VERSION = 1;
  const FILE = 'forge-summary.json';

  /* ───────── Reading the summary ───────── */
  function decode(b64url) {
    const b64 = String(b64url).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    // UTF-8 bytes → string (no TextDecoder in Scriptable's JavaScriptCore)
    return JSON.parse(decodeURIComponent(escape(bin)));
  }
  /** { ok: true, summary } or { ok: false, reason: 'missing' | 'unreadable' | 'newer' } */
  function validate(s) {
    if (s == null) return { ok: false, reason: 'missing' };
    if (typeof s !== 'object' || Array.isArray(s) || s.app !== 'forge') return { ok: false, reason: 'unreadable' };
    if (typeof s.v !== 'number') return { ok: false, reason: 'unreadable' };
    if (s.v > VERSION) return { ok: false, reason: 'newer' };
    if (s.v < 1 || isNaN(Date.parse(s.generatedAt)) || typeof s.count !== 'number' || s.count < 0 || !Array.isArray(s.sessions)) return { ok: false, reason: 'unreadable' };
    const goals = s.goals && typeof s.goals === 'object' ? s.goals : {};
    const sessions = s.sessions.filter((x) => Array.isArray(x) && x.length >= 4 && isFinite(x[0]) && isFinite(x[1]));
    const next = s.next && typeof s.next === 'object' && typeof s.next.name === 'string' ? s.next : null;
    const last = s.last && typeof s.last === 'object' && isFinite(s.last.at) ? s.last : null;
    const active = s.active && typeof s.active === 'object' && isFinite(s.active.startedAt) ? s.active : null;
    const recovering = (Array.isArray(s.recovering) ? s.recovering : []).filter((r) => r && typeof r.name === 'string' && isFinite(r.until));
    // A summary from an older Forge has no protein; a malformed one is dropped. Either way the workout part still works.
    const protein = validProtein(s.protein);
    return { ok: true, summary: { generatedAt: Date.parse(s.generatedAt), count: s.count, goals: { strength: +goals.strength || 0, runs: +goals.runs || 0 }, sessions, next, last, active, recovering, protein } };
  }
  const num = (x) => typeof x === 'number' && isFinite(x);
  function validProtein(p) {
    if (!p || typeof p !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(p.day) || !num(p.g) || p.g < 0 || !num(p.n) || p.n < 0) return null;
    const target = num(p.target) && p.target > 0 ? p.target : null;
    return {
      day: p.day,
      g: Math.round(p.g),
      n: Math.floor(p.n),
      target,
      left: target && num(p.left) && p.left >= 0 ? Math.round(p.left) : null,
      pct: target && num(p.pct) && p.pct >= 0 ? Math.round(p.pct) : null,
      reached: target && typeof p.reached === 'boolean' ? p.reached : null,
      close: !!target && p.close === true,
    };
  }
  function parse(text) {
    if (text == null || text === '') return validate(null);
    try {
      return validate(JSON.parse(text));
    } catch (e) {
      return { ok: false, reason: 'unreadable' };
    }
  }

  /* ───────── Dates ───────── */
  const startOfDay = (t) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  const startOfWeek = (t) => {
    const d = new Date(startOfDay(t));
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday, like Forge
    return d.getTime();
  };
  const addDays = (t, n) => {
    const d = new Date(t);
    d.setDate(d.getDate() + n);
    return d.getTime();
  };
  const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
  /** The local calendar day as "YYYY-MM-DD" — the same form Forge's food log uses. */
  const dayKey = (t) => {
    const d = new Date(t);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const weekday = (t, style) => new Date(t).toLocaleDateString(undefined, { weekday: style || 'short' });
  const dayMonth = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  /** "Today" / "Yesterday" / "Tue" / "12 Dec" — the same words Forge uses on Home. */
  function relDay(t, now) {
    const n = daysBetween(t, now);
    if (n <= 0) return 'Today';
    if (n === 1) return 'Yesterday';
    if (n < 7) return n + ' days ago';
    return dayMonth(t);
  }
  /** When a past day is named in a label: "yesterday", "Tue", "12 Dec". */
  function whenShort(t, now) {
    const n = daysBetween(t, now);
    if (n === 1) return 'yesterday';
    if (n < 7) return weekday(t);
    return dayMonth(t);
  }

  /* ───────── View model (pure: summary + time → what to show) ───────── */
  const STALE_AFTER_DAYS = 1; // any earlier calendar day
  const EXPIRED_AFTER_DAYS = 7;

  function freshness(sum, now) {
    const age = daysBetween(sum.generatedAt, now);
    if (age < STALE_AFTER_DAYS) return 'fresh'; // today, or a clock set back (never treated as newer than today)
    if (age < EXPIRED_AFTER_DAYS) return 'stale';
    return 'expired';
  }
  function joinNames(rs) {
    if (rs.length === 1) return rs[0].name;
    if (rs.length === 2) return rs[0].name + ' & ' + rs[1].name;
    return rs.length + ' areas';
  }
  function readinessOf(sum, state, now) {
    if (state === 'expired' || !sum.count) return null;
    const rs = sum.recovering.filter((r) => r.until > now).sort((a, b) => a.until - b.until);
    let tone, text;
    if (state === 'fresh' && sum.next && sum.next.kind === 'recovery') {
      tone = 'rest';
      text = rs.length ? 'Rest · ' + joinNames(rs) + ' recovering' : 'Rest day';
    } else if (rs.length) {
      tone = 'recovering';
      const u = rs[rs.length - 1].until;
      const until = daysBetween(now, u) === 0 ? ' until ' + clock(u) : daysBetween(now, u) === 1 ? ' until tomorrow' : '';
      text = joinNames(rs) + ' recovering' + (rs.length === 1 ? until : '');
    } else {
      tone = 'ready';
      text = 'Fully recovered';
    }
    // Recovery is recomputed from dates, but a workout done since the summary isn't in it — say how old it is
    if (state === 'stale') text = 'As of ' + whenShort(sum.generatedAt, now) + ': ' + text.charAt(0).toLowerCase() + text.slice(1);
    return { tone, text };
  }
  function weekOf(sum, state, now) {
    const start = startOfWeek(now);
    const today = startOfDay(now);
    // Counts are only known for this week if the summary was made this week
    const known = state !== 'expired' && sum.generatedAt >= start;
    const inWeek = known ? sum.sessions.filter((s) => s[0] >= start && s[0] < addDays(start, 7)) : [];
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const ss = inWeek.filter((s) => startOfDay(s[0]) === d);
      const st = !known ? 'unknown' : ss.some((s) => s[2]) ? 'done' : ss.length ? 'run' : 'none';
      days.push({ letter: weekday(d, 'narrow'), state: st, today: d === today, future: d > today });
    }
    return {
      known,
      done: known ? inWeek.filter((s) => s[2]).length : null,
      goal: sum.goals.strength,
      runs: known ? inWeek.filter((s) => s[3]).length : null,
      runGoal: sum.goals.runs,
      days,
      note: !known ? 'Not updated this week' : state === 'stale' ? 'As of ' + whenShort(sum.generatedAt, now) : null,
    };
  }
  function lastOf(sum, now) {
    const l = sum.last;
    if (!l) return null;
    const title = String(l.title || 'Workout');
    const n = daysBetween(l.at, now);
    // Fits the week column: "Last: Push · today" / "Last: Push · Fri"; a week or more ago, the date alone: "Last workout 12 Dec"
    // Shorten at a word boundary (a word cut in half is dropped), then drop trailing punctuation
    const clip = (t, max) => {
      if (t.length <= max) return t;
      let c = t.slice(0, max - 1);
      if (/\S/.test(t.charAt(max - 1)) && /\s/.test(c)) c = c.replace(/\s+\S*$/, '');
      return c.replace(/[\s,:;·-]+$/, '') + '…';
    };
    const short = n < 7 ? 'Last: ' + clip(title, 15) + ' · ' + (n <= 0 ? 'today' : weekday(l.at)) : 'Last workout ' + dayMonth(l.at);
    return { title, when: relDay(l.at, now), min: l.min > 0 ? l.min : null, sets: l.sets || 0, prs: l.prs || 0, text: title + ' · ' + relDay(l.at, now), short };
  }
  function heroOf(sum, state, now) {
    const n = sum.next;
    if (state === 'expired')
      return { kicker: 'OUT OF DATE', tone: 'warn', title: 'Update in Forge', sub: 'Last summary ' + dayMonth(sum.generatedAt), dim: false };
    if (state === 'stale')
      return { kicker: 'NOT UPDATED TODAY', tone: 'warn', title: n ? n.name : 'Forge', sub: (n ? 'Suggested ' + whenShort(sum.generatedAt, now) : 'Last summary ' + whenShort(sum.generatedAt, now)) + ' · open Forge', dim: true };
    if (!sum.count) return { kicker: 'GET STARTED', tone: 'accent', title: n ? n.name : 'Forge', sub: 'No workouts logged yet', dim: false };
    if (sum.active) return { kicker: 'IN PROGRESS', tone: 'accent', title: sum.active.title, sub: 'Started ' + clock(sum.active.startedAt), dim: false };
    if (!n) return { kicker: 'FORGE', tone: 'muted', title: 'Update in Forge', sub: 'No suggestion in this summary', dim: false };
    const load = n.load === 'light' ? 'Lighter session' : n.load === 'hard' ? 'Demanding session' : null;
    let sub;
    if (n.kind === 'recovery') sub = n.alt ? 'Rest, or ' + n.alt + ' if you train' : 'Rest or train lightly';
    else if (n.kind === 'run') sub = 'Run day';
    else if (n.kind === 'cardio') sub = 'Optional conditioning';
    else sub = [load, n.duration ? 'about ' + n.duration + ' min' : null].filter(Boolean).join(' · ') || 'Generate it in Forge';
    sub = sub.charAt(0).toUpperCase() + sub.slice(1);
    return { kicker: 'UP NEXT', tone: 'accent', title: n.name, sub, reason: n.reason || null, dim: false };
  }
  /**
   * Today's protein. Forge sends its Food-screen numbers with the calendar day they belong to; the widget only shows
   * them on that same day. `bar` is the fill in percent, or null for "nothing to fill" (never a 0% that reads as 0 g).
   */
  function proteinOf(sum, now) {
    const p = sum.protein;
    if (!p) return { state: 'absent', g: null, main: 'Update from Forge to show protein', right: null, bar: null };
    const tgt = p.target;
    const tgtText = tgt ? 'Target ' + tgt + ' g' : 'No target set';
    if (p.day !== dayKey(now)) return { state: 'stale', g: null, main: 'Not updated today', right: tgtText, bar: null };
    if (!p.n) return { state: 'empty', g: null, main: 'Nothing logged today', right: tgtText, bar: null };
    if (!tgt) return { state: 'notarget', g: p.g, target: null, main: p.g + ' g today', right: 'No target set', bar: null };
    const reached = p.reached != null ? p.reached : p.g >= tgt;
    // Within half a gram: the grams already read as the target, so say how close instead of "99% · 0 g to go"
    if (!reached && (p.close || p.g >= tgt))
      return { state: 'progress', g: p.g, target: tgt, pct: null, left: null, reached: false, main: p.g + ' of ' + tgt + ' g', right: 'Under 1 g to go', bar: 99 };
    const pct = p.pct != null ? p.pct : Math.floor((p.g / tgt) * 100);
    const left = p.left != null ? p.left : Math.max(0, tgt - p.g);
    return {
      state: reached ? 'reached' : 'progress',
      g: p.g,
      target: tgt,
      pct,
      left,
      reached,
      main: p.g + ' of ' + tgt + ' g',
      right: reached ? 'Target reached · ' + pct + '%' : pct + '% · ' + left + ' g to go',
      bar: Math.min(100, pct),
    };
  }
  /** When the widget should redraw: next midnight, or the moment a muscle group finishes recovering. */
  function refreshOf(sum, now) {
    const times = [addDays(startOfDay(now), 1) + 60e3];
    if (sum) sum.recovering.forEach((r) => r.until > now && times.push(r.until + 60e3));
    return new Date(Math.min.apply(null, times));
  }

  function model(parsed, now) {
    now = now == null ? Date.now() : now;
    if (!parsed || !parsed.ok) {
      const reason = (parsed && parsed.reason) || 'missing';
      const hero =
        reason === 'missing'
          ? { kicker: 'FORGE', tone: 'muted', title: 'Connect Forge', sub: 'Forge → Settings → Home Screen widget', dim: false }
          : reason === 'newer'
            ? { kicker: 'FORGE', tone: 'warn', title: 'Update this script', sub: 'Forge sent a newer summary format', dim: false }
            : { kicker: 'FORGE', tone: 'warn', title: 'Update from Forge', sub: 'The saved summary couldn’t be read', dim: false };
      return { state: reason === 'missing' ? 'missing' : 'invalid', hero, readiness: null, week: null, last: null, protein: null, updated: null, refreshAt: refreshOf(null, now) };
    }
    const sum = parsed.summary;
    const fr = freshness(sum, now);
    const state = !sum.count && fr !== 'expired' ? 'empty' : fr;
    return {
      state,
      stale: fr !== 'fresh',
      hero: heroOf(sum, fr, now),
      readiness: readinessOf(sum, fr, now),
      week: weekOf(sum, fr, now),
      last: lastOf(sum, now),
      protein: proteinOf(sum, now),
      updated: { at: sum.generatedAt, text: daysBetween(sum.generatedAt, now) <= 0 ? 'Updated ' + clock(sum.generatedAt) : 'Updated ' + whenShort(sum.generatedAt, now) },
      refreshAt: refreshOf(sum, now),
    };
  }

  /* ───────── Drawing (Scriptable widget API) ───────── */
  // Forge's own palette (css/app.css): light / dark
  const P = {
    bg: ['#ffffff', '#1a1a18'],
    text: ['#171716', '#ededea'],
    text2: ['#62625e', '#a6a6a0'],
    text3: ['#9b9b95', '#6f6f6a'],
    accent: ['#2f6b4f', '#7db592'],
    warn: ['#a37500', '#d5ab4f'],
    track: ['#eeeeea', '#2c2c29'],
  };
  const col = (k) => Color.dynamic(new Color(P[k][0]), new Color(P[k][1]));
  const toneCol = (t) => col(t === 'accent' ? 'accent' : t === 'warn' ? 'warn' : 'text3');
  const readyCol = (t) => col(t === 'ready' ? 'accent' : t === 'recovering' ? 'warn' : 'text3');

  function text(stack, str, font, color, opts) {
    const t = stack.addText(String(str));
    t.font = font;
    t.textColor = color;
    t.lineLimit = (opts && opts.lines) || 1;
    t.minimumScaleFactor = (opts && opts.scale) || 0.75;
    return t;
  }
  function dot(stack, size, fill, ring, ringWidth) {
    const d = stack.addStack();
    d.size = new Size(size, size);
    d.cornerRadius = size / 2;
    if (fill) d.backgroundColor = fill;
    if (ring) {
      d.borderColor = ring;
      d.borderWidth = ringWidth || 1.5;
    }
    return d;
  }
  function weekDots(stack, week, size, gap) {
    const row = stack.addStack();
    row.layoutHorizontally();
    week.days.forEach((d, i) => {
      if (i) row.addSpacer(gap);
      const c = row.addStack();
      c.layoutVertically();
      c.centerAlignContent();
      const lr = c.addStack();
      lr.size = new Size(size, 0);
      lr.centerAlignContent();
      text(lr, d.letter, Font.semiboldSystemFont(9), d.today ? col('text') : col('text3'), { scale: 1 });
      c.addSpacer(3);
      if (d.state === 'done') dot(c, size, col('accent'));
      else if (d.state === 'run') dot(c, size, null, col('accent'), 2);
      else if (d.today) dot(c, size, null, col('text'), 1.5);
      else dot(c, size, col('track'));
    });
    return row;
  }

  /** Left column: kicker, what's up next, its detail, then readiness (or what to do instead). */
  function header(stack, m) {
    const h = m.hero;
    text(stack, h.kicker, Font.semiboldSystemFont(11), toneCol(h.tone), { scale: 0.8 });
    stack.addSpacer(2);
    text(stack, h.title, Font.boldSystemFont(22), h.dim ? col('text3') : col('text'), { scale: 0.6 });
    stack.addSpacer(1);
    text(stack, h.sub, Font.systemFont(13), col('text2'), { scale: 0.75 });
    stack.addSpacer(4);
    // statusRow keeps text at 80%+ of its size and truncates beyond that: readable beats complete on a widget
    if (m.readiness) statusRow(stack, readyCol(m.readiness.tone), false, m.readiness.text, col('text2'));
    else if (m.state === 'empty') statusRow(stack, col('text3'), true, 'Log your first workout in Forge', col('text2'));
    else if (m.state === 'expired') statusRow(stack, col('warn'), false, 'Recovery unknown', col('text2')); // the hero already says “Update in Forge”
    else if (m.state === 'missing' || m.state === 'invalid') statusRow(stack, col('text3'), true, 'Setup steps: docs/WIDGET.md', col('text3'));
  }
  /** A status line: a small dot (filled = state, ring = history) and one line of text. */
  function statusRow(stack, color, ring, str, strColor) {
    const row = stack.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();
    if (ring) dot(row, 7, null, color, 1.5);
    else dot(row, 7, color);
    row.addSpacer(6);
    text(row, str, Font.mediumSystemFont(12), strColor, { scale: 0.8 });
    return row;
  }
  /** Right column: "THIS WEEK", "2 of 4", seven day dots (12 pt, 8 pt apart = 132 pt wide), the last workout. */
  const WEEK_WIDTH = 132;
  function weekBlock(stack, week, last) {
    const b = stack.addStack();
    b.layoutVertically();
    b.size = new Size(WEEK_WIDTH, 0);
    const right = (fill) => {
      const r = b.addStack();
      r.layoutHorizontally();
      r.bottomAlignContent();
      r.addSpacer();
      fill(r);
      return r;
    };
    right((r) => text(r, week.note ? week.note.toUpperCase() : 'THIS WEEK', Font.semiboldSystemFont(11), week.note ? toneCol('warn') : col('text3'), { scale: 0.7 }));
    b.addSpacer(1);
    right((r) => {
      text(r, week.done == null ? '–' : String(week.done), Font.semiboldRoundedSystemFont(22), col('text'), { scale: 1 });
      r.addSpacer(4);
      text(r, 'of ' + week.goal, Font.mediumSystemFont(13), col('text2'), { scale: 0.8 });
    });
    b.addSpacer(4);
    weekDots(b, week, 12, 8);
    if (last) {
      b.addSpacer(3);
      right((r) => text(r, last.short, Font.mediumSystemFont(11), col('text3'), { scale: 0.8 }));
    }
    return b;
  }

  /** Width of the medium widget's content (widget width − 2 × 16 pt padding), from the screen's point width. */
  const MEDIUM_WIDTH = { 320: 292, 360: 329, 375: 329, 390: 338, 393: 338, 402: 338, 414: 360, 428: 364, 430: 364, 440: 364 };
  function contentWidth() {
    let w = 338;
    try {
      if (typeof Device !== 'undefined' && Device.screenSize) {
        const s = Device.screenSize();
        const pw = Math.round(Math.min(s.width, s.height));
        const keys = Object.keys(MEDIUM_WIDTH).map(Number).sort((x, y) => x - y);
        const k = keys.filter((x) => x <= pw).pop();
        if (pw === 375 && Math.max(s.width, s.height) < 700) w = 321; // 4.7-inch phones
        else if (pw === 414 && Math.max(s.width, s.height) < 800) w = 348; // 5.5-inch Plus phones
        else if (pw > 440) w = 305; // iPad: medium widgets there can be narrower than on a phone; never overflow
        else if (k) w = MEDIUM_WIDTH[k];
      }
    } catch (e) {}
    return w - 32;
  }
  /**
   * A thin bar from two stacks (track and fill). Scriptable 1.8's addProgress would also work, but how it sizes a
   * linear bar is only described, not shown; stacks behave the same in every version and exactly as in the preview.
   * `pct` null = empty track.
   */
  function bar(stack, pct, width) {
    const h = 6;
    const v = pct == null ? 0 : Math.max(0, Math.min(100, pct));
    const track = stack.addStack();
    track.layoutHorizontally();
    track.size = new Size(width, h);
    track.cornerRadius = h / 2;
    track.backgroundColor = col('track');
    if (v > 0) {
      const fill = track.addStack();
      fill.size = new Size(Math.max(h, Math.round((width * v) / 100)), h);
      fill.cornerRadius = h / 2;
      fill.backgroundColor = col('accent');
    }
    track.addSpacer();
    return track;
  }
  /** Bottom row: PROTEIN · "96 of 150 g" … "64% · 54 g to go", and the bar under it. */
  function proteinBlock(stack, pr) {
    const box = stack.addStack();
    box.layoutVertically();
    const row = box.addStack();
    row.layoutHorizontally();
    row.bottomAlignContent();
    text(row, 'PROTEIN', Font.semiboldSystemFont(11), col('text3'), { scale: 0.8 });
    row.addSpacer(8);
    if (pr.g != null && pr.target) {
      text(row, String(pr.g), Font.semiboldRoundedSystemFont(15), col('text'), { scale: 0.8 });
      row.addSpacer(3);
      text(row, 'of ' + pr.target + ' g', Font.mediumSystemFont(12), col('text2'), { scale: 0.8 });
    } else if (pr.g != null) {
      text(row, String(pr.g), Font.semiboldRoundedSystemFont(15), col('text'), { scale: 0.8 });
      row.addSpacer(3);
      text(row, 'g today', Font.mediumSystemFont(12), col('text2'), { scale: 0.8 });
    } else text(row, pr.main, Font.mediumSystemFont(12), pr.state === 'stale' || pr.state === 'absent' ? toneCol('warn') : col('text2'), { scale: 0.75 });
    row.addSpacer();
    if (pr.right) text(row, pr.right, Font.mediumSystemFont(12), pr.reached ? col('accent') : col('text2'), { scale: 0.75 });
    box.addSpacer(4);
    bar(box, pr.bar, contentWidth());
    return box;
  }

  /**
   * Medium — the main widget. Top: what's up next and readiness (left), this week and the last workout (right).
   * Bottom: today's protein across the full width.
   *   UP NEXT                          THIS WEEK
   *   Push                             2 of 4
   *   Lighter · about 45 min           ● ● ○ ○ ○ ○ ○
   *   ● Legs recovering until 6 pm     Last: Lower Body · yesterday
   *   PROTEIN  96 of 150 g                     64% · 54 g to go
   *   ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬
   */
  function medium(w, m) {
    const top = w.addStack();
    top.layoutHorizontally();
    top.topAlignContent();
    const hero = top.addStack();
    hero.layoutVertically();
    header(hero, m);
    top.addSpacer(10); // keeps the hero's text off the week column; the flexible spacer then pushes it right
    top.addSpacer();
    if (m.week) weekBlock(top, m.week, m.last);
    w.addSpacer();
    if (m.protein) proteinBlock(w, m.protein);
  }

  function build(m, family) {
    const w = new ListWidget();
    w.backgroundColor = col('bg');
    w.setPadding(16, 16, 16, 16);
    w.refreshAfterDate = m.refreshAt;
    if (TAP_URL) w.url = TAP_URL;
    // Small and large come later (docs/WIDGET.md → Stages); until then every size draws the medium layout's content
    medium(w, m);
    return w;
  }

  return { VERSION, FILE, decode, validate, parse, model, build, _: { startOfWeek, daysBetween, relDay, freshness, dayKey, contentWidth } };
})();

/* ───────── Scriptable entry point ───────── */
async function main() {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.documentsDirectory(), FW.FILE);
  const q = (typeof args !== 'undefined' && args.queryParameters) || {};
  let note = null;
  if (q.summary) {
    // Sent from Forge: check it fully before replacing the saved one, so a bad link never wipes good data
    let incoming = null;
    try {
      incoming = FW.decode(q.summary);
    } catch (e) {}
    const v = FW.validate(incoming);
    if (v.ok) fm.writeString(path, JSON.stringify(incoming));
    else note = v.reason === 'newer' ? 'Forge sent a newer summary format. Update this script from docs/WIDGET.md.' : 'The update from Forge couldn’t be read, so the previous summary was kept.';
  }
  const saved = fm.fileExists(path) ? fm.readString(path) : null;
  const m = FW.model(FW.parse(saved), Date.now());
  const w = FW.build(m, config.widgetFamily || 'medium');
  if (config.runsInWidget) Script.setWidget(w);
  else {
    if (note) {
      const a = new Alert();
      a.title = 'Forge Widget';
      a.message = note;
      a.addAction('OK');
      await a.present();
    }
    await w.presentMedium(); // what the Home Screen widget now shows
  }
  Script.complete();
}

// Scriptable defines Script and config; the preview page and the tests don't, so they only get FW
if (typeof Script !== 'undefined' && typeof config !== 'undefined' && typeof ListWidget !== 'undefined') main();
else if (typeof module !== 'undefined' && module.exports) module.exports = FW;
if (typeof globalThis !== 'undefined') globalThis.ForgeWidget = FW;
