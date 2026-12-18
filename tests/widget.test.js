/* Home Screen widget: node tests/widget.test.js
 * Part A drives js/widget.js (the summary Forge hands to Scriptable) through real WT.db history.
 * Part B drives widget/forge-widget.js's view model: missing vs empty vs fresh vs stale vs expired, recovery that ages
 * without a new summary, the Monday rollover. Part C draws every state through the Scriptable stand-in.
 * Run at other times of day too: FORGE_TEST_TIME=00:10 / 23:50 node tests/widget.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const clock = require('./clock').freezeAt(20, 0);
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
const FILES = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8').match(/js\/[a-z0-9-]+\.js/g).filter((f) => !/views-|\/ui\.js|scan|media|icons|charts|vendor|lookup/.test(f));
for (const f of FILES) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
require('../widget/scriptable-shim.js');
const FW = require('../widget/forge-widget.js');
const WT = globalThis.WT, W = WT.widget, S = globalThis.ScriptableShim;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ FAIL:', m); } };
const section = (t) => console.log('\n' + t);
const DAY = 864e5, H = 3600e3;
const NOW = Date.now();

/* ───────── fixtures ───────── */
let n = 0;
const set = (w, r) => ({ w: String(w), r: String(r), done: true });
const exo = (exId, sets) => ({ uid: 'u' + ++n, exId, name: exId, intensity: 'standard', targetSets: sets, repMin: 8, repMax: 12, sets: Array.from({ length: sets }, () => set(40, 10)) });
function session(type, endAgoMs, exercises, extra) {
  const end = NOW - endAgoMs;
  return Object.assign({ id: 's' + ++n, type, title: WT.typeName(type), startedAt: new Date(end - 50 * 60e3).toISOString(), endedAt: new Date(end).toISOString(), durationSec: 3000, totals: { sets: 9, volume: 1000 }, prs: [], exercises }, extra || {});
}
const legs = (ago) => session('legs', ago, [exo('goblet-squat', 5), exo('goblet-squat', 5)]);
const push = (ago) => session('push', ago, [exo('db-bench-press', 4)]);
const run = (ago) => session('cardio', ago, [Object.assign(exo('outdoor-run', 1), { sets: [{ time: '25', dist: '3', done: true }] })], { title: 'Run' });
function reset(history) {
  WT.resetAll();
  WT.db.profile.strengthPerWeek = 4;
  WT.db.profile.runsPerWeek = 1;
  WT.db.history = history || [];
  WT.save(true);
}
const parsed = (sum) => FW.validate(JSON.parse(JSON.stringify(sum)));

/* ═════════ A. The summary Forge builds ═════════ */
section('A1 · empty Forge: a real "no workouts", not missing data');
reset([]);
let sum = W.summary();
ok(sum.app === 'forge' && sum.v === 1 && !isNaN(Date.parse(sum.generatedAt)), 'header: app, version, time');
ok(sum.count === 0 && sum.sessions.length === 0 && sum.last === null && sum.recovering.length === 0, 'count 0, no sessions, no last workout, nothing recovering');
ok(sum.next && sum.next.kind === 'strength' && sum.next.name === WT.typeName(WT.db.profile.preferredType || 'full'), 'next = Forge’s starting recommendation: ' + (sum.next && sum.next.name));
ok(sum.goals.strength === 4 && sum.goals.runs === 1, 'goals from the profile');

section('A2 · history: sessions, last workout, matches Home');
const hist = [push(6 * DAY), run(3 * DAY), legs(20 * H)];
reset(hist);
WT.suggestNext(); // Home's first render fills the health module's default sync fields; the summary adds nothing beyond that
const before = JSON.stringify(WT.db);
const beforeStore = mem['wt.data.v1'];
sum = W.summary();
ok(JSON.stringify(WT.db) === before, 'building the summary leaves WT.db untouched (beyond what Home itself does)');
ok(sum.count === 3 && sum.sessions.length === 3, 'three sessions carried');
ok(sum.sessions.every((s) => s.length === 4 && s[0] < s[1]), 'session tuples: start < end');
const runTuple = sum.sessions.find((s) => s[3] === 1);
ok(runTuple && runTuple[2] === 0, 'the run counts as a run, not as strength (Home’s rule: type cardio)');
ok(sum.last && sum.last.title === 'Legs' && sum.last.sets === 10 && sum.last.min === 50, 'last workout: Legs, 10 sets, 50 min');
const sugg = WT.suggestNext();
ok(sum.next.kind === sugg.kind && sum.next.type === (sugg.type || null), 'next is exactly WT.suggestNext(): ' + sum.next.kind + ' ' + sum.next.name);
ok(sum.next.reason.length <= 110 && !/\s{2}/.test(sum.next.reason), 'reason trimmed to one short sentence');
const weekStart = WT.startOfWeek(new Date()).getTime();
const homeStrength = WT.stats().weeks.slice(-1)[0].strength;
const widgetModel = FW.model(parsed(sum), NOW);
ok(widgetModel.week.done === homeStrength, `week count equals Home’s “This week” (${widgetModel.week.done} = ${homeStrength})`);
ok(sum.sessions.every((s) => s[0] >= NOW - W.HISTORY_DAYS * DAY), 'only the last 42 days are carried');

