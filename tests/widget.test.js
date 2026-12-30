/* Home Screen widget: node tests/widget.test.js
 * Part A drives js/widget.js (the summary Forge hands to Scriptable) through real WT.db history.
 * Part B drives widget/forge-widget.js's view model: missing vs empty vs fresh vs stale vs expired, recovery that ages
 * without a new summary, the Monday rollover. Part C draws every state through the Scriptable stand-in. Part D covers
 * today's protein: Food's own totals and target, the out-of-date check, midnight, empty days and missing data.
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
ok(drawn.includes(fresh.last.short) && /^Last: Legs · (today|\w{3})$/.test(fresh.last.short), 'medium shows the last workout in the week column: ' + fresh.last.short);
const staleDrawn = S.texts(FW.build(stale, 'medium'));
ok(staleDrawn.includes('NOT UPDATED TODAY') && !staleDrawn.includes('UP NEXT'), 'stale never draws “UP NEXT”');
const expiredDrawn = S.texts(FW.build(expired, 'medium'));
ok(!expiredDrawn.includes(sum.next.name) && expiredDrawn.includes('–'), 'out of date: no suggestion, no count');


/* ═════════ D. Today's protein ═════════ */
const N = WT.nut;
const realNow = Date.now;
const at = (t) => (Date.now = () => t); // time travel (tests/clock.js keeps new Date() in step)
const back = () => (Date.now = realNow);
const today = () => N.dayKey();
const yesterday = () => N.addDays(N.dayKey(), -1);
const manual = (name, p, qty) => ({ name, qty: qty || 1, unit: 'serving', per: { p, cal: 100, c: 0, f: 0 }, src: 'manual', conf: 'user' });
const proteinTexts = (m) => { const w = FW.build(m, 'medium'); return S.texts(w); };
// The Food screen's own numbers (js/views-food.js summary(): N.dayTotals, N.targets, N.rp)
const food = (day) => { const t = N.dayTotals(day || today()); const tg = N.targets(); return { g: N.rp(t.p), n: t.n, target: tg.p, left: t.p < tg.p ? N.rp(tg.p - t.p) : 0, reached: t.p >= tg.p }; };

section('D1 · totals are the Food screen’s, including fractional amounts and rough estimates');
reset(hist);
let parsedFood = N.parse('2 chicken breasts, a protein shake').filter((x) => !x.unknown && !x.ambiguous);
ok(parsedFood.length === 2, 'parsed two foods from text: ' + parsedFood.map((x) => x.name).join(', '));
N.addItems(parsedFood, today(), 'lunch');
N.addItems([manual('Cottage cheese', 21.3, 1.5)], today(), 'snack'); // 31.95 g
const est = N.parse('large iced protein latte with almond milk').filter((x) => !x.unknown && !x.ambiguous);
ok(est.length === 1 && est[0].conf === 'estimated', 'a café drink is a rough estimate (conf: estimated): ' + (est[0] && est[0].name));
N.addItems(est, today(), 'breakfast');
N.addItems([manual('Yesterday’s steak', 60)], yesterday(), 'dinner');
const entriesBefore = JSON.stringify(WT.db.nutrition);
let pr = W.protein();
const f1 = food();
ok(JSON.stringify(WT.db.nutrition) === entriesBefore, 'reading protein changes no food entry, estimate or correction');
ok(pr.day === today() && pr.n === 4 && f1.n === 4, 'today’s 4 entries only (yesterday’s steak excluded): ' + pr.day);
ok(pr.g === f1.g && pr.target === f1.target && pr.left === f1.left && pr.reached === f1.reached, `same as the Food screen: ${pr.g} of ${pr.target} g, ${pr.left} g to go`);
const rawSum = N.entriesFor(today()).reduce((a, e) => a + e.per.p * e.qty, 0);
ok(pr.g === Math.round(rawSum), 'whole grams of the raw sum (' + rawSum.toFixed(2) + ' → ' + pr.g + ')');
ok(W.summary().protein && JSON.stringify(W.summary().protein) === JSON.stringify(pr), 'the summary carries it as `protein`');
m = FW.model(parsed(W.summary()), Date.now());
ok(m.protein.state === (pr.reached ? 'reached' : 'progress') && m.protein.main === pr.g + ' of ' + pr.target + ' g', 'widget: ' + m.protein.main + ' · ' + m.protein.right);
ok(m.protein.right === (pr.reached ? 'Target reached · ' + pr.pct + '%' : pr.pct + '% · ' + pr.left + ' g to go'), 'remaining and percent as Forge computed them');

