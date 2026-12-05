# Apple Watch biometrics in Forge — research (Phase One)

Scope: import Apple Watch Series 3 **resting heart rate**, **daily active energy** and, where reliably
available, **workout duration / active energy / average heart rate** into Forge — informational only.
Nothing here may change workout generation, loads, sets, reps or intensity.

Every claim below is tagged:
**[doc]** verified from a published source (linked) or from this repository's code ·
**[assumed]** reasoned from documented behaviour but not confirmed ·
**[device]** needs a test on the iPhone / Watch.

---

## 0. Decision first: security assessment and proposal

### Is the existing gist suitable for heart-rate and activity data? **No — not without explicit consent.**

What the current pipeline does with data (README → *Privacy and the GitHub token*, `tools/shortcut/build.js`, `js/health.js` → `B.sync`):

| Property | Fact | Source |
|---|---|---|
| Visibility | The shortcut creates the gist with `POST /gists` and omits `public`, so it is a **secret** gist. GitHub: *"Secret gists aren't private. If you send the URL of a secret gist to a friend, they'll be able to see it."* GitHub's 2025 changelog: *"there is no such thing as a private GitHub gist … all gists can be viewed by anyone with the URL."* | [doc] [GitHub Docs — Creating gists](https://docs.github.com/en/get-started/writing-on-github/editing-and-sharing-content-with-gists/creating-gists), [GitHub changelog 2025-11-25](https://github.blog/changelog/2025-11-25-secrets-in-unlisted-github-gists-are-now-reported-to-secret-scanning-partners/), [GitHub bug bounty scope](https://bounty.github.com/targets/gist.html) |
| Access model | A **bearer URL**: the 32-hex id is the only secret. Forge reads it anonymously (`credentials: 'omit'`) — by design, so Forge never holds a token. Anyone holding the link (backups contain it; it sits on the clipboard after setup; it can leak through browser history, screenshots, chat) can read it. | [doc] `js/health.js` `B.sync`, README |
| Retention | GitHub keeps **every revision** of a gist; overwriting does not erase older uploads. The first run uploads the **full** Health history. | [doc] README; gist revisions are a GitHub feature |
| Encryption | Shortcuts has no general-purpose encryption action (hash, Base64, PDF password only), so the payload cannot be encrypted for Forge to decrypt without a third-party scripting app. | [assumed] from the documented action set, as the README already states; not re-checked on iOS 18 |

Body weight is already sensitive, and the user accepted that trade-off for RENPHO data. A continuous
history of resting heart rate, daily activity and workout heart rate is a materially more sensitive
health profile (it can reveal illness, sleep, pregnancy, medication effects, daily routine). Adding it to a
link-readable, permanently-versioned file would extend the earlier consent to a new category of data
without asking. Under the user's rule (*"If the existing Gist is public or otherwise unsuitable for private
biometric data, STOP and propose a secure alternative before implementing the import"*): **the gist is
unsuitable, so the existing shortcut is NOT changed to upload biometrics.** The signed
`shortcuts/Forge-Health-Sync.shortcut` and its unsigned source are untouched.

### Proposed alternatives

| Option | How | Data leaves the phone? | Automatic? | Verdict |
|---|---|---|---|---|
| **A. Clipboard-only "Forge Biometrics" shortcut + Forge *Paste*** | A second, separate shortcut with **no network actions** reads Resting Heart Rate and Active Energy, copies a text payload; in Forge: Progress → Body → *Paste measurements* | **No.** Clipboard only (iOS Universal Clipboard may sync it to the user's own Apple devices while it's on the clipboard) | No — one tap in Shortcuts, one paste in Forge (weekly is plenty for trends) | **Recommended; implemented** |
| B. Shortcut saves a file to iCloud Drive / Files; Forge imports the file | *Save File* action; Forge would need a file picker | Into the user's own iCloud (Apple, encrypted at rest; Advanced Data Protection makes it end-to-end) | No | Workable later; Forge has no file import for health yet — not built |
| C. **Opt-in** upload of biometrics to the gist (or a second, separate secret gist) | Only after the user explicitly agrees, with the caveats: link-readable, every revision kept forever unless the gist is deleted | Yes, to GitHub, link-readable | Yes | **Not built.** Forge's importer *will* read biometric lines if the user puts them in their gist themselves (see §4), but nothing in this repo puts them there |
| D. Private repository file read with a fine-grained token | Contents API on a private repo | Yes, to GitHub, access-controlled | Yes | **Rejected:** Forge would have to store a token and send `Authorization` — this breaks the project rule that Forge never holds a GitHub credential (and the tests that enforce it). Anonymous reads of a private repo are impossible [doc: GitHub REST — private resources require authentication] |
| E. Client-side encryption (AES-GCM in Forge, key in Shortcut) | — | Ciphertext only | Yes | **Not possible with stock Shortcuts** [assumed, see table above]; would need a third-party scripting app |
| F. `#health=` link into Forge | Shortcut opens a URL | No | — | **Doesn't work for the installed app:** links from Shortcuts open Safari, whose storage is separate from the home-screen PWA [doc: README *Why it works this way*] |

