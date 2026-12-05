# Four-agent enhancement — shared contract

Lead-engineer decisions every agent must follow. If you need to change anything here, stop and
report it in your completion report instead of inventing a competing structure.

## Vocabulary

| Concept | Where it lives | Values |
|---|---|---|
| **Exercise** | `item.exId` | unchanged |
| **Variation** (a different version of the same exercise: knee push-up, half range…) | `item.variation` (existing, `ex.mods`) | unchanged — NOT a technique |
| **Set type** | `item.intensity` (existing) | `heavy` `regular` `burnout` `standard` `drop` `buildup` — unchanged. Missing/unknown in history ⇒ treated as **`legacy`** (never invented) |
| **Technique** (execution method that coexists with a set type) | `item.technique` (NEW, optional) | `null`/absent = none, or `{ id, params }` |
| **Per-set technique override** | `set.tech` (NEW, optional) | `{ id, params }` when a single set differs from the item; `{ id: 'none' }` = this set done without the item's technique |
| **Mini-sets** (rest-pause segments / mechanical-drop segments) | `set.mini` (NEW, optional, plain sets only) | `[{ r, w?, label?, done? }]` performed after the main `w × r` with short rest |

Staged sets (`set.stages`, `set.type ∈ WT.STAGED` = drop / buildup) are **unchanged**. A drop set is
still the `drop` set type; the technique picker may offer "Drop set", but choosing it sets
`item.intensity = 'drop'` — there is no `technique.id === 'drop'`.

**Mini-sets are never deleted by a technique change.** They count (volume, total reps) and show only while the set's effective technique uses mini-sets (`WT.minisActive(item, set)`); otherwise they stay stored and return when such a technique is chosen again. Editing the technique of a completed session moves its stored `totals.volume` by that exercise's difference and recomputes only that exercise's `prs` (`WT.refreshEditedSession`); no other session changes.

### Technique ids and params (registry: `js/techniques.js`, owned by Agent 2)

| id | name | params (all optional, numbers in seconds unless stated) |
|---|---|---|
| `slow-neg` | Slow negatives | `{ ecc: 4 }` eccentric seconds |
| `pause` | Pause reps | `{ pause: 2, at: 'bottom' \| 'mid' \| 'top' }` |
| `tempo` | Tempo reps | `{ tempo: '3-1-1-0' }` (ecc-pause-con-pause) |
| `partial` | Partial reps | `{ rom: 'lengthened' \| 'shortened' \| 'half' \| 'top' \| 'bottom' }` |
| `rest-pause` | Rest-pause | `{ mini: 2, rest: 15 }` → logged in `set.mini` (same weight) |
| `mech-drop` | Mechanical drop set | `{ seq: ['Incline', 'Flat', 'Decline'] }` → logged in `set.mini` with `label` |

Helpers (exist from the start as a stub in `js/techniques.js`; Agent 2 extends, never renames):
- `WT.TECH` — registry object keyed by id.
- `WT.techOf(item, set)` → effective `{id, params}` or `null` (set override wins; `{id:'none'}` ⇒ null).
- `WT.techSig(t)` → stable string for comparisons (`''` when none). Two sets are the same execution iff sigs are equal.
- `WT.techLabel(t)` → short human label ("Slow negatives · 4 s").
- `WT.setTypeOf(item)` → `item.intensity` if known else `'legacy'`.

## History & comparison (Agent 1 owns)

`WT.exerciseHistory()` entries gain (additively): `setType` (from `WT.setTypeOf`), `technique` (item-level,
or null), and each flat set gains `tech` (effective sig-able technique or null) and `mini` when present.
Agent 1 adds `WT.compareKey(entry|set)` and `WT.comparability(a, b)` → `'direct' | 'contextual' | 'flag'`
(heavy↔heavy direct; heavy↔regular contextual; same type but different technique/tempo ⇒ flag; legacy ⇒
contextual). No code may call a lower weight a regression unless comparability is `direct`.

## Workout description (Agent 3 owns)

`js/describe.js` exposes `WT.describeWorkout(workout)` → `{ purpose, selection, focus }` (short strings,
deterministic). Reads `workout.type`, `workout.exercises[*]` (`exId`, `intensity`, `technique`, `superset`,
`sets`, `repMin`, `repMax`, `slot`). It must not change any workout or progression data.

## Biometrics (Agent 4 owns)

New store `WT.db.health.bio` (separate from body-composition `health.samples`):
`{ rhr: [{t, v, src}], daily: [{d, activeKcal, src}], workouts: [{start, end, durMin, kcal?, avgHr?, kind?, src}] }`.
`js/biometrics.js` exposes `WT.bio` with at least `WT.bio.context()` → `null` or
`{ rhr: { latest, baseline, trend: 'up'|'down'|'flat'|null, n }, activity: {...} }` — informational only.
Nothing in workout generation, loads, sets, reps or intensity may read it. Agent 3 may read
`WT.bio && WT.bio.context && WT.bio.context()` for one optional informational sentence, guarded.

## Files and ownership

| File | Owner | Others |
|---|---|---|
| `js/techniques.js` (new) | Agent 2 | Agent 1 reads helpers |
| `js/engine.js` lines 1–640 (history, PRs, recommend) | Agent 1 | — |
| `js/engine.js` generation (`intensityWeights`…`assignIntensities`, `prescribe`, `sessionItem`, `newSet`, `workoutFromSession`) | Agent 2 (minimal, call into techniques.js) | — |
| `js/views-train.js` `defaults` / `histCtx` / `stageDefaults` / "Last …" labels | Agent 1 | — |
| `js/views-train.js` technique picker / set logging UI / plan row tags | Agent 2 | — |
| `js/views-train.js` generate-view description block | Agent 3 (one small block near `plan-why`) | — |
| `js/views-progress.js`, `js/analytics.js` (PRs, charts, strength metrics) | Agent 1 | Agent 4 may add a biometrics card in Progress → Body only |
| `js/views-data.js` history detail | Agent 2 (technique display) | Agent 1 (comparison labels) — keep edits small |
| `js/core.js` `migrate` / normalisation | Agent 2 (technique/mini sanitising, additive) | Agent 4 (`normalizeHealth` → `bio`) |
| `js/describe.js` (new) | Agent 3 | — |
| `js/health.js`, `js/views-health.js`, `js/biometrics.js` (new), `tools/shortcut/*`, health README sections | Agent 4 | — |
| `index.html`, `sw.js` | Lead (already wired) | nobody |
| `css/app.css` | append-only, in a section headed with your agent name | — |

Data rules: **no `DATA_VERSION` bump**, all changes additive, old data loads byte-identical
(tests check `history` stays identical after upgrade). Never write invented set types into old history.