section('A3 · recovery: Forge’s own rule, with the moment each group comes off the list');
const rec = sum.recovering.find((r) => r.g === 'legs');
const an = WT.trainingAnalysis({ weekly: {}, fatigue: WT.muscleLoad(48) });
ok(an.recovering.includes('legs') && rec, 'legs are recovering now (10 hard sets 20 h ago), as Forge says');
const legsEnd = NOW - 20 * H;
ok(rec && rec.until === legsEnd + 48 * H + 1, 'recovering until the session leaves the 48 h window');
ok(rec && !WT.trainingAnalysis({ weekly: {}, fatigue: WT.muscleLoad(48, rec.until) }).recovering.includes('legs'), 'Forge agrees legs are recovered at that moment');
ok(rec && WT.trainingAnalysis({ weekly: {}, fatigue: WT.muscleLoad(48, rec.until - 2) }).recovering.includes('legs'), '…and not a moment before');
ok(sum.recovering.every((r) => an.recovering.includes(r.g)), 'no group listed that Forge doesn’t list');
reset([push(3 * DAY)]);
ok(W.summary().recovering.length === 0, 'nothing recovering after a light session 3 days ago');

section('A4 · size, encoding, own storage key');
const many = [];
for (let i = 0; i < 60; i++) many.push(i % 3 === 0 ? run(i * 20 * H + 3 * H) : push(i * 20 * H + 3 * H));
reset(many);
sum = W.summary();
const url = W.url(sum);
ok(JSON.stringify(sum).length < 2500, 'summary under 2.5 KB with 60 sessions: ' + JSON.stringify(sum).length + ' B');
ok(url.length < 4000 && url.startsWith('scriptable:///run/Forge%20Widget?summary='), 'URL: ' + url.length + ' chars, scriptable:///run/Forge%20Widget');
ok(/^[A-Za-z0-9_-]+$/.test(url.split('summary=')[1]), 'base64url payload needs no escaping');
WT.sessions().slice(-1)[0].title = 'Push — día ✓'; // the newest session (sessions() shares the objects)
sum = W.summary();
ok(FW.decode(W.encode(sum)).last.title === 'Push — día ✓', 'non-ASCII titles survive Forge → widget decoding');
ok(JSON.stringify(W.decode(W.encode(sum))) === JSON.stringify(sum), 'encode / decode round trip');
reset(hist);
const storeBefore = mem['wt.data.v1'];
const sentUrl = W.send({ dryRun: true });
ok(mem['wt.data.v1'] === storeBefore, 'sending never changes wt.data.v1');
ok(mem[W.STATE_KEY] && JSON.parse(mem[W.STATE_KEY]).setup === true && sentUrl.includes('summary='), 'its own state lives under ' + W.STATE_KEY);
ok(!W.outOfDate(), 'just sent → not out of date');
WT.db.history.push(push(1 * H));
ok(W.outOfDate(), 'a new workout → out of date');
WT.db.history.pop();
ok(!W.outOfDate(), 'same data again → up to date (signature is about data, not time)');
mem[W.STATE_KEY] = '{not json';
ok(W.state().setup === false && W.state().sig === null, 'corrupt widget state → defaults, no throw');
delete mem[W.STATE_KEY];
ok(!W.outOfDate(), 'never set up → never nags');
reset([]);
ok(beforeStore !== undefined, 'fixture sanity');