section('D2 · nothing logged is not “0 g”');
reset(hist);
N.addItems([manual('Old lunch', 40)], yesterday(), 'lunch');
pr = W.protein();
ok(pr.n === 0 && pr.g === 0, 'Forge: n = 0 today (yesterday had food)');
m = FW.model(parsed(W.summary()), Date.now());
let tx = proteinTexts(m);
ok(m.protein.state === 'empty' && m.protein.bar === null && tx.includes('Nothing logged today'), 'widget: “Nothing logged today”, no bar fill');
ok(!tx.some((t) => /^0( g|%| of)|\b0 g\b|0%/.test(t)), 'no “0 g”, “0 of” or “0%” anywhere: ' + tx.slice(-3).join(' | '));
ok(tx.includes('Target ' + N.targets().p + ' g'), 'the target is still shown');

section('D3 · logging, editing, deleting, copying and moving food mark the widget out of date');
reset(hist);
W.send({ dryRun: true });
ok(!W.outOfDate(), 'just sent → up to date');
const [e1] = N.addItems([manual('Greek yogurt', 17)], today(), 'breakfast');
ok(W.outOfDate(), 'logging food today → out of date');
W.send({ dryRun: true });
N.updateEntry(e1.id, { qty: 2 });
ok(W.outOfDate() && W.protein().g === 34, 'editing the amount → out of date, next summary has 34 g');
W.send({ dryRun: true });
N.updateEntry(e1.id, { per: Object.assign({}, e1.per, { p: 20 }) });
ok(W.outOfDate() && W.protein().g === 40, 'correcting its protein → out of date, next summary has 40 g');
W.send({ dryRun: true });
N.updateEntry(e1.id, { name: 'Skyr', meal: 'snack' });
ok(!W.outOfDate(), 'renaming it or changing its meal doesn’t change protein → still up to date');
const [old] = N.addItems([manual('Chicken', 30)], yesterday(), 'dinner');
ok(!W.outOfDate(), 'logging food on an earlier day → still up to date');
N.updateEntry(old.id, { qty: 3 });
ok(!W.outOfDate(), 'editing an earlier day → still up to date');
N.copyEntries([old.id], today(), 'lunch');
ok(W.outOfDate() && W.protein().g === 40 + 90, 'copying it into today → out of date, total 130 g');
W.send({ dryRun: true });
const [old2] = N.addItems([manual('Tuna', 25)], yesterday(), 'lunch');
N.updateEntry(old2.id, { date: today() });
ok(W.outOfDate() && W.protein().g === 155 && W.protein().n === 3, 'moving an entry into today → out of date, 155 g from 3 entries');
W.send({ dryRun: true });
N.updateEntry(old2.id, { date: yesterday() });
ok(W.outOfDate() && W.protein().g === 130, 'moving it back out of today → out of date, 130 g');
W.send({ dryRun: true });
N.deleteEntry(e1.id);
ok(W.outOfDate() && W.protein().g === 90, 'deleting an entry → out of date, 90 g');
W.send({ dryRun: true });
N.deleteEntry(old.id);
ok(!W.outOfDate(), 'deleting an earlier day’s entry → still up to date');
WT.db.profile.proteinTarget = 160;
ok(W.outOfDate() && W.protein().target === 160, 'changing the protein target → out of date, target 160');
W.send({ dryRun: true });
const nutBefore = JSON.stringify(WT.db.nutrition);
W.signature(); W.summary(); W.send({ dryRun: true });
ok(JSON.stringify(WT.db.nutrition) === nutBefore, 'none of this writes to the food log');