If the user later explicitly asks for automatic upload, option C is a small change (a separate gist,
a separate link field in Forge, an explicit consent sheet). That decision is the user's, not ours.

---

## 1. The existing pipeline (inspected)

### What the shortcut reads [doc: `tools/shortcut/build.js`]
- One **Find Health Samples** (`is.workflow.actions.filter.health.quantity`) per type — Weight, Body Fat
  Percentage, Body Mass Index, Lean Body Mass. One type per action is device-proven (a multi-type filter fell
  back to Steps); the type must be an encoded `WFStringSubstitutableState`.
- Sorted *Latest First*; full history on first run, newest 20 per type after that (`WFContentItemLimitNumber`).
- Per sample it reads the properties `Type`, `Value`, `Unit`, `Start Date` (ISO 8601 with time), `Source`.

### Payload [doc: `build.js`, `js/health.js` `B.parse`]
```
forge-health|2|<sent at ISO>|count=<n>|latest=<newest start date>
Type|Value|Unit|Start date (ISO 8601)|Source
```
Fields may be separated by `|`, `;` or tab. A `Type|Value Unit|Date|Source` 4-field form and JSON
(`{samples:[{type,value,unit,date,source}]}`) are also accepted.

### How Forge parses and stores [doc: `js/health.js`]
- `B.TYPES` = weight, fat, lean, bmi, muscle, waist; aliases include HealthKit identifiers.
- `addRow`: **unknown type → rejected and counted** (`reason: Unknown measurement “…”`); unreadable value/unit,
  missing/unreadable date, future date (>1 h), out-of-range value → rejected and counted. Nothing is guessed.
- `B.merge`: same type, timestamps within 90 s and value within tolerance → duplicate. Two readings on a day
  are both kept and averaged per day. Original timestamps preserved.
- `B.importText`: records received / added / duplicates / rejected (+3 sample reasons), per-type counts, the v2
  header's `count`/`latest`, and a **gap** flag (oldest incoming reading more than 36 h after the newest stored).
- `B.sync`: anonymous GET of `api.github.com/gists/<id>`, picks the `forge-health*` file, **fingerprint**
  (djb2 hash + length) skips unchanged payloads; statuses `synced / unchanged / empty / error`; a 12-entry
  **sync log** without values, links or tokens; **diagnostics** in four stages.

### Compatibility of extra lines — would biometric lines break anything?
- **Currently deployed Forge reading a payload with extra biometric lines** [doc: code path]: each such line is
  rejected as *Unknown measurement* and counted; body lines import normally. Cosmetic effects only: the toast /
  status line says "N skipped" and Diagnostics lists the reasons. If a payload held **only** biometric lines,
  old Forge reports *Connected — wrong kind of samples received*. Nothing is corrupted.
- **Older shortcut against new Forge**: unchanged — it sends only the four body types, which parse exactly as before.
- A `forge-bio|…` header line in old Forge is not recognised as a header; it is one more skipped line.
- New Forge recognises the biometric types, so they are no longer "unknown" — they go to their own store and
  their own counters; the body result fields (`received`, `added`, `rejected`, …) count **body lines only**, so
  body behaviour and diagnostics are unchanged (tests in `tests/biometrics.test.js`).

## 2. What Shortcuts can export from Apple Health

