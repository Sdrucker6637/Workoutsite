/* Ingredient-based estimates for café drinks (lattes, cappuccinos, mochas, cold brew, protein lattes …).
 *
 * Used when an exact menu item or product can't be found: "Dunkin sugar-free vanilla oat latte",
 * "large iced protein latte with almond milk". The drink is built from its parts — milk, espresso, syrup
 * pumps, added protein, whipped cream — using USDA reference values per 100 g for the milks and typical
 * café recipes for the amounts. The result is ALWAYS status 'estimated', lists every assumption it made, and
 * can be edited before logging. It never claims to be the chain's published value.
 *
 *   WT.estimate.drink(text) → null | { name, per: {cal,p,c,f}, unit: 'drink', size, assumptions: [..], sources: [..] }
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  const E = (WT.estimate = WT.estimate || {});

  // per 100 g [cal, protein, carbs, fat]
  const MILKS = {
    '2%': { n: '2% milk', v: [50, 3.3, 4.8, 2.0], src: 'USDA FDC SR Legacy 171267 (milk, reduced fat 2%)' },
    nonfat: { n: 'nonfat milk', v: [34, 3.4, 5.0, 0.1], src: 'USDA FDC SR Legacy 171269 (milk, nonfat)' },
    whole: { n: 'whole milk', v: [61, 3.2, 4.8, 3.3], src: 'USDA FDC SR Legacy 171265 (milk, whole 3.25%)' },
    oat: { n: 'oat milk', v: [59, 1.0, 6.6, 3.0], src: 'typical barista oat milk label (estimate)' },
    almond: { n: 'almond milk', v: [25, 0.6, 2.5, 1.4], src: 'typical café almond milk label (estimate)' },
    soy: { n: 'soy milk', v: [54, 3.0, 5.0, 1.8], src: 'typical sweetened soy milk label (estimate)' },
    coconut: { n: 'coconut milk', v: [30, 0.2, 3.0, 2.0], src: 'typical coconut milk beverage label (estimate)' },
    breve: { n: 'half-and-half', v: [131, 3.1, 4.3, 11.5], src: 'USDA FDC SR Legacy 170859 (half and half)' },
  };
  const MILK_WORDS = [
    [/\b(?:2%|2 percent|two percent|reduced fat)\b/, '2%'], [/\b(?:nonfat|non fat|skim|skinny|fat free)\b/, 'nonfat'], [/\bwhole\b/, 'whole'],
    [/\b(?:oat|oatmilk|oatly)\b/, 'oat'], [/\b(?:almond|almondmilk)\b/, 'almond'], [/\b(?:soy|soymilk)\b/, 'soy'], [/\bcoconut\b/, 'coconut'], [/\b(?:breve|half and half)\b/, 'breve'],
  ];
  // milk in grams by drink size (hot / iced, iced drinks are part ice); typical café builds
  const SIZES = {
    small: { n: 'Small / Tall (12 oz)', hot: 290, iced: 180, shots: 1, pumps: 3 },
    medium: { n: 'Medium / Grande (16 oz)', hot: 370, iced: 250, shots: 2, pumps: 4 },
    large: { n: 'Large / Venti (20 oz hot, 24 oz iced)', hot: 470, iced: 360, shots: 2, shotsIced: 3, pumps: 5, pumpsIced: 6 },
  };
  const SIZE_WORDS = { short: 'small', small: 'small', tall: 'small', medium: 'medium', regular: 'medium', grande: 'medium', large: 'large', venti: 'large', big: 'large' };
  // drink → share of the size's milk, default milk, extras
  const DRINKS = [
    { k: 'protein latte', re: /\bprotein\s+latte\b/, milk: 1, protein: true },
    { k: 'mocha', re: /\bmocha\b/, milk: 0.9, mocha: true, whip: true },
    { k: 'caramel macchiato', re: /\bcaramel\s+macchiato\b/, milk: 0.95, drizzle: true },
    { k: 'macchiato', re: /\bmacchiato\b/, milk: 0.95 },
    { k: 'flat white', re: /\bflat\s+white\b/, milk: 0.8, def: 'whole' },
    { k: 'cappuccino', re: /\bcappuccino\b/, milk: 0.6 },
    { k: 'cortado', re: /\bcortado\b/, milk: 0.35 },
    { k: 'chai latte', re: /\bchai\b/, milk: 0.75, chai: true },
    { k: 'matcha latte', re: /\bmatcha\b/, milk: 0.95, matcha: true },
    { k: 'latte', re: /\b(?:latte|cafe au lait)\b/, milk: 1 },
    { k: 'americano', re: /\bamericano\b/, milk: 0 },
    { k: 'cold brew', re: /\bcold\s+brew\b/, milk: 0, noShots: true },
    { k: 'iced coffee', re: /\biced\s+coffee\b/, milk: 0, noShots: true },
  ];
  const ESPRESSO = [3, 0.1, 0.5, 0]; // one 30 g shot (USDA espresso ≈ 9 kcal / 100 g)
  const PUMP = [20, 0, 5, 0]; // classic / flavored syrup, one pump
  const MOCHA_PUMP = [25, 0.5, 6, 0.8];
  const PROTEIN_ADD = [80, 20, 1, 0.5]; // ≈20 g added milk/whey protein
  const WHIP = [80, 0.5, 2, 8];
  const DRIZZLE = [15, 0, 2, 0.5];
  const CHAI = [90, 0, 22, 0]; // chai concentrate in a medium (sweetened)
  const MATCHA = [80, 1, 18, 0]; // sweetened matcha powder in a medium
  const FLAVORS = /\b(vanilla|caramel|hazelnut|cinnamon dolce|toffee nut|peppermint|pumpkin spice|brown sugar|lavender|white chocolate|white mocha|raspberry|mocha)\b/;

  const NOT_A_DRINK = /\b(?:bars?|cake|cakes|cookies?|muffins?|ice cream|yogurt|powder|shake|cereal|bread|donuts?|doughnuts?|pie|granola|creamer|pods?|k cups?|candy|chips|gum|frappuccino|frap|bottle|bottled|can|canned|beans|ground|syrup|sauce)\b/;
  const norm = (s) => ' ' + String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[-_]/g, ' ').replace(/\bsugarfree\b/g, 'sugar free').replace(/\bsf\b(?=\s+(?:vanilla|caramel|hazelnut|syrup|mocha|cinnamon))/g, 'sugar free').replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const add = (acc, v, k) => {
    for (let i = 0; i < 4; i++) acc[i] += v[i] * (k == null ? 1 : k);
  };
  const r5 = (v) => Math.round(v / 5) * 5;
  const r1 = (v) => Math.round(v * 2) / 2;

  /** Recognize a café drink in free text. Returns null for anything else. */
  E.drink = function (text) {
    const t = norm(text);
    // packaged foods that borrow a drink's name ("mocha protein bar", "bottled frappuccino", "latte k-cups")
    if (NOT_A_DRINK.test(t)) return null;
    const d = DRINKS.find((x) => x.re.test(t));
    if (!d) return null;
    const iced = /\b(?:iced|ice|cold)\b/.test(t) && d.k !== 'cold brew' ? true : d.k === 'cold brew' || d.k === 'iced coffee';
    const sw = (t.match(/\b(short|small|tall|medium|regular|grande|large|venti|big)\b/) || [])[1];
    const sizeK = sw ? SIZE_WORDS[sw] : 'medium';
    const S = SIZES[sizeK];
    const assumptions = [];
    const sources = new Set();
    const acc = [0, 0, 0, 0];
    assumptions.push(`${S.n}${iced ? ', iced' : ', hot'}${sw ? '' : ' (size not given)'}`);
    // milk
    const named = MILK_WORDS.find(([re]) => re.test(t));
    const milkK = named ? named[1] : d.def || '2%';
    const milkG = Math.round((iced ? S.iced : S.hot) * d.milk);
    const splash = d.milk === 0 && (named || /\b(?:with milk|splash|cream|creamer)\b/.test(t));
    if (milkG > 0 || splash) {
      const g = milkG || 30;
      add(acc, MILKS[milkK].v, g / 100);
      sources.add(MILKS[milkK].src);
      assumptions.push(`${g} g ${MILKS[milkK].n}${named ? '' : ' (milk not given — the usual default)'}`);
    }
    // espresso
    if (!d.noShots) {
      const shots = (t.match(/\b(\d|single|double|triple|quad)\s+shots?\b|\b(double|triple|quad)\b/) || []);
      const words = { single: 1, double: 2, triple: 3, quad: 4 };
      const n = shots[1] ? +shots[1] || words[shots[1]] : shots[2] ? words[shots[2]] : iced && S.shotsIced ? S.shotsIced : S.shots;
      add(acc, ESPRESSO, n);
      assumptions.push(`${n} espresso shot${n === 1 ? '' : 's'} (≈3 cal each)`);
    }
    // syrups
    const sugarFree = /\b(?:sugar free|no sugar|zero sugar|unsweetened|skinny)\b/.test(t);
    const flavor = (t.match(FLAVORS) || [])[1];
    const pumps = iced && S.pumpsIced ? S.pumpsIced : S.pumps;
    if (d.mocha) {
      add(acc, MOCHA_PUMP, pumps);
      assumptions.push(`${pumps} pumps of mocha sauce (≈25 cal each)`);
    } else if (flavor && flavor !== 'mocha') {
      if (sugarFree) assumptions.push(`${pumps} pumps of sugar-free ${flavor} syrup (counted as 0 cal)`);
      else {
        add(acc, PUMP, pumps);
        assumptions.push(`${pumps} pumps of ${flavor} syrup (≈20 cal, 5 g sugar each)`);
      }
    } else if (d.drizzle) {
      add(acc, PUMP, pumps - 1);
      assumptions.push(`${pumps - 1} pumps of vanilla syrup (≈20 cal each)`);
    }
    if (d.drizzle) {
      add(acc, DRIZZLE);
      assumptions.push('Caramel drizzle (≈15 cal)');
    }
    if (d.chai) {
      add(acc, CHAI, S.pumps / 4);
      assumptions.push('Sweetened chai concentrate');
    }
    if (d.matcha) {
      add(acc, MATCHA, S.pumps / 4);
      assumptions.push('Sweetened matcha powder');
    }
    // protein
    const protein = d.protein || /\bprotein\b/.test(t);
    if (protein) {
      add(acc, PROTEIN_ADD);
      assumptions.push('≈20 g added protein (protein-boosted milk or a scoop, ≈80 cal) — the amount varies by café');
    }
    // whipped cream
    const noWhip = /\b(?:no whip|without whip|no whipped cream|skinny)\b/.test(t);
    if ((d.whip && !noWhip) || (!noWhip && /\b(?:whip|whipped cream)\b/.test(t))) {
      add(acc, WHIP);
      assumptions.push('Whipped cream (≈80 cal) — say “no whip” to leave it out');
    }
    const label = [
      iced && d.k !== 'cold brew' && d.k !== 'iced coffee' ? 'Iced' : '',
      sugarFree && flavor ? `sugar-free ${flavor}` : flavor && flavor !== 'mocha' ? flavor : '',
      d.k,
      named ? `with ${MILKS[milkK].n}` : '',
      protein && !d.protein ? `${named ? 'and' : 'with'} added protein` : '',
    ].filter(Boolean).join(' ');
    return {
      name: label.charAt(0).toUpperCase() + label.slice(1) + ` (${S.n.split(' (')[0].replace('Small / ', '').replace('Medium / ', '').replace('Large / ', '')})`,
      kind: d.k, size: sizeK, iced, milk: milkK, sugarFree, protein,
      per: { cal: r5(acc[0]), p: r1(acc[1]), c: r1(acc[2]), f: r1(acc[3]) },
      unit: 'drink', status: 'estimated', assumptions, sources: [...sources],
    };
  };

  /** Encode / decode the text an estimate was built from, so a picked estimate can be rebuilt later. */
  E.ref = (text) => 'e:' + encodeURIComponent(String(text || '').trim().toLowerCase());
  E.fromRef = (ref) => (String(ref || '').startsWith('e:') ? E.drink(decodeURIComponent(String(ref).slice(2))) : null);
})();