/* ═════════ B. The widget’s view model ═════════ */
section('B1 · missing, unreadable, newer: never guesses');
let m = FW.model(FW.parse(null), NOW);
ok(m.state === 'missing' && m.hero.title === 'Connect Forge' && !m.week && !m.readiness && !m.last, 'no file → Connect Forge, nothing else');
m = FW.model(FW.parse('{"oops"'), NOW);
ok(m.state === 'invalid' && m.hero.title === 'Update from Forge', 'corrupt file → Update from Forge');
m = FW.model(FW.parse(JSON.stringify({ app: 'other', v: 1 })), NOW);
ok(m.state === 'invalid', 'someone else’s JSON → invalid');
m = FW.model(FW.parse(JSON.stringify({ app: 'forge', v: 2, generatedAt: new Date().toISOString(), count: 1, sessions: [] })), NOW);
ok(m.state === 'invalid' && m.hero.title === 'Update this script', 'newer format → asks to update the script, shows no data');
m = FW.model(FW.parse(JSON.stringify({ app: 'forge', v: 1, generatedAt: 'yesterday', count: 1, sessions: [] })), NOW);
ok(m.state === 'invalid', 'bad date → invalid');

section('B2 · empty vs fresh vs stale vs expired');
reset([]);
const emptySum = W.summary();
m = FW.model(parsed(emptySum), NOW);
ok(m.state === 'empty' && m.hero.sub === 'No workouts logged yet' && !m.readiness, 'Forge has no workouts → says so; no readiness invented');
ok(m.week.known && m.week.done === 0, 'empty week is a known 0');
m = FW.model(parsed(emptySum), NOW + DAY);
ok(m.hero.kicker === 'NOT UPDATED TODAY' && m.hero.sub !== 'No workouts logged yet', 'an old empty summary doesn’t claim “no workouts” today');

reset(hist);
sum = W.summary();
const fresh = FW.model(parsed(sum), NOW);
ok(fresh.state === 'fresh' && !fresh.stale && fresh.hero.kicker === 'UP NEXT' && fresh.hero.title === sum.next.name && !fresh.hero.dim, 'today → UP NEXT ' + fresh.hero.title);
ok(fresh.readiness && fresh.readiness.tone === (sum.next.kind === 'recovery' ? 'rest' : 'recovering') && /Legs recovering/.test(fresh.readiness.text), 'readiness: ' + (fresh.readiness && fresh.readiness.text));
ok(fresh.last && /^Legs · (Today|Yesterday)$/.test(fresh.last.text), 'last workout: ' + (fresh.last && fresh.last.text));

const nextMorning = WT.startOfDay(new Date(NOW + DAY)).getTime() + 8 * H;
const stale = FW.model(parsed(sum), nextMorning);
ok(stale.state === 'stale' && stale.stale, 'next morning → stale');
ok(stale.hero.kicker === 'NOT UPDATED TODAY' && stale.hero.dim && /^Suggested yesterday · open Forge$/.test(stale.hero.sub), 'old suggestion dimmed and dated: ' + stale.hero.sub);
ok(stale.hero.title === sum.next.name, 'the dimmed title still names what was suggested (with its date)');
ok(stale.readiness && /^As of yesterday: /.test(stale.readiness.text), 'recovery labelled with its age: ' + (stale.readiness && stale.readiness.text));
const sameWeek = WT.startOfWeek(new Date(nextMorning)).getTime() === WT.startOfWeek(new Date(NOW)).getTime();
ok(!sameWeek || (stale.week.known && stale.week.note === 'As of yesterday'), 'week counts marked “as of”');

const expired = FW.model(parsed(sum), NOW + 8 * DAY);
ok(expired.state === 'expired' && expired.hero.title === 'Update in Forge' && expired.hero.kicker === 'OUT OF DATE', '8 days later → out of date');
ok(!expired.readiness && !expired.week.known && expired.week.done === null, 'expired: no recovery, no week count shown');
ok(expired.week.days.every((d) => d.state === 'unknown'), 'expired: week dots not filled from old data');
ok(expired.last && expired.last.title === 'Legs', 'the last workout is still a fact, so it stays');
const future = FW.model(parsed(sum), NOW - 3 * H);
ok(future.state === 'fresh', 'clock set back a little → treated as today, not as an error');

section('B3 · recovery ages on its own, without a new summary');
const legsUntil = sum.recovering.find((r) => r.g === 'legs').until;
const later = FW.model(parsed(sum), legsUntil + 60e3);
const stillSameDay = WT.startOfDay(new Date(legsUntil + 60e3)).getTime() === WT.startOfDay(new Date(NOW)).getTime();
ok(!/Legs/.test((later.readiness || {}).text || ''), 'after the 48 h window legs are no longer “recovering”: ' + (later.readiness || {}).text);
ok(!stillSameDay || later.readiness.tone === 'ready', 'same day → Fully recovered');
ok(fresh.refreshAt.getTime() <= legsUntil + 60e3, 'widget asks to redraw when legs finish recovering');
ok(fresh.refreshAt.getTime() <= WT.startOfDay(new Date(NOW + DAY)).getTime() + 60e3 + 1, '…and at midnight at the latest');