section('D4 · midnight: yesterday’s protein is never shown as today’s');
reset(hist);
const day0 = WT.startOfDay(new Date(NOW)).getTime();
const t2359 = day0 + 23 * H + 59 * 60e3, t0001 = day0 + DAY + 60e3;
at(t2359);
N.addItems([manual('Late shake', 30)], N.dayKey(), 'snack');
const sumBefore = W.summary(t2359);
W.send({ dryRun: true });
ok(sumBefore.protein.day === N.dayKey(new Date(t2359)) && sumBefore.protein.g === 30, 'sent at 23:59: 30 g for ' + sumBefore.protein.day);
ok(FW.model(parsed(sumBefore), t2359).protein.main.startsWith('30 of'), 'widget at 23:59: 30 g');
const mAfter = FW.model(parsed(sumBefore), t0001);
tx = proteinTexts(mAfter);
ok(mAfter.protein.state === 'stale' && mAfter.protein.main === 'Not updated today' && mAfter.protein.bar === null, 'widget at 00:01, same summary: “Not updated today”');
const prRow = tx.slice(tx.indexOf('PROTEIN'));
ok(!prRow.some((t) => /\b30\b/.test(t)), 'yesterday’s 30 g isn’t drawn in the protein row after midnight: ' + prRow.join(' | '));
ok(FW.model(parsed(sumBefore), t2359).refreshAt.getTime() <= day0 + DAY + 60e3, 'at 23:59 the widget asks iOS to redraw just after midnight');
at(t0001);
ok(W.outOfDate(), 'Forge at 00:01: out of date (yesterday’s food is no longer today’s)');
const sumNext = W.summary(t0001);
ok(sumNext.protein.day === N.dayKey(new Date(t0001)) && sumNext.protein.n === 0, 'a summary made at 00:01 is for the new day, with nothing logged');
ok(FW.model(parsed(sumNext), t0001).protein.state === 'empty', 'widget: “Nothing logged today”, not 30 g');
N.addItems([manual('Breakfast eggs', 19)], N.dayKey(), 'breakfast');
ok(FW.model(parsed(W.summary(t0001 + 7 * H)), t0001 + 7 * H).protein.main.startsWith('19 of'), 'after logging on the new day: 19 g');
back();
reset(hist);
at(t2359); W.send({ dryRun: true }); at(t0001);
ok(!W.outOfDate(), 'nothing logged on either day → Forge doesn’t nag at midnight (the widget itself says “Not updated today”)');
back();

section('D5 · missing target, older summaries, malformed protein');
reset(hist);
WT.db.profile.proteinTarget = 0; // Forge treats a missing target as its own default (core.js / N.targets) — not the widget’s
ok(W.protein().target === N.targets().p, 'Forge’s summary uses Forge’s own target (' + N.targets().p + ' g), the one Food shows');
WT.db.profile.proteinTarget = 150;
N.addItems([manual('Chicken', 40)], today(), 'lunch');
sum = W.summary();
const noTarget = JSON.parse(JSON.stringify(sum)); Object.assign(noTarget.protein, { target: null, left: null, pct: null, reached: null });
m = FW.model(parsed(noTarget), Date.now());
tx = proteinTexts(m);
ok(m.protein.state === 'notarget' && m.protein.bar === null && tx.includes('No target set') && tx.includes('g today'), 'no target → grams only, “No target set”, no bar');
ok(!tx.some((t) => /%/.test(t)), 'no percentage without a target');
const older = JSON.parse(JSON.stringify(sum)); delete older.protein;
m = FW.model(parsed(older), Date.now());
ok(m.state === 'fresh' && m.hero.kicker === 'UP NEXT' && m.protein.state === 'absent' && proteinTexts(m).includes('Update from Forge to show protein'), 'older summary without protein: workout part unchanged, protein row asks for an update');
const bad = JSON.parse(JSON.stringify(sum)); bad.protein = { day: 'today', g: 'lots', n: 1 };
const vb = parsed(bad);
ok(vb.ok && FW.model(vb, Date.now()).protein.state === 'absent', 'malformed protein is dropped; the summary still loads');
const neg = JSON.parse(JSON.stringify(sum)); neg.protein.g = -5;
ok(FW.model(parsed(neg), Date.now()).protein.state === 'absent', 'negative grams rejected');

