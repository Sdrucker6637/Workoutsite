# Forge Home Screen widget

Home Screen widgets (small, medium, large) and Lock Screen widgets that show what Forge's Home and Food screens show: **up next**, **recovery**, **this
week**, your **last workout** and **today's protein**. It is drawn by the free [Scriptable](https://scriptable.app) app from a small summary that Forge
hands it on this iPhone. No Mac, no account, no server, nothing uploaded.

| Size | Shows |
|---|---|
| **Small** | Up next, this week's count and dots, today's protein. |
| **Medium** | Up next, recovery, this week, last workout, today's protein. |
| **Large** | The medium widget's content, plus why it's next, strength sessions in each of the last six weeks against your goal, the last workout in full and each recovering muscle group. |
| **Lock Screen, rectangular** | Up next, this week, today's protein. |
| **Lock Screen, circular** | This week as a ring. With Parameter `protein`: today's protein. |
| **Lock Screen, inline** (by the date) | Up next and this week. With Parameter `protein`: today's protein. |

All sizes read the same saved summary, so one update from Forge serves every widget you've placed.

## Why it works this way

iOS seals a web app's storage off from every other app, so no widget can read Forge's data directly. That includes
Scriptable, Shortcuts and a native WidgetKit app. Forge therefore builds a summary of a few hundred bytes from the same
functions Home uses and opens `scriptable:///run/Forge%20Widget?summary=…`. The script saves it in Scriptable's
**local** (not iCloud) folder. The widget redraws from that file whenever iOS refreshes it.

| Part | File | Notes |
|---|---|---|
| Summary builder | `js/widget.js` | Read-only over `WT.db`. Own state under the `forge.widget.v1` key, never inside `wt.data.v1`. |
| Forge UI | `js/views-widget.js` | Settings → Home Screen widget, the out-of-date row on Home and Food. |
| Widget | `widget/forge-widget.js` | The Scriptable script. Pure view model plus drawing. |
| Preview | `widget/preview.html` | `?family=small`, `medium`, `large` or `lock`. Every state at real size, light and dark, drawn by the real script through `widget/scriptable-shim.js`. |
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
- New in 1.8, available for later stages: `addProgress` (circular or linear progress, for Lock
  Screen widgets; the Lock Screen ring uses it, the protein bars use plain stacks instead), interactive `addButton` / `addToggle` /
  `addRefreshButton` (iOS 17+), and `backgroundStyle = "transparent"` (iOS 27.2+). A refresh button can't bring in
  new data, which only Forge can send, so it isn't used.

## Setup on the iPhone

1. Install **Scriptable** (free) from the App Store.
2. In Forge: **Settings → Home Screen widget → Copy script**. In Scriptable tap **+**, paste, then tap the title and
   name it exactly **Forge Widget**. Alternatively, open `widget/forge-widget.js` on the site and copy it from there.
3. In Forge tap **Send update**. Allow "Open in Scriptable?". The script saves the summary and shows the medium
   widget. Come back with **◀ Forge** at the top left.
4. Touch and hold the Home Screen → **Edit** → **Add Widget** → **Scriptable** → **small**, **medium** or **large** → **Add Widget**. Tap the
   new widget while still editing and set **Script: Forge Widget**.

5. Lock Screen: touch and hold it → **Customize** → **Lock Screen** → tap the widget area → **Scriptable** → pick a shape,
   tap it and set **Script: Forge Widget**. For protein in the circular or inline one, set **Parameter** to `protein`.

**Already using the medium widget?** Copy the script again and replace the old text in Scriptable. Until then, every
size draws the medium layout. No new update from Forge is needed: the summary format hasn't changed.

To update the script later, replace its text in Scriptable with the new file. The saved summary is kept.

**Upgrading from the first version (no protein row):** copy the script again (Settings → Home Screen widget → Copy
script), replace the old text in Scriptable, then tap **Update widget now**. Until then the old script keeps working
and simply doesn't draw protein. A new script with an old summary shows "Update from Forge to show protein".

## Keeping it current

The widget knows only what Forge last sent. Every send happens inside a tap, because iOS lets a page
open another app only in response to one:

- **Settings → Update widget now** sends at any time. Saving a workout never opens Scriptable or sends anything.
- **Home** shows "Home Screen widget is out of date" whenever workouts, goals, an in-progress workout, today's
  food or the protein target changed since the last send. This covers recorded runs, edits and deletions. Tap it to
  update.
- **Food** (today) shows "Home Screen widget is behind" in the same cases, at the end of the diary so it never moves
  the food input. Logging food never opens Scriptable by itself: that would interrupt every log. Tap **Update**.

Between updates the widget still ages correctly on its own. The week strip and counts roll over on Monday,
"Yesterday" becomes "2 days ago", and a muscle group stops showing as recovering at the moment Forge's 48-hour rule
says it is recovered. The widget asks iOS to redraw at midnight and at those moments. iOS decides the actual timing.

## How the widget avoids misleading you

