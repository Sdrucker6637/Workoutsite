# Food search: reliability, sources and a stable search sheet

December 2026. Tests: `node tests/food-search.test.js` (logic, mocked network) and `node tests/search-ui.test.js` (browser, iPhone 13 / iPhone SE / 320 px / desktop).

## What caused the failures

The example was “Starbucks sugar free vanilla protein latte”, which showed “Couldn’t reach USDA FoodData Central.”

1. **No Starbucks data on the device.** Starbucks was only in the brand-name list. Parsing it asked “which Starbucks product?”, and its generic fallback was *protein powder*, because “protein” was the only word it recognized. The search list had nothing for it at all.
2. **Everything then depended on the online search.** Open Food Facts lists packaged groceries, not café drinks, so it had nothing useful. That left USDA.
3. **USDA failing looked like “can’t connect”.** Forge uses the shared `DEMO_KEY` (about 30 requests an hour and 50 a day per IP address). Automatic searches ran on every typing pause, so the quota went fast. A request that fails at the network level is reported as “Couldn’t reach”, and that is how a browser sees a rate-limit reply it can’t read. *Not verified live:* this environment can’t reach api.nal.usda.gov, so this is the likely explanation, not an observed one.
4. **Failure and “nothing found” were mixed up on screen.** USDA’s error line showed in red above the results even when Open Food Facts had answered. A partial failure looked the same as a total one.
5. **The offline USDA copy is empty** (`js/data/usda.json` has 0 foods; see `tools/build-usda.js`). There is no offline USDA safety net until someone builds that file.

## Sources now used

| Source | Where | Covers | Limits | Label |
|---|---|---|---|---|
| Bundled restaurant menus | `js/restaurants.js` | Chipotle, McDonald’s, Chick-fil-A, Taco Bell, Subway, Shake Shack, Panera, **Starbucks (new: 38 items)** | Transcribed values that can’t be re-checked from this environment. Recipes change. | Reference data or Estimate, per chain or item |
| Bundled products, generic USDA-based foods, your foods | `js/products.js`, `js/fooddb.js`, `js/foods.js`, library | Branded groceries, everyday foods | Fixed set | Verified / Reference / Estimate / yours |
| **Ingredient estimates (new)** | `js/estimate.js` | Café drinks not on a menu: lattes, cappuccinos, flat whites, mochas, macchiatos, chai and matcha lattes, americanos, cold brew; any size, milk, syrup, sugar-free, protein, whip | Typical café amounts, not the chain’s recipe | Always Estimate, with assumptions |
| USDA FoodData Central (online) | `js/lookup.js` | Generic reference foods and USDA Branded label data | `DEMO_KEY` ≈30/hour, 50/day per IP; a free personal key lifts that. Few restaurant items. | Reference data |
| Open Food Facts (online) | `js/lookup.js` | Packaged products and barcodes worldwide; two search endpoints | Community data; few restaurant items; per-user rate limits | Estimate until you confirm it |
| Cache of earlier online results | `js/lookup.js` | Anything found before, offline | 600 foods, 200 queries, 14 days | As found |

**Starbucks values are all labelled Estimate.** Starbucks’ own nutrition pages could not be fetched from the build environment (DNS blocked). The values come from widely reproduced third-party listings and CSPI’s 2025 review of Starbucks protein drinks. Where a value was derived rather than listed, the item says how; for example, the hot sugar-free vanilla protein latte is the vanilla protein latte minus 4 pumps of syrup. Tall and Venti are scaled from Grande (×0.75; ×1.25 hot, ×1.4 for a 24 oz iced Venti), with published values used for the caffè latte.

### Providers considered and not added

