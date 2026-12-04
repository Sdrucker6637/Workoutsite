/* Weekly meal planner + consolidated grocery list (Grocery mode). Runs entirely on the device.
 *
 * Data: js/recipes.js (WT.GROCERY catalog, WT.PLAN_RECIPES library). Nutrition: js/ingredients.js via WT.meals.get, so
 * your own corrections to an ingredient flow into every recipe. Storage: WT.db.meals.plan (see js/meals.js).
 *
 * 1. QUANTITIES — every recipe line is converted to grams (lb / oz / g universal; cups / tbsp / tsp and counts from
 *    the catalog or the ingredient's own serving). Grams are the common currency for nutrition and shopping.
 * 2. PLANNING — a plan is a list of cooking events ("meals"). How they map onto days depends on the leftovers mode:
 *      none    cook every dinner for the household
 *      lunch   cook a double batch (when the dish keeps) and eat it for lunch the next day
 *      dinner  cook every other night; the double batch is the next night's dinner
 *    Recipes are chosen by a randomized greedy search plus local improvement over a score that rewards protein,
 *    sensible cooking time, your style preferences and — most of all — buying fewer distinct perishable items and
 *    using up the packages you open, while variety penalties (protein, dish style, starch, cuisine, near-duplicate
 *    ingredient sets) keep the week from tasting the same.
 * 3. SHOPPING LIST — derived (never stored): grams per catalog item across the plan, rounded up to what a store
 *    sells (lb, pieces, packages), grouped by aisle. Only your edits are stored (checked / removed / extra / staples
 *    you need), so regenerating a meal recalculates the list automatically.
 */
