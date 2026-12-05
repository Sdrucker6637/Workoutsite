/* The "Forge Health Sync" shortcut, executed by a small interpreter of the actions it uses, against mock
 * Apple Health data and a mock GitHub API — then every upload is imported by Forge's real sync code.
 *   node tests/shortcut.test.js
 * What this proves: the shortcut's own logic (branches, variables, files, requests, notifications) and that
 * its payload works with Forge's importer without duplicates. What it can't prove: how iOS itself parses
 * the file and what Apple Health returns — those need the on-iPhone checklist in the README. */
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = String(v)), removeItem: (k) => delete mem[k] };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
for (const f of ['exercises.js', 'core.js', 'techniques.js', 'feedback.js', 'engine.js', 'health.js', 'biometrics.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), { filename: f });
const WT = globalThis.WT, B = WT.health;
const S = require('../tools/shortcut/build.js');
let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  FAIL:', msg); } };
const DAY = 864e5;

/* ───────── The generated file ───────── */
console.log('Generated file');
const file = path.join(__dirname, '..', 'tools', 'shortcut', 'Forge-Health-Sync.unsigned.shortcut');
ok(fs.readFileSync(file, 'utf8') === S.toPlist(S.workflow), 'committed .shortcut matches the generator (run node tools/shortcut/build.js)');
let parsed = null;
try {
  parsed = JSON.parse(execFileSync('python3', ['-I', '-c', 'import plistlib,json,sys; print(json.dumps(plistlib.load(open(sys.argv[1],"rb"))))', file]).toString());
} catch (e) { console.log('  (python3 plistlib unavailable — skipping round-trip)'); }
if (parsed) ok(JSON.stringify(parsed) === JSON.stringify(S.workflow), 'valid Apple plist; round-trips exactly through plistlib');
const A = S.workflow.WFWorkflowActions;
const KNOWN = new Set(['comment', 'gettext', 'setvariable', 'appendvariable', 'documentpicker.open', 'documentpicker.save', 'detect.text', 'filter.health.quantity', 'count', 'conditional', 'notification', 'exit', 'getitemfromlist', 'repeat.each', 'text.combine', 'downloadurl', 'getvalueforkey', 'setclipboard'].map((x) => 'is.workflow.actions.' + x));
ok(A.every((a) => KNOWN.has(a.WFWorkflowActionIdentifier)), 'only standard built-in Shortcuts actions (no third-party apps)');
const q = S.workflow.WFWorkflowImportQuestions[0];
ok(q && A[q.ActionIndex].WFWorkflowActionIdentifier === 'is.workflow.actions.gettext' && q.ParameterKey === 'WFTextActionText' && A[q.ActionIndex].WFWorkflowActionParameters.WFTextActionText === '', 'token is an import question on an empty Text action — the file ships with no token');
// Control flow integrity: every If / Repeat group opens and closes in order
{
  const stack = [];
  let good = true;
  A.forEach((a) => {
    const p = a.WFWorkflowActionParameters;
    if (p.GroupingIdentifier == null) return;
    if (p.WFControlFlowMode === 0) stack.push(p.GroupingIdentifier);
    else if (p.WFControlFlowMode === 1) good = good && stack[stack.length - 1] === p.GroupingIdentifier;
    else if (p.WFControlFlowMode === 2) good = good && stack.pop() === p.GroupingIdentifier;
  });
  ok(good && !stack.length, 'every If / Otherwise / End If and Repeat block is balanced');
}
// Every output reference points to an earlier action; every variable is set before use
{
  const uuids = new Set(), set = new Set(['Repeat Item']);
  let good = true, bad = [];
  const walk = (x) => {
    if (!x || typeof x !== 'object') return;
    if (x.Type === 'ActionOutput' && !uuids.has(x.OutputUUID)) { good = false; bad.push('output ' + x.OutputName); }
    if (x.Type === 'Variable' && x.VariableName && !set.has(x.VariableName)) { good = false; bad.push('var ' + x.VariableName); }
    Object.values(x).forEach(walk);
  };
  A.forEach((a) => {
    const p = a.WFWorkflowActionParameters;
    walk(p);
    if (p.UUID) uuids.add(p.UUID);
    if (p.WFVariableName) set.add(p.WFVariableName);
  });
  ok(good, 'every variable and action output is defined before it is used ' + bad.join(', '));
}
ok(!/ghp_|github_pat_|gho_|Bearer [A-Za-z0-9]/.test(fs.readFileSync(file, 'utf8')), 'no token in the file');
{
  const signed = path.join(__dirname, '..', 'shortcuts', 'Forge-Health-Sync.shortcut');
  if (fs.existsSync(signed)) {
    const buf = fs.readFileSync(signed);
    const sum = require('crypto').createHash('sha256').update(buf).digest('hex');
    ok(buf.slice(0, 4).toString() === 'AEA1' && fs.readFileSync(signed + '.sha256', 'utf8').startsWith(sum + '  Forge-Health-Sync.shortcut'), 'published signed shortcut is an AEA1 archive matching its recorded SHA-256');
    ok(!/ghp_|github_pat_|gho_|Bearer [A-Za-z0-9]/.test(buf.toString('latin1')), 'no token-like bytes in the signed file');
  }
}
{
  const sum = require('crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  ok(fs.readFileSync(file + '.sha256', 'utf8').startsWith(sum + '  Forge-Health-Sync.unsigned.shortcut'), 'published SHA-256 matches the file (what sign-on-mac.sh verifies)');
}

/* ───────── Interpreter ───────── */
const pad = (n) => String(n).padStart(2, '0');
// Shortcuts' ISO 8601 with time: 2026-11-30T07:02:11-05:00 (local offset)
const isoLocal = (d) => {
  const o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-', a = Math.abs(o);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
};
function run(env) {
  env.runId = (env.runId || 0) + 1;
  const st = { vars: {}, outs: {}, notes: [], stopped: false, requests: [] };
  const nonEmpty = (x) => !(x == null || x === '' || (Array.isArray(x) && !x.length));
  const str = (x) => (x == null ? '' : Array.isArray(x) ? x.map(str).join('\n') : x instanceof Date ? x.toString() : typeof x === 'object' && 'text' in x ? x.text : String(x));
  const resolve = (att) => {
    let val = att.Type === 'Variable' ? st.vars[att.VariableName] : att.Type === 'ActionOutput' ? st.outs[att.OutputUUID] : att.Type === 'CurrentDate' ? env.now() : undefined;
    (att.Aggrandizements || []).forEach((g) => {
      if (Array.isArray(val) && g.Type !== 'WFDateFormatVariableAggrandizement') val = val[0];
      if (g.Type === 'WFPropertyVariableAggrandizement') val = val ? val[g.PropertyName] : undefined;
      else if (g.Type === 'WFDateFormatVariableAggrandizement') val = val instanceof Date ? isoLocal(val) : val;
      else if (g.Type === 'WFDictionaryValueVariableAggrandizement') val = val ? val[g.DictionaryKey] : undefined;
    });
    return val;
  };
  const input = (p) => (p && p.WFSerializationType === 'WFTextTokenAttachment' ? resolve(p.Value) : p && p.WFSerializationType === 'WFTextTokenString' ? tok(p) : p);
  const tok = (p) => {
    if (p == null) return '';
    if (typeof p === 'string') return p;
    const { string, attachmentsByRange } = p.Value;
    if (!attachmentsByRange) return string;
    const pos = Object.keys(attachmentsByRange).map((k) => [+k.match(/\{(\d+),/)[1], attachmentsByRange[k]]).sort((a, b) => b[0] - a[0]);
    let s = string;
    pos.forEach(([i, att]) => (s = s.slice(0, i) + str(resolve(att)) + s.slice(i + 1)));
    return s;
  };
  const dictVal = (d) => {
    const o = {};
    d.Value.WFDictionaryFieldValueItems.forEach((it) => (o[tok(it.WFKey)] = it.WFItemType === 1 ? dictVal(it.WFValue.Value) : tok(it.WFValue)));
    return o;
  };
  const endOf = (i) => {
    const g = A[i].WFWorkflowActionParameters.GroupingIdentifier;
    let other = null;
    for (let j = i + 1; j < A.length; j++) {
      const p = A[j].WFWorkflowActionParameters;
      if (p.GroupingIdentifier !== g) continue;
      if (p.WFControlFlowMode === 1) other = j;
      if (p.WFControlFlowMode === 2) return { other, end: j };
    }
    throw new Error('unclosed group');
  };
  const cond = (p) => {
    // Like iOS: a text comparison must be an encoded text value; a plain string shows as an empty field.
    if (p.WFConditionalActionString != null && (typeof p.WFConditionalActionString !== 'object' || p.WFConditionalActionString.WFSerializationType !== 'WFTextTokenString')) throw new Error('If action: comparison text is not an encoded text value (iOS: “Please choose a value for each parameter”)');
    const x = input(p.WFInput.Variable);
    switch (p.WFCondition) {
      case 4: return p.WFNumberValue != null ? +str(x) === p.WFNumberValue : str(x) === str(input(p.WFConditionalActionString));
      case 5: return str(x) !== str(input(p.WFConditionalActionString));
      case 99: return str(x).includes(str(input(p.WFConditionalActionString)));
      case 100: return nonEmpty(x);
      case 101: return !nonEmpty(x);
      default: throw new Error('condition ' + p.WFCondition);
    }
  };
  const exec = (from, to) => {
    for (let i = from; i < to && !st.stopped; i++) {
      const id = A[i].WFWorkflowActionIdentifier.replace('is.workflow.actions.', '');
      const p = A[i].WFWorkflowActionParameters;
      const put = (val) => p.UUID && (st.outs[p.UUID] = val);
      switch (id) {
        case 'comment': break;
        case 'gettext': put(i === S.workflow.WFWorkflowImportQuestions[0].ActionIndex ? env.token : tok(p.WFTextActionText)); break;
        case 'setvariable': st.vars[p.WFVariableName] = input(p.WFInput); break;
        case 'appendvariable': st.vars[p.WFVariableName] = (st.vars[p.WFVariableName] || []).concat(input(p.WFInput)); break;
        case 'documentpicker.open': put(env.files[tok(p.WFGetFilePath)] != null ? { text: env.files[tok(p.WFGetFilePath)] } : null); break;
        case 'detect.text': put(str(input(p.WFInput))); break;
        case 'documentpicker.save': env.files[tok(p.WFFileDestinationPath)] = str(input(p.WFInput)); break;
        case 'filter.health.quantity': {
          if (!env.healthAccess) { put([]); break; }
          // Like iOS: one type per Find action, and the type must be an encoded fixed choice — a plain string
          // was ignored on a real iPhone (the action fell back to Steps).
          const tpl = p.WFContentItemFilter.Value.WFActionParameterFilterTemplates;
          if (tpl.length !== 1) throw new Error('Find Health Samples: iOS takes exactly one Type per action');
          const en = tpl[0].Values.Enumeration;
          if (!en || typeof en !== 'object' || en.WFSerializationType !== 'WFStringSubstitutableState') throw new Error('Find Health Samples: Type is not an encoded choice (iOS falls back to Steps)');
          let list = env.health.filter((s) => s.Type === en.Value).sort((a, b) => b['Start Date'] - a['Start Date']);
          if (p.WFContentItemLimitEnabled) list = list.slice(0, p.WFContentItemLimitNumber);
          if (!env.finds || env.findsRun !== env.runId) { env.finds = []; env.findsRun = env.runId; }
          env.finds.push({ type: en.Value, limit: p.WFContentItemLimitEnabled ? p.WFContentItemLimitNumber : null, n: list.length });
          env.lastFind = { limit: p.WFContentItemLimitEnabled ? p.WFContentItemLimitNumber : null, n: env.finds.reduce((a, f) => a + f.n, 0), types: env.finds.map((f) => f.type) };
          put(list);
          break;
        }
        case 'count': put((input(p.Input) || []).length); break;
        case 'getitemfromlist': put((input(p.WFInput) || [])[0]); break;
        case 'getvalueforkey': { const d = input(p.WFInput); put(d && typeof d === 'object' ? d[p.WFDictionaryKey] ?? null : null); break; }
        case 'text.combine': put((input(p.text) || []).map(str).join('\n')); break;
        case 'setclipboard': env.clipboard = str(input(p.WFInput)); break;
        case 'notification': st.notes.push({ title: tok(p.WFNotificationActionTitle), body: tok(p.WFNotificationActionBody) }); break;
        case 'exit': st.stopped = true; break;
        case 'downloadurl': {
          const req = { method: p.WFHTTPMethod, url: tok(p.WFURL), headers: dictVal(p.WFHTTPHeaders), body: dictVal(p.WFJSONValues) };
          st.requests.push(req);
          put(env.github(req));
          break;
        }
        case 'conditional': {
          if (p.WFControlFlowMode !== 0) { if (p.WFControlFlowMode === 1) i = endOf(A.findIndex((a) => a.WFWorkflowActionParameters.GroupingIdentifier === p.GroupingIdentifier && a.WFWorkflowActionParameters.WFControlFlowMode === 0)).end; break; }
          const { other, end } = endOf(i);
          if (cond(p)) { exec(i + 1, other != null ? other : end); }
          else if (other != null) exec(other + 1, end);
          i = end;
          break;
        }
        case 'repeat.each': {
          if (p.WFControlFlowMode !== 0) break;
          const { end } = endOf(i);
          for (const item of input(p.WFInput) || []) {
            st.vars['Repeat Item'] = item;
            exec(i + 1, end);
            if (st.stopped) break;
          }
          i = end;
          break;
        }
        default: throw new Error('unknown action ' + id);
      }
    }
  };
  exec(0, A.length);
  return st;
}

/* ───────── Mock Apple Health + GitHub ───────── */
const TOKEN = 'mock-token-not-real';
function mockGitHub(store) {
  return (req) => {
    if (req.headers.Authorization !== `Bearer ${TOKEN}`) return { message: 'Bad credentials', documentation_url: 'https://docs.github.com/rest' };
    const content = req.body.files && req.body.files['forge-health.json'] && req.body.files['forge-health.json'].content;
    if (req.method === 'POST' && req.url === 'https://api.github.com/gists') {
      const id = 'abc' + String(++store.n).padStart(29, '0');
      store.gists[id] = { content, updated_at: new Date().toISOString(), description: req.body.description, revisions: 1 };
      return { id, html_url: `https://gist.github.com/someone/${id}`, files: { 'forge-health.json': { content } } };
    }
    const m = req.url.match(/^https:\/\/api\.github\.com\/gists\/(\w+)$/);
    if (req.method === 'PATCH' && m) {
      const g = store.gists[m[1]];
      if (!g) return { message: 'Not Found', status: '404' };
      Object.assign(g, { content, updated_at: new Date().toISOString(), revisions: g.revisions + 1 });
      return { id: m[1], html_url: `https://gist.github.com/someone/${m[1]}` };
    }
    return { message: 'Unexpected request ' + req.method + ' ' + req.url };
  };
}
/** What Forge's B.sync fetches: GET api.github.com/gists/:id */
const forgeFetch = (store) => async (url) => {
  const id = url.split('/').pop();
  const g = store.gists[id];
  if (!g) return { ok: false, status: 404 };
  return { ok: true, status: 200, json: async () => ({ updated_at: g.updated_at, files: { 'forge-health.json': { filename: 'forge-health.json', content: g.content } } }) };
};
/** Mock RENPHO history in Apple Health: one weigh-in a day writes 4 samples at the same instant. */
function weighIn(t, w, opts = {}) {
  const lb = opts.unit !== 'kg';
  const val = (x) => (opts.comma ? String(x).replace('.', ',') : x);
  return [
    { Type: 'Weight', Value: val(lb ? w : +(w * 0.45359237).toFixed(2)), Unit: lb ? 'lb' : 'kg', 'Start Date': t, Source: 'RENPHO' },
    { Type: 'Body Fat Percentage', Value: val(opts.fraction ? 0.215 : 21.5), Unit: '%', 'Start Date': t, Source: 'RENPHO' },
    { Type: 'Body Mass Index', Value: val(26.1), Unit: 'count', 'Start Date': t, Source: 'RENPHO' },
    { Type: 'Lean Body Mass', Value: val(lb ? 145.2 : 65.86), Unit: lb ? 'lb' : 'kg', 'Start Date': t, Source: 'RENPHO' },
  ];
}
const morning = (daysAgo, h = 7, m = 4) => { const d = new Date(Date.now() - daysAgo * DAY); d.setHours(h, m, 11, 0); return d > Date.now() - 6e5 ? new Date(Date.now() - 6e5) : d; };
function freshForge() {
  WT.resetAll();
  WT.db.profile.unit = 'lb';
  B.invalidate();
}

(async () => {
  console.log('First run: creates the gist, sends full history, copies the link');
  freshForge();
  const store = { n: 0, gists: {} };
  const env = { token: TOKEN, healthAccess: true, files: {}, clipboard: '', now: () => new Date(), github: mockGitHub(store), health: [] };
  // History ends two days ago; the test's "new" weigh-ins happen yesterday at fixed times, so results don't
  // depend on the time of day the test runs ("this morning at 7:30" doesn't exist yet at 00:30).
  for (let d = 121; d >= 2; d--) env.health.push(...weighIn(morning(d), +(195 - (121 - d) * 0.05).toFixed(1)));
  env.health.push({ Type: 'Steps', Value: 8000, Unit: 'count', 'Start Date': morning(2), Source: 'iPhone' }); // not requested
  let r = run(env);
  ok(r.requests.length === 1 && r.requests[0].method === 'POST' && r.requests[0].url === 'https://api.github.com/gists', 'no gist yet → creates one (POST /gists)');
  ok(!('public' in r.requests[0].body), 'gist is secret (GitHub’s default when "public" is omitted)');
  ok(r.requests[0].headers.Authorization === `Bearer ${TOKEN}` && r.requests[0].headers['X-GitHub-Api-Version'], 'token sent only to api.github.com as a Bearer header');
  ok(env.lastFind.limit === null && env.lastFind.n === 480, 'first run reads the full history of the four types (480 samples), nothing else');
  ok(JSON.stringify(env.lastFind.types) === JSON.stringify(['Weight', 'Body Fat Percentage', 'Body Mass Index', 'Lean Body Mass']), 'one Find action per type: Weight, Body Fat Percentage, Body Mass Index, Lean Body Mass');
  const gid = env.files['forge-gist-id.txt'];
  ok(gid && store.gists[gid], 'gist id remembered in iCloud Drive → Shortcuts/forge-gist-id.txt');
  ok(env.clipboard === `https://gist.github.com/someone/${gid}`, 'gist link copied to the clipboard');
  ok(r.notes.length === 2 && /connected/.test(r.notes[0].title) && /Paste link/.test(r.notes[0].body) && /Sent 480/.test(r.notes[1].body), 'notifications: connected (with what to do) + sent count');
  const content1 = store.gists[gid].content;
  ok(/^forge-health\|2\|\d{4}-\d{2}-\d{2}T[\d:]+[+-]\d{2}:\d{2}\|count=480\|latest=\d{4}-/.test(content1), 'header: forge-health|2|<generated>|count=480|latest=<newest>');
  ok(content1.split('\n').length === 481 && /^Weight\|\d+(\.\d+)?\|lb\|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}\|RENPHO$/m.test(content1), 'one Type|Value|Unit|Date|Source line per sample');

  // Forge: connect with the copied link, import
  WT.db.health.sync.url = env.clipboard;
  let s = await B.sync({ fetch: forgeFetch(store) });
  ok(s.status === 'synced' && s.added === 480 && s.rejected === 0, `Forge imports every line of the first upload (${s.added} new, ${s.rejected} rejected)`);
  ok(s.healthCount === 480 && s.version === 2 && s.healthLatest, 'Forge reads the v2 header (count, latest) for diagnostics');
  const w = B.samples('weight');
  const sent = env.health.filter((x) => x.Type === 'Weight').sort((a, c) => c['Start Date'] - a['Start Date'])[0].Value;
  ok(w.length === 120 && Math.abs(B.display('weight', w[w.length - 1].v) - sent) < 0.05 && Math.abs(B.samples('fat')[0].v - 21.5) < 1e-6, 'values arrive exact (lb → kg → lb; 21.5 %)');
  ok(Date.parse(w[w.length - 1].t) === morning(2).setMilliseconds(0), 'original timestamps preserved');

  console.log('Repeat runs');
  r = run(env);
  ok(r.requests.length === 0 && r.notes.length === 0 && r.stopped, 'nothing new (e.g. RENPHO opened without weighing in) → stops silently, no upload');
  ok(env.lastFind.limit === 20 && env.lastFind.types.length === 4, 'after the first run only the newest 20 samples of each type are read');
  env.health.push(...weighIn(morning(1, 7, 30), 188.6));
  r = run(env);
  ok(r.requests.length === 1 && r.requests[0].method === 'PATCH' && r.requests[0].url.endsWith(gid), 'new weigh-in → updates the same gist (PATCH)');
  ok(r.notes.length === 1 && /Sent 80 Apple Health samples/.test(r.notes[0].body), 'success notification');
  s = await B.sync({ fetch: forgeFetch(store) });
  ok(s.added === 4 && s.duplicates === 76 && B.samples().length === 484, `Forge adds only the 4 new samples; 76 overlapping are duplicates (${s.added}/${s.duplicates})`);
  s = await B.sync({ fetch: forgeFetch(store) });
  ok(s.status === 'unchanged' && B.samples().length === 484, 'checking again without a new upload changes nothing');
  r = run(env); // evening backup after the morning sync
  ok(r.requests.length === 0, 'evening backup after a morning upload → nothing to send');
  s = await B.sync({ fetch: forgeFetch(store), force: true });
  ok(B.samples().length === 484, 'forced re-import of the same upload adds nothing');
  // Second weigh-in on the same day is kept
  env.health.push(...weighIn(morning(1, 7, 45), 188.2));
  run(env);
  s = await B.sync({ fetch: forgeFetch(store) });
  ok(s.added === 4 && B.daily('weight').slice(-1)[0].n === 2, 'two weigh-ins in one day: both kept, averaged for the day');

  console.log('Failures');
  const bad = Object.assign({}, env, { token: 'expired', files: Object.assign({}, env.files) });
  bad.health = env.health.concat(weighIn(morning(1, 8), 188.0));
  r = run(bad);
  ok(r.requests.length === 1 && r.notes.length === 1 && /token rejected/.test(r.notes[0].title) && /Bad credentials/.test(r.notes[0].body), 'expired / wrong token → “token rejected” with GitHub’s message, no gist created');
  ok(bad.files['forge-last-upload.txt'] === env.files['forge-last-upload.txt'], 'a failed upload is retried next time (last-upload marker unchanged)');
  r = run(Object.assign({}, env, { token: '', files: {} }));
  ok(r.requests.length === 0 && /no GitHub token/.test(r.notes[0].title), 'empty token → asks you to add it, no request');
  const locked = Object.assign({}, env, { healthAccess: false, files: Object.assign({}, env.files) });
  r = run(locked);
  ok(r.requests.length === 0 && /nothing found/.test(r.notes[0].title) && /locked/.test(r.notes[0].body), 'no Health access / phone locked → notification, nothing uploaded');
  ok(store.gists[gid].content.includes('|count=80|'), 'the last good upload stays in the gist');
  // Gist deleted on GitHub → a new one is created and its link copied
  delete store.gists[gid];
  env.health.push(...weighIn(morning(1, 9), 188.4));
  r = run(env);
  const gid2 = env.files['forge-gist-id.txt'];
  ok(r.requests.map((x) => x.method).join() === 'PATCH,POST' && gid2 !== gid && store.gists[gid2], 'deleted gist → PATCH 404 → creates a new gist');
  ok(env.clipboard.endsWith(gid2) && /connected/.test(r.notes[0].title), 'new link copied, “connected” notification tells you to paste it');
  ok(env.lastFind.limit === 20 && store.gists[gid2].content.split('\n').length === 81, 'a replacement gist gets recent samples only (history is already in Forge)');
  WT.db.health.sync.url = env.clipboard;
  s = await B.sync({ fetch: forgeFetch(store) });
  ok(s.added === 4 && s.duplicates === 76, 'Forge on the new gist: only the new weigh-in is added');
  // GitHub down / other error on create
  const down = Object.assign({}, env, { files: {}, github: () => ({ message: 'Server Error' }) });
  r = run(down);
  ok(/upload failed/.test(r.notes[0].title) && /Server Error/.test(r.notes[0].body) && !down.files['forge-gist-id.txt'], 'GitHub error → “upload failed” with the message; nothing remembered');

  console.log('Token never leaves the shortcut');
  {
    const everything = JSON.stringify(WT.db) + WT.exportData() + Object.values(mem).join('') + JSON.stringify(WT.db.health.sync.log || []);
    ok(!everything.includes(TOKEN), 'mock token absent from Forge storage, backup export and sync log');
    const shortcutSide = JSON.stringify(env.files) + JSON.stringify(Object.values(store.gists)) + env.clipboard;
    ok(!shortcutSide.includes(TOKEN), 'mock token absent from the gist contents, the iCloud state files and the clipboard');
    const all = run(Object.assign({}, env, { files: {} }));
    ok(all.notes.every((n) => !(n.title + n.body).includes(TOKEN)), 'never shown in a notification');
    ok(all.requests.every((r) => !JSON.stringify(r.body).includes(TOKEN) && r.url.startsWith('https://api.github.com/')), 'sent only as the Authorization header to api.github.com, never in a body');
  }

  console.log('Locale and unit variants Forge must accept');
  for (const [label, opts] of [['kg', { unit: 'kg' }], ['decimal comma', { comma: true }], ['body fat as a fraction', { fraction: true }]]) {
    freshForge();
    const st2 = { n: 0, gists: {} };
    const e2 = { token: TOKEN, healthAccess: true, files: {}, clipboard: '', now: () => new Date(), github: mockGitHub(st2), health: weighIn(morning(2), 190.4, opts).concat(weighIn(morning(1), 190.0, opts)) };
    run(e2);
    WT.db.health.sync.url = e2.clipboard;
    const res = await B.sync({ fetch: forgeFetch(st2) });
    const lastW = B.display('weight', B.samples('weight').slice(-1)[0].v);
    ok(res.added === 8 && res.rejected === 0 && Math.abs(lastW - 190.0) < 0.05 && Math.abs(B.samples('fat')[0].v - 21.5) < 0.01, `${label}: all 8 samples import with correct values (weight ${lastW.toFixed(1)} lb)`);
  }

  console.log(`\n${passes} passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
