# Overall Progress (Fitness Intelligence): shared contract

These are the lead engineer's decisions, and every implementation agent must follow them. If one of them looks wrong, report it in your completion report. Do not invent a competing structure.

## Principles

- The analysis is **deterministic and explainable**. Every conclusion can be reproduced from the recorded data, and nothing is sent anywhere. There is no LLM involved and no network call.
- Missing data is never treated as zero:
  - A day with no food entries is *not logged*. It does not count as 0 kcal.
  - A day with no session is *no logged session*. It is never called a *missed* workout.
- Confidence is one of `sufficient`, `limited`, `insufficient` or `unavailable`:
  - `unavailable`: this kind of data has never been recorded.
  - `insufficient`: data exists, but it is below the minimum needed to judge.
  - A category at either of these two levels makes no claims and produces no actions. Its `status` is `'unknown'`.
- **Biometrics (resting HR, active energy) are informational only** (see ENHANCEMENT_CONTRACT.md):
  - They may appear as evidence.
  - They can never be the only cause of an action.
  - They never change generated workouts.
- **Intel never changes generated workouts.** It reads data and writes only `WT.db.intel`.
- There is no new goal system. The goal comes from the existing free-text goal lines in `profile.goals` (see **Goal** below), and the UI says which line it came from.

## Files and owners (one owner per file)

| File | Owner | Contents |
|---|---|---|
| `js/intel-training.js` (new) | Agent 3 (Training) | `WT.intel.gatherTraining(now)` and `WT.intel.assessTraining(snapTraining, ctx)` |
| `js/intel.js` (new) | Agent 2 (Fitness intelligence) | `WT.intel.assess(snap, prev)`: the weight, body and nutrition categories, cross-category rules, actions, headline, horizons, and the `WT.intel.reconcile` logic |
| `js/intel-data.js` (new) | Agent 1 (Data) | `WT.intel.goalFromProfile`, `WT.intel.gather(now)`, signatures, `WT.intel.current(opts)` (caching and persistence), plus the import-merge and reset hooks |
| `js/core.js` | Agent 1 | Only `intel` handling in `fresh()`/`migrate` (normalize), and the merge import of `intel` |
| `js/views-overall.js` (new), `css/app.css`, `js/views-train.js` | Agent 4 (UX) | `WT.overallHomeCard()`, `.ov-*` styles, insertion below `${hero}`, and dropping `.ins-mini` when the panel renders |
| `tests/intel.test.js`, `tests/intel-ui.test.js` (new) | Agent 5 (QA) | Scenario tests (node) and browser tests |
| `index.html`, `sw.js`, `tests/offline.test.js`, `tests/run-browser.js`, `README.md`, this file | Lead | Integration |

Script load order is set in `index.html` by the lead. The new scripts go **after `js/biometrics.js` and before `js/media.js`**, in this order: `intel-training.js`, `intel.js`, `intel-data.js`. Then `views-overall.js` goes after `views-health.js`. Every file starts with `globalThis.WT = globalThis.WT || {}; WT.intel = WT.intel || {};` (the repo convention: no `window` in node tests), so the files can define their parts in any order.

Do not edit any file you don't own. If you need something in another file, put it in your report.

## Goal

`WT.intel.goalFromProfile(profile)` (Agent 1) returns:
`{ mode, secondary:[modes], source:'goals'|'none', line:string|null }`

- `mode` is one of `'fat-loss'|'muscle-gain'|'strength'|'maintain'|'general'`.
- Goal lines are checked in order, and the first line that matches decides `mode`. Later distinct matches go into `secondary`. The keywords are case-insensitive whole words:
  - fat-loss: `fat`, `lean(er)`, `cut`, `lose`, `weight loss`, `shred`, `definition`, `defined`
  - muscle-gain: `build`, `muscle`, `size`, `bigger`, `mass`, `gain`, `bulk`, `hypertrophy`
  - strength: `strength`, `stronger`, `strong`, `1rm`, `powerlifting`
  - maintain: `maintain`, `maintenance`
- When nothing matches, the result is `'general'` with `line: null`, and the source is `'none'` if there are no lines at all.
- A fat-loss primary with a muscle-gain secondary is **recomposition-tolerant**: stable weight with fat or waist going down counts as on track.

## Snapshot (`WT.intel.gather(now)` → plain JSON; only gather reads `WT.db`)

