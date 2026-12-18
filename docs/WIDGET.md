# Forge Home Screen widget

A medium Home Screen widget that shows what Forge's Home shows: **up next**, **recovery**, **this week** and your
**last workout**. It is drawn by the free [Scriptable](https://scriptable.app) app from a small summary that Forge
hands it on this iPhone. No Mac, no account, no server, nothing uploaded.

## Why it works this way

iOS seals a web app's storage off from every other app, so no widget can read Forge's data directly. That includes
Scriptable, Shortcuts and a native WidgetKit app. Forge therefore builds a summary of a few hundred bytes from the same
functions Home uses and opens `scriptable:///run/Forge%20Widget?summary=…`. The script saves it in Scriptable's
**local** (not iCloud) folder. The widget redraws from that file whenever iOS refreshes it.

| Part | File | Notes |
|---|---|---|
| Summary builder | `js/widget.js` | Read-only over `WT.db`. Own state under the `forge.widget.v1` key, never inside `wt.data.v1`. |
| Forge UI | `js/views-widget.js` | Settings → Home Screen widget, the "Update widget" button after saving a workout, Home's out-of-date row. |
| Widget | `widget/forge-widget.js` | The Scriptable script. Pure view model plus drawing. |
| Preview | `widget/preview.html` | Every state at real size, light and dark, drawn by the real script through `widget/scriptable-shim.js`. |
| Tests | `tests/widget.test.js`, `tests/widget-ui.test.js` | `node tests/widget.test.js` · `node tests/run-browser.js widget-ui` |

## Verified compatibility (18 Dec 2026)

Checked against Apple's App Store lookup API and Scriptable's current documentation (scriptable.app/docs), not against
reviews:

- **Scriptable 1.8.5**, released 28 Nov 2026, free, by Simon Støvring. **Requires iOS 17.0 or later.** It's being
  actively maintained.
- `scriptable:///run/<Script Name>` runs a script, and its query parameters arrive in `args.queryParameters`. This is
  exactly what Forge opens. The docs also list the universal link `https://open.scriptable.app/run/<Script Name>`,
  a possible way to skip the "Open in Scriptable?" prompt. It's untested from a Home Screen web app, so it isn't used yet.
- All the APIs the script uses are documented in 1.8.5: `ListWidget`, `WidgetStack` (`size` of 0 means "let the
  widget decide"), `Color.dynamic` for light and dark, `refreshAfterDate`, `url`, and `FileManager.local()` with
  `documentsDirectory`, `readString`, `writeString` and `fileExists`.
- New in 1.8, available for later stages: `addProgress` (circular or linear progress, for small and Lock Screen
  widgets), interactive `addButton` / `addToggle` / `addRefreshButton` (iOS 17+), and `backgroundStyle =
  "transparent"` (iOS 27.2+). A refresh button can't bring in new data, which only Forge can send, so it isn't used.

## Setup on the iPhone

1. Install **Scriptable** (free) from the App Store.
2. In Forge: **Settings → Home Screen widget → Copy script**. In Scriptable tap **+**, paste, then tap the title and
   name it exactly **Forge Widget**. Alternatively, open `widget/forge-widget.js` on the site and copy it from there.
3. In Forge tap **Send update**. Allow "Open in Scriptable?". The script saves the summary and shows the medium
   widget. Come back with **◀ Forge** at the top left.
4. Touch and hold the Home Screen → **Edit** → **Add Widget** → **Scriptable** → **medium** → **Add Widget**. Tap the
   new widget while still editing and set **Script: Forge Widget**.

To update the script later, replace its text in Scriptable with the new file. The saved summary is kept.

## Keeping it current

The widget knows only what Forge last sent. There are three ways to send, all inside a tap, because iOS lets a page
open another app only in response to one:

- **After saving a workout**, the "Workout saved" sheet has an **Update widget** button.
- **Settings → Update after each workout** (off by default) sends automatically when you tap *Save workout*.
- **Home** shows "Home Screen widget is out of date" whenever workouts, goals or an in-progress workout changed
  since the last send. This covers recorded runs, edits and deletions. Tap it to update.

Between updates the widget still ages correctly on its own. The week strip and counts roll over on Monday,
"Yesterday" becomes "2 days ago", and a muscle group stops showing as recovering at the moment Forge's 48-hour rule
says it is recovered. The widget asks iOS to redraw at midnight and at those moments. iOS decides the actual timing.

## How the widget avoids misleading you

| Situation | What it shows |
|---|---|
| No summary yet | **Connect Forge**. Nothing is guessed. |
| Summary unreadable or from a newer Forge | **Update from Forge** / **Update this script**. No data. |
| Forge has no workouts | **No workouts logged yet**, plus Forge's starting suggestion. A fact, not missing data. |
| Summary from today | **UP NEXT**, recovery, this week, last workout. |
| Summary from an earlier day | **NOT UPDATED TODAY**. The old suggestion is dimmed and dated ("Suggested Tue"). Recovery reads "As of Tue: …". Counts are marked "As of Tue". A rest day or an in-progress workout is never carried over. |
| Summary from before this week | Week count shows "–" and **NOT UPDATED THIS WEEK**, never a false "0 of 4". |
| 7+ days old | **OUT OF DATE**. No suggestion and no recovery. The last workout stays, since it's still a fact. |

## Shortcuts: can updating be more automatic?

What was investigated, and what was decided for reliability:

- **Shortcuts can't fetch the data.** The summary can only come from inside Forge, so any update has to start with
  Forge opening a link.
- **Updating when Forge opens: not done.** A page can't open another app without a tap. Even if iOS allowed it,
  every launch of Forge would bounce you to Scriptable and back.
- **Routing through a Shortcut (Forge → Shortcuts → Scriptable): not done.** It adds an app switch and a second place
  that can fail, and the "Open in …?" prompt stays the same. Opening Scriptable directly is simpler and just as
  automatic.
- **Shortcuts automations** ("When an app is opened") can't read Forge's data either. They are not used.
- **Where Shortcuts can help: tapping the widget** (below).

The most automatic reliable option is the opt-in *Update after each workout*. It rides on the *Save workout* tap.

## Tapping the widget

Set `TAP_URL` at the top of the script. Left empty, a tap opens Scriptable.

- A normal `https://` link opens **Safari**, not the Home Screen app. Safari's storage is reported to be separate, so
  you would likely see an empty Forge. Not recommended.
- `webapp://` reportedly opens an installed web app from Shortcuts, but on its Home page only. **Unverified.**
- A one-action Shortcut named "Open Forge" with `TAP_URL = 'shortcuts://run-shortcut?name=Open%20Forge'`, if Shortcuts'
  *Open App* lists Home Screen web apps on your iOS version. **Unverified.**

Opening a *specific* Forge screen from the widget is not expected to work: iOS gives web apps no deep links. Forge
already opens on Home (Up next), or on the workout in progress.

## Checks only a real iPhone can do

1. The script's preview appears after **Send update** (Scriptable 1.8.5 needs iOS 17+).
2. `scriptable:///run/Forge%20Widget?summary=…` finds the script. If it says the script doesn't exist, check the name.
3. How often iOS asks "Open in Scriptable?".
4. **◀ Forge** at the top left returns to the Home Screen app, not Safari.
5. How soon the Home Screen widget redraws after an update.
6. Light, dark and tinted Home Screen appearance.
7. Tap behaviour: the options in "Tapping the widget".

## Stages

1. Summary in Forge (`js/widget.js`) and tests. ✔
2. Medium widget, preview page, view-model tests. ✔
3. Forge UI: Settings, after-save button, Home row, optional auto-update. ✔
4. Next: small and large layouts, Lock Screen widgets, tap behaviour based on the device checks.
