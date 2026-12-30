/* 2027 Passport: sends finished workouts (date, title, minutes) to your own Passport app. Off until a link is pasted
 * in Settings. The link lives apart from the workout data, so it never ends up in a backup file. */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  const KEY = 'forge.passport.v1', YEAR = '2027-';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const write = (d) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} };
  const localDay = (iso) => { const d = new Date(iso); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  const Y = (WT.passport = {});
  Y.parse = (link) => { const m = String(link || '').trim().match(/^(https?:\/\/[^\s#]+\/api\/forge)#([\w-]{20,})$/); return m ? { url: m[1], key: m[2] } : null; };
  Y.state = read;
  Y.payload = (history) => ({
    workouts: history.filter((s) => s && s.id && s.startedAt && localDay(s.startedAt).startsWith(YEAR))
      .map((s) => ({ id: String(s.id), day: localDay(s.startedAt), title: String(s.title || 'Workout').slice(0, 160), minutes: Math.max(0, Math.min(1440, Math.round((s.durationSec || 0) / 60))) })),
    gone: [],
  });
  let busy = false, again = false, seen = '', timer = null;
  /** Sends everything from 2027. Repeats are harmless, so a missed send is made up by the next one. */
  Y.send = async function () {
    const d = read();
    if (!d.url || !WT.db) return false;
    if (busy) { again = true; return false; }
    busy = true;
    // What was sent before and is gone now was deleted here. An empty history means erased or new, so nothing is removed.
    const body = Y.payload(WT.db.history), ids = body.workouts.map((w) => w.id);
    body.gone = WT.db.history.length ? (d.sent || []).filter((id) => !ids.includes(id)) : [];
    try {
      const r = await fetch(d.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + d.key }, body: JSON.stringify(body) });
      const now = read();
      if (now.key !== d.key) return false;
      if (r.ok) { now.sent = WT.db.history.length ? ids : d.sent || []; now.at = new Date().toISOString(); delete now.error; seen = JSON.stringify(body.workouts); }
      else now.error = r.status === 401 ? 'This link no longer works. Paste a new one.' : 'Couldn’t send. Forge will try again.';
      write(now);
      return r.ok;
    } catch (e) {
      const now = read();
      if (now.key === d.key) { now.error = 'Offline. Forge will send when you’re back.'; write(now); }
      return false;
    } finally { busy = false; if (again) { again = false; Y.send(); } }
  };
  /** After any save, sends if the 2027 workouts changed: finished, edited, deleted, imported, or a run. */
  Y.watch = function () {
    if (!read().url) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (JSON.stringify(Y.payload(WT.db.history).workouts) !== seen) Y.send(); }, 600);
  };
  Y.connect = (link) => { const p = Y.parse(link); if (p) write(p); return !!p; };
  Y.off = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
  Y.settings = function (H) {
    const d = read();
    if (!d.url) return H.li({ title: 'Paste your link', sub: 'From Workouts on your 2027 Passport', trail: '<input class="input" style="width:150px;height:34px" data-in="passportLink" type="password" autocomplete="off" placeholder="https://…" aria-label="2027 Passport link">' });
    return H.li({ title: d.error ? 'Not sent yet' : 'Connected', sub: WT.esc(d.error || (d.at ? 'Last sent ' + WT.fmtRelDay(d.at).toLowerCase() : 'Sending…')) }) + H.li({ act: 'passportSend', title: 'Send now' }) + H.li({ act: 'passportOff', title: 'Disconnect', cls: 'danger' });
  };
  Y.init = function () {
    WT.I.passportLink = async (el, ev) => {
      if (ev.type !== 'change' || !el.value) return;
      if (!Y.connect(el.value)) { el.value = ''; return WT.toast('That isn’t a 2027 Passport link', 'error'); }
      const ok = await Y.send(); WT.toast(ok ? 'Connected to your 2027 Passport' : read().error || 'Couldn’t connect', ok ? undefined : 'error'); WT.rerender();
    };
    WT.A.passportSend = async () => { const ok = await Y.send(); WT.toast(ok ? 'Sent' : read().error || 'Couldn’t send', ok ? undefined : 'error'); WT.rerender(); };
    WT.A.passportOff = () => { Y.off(); WT.rerender(); };
    const save = WT.save;
    WT.save = function (immediate) { save(immediate); Y.watch(); };
    window.addEventListener('online', () => Y.send());
    Y.send();
  };
})();