section('B4 · Monday rollover: no misleading “0 of 4”');
const lastSunday = WT.startOfWeek(new Date(NOW)).getTime() - 4 * H; // Sunday 20:00 of last week
const oldSum = Object.assign(JSON.parse(JSON.stringify(sum)), { generatedAt: new Date(lastSunday).toISOString() });
m = FW.model(parsed(oldSum), NOW);
ok(!m.week.known && m.week.done === null && m.week.note === 'Not updated this week', 'summary from last week → this week is “not updated”, count blank');
const thisWeekSum = Object.assign(JSON.parse(JSON.stringify(sum)), { generatedAt: new Date(Math.max(weekStart + 60e3, NOW - 60e3)).toISOString() });
ok(FW.model(parsed(thisWeekSum), NOW).week.known, 'summary from this week → counts shown');

section('B5 · rest day and workout in progress only count on the day they were true');
const restSum = JSON.parse(JSON.stringify(sum));
restSum.next = { kind: 'recovery', type: 'push', name: 'Recovery', load: 'normal', reason: 'You’ve trained 4 days in a row.', alt: 'Push' };
m = FW.model(parsed(restSum), NOW);
ok(m.readiness.tone === 'rest' && m.hero.title === 'Recovery' && m.hero.sub === 'Rest, or Push if you train', 'today: rest day — ' + m.hero.sub);
m = FW.model(parsed(restSum), nextMorning);
ok(m.readiness.tone !== 'rest' && m.hero.kicker === 'NOT UPDATED TODAY', 'next day: a rest day isn’t carried over');
const activeSum = Object.assign(JSON.parse(JSON.stringify(sum)), { active: { title: 'Pull', startedAt: NOW - 30 * 60e3 } });
ok(FW.model(parsed(activeSum), NOW).hero.kicker === 'IN PROGRESS', 'today: workout in progress');
ok(FW.model(parsed(activeSum), nextMorning).hero.kicker === 'NOT UPDATED TODAY', 'next day: an old “in progress” isn’t shown');

section('B6 · end to end: Forge → URL → widget');
reset(hist);
const payload = W.url().split('summary=')[1];
const v = FW.validate(FW.decode(payload));
ok(v.ok && FW.model(v, NOW).state === 'fresh', 'what Forge sends is what the widget accepts');
const tampered = FW.validate((() => { try { return FW.decode(payload.slice(0, -9)); } catch (e) { return null; } })());
ok(!tampered.ok, 'a cut-off link is rejected (the script then keeps the previous summary)');

/* ═════════ C. Drawing ═════════ */
section('C · every state draws without errors');
const states = {
  missing: FW.parse(null), invalid: FW.parse('x'), empty: parsed(emptySum), fresh: parsed(sum), rest: parsed(restSum), active: parsed(activeSum),
};
for (const [name, p] of Object.entries(states))
  for (const at of [NOW, nextMorning, NOW + 8 * DAY]) {
    let w = null, err = null;
    try { w = FW.build(FW.model(p, at), 'medium'); } catch (e) { err = e; }
    ok(!err && w && S.texts(w).length >= 3, `${name} @ +${Math.round((at - NOW) / DAY)}d draws (${err ? err.message : S.texts(w).join(' | ')})`);
  }
const drawn = S.texts(FW.build(fresh, 'medium'));
ok(drawn.includes('UP NEXT') && drawn.includes(fresh.hero.title) && drawn.includes(fresh.readiness.text), 'medium shows up next and readiness: ' + drawn.join(' | '));
ok(drawn.includes('THIS WEEK') && drawn.includes(String(fresh.week.done)) && drawn.includes('of ' + fresh.week.goal), 'medium shows this week (' + fresh.week.done + ' of ' + fresh.week.goal + ')');
ok(drawn.some((t) => t.startsWith('Last: ' + fresh.last.text)), 'medium shows the last workout');
const staleDrawn = S.texts(FW.build(stale, 'medium'));
ok(staleDrawn.includes('NOT UPDATED TODAY') && !staleDrawn.includes('UP NEXT'), 'stale never draws “UP NEXT”');
const expiredDrawn = S.texts(FW.build(expired, 'medium'));
ok(!expiredDrawn.includes(sum.next.name) && expiredDrawn.includes('–'), 'out of date: no suggestion, no count');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
