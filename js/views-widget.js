/* Views: Home Screen widget setup and updates (logic in js/widget.js, script in widget/forge-widget.js, guide in
 * docs/WIDGET.md). Everything here is opt-in: until the first update is sent, Forge shows only the Settings row. */
(function () {
  const WT = globalThis.WT;
  const W = WT.widget;
  const I = WT.icon, esc = WT.esc, H = WT.h, A = WT.A;
  const SCRIPT_PATH = 'widget/forge-widget.js';
  const dot = (tone) => `<span class="sdot ${tone}" aria-hidden="true"></span>`;
  let scriptText = null; // fetched when the setup sheet opens, so "Copy script" can copy within the tap

  function status() {
    const s = W.state();
    if (!s.setup) return { tone: '', label: 'Not set up', sub: 'Up next, recovery, this week, your last workout and today’s protein on your Home Screen' };
    if (W.outOfDate()) return { tone: 'warn', label: 'Out of date', sub: 'Your workouts or today’s food changed since it was last sent' };
    // "Sent", not "up to date": Forge can't see whether Scriptable opened and saved it (the widget shows its own date)
    return { tone: '', label: 'Last sent ' + sentWhen(s.sentAt), sub: 'Check the widget if you cancelled the Scriptable prompt' };
  }
  /** "today at 7:42 PM", "yesterday at 7:42 PM", "Dec 12 at 7:42 PM" */
  function sentWhen(iso) {
    const d = new Date(iso);
    const days = WT.daysBetween(d, new Date());
    const day = days <= 0 ? 'today' : days === 1 ? 'yesterday' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return day + ' at ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }

  /* ───────── Settings ───────── */
  WT.widgetSettingsGroup = function () {
    const s = W.state();
    const st = status();
    const rows = `
      ${H.li({ act: 'widgetSetup', lead: dot(st.tone), title: 'Home Screen widget', sub: esc(st.label + ' · ' + st.sub), chev: true })}
      ${s.setup ? H.li({ act: 'widgetSend', title: 'Update widget now', sub: 'Opens Scriptable for a moment — come back with ◀ Forge at the top left', trail: `<span class="t3">${I('refresh', 16)}</span>` }) : ''}
      ${s.setup ? H.li({ title: 'Update after each workout', sub: 'Opens Scriptable right after you save a workout', trail: H.toggle(s.auto, 'widgetAuto') }) : ''}`;
    return `<div class="group" id="widget"><div class="list-head">Home Screen widget</div><div class="list inset">${rows}</div><div class="list-foot">Uses the free Scriptable app. The summary goes straight from Forge to Scriptable on this iPhone — nothing is uploaded, and no account is needed.</div></div>`;
  };

  /* ───────── Home: a quiet row when the widget is behind ───────── */
  WT.widgetHomeRow = function () {
    if (!W.outOfDate() || WT.db.active) return '';
    return `<button class="callout widget-stale" data-act="widgetSend">${I('refresh', 15)}<span class="grow">Home Screen widget is out of date</span><span class="btn-link footnote">Update</span></button>`;
  };

  /* ───────── Food (today): the same quiet row, worded for food ─────────
   * Never sent on its own: logging food only marks the widget out of date. Opening Scriptable happens only when you
   * tap this row, so logging is never interrupted. */
  WT.widgetFoodRow = function () {
    if (!W.outOfDate()) return '';
    return `<button class="callout widget-stale" data-act="widgetSend">${I('refresh', 15)}<span class="grow">Home Screen widget is behind<span class="footnote t2 widget-stale-sub">It doesn’t update by itself. Tap to send today’s protein.</span></span><span class="btn-link footnote">Update</span></button>`;
  };

  /* ───────── Setup ───────── */
  const step = (n, title, body) => `<li class="wstep"><span class="wstep-n tnum">${n}</span><div class="grow"><div class="strong">${title}</div><div class="footnote t2 mt4" style="line-height:1.5">${body}</div></div></li>`;
  A.widgetSetup = () => {
    if (scriptText == null)
      fetch(SCRIPT_PATH, { cache: 'no-store' })
        .then((r) => (r.ok ? r.text() : null))
        .then((t) => (scriptText = t))
        .catch(() => {});
    WT.openSheet(() => ({
      title: 'Home Screen widget',
      body: `<p class="t2" style="line-height:1.6">A web app can’t put a widget on the Home Screen by itself, so Forge hands a small summary — up next, recovery, this week, last workout, today’s protein — to the free <b>Scriptable</b> app, which draws the widget. It stays on this iPhone.</p>
        <ol class="wsteps mt16">
          ${step(1, 'Install Scriptable', 'Free on the App Store, by Simon B. Støvring.')}
          ${step(2, 'Add the Forge Widget script', 'Tap <b>Copy script</b> below, open Scriptable, tap <b>+</b>, paste, then tap the title and name it exactly <b>Forge Widget</b>.')}
          ${step(3, 'Send the first update', 'Tap <b>Send update</b>. iOS asks to open Scriptable; it saves the summary and shows the widget. Come back with <b>◀ Forge</b> at the top left.')}
          ${step(4, 'Add the widget', 'Touch and hold the Home Screen → <b>Edit</b> → <b>Add Widget</b> → Scriptable → <b>medium</b>. Then tap the new widget and choose Script: <b>Forge Widget</b>.')}
        </ol>
        <div class="callout mt16">${I('info', 15)}<span>The widget only knows what Forge last sent. After a workout, tap <b>Update widget</b> (or turn on <i>Update after each workout</i>). After logging food, tap <b>Update</b> on the Food screen. When it hasn’t been updated today it says so instead of showing an old suggestion or yesterday’s protein as today’s.</span></div>
        <p class="footnote t3 mt12"><a class="btn-link" href="${SCRIPT_PATH}" target="_blank" rel="noopener">View the script</a> · <a class="btn-link" href="docs/WIDGET.html" target="_blank" rel="noopener">Full guide</a></p>`,
      foot: `<button class="btn btn-secondary btn-lg grow" data-act="widgetCopy">Copy script</button><button class="btn btn-primary btn-lg grow" data-act="widgetSend">Send update</button>`,
    }));
  };
  A.widgetCopy = () => {
    const done = () => WT.toast('Script copied — paste it into a new Scriptable script', 'good');
    const fail = () => WT.toast('Couldn’t copy — use “View the script”, then Share → Copy', 'error');
    if (!navigator.clipboard) return fail();
    if (scriptText) return navigator.clipboard.writeText(scriptText).then(done, fail);
    // Not fetched yet: a ClipboardItem with a promise keeps the copy inside this tap (Safari's requirement)
    try {
      const item = new ClipboardItem({ 'text/plain': fetch(SCRIPT_PATH, { cache: 'no-store' }).then((r) => (r.ok ? r.blob() : Promise.reject())) });
      navigator.clipboard.write([item]).then(done, fail);
    } catch (e) {
      fail();
    }
  };
  A.widgetSend = () => {
    W.send();
    WT.closeSheet(true);
    WT.rerender(); // the page stays put while Scriptable runs; when you come back it already shows the new state
  };
  A.widgetAuto = () => {
    W.setState({ auto: !W.state().auto });
    WT.rerender();
  };

  /** Called by the "Workout saved" flow: the button for the summary sheet, and the optional automatic update. */
  WT.widgetAfterSave = function () {
    // The workout is already saved when this runs; whatever goes wrong here, the "Workout saved" sheet still opens
    try {
      const s = W.state();
      if (!s.setup) return { button: '' };
      if (s.auto) {
        W.send();
        return { button: '' };
      }
      return { button: `<button class="btn btn-secondary btn-lg grow" data-act="widgetSendClose">${I('refresh', 17)}Update widget</button>` };
    } catch (e) {
      console.warn('Widget update skipped', e);
      return { button: '' };
    }
  };
  A.widgetSendClose = () => {
    W.send();
    WT.closeSheet(true);
  };
})();
