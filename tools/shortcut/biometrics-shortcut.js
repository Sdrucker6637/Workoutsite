/* Builds the "Forge Biometrics" Apple Shortcut — clipboard only, NO network actions.
 *
 *   node tools/shortcut/build.js   → also writes tools/shortcut/Forge-Biometrics.unsigned.shortcut (+ .sha256)
 *
 * Why separate from Forge Health Sync: heart-rate and activity history should not go into the secret gist
 * (link-readable, every revision kept). This shortcut never contacts any server: it reads Apple Health and puts
 * the text on the clipboard for Forge → Progress → Body → Paste. See docs/BIOMETRICS_RESEARCH.md.
 *
 * Each run:
 *   1. Reads Resting Heart Rate (newest RHR_LIMIT samples, ≈ one a day) and Active Energy grouped by Day
 *      (newest ENERGY_DAYS days) — one Find Health Samples action per type, as on the device-proven sync shortcut.
 *   2. Nothing found → notification (Health access off / iPhone locked), clipboard untouched.
 *   3. Builds  forge-bio|1|<now>|count=<n>  plus one line per sample:
 *        RestingHeartRate|<value>|<unit>|<start ISO>|<source>
 *        ActiveEnergy|<value>|<unit>|<start ISO>|<source>|end=<end ISO>
 *      Forge treats an ActiveEnergy line spanning ≥ 20 h as a daily total and anything shorter as a raw sample
 *      (summed per day), so if iOS ignored "Group By Day" the result is an under-count, never an inflated day.
 *   4. Copies it to the clipboard and shows a notification.
 * Unverified on a device: the Group By keys below (WFHKSampleFilteringGroupBy / WFHKSampleFilteringFillMissing).
 * If iOS doesn't read them, set "Group By: Day" by hand on the second Find action.
 */
const crypto = require('crypto');

const NAME = 'Forge Biometrics';
const RHR_LIMIT = 400;
const ENERGY_DAYS = 120;
const TYPES = ['Resting Heart Rate', 'Active Energy'];