```js
{
  v: 1, now: 'ISO', day: 'YYYY-MM-DD',
  goal: { mode, secondary, source, line },
  unit: 'lb'|'kg',                       // display unit for mass (profile.unit); every body value below is canonical kg / % / cm
  targets: { p: 150, cal: null|number },
  plan: { strengthPerWeek: 3, runsPerWeek: 2, prioritize: ['chest', …] },
  nutrition: {
    days: [{ date, p, cal, n, missing }], // LOGGED days only (n>0), last 56 days, TODAY EXCLUDED, oldest first
    today: { p, cal, n },                  // may be n:0
    everLogged: bool,
  },
  body: {
    weight: [{ k:'YYYY-MM-DD', v }], fat: [...], lean: [...], waist: [...],   // B.daily over the last 120 days (lean includes the derived series when no direct lean exists)
    leanDerived: bool,
    trends:   { weight, fat, lean, waist },  // B.trend(type, {now}) 28-day window (lean: direct series, or derived via a local Theil–Sen when needed)
    trends56: { weight, fat, lean, waist },  // B.trend(type, {now, window: 56})
    scenario: 'recomp'|'fat-loss-strong'|… | null,  // WT.bodyInsights({now}).scenario
    latestKg: number|null, ever: { weight: bool, fat: bool, lean: bool, waist: bool },
  },
  training: <Agent 3: gatherTraining(now) output>,
  bio: { rhr: { avg7, baseline, diff, n7 } | null },
  sig: { goal, nutrition, body, training, bio },   // short stable strings; equal ⇒ the inputs for that category are unchanged
}
```

A snapshot must be JSON-serializable: no `Date` objects. Tests build snapshots by hand, so `assess` must not call any `WT.*` data function. It may use pure helpers such as `WT.round`.

### `training` (Agent 3 defines the exact shape and documents it at the top of `js/intel-training.js`)

At minimum it holds:

- **Session list:** the last 90 days, `[{ d, kind:'strength'|'run'|'cardio', sets, planned, skippedEx }]`.
- **Frequency:** sessions per tracked week against the plan, prorated for new users.
- **Muscle balance:** six groups over 28 days, with primary credit 1 and secondary 0.5, compared against `weeklyTarget × 4`; also the `trainingBalance(28)` shares.
- **Completion:** done sets vs `meta.plannedSets`.
- **Strength:** a `B.strength`-equivalent with per-lift detail (≥2 sessions in each window; carries and timed exercises excluded).
- **Recovery signals:** streak and streak limit, volume spike, `hardShare`, `missed14`/`entries14`, recovering muscles, longest rest gap.

## Assessment result (`WT.intel.assess(snap, prev)` → JSON)

```js
{
  v: 1, algo: 1, at: snap.now, day: snap.day,
  goal: snap.goal,
  headline: { text, tone: 'positive'|'neutral'|'attention' },   // ≤ 60 chars, specific
  summary: string,                                               // one or two plain sentences, with numbers
  categories: {                                                  // ids are fixed:
    weight, body, nutrition, balance, strength, recovery         //   Category (below)
  },
  trajectory: { status, text },            // overall trajectory (expanded view)
  alignment:  { status, text },            // goal alignment (expanded view)
  findings: [{ id, rule, severity:1|2|3, confidence, text, evidence:[string] }],  // cross-category
  actions:  [{ id, text, why, evidence:[string], category, score, since:'YYYY-MM-DD', act?:string }],  // ≤ 3, sorted by score
  horizons: { daily: [string], weekly: [string], monthly: [string] },  // short, plain notes per horizon
  missing: [string],                       // what would raise confidence, deduplicated
  sig: snap.sig,
  changed: [categoryIds],                  // categories whose sig differs from prev.sig
  resolved: [actionIds],                   // actions in prev that no longer fire with enough confidence
}
```

### Category

```js
{ id, label, status:'positive'|'on-track'|'neutral'|'attention'|'unknown',
  confidence:'sufficient'|'limited'|'insufficient'|'unavailable',
  text,                     // one specific sentence ('' when unknown)
  metrics: { … },           // numbers or null
  evidence: [string],       // e.g. "14 weigh-ins over 26 days"
  need: string|null,        // what data would raise the confidence
  since: 'YYYY-MM-DD',      // first day this status was reached (carried over from prev while it holds)
  stale: bool }             // true when no new data arrived and the prior conclusion is kept
```

`WT.intel.assessTraining(snap.training, { goal, plan, now, day })` (Agent 3) returns `{ balance, strength, recovery, facts }`. The first three are Category objects. `facts` is fixed as follows, and Agent 2 uses nothing else from it:

```js
facts: {
  hasTraining: bool,             // any completed session in the last 90 days
  strengthSessions28: number,
  perWeek: number|null,          // strength sessions per tracked week (prorated for new users)
  consistent: bool|null,         // perWeek ≥ plan − max(0.25, 0.2 × plan) with ≥ 3 tracked weeks (complete days only until today has a session); null = can't tell
  strengthDir: 'up'|'down'|'stable'|null,   // null = insufficient comparable lifts
  strengthLifts: number,         // comparable lifts behind strengthDir
  trainedEnough: bool,           // enough recent training for a decline to mean anything: strength21 ≥ max(2, floor(0.75 × plan × 3))
  neglected: [groupId],          // only when the balance data gate passes; otherwise []
  recoverySignals: number,       // count of recovery strain signals that fired (RHR excluded)
  rhrElevated: bool,             // informational; never the only cause of an action
  lastSessionDay: 'YYYY-MM-DD'|null,
  newSessionToday: bool,
}
```

