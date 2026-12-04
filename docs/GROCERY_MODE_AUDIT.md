# Grocery Mode (weekly meal plan) — product-quality audit

Scope: `js/recipes.js` (94-item grocery catalog, 42 recipes), `js/planner.js` (planning, list, nutrition),
`js/views-plan.js` (phone UI). Method: I read every recipe line by line. I generated plans in four household
setups (7 days × 2 people with lunch leftovers; 5 × 2 cooking every night; 7 × 4 every night; 6 × 1 every other
night), with 30 seeds each, plus 8 consecutive weeks. I compared them with random weeks drawn from the same
recipes, checked every unit conversion and the raw/dry state of every nutrition source, and drove the list
through check / remove / restore / swap / typed-item scenarios.

Status: **Fixed** = changed in the follow-up commit (with regression tests in `tests/planner.test.js` §9).
**Flagged** = a judgment call or pre-existing data, left as is and explained.

## 1. Critical

| # | Finding | Evidence | Status |
|---|---|---|---|
| C1 | **Plans barely changed with the seed, and half the library was never used.** The search converged on the same optimum every time. | 5-day plans: the same 5 recipes in 28–30 of 30 seeds. 6-day every-other-night plans: the same 3 recipes in 30 of 30. 23 of 42 recipes (paprikash, tacos, spaghetti, chili, cottage pie…) were never chosen. Consecutive weeks followed a fixed 4-week cycle (week 5 = week 1). | **Fixed:** a per-plan random taste, history-weighted rotation (4 weeks of history, decaying penalty) and rebalanced shopping weights. Now 29–30 recipes are used across 30 seven-day plans; 8 consecutive weeks use 32–35 recipes, with at most 1 repeat from the week before. |
| C2 | **The shopping penalty overpowered recipe quality.** Every distinct item cost 0.35 points, and waste was weighted only by how fast the item spoils. A barely-used $1 can of tomato paste counted the same as half a pack of salmon. | Recipes with tomato paste, broth or fresh garnishes scored −5 to −9 on their own; minimal-ingredient dishes (steak bites: 5 items) dominated. | **Fixed:** waste = leftover share × spoil rate × value by aisle (meat 1 … pantry 0.2). The per-item cost depends on perishability. Optimized weeks still need about 4 fewer perishable items than random weeks and waste about 40% less (by grams of perishables left over). |
| C3 | **Avoid list missed ingredients that don't share the word.** | "beef" didn't block sirloin steak bites. "cheese" blocked only 3 recipes (cream cheese), missing cheddar, mozzarella, Parmesan and feta. "scallions" and "prawns" blocked nothing. | **Fixed:** avoid words match the item's name, other names (`a`) and broader words (`kw`: sirloin → beef, cheddar → cheese, shrimp → prawn/seafood, marinara → tomato, pasta → wheat). |
| C4 | **Vegetarian plans could include chicken broth.** | The lentil soup (vegetarian) used the "Chicken broth" item, which had no meat tags; the cod dish put chicken broth in a pescatarian plan. Typing "vegetable broth" merged into "Chicken broth". | **Fixed:** chicken broth is tagged poultry and beef broth meat. A separate *Vegetable broth* item is used by the lentil soup and cod. |
| C5 | **Avoiding "pepper" removed 35 of 42 recipes** because the word matched "Salt and black pepper". | | **Fixed:** salt & pepper and chili flakes match only their own names. "pepper" now blocks the 10 bell-pepper recipes; "black pepper" still blocks seasoned ones. |

## 2. Moderate

| # | Finding | Status |
|---|---|---|
| M1 | **Times were understated for rice dishes** (they ignored boiling the water and resting the rice), so four dishes passed the 30-minute filter wrongly. Fried rice claimed 25 min but needs cooled rice. | **Fixed:** honey-garlic chicken, beef & broccoli and Korean beef 15–20 → 25 min cook (no longer "quick"); egg roll bowl 20; lo mein 20; sausage pasta 25; fried rice 45, with a note that day-old rice makes it a 20-minute dinner. |
| M2 | **Cajun chicken with sweet potato wedges (air fryer):** 1½ lb of wedges in one basket for 12 min would come out undercooked and soggy, and 1½ lb of thighs may not fit in one layer. | **Fixed:** wedges 16–20 min in a single layer (in batches), chicken in batches; cook time 40. |
| M3 | **Steak bites / beef & broccoli:** "sear in a single layer" for 1¼–1½ lb in one skillet will steam the meat grey. | **Fixed:** sear in two or three batches. Honey-garlic chicken: "in two batches if they don't fit". |
| M4 | **Mediterranean cod:** ¼-inch potato slices simmered 15 min *in tomato* — acid keeps potatoes firm, so they'd likely be undercooked. | **Fixed:** potatoes simmer 10 min in broth first, then 10–12 min with the tomatoes; cook time 40. |
| M5 | **A removed item ("I have it") never came back**, even when a swap or more people later needed more of it. | **Fixed:** the amount is stored on removal; if the plan later needs more, the row returns to the list flagged "You marked this as on hand, but the plan now needs more". Ticking it clears the mark. Older data (no amount) keeps the old behaviour. |
| M6 | **Typed items merged into the wrong product:** "avocado oil" → Avocados, "ground chicken" → chicken breasts. | **Fixed:** a catalog name found inside the text only counts if the other words are descriptive ("2 large red onions" → Onions; "baby carrots" → Carrots). Otherwise the item gets its own row. |
| M7 | **Count items under-bought:** 15% slack meant "uses 2¼ onions" → buy 2 (packs had 5% slack). | **Fixed:** slack cut to rounding noise (8% of a count item, 3% of a pack); 2¼ onions → 3. |
| M8 | **Potato starch was "assumed on hand"**, but most kitchens don't have it, so a shopper reading only the main list would miss it (same for Cajun seasoning). | **Fixed:** both are listed to buy; remove them if you have some. Staples are now only oils, sauces, common spices and butter (tested). |
| M9 | **Nutrition assumptions were invisible:** cream cheese uses *light* values (regular ≈ +40 cal/oz), Greek yogurt nonfat, mozzarella part-skim. | **Fixed:** shown in the recipe's nutrition note. |

