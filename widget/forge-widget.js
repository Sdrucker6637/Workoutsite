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
 *  - summary from today    → Up next, recovery, this week, last workout
 *  - from an earlier day   → "NOT UPDATED TODAY", the old suggestion dimmed and dated, counts marked "as of"
 *  - 7+ days old           → "Out of date": no suggestion and no recovery shown at all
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
    return { ok: true, summary: { generatedAt: Date.parse(s.generatedAt), count: s.count, goals: { strength: +goals.strength || 0, runs: +goals.runs || 0 }, sessions, next, last, active, recovering } };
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
    return { title, when: relDay(l.at, now), min: l.min > 0 ? l.min : null, sets: l.sets || 0, prs: l.prs || 0, text: title + ' · ' + relDay(l.at, now) };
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
      return { state: reason === 'missing' ? 'missing' : 'invalid', hero, readiness: null, week: null, last: null, updated: null, refreshAt: refreshOf(null, now) };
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

  function header(stack, m) {
    const h = m.hero;
    text(stack, h.kicker, Font.semiboldSystemFont(11), toneCol(h.tone), { scale: 0.8 });
    stack.addSpacer(3);
    text(stack, h.title, Font.boldSystemFont(24), h.dim ? col('text3') : col('text'), { scale: 0.6 });
    stack.addSpacer(2);
    text(stack, h.sub, Font.systemFont(13), col('text2'), { scale: 0.75 });
  }
  /** A status line: a small dot (filled = state, ring = history) and one line of text. */
  function statusRow(stack, color, ring, str, strColor) {
    const row = stack.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();
    if (ring) dot(row, 7, null, color, 1.5);
    else dot(row, 7, color);
    row.addSpacer(7);
    text(row, str, Font.mediumSystemFont(12), strColor, { scale: 0.7 });
    row.addSpacer();
    return row;
  }
  /** Right-aligned block: "THIS WEEK", "2 of 4", seven day dots (12 pt, 6 pt apart = 120 pt wide). */
  function weekBlock(stack, week) {
    const b = stack.addStack();
    b.layoutVertically();
    b.size = new Size(120, 0);
    const right = (fill) => {
      const r = b.addStack();
      r.layoutHorizontally();
      r.bottomAlignContent();
      r.addSpacer();
      fill(r);
      return r;
    };
    right((r) => text(r, week.note ? week.note.toUpperCase() : 'THIS WEEK', Font.semiboldSystemFont(11), week.note ? toneCol('warn') : col('text3'), { scale: 0.7 }));
    b.addSpacer(3);
    right((r) => {
      text(r, week.done == null ? '–' : String(week.done), Font.semiboldRoundedSystemFont(24), col('text'), { scale: 1 });
      r.addSpacer(4);
      text(r, 'of ' + week.goal, Font.mediumSystemFont(13), col('text2'), { scale: 0.8 });
    });
    b.addSpacer(7);
    weekDots(b, week, 12, 6);
    return b;
  }

  /**
   * Medium — the main widget. Top: what's up next (left) and this week (right). Bottom: recovery, then the last workout.
   *   UP NEXT                    THIS WEEK
   *   Push                        2 of 4
   *   Lighter · about 45 min    M T W T F S S
   *   ● Legs recovering until 6 pm
   *   ○ Last: Lower Body · Yesterday · 52 min
   */
  function medium(w, m) {
    const top = w.addStack();
    top.layoutHorizontally();
    top.topAlignContent();
    const hero = top.addStack();
    hero.layoutVertically();
    header(hero, m);
    top.addSpacer();
    if (m.week) weekBlock(top, m.week);
    w.addSpacer();
    const lines = w.addStack();
    lines.layoutVertically();
    if (m.readiness) statusRow(lines, readyCol(m.readiness.tone), false, m.readiness.text, col('text2'));
    else if (m.state === 'empty') statusRow(lines, col('text3'), true, 'Log your first workout in Forge', col('text2'));
    else if (m.state === 'expired') statusRow(lines, col('warn'), false, 'Recovery unknown · open Forge and update', col('text2'));
    if (m.last) {
      lines.addSpacer(5);
      statusRow(lines, col('text3'), true, 'Last: ' + m.last.text + (m.last.min ? ' · ' + m.last.min + ' min' : ''), col('text3'));
    }
    if (m.state === 'missing' || m.state === 'invalid') statusRow(lines, col('text3'), true, 'Setup steps: docs/WIDGET.md', col('text3'));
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

  return { VERSION, FILE, decode, validate, parse, model, build, _: { startOfWeek, daysBetween, relDay, freshness } };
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
