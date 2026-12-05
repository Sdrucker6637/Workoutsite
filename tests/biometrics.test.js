/* Apple Watch biometrics (resting HR, daily active energy, watch workouts): node tests/biometrics.test.js
 * Parsing, units, dedupe, separation of daily vs workout metrics, trends with sparse data, context(), the mixed
 * body + biometric paste, gist sync, removal, backups, "never influences WT.generate", no tokens — and the
 * clipboard-only "Forge Biometrics" shortcut run against mock Apple Health. Mock data only. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto'), { execFileSync } = require('child_process');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'health.js', 'biometrics.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT, B = WT.health, BIO = WT.bio;
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };
const near = (a, b, eps = 0.05) => a != null && Math.abs(a - b) <= eps;
const DAY = 864e5;
/** A local time `daysAgo` days back at h:m, never in the future. */
const at = (daysAgo, h = 6, m = 30) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, m, 0, 0); return d > Date.now() - 6e5 ? new Date(Date.now() - 6e5) : d; };
const iso = (d) => d.toISOString();
const dayStart = (daysAgo) => { const d = new Date(Date.now() - daysAgo * DAY); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const key = (d) => B.dayKey(d);
function reset() {
  WT.resetAll();
  WT.db.profile.unit = 'lb';
  B.invalidate();
}
const bio = () => WT.db.health.bio;
const rhrLines = (days, fn, opts = {}) => {
  const out = [];
  for (let i = 0; i < days; i++) {
    if (opts.skip && opts.skip(i)) continue;
    out.push(`RestingHeartRate|${fn(i).toFixed(1)}|count/min|${iso(at(days - 1 - i))}|Apple Watch`);
  }
  return out;
};
const energyDay = (daysAgo, kcal) => `ActiveEnergy|${kcal}|kcal|${iso(dayStart(daysAgo))}|Apple Watch|end=${iso(dayStart(daysAgo - 1))}`;

/* ═════════ Parsing ═════════ */
console.log('Parsing variants');
{
  reset();
  const t1 = '2026-11-29T06:10:00-05:00';
  const p = B.parse([
    'forge-bio|1|2026-11-30T09:00:00Z|count=12',
    `RestingHeartRate|58|count/min|${t1}|Apple Watch`,
    'Resting Heart Rate;61,5;bpm;2026-11-28T06:10:00-05:00;Apple Watch',
    'HKQuantityTypeIdentifierRestingHeartRate\t1\tcount/s\t2026-11-27T06:10:00-05:00\tApple Watch',
    'RestingHeartRate|57 bpm|2026-11-26T06:10:00-05:00|Apple Watch',
    'ActiveEnergyDay|512,4|kcal|2026-11-28|Apple Watch',
    'Active Energy|2092|kJ|2026-11-27T00:00:00-05:00|Apple Watch|end=2026-11-28T00:00:00-05:00',
    'ActiveEnergy|10|Cal|2026-11-26T09:00:00-05:00|Apple Watch',
    'ActiveEnergy|20.5|kcal|2026-11-26T10:00:00-05:00|iPhone',
    'Workout|45:30||2026-11-28T17:30:00-05:00|Apple Watch|end=2026-11-28T18:15:30-05:00|kcal=310|avgHr=128|kind=Traditional Strength Training',
    'Workout|1.5|h|2026-11-25T08:00:00-05:00|Apple Watch|kj=1255.2',
    'HeartRate|110|count/min|2026-11-25T08:10:00-05:00|Apple Watch',
  ].join('\n'));
  const pb = p.bio;
  ok(pb && pb.meta.header && pb.meta.version === 1 && pb.meta.count === '12' && pb.meta.generatedAt === '2026-11-30T09:00:00Z', 'forge-bio header recognised (version, generated-at, count)');
  ok(!p.meta.header && p.samples.length === 0 && p.rejected.length === 0, 'biometric lines and header never land in the body parse result');
  ok(pb.rhr.length === 4 && pb.rhr.map((r) => r.v).join() === '58,61.5,60,57', 'resting HR: count/min, bpm, decimal comma, count/s (×60), value+unit in one field');
  ok(Date.parse(pb.rhr[0].t) === Date.parse(t1), 'original timestamp (with offset) preserved');
  const days = pb.energy.filter((e) => e.daily);
  ok(days.length === 2 && near(days[0].v, 512.4) && days[0].d === '2026-11-28', 'ActiveEnergyDay with a bare date = that LOCAL day, decimal comma');
  ok(near(days[1].v, 500, 0.01), 'kJ → kcal (2092 kJ = 500 kcal); a sample spanning a whole day is a daily total');
  ok(pb.energy.filter((e) => !e.daily).length === 2, 'short active-energy samples are raw samples (summed per day later)');
  ok(pb.workouts.length === 2 && pb.workouts[0].durMin === 45.5 && pb.workouts[0].kcal === 310 && pb.workouts[0].avgHr === 128 && pb.workouts[0].kind === 'Traditional Strength Training', 'workout: h:mm:ss duration, end, kcal, avg HR, kind');
  ok(pb.workouts[1].durMin === 90 && pb.workouts[1].kcal === 300 && Date.parse(pb.workouts[1].end) - Date.parse(pb.workouts[1].start) === 90 * 6e4, 'workout: hours, kJ energy, end computed from the duration');
  ok(pb.hr.length === 1, 'heart-rate samples collected (only used for workout averages)');
  const j = B.parse(JSON.stringify({ samples: [{ type: 'HKQuantityTypeIdentifierRestingHeartRate', value: 55, unit: 'count/min', date: '2026-11-29T06:00:00Z', source: 'Apple Watch' }, { type: 'Weight', value: 84, unit: 'kg', date: '2026-11-29T07:00:00Z' }], workouts: [{ start: '2026-11-29T17:00:00Z', end: '2026-11-29T17:40:00Z', activeEnergy: 250, averageHeartRate: 121, type: 'Walking', source: 'Apple Watch' }] }));
  ok(j.samples.length === 1 && j.bio.rhr.length === 1 && j.bio.workouts.length === 1 && j.bio.workouts[0].durMin === 40 && j.bio.workouts[0].avgHr === 121, 'JSON: biometric samples + workouts array, body sample unaffected');
}

console.log('Missing data, timestamps and implausible values are skipped and counted');
{
  reset();
  const p = B.parse([
    'RestingHeartRate|58|count/min||Apple Watch',
    'RestingHeartRate|58|count/min|yesterday|Apple Watch',
    'RestingHeartRate|300|count/min|2026-11-29T06:00:00Z|Apple Watch',
    'RestingHeartRate|abc|count/min|2026-11-29T06:00:00Z|Apple Watch',
    'RestingHeartRate|58|mmHg|2026-11-29T06:00:00Z|Apple Watch',
    'RestingHeartRate|58|count/min|2099-01-01T06:00:00Z|Apple Watch',
    'ActiveEnergyDay|0|kcal|2026-11-29|Apple Watch',
    'ActiveEnergyDay|25000|kcal|2026-11-29|Apple Watch',
    'ActiveEnergy|500|furlongs|2026-11-29T06:00:00Z|Apple Watch',
    'Workout|0|min|2026-11-29T06:00:00Z|Apple Watch',
    'Workout|30|min|2026-11-29|Apple Watch',
    'Workout|30|min|2026-11-29T06:00:00Z|Apple Watch|avgHr=300',
    'Workout|30|min|2026-11-29T06:00:00Z|Apple Watch|end=2026-11-29T05:00:00Z',
    'Workout||min|2026-11-29T06:00:00Z|Apple Watch',
    'RestingHeartRate|56|count/min|2026-11-29T06:00:00Z|Apple Watch',
  ].join('\n'));
  ok(p.bio.rhr.length === 1 && p.bio.rejected.length === 14, `14 bad lines rejected, 1 kept (got ${p.bio.rejected.length} / ${p.bio.rhr.length})`);
  const reasons = p.bio.rejected.map((r) => r.reason).join(' | ');
  ok(/Missing or unreadable date/.test(reasons) && /out of plausible range/.test(reasons) && /future/.test(reasons) && /0 kcal/.test(reasons) && /ends before it starts/.test(reasons) && /needs a start date and time/.test(reasons), 'each rejection says why');
  ok(p.rejected.length === 0, 'body rejected count unaffected by biometric rejections');
  const r = B.importText(p && ['RestingHeartRate|300|count/min|2026-11-29T06:00:00Z|x', 'RestingHeartRate|56|count/min|2026-11-29T06:00:00Z|Apple Watch'].join('\n'), 'paste');
  ok(r.bio.received === 1 && r.bio.added === 1 && r.bio.rejected === 1 && r.rejected === 0 && r.received === 0, 'import result counts biometric lines separately');
}

/* ═════════ Dedupe ═════════ */
console.log('Dedupe and re-import');
{
  reset();
  const lines = ['forge-bio|1|' + iso(new Date())].concat(rhrLines(30, (i) => 60 - i * 0.05), [energyDay(3, 480), energyDay(2, 530.5)], [`Workout|40|min|${iso(at(2, 18))}|Apple Watch|kcal=300`]);
  const r1 = B.importText(lines.join('\n'), 'paste');
  ok(r1.bio.added === 33 && r1.bio.byKind.rhr === 30 && r1.bio.byKind.daily === 2 && r1.bio.byKind.workouts === 1, 'first import adds everything');
  const r2 = B.importText(lines.join('\n'), 'paste');
  ok(r2.bio.added === 0 && r2.bio.updated === 0 && r2.bio.duplicates === 33 && bio().rhr.length === 30 && bio().daily.length === 2 && bio().workouts.length === 1, 're-importing the same payload adds nothing');
  // Timestamp rounded differently by another export (within 90 s) is the same reading
  const shifted = rhrLines(30, (i) => 60 - i * 0.05).map((l) => l.replace(/\|([^|]+)\|Apple Watch$/, (m, t) => `|${iso(new Date(Date.parse(t) + 45e3))}|Apple Watch`));
  ok(B.importText(shifted.join('\n')).bio.added === 0, 'timestamps within 90 s are the same reading');
  // Apple recalculated a resting HR at the same timestamp → value updated, not duplicated
  const last = rhrLines(30, (i) => 60 - i * 0.05).pop().replace(/\|[\d.]+\|count/, '|63|count');
  const r3 = B.importText(last);
  ok(r3.bio.updated === 1 && bio().rhr.length === 30 && bio().rhr[29].v === 63, 'same timestamp, new value → updated in place');
  // Partial-day active energy: the larger (later) total wins; an older, smaller payload never lowers it
  const today = key(new Date());
  B.importText(`ActiveEnergyDay|210|kcal|${today}|Apple Watch`);
  B.importText(`ActiveEnergyDay|455|kcal|${today}|Apple Watch`);
  B.importText(`ActiveEnergyDay|210|kcal|${today}|Apple Watch`);
  ok(bio().daily.find((d) => d.d === today).activeKcal === 455, 'partial day: max cumulative total kept (210 → 455, re-import of 210 ignored)');
  // Raw samples are summed per day; a later grouped total replaces the partial sum
  const d5 = dayStart(5);
  const raw = [1, 2, 3].map((h) => `ActiveEnergy|50|kcal|${iso(new Date(d5.getTime() + h * 36e5))}|Apple Watch`);
  B.importText(raw.join('\n'));
  const rec = bio().daily.find((d) => d.d === key(d5));
  ok(rec && rec.activeKcal === 150 && rec.partial, 'raw samples summed per local day and marked partial');
  B.importText(energyDay(5, 612));
  const rec2 = bio().daily.find((d) => d.d === key(d5));
  ok(rec2.activeKcal === 612 && !rec2.partial, 'a full daily total replaces the partial sum');
  // Workouts: a later import fills in heart rate; no duplicate workout
  const wl = `Workout|40|min|${iso(at(2, 18))}|Apple Watch|kcal=300|avgHr=131`;
  const r4 = B.importText(wl);
  ok(r4.bio.updated === 1 && bio().workouts.length === 1 && bio().workouts[0].avgHr === 131 && bio().workouts[0].kcal === 300, 'workout: same start → fields filled in, still one workout');
}

/* ═════════ Separation ═════════ */
console.log('Daily activity and workout metrics stay separate');
{
  reset();
  const ws = at(1, 18);
  const lines = [energyDay(1, 600), `Workout|50|min|${iso(ws)}|Apple Watch|kcal=400`];
  for (let k = 0; k < 6; k++) lines.push(`HeartRate|${120 + k * 2}|count/min|${iso(new Date(ws.getTime() + (k + 1) * 6e5))}|Apple Watch`);
  lines.push(`HeartRate|70|count/min|${iso(new Date(ws.getTime() - 36e5))}|Apple Watch`);
  const r = B.importText(lines.join('\n'));
  ok(bio().daily.length === 1 && bio().daily[0].activeKcal === 600, 'workout energy is NOT added to the day’s active energy');
  ok(bio().workouts[0].kcal === 400, 'workout keeps its own energy');
  ok(bio().workouts[0].avgHr === 124 && bio().workouts[0].avgHrFrom === 'samples', 'workout average HR = mean of the heart-rate samples inside it (ignores those before / after)');
  ok(!('hr' in bio()) && r.bio.hrSamples === 7, 'raw heart-rate samples are not stored');
  ok(!WT.db.health.samples.length, 'nothing written to the body-composition samples');
  // A recorded average is never replaced by a computed one
  B.importText(`Workout|50|min|${iso(ws)}|Apple Watch|avgHr=140`);
  ok(bio().workouts[0].avgHr === 140 && bio().workouts[0].avgHrFrom === 'recorded', 'recorded average replaces a computed one');
  B.importText(lines.join('\n'));
  ok(bio().workouts[0].avgHr === 140, '…and a computed one never overwrites a recorded one');
}

/* ═════════ Summaries & trends ═════════ */
console.log('Summaries and trends');
{
  reset();
  ok(BIO.context() === null && BIO.rhrSummary() === null && BIO.activity() === null && BIO.workoutSummary() === null && BIO.observations().length === 0, 'no data → context() null, every summary null');
  B.importText(rhrLines(5, () => 58).join('\n'));
  const s = BIO.rhrSummary();
  ok(s && s.trend90.dir === null && /Not enough data/.test(s.trend90.reason) && s.baseline === null, 'sparse data (5 days): no trend, says “not enough data”, no baseline');
  const c = BIO.context();
  ok(c && c.rhr && c.rhr.trend === null && c.rhr.latest === 58 && c.activity === null && c.workouts === null, 'context(): rhr present with null trend; activity/workouts null without data');
  // 100 days: stable 62 for 93 days, last 7 days at 65 → "3 bpm above your 90-day baseline"
  reset();
  B.importText(rhrLines(100, (i) => (i >= 93 ? 65 : 62 + Math.sin(i) * 0.8)).join('\n'));
  const s2 = BIO.rhrSummary();
  ok(near(s2.avg7, 65, 0.01) && s2.baseline.days === 90 && near(s2.baseline.v, 62, 0.3), `7-day average vs baseline from the 90 days before it (${s2.avg7} vs ${s2.baseline.v.toFixed(2)})`);
  const obs = BIO.observations().map((o) => o.text).join(' ');
  ok(/7-day average resting heart rate is 3 bpm above your 90-day baseline/.test(obs), 'neutral wording: “… is 3 bpm above your 90-day baseline”');
  ok(!/overtrain|over-train|fatigue|recover|illness|sick|diagnos|warning|danger|risk|should|must/i.test(obs + JSON.stringify(BIO.context())), 'no diagnoses, labels or advice in the observations');
  ok(/Informational only/.test(BIO.context().sentence), 'context().sentence is one informational sentence');
  // Long-term trend: falling 66 → 58 over 120 days with noise; sparse gaps
  reset();
  B.importText(rhrLines(120, (i) => 66 - i * (8 / 120) + Math.sin(i * 1.7) * 1.2, { skip: (i) => i % 3 === 1 }).join('\n'));
  const t = BIO.trend(90);
  ok(t.dir === 'down' && t.change < -3, `robust long-term trend detected with gaps (${t.dir}, ${t.change.toFixed(1)} bpm)`);
  // One wild day doesn't create a trend
  reset();
  B.importText(rhrLines(60, (i) => 60 + Math.sin(i * 2.1) * 1.5 + (i === 59 ? 25 : 0)).join('\n'));
  ok(BIO.trend(90).dir === 'flat', 'a single high reading does not create a trend (Theil–Sen)');
  ok(BIO.trend(365).dir === null && /spanning 183 days/.test(BIO.trend(365).reason), 'a 1-year trend needs readings spanning half a year');
  // Activity: today is partial and excluded
  reset();
  const ls = [];
  for (let d = 1; d <= 28; d++) ls.push(energyDay(d, 400 + (d <= 7 ? 100 : 0)));
  ls.push(`ActiveEnergyDay|50|kcal|${key(new Date())}|Apple Watch`);
  B.importText(ls.join('\n'));
  const a = BIO.activity();
  ok(near(a.avg7, 500, 0.01) && near(a.avg28, 425, 0.01) && a.today === 50, 'active energy: 7- and 28-day averages of complete days; today shown separately');
  ok(a.weeks.length >= 4 && a.weeks.every((w) => w.avg > 0), 'weekly averages');
  // Workouts summary
  B.importText([`Workout|30|min|${iso(at(3, 18))}|Apple Watch|kcal=200|avgHr=120`, `Workout|60|min|${iso(at(10, 18))}|Apple Watch|kcal=500`, `Workout|20|min|${iso(at(40, 18))}|Apple Watch`].join('\n'));
  const w = BIO.workoutSummary();
  ok(w.count === 2 && w.minutes === 90 && w.kcal === 700 && w.avgHr === 120 && w.nHr === 1 && w.total === 3, 'workout summary over 28 days: count, minutes, energy, average HR only where present');
}

/* ═════════ Mixed paste: body behaviour unchanged ═════════ */
console.log('Mixed body + biometric paste leaves body behaviour unchanged');
{
  const body = ['forge-health|2|2026-11-30T08:00:00-05:00|count=3|latest=2026-11-29T07:02:11-05:00', 'Weight|185.2|lb|2026-11-29T07:02:11-05:00|RENPHO', 'Body Fat Percentage|0.215|%|2026-11-29T07:02:11-05:00|RENPHO', 'Steps|1000|count|2026-11-29T07:00:00Z|iPhone'];
  const bioL = ['forge-bio|1|2026-11-30T08:01:00-05:00|count=2', 'RestingHeartRate|58|count/min|2026-11-29T06:10:00-05:00|Apple Watch', 'ActiveEnergyDay|512|kcal|2026-11-28|Apple Watch'];
  const strip = (r) => { const o = Object.assign({}, r); delete o.at; delete o.bio; return o; };
  reset();
  const rBody = B.importText(body.join('\n'), 'paste');
  const sBody = JSON.stringify(WT.db.health.samples.map((s) => [s.type, s.v, s.t, s.src]));
  reset();
  const rMixed = B.importText(body.slice(0, 2).concat(bioL.slice(1, 2), body.slice(2), bioL.slice(0, 1), bioL.slice(2)).join('\n'), 'paste');
  const sMixed = JSON.stringify(WT.db.health.samples.map((s) => [s.type, s.v, s.t, s.src]));
  ok(JSON.stringify(strip(rBody)) === JSON.stringify(strip(rMixed)), 'body import result identical with or without biometric lines interleaved');
  ok(sBody === sMixed, 'stored body samples identical');
  ok(!('bio' in rBody) && rMixed.bio.added === 2, 'body-only paste has no bio result; the mixed one imports both biometric lines');
  ok(rMixed.rejected === 1 && rMixed.rejectedSample[0].reason.includes('Steps'), 'unknown types (Steps) are still rejected and counted as before');
  // An old payload (current shortcut, four body types) creates no biometric store at all
  reset();
  B.importText(body.slice(0, 3).join('\n'));
  ok(WT.db.health.bio === undefined && !BIO.hasData() && BIO.context() === null, 'old payload: no biometric store is created');
}

/* ═════════ Gist sync path ═════════ */
console.log('Gist sync with biometric lines');
(async () => {
  {
    reset();
    WT.db.health.sync.url = 'https://gist.github.com/someone/0123456789abcdef0123456789abcdef';
    let content = ['forge-health|2|2026-11-30T08:00:00Z|count=1|latest=2026-11-29T07:02:11Z', 'Weight|185.2|lb|2026-11-29T07:02:11Z|RENPHO', 'RestingHeartRate|58|count/min|2026-11-29T06:10:00Z|Apple Watch'].join('\n');
    const fetch = async () => ({ ok: true, status: 200, json: async () => ({ updated_at: new Date().toISOString(), files: { 'forge-health.json': { filename: 'forge-health.json', content } } }) });
    let s = await B.sync({ fetch });
    ok(s.status === 'synced' && s.added === 1 && s.rejected === 0 && s.bio.added === 1, 'gist payload with body + biometric lines: both imported, nothing “skipped”');
    content = 'forge-bio|1|2026-11-30T09:00:00Z|count=1\nRestingHeartRate|57|count/min|2026-11-30T06:10:00Z|Apple Watch';
    s = await B.sync({ fetch });
    ok(s.status === 'synced' && WT.db.health.sync.lastError === null, 'a biometric-only gist payload is “synced”, not “empty”, and sets no error');
    s = await B.sync({ fetch, force: true });
    ok(s.status === 'unchanged' && bio().rhr.length === 2, 're-sync of the same biometric payload → unchanged, no duplicates');
    ok((WT.db.health.sync.log || []).every((e) => !/57|58/.test(JSON.stringify(e)) || e.bioAdded != null), 'sync log holds counts only');
  }

  /* ═════════ Removal, backups, tokens ═════════ */
  console.log('Removal, backups and tokens');
  {
    reset();
    B.importText(['Weight|185.2|lb|2026-11-29T07:02:11Z|RENPHO'].concat(rhrLines(10, () => 59), [energyDay(2, 500)], [`Workout|30|min|${iso(at(2, 18))}|ghp_abcdefghijklmnopqrstuvwxyz0123456789|kcal=200`]).join('\n'));
    ok(bio().workouts[0].src === '', 'a token-like source name is dropped, never stored');
    const exp = WT.exportData();
    const parsed = JSON.parse(exp);
    ok(parsed.data.health.bio.rhr.length === 10 && parsed.data.health.bio.daily.length === 1 && parsed.data.health.bio.workouts.length === 1, 'backup export contains heart & activity data');
    ok(!/ghp_|github_pat_|Authorization|Bearer /.test(exp), 'backup contains no token or auth header');
    // Replace restore
    reset();
    WT.importData(exp, 'replace');
    ok(bio().rhr.length === 10 && bio().daily.length === 1 && WT.db.health.samples.length === 1, 'replace restore keeps body and biometric data');
    // Merge restore: no duplicates, new values merged
    const r1 = JSON.parse(exp);
    r1.data.health.bio.rhr.push({ t: iso(at(12, 5)), v: 61, src: 'Apple Watch' });
    WT.importData(JSON.stringify(r1), 'merge');
    ok(bio().rhr.length === 11 && bio().daily.length === 1 && bio().workouts.length === 1, 'merge restore adds only the new reading (no duplicates)');
    // Removal is separate
    B.removeAll();
    ok(WT.db.health.samples.length === 0 && bio().rhr.length === 11, '“Remove body data” leaves heart & activity data');
    BIO.removeAll();
    ok(WT.db.health.bio === undefined && !BIO.hasData() && BIO.context() === null, '“Remove heart & activity data” removes it all');
  }

  /* ═════════ Never influences workout generation ═════════ */
  console.log('Biometrics never influence WT.generate');
  {
    const seeded = (seed) => () => ((seed = (seed + 0x6d2b79f5) | 0), (((seed ^ (seed >>> 15)) * (1 | seed)) >>> 0) / 4294967296);
    const strip = (w) => JSON.stringify(w, (k, v) => (['uid', 'id', 'createdAt', 'generatedAt'].includes(k) ? undefined : v));
    const gen = () => {
      const orig = Math.random;
      Math.random = seeded(42);
      try {
        return ['full', 'upper', 'lower', 'push', 'pull', 'legs'].map((t) => strip(WT.generate(WT.defaultSettings(t))));
      } finally {
        Math.random = orig;
      }
    };
    reset();
    const without = gen();
    const lines = rhrLines(100, (i) => 55 + i * 0.2);
    for (let d = 1; d <= 60; d++) lines.push(energyDay(d, 300 + d * 10));
    lines.push(`Workout|90|min|${iso(at(1, 18))}|Apple Watch|kcal=900|avgHr=165`);
    B.importText(lines.join('\n'));
    B.invalidate();
    ok(BIO.context().rhr.trend === 'up', 'setup: a strong rising resting HR trend and lots of activity');
    const withBio = gen();
    ok(without.length === 6 && without.every((w, i) => w === withBio[i]), 'same seed ⇒ identical workouts with and without biometric data (6 types)');
    ok(WT.bodyInsights && JSON.stringify(WT.bodyInsights().adjust || {}) === JSON.stringify((() => { const b = WT.db.health.bio; delete WT.db.health.bio; B.invalidate(); const a = WT.bodyInsights().adjust || {}; WT.db.health.bio = b; B.invalidate(); return a; })()), 'body-insight adjustments identical with and without biometric data');
    const src = ['engine.js', 'health.js', 'feedback.js', 'techniques.js', 'analytics.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8')).join('\n');
    const uses = [...src.matchAll(/WT\.bio\.(\w+)/g)].map((m) => m[1]);
    ok(uses.every((u) => ['claim', 'mergeParsed', 'claimWorkout'].includes(u)) && !/\.bio\.(rhr|daily|workouts)\b/.test(src), 'engine / health / feedback / analytics never read the biometric store (only the parser hands rows over)');
  }

  /* ═════════ The clipboard-only "Forge Biometrics" shortcut ═════════ */
  console.log('Forge Biometrics shortcut (mock Apple Health)');
  {
    const S = require('../tools/shortcut/biometrics-shortcut.js');
    const { toPlist } = require('../tools/shortcut/build.js');
    const { run } = require('./shortcut-runner');
    const file = path.join(__dirname, '..', 'tools', 'shortcut', S.FILE);
    const body = fs.readFileSync(file, 'utf8');
    ok(body === toPlist(S.workflow), 'committed Forge-Biometrics.unsigned.shortcut matches the generator (run node tools/shortcut/build.js)');
    ok(fs.readFileSync(file + '.sha256', 'utf8').startsWith(crypto.createHash('sha256').update(body).digest('hex') + '  ' + S.FILE), 'its SHA-256 file matches');
    let parsed = null;
    try { parsed = JSON.parse(execFileSync('python3', ['-I', '-c', 'import plistlib,json,sys; print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', file]).toString()); } catch (e) { console.log('  (python3 plistlib unavailable — skipping round-trip)'); }
    if (parsed) ok(JSON.stringify(parsed) === JSON.stringify(S.workflow), 'valid Apple plist; round-trips exactly through plistlib');
    const A = S.workflow.WFWorkflowActions;
    const allowed = new Set(['comment', 'gettext', 'setvariable', 'appendvariable', 'filter.health.quantity', 'count', 'conditional', 'notification', 'exit', 'repeat.each', 'text.combine', 'setclipboard'].map((x) => 'is.workflow.actions.' + x));
    ok(A.every((a) => allowed.has(a.WFWorkflowActionIdentifier)), 'only standard actions — and NO network, file, URL or scripting actions');
    ok(!/downloadurl|openurl|api\.github|gist|http/i.test(JSON.stringify(A.map((a) => a.WFWorkflowActionParameters)).replace(/"WFCommentActionText":"[^"]*"/, '')), 'no URL anywhere in the actions');
    ok(S.workflow.WFWorkflowImportQuestions.length === 0 && !/ghp_|github_pat_|Bearer|Authorization/.test(body), 'no import questions, no token');
    {
      const stack = [];
      let good = true;
      A.forEach((a) => { const p = a.WFWorkflowActionParameters; if (p.GroupingIdentifier == null) return; if (p.WFControlFlowMode === 0) stack.push(p.GroupingIdentifier); else if (p.WFControlFlowMode === 2) good = good && stack.pop() === p.GroupingIdentifier; });
      ok(good && !stack.length, 'every If / Repeat block is balanced');
    }
    // Mock Apple Health: one resting HR a day for 500 days, active energy samples every 2 h for 150 days, other types
    const health = [];
    for (let d = 499; d >= 1; d--) health.push({ Type: 'Resting Heart Rate', Value: 60 - (d % 5) * 0.5, Unit: 'count/min', 'Start Date': at(d, 6, 10), 'End Date': at(d, 6, 10), Source: 'Apple Watch' });
    for (let d = 150; d >= 1; d--) for (let h = 8; h <= 20; h += 2) { const t = new Date(dayStart(d).getTime() + h * 36e5); health.push({ Type: 'Active Energy', Value: 41.25, Unit: 'kcal', 'Start Date': t, 'End Date': new Date(t.getTime() + 6e4), Source: 'Apple Watch' }); }
    health.push({ Type: 'Weight', Value: 185, Unit: 'lb', 'Start Date': at(1), Source: 'RENPHO' }, { Type: 'Heart Rate', Value: 70, Unit: 'count/min', 'Start Date': at(1), Source: 'Apple Watch' });
    const env = { healthAccess: true, health, clipboard: 'previous clipboard', now: () => new Date() };
    const r = run(S.workflow, env);
    ok(env.finds.length === 2 && env.finds[0].type === 'Resting Heart Rate' && env.finds[1].type === 'Active Energy' && env.finds[1].grouped, 'one Find per type: Resting Heart Rate, Active Energy (grouped by day)');
    ok(env.finds[0].n === S.RHR_LIMIT && env.finds[1].n === S.ENERGY_DAYS, `limits: newest ${S.RHR_LIMIT} resting HR, ${S.ENERGY_DAYS} days of energy`);
    ok(/^forge-bio\|1\|\d{4}-\d{2}-\d{2}T[\d:]+[+-]\d{2}:\d{2}\|count=520\n/.test(env.clipboard) && env.clipboard.split('\n').length === 521, 'clipboard: forge-bio header + 520 lines');
    ok(r.notes.length === 1 && /Copied 520/.test(r.notes[0].body) && /Nothing was uploaded/.test(r.notes[0].body), 'notification says what was copied and that nothing was uploaded');
    reset();
    const imp = B.importText(env.clipboard, 'paste');
    ok(imp.bio.added === 520 && imp.bio.rejected === 0 && imp.received === 0 && imp.rejected === 0, `Forge imports every line (${imp.bio.added} new, ${imp.bio.rejected} rejected)`);
    ok(bio().daily.length === 120 && bio().daily.every((d) => near(d.activeKcal, 288.8, 0.01) && !d.partial), 'each day’s active energy = the sum of that day’s samples (7 × 41.25 kcal), not partial');
    ok(bio().rhr.length === 400, '400 resting HR readings');
    const run2 = run(S.workflow, env);
    ok(B.importText(env.clipboard).bio.added === 0 && run2.notes.length === 1, 'running again and pasting again adds nothing');
    // If iOS ignored "Group By Day", the newest 120 raw samples are summed → partial (lower) days, never inflated
    reset();
    const env2 = Object.assign({}, env, { groupBySupported: false });
    run(S.workflow, env2);
    B.importText(env2.clipboard);
    ok(bio().daily.length > 0 && bio().daily.every((d) => d.activeKcal <= 288.8 + 0.01 && d.partial), 'without Group By: per-day sums of raw samples, marked partial, never above the true total');
    // No Health access / locked phone
    const env3 = Object.assign({}, env, { healthAccess: false, clipboard: 'previous clipboard' });
    const r3 = run(S.workflow, env3);
    ok(r3.stopped && /nothing found/.test(r3.notes[0].title) && env3.clipboard === 'previous clipboard', 'no Health access / locked → notification, clipboard untouched');
    ok(!JSON.stringify(env).includes('github'), 'no network request is possible (the runner has no network actions for this shortcut)');
  }

  console.log(`\n${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