(function () {
  const WT = globalThis.WT;
  const M = WT.meals, ING = WT.ING;
  const P = (WT.planner = WT.planner || {});
  const CAT = new Map(WT.GROCERY.map((x) => [x.id, x]));
  const RBY = new Map(WT.PLAN_RECIPES.map((r) => [r.id, r]));
  P.item = (id) => CAT.get(id) || null;
  P.recipe = (id) => RBY.get(id) || null;
  P.recipes = () => WT.PLAN_RECIPES;
  const S = () => M.store();

  /* ═════════════════════ UNITS ═════════════════════ */
  const WEIGHT = { lb: 453.592, oz: 28.3495, g: 1, kg: 1000 };
  const VOL = { tsp: 1, tbsp: 3, cup: 48 };
  const head = (u) => String(u || '').split(' ')[0];
  /** Grams in one `unit` of a catalog item, or null if the unit can't be converted. */
  P.gramsPer = function (item, unit) {
    if (!item) return null;
    unit = String(unit || '').trim();
    if (WEIGHT[unit]) return WEIGHT[unit];
    if (item.g[unit] != null) return item.g[unit];
    if (VOL[unit] && item.g.cup) return (item.g.cup * VOL[unit]) / 48;
    const nut = item.nut ? ING.get(item.nut) : null;
    if (!nut) return null;
    const s = nut.serving;
    if (VOL[unit] && VOL[head(s.unit)]) return ((s.g / s.n) * VOL[unit]) / VOL[head(s.unit)];
    if (s.unit === unit || head(s.unit) === unit) return s.g / s.n;
    return null;
  };

  /* ═════════════════════ NUTRITION ═════════════════════ */
  /**
   * Nutrition per gram of a catalog item, from its ingredient entry (your corrections applied).
   * Returns null when the item has no nutrition source (nothing in the library lacks one today).
   */
  function perGram(item) {
    if (!item.nut) return null;
    const ing = M.get(item.nut);
    if (!ing || !(ing.serving.g > 0)) return null;
    const k = 1 / ing.serving.g;
    const m = ing.macros;
    const v = (x) => (x == null ? null : x * k);
    return { cal: v(m.cal) || 0, p: v(m.p) || 0, c: v(m.c) || 0, f: v(m.f) || 0, fiber: v(m.fiber), sugar: v(m.sugar), status: ing.status };
  }

  /** Lines of a recipe at `servings`, each with grams and its catalog item. */
  P.lines = function (r, servings) {
    const k = (servings || r.servings) / r.servings;
    return r.ing.map(([gid, qty, unit, note]) => {
      const item = CAT.get(gid);
      const per = P.gramsPer(item, unit);
      return { gid, item, qty: qty * k, unit, note: note || '', grams: per == null ? null : per * qty * k };
    });
  };

  const NUTR_CACHE = new Map();
  /**
   * Nutrition per serving, calculated from every ingredient's quantity. Rounded for display (calories to 10, grams
   * to whole numbers) because the inputs are typical values, not lab data. `exact` keeps unrounded sums for logging.
   */
  P.nutrition = function (r) {
    const ver = JSON.stringify(S().overrides || {});
    const hit = NUTR_CACHE.get(r.id);
    if (hit && hit.ver === ver) return hit.v;
    const tot = { cal: 0, p: 0, c: 0, f: 0, fiber: 0, sugar: 0 };
    let fiberKnown = true, est = 0, yours = 0, counted = 0;
    const rows = [], missing = [], approx = [];
    P.lines(r).forEach((l) => {
      const pg = l.item ? perGram(l.item) : null;
      if (!pg || l.grams == null) {
        if (l.gid !== 'salt-pepper') missing.push(l.item ? l.item.name : l.gid);
        return;
      }
      const row = { gid: l.gid, name: l.item.name, grams: l.grams / r.servings };
      ['cal', 'p', 'c', 'f'].forEach((key) => {
        row[key] = (pg[key] * l.grams) / r.servings;
        tot[key] += row[key];
      });
      if (pg.fiber != null) tot.fiber += (pg.fiber * l.grams) / r.servings;
      else if (!l.item.staple) fiberKnown = false;
      if (pg.sugar != null) tot.sugar += (pg.sugar * l.grams) / r.servings;
      if (l.gid !== 'salt-pepper') {
        counted++;
        if (pg.status === 'estimated') est++;
        else yours++;
      }
      if (l.item.approx) approx.push(l.item.approx);
      rows.push(row);
    });
    const v = {
      cal: Math.round(tot.cal / 10) * 10, p: Math.round(tot.p), c: Math.round(tot.c), f: Math.round(tot.f),
      fiber: fiberKnown ? Math.round(tot.fiber) : null,
      exact: { cal: tot.cal, p: tot.p, c: tot.c, f: tot.f }, rows, missing, approx: [...new Set(approx)],
      ingredients: counted, estimated: est, yours,
    };
    NUTR_CACHE.set(r.id, { ver, v });
    return v;
  };

  /* ═════════════════════ DISPLAY ═════════════════════ */
  const PROPER = /^(Dijon|Worcestershire|Italian|Cajun|Greek|Parmesan|Yukon)/;
  const lc = (s) => (PROPER.test(s) ? s : s[0].toLowerCase() + s.slice(1));
  const UNIT_PL = { clove: 'cloves', stalk: 'stalks', head: 'heads', can: 'cans', jar: 'jars', bag: 'bags', pint: 'pints', bunch: 'bunches', cup: 'cups', link: 'links', pinch: 'pinches' };
  const NOUN = {
    'eggs:egg': ['egg', 'eggs'], 'tortilla:tortilla': ['tortilla (8-inch)', 'tortillas (8-inch)'], 'hoagie-roll:roll': ['hoagie roll', 'hoagie rolls'],
    'bun:bun': ['burger bun', 'burger buns'], 'pita:pita': ['pita', 'pitas'], 'pork-chop:chop': ['boneless pork chop (≈ 6 oz)', 'boneless pork chops (≈ 6 oz each)'],
    'salmon:fillet': ['salmon fillet (≈ 6 oz)', 'salmon fillets (≈ 6 oz each)'], 'cod:fillet': ['cod fillet (≈ 6 oz)', 'cod fillets (≈ 6 oz each)'],
    'carrot:carrot': ['carrot', 'carrots'], 'green-onion:green onion': ['green onion', 'green onions'], 'sweet-potato:sweet potato': ['medium-large sweet potato', 'medium-large sweet potatoes'],
    'bell-pepper:pepper': ['bell pepper', 'bell peppers'], 'jalapeno:pepper': ['jalapeño', 'jalapeños'], 'zucchini:zucchini': ['medium zucchini', 'medium zucchini'],
    'cucumber:cucumber': ['cucumber', 'cucumbers'],
  };
  const fq = (n) => M.fmtQty(n);
  /** "1½ lb", "12 oz", "2 tbsp", "3 cloves" … at kitchen precision. */
  function amount(qty, unit) {
    if (unit === 'lb') return qty < 1 ? `${Math.round((qty * 16) / 1) || 1} oz` : `${fq(Math.round(qty * 4) / 4)} lb`;
    if (unit === 'oz') return qty >= 16 && Math.abs(qty / 16 - Math.round(qty / 4) / 4) < 0.01 ? `${fq(qty / 16)} lb` : `${Math.round(qty)} oz`;
    if (VOL[unit]) return M.fmtAmount(qty, unit);
    const q = qty < 1 ? Math.max(0.25, Math.round(qty * 4) / 4) : Math.round(qty * 2) / 2;
    return `${fq(q)} ${q > 1.01 ? UNIT_PL[unit] || unit : unit}`;
  }
  /** One ingredient line for the recipe card: "1½ lb boneless skinless chicken thighs, cut into large chunks". */
  P.lineText = function (l) {
    const it = l.item;
    if (l.gid === 'salt-pepper') return 'Salt and black pepper, to taste';
    const noun = NOUN[`${l.gid}:${l.unit}`] || (it.buy.count && head(it.buy.count) === l.unit ? [it.buy.count, it.buy.pl] : null);
    let t;
    if (noun) {
      const q = l.qty < 1 ? Math.max(0.25, Math.round(l.qty * 4) / 4) : Math.round(l.qty * 2) / 2;
      t = `${fq(q)} ${q > 1.01 ? noun[1] : noun[0]}`;
    } else t = `${amount(l.qty, l.unit)} ${lc(it.name)}`;
    return t + (l.note ? `, ${l.note}` : '');
  };
  P.totalTime = (r) => r.prep + r.cook;

  /* ═════════════════════ PREFERENCES & FILTERS ═════════════════════ */
  function blockedTags() {
    const out = new Set();
    (S().prefs.diets || []).forEach((d) => ((M.DIETS[d] || {}).no || []).forEach((t) => out.add(t)));
    return out;
  }
  const itemTags = (item) => {
    const n = item.nut ? ING.get(item.nut) : null;
    return [...new Set(((n && n.tags) || []).concat(item.tags || []))];
  };
  // Words an avoid-list entry is matched against, as whole words: the item's name, the other names people use for it
  // and broader words (sirloin → beef, cheddar → cheese, shrimp → prawn). Salt & pepper and chili flakes match only
  // their own names, so avoiding "pepper" (bell peppers) doesn't knock out every recipe that is seasoned.
  const EXACT_ONLY = new Set(['salt-pepper', 'red-pepper-flakes']);
  // Broader words an item's own name contains that shouldn't knock it out: avoiding potatoes isn't avoiding sweet potatoes,
  // nor is avoiding pasta avoiding the jar of sauce ("pasta sauce").
  const NOT_FOR = { 'sweet-potato': ['potato'], marinara: ['pasta', 'spaghetti'] };
  const AVOID_NAMES = new Map();
  function avoidNames(it) {
    if (!AVOID_NAMES.has(it.id)) AVOID_NAMES.set(it.id, [it.name, it.name.replace(/\s*\(.*\)\s*/g, ' ')].concat(it.a || [], it.kw || []).map((n) => ' ' + ING.singAll(n) + ' '));
    return AVOID_NAMES.get(it.id);
  }
  function avoidHit(it, word, tags) {
    if (tags.includes(word)) return true;
    const names = avoidNames(it);
    if (EXACT_ONLY.has(it.id)) return names.includes(' ' + word + ' ');
    if ((NOT_FOR[it.id] || []).includes(word)) return false;
    return names.some((n) => n.includes(' ' + word + ' '));
  }
  P.recipeTags = (r) => [...new Set(r.ing.flatMap(([gid]) => (CAT.get(gid) ? itemTags(CAT.get(gid)) : [])))];
  /** Why a recipe can't be planned with your preferences (null when it can). */
  P.blockReason = function (r) {
    const st = S();
    const pr = st.prefs;
    const no = blockedTags();
    // Something picked from the kitchen list ("Rice", "Tomatoes") is avoided by name as well as by its own food id, so it
    // also covers the plan's other forms of it (dry rice, canned tomatoes, marinara) just as typing the word does.
    const kitchenNames = (pr.disliked || []).map((id) => (M.get(id) || {}).name || '');
    const avoid = (pr.dislikedText || []).concat(kitchenNames).map((w) => ING.singAll(w)).filter(Boolean);
    for (const [gid] of r.ing) {
      const it = CAT.get(gid);
      if (!it) continue;
      const tags = itemTags(it);
      const t = tags.find((x) => no.has(x));
      if (t) {
        const d = (pr.diets || []).map((k) => M.DIETS[k]).find((x) => x && x.no.includes(t));
        return `Not ${d ? d.name.toLowerCase() : t}`;
      }
      if (it.nut && (pr.disliked || []).includes(it.nut)) return `You avoid ${lc(it.name)}`;
      const w = avoid.find((x) => avoidHit(it, x, tags));
      if (w) return `You avoid ${w}`;
    }
    return null;
  };

  /* ═════════════════════ SCHEDULE ═════════════════════ */
  P.MODES = { none: 'Cook every night', lunch: 'Leftovers for lunch', dinner: 'Cook every other night' };
  P.cookCount = (s) => (s.leftovers === 'dinner' ? Math.ceil(s.days / 2) : s.days);
  /** Does meal i cover a second meal (the next day's lunch or dinner)? */
  function covers(s, i, r) {
    if (!r || !(r.keeps >= 1)) return false;
    if (s.leftovers === 'lunch') return i < s.days - 1;
    if (s.leftovers === 'dinner') return 2 * i + 1 < s.days;
    return false;
  }
  P.servingsFor = (s, i, r) => s.people * (covers(s, i, r) ? 2 : 1);
  /** Day-by-day view: [{ index, date, label, lunch: {meal, recipe, leftover}|null, dinner: {…}|null }]. */
  P.schedule = function (plan) {
    const s = plan.settings;
    const start = parseDay(s.start);
    const days = Array.from({ length: s.days }, (_, d) => {
      const date = new Date(start.getTime() + d * 864e5);
      return { index: d, date: dayKey(date), label: date.toLocaleDateString(undefined, { weekday: 'long' }), short: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), lunch: null, dinner: null };
    });
    plan.meals.forEach((m, i) => {
      const r = P.recipe(m.recipe);
      const cook = s.leftovers === 'dinner' ? 2 * i : i;
      if (!days[cook]) return;
      days[cook].dinner = { i, meal: m, recipe: r, leftover: false, servings: P.servingsFor(s, i, r) };
      if (covers(s, i, r)) {
        if (s.leftovers === 'lunch') days[cook + 1].lunch = { i, meal: m, recipe: r, leftover: true };
        else days[cook + 1].dinner = { i, meal: m, recipe: r, leftover: true };
      }
    });
    return days;
  };
  function parseDay(k) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || ''));
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
    d.setHours(12, 0, 0, 0);
    return d;
  }
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  P.today = () => dayKey(new Date());

  /* ═════════════════════ SCORING ═════════════════════ */
  // Grams of each catalog item per serving of a recipe (precomputed once)
  const PER_SERVING = new Map();
  function perServing(r) {
    if (PER_SERVING.has(r.id)) return PER_SERVING.get(r.id);
    const m = new Map();
    P.lines(r).forEach((l) => l.grams != null && m.set(l.gid, (m.get(l.gid) || 0) + l.grams / r.servings));
    PER_SERVING.set(r.id, m);
    return m;
  }
  /** Distinct non-staple items a recipe needs (used for "too similar" checks and reuse hints). */
  const BUY = new Map();
  const buyItems = (r) => {
    if (!BUY.has(r.id)) {
      const a = [...perServing(r).keys()].filter((g) => !CAT.get(g).staple);
      BUY.set(r.id, { a, set: new Set(a) });
    }
    return BUY.get(r.id).a;
  };
  const buySet = (r) => (buyItems(r), BUY.get(r.id).set);
  P.buyItems = buyItems;

  /** How much of a store unit is bought for `grams` of an item, and how much is left over. */
  P.buyFor = function (item, grams) {
    const b = item.buy;
    if (b.w) {
      const lb = grams / WEIGHT.lb;
      const step = b.step || 0.25;
      const q = Math.max(step, Math.ceil(lb / step - 0.08) * step);
      return { n: q, unitG: WEIGHT.lb, bought: q * WEIGHT.lb, kind: 'w' };
    }
    const g = b.g || 100;
    // absorb only rounding noise (2.05 onions → 2); a real shortfall (2¼ onions) buys another
    const slack = b.count ? 0.08 : 0.03;
    const n = Math.max(1, Math.ceil(grams / g - slack));
    return { n, unitG: g, bought: n * g, kind: b.count ? 'count' : 'pack' };
  };
  // Waste weight by how fast an item spoils once bought…
  const spoil = (it) => (!it.perish ? 0.06 : it.perish <= 7 ? 1 : it.perish <= 14 ? 0.6 : it.perish <= 30 ? 0.3 : 0.15);
  // …and by what the leftover is worth: half a pack of salmon matters far more than most of a $1 can of tomato paste
  const VALUE = { meat: 1, frozen: 0.5, dairy: 0.6, produce: 0.6, bakery: 0.35, pantry: 0.2, condiments: 0.15, spices: 0.15, other: 0.3 };
  const value = (it) => VALUE[it.aisle] || 0.3;
  // Every extra thing to buy costs a little; perishables cost more (another item to use up before it spoils)
  const itemCost = (it) => (it.perish && it.perish <= 14 ? 0.3 : it.perish && it.perish <= 30 ? 0.18 : 0.1);

  // How recently each recipe was planned (most recent first): last week's dishes are strongly discouraged,
  // older ones less so — weeks rotate through the library instead of settling into a fixed cycle.
  function recency(ids) {
    const m = new Map();
    [...new Set(ids)].forEach((id, k) => m.set(id, k < 7 ? 3 : k < 14 ? 2 : k < 21 ? 1.2 : 0.6));
    return m;
  }
  function context(opts) {
    const st = S();
    const pr = st.prefs;
    const styles = new Set(pr.styles || []);
    return {
      settings: opts.settings, rnd: opts.rnd || Math.random,
      // taste draws from its own stream (seeded from the plan's) so it doesn't depend on search order; none when unseeded
      tasteRnd: opts.rnd ? rng(Math.floor(opts.rnd() * 4294967296)) : () => 0.5,
      protein: pr.protein !== false || styles.has('protein'), air: pr.airFryer !== false, styles,
      lowCarb: (pr.diets || []).includes('low-carb'), taste: new Map(), recent: recency((st.plan ? st.plan.meals.map((m) => m.recipe) : []).concat(st.planHistory || [])),
    };
  }
  // Cuisine families for variety ("American" is broad and only capped loosely)
  const FAMILY = { 'Chinese-American': 'east-asian', 'Asian-inspired': 'east-asian', 'Korean-inspired': 'east-asian', 'Italian-American': 'italian', 'Tex-Mex': 'mexican', 'Mexican-inspired': 'mexican', Southwestern: 'mexican', Greek: 'mediterranean', Mediterranean: 'mediterranean', 'North African': 'mediterranean', 'Indian-inspired': 'indian' };
  P.family = (r) => FAMILY[r.cuisine] || 'american';
  /** Score of one recipe on its own (protein, time, cost, style preferences). */
  function recipeScore(r, ctx) {
    const n = P.nutrition(r);
    let s = 0;
    s += Math.max(-1.2, Math.min(1, (n.p - 25) / 15)) * (ctx.protein ? 2 : 0.8);
    const t = P.totalTime(r);
    s -= Math.max(0, t - 40) / 20;
    if (ctx.styles.has('quick') && t > 30) s -= 1;
    s -= 0.35 * (r.cost - 1);
    const tags = new Set(r.tags);
    if (tags.has('air-fryer')) s += ctx.air ? 0.4 : -0.4;
    if (tags.has('one-pan') || tags.has('one-pot') || tags.has('sheet-pan')) s += ctx.styles.has('cleanup') || ctx.styles.has('onepan') ? 0.8 : 0.3;
    if (ctx.styles.has('air') && tags.has('air-fryer')) s += 0.6;
    if (ctx.styles.has('adventurous') && !/American/.test(r.cuisine)) s += 0.3;
    if (ctx.lowCarb) s -= Math.max(0, n.c - 35) / 10;
    if (ctx.recent.has(r.id)) s -= ctx.recent.get(r.id); // made recently: lean toward something different
    if (n.cal > 900) s -= (n.cal - 900) / 150;
    // This plan's "mood": a fixed random lean per recipe, so different seeds give genuinely different (still good) weeks
    if (!ctx.taste.has(r.id)) ctx.taste.set(r.id, (ctx.tasteRnd() - 0.5) * 3.2);
    s += ctx.taste.get(r.id);
    return s;
  }
  const rScore = (r, ctx) => {
    if (ctx._rs && ctx._rs.has(r.id)) return ctx._rs.get(r.id);
    ctx._rs = ctx._rs || new Map();
    const v = recipeScore(r, ctx);
    ctx._rs.set(r.id, v);
    return v;
  };

  /**
   * Score a list of recipes (one per cooking event, null = empty). Higher is better.
   * Returns { total, parts } — parts explain the plan (used by tests and the "why" line).
   */
  function planScore(recipes, ctx) {
    const s = ctx.settings;
    const list = recipes.map((r, i) => (r ? { r, i, sv: P.servingsFor(s, i, r) } : null)).filter(Boolean);
    let base = 0;
    list.forEach((x) => (base += rScore(x.r, ctx)));
    // Shopping: grams per item across the plan
    const need = new Map();
    list.forEach((x) => perServing(x.r).forEach((g, gid) => need.set(gid, (need.get(gid) || 0) + g * x.sv)));
    let distinct = 0, waste = 0, shared = 0, cost = 0;
    const uses = new Map();
    list.forEach((x) => buyItems(x.r).forEach((gid) => uses.set(gid, (uses.get(gid) || 0) + 1)));
    need.forEach((g, gid) => {
      const it = CAT.get(gid);
      if (it.staple) return;
      distinct++;
      cost += itemCost(it);
      const b = P.buyFor(it, g);
      // leftover share of what was bought, × how fast it spoils × what it's worth (capped at one package's worth)
      waste += spoil(it) * value(it) * Math.min(1, Math.max(0, b.bought - g) / b.unitG);
      if ((uses.get(gid) || 0) > 1) shared++;
    });
    // Variety
    let variety = 0;
    const n = list.length;
    const counts = (key) => {
      const c = {};
      list.forEach((x) => (c[x.r[key]] = (c[x.r[key]] || 0) + 1));
      return c;
    };
    const over = (c, cap, w) => Object.values(c).forEach((v) => v > cap && (variety -= (v - cap) * w));
    over(counts('protein'), Math.max(1, Math.ceil(n / 3)), 3);
    over(counts('style'), Math.max(1, Math.ceil(n / 4)), 2);
    over(counts('base'), Math.max(1, Math.ceil(n / 4)), 1.5);
    over(counts('cuisine'), 2, 1);
    const fam = {};
    list.forEach((x) => (fam[P.family(x.r)] = (fam[P.family(x.r)] || 0) + 1));
    Object.entries(fam).forEach(([f, v]) => {
      const cap = f === 'american' ? Math.ceil(n / 2) : Math.max(1, Math.floor(n / 3));
      if (v > cap) variety -= (v - cap) * 1.5;
    });
    for (let k = 1; k < recipes.length; k++) {
      const a = recipes[k - 1], b = recipes[k];
      if (!a || !b) continue;
      if (a.protein === b.protein) variety -= 1.5;
      if (a.style === b.style) variety -= 1;
      if (a.base === b.base && a.base !== 'none') variety -= 0.6;
    }
    for (let x = 0; x < list.length; x++)
      for (let y = x + 1; y < list.length; y++) {
        const ra = list[x].r, rb = list[y].r;
        const A = buySet(ra), B = buyItems(rb);
        let inter = 0;
        for (const g of B) if (A.has(g)) inter++;
        const jac = inter / (A.size + B.length - inter || 1);
        if (jac > 0.5) variety -= 2.5 * (jac - 0.5) * 4;
        // The same kind of dish from the same kitchen twice (two red-sauce spaghettis, two Tex-Mex taco nights)
        if (ra.style === rb.style && ra.cuisine === rb.cuisine) variety -= 2.5;
        else if (ra.style === rb.style && ra.base === rb.base) variety -= 1.5;
        if (ra.id === rb.id) variety -= 50;
      }
    const shopping = -cost - 3 * waste;
    return { total: base + shopping + variety, parts: { base, distinct, waste, shared, variety, shopping } };
  }
  P._planScore = (ids, settings) => planScore(ids.map((id) => (id ? P.recipe(id) : null)), context({ settings }));

  /** Recipes that may fill cooking event i of a plan with these settings. */
  function candidates(s, i, ctx) {
    return WT.PLAN_RECIPES.filter((r) => {
      if (P.blockReason(r)) return false;
      if (s.maxTime && P.totalTime(r) > s.maxTime) return false;
      // Every-other-night cooking needs dishes that keep until the next night
      if (s.leftovers === 'dinner' && 2 * i + 1 < s.days && !(r.keeps >= 1)) return false;
      return true;
    });
  }

  /**
   * Choose recipes for every free slot. fixed: array (one per cooking event) of recipe ids or null.
   * avoid: { [slot]: Set of ids not to use there }. Returns { ids, score }.
   */
  function solve(s, fixed, ctx, avoid, tries) {
    const nSlots = fixed.length;
    const free = fixed.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
    const cands = Array.from({ length: nSlots }, (_, i) => candidates(s, i, ctx).filter((r) => !(avoid && avoid[i] && avoid[i].has(r.id))));
    const rnd = ctx.rnd;
    let best = null;
    for (let t = 0; t < (tries || 10); t++) {
      const cur = fixed.map((id) => (id ? P.recipe(id) : null));
      const order = free.slice().sort(() => rnd() - 0.5);
      for (const i of order) {
        const used = new Set(cur.filter(Boolean).map((r) => r.id));
        const scored = cands[i].filter((r) => !used.has(r.id)).map((r) => {
          cur[i] = r;
          return { r, v: planScore(cur, ctx).total + rnd() * 1.5 };
        });
        cur[i] = null;
        if (!scored.length) continue;
        scored.sort((a, b) => b.v - a.v);
        // pick among the top 3 for variety between plans
        cur[i] = scored[Math.min(scored.length - 1, Math.floor(rnd() * Math.min(3, scored.length) * rnd()))].r;
      }
      // Local improvement: try every unused candidate in every free slot; keep any swap that raises the score
      let curScore = planScore(cur, ctx).total;
      for (let pass = 0; pass < 2; pass++) {
        let improved = false;
        for (const i of free) {
          for (const r of cands[i]) {
            if (cur.some((x) => x && x.id === r.id)) continue;
            const keep = cur[i];
            cur[i] = r;
            const v = planScore(cur, ctx).total;
            if (v > curScore + 1e-9) {
              curScore = v;
              improved = true;
            } else cur[i] = keep;
          }
        }
        if (!improved) break;
      }
      if (!best || curScore > best.score) best = { ids: cur.map((r) => (r ? r.id : null)), score: curScore };
    }
    return best;
  }

  /* ═════════════════════ PLAN API ═════════════════════ */
  P.DEFAULTS = () => ({ days: 5, people: Math.max(1, +S().prefs.servings || 2), leftovers: 'lunch', maxTime: 0, start: P.today() });
  const cleanSettings = (s) => {
    const d = P.DEFAULTS();
    s = Object.assign({}, d, s || {});
    s.days = Math.max(1, Math.min(7, Math.round(+s.days) || d.days));
    s.people = Math.max(1, Math.min(8, Math.round(+s.people) || d.people));
    s.leftovers = P.MODES[s.leftovers] ? s.leftovers : 'lunch';
    s.maxTime = [0, 30, 45, 60].includes(+s.maxTime) ? +s.maxTime : 0;
    s.start = /^\d{4}-\d{2}-\d{2}$/.test(s.start) ? s.start : P.today();
    return s;
  };
  P.cleanSettings = cleanSettings;
  P.current = () => S().plan || null;
  const emptyList = () => ({ checked: {}, removed: {}, need: {}, extra: [] });
  const touch = (plan) => {
    plan.updatedAt = new Date().toISOString();
    WT.save();
  };

  /**
   * Create a plan. opts: { settings, seed, keep: existing plan whose locked meals are kept }.
   * Returns the plan (also saved as the current plan), or { error } when nothing fits.
   */
  P.create = function (opts) {
    opts = opts || {};
    const s = cleanSettings(opts.settings);
    const rnd = rng(opts.seed != null ? opts.seed : Date.now());
    const ctx = context({ settings: s, rnd });
    const n = P.cookCount(s);
    const prev = opts.keep || null;
    const fixed = Array.from({ length: n }, (_, i) => (prev && prev.meals[i] && prev.meals[i].locked && P.recipe(prev.meals[i].recipe) ? prev.meals[i].recipe : null));
    const res = solve(s, fixed, ctx, null, 10);
    if (!res || res.ids.some((x) => !x)) return { error: 'Not enough recipes fit your preferences for that many days. Try fewer days, a longer time limit, or remove an avoided ingredient.' };
    const plan = {
      v: 1, id: 'plan-' + WT.uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), settings: s,
      meals: res.ids.map((id, i) => ({ id: 'm-' + WT.uid(), recipe: id, locked: !!fixed[i], seen: [id] })),
      list: prev ? prev.list : emptyList(),
    };
    const st = S();
    // Remember recent recipes so the next plan leans toward different ones
    if (st.plan && st.plan.meals) st.planHistory = [...new Set(st.plan.meals.map((m) => m.recipe).concat(st.planHistory || []))].slice(0, 28);
    st.plan = plan;
    touch(plan);
    return plan;
  };

  /** Replace one meal with a different recipe; the rest of the plan stays. Returns the new recipe id or null. */
  P.regenerate = function (i, opts) {
    const plan = P.current();
    if (!plan || !plan.meals[i]) return null;
    opts = opts || {};
    const s = plan.settings;
    const rnd = rng(opts.seed != null ? opts.seed : Date.now());
    const ctx = context({ settings: s, rnd });
    const m = plan.meals[i];
    const fixed = plan.meals.map((x, k) => (k === i ? null : x.recipe));
    let avoid = new Set(m.seen.concat(m.recipe));
    let res = solve(s, fixed, ctx, { [i]: avoid }, 4);
    if (!res || !res.ids[i]) {
      // Every candidate has been shown for this slot: start the cycle again (still never the current one)
      m.seen = [m.recipe];
      res = solve(s, fixed, ctx, { [i]: new Set([m.recipe]) }, 4);
    }
    if (!res || !res.ids[i]) return null;
    m.recipe = res.ids[i];
    m.seen = [...new Set(m.seen.concat(m.recipe))];
    m.locked = false;
    touch(plan);
    return m.recipe;
  };
  /** Put a specific recipe in slot i. */
  P.setMeal = function (i, recipeId) {
    const plan = P.current();
    if (!plan || !plan.meals[i] || !P.recipe(recipeId)) return false;
    const m = plan.meals[i];
    m.recipe = recipeId;
    m.seen = [...new Set(m.seen.concat(recipeId))];
    touch(plan);
    return true;
  };
  P.toggleLock = function (i) {
    const plan = P.current();
    if (!plan || !plan.meals[i]) return false;
    plan.meals[i].locked = !plan.meals[i].locked;
    touch(plan);
    return plan.meals[i].locked;
  };
  /** Change household size without changing the recipes (the list rescales). */
  P.setPeople = function (n) {
    const plan = P.current();
    if (!plan) return;
    plan.settings.people = Math.max(1, Math.min(8, Math.round(n)));
    touch(plan);
  };
  P.clear = function () {
    const st = S();
    if (st.plan) st.planHistory = [...new Set(st.plan.meals.map((m) => m.recipe).concat(st.planHistory || []))].slice(0, 28);
    st.plan = null;
    WT.save();
  };

  /**
   * Other recipes for slot i, best fit first: { recipe, shares: [item names already in the plan], adds: n new items }.
   */
  P.alternatives = function (i, limit) {
    const plan = P.current();
    if (!plan) return [];
    const s = plan.settings;
    const ctx = context({ settings: s, rnd: () => 0.5 });
    const cur = plan.meals.map((m) => P.recipe(m.recipe));
    const others = new Set(cur.filter((r, k) => r && k !== i).flatMap(buyItems));
    const usedIds = new Set(cur.map((r) => r && r.id));
    return candidates(s, i, ctx)
      .filter((r) => !usedIds.has(r.id))
      .map((r) => {
        const trial = cur.slice();
        trial[i] = r;
        const items = buyItems(r);
        return { recipe: r, score: planScore(trial, ctx).total, shares: items.filter((g) => others.has(g)).map((g) => CAT.get(g).name), adds: items.filter((g) => !others.has(g)).length };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, limit || 8);
  };
  /** Items a planned meal shares with the other meals (for the "reuses …" hint). */
  P.sharedWith = function (i) {
    const plan = P.current();
    if (!plan || !plan.meals[i]) return [];
    const mine = new Set(buyItems(P.recipe(plan.meals[i].recipe)));
    const out = new Map();
    plan.meals.forEach((m, k) => {
      if (k === i) return;
      buyItems(P.recipe(m.recipe)).forEach((g) => mine.has(g) && out.set(g, (out.get(g) || []).concat(k)));
    });
    return [...out.entries()].map(([g, ks]) => ({ gid: g, name: CAT.get(g).name, meals: ks }));
  };
  /** Plan summary: per-serving averages and how much the list overlaps. */
  P.summary = function (plan) {
    plan = plan || P.current();
    if (!plan) return null;
    const rs = plan.meals.map((m) => P.recipe(m.recipe)).filter(Boolean);
    const ns = rs.map(P.nutrition);
    const avg = (k) => Math.round(ns.reduce((a, n) => a + n.exact[k], 0) / (ns.length || 1));
    const sc = planScore(plan.meals.map((m) => P.recipe(m.recipe)), context({ settings: plan.settings }));
    const L = P.shoppingList(plan);
    const eaten = P.schedule(plan).reduce((a, d) => a + (d.lunch ? 1 : 0) + (d.dinner ? 1 : 0), 0);
    return {
      cooks: rs.length, meals: eaten, avg: { cal: Math.round(avg('cal') / 10) * 10, p: avg('p'), c: avg('c'), f: avg('f') },
      toBuy: L.toBuy, shared: sc.parts.shared, minutes: rs.reduce((a, r) => a + P.totalTime(r), 0),
    };
  };

  /* ═════════════════════ SHOPPING LIST ═════════════════════ */
  /** "2½ lb" · "2 onions" · "1 × 12 oz bag" */
  P.buyText = function (item, b) {
    const x = item.buy;
    if (b.kind === 'w') {
      const each = x.each ? ` (≈ ${Math.max(1, Math.round(b.bought / x.each[0]))} ${Math.round(b.bought / x.each[0]) > 1 ? x.each[2] : x.each[1]})` : '';
      return `${fq(b.n)} lb${each}`;
    }
    if (b.kind === 'count') return `${b.n} ${b.n > 1 ? x.pl : x.count}`;
    return `${b.n} ${packWords(x, b.n)}`;
  };
  // "14.5 oz can" → "can (14.5 oz)"; "1 lb packs" → "packs (1 lb each)"; "10-count pack" → "pack (10-count)"
  function packWords(x, n) {
    const label = n > 1 ? x.pl || x.pack : x.pack;
    const m = /^(\d[\d.]*\s?(?:oz|lb)|\d+-count)\s+(.*)$/.exec(label);
    if (!m) return label;
    const rest = m[2].replace(/\s*\(.*\)$/, '');
    const extra = /\((.*)\)$/.exec(m[2]);
    return `${rest} (${m[1]}${n > 1 ? ' each' : ''}${extra ? ', ' + extra[1].replace(/ each$/, '') : ''})`;
  }
  P._packWords = packWords;
  /** The amount the recipes use, in the most natural unit ("uses 1½ onions", "uses ≈ 10 oz"). */
  P.needText = function (item, grams) {
    const x = item.buy;
    if (item.show) {
      const n = grams / item.show[0];
      const q = n < 1 ? Math.max(0.25, Math.round(n * 4) / 4) : n >= 5 ? Math.round(n) : Math.round(n * 4) / 4;
      return `${fq(q)} ${q > 1.01 ? item.show[2] : item.show[1]}`;
    }
    if (x.count) {
      const q = Math.max(0.25, Math.round((grams / x.g) * 4) / 4);
      return `${fq(q)} ${q > 1.01 ? x.pl : x.count}`;
    }
    if (item.staple) {
      const tsp = P.gramsPer(item, 'tsp');
      if (tsp) return M.fmtAmount(grams / tsp, 'tsp');
    }
    const oz = grams / WEIGHT.oz;
    return oz >= 16 ? `${fq(Math.round((oz / 16) * 4) / 4)} lb` : `${oz < 4 ? Math.round(oz * 2) / 2 : Math.round(oz)} oz`;
  };

  // Manual items: "2 lb chicken thighs", "bananas", "3 cans black beans"
  const NUMW = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  const UW = { lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb', oz: 'oz', ounce: 'oz', ounces: 'oz', g: 'g', kg: 'kg', cup: 'cup', cups: 'cup', tbsp: 'tbsp', tsp: 'tsp', can: 'pack', cans: 'pack', bag: 'pack', bags: 'pack', pack: 'pack', packs: 'pack', package: 'pack', packages: 'pack', bunch: 'pack', bunches: 'pack', head: 'pack', heads: 'pack', jar: 'pack', jars: 'pack', box: 'pack', boxes: 'pack', bottle: 'pack', bottles: 'pack', carton: 'pack', cartons: 'pack', tub: 'pack', tubs: 'pack', block: 'pack', dozen: 'dozen' };
  P.parseExtra = function (text) {
    const raw = String(text || '').trim().replace(/\s+/g, ' ');
    let t = raw, n = null, unit = null;
    const m = /^(\d+\s+\d\/\d|\d+\/\d|\d*\.?\d+|[¼½¾⅓⅔]|a|an|one|two|three|four|five|six)\b\s*/i.exec(t) || /^([¼½¾⅓⅔])\s*/.exec(t);
    if (m && !(NUMW[m[1].toLowerCase()] && !/^\s*\S/.test(t.slice(m[0].length)))) {
      const s = m[1].toLowerCase();
      if (NUMW[s] != null) n = NUMW[s];
      else if (/\//.test(s)) {
        const [w, f] = s.includes(' ') ? s.split(/\s+/) : ['0', s];
        const [a, b] = f.split('/');
        n = +w + +a / +b;
      } else n = +s;
      t = t.slice(m[0].length);
      const u = /^([a-z]+)\.?\b\s*(?:of\s+)?/i.exec(t);
      if (u && UW[u[1].toLowerCase()]) {
        unit = { word: u[1].toLowerCase(), kind: UW[u[1].toLowerCase()] };
        t = t.slice(u[0].length);
      }
    }
    return { text: raw, n, unit, name: t.trim() || raw };
  };
  let MATCH = null;
  function matchIndex() {
    if (MATCH) return MATCH;
    MATCH = [];
    WT.GROCERY.forEach((it) => [it.name, it.name.replace(/\s*\(.*\)\s*/g, ' ')].concat(it.a).forEach((n) => MATCH.push({ key: ING.singAll(n), it })));
    MATCH.sort((a, b) => b.key.length - a.key.length);
    return MATCH;
  }
  const MODIFIERS = new Set('fresh organic large small medium big ripe red green yellow white sweet baby frozen chopped sliced diced minced whole raw low sodium reduced fat lean extra virgin boneless skinless plain unsalted salted shredded grated crumbled canned dried dry bag bags of a an the some more can cans jar jars box boxes pack packs package bunch bunches head heads loose flour corn wheat brand store family size value bulk few couple dozen'.split(' '));
  /** The catalog item a typed name refers to (exact name/alias first, then the longest alias inside the text). */
  P.matchItem = function (name) {
    const t = ING.singAll(name);
    if (!t) return null;
    const exact = matchIndex().find((e) => e.key === t);
    if (exact) return exact.it;
    // "2 large red onions" → Onions, but "avocado oil" is not Avocados and "ground chicken" is not chicken breasts
    const inside = matchIndex().find((e) => e.key.length > 3 && (' ' + t + ' ').includes(' ' + e.key + ' ') && (' ' + t + ' ').replace(' ' + e.key + ' ', ' ').trim().split(/\s+/).every((w) => !w || MODIFIERS.has(w)));
    return inside ? inside.it : null;
  };
  /** Grams for a parsed manual quantity of a catalog item (null when it can't be converted). */
  function extraGrams(item, p) {
    const b = item.buy;
    if (p.n == null) return null;
    if (!p.unit) {
      if (item.show && ['egg', 'tortilla', 'roll', 'bun', 'pita', 'carrot', 'green onion', 'clove', 'stalk', 'can'].includes(item.show[1])) return p.n * item.show[0];
      if (b.count) return p.n * b.g;
      if (b.w) return p.n * (b.each ? b.each[0] : WEIGHT.lb);
      return p.n * b.g;
    }
    if (p.unit.kind === 'pack') return p.n * (b.g || (b.each ? b.each[0] : WEIGHT.lb));
    if (p.unit.kind === 'dozen') return p.n * 12 * (P.gramsPer(item, 'egg') || 50);
    const g = P.gramsPer(item, p.unit.kind);
    return g == null ? null : p.n * g;
  }
  const AISLE_OF_CAT = { protein: 'meat', carb: 'pantry', veg: 'produce', fruit: 'produce', dairy: 'dairy', other: 'other', pantry: 'pantry' };

  /** Add something by hand. Matching items merge into the existing row (no duplicates). Returns the row id. */
  P.addExtra = function (text) {
    const plan = P.current();
    if (!plan) return null;
    const p = P.parseExtra(text);
    if (!p.name) return null;
    const it = P.matchItem(p.name);
    const e = { id: 'x-' + WT.uid(), text: p.text, at: new Date().toISOString() };
    if (it) {
      e.gid = it.id;
      e.grams = extraGrams(it, p);
      delete plan.list.removed[it.id];
      if (it.staple) plan.list.need[it.id] = true;
      delete plan.list.checked[it.id];
    } else {
      const est = ING.estimate(p.name, null);
      e.name = p.name[0].toUpperCase() + p.name.slice(1);
      e.key = 'x:' + ING.singAll(p.name);
      e.aisle = AISLE_OF_CAT[est.confidence === 'category' ? 'other' : est.cat] || 'other';
      e.n = p.n;
      e.unit = p.unit ? p.unit.word : '';
      delete plan.list.checked[e.key];
    }
    plan.list.extra.push(e);
    touch(plan);
    return e.gid || e.key;
  };

  /**
   * The consolidated list. Returns {
   *   sections: [{ aisle, name, items: [row] }], staples: [row], removed: [row], toBuy, checked, text }
   * row: { id, name, buy, need, uses: [recipe names], checked, staple, manual, extraOnly, approx }
   */
  P.shoppingList = function (plan) {
    plan = plan || P.current();
    if (!plan) return null;
    const s = plan.settings;
    const L = plan.list;
    const need = new Map(), uses = new Map();
    plan.meals.forEach((m, i) => {
      const r = P.recipe(m.recipe);
      if (!r) return;
      P.lines(r, P.servingsFor(s, i, r)).forEach((l) => {
        if (l.grams == null || l.gid === 'salt-pepper') return;
        need.set(l.gid, (need.get(l.gid) || 0) + l.grams);
        uses.set(l.gid, [...new Set((uses.get(l.gid) || []).concat(r.name))]);
      });
    });
    const manual = new Map(), extraRows = new Map();
    L.extra.forEach((e) => {
      if (e.gid && CAT.get(e.gid)) {
        manual.set(e.gid, (manual.get(e.gid) || []).concat(e));
        if (e.grams != null) need.set(e.gid, (need.get(e.gid) || 0) + e.grams);
        else if (!need.has(e.gid)) need.set(e.gid, CAT.get(e.gid).buy.g || (CAT.get(e.gid).buy.each ? CAT.get(e.gid).buy.each[0] : WEIGHT.lb));
      } else if (e.key) {
        const cur = extraRows.get(e.key);
        if (cur) {
          if (cur.n != null && e.n != null && cur.unit === e.unit) cur.n += e.n;
          else cur.texts.push(e.text);
          cur.ids.push(e.id);
        } else extraRows.set(e.key, { key: e.key, name: e.name, aisle: e.aisle, n: e.n, unit: e.unit, texts: [], ids: [e.id] });
      }
    });
    const rows = [], staples = [], removed = [];
    need.forEach((g, gid) => {
      const it = CAT.get(gid);
      const b = P.buyFor(it, g);
      const row = {
        id: gid, name: it.name, aisle: it.aisle, grams: g, buy: it.staple && !L.need[gid] ? '' : P.buyText(it, b), buyN: b.n, need: P.needText(it, g),
        leftover: b.kind !== 'w' && b.bought - g > b.unitG * 0.25 ? P.needText(it, b.bought - g) : '',
        exact: Math.abs(b.bought - g) < 0.06 * b.unitG,
        uses: uses.get(gid) || [], manual: (manual.get(gid) || []).map((e) => e.text), staple: !!it.staple && !L.need[gid], approx: it.approx || '',
      };
      row.checked = L.checked[gid] != null && +L.checked[gid] >= b.n - 1e-9;
      row.short = L.checked[gid] != null && !row.checked; // checked earlier, but the plan now needs more
      // Removed ("I have it") with the amount needed then: if a swap or more people needs more, it comes back, flagged
      const rem = L.removed[gid];
      row.back = typeof rem === 'number' && b.n > rem + 1e-9;
      if (rem && !row.back) removed.push(row);
      else if (row.staple) staples.push(row);
      else rows.push(row);
    });
    extraRows.forEach((x) => {
      const q = x.n != null ? `${fq(x.n)}${x.unit ? ' ' + x.unit : ''}` : '';
      const row = { id: x.key, name: x.name, aisle: x.aisle, buy: [q].concat(x.texts.map((t) => '+ ' + t)).filter(Boolean).join(' '), need: '', uses: [], manual: ['added by you'], extraOnly: true, ids: x.ids, checked: !!L.checked[x.key] };
      if (L.removed[x.key]) removed.push(row);
      else rows.push(row);
    });
    const order = Object.keys(WT.AISLES);
    const sections = order
      .map((a) => ({ aisle: a, name: WT.AISLES[a], items: rows.filter((r) => r.aisle === a).sort((x, y) => x.checked - y.checked || x.name.localeCompare(y.name)) }))
      .filter((sec) => sec.items.length);
    staples.sort((x, y) => x.name.localeCompare(y.name));
    const toBuy = rows.length, checked = rows.filter((r) => r.checked).length;
    return { sections, staples, removed, toBuy, checked, text: listText(sections) };
  };
  function listText(sections) {
    return sections.map((s) => `${s.name}\n` + s.items.map((r) => `${r.checked ? '[x]' : '[ ]'} ${r.name}${r.buy ? ' — ' + r.buy : ''}`).join('\n')).join('\n\n');
  }
  P.check = function (id) {
    const plan = P.current();
    if (!plan) return false;
    const L = P.shoppingList(plan);
    const row = L.sections.flatMap((s) => s.items).find((r) => r.id === id);
    if (!row) return false;
    if (row.checked) delete plan.list.checked[id];
    else {
      plan.list.checked[id] = row.extraOnly ? 1 : row.buyN;
      delete plan.list.removed[id]; // bought after all
    }
    touch(plan);
    return !row.checked;
  };
  P.remove = function (id) {
    const plan = P.current();
    if (!plan) return;
    if (String(id).startsWith('x:')) plan.list.extra = plan.list.extra.filter((e) => e.key !== id);
    else {
      const row = P.shoppingList(plan).sections.flatMap((x) => x.items).find((r) => r.id === id);
      // remember how much the plan needed when you said you have it (true = any amount, from older data)
      plan.list.removed[id] = row && row.buyN != null ? row.buyN : true;
      plan.list.extra = plan.list.extra.filter((e) => e.gid !== id);
    }
    delete plan.list.checked[id];
    touch(plan);
  };
  P.restore = function (id) {
    const plan = P.current();
    if (!plan) return;
    delete plan.list.removed[id];
    touch(plan);
  };
  /** A pantry staple you're out of: moves onto the list (or back to "have it"). */
  P.toggleNeed = function (id) {
    const plan = P.current();
    if (!plan) return;
    if (plan.list.need[id]) delete plan.list.need[id];
    else plan.list.need[id] = true;
    delete plan.list.checked[id];
    touch(plan);
  };
  P.clearChecked = function () {
    const plan = P.current();
    if (!plan) return;
    plan.list.checked = {};
    touch(plan);
  };

  /* ═════════════════════ LOGGING ═════════════════════ */
  /** Log one serving of a recipe to the food diary with its ingredient-based totals (labelled an estimate). */
  P.logServing = function (recipeId, date) {
    const N = WT.nut;
    const r = P.recipe(recipeId);
    if (!N || !r) return null;
    const n = P.nutrition(r);
    const allYours = n.ingredients > 0 && n.estimated === 0;
    const added = N.addItems([{
      name: r.name, qty: 1, unit: 'serving', per: { p: Math.round(n.exact.p), cal: Math.round(n.exact.cal), c: Math.round(n.exact.c), f: Math.round(n.exact.f) },
      src: 'recipe', conf: allYours ? 'user' : 'estimated', text: r.name,
      note: `Meal plan · 1 of ${r.servings} servings · calculated from ${n.ingredients} ingredients${allYours ? '' : ' (estimates)'}`,
    }], date);
    if (added && added[0]) added[0].recipe = { key: 'lib:' + r.id, servings: r.servings, ingredients: r.ing.map((x) => x[0]) };
    WT.save();
    return added && added[0];
  };

  /* ═════════════════════ UTIL ═════════════════════ */
  function rng(seed) {
    let a = (typeof seed === 'number' ? seed : String(seed).split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  P._rng = rng;
})();