section('D6 · rounding and totals above target');
const proteinAt = (list, target) => { reset(hist); WT.db.profile.proteinTarget = target; N.addItems(list, today(), 'lunch'); return W.protein(); };
pr = proteinAt([manual('A', 49.8, 3)], 150); // 149.4
ok(pr.g === 149 && !pr.reached && pr.pct === 99 && pr.left === 1, '149.4 of 150 → 149 g, 99%, 1 g to go');
pr = proteinAt([manual('A', 49.9, 3)], 150); // 149.7
ok(pr.g === 150 && !pr.reached && pr.close && pr.pct === null && pr.left === null, '149.7 of 150 → Food’s 150 g, not reached (Food’s rule), marked close');
m = FW.model(parsed(W.summary()), Date.now());
ok(m.protein.main === '150 of 150 g' && m.protein.right === 'Under 1 g to go' && m.protein.bar === 99, 'widget: “150 of 150 g · Under 1 g to go” — never “99% · 0 g to go”');
pr = proteinAt([manual('A', 2.5)], 150);
ok(pr.g === 3 && pr.left === 147 && pr.pct === 2, '2.5 g → 3 g shown, 147 g to go, 2%: the numbers shown add up');
pr = proteinAt([manual('A', 50, 3)], 150);
ok(pr.reached && pr.pct === 100 && pr.left === 0, 'exactly 150 → reached, 100%');
m = FW.model(parsed(W.summary()), Date.now());
ok(m.protein.right === 'Target reached · 100%' && m.protein.bar === 100, 'widget: Target reached · 100%');
pr = proteinAt([manual('A', 56, 3)], 150);
m = FW.model(parsed(W.summary()), Date.now());
ok(pr.reached && pr.pct === 112 && m.protein.bar === 100 && m.protein.right === 'Target reached · 112%' && m.protein.main === '168 of 150 g', 'above target: 168 of 150 g, bar full, “Target reached · 112%”');
pr = proteinAt([manual('A', 67.5, 2)], 150); // 135 g = 90%: inside Forge's trend band, but not reached
ok(!pr.reached && pr.pct === 90, '90% is not “reached” (the Food screen’s 100% rule, not the 90% trend band)');
pr = proteinAt([manual('A', 0.3)], 150);
m = FW.model(parsed(W.summary()), Date.now());
ok(pr.n === 1 && pr.g === 0 && m.protein.state === 'progress' && m.protein.main === '0 of 150 g', 'food logged with ~0 g protein is a real 0 g (logged), unlike an empty day');

section('D7 · drawing the protein row');
reset(hist);
N.addItems([manual('Chicken', 96)], today(), 'lunch');
m = FW.model(parsed(W.summary()), Date.now());
let w = FW.build(m, 'medium');
const find = (n, k) => (n.kind === k ? [n] : []).concat((n.children || []).reduce((a, c) => a.concat(find(c, k)), []));
const prog = find(w, 'progress');
ok(prog.length === 0, 'the bar is drawn from stacks, not addProgress');
tx = S.texts(w);
ok(['PROTEIN', '96', 'of 150 g', '64% · 54 g to go'].every((t) => tx.includes(t)), 'PROTEIN · 96 of 150 g · 64% · 54 g to go');
ok(tx.indexOf('UP NEXT') < tx.indexOf('THIS WEEK') && tx.indexOf('THIS WEEK') < tx.indexOf('PROTEIN'), 'order: workout, week, protein');
const bars = find(w, 'stack').filter((s) => s.size && s.size.height === 6);
ok(bars.length === 2 && bars[0].size.width === FW._.contentWidth() && Math.abs(bars[1].size.width / bars[0].size.width - 0.64) < 0.01, 'a drawn bar, full content width, filled to 64%');
const emptyM = FW.model(parsed(Object.assign(JSON.parse(JSON.stringify(W.summary())), { protein: Object.assign({}, W.summary().protein, { n: 0, g: 0 }) })), Date.now());
w = FW.build(emptyM, 'medium');
ok(find(w, 'stack').filter((s) => s.size && s.size.height === 6).length === 1, '…and an empty day draws only the track');
const longLast = FW.model(parsed(Object.assign(JSON.parse(JSON.stringify(W.summary())), { last: { title: 'Custom: Chest, Shoulders, Triceps', at: Date.now() - 26 * H, min: 60 } })), Date.now());
ok(/^Last: .{1,15} · \w{3}$/.test(longLast.last.short) && longLast.last.short.includes('…'), 'a long last-workout title is shortened and keeps its day: ' + longLast.last.short);
ok(S.texts(FW.build(FW.model(FW.parse(null), Date.now()), 'medium')).every((t) => t !== 'PROTEIN'), 'not connected → no protein row');