| Provider | Why not |
|---|---|
| Nutritionix | Strong restaurant data, but the free tier was discontinued and it needs an app ID and key. A static PWA would have to expose them, or run a server. |
| FatSecret Platform | Has a free tier, but uses OAuth 2 client-credentials (a secret), doesn’t allow browser (CORS) calls, and requires attribution. It needs a backend. |
| Edamam, Spoonacular, CalorieNinjas | Personal API keys with small free quotas, usable only by exposing the key in a public app. Data is partly derived or estimated. |
| Chain websites (scraping) | Not allowed by their terms, fragile, and blocked by CORS. |

Forge has no server, and the user asked for nothing paid. So the reliable improvement is **bundled data** (restaurant menus), **transparent estimates**, and **making the two free keyless APIs fail gracefully**. Adding a keyed provider needs a small proxy (for example a free Cloudflare Worker) that holds the secret. That is a separate decision.

## Search matching

- **Word order.** Restaurant menu matching accepts an item’s words in any order when they aren’t in order (`matchAny`, for aliases of three or more words), ranked just below an in-order match. The search list was already order-independent. The online cache key is the sorted set of words.
- **Spelling.** “sugar-free”, “sugarfree” and “SF vanilla” normalize to “sugar free”.
- **Modifiers.** Tall/Grande/Venti select the size; “iced” selects the iced item. When several items fit, the one with fewer words you didn’t type ranks first. For example, “vanilla protein latte” ranks above the sugar-free version, and hot ranks above iced unless you typed “iced”.
- **Café drinks without a menu item** go to the ingredient estimate. This also applies when a plain “latte” comes with modifiers the generic entry can’t express (size, milk type, syrup, protein, iced). A plain “latte” still uses the generic entry.
- **Packaged foods named after drinks** (“mocha protein bar”, “bottled frappuccino”, “latte K-cups”) are never estimated as drinks.

## Fallback behavior

`WT.lookup.search(q, { auto })` returns an `outcome` and a per-source `providers` list:

| Outcome | Meaning | Shown as |
|---|---|---|
| `results` | at least one source returned foods | results; a quiet note for a source that failed or was skipped |
| `none` | every source answered and found nothing | “No online match for …”, the estimate (if any) and manual entry |
| `unavailable` | no source answered | “USDA and Open Food Facts didn’t respond”, device results, estimate, manual entry |
| `offline` | the device is offline | one offline note |
| `invalid` | nothing searchable (fewer than two letters, not a barcode) | a hint; no request is sent |
| `disabled` | online lookup is turned off | the Settings hint |

- When a source finds nothing, it retries once without modifiers (`relaxQuery`). Those results are marked `relaxed`.
- After a USDA 429, USDA pauses for 15 minutes. With the demo key, automatic searches skip USDA once 24 calls in the hour or 44 in the day have been made on this device. A search you start still asks USDA (unless it is paused), and Open Food Facts is always asked.
- A partial answer (one source failed) is cached for only 30 minutes, so the failed source is retried soon.

## Estimated vs. verified nutrition

- Estimates are status `estimated`, src `estimate`, with an `e:` food id that rebuilds the same estimate. Their confidence is *Rough estimate*, never *Exact match*.
- The note begins “Estimate from ingredients, not a published value” and lists every assumption: size and volume, milk type and grams, shots, syrup pumps (sugar-free counted as 0 cal), added protein (≈20 g, ≈80 cal) and whipped cream. When a brand isn’t on the device, the note says its own recipe is unknown.
- The review screen lets you edit calories and macros before logging. An edited value becomes *your numbers*.
- Check: a 2% Grande latte estimate comes to 190 cal and 12.5 g protein; the published values are 190 cal and 13 g.

## What every food keeps (data model)

Logged entries and My foods only gain fields; nothing existing is renamed or removed, and `DATA_VERSION` is unchanged.

| Kept | Where |
|---|---|
| Original source | entry `foodId` (`r:` menu item, `e:` estimate, `x:` online, `p:` bundled product, `my:` yours) and `note` (source text); library `source`, `basedOn` |
| Verified vs. estimated | entry `conf` (`verified` / `reference` / `estimated` / `user`); library `status` |
| Serving and units | entry `qty` + `unit` (e.g. `medium` = Grande, `drink`, `cookie`); library `unit`, `serving`, `units` |
| Estimate assumptions | entry and library `assumptions` (a list), also written into `note` |
| Your corrections | library food with `status: 'user'`, `source: Corrected by you`, `basedOn` (the item corrected) and `correctedFrom` (its source note and original status) |

