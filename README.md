# Forge

A free, private, offline-first workout app. It generates workouts from your goals, equipment and recent training, tracks every set, and recommends progressive overload from your logged numbers. A lightweight food diary keeps an approximate count of your daily protein.

- **No accounts, no servers, no paid APIs.** Your data lives in your browser's local storage.
- **Works offline** once it has loaded. YouTube videos are the only thing that needs a connection.
- **Installable on iPhone** as a home-screen app (a PWA).
- **No build step.** It is plain HTML, CSS and JavaScript. The charts and icons are written from scratch, so there are no external libraries or CDNs.

## Design

A quiet, precise interface in the spirit of Apple, Linear and Things: generous whitespace, one typeface, one accent, and very few containers.

**Look**
- **Type:** [Inter](https://rsms.me/inter/), bundled in `fonts/` (OFL), with optical sizes so large titles use the tighter Display cut. Every weight, rep, timer and stat uses tabular figures.
- **Color:** a soft neutral background, near-black text and a single pine-green accent, used only for the primary action and completion. Heavy and burnout appear as small rust and amber dots; nothing else is colored. A dark theme is in Settings.

**Navigation**
- **Desktop:** a quiet sidebar with Home, Generate, Train, Exercises, History, Progress, Food and Settings.
- **Phone:** a 6-tab bar (Home, Generate, Train, History, Progress, Food). Exercises and Settings sit in the top bar.

**Screens**
- **Home:** one focal "Generate workout" panel, a 7-day strip, a small "Protein today" card (can be turned off), the three most recent workouts, and a three-number summary of the last 30 days.
- **Generate:**
  - Type chips plus two options (exercise count and duration); everything else sits under *More options*.
  - The plan is a single list. Each row shows the name, muscle, sets × reps, the suggested weight from your history and a subtle intensity marker, with video, swap and more buttons.
- **Train:**
  - Navigation hides and the screen focuses on the current exercise.
  - Completed sets show as a short checklist.
  - A large editor has −/+ weight and rep controls. Weight steps to the next dumbbell you own; values are pre-filled from your last session.
  - One "Complete set" tap logs the set and starts the rest timer. Supersets alternate automatically.
- **Progress:** one chart at a time (Strength, Frequency, Volume or Body tabs), then personal records and weekly sets per muscle group. Body shows the current body-composition trend, what it means for training, and the charts and averages behind it.

## Features

| Area | What it does |
| --- | --- |
| **Generator** | 13 workout types (Full Body, Push, Pull, Legs, Chest, Back, Shoulders, Arms, Biceps, Triceps, Core, Cardio, Custom multi-muscle). Settings for exercise count (or fit to time), duration, equipment, supersets, priority muscles and muscles to avoid. Each exercise has Swap, Lock and Remove buttons. Regenerate keeps locked exercises, "Re-roll intensities" keeps the exercises and re-draws their intensities, and you can add exercises by hand. |
| **Randomized intensity** | There are four classes: **heavy** (5–8), **regular** (8–12), **burnout** (12–20+) and **standard** (the exercise's own recommendation, with no label). Each exercise is drawn *independently* from configurable odds (default 22 / 30 / 16 / 32). The odds are weighted by suitability: heavy leans toward compound lifts early in the session; burnout leans toward isolation work late in the session and never goes on spinal-loading lifts. An exercise can never get a class it isn't eligible for. There is no fixed formula, so 0 heavy, 3 heavy, all-regular and 2 + 2 are all possible. The only safety rails are a cap of half the session for heavy and a third for burnout; no minimums are forced. Tap any intensity label to change it. Settings can switch to fixed counts instead. |
| **Selection logic** | Slot templates per workout type (for example, full body = squat + chest press + back pull + hips + arms + core). Exercises are scored on goal emphasis (lower chest, arm size, obliques), priority muscles, favorites, weekly volume shortfall per muscle, fatigue from the last 48 hours, overlap within the workout, recency and difficulty. Heavy work goes to compound lifts, burnouts go to finishers, and supersets pair non-competing muscles. |
| **Active workout** | A set table with *previous*, weight, reps and ✓ columns. Blank fields fall back to last time's numbers. Supports per-set weights, adding/removing sets, skipping, replacing, reordering, notes and an effort rating. A rest timer starts on its own (with sound and vibration) and is superset-aware. |
| **Progressive overload** | Uses your recorded sets (double progression). For example, 30 lb × 10, 10, 9 gives "Maintain 30 lb — aim for 10, 10, 10". All sets at the top of the range → add weight (+5 lb upper-body dumbbell or +2.5 if you have micro-plates, +5–10 lb lower body, snapped to dumbbells you own). Within range → add reps. Missed reps once → hold; missed twice → drop about 10%. Long layoffs restart conservatively. Bodyweight lifts get more reps, added load or a harder variation. **Weights only change when you tap Apply.** Every recommendation explains why. |
| **Library** | 185 exercises, each with muscles, equipment, category, movement pattern, difficulty, sets, reps, rest, intensity class and a video link. Search, filters, favorites, exclusions, custom exercises and editing are supported. |
| **History** | Permanent log with every set. Open any workout, repeat it, use it as a template, edit notes or delete it. |
| **Progress** | Workouts, per-week average, sets and volume; a workouts-per-week chart; a consistency heatmap; per-exercise charts (est. 1RM, top weight, volume, reps); PRs; weekly volume per muscle group against targets. Everything is calculated from logged data only. |
| **Food & protein** | Type what you ate in plain words ("2 chicken breasts, a protein shake and 2 hot dogs"); each item is recognized and its protein estimated, with a live breakdown before you log. Edit name, amount and protein; delete entries; browse and edit any past day. Favorites and recent foods log with one tap, and your own saved foods are recognized when typed. A flexible daily target (default 150 g, ±10% counts as on target), friendly guidance, and 7/30-day trends that leave unlogged days out of averages. Calories, carbs and fat are optional secondary estimates. |
| **Body composition** | RENPHO measurements arrive from Apple Health automatically (see below). Progress → Body shows weight, body-fat %, lean mass, BMI and calculated fat mass, with 7-day averages, daily-dot + rolling-average charts, one-axis comparisons (weight vs fat mass, weight vs lean, body fat vs strength), weekly and monthly averages, and recent readings. Each value is labelled *Measured*, *Scale estimate* or *Calculated*. |
| **Adaptive training** | Sustained 4-week body trends plus your strength trend steer the existing generator: conditioning finishers, volume, heavy-set odds, load holds and muscle-group balance. Every workout has a *Why this workout* panel with the data behind each change and a one-tap override. |
| **Data** | Export a JSON backup (workouts **and** food log), then import it to merge or fully restore. Erase all data. Storage is persisted between sessions. |

### Your profile (pre-loaded, editable in Settings)
- **Goals:** lean out; lower-chest emphasis; bigger arms; obliques. Priority muscles are chest, biceps, triceps, abs and obliques.
- **Schedule:** 3 strength sessions + 2 runs per week. Full body preferred. Supersets on, burnouts on.
- **Equipment:** dumbbells 5–60 lb, bench, cable machine, lat pulldown, seated row, medicine ball, bodyweight and a pull-up bar. The pull-up bar is included because you want to keep improving pull-ups; untick it if you don't have one. There is no EZ bar and no cable ankle strap.
- **Restrictions:** no conventional deadlifts, no Romanian deadlifts (including DB and single-leg), no reverse-grip dumbbell pressing.
- **Favorites:** Sissy Squat and Pull-Up. The generator prefers them.

### Exercise demonstrations
168 of the 185 built-in exercises (91%) show a demonstration in the plan, the active workout, the library, exercise details and when swapping. Each one was matched to its exercise by hand and checked visually. Exercises without an exact match show a placeholder. The demonstrations come from four licensed sources, each bundled under `media/` with its license text and attribution:

| Source | License | Exercises |
|---|---|---|
| [Everkinetic](https://github.com/everkinetic/data) (Greg Priday & contributors) | CC BY-SA 4.0 | 75 |
| [Workout Guide](https://github.com/bryllim/workout-guide) (Bryl Lim, partly adapted from Everkinetic) | CC BY-SA 4.0 | 62 |
| [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations) (AI-generated, each frame reviewed) | CC0 1.0 | 22 |
| [RepDB free dataset](https://github.com/RepDB/exercise-dataset) (AI-generated, each frame reviewed) | RepDB Free Tier License: in-app use with attribution; not for reuse outside Forge | 9 |

Exercise data by [RepDB](https://repdb.co).

Single-pose references are labelled "Still image". Attribution appears under every large demonstration and in Settings → About. Frames load lazily, play only while on screen, and are cached by the service worker so they work offline. See `media/README.md` for the sources, the sources that were rejected and why, and the exercises that still have no match.

### About the videos
No video IDs are hard-coded, because they can't be checked offline and they break over time. Each exercise opens a **YouTube search** for that exercise's form tutorial. If you find a video you like, paste its link into the exercise (Library → exercise → paste link, or Edit). After that it **plays embedded** inside the app.

## Food & protein tracker

Built for speed, not precision: no weighing, no grams, no calorie targets. Every number is an estimate.

**How recognition works** (`js/nutrition.js`, fully local and deterministic — no AI service, no network):
1. The text is normalized: fractions (`½`, `1 1/2`), number words (`two`, `half a`, `a couple of`, `a dozen`), `x2`, `6-inch` / `footlong`.
2. It is split into items on commas, new lines, `and`, `with`, `plus`… except inside names that contain them (*rice and beans*, *mac and cheese*, *PB&J*, your own saved foods).
3. Each item is matched against **your saved foods first**, then the bundled table in `js/foods.js` (≈115 foods, ≈460 aliases), by whole words, ignoring plurals; the longest match wins.
4. The quantity, serving word (`scoop`, `cup`, `bowl`, `handful`, `serving`, `shake`, `package`, `slice`, `can`, `oz`/`g`/`lb`…) and size word (`small`, `large`) set the amount. Each food defines what its servings mean (a scoop of Greek yogurt ≈ ¾ of a single cup; a bowl of protein pasta ≈ 1½ servings).
5. Leftover words are kept honestly: a brand with no product data is named but uses the typical estimate for that kind of food ("Ball Park recognized · typical hot dog estimate, not label data"); an unknown flavor keeps the item an **Estimate**.
6. If nothing matches, the item is **never logged with a made-up value**: you pick a suggestion (typo-tolerant), look the product up, or type your own protein.

Protein shows as whole grams, calories to the nearest 5–10; there are no decimals on screen.

### Branded products

Specific products are matched **before** generic foods, from two places: your library (*My foods*) and the bundled `js/products.js`. Each bundled product stores brand, product, flavor, serving size, protein, calories/carbs/fat when published (blank otherwise, never guessed), category, source URL and the date it was checked.

**Three confidence levels**, shown as a tag on every item:
- **Verified**: protein and serving were read from the manufacturer's own product page.
- **Confirmed by you**: you entered it from the label, confirmed a looked-up result, or corrected a value.
- **Estimate**: a generic value, a retailer-listed label not confirmed with the manufacturer, or a flavor we have no data for.

**Bundled products** (checked 2026-11-02):

| Product | Protein / serving | Status · source |
|---|---|---|
| Pioneer Pastures A2 Protein Shake (Vanilla, Chocolate, Strawberries & Cream) | 30 g / bottle | Verified · pioneerpastures.com |
| Premier Protein Shake (all listed flavors) | 30 g / bottle | Verified · premierprotein.com |
| fairlife Core Power (26 g) | 26 g / 14 fl oz | Verified · fairlife.com |
| fairlife Core Power Elite (42 g) | 42 g / 14 fl oz | Verified · fairlife.com |
| fairlife Nutrition Plan | 30 g / 11.5 fl oz | Verified · fairlife.com |
| Oikos Triple Zero (Vanilla, 5.3 oz cup) | 15 g | Verified · oikos.com |
| Oikos Pro yogurt (5.3 oz cup) | 20 g | Verified · oikos.com |
| Quest Protein Bar, Chocolate Chip Cookie Dough | 21 g / 60 g bar | Verified · questnutrition.com |
| Jif Creamy Peanut Butter | 7 g / 2 tbsp | Verified · jif.com |
| Barilla Protein+ pasta (US) | 17 g / 3.5 oz dry | Verified · barilla.com |
| Kraft Singles American | 4 g / 21 g slice | Verified · kraftheinz.com |
| Oscar Mayer Classic Beef Franks | 5 g / link | Verified · oscarmayer.com |
| Oscar Mayer Classic Wieners | 5 g / link | Verified · oscarmayer.com |
| Kodiak Power Cakes, Buttermilk | 15 g / serving | Verified · kodiakcakes.com |
| Chobani Complete yogurt cup (Vanilla) | 15 g | Estimate · retailer label listing |
| Chobani Complete yogurt drink (Vanilla) | 20 g / 10 fl oz | Estimate · retailer label listing |
| fairlife 2% ultra-filtered milk | ≈13 g / cup | Estimate · fairlife says "up to 13 g" |

**Matching and uncertainty.** A product is picked automatically only when nothing typed contradicts it and it's singled out within its brand: "Oikos Triple Zero", "core power elite", "2 Oscar Mayer beef hot dogs". Otherwise the entry asks, listing each candidate's brand, flavor, serving and protein, plus a generic estimate and "a different product":
- "Fairlife protein shake" (Core Power, Core Power Elite or Nutrition Plan?), "Oikos", "Kraft cheese", "Oscar Mayer hot dogs".
- A flavor the data doesn't list ("Quest cookies and cream", "Pioneer Pastures Snickerdoodle") is never assumed. You can use a listed product's values as a labelled estimate, or add it from the label.
- Generic words never land on a brand: "milk", "greek yogurt", "beef hot dog" and "protein pasta" stay generic estimates.

**Amounts** follow the label serving. Bottles, bars, cups and links multiply directly ("2 shakes" = 2 bottles). Weights use the label grams. Tablespoons and teaspoons are converted from the serving weight (a 150 g Triple Zero cup ≈ 10 tbsp) and marked "≈".

**Adding and correcting products.** *My foods → Find product* searches your library and bundled products (works offline). *Search online* optionally queries [Open Food Facts](https://world.openfoodfacts.org), a free, keyless community database of package labels. A result is shown for checking before saving. *Enter from label* takes values straight from the package. Correcting a logged product's values updates it in the library.

**Personal library.** Branded products are saved to *My foods* automatically when logged, with their source and status. When you resolve an ambiguous entry, the words you typed become shorthand, so "Oscar Mayer hot dogs" or "Snickerdoodle shake" resolve directly next time. You can star favorites (one-tap buttons), edit values, add shorthand names and delete products. *Recent* shows the last distinct foods you logged.

**Storage.** The food log lives in the same local store as workouts (`wt.data.v1`, data version 5) under `nutrition: { entries, foods }`, keyed by local date. Version 4 → 5 only adds fields (product brand / flavor / aliases / status / source, and each entry's confidence); workout data is untouched. Export includes the log and the library with aliases. *Replace* restores them exactly. *Merge* adds missing entries and products by id without duplicates.

## Apple Health sync (RENPHO)

> **Status: not yet verified on a real iPhone.** Forge's side (parsing, de-duplication, incremental sync, error handling, diagnostics, foreground refresh) is covered by automated tests with a mocked gist. The Apple Shortcut below has **not** been built or run on a device, and the full RENPHO → Apple Health → Shortcut → gist → Forge chain has not been tested end to end. Treat the integration as unverified until the [validation checklist](#real-iphone-validation-checklist) passes.

### Why it works this way
A web app — including a home-screen PWA — **cannot read Apple Health**. HealthKit is only available to native apps. The options were:

| Approach | Cost | Verdict |
|---|---|---|
| Native iOS companion app (Swift + HealthKit) | Needs a Mac + Xcode; a free Apple ID signs apps for **7 days only**, so it must be reinstalled weekly, or $99/year | Rejected: not free, and the native app still can't write into the PWA's storage — it would need a relay anyway |
| Capacitor wrapper around Forge | Same signing cost + an npm build, and the wrapped app gets **separate storage** from the PWA you use today | Rejected: replaces the PWA instead of extending it |
| **Apple Shortcuts → secret GitHub gist → Forge** | Free. Shortcuts is built into iOS and can read Health samples; Forge already lives on GitHub | **Chosen** |

Two iOS facts shape the design: links opened from Shortcuts open **Safari**, whose storage is separate from the home-screen app, so the shortcut can't just "open Forge with the data"; and true background HealthKit notifications (`HKObserverQuery`) need a native app. A Shortcuts *automation* on "RENPHO is closed" is the practical substitute.

**Daily flow:** open RENPHO → step on the scale → wait for the reading to appear in RENPHO (it writes to Apple Health while open) → leave RENPHO (the automation uploads) → open Forge (it imports and the dashboard and recommendations update).

### What is imported
Only what Apple Health actually holds: **Weight**, **Body Fat Percentage**, **Lean Body Mass**, **BMI** (and Waist Circumference if present). RENPHO's skeletal muscle, visceral fat, body water, bone mass and BMR stay in the RENPHO app because Apple Health has no data types for them — Forge says so rather than estimating them. Fat mass (weight × body-fat %) and, when the scale sends no lean mass, lean mass are shown as **Calculated**.

### Privacy and the GitHub token
- **Forge never sees the token.** It only needs the gist's *link* and reads it with an anonymous, credential-free request. There is no token, `Authorization` header or GitHub write code anywhere in Forge. If you paste something that looks like a token (`ghp_…`, `github_pat_…`, `?token=`, `user:pass@`) into Forge's sync field, it is refused and not stored. Tests check that backups contain no token or auth header.
- **The token lives only in the Shortcut** (on your iPhone, and in iCloud if Shortcuts sync is on). Give it the single permission *Gists: Read and write* so a leak can't touch your repositories. **Don't share the shortcut** — a shared copy includes the token.
- **A secret gist is unlisted, not private.** Anyone who has the link can read your measurements. Forge's backups contain the gist link (not the token), so treat backup files as private too.
- **GitHub keeps every upload in the gist's revision history.** Overwriting the file does not erase older versions. To remove the history, delete the gist and create a new one (then paste the new link into Forge — your data in Forge is unaffected).
- **Minimise what is uploaded:** the routine shortcut sends only the last ~60 samples (about two weeks). Do the one-time **full-history import by paste** (clipboard) rather than through the gist, so your full history never sits on GitHub.
- **No-cloud alternative:** skip the gist entirely and use the shortcut's *Copy to Clipboard* ending plus Forge's *Paste measurements*. One tap instead of automatic.

**Is client-side encryption practical? Not with Shortcuts alone.** Encrypting in the shortcut and decrypting in Forge (Web Crypto AES-GCM) would be easy on Forge's side, but Apple Shortcuts has no general-purpose encryption action — it can hash, Base64-encode and password-protect a PDF, none of which Forge can reasonably decrypt. Doing it would need a third-party scripting app on the iPhone, which adds a dependency this project avoids. Obfuscation such as Base64 is not encryption and is not offered as a privacy measure. If you need confidentiality, use the paste route above. (This assessment is from Shortcuts' documented action set; it hasn't been re-checked on the latest iOS.)

### One-time setup (on iPhone)
1. **Gist.** At gist.github.com create a **secret** gist with one file named `forge-health.json` (content: `{}`). Copy its link.
2. **Token.** GitHub → Settings → Developer settings → Fine-grained tokens → generate one with only *Account permissions → Gists: Read and write*. **Fine-grained tokens expire** — choose the longest expiry offered and set a reminder to renew it; when it expires uploads stop and Forge's diagnostics show *No upload for over 3 days*.
3. **Shortcut "Forge Health Sync"** (Shortcuts app → +):
   1. *Find Health Samples* where **Any** of: Type is Weight · Type is Body Fat Percentage · Type is Body Mass Index · Type is Lean Body Mass. Sort by Start Date, **Latest First**, **Limit 60**.
      *If your iOS version doesn't offer "Any", use four Find actions (one per type, Limit 15 each) and Add each result to one variable.*
   2. *Count* (Health Samples) → set variable **Found**.
   3. *If* Found **is** 0 → *Show Notification* "Forge: no Health samples found — check Health access for Shortcuts, and that the iPhone is unlocked" → *Stop This Shortcut* → *End If*. (This keeps an empty run from overwriting the last good upload.)
   4. *Get First Item* from Health Samples → *Get Details* → Start Date → set variable **Latest** (Date Format ISO 8601, include time).
   5. *Optional — skip uploads when nothing is new:* *Get File* `Shortcuts/forge-last.txt` (Error If Not Found **off**) → *If* File **is** Latest → *Stop This Shortcut* → *End If*.
   6. *Repeat with Each* item in Health Samples → *Text*:
      `[Repeat Item → Type]|[Repeat Item → Value]|[Repeat Item → Unit]|[Repeat Item → Start Date]|[Repeat Item → Source]`
      (Start Date → Date Format **ISO 8601**, Include ISO 8601 Time **on**) → *End Repeat* → *Combine Text* (Repeat Results) with **New Lines**.
   7. *Text*: `forge-health|2|[Current Date, ISO 8601]|count=[Found]|latest=[Latest]`, a new line, then the Combined Text. (Version 2 adds the count and latest date that Forge's diagnostics show.)
   8. *Get Contents of URL*: `https://api.github.com/gists/<your gist id>`, Method **PATCH**, Headers `Authorization: Bearer <token>` and `Accept: application/vnd.github+json`, Request Body **JSON**: `files` (Dictionary) → `forge-health.json` (Dictionary) → `content` (Text) = the Text from step 7.
   9. *Get Dictionary Value* `updated_at` from the result → *If* it **does not have any value** → *Show Notification* "Forge upload failed: [Contents of URL]" (shows GitHub's error, e.g. an expired token) → *Otherwise* → *Save File* Latest to `Shortcuts/forge-last.txt`, **Overwrite** on → *End If*. Shortcuts does not treat HTTP errors as failures by itself, so this step is what makes a failed upload visible.
   The first run asks for Health access — allow all four types.
4. **History (once, by paste).** Duplicate the shortcut, remove the Limit, replace steps 5 and 8–9 with *Copy to Clipboard*, run it, then Forge → Progress → Body → *Paste measurements*.
5. **Automation.** Shortcuts → Automation → + → *App* → RENPHO → **Is Closed** → **Run Immediately** (on older iOS: turn off *Ask Before Running*) and turn off *Notify When Run* → Forge Health Sync.
6. **Backstop (recommended).** Add a second automation: *Time of Day* (e.g. 9:00 PM) → Run Immediately → Forge Health Sync. It catches weigh-ins the first trigger missed; with step 5 of the shortcut it uploads only when something is new.
7. **Forge.** Progress → Body → *Connect*, paste the gist **link** (not the token).

### Review of the trigger and permissions
- **"RENPHO → Is Closed"** fires when you leave RENPHO (switching apps or going to the Home Screen), which is right after a weigh-in — the right moment. Known gaps, each covered: if you leave RENPHO **before** it has written the reading to Health, that run uploads nothing new; RENPHO writes it the next time it's open, and the next close or the evening backstop uploads it. If the phone **locks** with RENPHO open, the close trigger may not fire until later; the backstop covers that. It also fires when you open RENPHO without weighing in — step 5 makes those runs no-ops.
- **Health permissions:** iOS never tells an app that *read* access was denied — Find Health Samples just returns nothing. So denial looks identical to "no data". Step 3 turns that into a visible notification; Forge's diagnostics also show *Samples found 0* if a run uploads anyway. **Health data is unavailable while the iPhone is locked**, which is why the time-of-day backstop may occasionally find nothing; step 3 stops it from overwriting good data.
- **Latest measurements:** sorting Latest First with a limit always includes the newest samples. Limit 60 covers about two weeks of four types (more if you weigh in twice a day). If uploads stop for longer than that, Forge flags a **possible gap** (the oldest reading in the upload is newer than the newest one it already had) and asks you to run the history paste once.
- **Rate limits:** Forge reads the gist anonymously. GitHub allows 60 such requests per hour per network address, so Forge checks at most once a minute (on open, return to foreground and reconnect). If the limit is hit, Forge shows when it resets and keeps your data.

### How Forge syncs
- Checks the gist **when Forge launches and every time it returns to the foreground** (iOS reports this through `visibilitychange`; `pageshow` and `focus` are also handled), and when the network comes back — at most once a minute. An unchanged payload is skipped by fingerprint; new samples are merged; nothing is re-imported.
- **Duplicates:** same type, timestamps within 90 s, same value → one reading. Two different weigh-ins on the same day are both kept and averaged for that day. Original timestamps are preserved.
- **Fallbacks:** *Sync now*, *Paste measurements*, or a `#health=<payload>` link when using Forge in Safari. Accepted formats: the line format above (`|`, `;` or tab separated) or JSON `{ "samples": [{ "type", "value", "unit", "date", "source" }] }`.
- Implausible values, unknown types, unreadable or future dates are skipped and counted — never guessed.

### Diagnostics
Progress → Body → **Diagnostics** (also Settings → Body composition → Sync diagnostics) shows each stage separately, with a specific error where one failed:

| Stage | What it shows | Typical errors |
|---|---|---|
| 1 · Apple Health (read by the Shortcut) | Newest sample the shortcut found, how many, by type | 0 samples (permission off or phone locked); shortcut still on header v1 |
| 2 · Shortcut → gist upload | When GitHub last updated the gist; when the shortcut ran | No upload for over 3 days (automation not running, token expired) |
| 3 · Forge reads the gist | Last check, last successful check | Network/content blocker, gist not found, rate limit with reset time, unreadable response |
| 4 · Forge import | When new data was last imported and how many measurements; last payload's read / new / duplicate / skipped counts with reasons; what's stored | Possible gap in readings; unreadable lines |

A list of the last 12 checks is kept for troubleshooting. None of this includes measurement values, the gist link or any token.

### Real-iPhone validation checklist
Run these on the iPhone with Forge installed from the deployed site (home-screen app), and keep Forge's Diagnostics open to compare. The integration should only be called working once every step passes.

1. **Permissions:** run the shortcut manually once → iOS asks for Health access → allow all four. Diagnostics stage 1 shows *Samples found* > 0 and the right newest date.
2. **Denied permission:** turn Shortcuts' Health access off (Settings → Health → Data Access & Devices → Shortcuts), run it → you get the "no Health samples" notification and the gist is unchanged. Turn access back on.
3. **Weigh-in, RENPHO open:** weigh in, wait for the reading in RENPHO, confirm it appears in Apple Health → Body Measurements with the right time.
4. **Trigger:** leave RENPHO → within seconds the gist's *updated* time changes (stage 2 after the next Forge check).
5. **Import on launch:** force-quit Forge, open it → toast *Imported N new measurement(s)*; the reading's weight and time match Apple Health exactly (check lb/kg and body fat %).
6. **Import on return to foreground:** with Forge open in the background, weigh in again, leave RENPHO, switch back to Forge (no relaunch) → the new reading imports.
7. **No duplicates:** re-run the shortcut manually and reopen Forge → *0 new*, counts unchanged.
8. **Two readings in one day** → both listed in Recent readings; the day's chart point is their average.
9. **Left RENPHO too early:** step on the scale and leave RENPHO immediately → note whether the reading reaches Health; confirm it arrives after the next RENPHO open/close or the backstop.
10. **Locked phone backstop:** let the time-of-day automation fire while locked → no overwrite of good data.
11. **Failure visibility:** temporarily put a wrong token in the shortcut → the upload-failed notification appears; Forge stage 2 eventually warns. Restore the token.
12. **Offline:** airplane mode, open Forge → no crash, last data shown, offline message; reconnect → it syncs.
13. **History paste:** run the history copy → paste → the count matches Apple Health's sample count for those types.

### How body data changes your training
`js/body.js` computes sustained trends (robust Theil–Sen slope over 4 weeks; needs ≥ 6 weigh-in days spanning ≥ 2 weeks; the change must beat both a minimum meaningful amount and the day-to-day noise, and the latest half of the window must agree) and compares them with your strength trend (each lift's last 3 weeks vs the 5 weeks before, ±3 % = stable; like-for-like only — plain sets of ≤ 12 reps, burnout and drop/build-up sets excluded, because Forge's randomized intensities would otherwise look like strength changes).

| Pattern | What Forge does |
|---|---|
| Weight ↓ and lean estimate ↓, strength holding | Treated as likely BIA variability; resistance-first, no extra cardio, no changes |
| Weight ↓ and lean estimate ↓, strength falling or unknown | Muscle-retention mode: resistance-first, slightly higher heavy-set odds, no added cardio; recovery adjustments if strength is falling |
| Weight stable, body fat ↓ | Recognised as recomposition — not a plateau; no changes |
| Body fat ↓, strength stable/up | "Current approach appears effective"; no changes |
| Weight ↑ and body fat ↑ | A short, standard-intensity conditioning finisher in full-body and leg sessions (replaces a slot; never adds workouts), capped so runs + finishers in 7 days never exceed your planned runs + 1; none while fatigued; flags low consistency |
| Strength declining across lifts, or repeated missed rep targets — **with** regular recent training | ~15 % less volume, fewer heavy/burnout sets, load increases held on lifts that aren't themselves improving (the original suggestion is shown). Misses right after a load increase don't count. |
| Strength dipping after missed sessions | Called out as missed training, not fatigue — no volume cut |
| A muscle group lagging the others on 2-week volume (relative to the median group, so training less often overall changes nothing) | Its optional slots rank higher within the workout type's template (push stays push; Custom and single-muscle workouts are untouched) |
| Not enough data | Says so; no body-based adjustments |

Adjustments only reshape what the existing generator already does — templates, equipment, restrictions, favorites, swaps, locks, supersets and intensity settings all still apply. Turn adaptation off in Settings → Body composition, or per workout with *Generate without adjustments*. Not medical advice.

## Run locally

```bash
python3 -m http.server 8000     # or: npx serve .
# open http://localhost:8000
```
You can also double-click `index.html`. Everything except offline caching and install works from `file://`.

## Deploy for free (needed for iPhone install + offline)

PWAs need HTTPS. The simplest free host is **GitHub Pages**:

1. Push this repository to GitHub. It is already at `sdrucker6637/workoutsite`.
2. Go to **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, pick your branch (e.g. `main`) and the `/ (root)` folder, then **Save**.
3. After about a minute the site is live at `https://sdrucker6637.github.io/workoutsite/`.
4. On your iPhone, open that URL in **Safari** → **Share** → **Add to Home Screen**.

Netlify Drop (drag the folder onto app.netlify.com/drop) and Cloudflare Pages also work and are free.

**Updating:** after changing files, bump `VERSION` in `sw.js` so installed copies fetch the new version.

> Data is stored per browser and per origin. The home-screen app and the Safari tab keep **separate** storage on iOS. Use Settings → Export / Import to move data between them, and export a backup now and then.

## Tests

```bash
node tests/engine.test.js                          # generator, intensity statistics over 3,200 workouts, progression, PRs, import/export (≈37k assertions)
node tests/nutrition.test.js                        # food parser, brands, ambiguity, library, estimates, trends, migration, backup
node tests/body.test.js                             # Health parsing, dedupe, incremental + failed sync (mocked), averages, trends, every scenario,
                                                    #   generator/progression changes, 6-week closed-loop balance / conditioning / volume checks
node tests/run-browser.js                           # every browser suite over real HTTP (serves the repo itself on :8765; needs Playwright):
                                                    #   e2e (incl. offline from the service-worker cache), features (demonstrations, image
                                                    #   loading + offline media cache), settypes, food, body-ui (sync on launch and on return
                                                    #   to the foreground, diagnostics, token refusal, Why-this-workout, override)
node tests/run-browser.js body-ui                   # a single browser suite
```
The browser suites need HTTP — under `file://` the service worker, offline and image-loading checks can't run.
The end-to-end test generates every workout type, swaps exercises, logs a full session, refreshes mid-workout, saves, and checks that the next session shows previous weights and an increase recommendation that is only applied on approval. It also checks the v1 → v2 data upgrade, intensity variety across repeated generations through the UI, the intensity picker, PR detection, the charts, export → wipe → import, persistence after refresh, the theme toggle and offline loading.

## Project layout

```
index.html            app shell
css/app.css           design system (dark/light), responsive layout
js/exercises.js       exercise database (185)
js/core.js            taxonomy, default profile, storage, import/export
js/engine.js          history queries, progression, generator, stats
js/charts.js          SVG line/bar charts + rings
js/ui.js              shell, router, sheets, toasts, rest timer
js/views-train.js     Home, Generate, Train (active workout)
js/views-data.js      Exercises, History, Progress, Settings
js/foods.js           bundled generic food reference (typical values per serving)
js/products.js        branded products with sources, serving sizes and status
js/nutrition.js       food parser, food-log store, trends, guidance
js/views-food.js      Food screen, review/edit sheets, My foods
js/body.js            Apple Health import/sync, body trends, strength correlation, adaptive plan
js/views-body.js      Progress → Body, sync UI, Why-this-workout panel, Home card
fonts/                Inter (OFL) + license
sw.js, manifest.webmanifest, icons/   PWA
```
