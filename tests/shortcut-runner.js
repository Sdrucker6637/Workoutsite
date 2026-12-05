/* A small interpreter for the Shortcuts actions Forge's generated shortcuts use — the same semantics as the one
 * inside tests/shortcut.test.js, packaged so other tests (tests/biometrics.test.js) can run another workflow.
 * Adds Find Health Samples' "Group By Day" (sums per local day, Start/End Date = the day's bounds) and the End Date
 * property. Network actions are only executed when env.github is given.
 *   const { run } = require('./shortcut-runner');  run(workflow, env) → { vars, notes, stopped, requests }
 */
const pad = (n) => String(n).padStart(2, '0');
const isoLocal = (d) => {
  const o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-', a = Math.abs(o);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
};
function run(workflow, env) {
  const A = workflow.WFWorkflowActions;
  const qIdx = new Set((workflow.WFWorkflowImportQuestions || []).map((q) => q.ActionIndex));
  env.runId = (env.runId || 0) + 1;
  env.finds = [];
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
    if (p.WFConditionalActionString != null && (typeof p.WFConditionalActionString !== 'object' || p.WFConditionalActionString.WFSerializationType !== 'WFTextTokenString')) throw new Error('If action: comparison text is not an encoded text value');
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
  const groupByDay = (list) => {
    const m = new Map();
    list.forEach((s) => {
      const d = new Date(s['Start Date']);
      const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (!m.has(k)) {
        const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        m.set(k, { Type: s.Type, Value: 0, Unit: s.Unit, 'Start Date': start, 'End Date': new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), Source: s.Source });
      }
      m.get(k).Value = Math.round((m.get(k).Value + +s.Value) * 1000) / 1000;
    });
    return [...m.values()].sort((a, b) => b['Start Date'] - a['Start Date']);
  };
  const exec = (from, to) => {
    for (let i = from; i < to && !st.stopped; i++) {
      const id = A[i].WFWorkflowActionIdentifier.replace('is.workflow.actions.', '');
      const p = A[i].WFWorkflowActionParameters;
      const put = (val) => p.UUID && (st.outs[p.UUID] = val);
      switch (id) {
        case 'comment': break;
        case 'gettext': put(qIdx.has(i) ? env.token : tok(p.WFTextActionText)); break;
        case 'setvariable': st.vars[p.WFVariableName] = input(p.WFInput); break;
        case 'appendvariable': st.vars[p.WFVariableName] = (st.vars[p.WFVariableName] || []).concat(input(p.WFInput)); break;
        case 'filter.health.quantity': {
          if (!env.healthAccess) { put([]); break; }
          const tpl = p.WFContentItemFilter.Value.WFActionParameterFilterTemplates;
          if (tpl.length !== 1) throw new Error('Find Health Samples: iOS takes exactly one Type per action');
          const en = tpl[0].Values.Enumeration;
          if (!en || typeof en !== 'object' || en.WFSerializationType !== 'WFStringSubstitutableState') throw new Error('Find Health Samples: Type is not an encoded choice');
          let list = env.health.filter((s) => s.Type === en.Value).sort((a, b) => b['Start Date'] - a['Start Date']);
          const grouped = p.WFHKSampleFilteringGroupBy === 'Day' && env.groupBySupported !== false;
          if (grouped) list = groupByDay(list);
          if (p.WFContentItemLimitEnabled) list = list.slice(0, p.WFContentItemLimitNumber);
          env.finds.push({ type: en.Value, limit: p.WFContentItemLimitEnabled ? p.WFContentItemLimitNumber : null, grouped, n: list.length });
          put(list);
          break;
        }
        case 'count': put((input(p.Input) || []).length); break;
        case 'getitemfromlist': put((input(p.WFInput) || [])[0]); break;
        case 'text.combine': put((input(p.text) || []).map(str).join('\n')); break;
        case 'setclipboard': env.clipboard = str(input(p.WFInput)); break;
        case 'notification': st.notes.push({ title: tok(p.WFNotificationActionTitle), body: tok(p.WFNotificationActionBody) }); break;
        case 'exit': st.stopped = true; break;
        case 'conditional': {
          if (p.WFControlFlowMode !== 0) break;
          const { other, end } = endOf(i);
          if (cond(p)) exec(i + 1, other != null ? other : end);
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
        default: throw new Error('action not supported by this runner (or not allowed here): ' + id);
      }
    }
  };
  exec(0, A.length);
  return st;
}
module.exports = { run, isoLocal };