**Corrections win.** Changing an item's values in the review (before logging) or a logged entry's values saves your version to *My foods* (`N.saveCorrection`). After that:

- Whenever parsing lands on the corrected menu item or estimate, your food is used, in any word order.
- In search, your food is listed just above the item it corrects.
- The words you typed are learned.

A correction stands in for exactly the item it corrects. It doesn't capture other items from the same brand ("Starbucks egg bites" stays the menu item). A Grande correction isn't applied to a Venti.

**Nothing of yours is overwritten.** If a custom food already has the same name and isn't an earlier correction of that same item, the correction is saved as "… (your values)" next to it. Correcting the same item again updates your earlier correction, so no duplicates build up. Logged entries are never rewritten by any of this. `search-ui.test.js` seeds a custom food and a diary entry and checks both are byte-for-byte unchanged afterwards.

## The search sheet

**Why it jumped:**

- On phones the sheet is a bottom sheet whose height followed its content (`max-height: 92dvh`). Every change in the number of results moved its top edge, and the search field with it. On desktop the sheet was centered, so it moved by half of each change.
- The status line above the results grew and shrank: red error lines came and went, and the button label changed between “Search online” and “Search again”.
- The whole sheet scrolled, search field included.
- On iPhone the keyboard shrinks only the *visual* viewport. A fixed sheet sized to the layout viewport sits partly under the keyboard, so Safari scrolls to reveal the focused field.
- Tapping “Search online” moved focus to the button, which on iPhone also closes the keyboard.

**What changed:**

- Search sheets (`openSheet(..., { search: true })`) have one fixed height: `min(720px, 86vh)` on desktop; on phones, the visible viewport minus a 12 px gap. The grabber, header, field, status line and footer never shrink or move. Only the results area (`#srList`) flexes and scrolls.
- `WT.trackViewport()` copies `visualViewport` height and offset into `--vvh` and `--vvtop`. On phones the search scrim follows the visible area, so the sheet stays fully above the keyboard. While the keyboard is up, the footer hides to give the results room; *Close* (×) and *Enter calories & macros* stay reachable.
- The status line is a fixed 40 px row with one button label. Its message is ellipsized, and loading shows as a thin animated bar instead of new content.
- Notes about online sources sit inside the results, after this device’s results, so their arrival never pushes what you’re reading down.
- The input is never re-rendered while typing. Focus is taken with `preventScroll`. Pressing “Search online” doesn’t take focus, and the caret is kept.
- Results keep their scroll position when online results arrive, and return to the top when the query changes.

**Measured** (search-ui.test.js): across typing, loading, results, outage, empty and estimate states, the field’s top, the sheet height, the status line and the results area move by 0 px on iPhone 13, iPhone SE, a 320 px screen and desktop. With a 45 % shorter viewport standing in for the keyboard, the field stays at the same position, the sheet fits above the keyboard, and focus is kept.

## Remaining limitations

- Starbucks values are third-party transcriptions labelled Estimate. Check them against the Starbucks app.
- USDA and Open Food Facts were not reachable from the build environment. Live behavior is tested only with mocked responses.
- The keyboard test simulates a shorter viewport in Chromium. Real-iPhone checks are listed in `docs/PHYSICAL_DEVICE_TESTS.md` (items 16–19).
- Café estimates use typical amounts. Pump counts, milk volume and protein boosters vary by chain and barista.
- Restaurant coverage beyond the 8 bundled chains comes from online sources, which have few restaurant items, or from estimates. That is the area that most needs a keyed provider or more bundled menus.
- The offline USDA file is still empty until `tools/build-usda.js` is run on the bulk download.
