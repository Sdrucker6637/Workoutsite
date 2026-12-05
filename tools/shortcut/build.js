/* Builds the "Forge Health Sync" Apple Shortcut from code.
 *
 *   node tools/shortcut/build.js        → tools/shortcut/Forge-Health-Sync.unsigned.shortcut (XML plist)
 *
 * iOS only imports SIGNED shortcuts. Signing needs macOS:
 *   shortcuts sign --mode anyone --input tools/shortcut/Forge-Health-Sync.unsigned.shortcut \
 *                  --output shortcuts/Forge-Health-Sync.shortcut
 * (tools/shortcut/sign-on-mac.sh does exactly this. It needs a Mac signed into iCloud — Apple refuses to sign
 *  otherwise, so a CI server can't do it.)
 *
 * What the shortcut does (payload format: js/health.js → parse):
 *   1. Your GitHub token is asked for ONCE, when you add the shortcut (an import question). It is stored
 *      only inside the shortcut on your iPhone. Forge never sees it.
 *   2. Reads Weight, Body Fat Percentage, Body Mass Index and Lean Body Mass from Apple Health —
 *      everything on the first run, the newest 60 samples afterwards.
 *   3. No samples → a notification (Health access off, or phone locked) and nothing is uploaded.
 *   4. Newest sample unchanged since the last upload → stops silently (no duplicate uploads).
 *   5. First run, or the gist was deleted → creates a SECRET gist itself, copies its link and tells you
 *      to paste it into Forge. Otherwise updates the existing gist.
 *   6. Bad / expired token or any GitHub error → a notification with GitHub's message.
 *   7. Success → a notification with how many samples were sent.
 * State lives in two small files in iCloud Drive → Shortcuts: forge-gist-id.txt and forge-last-upload.txt.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const NAME = 'Forge Health Sync';
const RECENT_LIMIT = 20; // per measurement type after the first run (≈ the last 20 weigh-ins)
const TYPES = ['Weight', 'Body Fat Percentage', 'Body Mass Index', 'Lean Body Mass'];
const FILE_GIST = 'forge-gist-id.txt';
const FILE_LAST = 'forge-last-upload.txt';
const API = 'https://api.github.com/gists';

/* ───────── value builders ───────── */
let seq = 0;
// Deterministic UUIDs keep the generated file stable between builds (reviewable diffs).
const uuid = (label) => {
  const h = crypto.createHash('sha1').update(`forge-health-sync:${label}:${seq++}`).digest('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
const v = (name, aggr) => Object.assign({ Type: 'Variable', VariableName: name }, aggr ? { Aggrandizements: aggr } : {});
const out = (u, name, aggr) => Object.assign({ Type: 'ActionOutput', OutputUUID: u, OutputName: name }, aggr ? { Aggrandizements: aggr } : {});
const now = (aggr) => Object.assign({ Type: 'CurrentDate' }, aggr ? { Aggrandizements: aggr } : {});
const prop = (name) => ({ Type: 'WFPropertyVariableAggrandizement', PropertyName: name });
const iso = () => ({ Type: 'WFDateFormatVariableAggrandizement', WFDateFormatStyle: 'ISO 8601', WFISO8601IncludeTime: true });
const dictKey = (key) => ({ Type: 'WFDictionaryValueVariableAggrandizement', DictionaryKey: key });
/** A single variable / output as an action input. */
const ref = (att) => ({ Value: att, WFSerializationType: 'WFTextTokenAttachment' });
/** Text with embedded variables: parts are strings or attachments. Ranges use UTF-16 offsets. */
const text = (...parts) => {
  let s = '';
  const att = {};
  parts.forEach((p) => {
    if (typeof p === 'string') s += p;
    else {
      att[`{${s.length}, 1}`] = p;
      s += '￼';
    }
  });
  return { Value: Object.keys(att).length ? { string: s, attachmentsByRange: att } : { string: s }, WFSerializationType: 'WFTextTokenString' };
};
const dict = (items) => ({ Value: { WFDictionaryFieldValueItems: items }, WFSerializationType: 'WFDictionaryFieldValue' });
const textItem = (key, value) => ({ WFItemType: 0, WFKey: text(key), WFValue: value });
const dictItem = (key, items) => ({ WFItemType: 1, WFKey: text(key), WFValue: { Value: dict(items), WFSerializationType: 'WFDictionaryFieldValue' } });

/* ───────── action list ───────── */
const actions = [];
const act = (id, params) => {
  actions.push({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: params || {} });
  return actions.length - 1;
};
/** Action whose output is used later: returns its UUID. */
const actOut = (id, params, label) => {
  const u = uuid(label || id);
  act(id, Object.assign({ UUID: u }, params));
  return u;
};
const setVar = (name, att) => act('setvariable', { WFVariableName: name, WFInput: ref(att) });
const comment = (t) => act('comment', { WFCommentActionText: t });
const notify = (title, ...body) => act('notification', { WFNotificationActionTitle: text(title), WFNotificationActionBody: text(...body), WFNotificationActionSound: true });
const stop = () => act('exit', {});
// If / Otherwise / End If. Conditions: 4 is · 5 is not · 99 contains · 100 has any value · 101 does not have any value
const C = { is: 4, isNot: 5, contains: 99, hasValue: 100, noValue: 101 };
function ifBlock(att, cond, value, then, otherwise) {
  const g = uuid('if');
  const p = { GroupingIdentifier: g, WFControlFlowMode: 0, WFCondition: cond, WFInput: { Type: 'Variable', Variable: ref(att) } };
  if (typeof value === 'number') p.WFNumberValue = value;
  // iOS only reads the comparison as an encoded text value (a plain string leaves the field empty on device).
  else if (value != null) p.WFConditionalActionString = typeof value === 'string' ? text(value) : value;
  act('conditional', p);
  then();
  if (otherwise) {
    act('conditional', { GroupingIdentifier: g, WFControlFlowMode: 1 });
    otherwise();
  }
  act('conditional', { GroupingIdentifier: g, WFControlFlowMode: 2, UUID: uuid('endif') });
}
const readFile = (file, varName) => {
  const f = actOut('documentpicker.open', { WFGetFilePath: text(file), WFFileErrorIfNotFound: false, WFShowFilePicker: false }, 'getfile');
  const t = actOut('detect.text', { WFInput: ref(out(f, 'File')) }, 'filetext');
  setVar(varName, out(t, 'Text'));
};
const saveFile = (file, varName) => act('documentpicker.save', { WFInput: ref(v(varName)), WFAskWhereToSave: false, WFFileDestinationPath: text(file), WFSaveFileOverwrite: true });
// One Find Health Samples action PER TYPE: on iOS each Find action takes a single sample type (verified on an
// iPhone — a multi-type "Any" filter fell back to Steps). The results are appended into one Samples list.
// The type is a fixed choice, so it is written as a WFStringSubstitutableState (a plain string was not read).
const findHealth = (limit) => {
  TYPES.forEach((t) => {
    const params = {
      WFContentItemFilter: {
        Value: {
          WFActionParameterFilterPrefix: 1, // All of the following (a single condition)
          WFContentPredicateBoundedDate: false,
          WFActionParameterFilterTemplates: [{ Operator: 4, Property: 'Type', Removable: false, Values: { Enumeration: { Value: t, WFSerializationType: 'WFStringSubstitutableState' } } }],
        },
        WFSerializationType: 'WFContentPredicateTableTemplate',
      },
      WFContentItemSortProperty: 'Start Date',
      WFContentItemSortOrder: 'Latest First',
    };
    if (limit) Object.assign(params, { WFContentItemLimitEnabled: true, WFContentItemLimitNumber: limit });
    const f = actOut('filter.health.quantity', params, 'findhealth-' + t);
    act('appendvariable', { WFVariableName: 'Samples', WFInput: ref(out(f, 'Health Samples')) });
  });
};
const github = (method, url) => {
  const u = actOut('downloadurl', {
    WFURL: url,
    WFHTTPMethod: method,
    ShowHeaders: true,
    WFHTTPHeaders: dict([
      textItem('Authorization', text('Bearer ', v('Token'))),
      textItem('Accept', text('application/vnd.github+json')),
      textItem('X-GitHub-Api-Version', text('2022-11-28')),
    ]),
    WFHTTPBodyType: 'JSON',
    WFJSONValues: dict(
      (method === 'POST' ? [textItem('description', text('Forge health sync — body measurements from Apple Health. Private: do not share this link.'))] : []).concat([
        dictItem('files', [dictItem('forge-health.json', [textItem('content', text(v('Payload')))])]),
      ])
    ),
  }, 'github-' + method);
  setVar('Response', out(u, 'Contents of URL'));
};

comment(`${NAME} — sends RENPHO measurements from Apple Health to Forge through a secret GitHub gist.\nSetup and privacy: README → Apple Health sync. Do not share this shortcut: it contains your GitHub token.`);
// 1. Token (filled in by the import question when the shortcut is added)
const tokenOut = actOut('gettext', { WFTextActionText: '' }, 'token');
const TOKEN_ACTION = actions.length - 1; // index referenced by the import question
setVar('Token', out(tokenOut, 'Text'));
ifBlock(v('Token'), C.noValue, null, () => {
  notify('Forge Health Sync: no GitHub token', 'Open Shortcuts, edit “Forge Health Sync” and paste your token into the first Text action.');
  stop();
});

// 2. Where we are: the gist (if created already) and the newest sample uploaded last time
readFile(FILE_GIST, 'GistID');
readFile(FILE_LAST, 'LastUpload');

// 3. Read Apple Health. First run: full history. Afterwards: the newest samples only.
ifBlock(v('GistID'), C.hasValue, null, () => findHealth(RECENT_LIMIT), () => findHealth(0));
const cnt = actOut('count', { Input: ref(v('Samples')), WFCountType: 'Items' }, 'count');
setVar('Found', out(cnt, 'Count'));
ifBlock(v('Found'), C.is, 0, () => {
  notify('Forge Health Sync: nothing found in Apple Health', 'Turn on Health access for Shortcuts (Settings → Health → Data Access & Devices → Shortcuts: Weight, Body Fat %, BMI, Lean Body Mass). Health data is also unavailable while the iPhone is locked. Nothing was uploaded.');
  stop();
});

// 4. Newest sample's time; stop quietly when it was already uploaded
const first = actOut('getitemfromlist', { WFInput: ref(v('Samples')), WFItemSpecifier: 'First Item' }, 'first');
const latestText = actOut('gettext', { WFTextActionText: text(out(first, 'Item from List', [prop('Start Date'), iso()])) }, 'latest');
setVar('Latest', out(latestText, 'Text'));
ifBlock(v('LastUpload'), C.is, text(v('Latest')), () => stop());

// 5. Build the payload Forge expects: header + one line per sample
const g = uuid('repeat');
act('repeat.each', { GroupingIdentifier: g, WFControlFlowMode: 0, WFInput: ref(v('Samples')) });
const line = actOut('gettext', { WFTextActionText: text(v('Repeat Item', [prop('Type')]), '|', v('Repeat Item', [prop('Value')]), '|', v('Repeat Item', [prop('Unit')]), '|', v('Repeat Item', [prop('Start Date'), iso()]), '|', v('Repeat Item', [prop('Source')])) }, 'line');
act('appendvariable', { WFVariableName: 'Lines', WFInput: ref(out(line, 'Text')) });
act('repeat.each', { GroupingIdentifier: g, WFControlFlowMode: 2, UUID: uuid('endrepeat') });
const comb = actOut('text.combine', { text: ref(v('Lines')), WFTextSeparator: 'New Lines' }, 'combine');
const payload = actOut('gettext', { WFTextActionText: text('forge-health|2|', now([iso()]), '|count=', v('Found'), '|latest=', v('Latest'), '\n', out(comb, 'Combined Text')) }, 'payload');
setVar('Payload', out(payload, 'Text'));

// 6. Upload: update the gist we created before, or create one (first run, or it was deleted)
ifBlock(v('GistID'), C.hasValue, null, () => github('PATCH', text(API + '/', v('GistID'))));
const okId = actOut('getvalueforkey', { WFInput: ref(v('Response')), WFDictionaryKey: 'id', WFGetDictionaryValueType: 'Value' }, 'okid');
setVar('UploadedID', out(okId, 'Dictionary Value'));
// Bad credentials stop here: creating a new gist would fail the same way.
const msg = actOut('getvalueforkey', { WFInput: ref(v('Response')), WFDictionaryKey: 'message', WFGetDictionaryValueType: 'Value' }, 'msg');
setVar('GitHubMessage', out(msg, 'Dictionary Value'));
ifBlock(v('GitHubMessage'), C.contains, 'credentials', () => {
  notify('Forge Health Sync: GitHub token rejected', 'GitHub said: ', v('GitHubMessage'), '. The token may have expired — create a new one (Gists: read and write) and paste it into the first Text action of this shortcut.');
  stop();
});
ifBlock(v('UploadedID'), C.noValue, null, () => {
  github('POST', text(API));
  const nid = actOut('getvalueforkey', { WFInput: ref(v('Response')), WFDictionaryKey: 'id', WFGetDictionaryValueType: 'Value' }, 'newid');
  setVar('UploadedID', out(nid, 'Dictionary Value'));
  ifBlock(v('UploadedID'), C.noValue, null, () => {
    const m2 = actOut('getvalueforkey', { WFInput: ref(v('Response')), WFDictionaryKey: 'message', WFGetDictionaryValueType: 'Value' }, 'msg2');
    setVar('GitHubMessage', out(m2, 'Dictionary Value'));
    notify('Forge Health Sync: upload failed', 'GitHub said: ', v('GitHubMessage'), '. Check the token has “Gists: read and write” and that you’re online. Nothing was changed in Forge.');
    stop();
  });
  saveFile(FILE_GIST, 'UploadedID');
  const link = actOut('getvalueforkey', { WFInput: ref(v('Response')), WFDictionaryKey: 'html_url', WFGetDictionaryValueType: 'Value' }, 'link');
  setVar('GistLink', out(link, 'Dictionary Value'));
  act('setclipboard', { WFInput: ref(v('GistLink')) });
  notify('Forge Health Sync: connected', 'Created your private gist and copied its link. Open Forge → Progress → Body → Connect → “Paste link”. (', v('Found'), ' samples sent.)');
});

// 7. Remember what was sent, and confirm
saveFile(FILE_LAST, 'Latest');
notify('Forge Health Sync', 'Sent ', v('Found'), ' Apple Health samples (newest ', v('Latest'), '). Open Forge to import them.');

/* ───────── workflow ───────── */
const workflow = {
  WFWorkflowClientVersion: '2302.0.4',
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 59511 },
  WFWorkflowImportQuestions: [
    {
      ActionIndex: TOKEN_ACTION,
      Category: 'Parameter',
      DefaultValue: '',
      ParameterKey: 'WFTextActionText',
      Text: 'Paste your GitHub token (fine-grained, with only “Gists: read and write”). It stays inside this shortcut on your iPhone — Forge never sees it.',
    },
  ],
  WFWorkflowTypes: [],
  WFWorkflowInputContentItemClasses: ['WFStringContentItem'],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowHasOutputFallback: false,
  WFWorkflowHasShortcutInputVariables: false,
  WFQuickActionSurfaces: [],
  WFWorkflowActions: actions,
};

/* ───────── XML plist writer ───────── */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function plist(x, ind) {
  const pad = '\t'.repeat(ind);
  if (x === true) return `${pad}<true/>`;
  if (x === false) return `${pad}<false/>`;
  if (typeof x === 'number') return Number.isInteger(x) ? `${pad}<integer>${x}</integer>` : `${pad}<real>${x}</real>`;
  if (typeof x === 'string') return `${pad}<string>${esc(x)}</string>`;
  if (Array.isArray(x)) return x.length ? `${pad}<array>\n${x.map((y) => plist(y, ind + 1)).join('\n')}\n${pad}</array>` : `${pad}<array/>`;
  const keys = Object.keys(x);
  if (!keys.length) return `${pad}<dict/>`;
  return `${pad}<dict>\n${keys.map((k) => `${pad}\t<key>${esc(k)}</key>\n${plist(x[k], ind + 1)}`).join('\n')}\n${pad}</dict>`;
}
const toPlist = (obj) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${plist(obj, 0)}\n</plist>\n`;

module.exports = { workflow, NAME, TYPES, RECENT_LIMIT, FILE_GIST, FILE_LAST, toPlist };

if (require.main === module) {
  // Optional argument: output folder (sign-on-mac.sh rebuilds into a temporary folder to cross-check).
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : __dirname;
  const file = path.join(dir, 'Forge-Health-Sync.unsigned.shortcut');
  const body = toPlist(workflow);
  fs.writeFileSync(file, body);
  // Checksum the Mac script verifies before signing (guards against a truncated or wrong download).
  const sum = crypto.createHash('sha256').update(body).digest('hex');
  fs.writeFileSync(file + '.sha256', `${sum}  Forge-Health-Sync.unsigned.shortcut\n`);
  console.log(`Wrote ${path.relative(process.cwd(), file)} — ${actions.length} actions, sha256 ${sum.slice(0, 12)}…`);
  // A SEPARATE clipboard-only shortcut for Apple Watch heart & activity data (no network actions; never uses the
  // gist). Generated alongside; the Forge Health Sync file above is unaffected. See biometrics-shortcut.js.
  if (!process.argv[2]) {
    const bio = require('./biometrics-shortcut.js');
    const bfile = path.join(dir, bio.FILE);
    const bbody = toPlist(bio.workflow);
    fs.writeFileSync(bfile, bbody);
    const bsum = crypto.createHash('sha256').update(bbody).digest('hex');
    fs.writeFileSync(bfile + '.sha256', `${bsum}  ${bio.FILE}\n`);
    console.log(`Wrote ${path.relative(process.cwd(), bfile)} — ${bio.workflow.WFWorkflowActions.length} actions, sha256 ${bsum.slice(0, 12)}…`);
  }
}