| Situation | What it shows |
|---|---|
| No summary yet | **Connect Forge**. Nothing is guessed. |
| Summary unreadable or from a newer Forge | **Update from Forge** / **Update this script**. No data. |
| Forge has no workouts | **No workouts logged yet**, plus Forge's starting suggestion. A fact, not missing data. |
| Summary from today | **UP NEXT**, recovery, this week, last workout, today’s protein. |
| Summary from an earlier day | **NOT UPDATED TODAY**. The old suggestion is dimmed and dated ("Suggested Tue"). Recovery reads "As of Tue: …". Counts are marked "As of Tue". A rest day or an in-progress workout is never carried over. |
| Summary from before this week | Week count shows "–" and **NOT UPDATED THIS WEEK**, never a false "0 of 4". |
| Lock Screen, any earlier day | **Not updated today** / **Out of date**, or "– update" in the circle. No numbers at all, since there's no room to date them. |
| Large, a past week the summary doesn't fully cover | "–", never a count that may be low. |
| 7+ days old | **OUT OF DATE**. No suggestion and no recovery. The last workout stays, since it's still a fact. |

## Daily protein

The bottom row shows today's protein: "96 of 150 g", a bar, and "64% · 54 g to go" (or "Target reached · 112%").

**Where the numbers come from.** Nothing is recalculated for the widget. Forge sends the Food screen's own values,
built with the same functions: `WT.nut.dayTotals` over today's local calendar day (entries carry a `YYYY-MM-DD` day),
`WT.nut.targets().p` for the target (the one set on Food and in Settings; Forge itself defaults it to 150 g), and
`WT.nut.rp` for whole grams. Rough estimates and your corrections are already in each entry's values, so they count
exactly as on Food. The summary carries `protein: { day, g, n, target, left, pct, reached, close }`, where `n` is the
number of entries.

**Rounding.** The grams are Food's whole grams (`WT.nut.rp`), and "reached" is Food's rule, decided on the exact total.
The other two numbers are worked out from the grams shown, so the row always adds up: grams to go is the target minus
the grams shown (96 + 54 = 150), and the percentage is the grams shown over the target, rounded down and held at 99%
until the target is reached, so "100%" always means reached. One case can't add up: within half a gram of the target
(149.5 to 149.9 g of 150), Food already rounds the total to 150 g but the target isn't reached. The widget then shows
**150 of 150 g · Under 1 g to go**, with the bar almost full, never "99% · 0 g to go". Food's own screen is unchanged.

| Situation | What it shows |
|---|---|
| Sent today, food logged | **96 of 150 g**, bar, **64% · 54 g to go**. "Reached" means at or above 100% of the target, as on Food (not the 90% band used by trends and achievements). The percentage stays at 99% until the target is actually reached. |
| Less than half a gram short | **150 of 150 g**, bar almost full, **Under 1 g to go**. |
| Above target | **Target reached · 112%**, bar full. |
| Sent today, nothing logged | **Nothing logged today**, an empty track. Never "0 g" or "0%". Food logged with no protein in it is a real 0 g. |
| Sent on an earlier day (after midnight) | **Not updated today**. Yesterday's grams are never shown. |
| No target in the summary | Grams only, **No target set**, no bar or percentage. |
| Summary from the first version, without protein | **Update from Forge to show protein**. The workout part works as before. |

**What makes it out of date.** Adding, editing (amount or protein), deleting or copying food into today, moving an
entry into or out of today, and changing the protein target. Food on other days doesn't, since the widget only shows
today. Renaming an entry or changing its meal doesn't change protein, so it doesn't either. Only today's entries go into
the check, not the date: after midnight Forge says "out of date" only if the day before had food logged. The widget
itself shows "Not updated today" either way.

**The bar.** Two plain stacks: a track the width of the widget's content and a fill proportional to the percentage (at
least as wide as it is tall, so a small amount still shows; full at 100% and above). Its width comes from a table of
medium-widget sizes for the phone's screen size; a phone missing from the table gets the nearest smaller size, and on an
iPad-sized screen it is capped at 273 pt so it never runs past the edge. Scriptable's `addProgress` isn't used: its docs
don't show how a linear bar is sized, while stacks behave the same in every Scriptable version and exactly as in the
preview. The device check list below covers how it looks.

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
8. The protein bar spans the full width and isn't clipped (its width comes from a table of medium-widget sizes per
   screen size; a phone missing from the table gets the nearest smaller size; on iPad it's capped at 273 pt). A long
   last-workout title is shortened at a word ("Last: Custom: Chest… · Fri") so the day stays visible.
9. Small and large: nothing is cut off at the bottom, and the six week columns line up.
10. Lock Screen: the ring shows with its number centred, text is readable on your wallpaper, and Parameter `protein`
    switches the circular and inline ones.

## Stages

1. Summary in Forge (`js/widget.js`) and tests. ✔
2. Medium widget, preview page, view-model tests. ✔
3. Forge UI: Settings, Home row. ✔
4. Daily protein in the medium widget, Food's out-of-date row. ✔
5. Small and large layouts, Lock Screen widgets. ✔
6. Next: tap behaviour based on the device checks.
