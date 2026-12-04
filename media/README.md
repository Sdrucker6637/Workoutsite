# Exercise demonstrations: sources and licensing

Forge shows a short looping demonstration for an exercise only when an openly licensed illustration shows **that exact movement**, with the same equipment and body position. Every other exercise shows a neutral placeholder. The mapping lives in `js/media.js`, and each source folder holds its own license text and attribution.

| Folder | Source | Creator | License | Exercises | Format |
|---|---|---|---|---|---|
| `everkinetic/` | [Everkinetic open data](https://github.com/everkinetic/data) | Greg Priday & contributors | CC BY-SA 4.0 | 74 | SVG, start/end pair |
| `workout-guide/` | [Workout Guide](https://github.com/bryllim/workout-guide) (npm `@bryllim/workout-guide` 1.0.0) | Bryl Lim (some frames adapted from Everkinetic) | CC BY-SA 4.0 | 77 (+1 variation) | WebP, 3 frames |
| `open-exercise-illustrations/` | [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations) | Hitman Repo, **AI-generated** | CC0 1.0 | 40 | WebP, 1–3 frames |
| `repdb/` | [RepDB free dataset](https://github.com/RepDB/exercise-dataset) | RepDB (Sergei Argutin), **AI-generated** | RepDB Free Tier License (in-app use with attribution; **not an open license**) | 20 (+1 variation) | WebP, start/peak pair or single pose |

**Coverage: 211 of 245 built-in exercises**, plus two variations (knee push-up, straight-leg floor dip). User-created exercises always show the placeholder. Single-pose references, such as running, the hollow hold and the planche lean, are labelled "Still image" in the app rather than presented as motion.

### Library audit (December 2026)

The full catalogs of Open Exercise Illustrations (`exercises.json`, 415 exercises) and the RepDB free tier (`exercises.json`, 708 exercises) could now be read from `raw.githubusercontent.com`, so every exercise without a demonstration was compared against both, and against Everkinetic and the Workout Guide package again. Every candidate frame was viewed at full size next to the exercise's cue, equipment and body position.

- **New exercise:** Decline Barbell Bench Press (`bb-decline-press`), shown with Everkinetic 0051 *Bench Press: Barbell (Decline)*, so flat, incline and decline barbell presses each have their own drawing.
- **25 exercises gained a demonstration** (15 from Open Exercise Illustrations, 10 from RepDB), and the floor dip's straight-leg variation got its own.
- **4 existing mappings were corrected:**

| Forge exercise | Was | Problem | Now |
|---|---|---|---|
| Sissy Squat | Everkinetic 0158 *Weighted Sissy Squat with Weight Plate* | Heels down, holding a rack and a plate: a supported deep squat, not a sissy squat (on the toes, knees forward, leaning back) | OEI `sissy-squat` |
| Crunch | Everkinetic 0291 *Crunches* | Calves resting on a bench; Forge's crunch is feet flat on the floor | OEI `crunches` |
| Single-Leg Calf Raise | Workout Guide `single-leg-calf-raise` | On a raised stand; Forge's cue is on the floor, holding something for balance | RepDB `single-leg-calf-raise` |
| Lat Pulldown | Workout Guide `wide-grip-lat-pulldown` | Shared with Wide-Grip Lat Pulldown, a different grip | OEI `lat-pulldown` |

The only drawings still shared by two exercises show the same movement: the one-arm dumbbell row (One-Arm Dumbbell Row and Kroc Row, its high-rep form) and running (Outdoor Run and Run Intervals). `tests/library.test.js` fails if any other drawing is shared or a rejected drawing comes back.

**Exercise data by [RepDB](https://repdb.co)**: this credit is required by RepDB's free tier and also appears under every RepDB image and in Settings → About. The RepDB files are licensed for in-app use only. Unlike the other folders, they are not available for reuse; see `repdb/README.md`.

The CC BY-SA 4.0 sources require attribution, a link to the license, a note of the changes made, and that adaptations be shared under the same license. Forge meets these requirements as follows:

- A credit line with the creator and a license link appears under every large demonstration: in the viewer, the exercise detail and the active workout.
- All sources are listed in Settings → About.
- Each folder's README lists the changes made.
- The adapted files in this folder remain under CC BY-SA 4.0.

## Sources evaluated and rejected

| Source | Why it was not used |
|---|---|
| ExerciseGymGifsDB (JahelCuadrado) | Its README says the GIFs were collected from the internet and that the author holds no rights to them. |
| free-exercise-db / wrkout exercises.json | The images have no stated creator or license. |
| wger (wger-project, wger.de API) and the overachiever.eu knowledge graph | **Not evaluated.** wger's images and videos are served only from wger.de and are not in its GitHub repositories. wger.de and overachiever.eu are blocked by this build environment's network policy, so no record, license or media file could be inspected. They could be reconsidered if the hosts are allowed. |
| free-exercise-db (yuhonas) | The Unlicense comes from the person who restructured the data. The photographs come from wrkout/exercises.json, which names no photographer or source. Its titles match a commercial exercise site's catalog, and the same maintainer sells a commercial dataset. Ownership is unclear, so the photos were not used. |
| Flow Exercise Dataset (ozansozuozgit) | The artwork claims CC0, but it was generated with OpenAI Image Gen. For every relevant candidate (single-arm decline cable press, medicine-ball push-up, incline Y-raise, overhead cable curl, close-grip dumbbell press, medicine-ball Russian twist), the prompts were not kept and no references were recorded. The catalog maps one-to-one onto a dataset whose images belong to Gym visual. The documentation itself says provenance is not verified, so it was not used. |
| hasaneyldrm/exercises-dataset | Its notice says the media are © Gym visual and may be redistributed only with the owner's permission. The repository grants no rights to them. |
| rubyosborne/sol-exercise-assets | A mirror of wger images without per-image license or author records. |
| RepDB npm package (`@repdb/exercises`) | Evaluated earlier against open-license criteria and not used. The canonical free tier in `RepDB/exercise-dataset` was later accepted under its own in-app license; see `repdb/`. |
| fithero / dziku exercise packages | Metadata only, with no images. |
| wger.de, Wikimedia Commons | Not reachable from the build environment. Per-image licenses vary and could not be verified one by one. |

## Candidates rejected on accuracy

These images came from accepted sources but did not match the Forge exercise closely enough:

| Forge exercise | Candidate | Problem |
|---|---|---|
| Low-to-High Cable Fly | Workout Guide drawing | Drawn on an incline bench; an OEI image was used instead. |
| Neutral-Grip Pull-Up | WG and OEI | The grip cannot be verified from the image. |
| Lat Pulldown | WG `lat-pulldown` | The figure is malformed. The WG wide-grip pulldown was used instead. |
| Chest-Supported Row | WG | It shows a T-bar machine; an OEI dumbbell-on-incline image was used instead. |
| Arnold Press | WG | Standing, with no rotation; an OEI seated image was used instead. |
| Dumbbell Front Squat | — | Only barbell front squats were available. |
| Seated Lateral Raise | — | Only standing versions were available. |
| Incline Y-Raise | — | Only floor or prone Y-raises were available. |
| Medicine-Ball Front Raise | — | Only plate front raises were available. |
| Wide-Grip Cable Row | — | Only close-grip rows were available. |
| Towel Curl | — | The only candidate was a stretch. |
| Calf raises | WG | Machine versions. OEI dumbbell standing and seated versions were used instead. |
| Skull crusher / close-grip bench | WG | The movement was drawn wrong; OEI versions were used instead. |
| Wrist curls | WG | Wrong movement; OEI versions were used instead. |
| Cable Triceps Kickback | WG | It shows a glute kickback; an OEI image was used instead. |
| Hollow Hold, Ab Wheel, Cable Crunch | WG | The frames were inconsistent or malformed; OEI images were used instead. |
| Kneeling Cable Crunch | Everkinetic 0288 | Seated, not kneeling. |
| Medicine-Ball V-Up | — | The candidates had no medicine ball. (The Workout Guide `russian-twist` drawing does hold a medicine ball and is now used for Medicine Ball Russian Twist.) |
| Outdoor Run | WG running | It shows a treadmill. |
| Chin-Up Top Hold | RepDB `chin-ups` (peak), `flexed-arm-hang` | Underhand grip not distinguishable; the flexed-arm hang is drawn overhand. |
| Close-Grip Dumbbell Press (Neutral Grip) | RepDB `close-grip-db-bench-press` | Dumbbells touching, but a neutral grip cannot be confirmed. |
| Medicine Ball Wall Ball | RepDB `wall-ball` | A single squat pose holding a ball: no wall and no throw. |
| Medicine Ball V-Up, Russian Twist | RepDB `v-ups`, `russian-twist` | No medicine ball. |
| Glute-Bridge Dumbbell Press | RepDB `one-arm-kettlebell-floor-glute-bridge-press` | One kettlebell, not two dumbbells. |
| Medicine Ball Push-Up | RepDB `stability-ball-push-up-hands-on-ball` | Stability ball, not a medicine ball. |
| Standing Cable Leg Curl | RepDB `banded-standing-curl` | Resistance band, not a cable. |
| Decline Barbell Bench Press | RepDB `decline-bench-press-barbell` | Drawn nearly flat, and the bar is ambiguous. Everkinetic 0051 was used. |
| Close-Grip Push-Up | RepDB `close-grip-push-ups` | Hands touching, as in a diamond push-up; Forge's cue is just inside shoulder width. |
| Explosive Push-Up | RepDB `plyo-push-up` | The figure pops up almost to standing. |
| Freestanding Handstand Push-Up | RepDB `handstand-push-ups` | On parallettes. |
| Russian Twist (Bodyweight) | OEI `russian-twists`; RepDB `russian-twist` | OEI holds a medicine ball; RepDB sits upright with no lean and no floor touch. |
| Flutter Kicks | RepDB `flutter-kicks` | Propped on the elbows. OEI was used. |
| Calf Raise | OEI `calf-raises` | On a step. RepDB's floor version was used. |
| Sissy Squat | RepDB `sissy-squat`; Workout Guide `sissy-squat` | RepDB kneels on the floor; Workout Guide uses a sissy-squat bench. |
| Chin-Up | Kept Everkinetic 0090 | Checked: its text describes a narrow supinated (chin-up) grip, so it is correct despite its name. |

## Exercises still without a demonstration (34)

These show the placeholder. None of the four sources has a drawing of the exact movement, so none was assigned.

| Group | Exercise | Why |
|---|---|---|
| Chest | Glute-Bridge Dumbbell Press | Only a one-arm kettlebell version exists (RepDB). |
| Chest | Single-Arm Decline Cable Press | Only Flow has one, and its provenance is unverified. |
| Chest | Medicine Ball Push-Up | Only stability-ball and BOSU versions exist. |
| Chest | Reverse-Grip Dumbbell Bench Press | No source shows a two-dumbbell supinated press. |
| Chest | Close-Grip Push-Up | RepDB's hands touch (a diamond push-up); OEI's "close-grip" alias is its diamond push-up. |
| Chest | Staggered-Hand Push-Up, One-Arm Push-Up, Dive Bomber Push-Up, T Push-Up | No source has them. |
| Chest | Explosive Push-Up | RepDB's figure pops up almost to standing; the Workout Guide drawing is a clap and is used for Clap Push-Up. |
| Chest | Push-Up Bottom Hold, Palm-Press Chest Squeeze | No source has them. |
| Shoulders | Half-Kneeling Single-Arm Cable Press, Lean-Away Lateral Raise | No source has them. |
| Shoulders | Medicine Ball Front Raise | Only dumbbell, cable, barbell and plate versions exist. |
| Shoulders | Incline Y-Raise | Only prone (floor) and cable Y-raises exist. |
| Shoulders | Dolphin Push-Up, Pike Shoulder Tap | RepDB's dolphin is a static yoga pose; no shoulder-tap pike exists. |
| Shoulders | Freestanding Handstand Push-Up | RepDB's is on parallettes; the Workout Guide one is against a wall. |
| Back | Prone Swimmers, Back Widow | Workout Guide's `swimming` is a swim-bench machine; no back widow exists. |
| Arms | Bayesian Cable Curl, High Cable Curl | No source has a behind-the-body or overhead cable curl. |
| Arms | Chin-Up Top Hold | The underhand grip cannot be confirmed in any top-position image. |
| Arms | Close-Grip Dumbbell Press (Neutral Grip) | A neutral grip cannot be confirmed in any verified image. |
| Arms | Tiger Bend Push-Up, Self-Resisted Biceps Curl, Leg-Resisted Biceps Curl | No source has them. |
| Legs | Lying Dumbbell Leg Curl | Only machine, band, ball and suspension leg curls exist. |
| Legs | Standing Cable Leg Curl | Only band and machine versions exist. |
| Legs | Medicine Ball Wall Ball | No image shows the throw to a wall. |
| Core | Medicine Ball V-Up | Every V-up image is bodyweight only. |
| Core | Russian Twist (Bodyweight) | OEI holds a ball; RepDB sits upright without the lean or the floor touch. |
| Core | Floor L-Sit | Every L-sit is on parallettes, dip bars, rings or a bar. |

### Bodyweight library: Workout Guide candidates rejected on accuracy

Several of these exercises now have a demonstration from another source (see the library audit above); the Workout Guide drawings stay rejected.

| Forge exercise | Workout Guide slug | Problem |
|---|---|---|
| Split Squat, Reverse Lunge, Walking Lunge | `split-squat`, `reverse-lunge`, `walking-lunge` | Drawn holding dumbbells; Forge's versions are bodyweight. |
| Shrimp Squat | `shrimp-squat` | Holds a pole for balance. |
| Calf Raise | `calf-raise`, `standing-calf-raise` | On a stand / in a machine. |
| Side-Lying Hip Adduction | `side-lying-leg-raise` | Shows abduction (top leg raised). |
| Glute Bridge Walkout | `lying-hamstring-walkout` | Feet in suspension straps. |
| V-Up | `v-up` | Frames drawn at inconsistent scales. |
| Flutter Kicks | `flutter-kick` | Propped on the elbows; Forge's cue is lying flat. |
| Bear Plank Hold | `bear-plank` | Knees on the floor in two frames. |
| Floor L-Sit | `l-sit-hold` | On parallettes. |
| Reverse Snow Angel | `reverse-snow-angel` | Holds weight plates. |
| Prone Y-T-W Raise | `prone-y-raise` | Y only, not the Y-T-W sequence. |
| Explosive Push-Up | `explosive-push-up` | Frame 3 is a clap, so it is used for Clap Push-Up instead. |
| Prone Swimmers | `swimming` | A swim-bench machine. |

**Best route to the rest:** all four accepted sources have now been checked in full, so the remaining 34 need a new source. Commissioning drawings or recording your own photos are the no-cost options; wger.de and Wikimedia Commons could be reviewed if this environment is ever allowed to reach them. Paid APIs and sources with unclear rights (see above) stay out.
