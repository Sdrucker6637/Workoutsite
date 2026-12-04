# Open Exercise Illustrations

These frames come from **Open Exercise Illustrations**, published by **Hitman Repo**: <https://github.com/hitmanrepo/open-exercise-illustrations>.

- License: [CC0 1.0 Universal (public domain dedication)](https://creativecommons.org/publicdomain/zero/1.0/). The full legal code is in `LICENSE.txt`. No attribution is legally required; Forge credits the source anyway.

## Provenance and caution

The upstream README states that the illustrations are **AI-generated** and "not reviewed by a qualified coach or medical professional." It also says that grip, cable paths or machine geometry can be imperfect, and that equipment may shift between frames.

Because of that, Forge applies a stricter check than for the hand-drawn sources. Each frame used here was inspected individually for:

- the correct equipment;
- body position;
- start and end positions;
- grip;
- any anatomical or equipment errors.

40 exercises passed that check (22 at first; 18 more were added in the library audit once the full catalog could be listed). The app labels these frames as AI-generated wherever their credit appears.

## Changes made for Forge

- Images were resized to 480 px tall and re-encoded as WebP.
- Files were renamed from `images/<id>/{start,mid,end,hold}.webp` to `<id>-N.webp`, in playback order.
- In the app, two frames cross-fade in a loop and three frames play start → mid → end → mid. Single-image holds are shown still.

| Forge exercise | Forge id | Upstream id | Frames |
|---|---|---|---|
| Ab Wheel Rollout | `ab-wheel` | `ab-wheel-rollout` | 2 |
| Arnold Press | `arnold-press` | `arnold-press` | 2 |
| Cable Triceps Kickback | `cable-kickback` | `cable-triceps-kickback` | 2 |
| Chest-Supported Dumbbell Row | `chest-supported-row` | `chest-supported-dumbbell-row` | 2 |
| Close-Grip Barbell Bench Press | `cg-bench-press` | `close-grip-bench-press` | 2 |
| Dumbbell Floor Press | `db-floor-press` | `dumbbell-floor-press` | 2 |
| Dumbbell Squeeze Press | `db-squeeze-press` | `dumbbell-squeeze-press` | 2 |
| Dumbbell Thruster | `db-thruster` | `dumbbell-thruster` | 2 |
| Dumbbell Wrist Curl | `db-wrist-curl` | `dumbbell-wrist-curl` | 2 |
| EZ-Bar Skull Crusher | `ez-skullcrusher` | `skull-crushers` | 2 |
| Hollow Body Hold | `hollow-hold` | `hollow-body-hold` | 1 |
| Kneeling Cable Crunch | `cable-crunch` | `cable-crunch` | 2 |
| Low-to-High Cable Fly | `cable-fly-low-high` | `cable-fly-low-to-high` | 2 |
| Medicine Ball Chest Pass | `mb-chest-pass` | `medicine-ball-chest-pass` | 3 |
| Medicine Ball Slam | `mb-slam` | `medicine-ball-slam` | 2 |
| Renegade Row | `renegade-row` | `renegade-row` | 2 |
| Reverse Wrist Curl | `reverse-wrist-curl` | `dumbbell-reverse-wrist-curl` | 2 |
| Seated Dumbbell Calf Raise | `seated-db-calf-raise` | `seated-calf-raise` | 2 |
| Slider Hamstring Curl | `slider-leg-curl` | `sliding-hamstring-curl` | 2 |
| Standing Cable Chest Press | `cable-chest-press` | `standing-cable-chest-press` | 2 |
| Standing Dumbbell Calf Raise | `db-calf-raise` | `dumbbell-calf-raise` | 2 |
| Suitcase Carry | `suitcase-carry` | `suitcase-carry` | 2 |
| Crunch | `crunch` | `crunches` | 2 |
| Sissy Squat | `sissy-squat` | `sissy-squat` | 2 |
| Lat Pulldown | `lat-pulldown` | `lat-pulldown` | 2 |
| Reverse Snow Angel | `reverse-snow-angel` | `reverse-snow-angels` | 2 |
| Prone Y-T-W Raise | `prone-ytw` | `prone-y-raise`, `prone-t-raise`, `prone-w-raise` (the raised `end` frame of each, in Y → T → W order) | 3 |
| Prone Floor Pulldown | `prone-floor-pulldown` | `superman-pulldown` | 2 |
| Reverse Plank | `reverse-plank` | `reverse-plank` | 1 (hold) |
| Sphinx Push-Up | `sphinx-pushup` | `sphinx-push-up` | 2 |
| Reverse Lunge | `reverse-lunge` | `reverse-lunge` | 2 |
| Jump Lunge | `jump-lunge` | `jump-lunge` | 2 |
| Glute Bridge Walkout | `bridge-walkout` | `hamstring-walkout` | 2 |
| Broad Jump | `broad-jump` | `broad-jump` | 2 |
| V-Up | `v-up` | `v-up` | 2 |
| Flutter Kicks | `flutter-kick` | `flutter-kicks` | 2 |
| Lying Windshield Wiper | `windshield-wiper` | `windshield-wipers` | 2 |
| Bear Plank Hold | `bear-plank` | `bear-plank` | 1 (hold) |
| Sit-Up | `situp` | `sit-up` | 2 |
| Tuck Jump | `tuck-jump` | `tuck-jump` | 2 |