section('E · small, large and Lock Screen');
reset([legs(26 * H), push(80 * H), push(9 * DAY), push(10 * DAY), run(9.5 * DAY)]);
N.addItems([manual('Chicken', 96)], today(), 'lunch');
{
  const now = Date.now(), s1 = W.summary();
  const f = FW.model(parsed(s1), now);
  const T = (mm, fam, param) => S.texts(FW.build(mm, fam, param));
  const all = ['small', 'large', 'extraLarge', 'accessoryCircular', 'accessoryRectangular', 'accessoryInline'];
  const cases = Object.assign({}, states, { fresh: parsed(s1), old: parsed(Object.assign(JSON.parse(JSON.stringify(s1)), { protein: undefined })) });
  for (const [name, p] of Object.entries(cases))
    for (const t of [now, now + DAY, now + 8 * DAY])
      for (const fam of all) for (const param of [null, 'protein']) {
        let tx2 = null, err = null;
        try { tx2 = T(FW.model(p, t), fam, param); } catch (e) { err = e; }
        ok(tx2 && tx2.length && !tx2.some((x) => /undefined|null|NaN/.test(x)), `${name} +${Math.round((t - now) / DAY)}d ${fam} ${param || ''} draws: ${err ? err.message : (tx2 || []).join(' | ')}`);
      }
  const sm = T(f, 'small');
  ok(sm.includes('UP NEXT') && sm.includes(f.hero.title) && sm.includes(f.week.done + ' of ' + f.week.goal) && sm.includes('96 of 150 g'), 'small: up next, week, protein: ' + sm.join(' | '));
  const lg = T(f, 'large');
  ok(['LAST 6 WEEKS', 'LAST WORKOUT', 'RECOVERY', 'PROTEIN', f.hero.reason].every((x) => lg.includes(x)), 'large adds the reason, six weeks, last workout and recovery');
  ok(f.weeks.length === 6 && f.weeks[5].done === f.week.done, 'the current week’s column equals the week count');
  const byForge = f.weeks.map((_, i) => { const a = WT.startOfWeek(new Date(now)); a.setDate(a.getDate() - 7 * (5 - i)); const b = new Date(a); b.setDate(b.getDate() + 7); return WT.sessions().filter((x) => x.type !== 'cardio' && new Date(x.startedAt) >= a && new Date(x.startedAt) < b).length; });
  ok(JSON.stringify(byForge) === JSON.stringify(f.weeks.map((x) => x.done)), 'week columns match Forge’s history, runs left out: ' + byForge);
  // Next Monday, with a summary at most six days old: the week it was sent in may be missing later workouts
  const mon = WT.startOfWeek(new Date(now)); mon.setDate(mon.getDate() + 7); mon.setHours(9);
  const later = FW.model(parsed(s1), mon.getTime());
  ok(later.state === 'expired' || (later.weeks[5].done === null && later.weeks[4].done === null && later.weeks[3].done === f.weeks[4].done), 'weeks the summary doesn’t fully cover are unknown, not low');
  const next = FW.model(parsed(s1), now + DAY);
  for (const fam of ['accessoryCircular', 'accessoryRectangular', 'accessoryInline'])
    for (const param of [null, 'protein']) ok(!T(next, fam, param).some((x) => /\d/.test(x) || x.includes(f.hero.title)), `the day after, Lock Screen ${fam} ${param || ''} shows no old number or suggestion`);
  ok(T(f, 'accessoryCircular', 'Protein ').includes('96g') && T(f, 'accessoryCircular').includes(f.week.done + '/' + f.week.goal), 'Parameter “protein” switches the circle');
  ok(!T(next, 'small').some((x) => x.includes('96')) && !T(next, 'large').includes('96'), 'yesterday’s protein never shows in small or large');
  const ring = find(FW.build(f, 'accessoryCircular', 'protein'), 'progress');
  ok(ring.length === 1 && ring[0].value === 64, 'the protein ring is at 64');
}
reset(hist);
const big = [];
for (let i = 0; i < 25; i++) big.push(manual('Food ' + i, 7.3, 1.25));
N.addItems(big, today(), 'snack');
const many2 = [];
for (let i = 0; i < 60; i++) many2.push(i % 3 === 0 ? run(i * 20 * H + 3 * H) : push(i * 20 * H + 3 * H));
WT.db.history = many2;
ok(W.url().length < 4000, 'URL still under 4,000 characters with 60 workouts and 25 foods today: ' + W.url().length);
reset([]);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