The category ids are fixed as `balance`, `strength` and `recovery`, each with the full Category shape. Agent 3 also returns `recommendations: [{ id, text, why, evidence, score }]` with training-only action candidates (ids `focus-<group>`, `recovery-week`, `consistency`, `upper-lower`, `push-pull`). Agent 2 merges these candidates into the action ranking.

### Actions

- `id` is a stable key such as `protein-consistency`, `ease-deficit`, `recovery-week`, `focus-legs`, `log-food`, `log-weight` or `consistency`. The same id from several rules is **one** action with merged evidence.
- `act` is optional. It names an existing Home `data-act` (`homeFood`, `logWeight`, `quickGen`) for the UI to offer as a link.
- An action keeps the `since` it had in `prev` while it continues to fire.
- An action that stops firing because the evidence now says otherwise (with sufficient or limited confidence) is dropped and listed in `resolved`.
- If a category becomes insufficient, the prior action is *not* resolved: it is kept with `stale` evidence, unless it is more than 14 days old.

### Horizons

- **daily**: today only. Examples: the protein gap so far today when food was logged, a weigh-in recorded today, or "a new session is logged". No trend claims.
- **weekly**: the last 7 complete days compared with the prior 7. Covers protein adherence on logged days, sessions vs plan, and sets.
- **monthly**: 28-day trends and the 28-day vs prior 28-day comparison. The cross-category rules and strategic conclusions live here.

## Persistence (`WT.db.intel`, Agent 1)

```js
WT.db.intel = {
  v: 1,
  last: <assessment result> | null,              // the most recent meaningful assessment (full result)
  lastSig: <sig> | null,
  assessedAt: 'ISO' | null,                      // when inputs last changed (meaningful assessment)
  history: [{ day, at, tone, st:{weight:'on-track',…}, actions:['protein-consistency',…] }],  // ≤ 1 per day, cap 180
}
```

`WT.intel.current({ now, force })`:

1. Gathers the snapshot.
2. If `snap.sig` and the day match `lastSig` and the stored `last.day`, it returns the stored `last` with no compute and no save.
3. If only the day changed (no new data), it re-assesses for the date-dependent horizons. It keeps `assessedAt` and does not add a history entry unless the statuses or actions changed.
4. If the signatures differ, it assesses with `prev = last`, stores the result, sets `assessedAt = now`, upserts today's history entry and calls `WT.save()`.

On top of this it keeps an in-memory cache keyed by `sig + day`. It must never call `WT.save()` during a render when nothing changed.

- No `DATA_VERSION` bump. `migrate` normalizes `intel`; when it is missing, `{v:1,last:null,lastSig:null,assessedAt:null,history:[]}` is used.
- On a merge import, the `intel` histories are unioned by `day`, and this device's entry wins. `last` and `lastSig` are cleared so that the next render re-assesses.
- `resetAll` and a fresh database start empty.

## Visual layer (`js/views-overall.js`)

The panel is drawn from the assessment result **and** the snapshot it was computed from:

- `WT.intel.snapshot({ now })` (`js/intel-data.js`) returns the snapshot for the current inputs and day. It reuses the one `current()` just gathered, or gathers once and keeps it in memory. It never assesses and never saves. The snapshot is not persisted, so `WT.db.intel` does not grow.
- `WT.overallViz(snap, r)` is pure. It turns the snapshot into chart-ready numbers in display units: daily weight, body-fat and lean series for the last 56 days, with the 28-day trend segment only when that trend is `up` or `down`; protein for the last 7 complete days (`hit` / `under` / `partial` / `none`) and today so far; weekly strength buckets, each marked tracked or untracked; muscle groups; recovery data; and resting HR. It returns `null` when the snapshot's day differs from the result's.
- `WT.overallRender(r, opts, viz)` is pure. Without `viz` it still renders every tile and metric card from `r` alone, but draws no charts.
- Charts follow the trend rules' minimum of 6 days across at least 14. Below that, a progress bar toward the minimum is shown instead. Unlogged days are drawn as *not logged*, and weeks before the first session as untracked; neither is ever drawn as 0. Estimates are drawn hollow and labelled *Estimate* (manual entries can be mixed in, so the panel doesn't say *scale*); a calculated lean series is dashed. Recovery keeps *From your training logs* apart from *Imported resting HR*: a sample's source is free text from the paste and is not shown as a device. The protein target and band come from `r.categories.nutrition.metrics` (`target`, `bandLo`), which come from `WT.nut.targets()` and `WT.nut.band()`, so every protein figure uses the same numbers as the assessment and the Food screen.
