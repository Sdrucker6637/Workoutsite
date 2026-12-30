# Forge

A free, private, offline-first fitness app. It generates workouts from your goals, equipment and recent training, tracks every set and run, and recommends progressive overload from your logged numbers. A food diary turns plain sentences (“Chipotle chicken bowl with rice, beans and guac”) into calories and macros. A Progress dashboard covers strength, cardio, consistency, nutrition and body composition, and explains trends from your own data.

- **No accounts, no servers, no paid APIs.** Your data lives in your browser's local storage. Online food lookup (USDA FoodData Central and Open Food Facts, both free) is optional. Also optional: paste a link in Settings → 2027 Passport and Forge sends each 2027 workout's date, title and length to your own Passport app.
- **Works offline** once it has loaded. YouTube videos are the only thing that needs a connection.
- **Installable on iPhone** as a home-screen app (a PWA).
- **No build step.** It is plain HTML, CSS and JavaScript. The charts and icons are written from scratch, so there are no external libraries or CDNs.

## Design

A quiet, precise interface in the spirit of Apple, Linear and Things: generous whitespace, one typeface, one accent, and very few containers.

**Look**
- **Type:** [Inter](https://rsms.me/inter/), bundled in `fonts/` (OFL), with optical sizes so large titles use the tighter Display cut. Every weight, rep, timer and stat uses tabular figures.
- **Color:** a soft neutral background, near-black text and a single pine-green accent, used only for the primary action and completion. Heavy and burnout appear as small rust and amber dots; nothing else is colored. A dark theme is in Settings.

**Navigation**
- **Desktop:** a quiet sidebar with Home, Generate, Exercises, History, Progress, Food, Meal plan, Achievements and Settings.
- **Phone:** a 5-tab bar (Home, Generate, History, Progress, Food). Exercises and Settings sit in the top bar; Meal plan (weekly plan + grocery list) is linked from Food and Achievements from Progress.
- There is no separate Train tab: the active-workout screen opens when you start a workout and from Home's **Resume workout** (a dot on the Home tab shows one is in progress). Empty workouts and live run tracking are on Generate.

**Screens**
- **Home:** one focal panel with the recommendation (a strength type, a run day or a recovery day, with a short reason) and **Record a run**; directly below it, **Overall progress** (see [Overall progress](#overall-progress-fitness-intelligence)); four shortcuts (Log food, Start workout, Record run, Log weight); today's calories and protein; a 7-day strip with your last run and pace; your latest run; a three-number summary of the last 30 days (plus one insight when Overall progress has too little data to show); and recent workouts.
- **Generate:**
  - Type chips plus two options (exercise count and duration); everything else sits under *More options*.
  - The plan is a single list. Each row shows the name, muscle, sets × reps, the suggested weight from your history and a subtle intensity marker, with video, swap and more buttons.
- **Train:**
  - Navigation hides and the screen focuses on the current exercise.
  - Completed sets show as a short checklist.
  - A large editor has −/+ weight and rep controls. Weight steps to the next dumbbell you own; values are pre-filled from your last session.
  - One "Complete set" tap logs the set and starts the rest timer. Supersets alternate automatically.
- **Progress:** a period filter (7 days to all time) and six tabs: Overview (insights + one card per area), Strength (the per-exercise charts, PRs and weekly sets per muscle are kept, plus an overall summary), Cardio, Consistency, Nutrition and Body. Each tab without data shows an empty state that says what to track.
- **Food:** a daily diary (Breakfast, Lunch, Dinner, Snacks) under a calories ring and protein/carbs/fat bars, a plain-language log box with a meal picker, Quick add (saved meals, usual combinations, favorites, frequent, recent) and a Trends tab.
- **Progress → Body** also shows Apple Health body composition from RENPHO (trend, what it means for training, charts, averages, sync status and diagnostics) above the optional manual weigh-ins, measurements and photos.

## Features

| Area | What it does |
| --- | --- |
| **Generator** | 15 workout types (Full Body, Upper Body, Lower Body, Push, Pull, Legs, Chest, Back, Shoulders, Arms, Biceps, Triceps, Core, Cardio, Custom multi-muscle). Exercise count is automatic by default (a complete session for the type, usually 4–8; 3 at 25 minutes or less) or fixed, or fit to time; Cardio sizes its main piece to the chosen duration; session demand (lighter / standard / demanding, or **random**: one of the three drawn afresh for every generation and regeneration, shown on the plan as “random: lighter” etc. and then applied exactly like the manual choice), duration, equipment, supersets, priority muscles and muscles to avoid. Each exercise has Swap, Lock and Remove buttons. Regenerate keeps locked exercises, "Re-roll intensities" keeps the exercises and re-draws their intensities, and you can add exercises by hand. |
| **Randomized intensity** | There are four classes: **heavy** (5–8), **regular** (8–12), **burnout** (12–20+) and **standard** (the exercise's own recommendation, with no label). Each exercise is drawn *independently* from configurable odds (default 22 / 30 / 16 / 32). The odds are weighted by suitability: heavy leans toward compound lifts early in the session; burnout leans toward isolation work late in the session and never goes on spinal-loading lifts. An exercise can never get a class it isn't eligible for. There is no fixed formula, so 0 heavy, 3 heavy, all-regular and 2 + 2 are all possible. The only safety rails are a cap of half the session for heavy and a third for burnout; no minimums are forced. Tap any intensity label to change it. Settings can switch to fixed counts instead. |
| **Selection logic** | Slot templates per workout type (for example, full body = squat + chest press + back pull + hips + arms + core). The main chest press is always a flat or incline press; decline presses and dips (lower chest) have their own slots and never stand in for it. **Direct vs indirect work:** weekly volume credits a muscle half a set when it only assists (rows → biceps, presses → triceps, lateral raises → traps), and biceps, triceps and traps also track their *direct* sets (exercises where they are the primary muscle, plus carries and upright rows for the traps). The weekly floor is 6 direct sets (about two exercises) for each. Full-body days alternate a direct biceps or triceps exercise (whichever has had less direct work, but never the one trained directly in the last ~44 hours); it becomes due when the previous full-body day had none, so arms come in at least every other session without displacing the squat, press or pull. Direct trap work (shrugs, farmer's carries, upright rows) is due on pull, back and shoulder days when the week is short of it, and on any day after 3 days without it — at most one trap exercise per multi-area session, never within ~44 hours of the last. If one of these muscles has had no direct work for a week, the one waiting longest is due; in sessions under 45 minutes whose set budget is already full it may still get in as one 2-set exercise. At 45 minutes only overdue traps get this (upper / lower otherwise never has room for its trap slot): one straight 2-set exercise after the main lifts, kept only if the session still fits its time and no compound loses a set. Exercises are scored on goal emphasis (lower chest, arm size, obliques), priority muscles, favorites, weekly volume shortfall per muscle, fatigue from the last 48 hours, overlap within the workout, recency and difficulty. Heavy work goes to compound lifts, burnouts go to finishers, and supersets pair non-competing muscles. |
| **Active workout** | A set table with *previous*, weight, reps and ✓ columns. Blank fields fall back to last time's numbers. Supports per-set weights, adding/removing sets, skipping, replacing, reordering, notes and an effort rating. A rest timer starts on its own (with sound and vibration) and is superset-aware. |
| **Progressive overload** | Uses your recorded sets (double progression). For example, 30 lb × 10, 10, 9 gives "Maintain 30 lb — aim for 10, 10, 10". All sets at the top of the range → add weight (+5 lb upper-body dumbbell or +2.5 if you have micro-plates, +5–10 lb lower body, snapped to dumbbells you own). Within range → add reps. Missed reps once → hold; missed twice → drop about 10%. Long layoffs restart conservatively. Bodyweight lifts get more reps, added load or a harder variation. **Weights only change when you tap Apply.** Every recommendation explains why. |
| **Library** | 247 exercises (90 need no equipment at all), each with muscles, equipment, category, movement pattern, difficulty, sets, reps, rest, intensity class and a video link. Search, filters, favorites, exclusions, custom exercises and editing are supported. |
| **Plan customisation** | Before you start: drag any exercise (or a whole superset) by its handle to reorder — or focus the handle and use the arrow keys, or *Move up / down* in the row menu. Tap a *Superset* label to separate it (each exercise keeps its sets, reps and intensity and gets its own rest back) or swap who goes first; *Superset with…* pairs any two exercises by hand. Your order and supersets carry into the workout, history and *Repeat*; re-rolling intensities keeps them. |
| **Bodyweight & variations** | *Equipment → None* on Generate builds a workout that needs only your body and the floor (no bar, bench, wall, towel or band). Exercises have **modifications** (same exercise: knee, reduced-range, slow-negative, knuckle, tempo…) and **progressions** (the next exercise down or up, e.g. Push-Up → Archer → One-Arm). Pick either from the variation tag or the row menu, before or during a workout. The variation is shown on the plan, the workout and history, kept on Repeat, and tracked separately for progression — with “top of range on knee push-ups → try the next variation”. Beginners start on an easier modification of harder exercises; nobody is moved to an advanced one unprompted. |
| **Learns from your notes** | Notes on exercises (during a workout or from an exercise's detail sheet) and workout notes are read locally — no AI service — and shape future plans. “Push-ups are tough on my wrists” → wrist-loading moves are left out and **one** wrist-friendly modification (e.g. push-ups on knuckles) is offered per workout as a labelled *trial*; after its last set Forge asks how your wrists felt. *Fine* makes it a regular option (also for related push-ups, at most two per workout); *Not good* rules it out. You can also mark modifications as working or not in the variation sheet, or say so in a note (“knuckle push-ups are fine on my wrists”). Other joints work the same way, except that only demanding exercises (advanced, jumping) are left out — partial-range squats are the knee trial. Substitutes come from the same slot, so muscle coverage stays. “Too hard” / “too easy” → one step easier / harder variation (or the neighbouring progression). “Love these” → chosen more; “hate lunges” → not suggested. Temporary notes (“knee a bit sore today”) fade in about a week; ongoing ones (“always”, “old injury”) last; a later note (“wrists feel fine now”) overrides an earlier one. The plan lists every adjustment; *Settings → Learned from notes* shows what Forge has learned and lets you forget any of it. |
| **History** | Permanent log with every set. Open any workout, repeat it, use it as a template, edit notes or delete it. |
| **Progress** | Every number follows the selected period (7d / 30d / 90d / 6m / 1y / all). **Strength:** exercises improving vs declining and median change (first vs last sessions in the period), plus per-exercise charts (est. 1RM, top weight, volume, reps), PRs, and weekly sets per muscle group against targets. **Cardio:** distance, runs, time, average pace, distance per week or month, pace over time, longest run, fastest pace, other cardio. **Consistency:** workouts, per week, week streak and longest streak, per-week and per-month charts, volume, muscle-group frequency and a training calendar. **Nutrition:** average calories and macros on logged days, days near the protein target. **Body:** weight trend (least-squares per week), measurements, progress photos. Everything is calculated from logged data only. |
| **Insights** | Deterministic rules (`js/analytics.js`) that compare this period with the one before. Each rule has a minimum amount of data: 2+ sessions per exercise, 2+ runs in each period, 5+ logged food days, 3+ weigh-ins over 14 days, and the previous period at least ¾ tracked. They cover workout count, strength by region, muscle-group balance (e.g. lower-body sets falling), run distance and pace, protein and calories vs target, and weight trend. Each comes with an action where one makes sense. Without enough data you get an explanation, not a guess. No AI service is used. |
| **Body** | Optional weigh-ins (lb/kg, one per day), body fat, waist/chest/arm/hips/thigh/neck or custom measurements, and progress photos. Photos are downscaled and kept in IndexedDB on the device; they are never uploaded and not included in backups. |
| **Food diary** | Calories, protein, carbs and fat against your targets. You set calories and protein; carbs and fat follow from them unless you set them too, and nothing is assumed when a target isn't set. Entries are grouped by meal. You can edit, delete, move between meals and days, duplicate a meal to another day, save meals, and browse any date. See *Food diary & natural-language logging* below. |
| **Food (original protein tracker)** | Type what you ate in plain words ("2 chicken breasts, a protein shake and 2 hot dogs"); each item is recognized and its protein estimated, with a live breakdown before you log. Edit name, amount and protein; delete entries; browse and edit any past day. Favorites and recent foods log with one tap, and your own saved foods are recognized when typed. A flexible daily target (default 150 g, ±10% counts as on target), friendly guidance, and 7/30-day trends that leave unlogged days out of averages. Calories, carbs and fat are optional secondary estimates. |
| **Record a run** | From Home: distance, duration (h/m/s), date, optional effort and notes, live average pace. Edit or delete from Home → All runs or from History. Saved in the same format as live-tracked runs. |
| **Meal plan & groceries** | A weekly plan of real recipes (42, written for home kitchens) chosen to share ingredients without repeating dishes, with one consolidated grocery list grouped by aisle that you can tick off, edit and copy. See *Weekly meal plan & grocery list* below. The **What I have** tab keeps the original composer: your kitchen of ingredients (proteins, carbs, vegetables, fruits, dairy, other) — each a data object with a serving size and nutrition, estimated automatically when you add it. Recipes are composed offline from dish formats × flavor profiles × your ingredients, with quantities, steps, and calories / protein / carbs / fat calculated from the amounts used. Save, rescale, swap one idea, and log a serving to the food diary with its calculated totals. See *Meal ideas* below. |
| **Achievements** | 28 milestones across consistency, strength, running, variety and nutrition, computed from logged data with their real dates, progress bars for locked ones, and a small celebration (can be turned off, as can achievements). |
| **Data** | Export a JSON backup (workouts, runs, food log, saved meals, body records, meal planner and achievements), then import it to merge or fully restore. Erase all data. Storage is persisted between sessions. |
| **Apple Health (RENPHO)** | RENPHO measurements arrive from Apple Health automatically (see below), with no manual entry. Manual weigh-ins and body fat fill days without an Apple Health reading. Progress → Body shows weight, body-fat %, lean mass, BMI and calculated fat mass, with 7-day averages, daily-dot + rolling-average charts, one-axis comparisons (weight vs fat mass, weight vs lean, body fat vs strength), weekly and monthly averages, and recent readings. Each value is labelled *Measured*, *Scale estimate* or *Calculated*. |
| **Adaptive training** | Sustained 4-week body trends plus your strength trend steer the existing generator: conditioning finishers, volume, heavy-set odds and load holds. Muscle-group balance across the week stays with the generator's own weekly analysis. Every workout has a *Why this workout* panel with the data behind each change and a one-tap override. |

### Your profile (pre-loaded, editable in Settings)
- **Goals:** lean out; lower-chest emphasis; bigger arms; obliques. Priority muscles are chest, biceps, triceps, abs and obliques.
- **Schedule:** 3 strength sessions + 2 runs per week. Full body preferred. Supersets on, burnouts on.
- **Equipment:** dumbbells 5–60 lb, bench, cable machine, lat pulldown, seated row, medicine ball, bodyweight and a pull-up bar. The pull-up bar is included because you want to keep improving pull-ups; untick it if you don't have one. There is no EZ bar and no cable ankle strap.
- **Restrictions:** no conventional deadlifts, no Romanian deadlifts (including DB and single-leg), no reverse-grip dumbbell pressing.
- **Favorites:** Sissy Squat and Pull-Up. The generator prefers them.

### Exercise demonstrations
211 of the 247 built-in exercises show a demonstration (the push-up's knee variation and the floor dip's straight-leg variation have their own drawings) in the plan, the active workout, the library, exercise details and when swapping. Each one was matched to its exercise by hand and checked visually. Exercises without an exact match show a placeholder. The demonstrations come from four licensed sources, each bundled under `media/` with its license text and attribution:

| Source | License | Exercises |
|---|---|---|
| [Everkinetic](https://github.com/everkinetic/data) (Greg Priday & contributors) | CC BY-SA 4.0 | 74 |
| [Workout Guide](https://github.com/bryllim/workout-guide) (Bryl Lim, partly adapted from Everkinetic) | CC BY-SA 4.0 | 77 |
| [Open Exercise Illustrations](https://github.com/hitmanrepo/open-exercise-illustrations) (AI-generated, each frame reviewed) | CC0 1.0 | 40 |
| [RepDB free dataset](https://github.com/RepDB/exercise-dataset) (AI-generated, each frame reviewed) | RepDB Free Tier License: in-app use with attribution; not for reuse outside Forge | 20 |

Exercise data by [RepDB](https://repdb.co).

Single-pose references are labelled "Still image". Attribution appears under every large demonstration and in Settings → About. Frames load lazily, play only while on screen, and are cached by the service worker so they work offline. See `media/README.md` for the sources, the sources that were rejected and why, and the exercises that still have no match.

### About the videos
No video IDs are hard-coded, because they can't be checked offline and they break over time. Each exercise opens a **YouTube search** for that exercise's form tutorial. If you find a video you like, paste its link into the exercise (Library → exercise → paste link, or Edit). After that it **plays embedded** inside the app.

## Food diary & natural-language logging

Type a meal the way you'd say it. Forge splits it into items, recognizes brands, restaurant items and preparations, reads quantities ("a handful", "two slices", "half a jar", "a medium potato", "150 g"), and shows calories, protein, carbs and fat for each item before anything is saved.

**Matching priority** (`js/nutrition.js`, deterministic and offline):
1. A correction you made before.
2. An exact branded product, or one of your foods.
3. A restaurant menu item. A chain named once applies to the rest of the sentence, so in "Chipotle chicken bowl with white rice, black beans…" the rice is Chipotle's 4 oz portion.
4. A homemade recipe, broken into editable components.
5. A generic food with the right preparation.
6. Unknown, which gets suggestions and is never given numbers.

**Quick log or review.** One or two confident items log in one tap. Anything else opens the review screen. That includes multi-part meals, rough estimates, unknown items and ambiguous brands. On the review screen you can:
- change amounts with −/+ and switch units (the amount stays equivalent: 1 cup of rice becomes 158 g);
- **Replace** an item by searching your foods, branded products, restaurant menus and USDA foods;
- remove items or add missing ones;
- correct the values;
- pick the meal and save the whole thing as a meal.

Totals update live.

**Two separate labels on every item:**
- *Where the numbers come from:* **Verified** (checked on the manufacturer's page), **Reference data** (USDA FoodData Central or the chain's published nutrition, transcribed), **Confirmed by you**, or **Estimate**.
- *How well it matched what you typed:* **Exact match**, **Close match** or **Rough estimate**.

Amounts Forge had to assume are marked "(assumed)". Macros missing from a product label are filled only from a clearly labelled estimate (Barilla Protein+ calories, for example).

**It learns from you.** A match you replace is remembered for the same words ("lunch bowl" → Chipotle chicken). An amount you change becomes your usual amount when you don't type one. Products you log are saved to *My foods*, and frequent foods and meals you repeat show up in Quick add. Similar dishes stay distinct: a chicken Caesar wrap, a grilled chicken Caesar salad and a crispy chicken Caesar sandwich each break down differently.

### Branded products: brands, lines, variants, flavors, sizes

`js/brands.js` is a catalog of 66 brands and 232 product lines. It holds no nutrition. It records each line's identifying phrases, variants, flavors and package sizes, and which lines have bundled label data. The matcher uses it so a product is picked only when what you typed identifies it:
- “Barilla chickpea pasta” is never Protein+.
- “Oscar Mayer turkey bacon” is never deli turkey.
- “Fage triple zero” is never Oikos.
- “a 32 oz jar of Rao’s” is read by net weight.
- A flavor keeps only the values its source confirms.

When a brand is recognized but the exact product isn’t, Forge asks. It lists your products, products with labels, and the brand’s other lines (*No label saved yet*), with search online, enter from the label, or a labelled generic estimate. Your saved products keep their brand, line, flavor, barcode and package size, and are found by name afterwards. See [`docs/BRANDED_MATCHING_AUDIT.md`](docs/BRANDED_MATCHING_AUDIT.md) for the audit, the rules and the before/after results; `tests/brands.test.js` checks it with about 1,700 assertions generated from the catalog.

### Branded grocery labels (Phase 4)

`js/products.js` now holds 75 product labels: 52 added in this phase and 3 corrected (Barilla Protein+, Rao’s Marinara, Oscar Mayer Oven Roasted Turkey), covering protein shakes and bars, yogurt, bread and bagels, deli meat, pasta, pasta sauce, breakfast, dairy and spreads. Each flavor with its own label is a separate product (Oikos Triple Zero Vanilla / Mixed Berry / Strawberry / Peach; Quest Cookie Dough / Cookies & Cream / Birthday Cake / Brownie). Every product records:
- brand, product line, flavor, serving size and serving weight, and calories, protein, carbs and fat. A value no source showed is `null` and shown as *not listed*, never 0 and never guessed;
- the package (net weight and label servings per package), so “half a jar”, “a loaf” and “the whole bag” are read from the package;
- the barcode printed in a retailer or Open Food Facts listing (36 products; every code passes the GS1 check digit). Scanning one opens the bundled label, offline;
- its evidence: **Verified** only when every value is on a manufacturer page, **Reference data** when two or more retailer labels agree, **Estimate** when the sources disagree or only one was found. The note says which;
- its source link and the date it was checked.

With several flavor products in one line and no flavor named, Forge uses the line’s first product, says the flavor wasn’t given, and marks it *Close*. Lines whose flavors have materially different labels (Quest bars) ask instead.

**Your product library.** Every product you confirm or enter is saved to *My foods* with brand, product, line, flavor, serving, package size (net weight and servings), nutrition, barcode, source and the date you last checked it against the label. You can edit all of these. A label you saved for a product comes before the bundled one, and your foods are listed first in search.

**Online results** (USDA and Open Food Facts) are ranked by how well they fit what you searched. Tags show *Barcode match*, *Brand matches*, *Same product line* and *Flavor matches*, and warn on *Different brand*, *Different product*, *Different flavor* or a different package size. Each result shows its serving size, its source and every macro, with *not listed* for missing values. An *Enter from the label* row is always offered below the results.

**Coverage report.** Settings → Nutrition → *Branded coverage* shows how many branded products have complete, partial or no labels on this device, including your own labels, the barcodes, the evidence mix, and the most important missing products. `node tools/coverage.js --write` writes the same numbers, with a before/after comparison, to [`docs/NUTRITION_COVERAGE.md`](docs/NUTRITION_COVERAGE.md). `tests/grocery.test.js` checks the named searches (Oikos Triple Zero, Pioneer Pastures, Barilla Protein+, Dave’s Killer Bread, Oscar Mayer turkey, Rao’s, Quest bars, fairlife milk) and many more against their label values and serving sizes.

### Search, online lookup and barcode scanning

**Search foods** (under the log box) searches, instantly and offline:
- your foods and saved products;
- bundled branded products;
- restaurant menus;
- USDA-based foods;
- foods found online before.

Naming a brand or a restaurant lists its products first: “Oikos” shows Oikos’s yogurts, “Barilla Protein+” shows the product rather than plain pasta, “chipotle” shows the menu, and “rotisserie chicken” separates breast and thigh, with and without skin. **Search online** adds live results from two services (`js/lookup.js`):

| Service | Used for | Key | Status shown |
|---|---|---|---|
| [USDA FoodData Central](https://fdc.nal.usda.gov) API (`/fdc/v1/foods/search`) | Generic reference foods (Foundation, SR Legacy, FNDDS) and USDA Branded label data | api.data.gov key. Forge ships none; it uses the public `DEMO_KEY` (about 30 requests an hour) unless you paste your own free key in Settings → Nutrition. Your key stays in this browser and is stripped from exported backups. | **Reference data** |
| [Open Food Facts](https://world.openfoodfacts.org) (`/api/v2/product/{barcode}`, Search-a-licious text search with the classic `/cgi/search.pl` as fallback) | Branded grocery products and barcodes | None | **Estimate** (community data; check it against your label) |

- Search goes online by itself only when this device has little to offer; otherwise you tap the button. That saves the free quotas. While the shared `DEMO_KEY` is nearly used up (24 calls in the hour or 44 in the day, counted on this device), or for 15 minutes after USDA answers “rate limited”, automatic searches leave USDA out and say so; a search you start yourself still asks it.
- **Results are cached** on the device (`wt.foodcache.v1`, up to 600 foods, separate from your data and backups), so a search or barcode that worked once works offline. The cache key ignores word order and hyphens, so “Starbucks protein latte sugar-free vanilla” reuses the answer for “Starbucks sugar free vanilla protein latte”.
- **Each source is asked separately and reported separately.** If one fails, the other's results are still shown, with a quiet note about the one that didn't answer. *Nothing found* (every source answered) is not shown as an error; *the databases didn't respond* is shown only when no source answered. Offline and invalid queries have their own messages. If Search-a-licious fails, the classic search endpoint is tried.
- **Relaxed retry.** A search that finds nothing with every word is retried once without order and flavor modifiers (“starbucks sugar free vanilla protein latte” → “starbucks protein latte”). Those results say so and are never treated as an exact match.
- **Estimates from ingredients** (`js/estimate.js`). Café drinks that aren't on a bundled menu (“Dunkin sugar-free vanilla oat latte”, “large iced protein latte with almond milk”) are built from milk (USDA values per 100 g), espresso shots, syrup pumps, added protein and whipped cream, at typical café amounts for the size. They are always labelled *Estimate*, list every assumption, rank below exact menu items, and can be edited before logging.
- **Manual entry** (*Enter calories & macros*) is offered below every result list, during outages and when nothing is found. It saves the food to *My foods* and logs it like any other result.
- Full design and provider evaluation: [`docs/FOOD_SEARCH.md`](docs/FOOD_SEARCH.md).
- **Missing values stay missing.** The only conversion is kJ → kcal.
- A branded product you log is saved to *My foods* with its barcode and source. Generic USDA foods stay in the cache instead.
- Online lookup can be turned off in Settings.

**Scan barcode** opens the camera. It decodes with the browser’s `BarcodeDetector` where available (Chrome on Android); elsewhere, including iOS Safari, it uses the bundled ZXing decoder (`js/vendor/`, Apache-2.0), loaded only when you scan.
- Only EAN-13, EAN-8, UPC-A and UPC-E codes with a valid check digit are accepted, and ZXing needs two matching reads.
- Lookup order: your foods → Forge’s bundled products (by printed barcode) → cache → Open Food Facts → USDA Branded (by UPC).
- The product appears with its source, status, per-serving and per-100 g values; *Add to diary* opens the review screen.
- **Not found:** you can search by name, or *enter it from the label*. That saves it with its barcode, so the next scan finds it instantly, even offline. Forge never substitutes a generic food.
- You can always type the barcode digits instead.
- If camera permission is denied, the camera is missing or busy, or the page isn’t HTTPS, you get a specific explanation, and manual entry stays available.

**Offline USDA database (optional).** `tools/build-usda.js` converts FoodData Central’s free bulk downloads (SR Legacy, about 7,800 foods, and Foundation Foods) into `js/data/usda.json`. Forge then searches those foods offline as “USDA reference (offline)”. The repository ships the file empty, because this build environment couldn’t download the datasets. Run `node tools/build-usda.js <downloaded JSON files>` and commit the result. The converter is tested against fixtures in the official format.

### Accuracy audit

`node tests/accuracy.test.js --report` checks 169 realistic descriptions and writes [`docs/FOOD_ACCURACY_REPORT.md`](docs/FOOD_ACCURACY_REPORT.md). The descriptions cover branded products, fast food, restaurant meals, homemade dishes, generic ingredients, portions, sauces, ambiguous inputs, look-alike dishes, typos, and inputs that must not be fabricated. Each case checks the food, brand, portion, calories (calculated by hand) and the confidence label that should be shown. Every item’s calories are also recomputed from the source data. Current result: 0 failures and 0 calculation errors (see the report for the breakdown). The report also lists the issues the audit found and how they were fixed.

### Food database

| Source | File | What | Status |
|---|---|---|---|
| USDA FoodData Central (SR Legacy / FNDDS) | `js/fooddb.js` | ≈90 generic foods, entered per 100 g with typical portions and named sizes. They cover distinct preparations: chicken breast/thigh/drumstick (raw, cooked, with or without skin, rotisserie), ground beef 80/85/90/93/95 (cooked and raw), white/brown rice (cooked and dry), pasta (cooked, dry, whole wheat), russet/red/sweet/mashed/roasted potatoes, black/pinto/kidney/white/refried/baked beans, eggs (boiled, scrambled, fried), milk by fat level, fruit, vegetables, oils, sauces | Reference data |
| Homemade recipes | `js/fooddb.js` | 21 dishes (Caesar wrap/salad/sandwich, stir-fries, spaghetti with meat sauce, burrito bowl, smoothie…) as component breakdowns | Estimate |
| Restaurant menus | `js/restaurants.js` | Chipotle (every component, plus bowl/burrito/tacos/salad builds), McDonald's, Chick-fil-A, Taco Bell, Subway, Shake Shack, Panera, Starbucks (38 drinks and foods, including the protein lattes, Tall / Grande / Venti, hot and iced). Sizes, nugget counts, 6-inch vs footlong, Panera cup vs bowl; `extra`, `double` and `light` portions | Chipotle, McDonald's, Chick-fil-A and Taco Bell core items: Reference data. Subway, Panera, Shake Shack and Starbucks: Estimate |
| Branded products | `js/products.js` | 75 labels: 14 verified against manufacturer pages, 34 reference (agreeing retailer labels), 27 estimates (sources disagree, or a single source). Checked 2026-11-02 and 2026-11-22 | Verified, Reference data or Estimate |
| The original generic table | `js/foods.js` | ≈100 everyday foods, sandwiches and drinks | Estimate |
| Open Food Facts (optional, online) | `js/nutrition.js` | Label lookup from *My foods → Find product* | Estimate until you confirm it |

The bundled USDA and restaurant values were **transcribed**. This build environment had no network access to FoodData Central or the chains' sites, so they could not be re-imported or re-checked automatically. They are labelled accordingly, and any correction you make is saved as yours. `tests/overhaul.test.js` checks each food's calories against its macros (4/4/9 kcal per gram, within tolerance) and checks that no alias points to two foods.

## Food & protein tracker (original)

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

**Storage.** Everything lives in one local store (`wt.data.v1`, **data version 7**):
- `nutrition: { entries, foods, meals, learned, portions }` — the food diary, your products, saved meals, learned matches and usual portions;
- `body: { weights, measures, photos }`;
- `meals` (the meal planner's kitchen and recipes), `achievements` and `learn` (recommendation learning, exercise notes and trials);
- profile fields `calorieTarget`, `carbTarget`, `fatTarget` (null means not set), `bodyUnit`, `lengthUnit`, `achievements`, `achCelebrate` and `adaptive`.

Every migration has been additive and runs on every load, so data saved by any earlier build upgrades cleanly:
- 4 → 5 added product fields and confidence.
- 5 → 6 gave each entry a `meal` and a `group`, added saved meals, learned matches, usual portions and body tracking, and added the `meals`, `achievements` and `learn` stores.
- 6 → 7 made walls, towels and foot anchors explicit equipment (kept for everyone who had them) and added note learning to `learn`.

Workout history is never rewritten. Export includes all of it except photo images. *Replace* restores exactly. *Merge* adds missing entries, products, meals, body records, planner items and achievements without duplicates.

## Weekly meal plan & grocery list

Meal plan → **Week plan** (the default tab; *What I have* and *Saved* are the original Meal ideas composer, unchanged). Everything is computed on the device from Forge's own data — no recipe API, no account, no cost.

**Recipe library** (`js/recipes.js`, `WT.PLAN_RECIPES`). 42 hand-written recipes for ordinary kitchens: chicken paprikash with egg noodles, lemon garlic chicken with crispy potatoes, chicken fajitas, garlic butter shrimp with roasted potatoes, beef & mushroom stroganoff, beef-stuffed peppers, spaghetti with meat sauce, cottage pie, jambalaya, coconut curry, shakshuka, lentil soup and more (12 chicken, 9 beef, 6 pork, 4 turkey, 6 seafood, 5 vegetarian; bases spread across potatoes, rice, pasta, noodles, tortillas, bread, beans and none). 9 use the air fryer and 31 are one-pan / one-pot / sheet-pan. None uses flour or cornstarch (sauces are thickened by reduction, sour cream, mashed beans, tomato paste or a little potato starch). Each recipe has ingredients with quantities, numbered steps, prep and cook time, servings, and fridge / freezer notes.

**Grocery catalog** (`WT.GROCERY`, 94 items). One row per thing you buy, with its aisle (produce, meat & seafood, dairy & eggs, bakery, pantry & canned, frozen, condiments, spices), unit conversions (an onion ≈ 110 g, a cup of chopped onion ≈ 160 g, a garlic clove ≈ 3 g…), how stores sell it (by the pound, by count, or in packs — 15 oz cans, 1 lb packs, dozens), how fast it spoils, and its nutrition source in `js/ingredients.js`. 22 items — only oils, sauces, common spices and butter — are pantry staples assumed on hand; specialty items (potato starch, Cajun seasoning) are listed to buy, and you can remove them if you have some. Each item also carries the other names people use for it and broader words (sirloin → *beef*, cheddar → *cheese*, shrimp → *prawn*), which the avoid list and typed additions use. Every recipe line resolves to grams, so "½ onion" and "1 cup chopped onion" are the same ingredient on the list.

**Nutrition** per serving = Σ grams × that ingredient's values per 100 g from the existing ingredient database (your corrections included), rounded (≈ calories to the nearest 10, whole grams) and labelled an estimate, with a per-ingredient breakdown. Some items borrow a close relative's values (kidney beans use black-bean values, cannellini use chickpea values) and the recipe says so, as it does for assumptions such as light cream cheese, nonfat Greek yogurt and part-skim mozzarella. Typical values, not package labels: the figures are estimates and are labelled that way.

**Planning** (`js/planner.js`). Choose days (1–7), people, leftovers (*cook every night*, *leftovers for lunch* — dinners that keep are cooked as a double batch — or *cook every other night*), a time limit and the start date. The planner runs a seeded, randomized greedy search followed by local improvement, scoring each week on: protein per serving, time, relative cost, your preferences and diets, recent plans (last week's recipes strongly avoided, older ones less, over 4 weeks of history), and a per-plan random lean so different seeds give different good weeks; **shopping** — fewer distinct items (perishables count more) and less package waste, weighted by how fast each item spoils *and* what the leftover is worth (half a pack of salmon matters; most of a $1 can of tomato paste barely does); and **variety** — caps per protein, base, cuisine family, and no two dishes of the same style and cuisine. Swap (↻) replaces one meal using the same scoring with the rest of the week fixed; it cycles through options without repeating, and you can also pick from ranked alternatives that show what they share with the week. Lock (🔒) keeps a meal when you make a new plan.

**Grocery list.** Derived from the plan every time it is shown, so it always matches: totals for every planned meal at the cooked number of servings, converted to what to buy and rounded up to store units (1½ onions → 2 onions; 2¼ onions → 3; 1¼ lb ground beef → two 1 lb packs; 900 g thighs → 2 lb), with what the recipes use and what will be spare. Grouped by aisle; staples are listed separately and can be moved onto the list ("Need it"). Tick items off (ticks survive swaps; if a swap needs more of a ticked item, it is flagged), remove what you have (and restore it — if the plan later needs more of something you removed, it comes back on the list, flagged), and add items by typing ("2 onions" merges into the Onions row, "3 bananas" gets its own row and later "2 bananas" makes it 5; a different product is never merged — "avocado oil" is not Avocados, "ground chicken" is not chicken breasts). Copy the list as plain text.

**Restrictions** apply at the ingredient level: diets use each ingredient's tags (chicken broth counts as poultry, so vegetarian and pescatarian plans never include it; the vegetarian soup uses vegetable broth), and avoid-list words match an ingredient's name, other names and broader words — avoiding *beef* removes steak dishes, *cheese* removes cheddar, mozzarella, Parmesan and feta dishes. Salt & pepper and chili flakes match only their own names, so avoiding *pepper* (bell peppers) doesn't remove every seasoned recipe. The default avoid words (corn, cornstarch, flour) are about thickeners; wheat tortillas, pasta and buns stay allowed unless you choose Gluten-free or avoid *wheat*. An audit of the recipes, list maths, planning and nutrition is in `docs/GROCERY_MODE_AUDIT.md`.

**Storage.** The plan lives in `meals.plan` (meals store schema 3; older data upgrades with no plan), with the list's ticks, removals and additions. Imports merge without replacing a plan already on the device. Logging a serving from a recipe adds it to the food diary with its calculated totals.

## Meal ideas

Everything runs on the device: no recipe service, no AI service, no account.

**Ingredients** (`js/ingredients.js`). 123 built-in ingredients (with about 450 alternative names) plus 46 pantry items, each with a category, a cooking role, a familiar default serving (one chicken breast ≈ 6 oz raw, one medium potato, 1 cup cooked rice, 4 oz shrimp…) marked raw / cooked / dry / as sold, and nutrition per 100 g (calories, protein, carbs, fat, fiber, sugar) from rounded typical (USDA-style) values. Assumptions are stated (ground beef = 90% lean; farmed salmon; precooked turkey kielbasa).

**Automatic estimates.** Adding an ingredient never needs numbers: (1) a branded product already in the product table uses its recorded label values; (2) an exact name or alias match uses that ingredient; (3) otherwise the closest generic ingredient in the name is used ("Butterball turkey kielbasa" → typical turkey kielbasa, labelled as not brand-specific); (4) keyword classes cover the rest ("halibut" → lean white fish); (5) a rough, clearly labelled category default as the last resort — never zero. Label values you enter replace the estimate for those fields and are marked as yours; changing only the serving size scales the nutrition. Corrections to built-ins are stored separately and can be reset. Custom ingredients also appear in the food diary's My foods, and My foods can be added to the kitchen.

**Recipes** (`js/meals.js`). 20 dish formats (skillet, hash, stir-fry, fried rice, bowl, pasta, noodles, sheet pan, air fryer, soup, stew/curry, salad, tacos & wraps, quesadillas, scramble, frittata, stuffed potatoes, melts, yogurt bowls, protein oats) × 26 flavor profiles (Cajun, smoky paprika, BBQ, chili-lime, chipotle-honey, Korean-style, teriyaki, garlic-ginger, Thai-style peanut, lemon-herb, Greek, Tuscan garlic, marinara, pesto, coconut curry, jerk, honey-mustard, Buffalo, Moroccan, lemon-pepper, miso-ginger, garlic-butter, Southwest, herb-and-garlic, two breakfast profiles). Each ingredient cooks according to its own profile (precooked sausage is crisped, shrimp 3–4 minutes, chicken to 165°F…). Candidates are scored for protein, how many of your ingredients they use, flavor pairing, time, style preferences and recent repeats; four are chosen with different dish types and flavors, and "Different ideas" moves away from the ones shown.

**Integrity.** Every step is written through a builder that records each ingredient it mentions; a recipe is kept only if everything listed is used and everything used is listed, and a second pass scans the finished text for any other ingredient name (plus oil and salt). Pantry additions (oil, salt and pepper, spices, sauces) are listed with amounts and counted in the nutrition; optional garnishes are listed separately and not counted.

**Nutrition** per serving = Σ (amount used ÷ serving) × that ingredient's values, using your corrections. Shown as ≈ calories to the nearest 10 and whole grams, with a per-ingredient breakdown. Logging a serving sends those totals to the food diary, labelled as an estimate unless every ingredient uses your own or verified values.

**Preferences.** Diets (vegetarian, pescatarian, dairy-, gluten-, egg-, soy-, nut-free, no shellfish, no pork, lower carb), an avoid list (pre-set to corn, cornstarch and flour; cornstarch is replaced by potato starch, soy sauce by tamari), prioritize protein, everyday ingredients, air fryer, servings, time limit; optional meal type and styles (quick & easy, high protein, adventurous, minimal cleanup, one-pan, air fryer).

## Recommendations (v6)

All calculations run on the device; nothing is sent anywhere.

- **What to do next** (`WT.suggestNext`): scores every strength type — Upper Body, Lower Body, Push, Pull, Legs, Full Body — on weekly sets still owed to its muscles, recovery (overlap with what you trained in the last 30 / 48 h), 14-day balance (upper vs lower body sets, push vs pull sets), the split you actually follow (recent session types plus your preferred type, a small nudge), and whether that split's cycle fits your weekly frequency (push/pull/legs needs 3 sessions, upper/lower 2). Overlap with the last session is measured by muscle, not by name (after an upper-body day a push or pull day counts as a repeat too). At 3–4 sessions a week, full body and upper / lower are preferred because they train each muscle about twice a week; push / pull / legs at that frequency needs to be your preferred type (Forge's own past suggestions don't count as a habit). Full Body earns its place — 1–2 planned sessions a week, a long break since lifting, or one session left for several areas that are behind — and is never the fallback. Runs come from weekly goals compared per remaining day (a tie no longer goes to the run automatically), the day after lifting only when the strength options overlap recovering muscles, and on a day you already lifted. Recovery after 4 days in a row (5 when you plan 5 sessions a week or 6+ sessions and runs together, 6 when you plan 6 workouts), or when the week's goals are met. A plan of more workouts and runs than fit in a week says so in the run reason. A type you repeatedly pick over the suggestion (3+ of the last 8) is learned, and if your sessions consistently run short the plan is sized to fit.
  - **Why**: Home shows the main reason and a *Why this recommendation* list. Every line names the data it came from in plain words (“Your last two weeks leaned heavily toward upper body…”, “You've done more pushing than pulling over the last two weeks…”) — no percentages — and a close runner-up is named (“Pull would also be a reasonable choice today”). Then what it was based on: training history only, body trends that were checked and changed nothing, or 4-week body trends (weight measured; body fat and lean mass scale estimates). 14-day balance is judged only after 3+ sessions. The same list opens *Why this workout* on the generated plan.
  - **Session demand**: lighter when strength is dipping across lifts while you train regularly (from `js/health.js`), when the last 7 days' sets are ≥ 35% above your typical week (averaged over the weeks you've actually logged, up to 4), on the day before the consecutive-day limit, or when most recently rated exercises were hard; demanding when you're rested (3+ days) and below your typical volume. Lighter = a smaller set budget and fewer heavy / burnout sets. You can change it on Generate (Lighter / Standard / Demanding).
  - **Body data** only influences what it can support: with enough weigh-ins for a 4-week trend, a sustained rise in measured weight and the body-fat estimate never takes anything away from resistance training: it only offers an optional conditioning session once the week's goals are met and there's been no cardio in 14 days (worded as an estimate, with nutrition named as the bigger lever), and a finisher on full-body / leg days when the session has time to spare. A weight-loss phase keeps resistance first. No readings, too few readings, or adaptation turned off → the recommendation says so and uses training history only. Forge has no heart-rate, HRV or sleep data, so it never claims to know your recovery from them. Not medical advice.
- **Upper Body / Lower Body**: their own templates. Upper: a horizontal press, a row and a vertical pull anchor it, then an overhead press, side delts and one biceps and one triceps exercise; extra chest, rear-delt or arm work only when the budget has room, and no more than two chest exercises. Lower: a squat and a hamstring hip hinge (RDL-type; a hamstring curl when hinges are restricted) anchor it, then a hip thrust / bridge, single-leg work and calves — quads, hamstrings, glutes and calves every time, no core filler (Legs keeps its own template).
- **Exercise count** (`countMode`, default *Auto*): each session gets a hard-set budget by type (e.g. full body 16–22, upper 17–23, lower 15–21, a single-area day 12–17), scaled by experience, session demand and the time available (sessions over 45 minutes get a little more volume — at most a couple of sets above the type's range; 60+ minute sessions may add a set to compounds toward the time, up to about 26 hard sets; 25 minutes or less needs only 3 exercises). Slots are taken in rank order — the type's main lifts, then one slot for every area the type promises, then the rest while they fit the budget and add something (an area that already has plenty of sets in this session is skipped, and so is optional work for muscles still recovering). So four substantial exercises can be a complete plan, and seven or eight only appear when the type and budget call for them. *Fixed* (Settings → Exercises per workout, or Generate → Exercises) keeps the old exact count; *Fit to duration* is still in More options.
- **Supersets** always share one set count. Generated pairs are reconciled to the larger count, capped at 3 when a member is a burnout / drop / build-up finisher; changing sets or intensity of one member moves its partners; a locked member's count wins; duration trimming and fatigue volume cuts remove a whole round. During a workout *Add a round* / *Remove a round* applies to every exercise in the superset (logged sets are never deleted), *Move* moves the whole superset, and *Replace exercise* keeps the sets already logged as a finished entry while the replacement takes over the remaining rounds (a cardio replacement leaves the superset). Plans and workouts saved by older versions are reconciled on load.
- **Workout composition**: full-body plans balance coverage across the week — a squat / press / pull slot steps aside when those muscles are already at their weekly target or still recovering, and the slots for muscles that are behind move up. Short notes explain the plan (“Back is due for more weekly volume.”, “Your last session emphasized pushing movements…”).
- **Exercise choice**: adds movement-pattern recency, how often an exercise was done in the last 14 days, progress trend (rising estimated strength is kept in rotation), near-duplicate penalties, and learned skips/removals (needs 2+ misses before anything changes). Instead of always taking the top score it samples among near-best candidates.
- **Intensity**: heavy / regular / burnout / standard plus **drop** and **build-up** sets are drawn from configurable odds (Settings → Intensity; defaults 7 each). Build-up sets favour compound lifts early in the session; drop sets favour isolation (especially cable / machine) work near the end and never go on spinal-loading, explosive, free-weight squat / hinge / lunge or advanced compound lifts; burnouts are also kept off those loaded lifts. Caps per workout: drop and build-up at most one each and two together (7+ exercises), and all techniques together at most ~60% of the exercises. Because suitability and these caps apply after the odds, the share you see is lower than the slider's percentage (default 7 → about 3–4% of exercises; one appears in roughly a fifth to a third of workouts depending on length); 0 always means never. A pattern identical to your last two workouts of that type is redrawn. Fixed mode has drop / build-up counts too. Stage counts and sets can be edited in the plan before starting, and every stage is editable during the workout.
- **Weight progression**: weight goes up only when the top of the range is confirmed — the previous session at that weight was also at (or one rep from) the top, it was rated easy, or every set overshot by 3+ reps. Repeated Hard ratings hold the weight, a 3-week-old comparison becomes a check-in, a declining trend backs off, and a big relative dumbbell jump (>20%) asks for two extra reps first. The *Why* lists the recent sessions. Weights still change only when you tap Apply.

## Set types, techniques and like-for-like progress

Forge keeps four things apart: the **exercise**, its **variation** (knee push-up, reduced range…), the **set type** (heavy, regular, burnout, standard, drop, build-up) and the **technique** — *how* the reps are done. Techniques coexist with set types (Regular + slow negatives, Heavy + pause reps, Burnout + rest-pause). The shared model is in [`docs/ENHANCEMENT_CONTRACT.md`](docs/ENHANCEMENT_CONTRACT.md).

| Technique | Parameters | Logged as |
|---|---|---|
| Slow negatives | lowering seconds | the plain set |
| Pause reps | pause seconds, bottom / middle / top | the plain set |
| Tempo reps | down–pause–up–top seconds (e.g. 3-1-1-0) | the plain set |
| Partial reps | lengthened / shortened / half / top / bottom | the plain set (kept out of records and strength estimates) |
| Rest-pause | mini-sets and the rest between them | the set plus compact mini-set rows (same weight) |
| Mechanical drop set | the sequence of variants (e.g. incline → flat → decline) | the set plus a mini-set row per variant |
| Drop set | stages | the existing staged **drop** set type |

- **Choosing:** plan row menu → *Technique* (unsuitable techniques are disabled with the reason; parameters are editable), the exercise menu during a workout, or per set (*Skip this set* / *Change*). Saved workouts: History → workout menu → *Edit techniques*. Logging a plain set is still one tap; the technique shows as a tag with its cue.
- **Generation:** techniques are added sparingly and only where they suit the exercise (rep-based strength work; never on cardio, timed holds, explosive lifts or drop / build-up sets; rest-pause, partials and mechanical drops never on spinal-loading or fatigue-risky lifts), usually at most one per workout. Settings → Intensity → *Advanced techniques*: Off / Rarely / Sometimes (default, about a third of workouts for an intermediate lifter) / Often. Techniques never change a set type's sets, rep range or rest; the time estimate includes them.
- **Like-for-like history:** placeholders, *Last time*, recommendations, records, the Progress improving / declining counts, charts and the body-composition strength signal compare a set only with the same set type and technique. A Regular set's suggested weight comes from earlier Regular sets — never from a Heavy one. When only other kinds of sets exist, the recommendation is a labelled estimate (~ from your estimated 1-rep max), never called an increase or a decrease. A different technique or tempo is flagged rather than compared. Sets logged before set types existed are kept and shown as *no set type*; nothing is invented for them.
- **Records:** overall records plus *Best by set type*. Partial reps and rest-pause / mechanical-drop mini-sets never set a weight, rep or 1RM record; mini-sets do count toward volume.
- **About this workout:** every generated plan explains, in a few sentences built from the exercises actually in it, what it trains and with what emphasis (strength / hypertrophy / endurance / mixed), why the exercises go together (movement patterns, supersets — described as they were actually paired) and what to focus on (heavy sets, finishing burnouts, each technique with its parameters). It is rule-based and updates when you edit the plan.

## Bodyweight library

Everything tagged *No equipment* needs only your body and the floor. Exercises that need a wall (wall sit, wall handstand push-up), a towel or sliders (slider curls) or a foot anchor (Nordic curls) list that as equipment, so they never appear in a no-equipment plan. Existing profiles keep those three items ticked on upgrade.

The 59 added exercises were checked against r/bodyweightfitness progressions, GMB / Breaking Muscle squat ladders, ACE Fitness (prone Y-T-W series) and coaching write-ups of the Hindu, dive bomber, sphinx and tiger-bend push-ups. The primary muscle is the one that limits the set: pseudo-planche push-ups and planche leans are front-delt primary, sphinx and tiger-bend push-ups triceps primary, with chest secondary.

| Group | Added (all equipment-free) |
| --- | --- |
| Chest (12) | Push-up bottom hold (isometric at the stretched position); close-grip, staggered-hand, typewriter, one-arm, Hindu, dive bomber, explosive and clap push-ups; Spiderman and T push-ups; palm-press chest squeeze (isometric adduction — the no-equipment “fly”) |
| Shoulders (7) | Pseudo-planche push-up, planche lean, dolphin push-up, pike shoulder tap, prone Y-T-W raise, freestanding handstand hold and push-up (skills, de-prioritised unless you're advanced) |
| Back (6) | Superman raise, prone swimmers, reverse snow angel, prone floor pulldown, back widow, reverse plank |
| Arms (5) | Sphinx and tiger-bend push-ups, floor (crab) dip, self-resisted curl, leg-resisted curl |
| Legs (16) | Bodyweight squat, split squat, forward / reverse / walking / curtsy / jump lunges, shrimp and pistol squats, calf raise, frog pump, donkey kick, side-lying abduction and adduction, bridge walkout, broad jump |
| Core (10) | V-up, flutter kicks, windshield wipers, hollow rock, bodyweight Russian twist, side-plank hip dip, bear plank, plank shoulder tap, floor L-sit, sit-up |
| Conditioning (3) | Tuck jump, plank jack, crab walk |

Instructions, modifications and progressions were also added to the existing bodyweight exercises (push-up, wide and diamond push-ups, pike push-up, planks, bridges, leg raises…). **Limits:** without anything to pull on, back training is extension, scapular and isometric work — no floor exercise replaces rows or pull-ups. Bodyweight biceps work is self-resisted and light. There is no honest floor-only side-delt exercise. Uneven push-ups need an object under one hand, so the staggered-hand push-up is the floor version.

**Chest diversity, honestly:** without equipment, chest training is horizontal pressing plus isometrics. The library covers the distinct stimuli that exist — bilateral and close-grip pressing, unilateral loading (staggered, archer, typewriter, one-arm), arcing presses (Hindu, dive bomber), power (explosive, clap — at most one per session), anti-rotation (T, Spiderman), lengthened isometric (bottom hold) and isometric adduction (palm press) — but most are push-up family movements, and Forge doesn't pretend otherwise.

**How much bodyweight work?** There is no fixed share. A no-equipment exercise is chosen freely when nothing you own does the same job (same muscle and movement), for core and conditioning, and when it's hard enough for you. It steps back only when an equivalent loaded exercise is available *and* the bodyweight version is below your level. So a beginner sees more bodyweight squats than an intermediate with dumbbells, and notes like “I prefer bodyweight” shift it further.

**Data:** version 7 adds `notes`, `forgotten` and `trials` to the `learn` store (standing exercise notes, dismissed note signals, and your answers on which joint-friendly modifications work), and makes wall / towel / foot anchor explicit equipment (kept ticked for existing profiles), and adds `variation` / `ownRest` / `ownRest` on plan and workout items. Nothing existing is rewritten.

## Home Screen widget (iPhone, via Scriptable)

Home Screen widgets (small, medium, large) and Lock Screen widgets show up next, recovery, this week, your last workout and today's protein. Forge hands a
small summary to the free Scriptable app on the phone, which draws the widget. Nothing is uploaded, and no Mac or
account is needed. It says "Not updated today" rather than showing an old suggestion or yesterday's protein as today's. Setup is in **Settings → Home Screen
widget**; how it works, its limits and the device checks are in [docs/WIDGET.md](docs/WIDGET.md).

## Apple Health sync (RENPHO)

> **Status: working on a real iPhone (first device test, 30 Nov – 1 Dec 2026).** Confirmed on the device: installing the signed shortcut, the token import question, Apple Health access (with *Allow Sharing Large Amounts of Data* on), creating the secret gist with the full history of all four types, connecting Forge with *Paste link*, and a real RENPHO weigh-in arriving in Forge through the *RENPHO → Is Closed* automation (the daily gist-update path). Not yet confirmed: the 9 PM backup automation, a deleted-gist recovery, and an expired-token notification.
>
> Lessons from the device test, now built into the generator and its tests: iOS's *Find Health Samples* takes **one type per action** (a multi-type filter silently fell back to Steps), fixed choices and comparison text must be **encoded values** (plain strings showed up empty), and a **token pasted with a stray line break** makes iOS drop the Authorization header, so GitHub answers *Requires authentication* — paste the token with GitHub's copy button.

### Set up Apple Health sync (iPhone only, ~5 minutes)
1. **GitHub token:** github.com → Settings → Developer settings → Personal access tokens → *Fine-grained tokens* → **Generate new token** ([direct link](https://github.com/settings/personal-access-tokens/new)). Any name · longest expiry · *Account permissions* → **Gists: Read and write** · nothing else → Generate → **Copy**.
2. **Install the shortcut:** in Safari open **https://sdrucker6637.github.io/Workoutsite/shortcuts/Forge-Health-Sync.shortcut** (or Forge → Progress → Body → *Connect* → **Get the shortcut**) → **Download** → tap the downloads arrow → tap the file → Shortcuts opens → **Add Shortcut** → paste the token when it asks.
3. **Run it once:** Forge → Progress → Body → *Connect* → **Run it once** (or tap the shortcut in Shortcuts) → iOS asks for Health access → **Turn On All** → **Allow**. You get *Forge Health Sync: connected*; the gist link is now on your clipboard.
4. **Connect Forge:** back in Forge's *Connect* sheet → **Paste link**. Your history imports.
5. **Automation 1 — after weighing in:** Shortcuts → **Automation** tab → **+** → **App** → **RENPHO** → tick **Is Closed** (untick *Is Opened*) → **Run Immediately** → **Next** → **Forge Health Sync**.
6. **Automation 2 — evening backup:** **+** → **Time of Day** → **9:00 PM**, *Daily* → **Run Immediately** → **Next** → **Forge Health Sync**.

iOS doesn't let a shortcut, link or website create automations, so steps 5–6 are manual. After that: weigh in with RENPHO open, leave RENPHO, open Forge.

### If something goes wrong (rollback)
- **Stop syncing, keep everything else:** Forge → Settings → *Apple Health & adaptive training* → turn off **Adaptive training** (workouts ignore body data), and/or open *Apple Health (via Shortcuts)* and clear the gist link → *Save & sync* (Forge stops checking). Delete or disable the two automations in Shortcuts.
- **Remove imported measurements only:** Settings → *Remove body data*. Workouts, food, manual weigh-ins and settings are untouched (Apple Health samples live in their own store, `health`).
- **Undo the deploy:** revert the merge on `main` (`git revert -m 1 <merge commit>` and push). GitHub Pages redeploys the previous version; data already on the phone is kept — the store only ever adds the `health` section.
- **Before testing,** Settings → *Export backup* gives you a restorable copy of everything.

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
- **Forge never sees the token.** It only needs the gist's *link* and reads it with an anonymous, credential-free request. There is no token, `Authorization` header or GitHub write code anywhere in Forge. If you paste something that looks like a token (`ghp_…`, `github_pat_…`, `?token=`, `user:pass@`) into Forge, it is refused and not stored. Tests check that backups contain no token or auth header.
- **The token lives only in the shortcut.** You paste it once, when you add the shortcut (an *import question*); iOS stores it inside the shortcut on your iPhone (and in iCloud if Shortcuts sync is on). The published `.shortcut` file contains no token — a test checks this. Give the token the single permission *Gists: Read and write* so a leak can't touch your repositories. **Don't share your installed shortcut** — a shared copy can include the token.
- **A secret gist is unlisted, not private.** Anyone who has the link can read your measurements. Forge's backups contain the gist link (not the token), so treat backup files as private too.
- **GitHub keeps every upload in the gist's revision history.** Overwriting the file does not erase older versions. The **first run uploads your full Apple Health history** of the four types (so setup is one step); later runs send only the newest 20 samples of each type. To remove the history from GitHub after Forge has imported it, delete the gist on github.com and run the shortcut again — it creates a fresh gist with recent samples only and copies the new link for Forge. Your data in Forge is unaffected.
- **No-cloud alternative:** skip the gist entirely. Duplicate the shortcut, replace everything after *Payload* with *Copy to Clipboard*, and use Forge's *Paste measurements*. One tap instead of automatic.

**Is client-side encryption practical? Not with Shortcuts alone.** Encrypting in the shortcut and decrypting in Forge (Web Crypto AES-GCM) would be easy on Forge's side, but Apple Shortcuts has no general-purpose encryption action — it can hash, Base64-encode and password-protect a PDF, none of which Forge can reasonably decrypt. Doing it would need a third-party scripting app on the iPhone, which adds a dependency this project avoids. Obfuscation such as Base64 is not encryption and is not offered as a privacy measure. If you need confidentiality, use the paste route above. (This assessment is from Shortcuts' documented action set; it hasn't been re-checked on the latest iOS.)

### What the shortcut does
Generated by `tools/shortcut/build.js` (82 standard Shortcuts actions, no third-party apps). Each run:
1. Reads **Weight, Body Fat Percentage, Body Mass Index and Lean Body Mass** from Apple Health, newest first — everything on the first run, the newest 20 of each type afterwards. iOS's *Find Health Samples* takes one type per action, so there are four of them.
2. **No samples** (Health access off, or the iPhone was locked) → notification *nothing found in Apple Health*; nothing is uploaded, so the last good upload stays.
3. **Newest sample already uploaded** (you opened RENPHO without weighing in, or the evening backup after a morning upload) → stops silently.
4. Builds the payload Forge expects: a header `forge-health|2|<sent at>|count=<n>|latest=<newest sample>` and one line per sample, `Type|Value|Unit|Start date (ISO 8601)|Source`.
5. **Uploads** with `PATCH api.github.com/gists/<id>`. If there is no gist yet, or it was deleted, it **creates a secret gist** (`POST /gists`), remembers its id, copies its link and shows *connected — paste the link into Forge*.
6. **Failures are visible:** a rejected or expired token → *GitHub token rejected* with GitHub's message; any other GitHub error → *upload failed* with the message. A failed upload is retried on the next run.
7. **Success** → *Sent N Apple Health samples (newest …)*.

It keeps two tiny files in iCloud Drive → Shortcuts: `forge-gist-id.txt` (which gist) and `forge-last-upload.txt` (newest sample sent). If iCloud Drive is turned off on the iPhone, those two steps may fail (unverified) — keep iCloud Drive on for Shortcuts.

**Signing.** iOS installs only *signed* shortcuts, and Apple's `shortcuts sign` works only on a Mac signed into iCloud (a GitHub macOS runner was refused: `In order to do this, you must be signed into iCloud.`). The published file was signed by the free [Shortcuty signing service](https://github.com/Shortcuty/Signing-Server-API-Documentation) from `tools/shortcut/Forge-Health-Sync.unsigned.shortcut` (sha256 `a5fd17b9…`; the file holds no token or personal data). Because a signing service could alter what it signs, the result was then verified independently with `tools/shortcut/verify_signed.py`:
- the certificate chain is leaf → *Apple System Integration CA 4* → *Apple Root CA – G3*, each signature valid, root fingerprint `63343ABF…3E9179` as [published by Apple](https://support.apple.com/en-ie/121728); leaf valid 2026-12-01 → 2027-12-21;
- the archive's ECDSA signature verifies with the leaf key, and its HMAC chain covers every byte of the payload;
- the payload is a single `Shortcut.wflow` identical to the unsigned source in all 82 actions and every parameter; the only difference is `WFWorkflowClientVersion` (stamped by Apple's tool);
- it contacts only `api.github.com`, has no scripting / open-URL / run-shortcut actions, and nothing token-like.
`shortcuts/Forge-Health-Sync.shortcut.sha256` records the published file (`a915e689…`). Re-check any time: `python3 -I tools/shortcut/verify_signed.py shortcuts/Forge-Health-Sync.shortcut tools/shortcut/Forge-Health-Sync.unsigned.shortcut --lzfse <lzfse binary>`. Not verifiable here: certificate revocation status, and whether iOS still imports it after the leaf certificate expires (re-sign and re-verify if needed). With a Mac, `tools/shortcut/sign-on-mac.sh` signs it with your own Apple ID instead.

### What's tested where
| Checked | How | Status |
|---|---|---|
| Shortcut logic: first run, history, gist creation, silent skips, incremental uploads, two weigh-ins a day, expired token, no Health access / locked phone, deleted gist, GitHub errors, notifications | `tests/shortcut.test.js` runs the generated actions against mock Apple Health + mock GitHub | Simulated — passes |
| Payload matches Forge's importer; no duplicates on repeated syncs; kg, decimal-comma and fractional body-fat variants | Same test, importing every upload through Forge's real `B.sync` | Simulated — passes |
| Gist is secret | The create request omits `public` (GitHub's default is secret) | Simulated — confirm on github.com |
| Token never in Forge, its storage, backups, sync log, the gist, notifications or the published file | `tests/shortcut.test.js`, `tests/body-ui.test.js` | Passes |
| Mac script: feature branch only, checksum, rebuild cross-check, iCloud message, output on Desktop | `tests/sign-script.test.js` with stand-in macOS commands | Simulated — passes |
| Forge: install link only when the signed file exists, Run-it-once link, Paste link, sync on launch / return to foreground | `tests/body-ui.test.js` (browser) | Passes |
| Published file is Apple-signed and unaltered (chain, signature, HMACs, payload = source) | `tools/shortcut/verify_signed.py` | Passes |
| iOS imports it, reads every action as generated (most likely to need a fix: *Find Health Samples*' type filter), asks the token question | — | **Needs your iPhone** |
| What Apple Health returns for RENPHO data; automations firing | — | **Needs your iPhone** |

### Review of the trigger and permissions
- **"RENPHO → Is Closed"** fires when you leave RENPHO (switching apps or going to the Home Screen), which is right after a weigh-in — the right moment. Known gaps, each covered: if you leave RENPHO **before** it has written the reading to Health, that run uploads nothing new; RENPHO writes it the next time it's open, and the next close or the evening backstop uploads it. If the phone **locks** with RENPHO open, the close trigger may not fire until later; the backstop covers that. It also fires when you open RENPHO without weighing in — the shortcut stops silently when the newest sample was already sent.
- **Health permissions:** iOS never tells an app that *read* access was denied — Find Health Samples just returns nothing. So denial looks identical to "no data". The shortcut turns that into a visible notification instead of an empty upload. **Health data is unavailable while the iPhone is locked**, which is why the time-of-day backstop may occasionally find nothing; the shortcut then uploads nothing, so good data is never overwritten.
- **Latest measurements:** sorting Latest First with a limit always includes the newest samples. 20 per type covers about the last 20 weigh-ins. If uploads stop for longer than that, Forge flags a **possible gap** (the oldest reading in the upload is newer than the newest one it already had) and asks you to fill it once (delete `forge-last-upload.txt` and `forge-gist-id.txt` in iCloud Drive → Shortcuts and run the shortcut: it sends the full history to a new gist; or use *Paste measurements*).
- **Rate limits:** Forge reads the gist anonymously. GitHub allows 60 such requests per hour per network address, so Forge checks at most once a minute (on open, return to foreground and reconnect). If the limit is hit, Forge shows when it resets and keeps your data.

### How Forge syncs
- Checks the gist **when Forge launches and every time it returns to the foreground** (iOS reports this through `visibilitychange`; `pageshow` and `focus` are also handled), and when the network comes back — at most once a minute. An unchanged payload is skipped by fingerprint; new samples are merged; nothing is re-imported.
- **Duplicates:** same type, timestamps within 90 s, same value → one reading. Two different weigh-ins on the same day are both kept and averaged for that day. Original timestamps are preserved.
- **Fallbacks:** *Sync now*, *Paste measurements*, or a `#health=<payload>` link when using Forge in Safari. Accepted formats: the line format above (`|`, `;` or tab separated) or JSON `{ "samples": [{ "type", "value", "unit", "date", "source" }] }`.
- Implausible values, unknown types, unreadable or future dates are skipped and counted — never guessed.

### Diagnostics
Progress → Body → **Diagnostics** (also Settings → Apple Health & adaptive training → Sync diagnostics) shows each stage separately, with a specific error where one failed:

| Stage | What it shows | Typical errors |
|---|---|---|
| 1 · Apple Health (read by the Shortcut) | Newest sample the shortcut found, how many, by type | 0 samples (permission off or phone locked); shortcut still on header v1 |
| 2 · Shortcut → gist upload | When GitHub last updated the gist; when the shortcut ran | No upload for over 3 days (automation not running, token expired) |
| 3 · Forge reads the gist | Last check, last successful check | Network/content blocker, gist not found, rate limit with reset time, unreadable response |
| 4 · Forge import | When new data was last imported and how many measurements; last payload's read / new / duplicate / skipped counts with reasons; what's stored | Possible gap in readings; unreadable lines |

A list of the last 12 checks is kept for troubleshooting. None of this includes measurement values, the gist link or any token.

### Real-iPhone validation checklist
Run these on the iPhone with Forge installed from the deployed site (home-screen app), and keep Forge's Diagnostics open to compare. The integration should only be called working once every step passes.

1. **Install:** open the shortcut file → Shortcuts shows *Add Shortcut* with the token question. If iOS says it can't open it, the file isn't signed (see *Signing*).
2. **Actions mapped:** open the shortcut in the editor and check *Find Health Samples* lists the four types with *Any*, sorted *Latest First*. (This is the action most likely to need a tap to fix if iOS reads the generated filter differently.)
3. **First run:** allow Health access → *connected* notification; the clipboard holds a `gist.github.com` link; the gist on github.com is **Secret** and contains your history.
4. **Connect:** Forge → *Paste link* → toast *Imported N*; Diagnostics stage 1 shows the same sample count as the shortcut's notification; the newest weight and time match Apple Health (check lb/kg and body fat %).
5. **Denied permission:** turn Shortcuts' Health access off (Settings → Health → Data Access & Devices → Shortcuts), run it → *nothing found* notification, gist unchanged. Turn access back on.
6. **Weigh-in → trigger:** weigh in with RENPHO open, wait for the reading, leave RENPHO → *Sent …* notification within seconds.
7. **Import on launch:** force-quit Forge, open it → the new reading imports.
8. **Import on return to foreground:** with Forge in the background, weigh in again, leave RENPHO, switch back to Forge (no relaunch) → the new reading imports.
9. **No duplicates:** run the shortcut again → it stops silently; reopen Forge → counts unchanged.
10. **Two readings in one day** → both listed in Recent Apple Health readings; the day's chart point is their average.
11. **Left RENPHO too early:** step on the scale and leave RENPHO immediately → note whether the reading reaches Health; confirm it arrives after the next RENPHO open/close or the evening backup.
12. **Locked phone backup:** let the 9 PM automation fire while locked → at most a *nothing found* notification; the gist keeps the last good upload.
13. **Token failure:** temporarily change the token inside the shortcut → *GitHub token rejected*; Forge stage 2 eventually warns. Restore it.
14. **Deleted gist:** delete the gist on github.com, run the shortcut → *connected* with a new link → *Paste link* in Forge → only new readings are added.
15. **Offline:** airplane mode, open Forge → no crash, last data shown, offline message; reconnect → it syncs.

### Heart & activity (Apple Watch) — informational only
Forge can show **resting heart rate**, **daily active energy** and a summary of **workouts recorded by the watch** (Apple Watch Series 3 and later) in Progress → Body → *Heart & activity*. It is context only: **nothing here changes generated workouts, weights, sets, reps or intensity** (a test generates workouts with and without this data from the same seed and checks they're identical), Forge never labels a single reading, and it isn't medical advice. Research, sources and what still needs a device test: `docs/BIOMETRICS_RESEARCH.md`.

**Why it doesn't use the gist.** A secret gist is readable by anyone with its link and GitHub keeps every revision. That was accepted for scale data; a continuous heart-rate and activity history is more sensitive, so the Forge Health Sync shortcut is **not** changed to upload it. Instead a separate **Forge Biometrics** shortcut has **no network actions at all** — it copies the data to the clipboard and you paste it into Forge. (If you choose to put biometric lines in your own gist, Forge imports them, but nothing in this project puts them there.)

**Set it up (iPhone):** the generated file is `tools/shortcut/Forge-Biometrics.unsigned.shortcut` (21 standard actions; sign it like the sync shortcut before iOS will import it), or build it by hand in Shortcuts:
1. **Find Health Samples** → Type *Resting Heart Rate*, Sort *Start Date*, *Latest First*, Limit **400**.
2. **Repeat with Each** (those samples) → **Text** `RestingHeartRate|`*Value*`|`*Unit*`|`*Start Date (ISO 8601, include time)*`|`*Source* → **Add to Variable** *Lines* → End Repeat.
3. **Find Health Samples** → Type *Active Energy*, **Group By Day**, *Latest First*, Limit **120**.
4. **Repeat with Each** → **Text** `ActiveEnergy|`*Value*`|`*Unit*`|`*Start Date (ISO)*`|`*Source*`|end=`*End Date (ISO)* → **Add to Variable** *Lines* → End Repeat.
5. **Count** *Lines* → if 0: **Show Notification** "nothing found" and **Stop**.
6. **Combine Text** *Lines* with New Lines → **Text** `forge-bio|1|`*Current Date (ISO)*`|count=`*Count* + new line + *Combined Text* → **Copy to Clipboard** → **Show Notification**.

Run it (allow *Resting Heart Rate* and *Active Energy*), then Forge → Progress → Body → **Paste heart & activity** (the same *Paste measurements* box — body and heart lines can be mixed). Re-running and re-pasting only adds what's new.

**Payload** (fields separated by `|`, `;` or tab; extra fields are `key=value`):
```
forge-bio|1|<generated ISO>|count=<n>
RestingHeartRate|58|count/min|2026-12-04T06:10:00-05:00|Apple Watch
ActiveEnergy|512.4|kcal|2026-12-04T00:00:00-05:00|Apple Watch|end=2026-12-05T00:00:00-05:00
ActiveEnergyDay|512.4|kcal|2026-12-04|Apple Watch
Workout|45.5|min|2026-12-04T17:30:00-05:00|Apple Watch|end=2026-12-04T18:15:30-05:00|kcal=310|avgHr=128|kind=Traditional Strength Training
HeartRate|112|count/min|2026-12-04T17:40:00-05:00|Apple Watch
```
- Type names are case/space-insensitive, HealthKit identifiers work. Units: bpm, count/min, count/s; kcal, Cal (= kcal), kJ, J; min, s, h or `h:mm:ss`. Decimal commas are accepted. A bare `YYYY-MM-DD` is a local day.
- An `ActiveEnergy` line spanning ≥ 20 h (what *Group By Day* returns), a bare date or `ActiveEnergyDay` is a **daily total**; shorter lines are raw samples, summed per local day and marked partial. Per day the **larger total wins** (a total grows through the day; re-importing an older payload never lowers it). Today is excluded from averages.
- **Workouts** aren't in the shortcut: stock Shortcuts may not offer them as a Health sample type (check on your iOS). Any `Workout` line you paste is stored separately from daily activity (its energy is never added to the day's total). Without `avgHr`, an average is computed from `HeartRate` lines inside the workout in the same paste (≥ 3 samples); heart-rate samples themselves are not stored.
- JSON also works: `{ "samples": [{ type, value, unit, date, end, source }], "workouts": [{ start, end, durationMin, kcal, avgHr, kind, source }] }`.
- Duplicates: resting HR within 90 s is the same reading (a changed value updates it); daily energy by local day; workouts by start time within 2 min (later imports fill in missing energy/heart rate). Missing or unreadable dates, future dates, unknown units and implausible values (resting HR outside 25–150, a day over 8000 kcal or 0 kcal, a workout over 12 h…) are skipped and counted, never guessed.

**What Forge shows:** latest resting HR; 7-day average against a baseline from the 90 (or 28) days *before* that week; a long-term trend (robust Theil–Sen slope; needs ≥ 14 days spanning half the window, otherwise "not enough data"; a direction only when the change is ≥ 2 bpm and clearly above day-to-day scatter); active energy per day (7 / 28-day averages, weekly bars); watch workouts in the last 28 days (count, minutes, energy, average HR where recorded). Observations are neutral, e.g. "Your 7-day average resting heart rate is 3 bpm above your 90-day baseline (64 vs 61 bpm)."

**Storage, backups, removal:** `WT.db.health.bio = { rhr, daily, workouts }`, separate from body samples. Backups include it (and no token); merge restores de-duplicate it. Settings → *Remove heart & activity data* deletes only this; *Remove body data* leaves it. `WT.bio.context()` returns `null` without data, else `{ rhr, activity, workouts, sentence }` for one optional informational sentence elsewhere.

**Needs the iPhone / Watch:** that the generated *Group By Day* setting is read (else set it by hand), the Unit strings iOS returns, whether *Workouts* is a selectable type, and installing the (to-be-signed) shortcut. Tests: `node tests/biometrics.test.js` (parsing, dedupe, trends, gist path, backups, generation unchanged, and the shortcut run against mock Apple Health), `node tests/biometrics-ui.test.js` (browser).

### How body data changes your training
`js/health.js` computes sustained trends (robust Theil–Sen slope over 4 weeks; needs ≥ 6 weigh-in days spanning ≥ 2 weeks; the change must beat both a minimum meaningful amount and the day-to-day noise, and the latest half of the window must agree) and compares them with your strength trend (each lift's last 3 weeks vs the 5 weeks before, ±3 % = stable; like-for-like only — plain sets of ≤ 12 reps, burnout and drop/build-up sets excluded, because Forge's randomized intensities would otherwise look like strength changes).

| Pattern | What Forge does |
|---|---|
| Weight ↓ and lean estimate ↓, strength holding | Treated as likely BIA variability; resistance-first, no extra cardio, no changes |
| Weight ↓ and lean estimate ↓, strength falling or unknown | Muscle-retention mode: resistance-first, slightly higher heavy-set odds, no added cardio; recovery adjustments if strength is falling |
| Weight stable, body fat ↓ | Recognised as recomposition — not a plateau; no changes |
| Body fat ↓, strength stable/up | "Current approach appears effective"; no changes |
| Weight ↑ and body fat ↑ | A short, standard-intensity conditioning finisher in full-body and leg sessions — added only when the session has time to spare, never in place of lifting sets, never extra workouts — capped so runs + finishers in 7 days never exceed your planned runs + 1; none while fatigued; flags low consistency |
| Strength declining across lifts, or repeated missed rep targets — **with** regular recent training | ~15 % less volume, fewer heavy/burnout sets, load increases held on lifts that aren't themselves improving (the original suggestion is shown). Misses right after a load increase don't count. |
| Strength dipping after missed sessions | Called out as missed training, not fatigue — no volume cut |
| A muscle group lagging the others on 2-week volume (relative to the median group, so training less often overall changes nothing) | Its optional slots rank higher within the workout type's template (push stays push; Custom and single-muscle workouts are untouched) |
| Not enough data | Says so; no body-based adjustments |

Adjustments only reshape what the existing generator already does — templates, equipment, restrictions, favorites, swaps, locks, supersets and intensity settings all still apply. Turn adaptation off in Settings → Apple Health & adaptive training, or per workout with *Generate without adjustments*. Not medical advice.

## Overall progress (fitness intelligence)

A compact panel on Home, directly below the workout recommendation, that reads all of your logged data together: food, weight, body composition, workouts, muscle balance, strength and recovery signals. It is visual first, with text for context.

- **At a glance:** a status ring (one segment per area: green improving / on track, amber needs focus, blue steady, grey needs data), a headline and one sentence; six area tiles, each with its status, one key number and a micro-visual (weight and body-fat sparklines, a 7-day protein row, muscle-group bars, lift direction dots, sets this week vs a typical week); and the top two suggestions as cards with one bar and one number each (for example average protein against the target).
- **Charts & details:** the action plan (each step with its metric, a one-line reason and a shortcut); weight, body-fat and lean-mass charts for the last 8 weeks with the 4-week trend (measured points solid, estimates hollow, calculated lean dashed); protein for each of the last 7 days (at target / under / not logged / possibly incomplete), today so far, and the 4-week average against the target; strength sessions per week against your plan, sets per muscle group against their targets, and comparable lifts; recovery stats from your training logs, kept apart from imported resting heart rate (labelled *Imported resting HR*: the source column of a paste is free text, so Forge doesn't name a device). The protein target is the one in Settings, shown the same everywhere; “at target” means within 10% of it (e.g. ≥ 135 g for 150 g), the same band the Food screen uses. The full written analysis (trajectory, goal alignment, each area's evidence, notes by horizon) sits behind **Full analysis**.
- **When there isn't enough data** a chart is replaced by a small bar showing progress toward what it needs (for example *4/6 days*), never an empty chart or a zero. Forge has no numeric weight or body-fat goal, so those charts have no goal line; protein and sessions show their targets.

**How it decides.** The rules are fixed and every number comes from your own data. There is no AI model or network call, and it runs on your device. The rules are in `js/intel.js` (`WT.intel.RULES`, `WT.intel.THRESHOLDS`), `js/intel-training.js` and the contract in [`docs/INTEL_CONTRACT.md`](docs/INTEL_CONTRACT.md). Some examples:
- Weight down and lean mass down with inconsistent protein leads to *hit your protein target*. If strength is holding at the same time, the lean-mass dip is treated as scale variability.
- Weight stable and body fat or waist down is recognized as **recomposition**, not a plateau.
- Consistent training with inconsistent protein puts nutrition first.
- Lifts declining while you train as planned leads to a check of recovery and nutrition. With fewer sessions than planned, it suggests *consistency* and never also *take a lighter week*.
- A muscle group well below its weekly set target (only once there is enough training history) leads to a focus suggestion for future workouts.

**Areas and what they need:**
- **Weight:** the 28-day trend uses the same robust trend test as Progress → Body. The pace is judged against your goal as % of bodyweight per week (fat loss 0.5–1 %).
- **Body composition:** body fat, lean mass and waist. Scale body-fat and lean values are labelled estimates, and a change must beat their noise.
- **Nutrition:** logged days only. A day with nothing logged is *not logged*, never 0 kcal, and near-empty days are set aside. Calories are judged only if you set a calorie target.
- **Workout balance:** sessions per week against your plan, sets per muscle group, upper/lower and push/pull.
- **Strength:** like-for-like lifts over the last 3 weeks against the 5 before, with ±3 % counting as stable. Logged weights don't record their unit, so switching lb ↔ kg in Settings would look like a 55 % drop or a 120 % jump. When several lifts change by about that factor at once (or your only loaded lift does), Overall progress treats it as a unit switch: it compares only the weights after that point and says so. The older strength views in Progress and Body don't have this guard yet.
- **Recovery:** training streaks, volume spikes, effort ratings and missed rep targets. Forge has no sleep or HRV data, so this is never more than *limited*. Resting heart rate is shown as context only and never triggers a suggestion on its own.

**Confidence.** Each area is *sufficient*, *limited*, *insufficient* or *unavailable*. An area without enough data makes no claims and no suggestions, and the panel says what would help. A day without a logged session is never called a missed workout.

**Your goal.** There is no separate goal setting. Forge reads your existing goals (Settings → profile goals) and uses the first line that clearly names a direction, such as *reduce body fat*, *build*, *strength* or *maintain*. The expanded view shows which line it used. Change your goals and the next assessment adapts.

**When it updates.** The assessment is stored on this device in `intel` inside your data. It is included in backups, and nothing about it changes generated workouts. It is recalculated only when relevant data changes (food, weigh-ins, workouts, heart data, goals or targets). Overall progress never saves just because Home was viewed: a new assessment is saved together with the data change that caused it. "Assessed …" shows when that last happened. On a new day without new data, the earlier conclusions stay, and only the daily notes refresh. Suggestions keep their start date while they still apply, and drop off when your data shows they're resolved. A history of up to 180 daily snapshots is kept.

Tests: `node tests/intel.test.js` (scenarios, invariants, persistence, migration, import, performance; also run with `FORGE_TEST_TIME=00:10` / `23:50`) and `node tests/intel-ui.test.js` / `node tests/intel-visual-ui.test.js` (browser).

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
3. After about a minute the site is live at `https://sdrucker6637.github.io/Workoutsite/` (the path is case-sensitive).
4. On your iPhone, open that URL in **Safari** → **Share** → **Add to Home Screen**.

Netlify Drop (drag the folder onto app.netlify.com/drop) and Cloudflare Pages also work and are free.

**Updating:** after changing files, bump `VERSION` in `sw.js` so installed copies fetch the new version.

> Data is stored per browser and per origin. The home-screen app and the Safari tab keep **separate** storage on iOS. Use Settings → Export / Import to move data between them, and export a backup now and then.

## Tests

```bash
node tests/engine.test.js                          # generator, intensity statistics over 3,200 workouts, progression, PRs, import/export (≈37k assertions)
node tests/e2e.test.js                              # full browser flow (needs Playwright)
node tests/features.test.js                         # exercise demonstrations + More options panel
node tests/settypes.test.js                         # drop sets, build-up sets, plain set types unchanged
node tests/nutrition.test.js                        # food parser, brands, ambiguity, library, estimates, trends, migration, backup
node tests/food.test.js                             # food tracker in the browser: logging, brands, lookup (mocked), favorites, dates, export/restore
node tests/overhaul.test.js                         # food DB integrity, brief examples, preparations, restaurants, recipes, units, learning, meals, migration v6, analytics, insights
node tests/diary.test.js                            # diary in the browser: review/edit/replace/add, saved meals, copy, targets, trends, run & weight, progress filters, layout
node tests/lookup.test.js                           # USDA / Open Food Facts normalizing, caching, failures, barcodes, offline USDA build (mocked network)
node tests/food-search.test.js                      # Starbucks / word order, provider outage vs. empty, fallback, relaxed retry, demo-key budget, estimates, manual entry
node tests/search-ui.test.js                        # browser: search sheet never moves (load / error / empty / estimate), focus, keyboard, iPhone 13 / SE / 320 px / desktop
node tests/scan.test.js                             # browser: ZXing decoding, fake camera, permission denied, manual entry, not-found → label, online search (mocked)
node tests/accuracy.test.js [--report]              # recognition accuracy audit → docs/FOOD_ACCURACY_REPORT.md
node tests/brands.test.js                           # brand → line → variant → flavor → size matching, generated from the catalog
node tests/grocery.test.js                          # branded grocery labels, servings & packages, barcodes, library, online fit, coverage
node tools/coverage.js [--write]                    # branded nutrition coverage → docs/NUTRITION_COVERAGE.md
node tests/recommend.test.js                        # v6 recommendations: weekly balance, variety, drop/build-up assignment, caps, progression, learning, migration
node tests/training.test.js                         # Upper / Lower types, automatic exercise count, matched superset sets, 4-week recommendation
                                                    #   simulations (rotation, no Full Body / Cardio bias), reasons tied to data, body data used honestly
node tests/intel.test.js                            # Overall progress: 6 areas, cross-category rules, confidence, persistence, migration, import, perf
node tests/intel-ui.test.js                         # Overall progress panel in the browser: placement, expand/collapse, phone layout, reload
node tests/intel-visual-ui.test.js                  # Overall progress visuals: charts, tiles, metric cards, missing data, updates, phone/desktop, dark
node tests/meals.test.js                            # ingredients, estimates, recipe integrity sweep, nutrition, diets, migration + achievements
node tests/planner.test.js                          # weekly plan: recipe library integrity, generation + constraints, ingredient reuse, quantity maths,
                                                    #   list consolidation, single-meal regeneration, persistence / migration / import, logging
node tests/plan-ui.test.js                          # browser (phone): plan setup, recipe sheet, swap / alternatives / lock, grocery list, reload
node tests/v6.test.js                               # v6 in the browser: navigation, Record a run, Meal ideas, Achievements, settings, upgrade from v5
node tests/migration.test.js                        # builds realistic data with the previous version (worktree of 5d64e76 on :8766) and upgrades / restores it
node tests/run-migration.js                         # the same, with no setup: extracts the old versions to a temp folder, serves them, cleans up
node tests/offline.test.js                          # service worker: fresh install offline, and updating an installed v5 copy (serves its own files)
node tests/learning.test.js                         # bodyweight library, variations, plan editing, note parsing (+ tests/note-phrasings.json), trials, joints, allocation, quality, demos
node tests/library.test.js                          # library audit: unique names, valid muscles / equipment, flat / incline / decline bench, demo files decode,
                                                    #   no drawing shared by different movements, rejected drawings stay out, generation, swaps, old workouts
node tests/customize.test.js                        # browser: reorder (drag + keys), supersets, variations, no-equipment plans, notes → next plan, history
node tests/body.test.js                             # Apple Health: parsing, dedupe, incremental + failed sync (mocked), averages, trends, every
                                                    #   scenario, generator/progression changes, closed-loop conditioning / volume / balance checks
node tests/shortcut.test.js                         # the generated Apple Shortcut executed against mock Apple Health + GitHub; payloads imported by Forge
python3 -I tools/shortcut/verify_signed.py shortcuts/Forge-Health-Sync.shortcut tools/shortcut/Forge-Health-Sync.unsigned.shortcut --lzfse <lzfse>  # signed file = source, Apple chain
node tests/sign-script.test.js                      # the Mac signing script with stand-ins for macOS commands (branch, checksum, iCloud message, output)
node tests/progression-types.test.js                # set-type / technique-aware history, placeholders, recommendations, records, legacy sets
node tests/progression-ui.test.js                   # browser: a Regular set's weight comes from earlier Regular sets, labels
node tests/techniques.test.js                       # technique registry, suitability, generator frequency and caps, swaps / locks, normalisation
node tests/techniques-ui.test.js                    # browser: choosing, logging, per-set overrides, rest-pause / mechanical-drop minis, history
node tests/tech-edits-ui.test.js                    # browser: technique off / changed / on never loses mini-sets; saved-workout edits update
                                                    #   stored volume and badges only for that session; reload, backup, repeat
node tests/describe.test.js                         # workout descriptions over 360 generated workouts of every type
node tests/describe-ui.test.js                      # browser: About this workout panel, updates after edits
node tests/exercise-how.test.js                     # exercise descriptions: all 247 covered, movement pattern / per-side reps stated, variations distinct, custom + generated
node tests/generator-balance.test.js                # direct trap work, Random session demand, flat/incline vs decline, arms across full-body sessions, weekly direct volume / recovery
node tests/session-ui.test.js                       # browser: Generate → Session → Random (label, regenerate draws again, reload)
node tests/exercise-how-ui.test.js                  # browser (phone + desktop): cards stay clean; tapping an exercise shows its description as bullets
node tests/biometrics.test.js                       # Apple Watch heart & activity: parsing, dedupe, trends, clipboard shortcut (mock Health)
node tests/biometrics-ui.test.js                    # browser: Heart & activity card, paste, removal
node tests/integration.test.js                      # one set through plan → log → records → comparison → repeat → backup → reload,
                                                    #   with legacy history, RENPHO samples and Apple Watch data alongside
node tests/body-ui.test.js                          # browser: Apple Health sync on launch and on return to the foreground (gist mocked),
                                                    #   diagnostics, token refusal, paste, Why-this-workout + override, Home, Settings
node tests/run-browser.js [suite …]                 # every browser suite (except migration) against a real HTTP server it starts itself —
                                                    #   needed for real service-worker, offline and image-loading behaviour
```
The browser tests use Playwright. `tests/serve.js` serves the repository to the browser in-process, so no separate server is needed; set `REAL_SERVER=1` to use one on :8765 instead.
The end-to-end test generates every workout type, swaps exercises, logs a full session, refreshes mid-workout, saves, and checks that the next session shows previous weights and an increase recommendation that is only applied on approval. It also checks the v1 → v2 data upgrade, intensity variety across repeated generations through the UI, the intensity picker, PR detection, the charts, export → wipe → import, persistence after refresh, the theme toggle and offline loading.

## Project layout

```
index.html            app shell
css/app.css           design system (dark/light), responsive layout
js/exercises.js       exercise database (247): muscles, equipment, cues, modifications, progressions, joint demands
js/feedback.js        learning from notes: parsing, decay, preferences, variation choice
js/core.js            taxonomy, default profile, storage, import/export
js/engine.js          history queries, progression, generator, stats
js/charts.js          SVG line/bar charts + rings
js/ui.js              shell, router, sheets, toasts, rest timer
js/views-train.js     Home, Generate, Train (active workout)
js/views-data.js      Exercises, History, Progress, Settings
js/foods.js           original generic food table (typical values per serving)
js/fooddb.js          USDA-based foods with preparations and sizes; homemade recipes
js/restaurants.js     restaurant menus (Chipotle, McDonald's, Chick-fil-A, Taco Bell, Subway, Shake Shack, Panera)
js/lookup.js          online lookup (USDA FoodData Central, Open Food Facts), per-source outcomes, relaxed retry, demo-key budget, cache, barcodes
js/estimate.js        café drinks estimated from their ingredients, with the assumptions listed
js/scan.js            barcode scanner (BarcodeDetector or bundled ZXing), manual entry
js/vendor/            ZXing barcode decoder (Apache-2.0)
js/data/usda.json     optional offline USDA database (built by tools/build-usda.js)
tools/build-usda.js   converts FoodData Central bulk downloads for offline use
js/analytics.js       period filters, strength/cardio/consistency/nutrition/body summaries, insights
js/products.js        branded products with sources, serving sizes and status
js/brands.js          brand catalog: product lines, variants, flavors, package sizes (no nutrition)
js/nutrition.js       food parser, food-log store, trends, guidance
js/views-food.js      Food diary, review/edit/replace sheets, targets, trends, My foods
js/views-progress.js  Progress dashboard, record run / weight / measurement / photo sheets
docs/IMPLEMENTATION_PLAN.md   audit and plan for the nutrition and progress overhaul
docs/FOOD_ACCURACY_REPORT.md  generated recognition accuracy report
docs/BRANDED_MATCHING_AUDIT.md  branded recognition audit, rules and results
docs/NUTRITION_COVERAGE.md      branded nutrition coverage (generated by tools/coverage.js)
tools/coverage.js     coverage report generator
js/ingredients.js     ingredient nutrition database + offline estimator
js/meals.js           kitchen store, recipe composer (formats × flavors), nutrition, logging; meal-plan storage + migration
js/recipes.js         grocery catalog (aisles, units, store packs) and the weekly-plan recipe library
js/planner.js         weekly planner, single-meal swaps, consolidated grocery list, logging
js/views-plan.js      Week plan, recipe sheet and grocery list views
js/achievements.js    achievement definitions, evaluation and celebration
js/views-meals.js     Meal plan screen (tabs) and Achievements screens
js/health.js          Apple Health import/sync, diagnostics, body trends, strength correlation, adaptive plan
tools/shortcut/build.js   generates the Forge Health Sync Apple Shortcut (+ .sha256); sign-on-mac.sh signs it on a Mac
js/views-health.js    Apple Health section of Progress → Body, sync/diagnostics sheets, Why-this-workout panel, Home card
fonts/                Inter (OFL) + license
sw.js, manifest.webmanifest, icons/   PWA
```