## 3. Minor

- Egg roll in a bowl was tagged base "none" but serves rice, so the rice cap missed it. Kielbasa skillet was tagged "air fryer" although the air fryer is only an optional par-cook step. **Fixed** (base rice, tag removed).
- Stuffed peppers' air-fryer aside (12–15 min) would leave raw peppers crunchy. **Fixed:** microwave 3 min first, then 15–18 min.
- Frittata: 10 eggs in a 10-inch pan need 15–20 min to set, not 12–15. Tuscan pasta: cherry tomatoes take 5–6 min to burst, not 3. **Fixed.**
- Turkey zucchini boats are served with 2 pitas for 4 people. That's odd (half a pita each, and a 6-pack bought for 2), but it's not a cooking failure. **Flagged.**
- Turkey meatballs use no breadcrumbs (egg and Parmesan bind them). With 93% lean turkey they'll be a little dense but sound. **Flagged.**
- Ground turkey packs are assumed to be 1 lb; many stores sell 1¼ lb (20 oz). Recipes that use 1¼ lb then show "2 packs, 12 oz spare". **Flagged.**
- "cabbage" typed merges into the coleslaw-mix bag, and "red onion" into Onions. The typed text is shown on the row. **Flagged.**
- A quick swap (↻) has no undo; the previous recipe is still offered under Swap → choose. **Flagged.**
- The plan's start date is fixed. Opening an old plan weeks later shows past dates without a prompt. **Flagged.**
- The default avoid words (corn, cornstarch, flour) target thickeners. Wheat tortillas stay allowed unless the user picks Gluten-free or avoids "wheat"; this is documented in the README. **Flagged** (deliberate).

## 4. Recipe-by-recipe

I read every recipe for these questions: is it a real dish, do the quantities suit the servings, are the steps in order, are times and temperatures right, is every ingredient used, and do the storage notes make sense.

- **Sound as written (32):** chicken paprikash, lemon garlic chicken, fajitas, coconut chicken curry, white bean chicken chili, Greek sheet-pan chicken, chicken lo mein (Western egg noodles stand in for lo mein noodles), cheesy chicken broccoli rice, buffalo stuffed sweet potatoes, stroganoff (sour cream tempered, not boiled), ground beef tacos, beef & bean chili, cottage pie, spaghetti with meat sauce (it tells you to mash diced tomatoes), Korean beef, honey-mustard pork chops (145°F), sausage & peppers, pork tenderloin (≈ 20 min at 425°F), sausage spinach pasta, turkey meatballs, turkey zucchini boats, turkey sweet potato skillet, Greek turkey burgers, garlic butter shrimp sheet pan (shrimp added for the last 6–8 min), shrimp tacos, jambalaya (≈ 1 : 1¾ rice-to-broth plus a can of tomatoes; normal), air fryer salmon, chickpea curry, shakshuka, lentil soup, black bean & sweet potato tacos, kielbasa skillet.
- **Fixed:** Cajun chicken & wedges (M2), steak bites and beef & broccoli (M3), honey-garlic chicken (crowding, time), cod (M4), fried rice (time), frittata, Tuscan pasta, stuffed peppers aside, egg roll bowl (base), kielbasa (tag), lentil soup (vegetable broth).
- **Safe internal temperatures** are stated per protein. **Every listed ingredient appears in the steps.** Every recipe has a storage note that matches its `keeps` value.

## 5. Grocery-list calculations

What works:
- Aggregation is exact. Each row equals the sum of every recipe's grams at its cooked servings (tested).
- There is one canonical item per product, so different wording ("½ onion", "1 cup chopped onion") lands on one row.
- Leftover batches are counted: lunch-leftover dinners are doubled; the last day and dishes that don't keep are not.
- Checked items stay checked across swaps, and are flagged "needs more" if a swap raises the amount.
- Copy produces aisle-grouped "[ ] Item — amount" text.