let seq = 0;
const uuid = (label) => {
  const h = crypto.createHash('sha1').update(`forge-biometrics:${label}:${seq++}`).digest('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};
const v = (name, aggr) => Object.assign({ Type: 'Variable', VariableName: name }, aggr ? { Aggrandizements: aggr } : {});
const out = (u, name, aggr) => Object.assign({ Type: 'ActionOutput', OutputUUID: u, OutputName: name }, aggr ? { Aggrandizements: aggr } : {});
const now = (aggr) => Object.assign({ Type: 'CurrentDate' }, aggr ? { Aggrandizements: aggr } : {});
const prop = (name) => ({ Type: 'WFPropertyVariableAggrandizement', PropertyName: name });
const iso = () => ({ Type: 'WFDateFormatVariableAggrandizement', WFDateFormatStyle: 'ISO 8601', WFISO8601IncludeTime: true });
const ref = (att) => ({ Value: att, WFSerializationType: 'WFTextTokenAttachment' });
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

const actions = [];
const act = (id, params) => {
  actions.push({ WFWorkflowActionIdentifier: `is.workflow.actions.${id}`, WFWorkflowActionParameters: params || {} });
  return actions.length - 1;
};
const actOut = (id, params, label) => {
  const u = uuid(label || id);
  act(id, Object.assign({ UUID: u }, params));
  return u;
};
const setVar = (name, att) => act('setvariable', { WFVariableName: name, WFInput: ref(att) });
const notify = (title, ...body) => act('notification', { WFNotificationActionTitle: text(title), WFNotificationActionBody: text(...body), WFNotificationActionSound: true });
function ifBlock(att, cond, value, then) {
  const g = uuid('if');
  const p = { GroupingIdentifier: g, WFControlFlowMode: 0, WFCondition: cond, WFInput: { Type: 'Variable', Variable: ref(att) } };
  if (typeof value === 'number') p.WFNumberValue = value;
  act('conditional', p);
  then();
  act('conditional', { GroupingIdentifier: g, WFControlFlowMode: 2, UUID: uuid('endif') });
}
/** Find Health Samples for ONE type (encoded fixed choice — see build.js), newest first, limited; optional Group By. */
const find = (type, limit, groupBy) => {
  const params = {
    WFContentItemFilter: {
      Value: {
        WFActionParameterFilterPrefix: 1,
        WFContentPredicateBoundedDate: false,
        WFActionParameterFilterTemplates: [{ Operator: 4, Property: 'Type', Removable: false, Values: { Enumeration: { Value: type, WFSerializationType: 'WFStringSubstitutableState' } } }],
      },
      WFSerializationType: 'WFContentPredicateTableTemplate',
    },
    WFContentItemSortProperty: 'Start Date',
    WFContentItemSortOrder: 'Latest First',
    WFContentItemLimitEnabled: true,
    WFContentItemLimitNumber: limit,
  };
  if (groupBy) Object.assign(params, { WFHKSampleFilteringGroupBy: groupBy, WFHKSampleFilteringFillMissing: false });
  return actOut('filter.health.quantity', params, 'find-' + type);
};
/** Repeat with each sample → one text line appended to Lines. */
const eachLine = (source, label, ...parts) => {
  const g = uuid('repeat-' + label);
  act('repeat.each', { GroupingIdentifier: g, WFControlFlowMode: 0, WFInput: ref(out(source, 'Health Samples')) });
  const line = actOut('gettext', { WFTextActionText: text(...parts) }, 'line-' + label);
  act('appendvariable', { WFVariableName: 'Lines', WFInput: ref(out(line, 'Text')) });
  act('repeat.each', { GroupingIdentifier: g, WFControlFlowMode: 2, UUID: uuid('endrepeat-' + label) });
};
const item = (p, aggr) => v('Repeat Item', [prop(p)].concat(aggr || []));

act('comment', { WFCommentActionText: `${NAME} — copies resting heart rate and daily active energy from Apple Health to the clipboard for Forge (Progress → Body → Paste).\nNo network actions: nothing is uploaded anywhere. Setup: README → Heart & activity.` });
const rhr = find('Resting Heart Rate', RHR_LIMIT);
eachLine(rhr, 'rhr', 'RestingHeartRate|', item('Value'), '|', item('Unit'), '|', item('Start Date', [iso()]), '|', item('Source'));
const energy = find('Active Energy', ENERGY_DAYS, 'Day');
eachLine(energy, 'energy', 'ActiveEnergy|', item('Value'), '|', item('Unit'), '|', item('Start Date', [iso()]), '|', item('Source'), '|end=', item('End Date', [iso()]));
const cnt = actOut('count', { Input: ref(v('Lines')), WFCountType: 'Items' }, 'count');
setVar('Found', out(cnt, 'Count'));
ifBlock(v('Found'), 4, 0, () => {
  notify('Forge Biometrics: nothing found in Apple Health', 'Allow Shortcuts to read Resting Heart Rate and Active Energy (Settings → Health → Data Access & Devices → Shortcuts). Health data is also unavailable while the iPhone is locked. The clipboard was not changed.');
  act('exit', {});
});
const comb = actOut('text.combine', { text: ref(v('Lines')), WFTextSeparator: 'New Lines' }, 'combine');
const payload = actOut('gettext', { WFTextActionText: text('forge-bio|1|', now([iso()]), '|count=', v('Found'), '\n', out(comb, 'Combined Text')) }, 'payload');
act('setclipboard', { WFInput: ref(out(payload, 'Text')) });
notify('Forge Biometrics', 'Copied ', v('Found'), ' heart & activity lines. Open Forge → Progress → Body → Paste heart & activity. Nothing was uploaded.');

const workflow = {
  WFWorkflowClientVersion: '2302.0.4',
  WFWorkflowMinimumClientVersion: 900,
  WFWorkflowMinimumClientVersionString: '900',
  WFWorkflowIcon: { WFWorkflowIconStartColor: 4282601983, WFWorkflowIconGlyphNumber: 59511 },
  WFWorkflowImportQuestions: [],
  WFWorkflowTypes: [],
  WFWorkflowInputContentItemClasses: ['WFStringContentItem'],
  WFWorkflowOutputContentItemClasses: [],
  WFWorkflowHasOutputFallback: false,
  WFWorkflowHasShortcutInputVariables: false,
  WFQuickActionSurfaces: [],
  WFWorkflowActions: actions,
};

module.exports = { workflow, NAME, TYPES, RHR_LIMIT, ENERGY_DAYS, FILE: 'Forge-Biometrics.unsigned.shortcut' };