| Data | Shortcuts | Status |
|---|---|---|
| Resting Heart Rate | A quantity type in Find Health Samples; each sample has Value (count/min), Unit, Start/End Date, Source | Type list: [assumed] (it is a standard HealthKit quantity type, `HKQuantityTypeIdentifierRestingHeartRate`, and Shortcuts exposes HealthKit quantity types); exact Unit string ("count/min" vs "bpm") **[device]** — Forge accepts both |
| Active Energy | Quantity type; raw samples are very numerous (the Watch writes many per hour) | [doc] [Find Health Samples — Matthew Cassinelli](https://matthewcassinelli.com/actions/find-health-samples/): the action has **Group By** (Minute … Year); grouped by Day it returns one total per day. Plist key names for Group By (`WFHKSampleFilteringGroupBy`, `WFHKSampleFilteringFillMissing`) **[assumed]** — **[device]** |
| Heart Rate | Quantity type; thousands of samples per day with workouts | Feasible to read, but too many samples to export usefully; not used by the shortcut |
| Workouts | **Not reliably available as a Find Health Samples type.** Community reports say *Workout* isn't a selectable type in the stock action and third-party apps (Toolbox Pro, Health Auto Export) are used instead | [doc, weak] [MPU forum thread](https://talk.macpowerusers.com/t/struggling-to-extract-workout-data-from-watch-via-shortcuts/39152); some newer guides claim otherwise — **[device]**: check whether *Workouts* appears in the Type list on the user's iOS |
| Workout average heart rate | Not a workout property: HealthKit stores heart rate as separate samples associated with the workout; the workout summary holds duration and total energy | [doc] [HKWorkout — Apple](https://developer.apple.com/documentation/healthkit/hkworkout). In Shortcuts it would have to be computed from Heart Rate samples between start and end — one Find per workout, slow and fragile → **not attempted in the shortcut** |

Consequences for the design:
- The shortcut exports **Resting Heart Rate** (one sample per day, cheap) and **Active Energy grouped by day**.
- **Workouts are not in the shortcut.** Forge still accepts `Workout` lines (duration, end, kcal, avg HR, kind)
  by paste from any source (e.g. a workout export app, or a hand-added Find step if the user's iOS offers
  *Workouts*), and it can compute a workout's average heart rate from `HeartRate` lines in the same paste.
- Robustness against the unverified Group By key: each active-energy line carries its **end date**. Forge
  treats a line as a daily total only when it spans ≥ 20 h (or is date-only / typed `ActiveEnergyDay`);
  otherwise it is a raw sample and same-day raw samples are summed. If iOS ignored Group By, the result is a
  partial (under-counted) day, never an inflated one, and a later correct import replaces it (max rule).

## 3. Apple Watch Series 3

| Fact | Status |
|---|---|
| Highest supported watchOS: **watchOS 8** (Series 3 was dropped by watchOS 9) | [doc] Apple's watchOS 9 compatibility list (Series 4 and later) |
| **Resting heart rate** and walking average introduced in **watchOS 4** for Series 1 and later (Series 3 launched with it); computed by correlating background HR readings with accelerometer data when enough background readings exist — **one value per day, sometimes missing** | [doc] [Monitor your heart rate with Apple Watch](https://support.apple.com/en-ie/HT204666), [TechCrunch, Sept 2017](https://techcrunch.com/2017/09/12/apples-watch-3-rolls-out-heart-health-and-smart-fitness-features) |
| Background heart rate is sampled **periodically, at intervals that vary with activity** (not continuous); continuous during a Workout session | [doc] Apple Support (above); exact interval **[assumed]** (commonly a few minutes) |
| **Active energy**: written by the Watch throughout the day (and by the iPhone's motion data) | [doc] standard Activity ring data |
| Workouts recorded with the Workout app store duration, active energy, and associated heart-rate samples | [doc] [HKWorkout](https://developer.apple.com/documentation/healthkit/hkworkout) |
| Not available on Series 3: blood oxygen, ECG, HRV-based features beyond basic SDNN, temperature — none are used here | [doc] |
| Implication: RHR has **gaps** (watch not worn overnight / not enough background data). Forge never interpolates; trends need enough days. | design |

## 4. Gist path decision
If a gist payload happens to contain biometric lines (the user put them there), the new Forge **imports
them** into the separate biometric store — the user chose to put them there, and refusing would only confuse
diagnostics. Nothing shipped in this repository writes biometrics to the gist, and the in-app copy says so.

## 5. Biometric payload format (implemented — see README → *Heart & activity*)
```
forge-bio|1|<generated ISO>|count=<n>
RestingHeartRate|58|count/min|2026-12-04T06:10:00-05:00|Apple Watch
ActiveEnergy|512.4|kcal|2026-12-04T00:00:00-05:00|Apple Watch|end=2026-12-05T00:00:00-05:00
ActiveEnergyDay|512.4|kcal|2026-12-04|Apple Watch
Workout|45.5|min|2026-12-04T17:30:00-05:00|Apple Watch|end=2026-12-04T18:15:30-05:00|kcal=310|avgHr=128|kind=Traditional Strength Training
HeartRate|112|count/min|2026-12-04T17:40:00-05:00|Apple Watch
```
Separators `|`, `;` or tab (so extra fields are `key=value` parts). Type names are case/space-insensitive
("Resting Heart Rate", HealthKit identifiers). Units: count/min, bpm, beats/min, count/s; kcal, Cal, kJ, J;
min, s, h or `h:mm:ss`. Decimal commas accepted. `HeartRate` lines are never stored — only used to compute
the average of a `Workout` in the same paste that has no `avgHr` (≥ 3 samples inside the workout).
JSON is also accepted: `{ "samples": [ {type, value, unit, date, end, source} ], "workouts": [ {start, end, durationMin, kcal, avgHr, kind, source} ] }`.

## 6. What needs the iPhone / Watch
The full device checklist, including RENPHO and touch checks, is in [PHYSICAL_DEVICE_TESTS.md](PHYSICAL_DEVICE_TESTS.md).

1. Find Health Samples offers *Resting Heart Rate* and *Active Energy*; the Unit strings it returns.
2. Group By Day is read from the generated keys (else set it by hand in the editor); a grouped item's Start/End dates.
3. Whether *Workouts* is offered as a type on the user's iOS version.
4. The unsigned *Forge Biometrics* file must be signed (Mac or signing service) before iOS will import it —
   or build it by hand from the steps in the README (≈ 15 actions).
5. Clipboard size: ~400 RHR + 120 energy lines ≈ 40 KB — fine for the clipboard [assumed].