Fixed: M5, M6, M7, M8 and C4 (vegetable broth merging).

Still true:
- Pack sizes are typical US sizes, not the user's store.
- Rice, pasta and canned goods count as purchases (not staples), because a week's amount is significant; remove them if you have them.

## 6. Nutrition

What works:
- Every source is in the state the recipe weighs it in: raw meat, fish and vegetables; dry rice, pasta, noodles and lentils; drained canned beans.
- Calories agree with 4/4/9 × the macros within ±15 kcal for all 42 recipes.
- Per serving = recipe total ÷ the recipe's servings, independent of how many servings are cooked.
- Values are rounded and labelled as estimates; logged servings are marked "estimated".

Concerns:
- **Chickpeas (existing database: 100 kcal, 5 g protein per 100 g, drained)** look low next to common USDA figures for canned drained chickpeas (roughly 120–140 kcal). This affects the chickpea curry, and the white bean chili through the borrowed values. It's a pre-existing shared value used across Forge, so I flagged it for verification against FoodData Central rather than replacing it with an unverified number.
- **Light coconut milk (125 kcal per 100 g)** sits between typical light (≈ 60–80) and regular (≈ 180–200) labels. It's now labelled as brand-variable in the recipe.
- Range: 300 (lentil soup, 6 servings) to 730 kcal (sausage pasta) per serving. Protein 17–52 g; kielbasa skillet (17 g) and chickpea curry (17 g) are lowest. Black bean & sweet potato tacos are high in carbs (≈ 100 g: two tortillas, sweet potato and beans).
- None of this is package-label data. Branded label values exist only in the food diary's product database, not in plan recipes.

## 7. Usability (phone)

- **Shopping list:** sticky progress bar and add field; aisle sections; checked rows struck through and sunk to the bottom of their aisle; one tap anywhere on the row toggles it; removal is recoverable. Quantities lead with the store unit ("2 packs (1 lb each)").
- **Recipe sheet:** large steps list, scaled ingredients, a storage callout and safe temperatures.
- **Swapping:** ↻ on each card, or *Swap meal* in the recipe, with ranked alternatives showing shared items.
- **Recommended, not done:**
  - an undo on quick swap;
  - keep the screen awake while cooking (Wake Lock);
  - a stale-plan prompt when the start date has passed;
  - shorter row subtitles while shopping (the "for … +3 more" line is long);
  - a personal pantry list so staples reflect what the user actually keeps.

## 8. Personalization

- **Enforced at ingredient level:** diets (ingredient tags), avoid words (C3–C5), disliked ingredients (nutrition id), time limit, servings 1–8, the three leftover modes (only dishes that keep are doubled or carried to the next night).
- **Air fryer:** a preference weight only. Every air-fryer recipe has an oven or skillet alternative in its steps.
- **Not modelled:** other equipment (no oven, no broiler). Steps describe the base recipe size; only quantities scale with servings.

## 9. Pre-merge verification

- **Chickpeas:** USDA SR Legacy *Chickpeas, mature seeds, canned, drained, rinsed* (FDC 173801) is ≈ 138 kcal, 7.0 g protein, 22.9 g carbs, 2.5 g fat per 100 g; drained but not rinsed (FDC 173800) is ≈ 139 kcal. The database entry (100 / 5 / 16.7 / 1.7) is about 28% low for the drained, rinsed state the recipes use.
  - Its ½ cup = 120 g serving is also heavy: USDA puts 1 cup drained at ≈ 152 g.
  - The entry predates this branch and the food diary shares it, so it is left unchanged here and recommended as a separate fix.
  - These figures come from sources citing FDC; the FDC site itself couldn't be reached from the test environment.
- **Avoid list:** a word that matched a Food-mode kitchen ingredient ("rice", "tomatoes") was stored as that ingredient's id and blocked only plan items with the same nutrition id.
  - So avoiding Rice blocked none of the 11 rice dishes, and avoiding Tomatoes missed canned tomatoes, paste, marinara and salsa.
  - Fixed: kitchen picks are now also matched by name, like typed words.
  - Exceptions keep "potatoes" from blocking sweet potatoes, and "pasta" from blocking marinara ("pasta sauce").
- **Grocery list end to end:** checked in the browser. With leftovers on, mark an item owned, swap so it needs more, tick an item, swap again, remove an item, swap it away and back, then swap so it needs more.
  - Each step shows the right quantity and tick state, and the state survives a reload.
  - A returned or short row shows the full new total, with a "needs more" note, not the difference.
- **forge-v24:** checked on a fresh install, and on updates from forge-v22 (main) and forge-v23 (first branch commit).
  - All 41 shell assets are cached fresh, and the old cache is removed.
  - Workouts, food log, custom foods, saved meals, custom exercises, kitchen and avoid lists, and the saved plan with its ticks are byte-identical after the update, offline.
