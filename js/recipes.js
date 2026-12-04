/* Weekly planner data: a grocery catalog and a library of real, named home-cooking recipes.
 *
 * GROCERY CATALOG (WT.GROCERY) — one canonical item per thing you buy. Recipes refer to these ids only, so the same
 * ingredient can never appear twice on the shopping list under different wording. Each item has:
 *   aisle     where it sits in a store (produce, meat, dairy, bakery, pantry, frozen, spices, condiments)
 *   nut       the js/ingredients.js entry its nutrition comes from (per 100 g, your own corrections apply)
 *   g         grams per unit for the units recipes use (lb / oz / g / kg are universal; tsp / tbsp / cup and the
 *             ingredient's own serving unit are derived from its nutrition entry when not given here)
 *   buy       how it is sold: { w: 'lb', step } by weight · { count, pl, g } by the piece · { pack, g } by the package
 *   staple    usually already in the kitchen (oil, spices, sauces): listed under "Pantry staples", not as a purchase
 *   perish    roughly how many days it keeps once bought (0 = shelf-stable); used to judge waste
 *   approx    shown when the nutrition comes from a close relative (kidney beans → typical black-bean values)
 *   a         other names people type (used to merge items you add by hand, and to match your avoid list)
 *   kw        broader words that also mean this item on an avoid list (sirloin → beef, cheddar → cheese)
 *
 * RECIPE LIBRARY (WT.PLAN_RECIPES) — written for ordinary kitchens: accessible ingredients, one pan / one pot or the air
 * fryer where it suits, and no flour or cornstarch (sauces are thickened by reduction, sour cream, cream cheese,
 * mashed beans or a little potato starch). Each line is [groceryId, quantity, unit, preparation].
 * Nutrition is never stored here: it is calculated from these quantities (js/planner.js).
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});

  WT.AISLES = {
    produce: 'Produce', meat: 'Meat & seafood', dairy: 'Dairy & eggs', bakery: 'Bread & tortillas',
    pantry: 'Pantry & canned', frozen: 'Frozen', condiments: 'Oils, sauces & condiments', spices: 'Spices & seasonings', other: 'Other',
  };

  const G = (id, name, aisle, o) => Object.assign({ id, name, aisle, nut: id, g: {}, buy: { pack: 'package', g: 100 }, staple: false, perish: 0, a: [] }, o || {});
  const spice = (id, name, o) => G(id, name, 'spices', Object.assign({ staple: true, buy: { pack: 'jar', g: 60 } }, o || {}));
  const cond = (id, name, o) => G(id, name, 'condiments', Object.assign({ staple: true, buy: { pack: 'bottle', g: 450 } }, o || {}));

  WT.GROCERY = [
    /* ── Produce ── */
    G('onion', 'Onions', 'produce', { g: { onion: 110, cup: 160 }, buy: { count: 'onion', pl: 'onions', g: 110 }, perish: 30, a: ['onion', 'yellow onion', 'yellow onions', 'red onion', 'red onions', 'white onion', 'sweet onion'] }),
    G('garlic', 'Garlic', 'produce', { g: { clove: 3 }, show: [3, 'clove', 'cloves'], buy: { pack: 'head (≈ 12 cloves)', pl: 'heads (≈ 12 cloves each)', g: 36 }, perish: 60, a: ['garlic cloves', 'garlic clove', 'head of garlic', 'fresh garlic'] }),
    G('ginger', 'Fresh ginger', 'produce', { show: [6, 'tbsp grated', 'tbsp grated'], buy: { pack: 'piece (2-inch)', pl: 'pieces (2-inch)', g: 30 }, perish: 21, a: ['ginger', 'ginger root'] }),
    G('bell-pepper', 'Bell peppers', 'produce', { g: { pepper: 150, cup: 150 }, buy: { count: 'bell pepper', pl: 'bell peppers', g: 150 }, perish: 10, a: ['bell pepper', 'red pepper', 'red peppers', 'green pepper', 'green peppers', 'red bell pepper', 'peppers', 'pepper'] }),
    G('jalapeno', 'Jalapeños', 'produce', { g: { pepper: 14 }, buy: { count: 'jalapeño', pl: 'jalapeños', g: 14 }, perish: 10, a: ['jalapeno', 'jalapeño', 'jalapenos'] }),
    G('tomato', 'Tomatoes', 'produce', { g: { tomato: 123, cup: 180 }, buy: { count: 'tomato', pl: 'tomatoes', g: 123 }, perish: 7, a: ['tomato', 'roma tomatoes', 'roma tomato'] }),
    G('cherry-tomatoes', 'Cherry tomatoes', 'produce', { nut: 'tomato', g: { cup: 150, pint: 285 }, show: [285, 'pint', 'pints'], buy: { pack: 'pint (10 oz)', pl: 'pints (10 oz)', g: 285 }, perish: 7, a: ['grape tomatoes', 'cherry tomato'] }),
    G('potato', 'Potatoes (baby or Yukon Gold)', 'produce', { g: { potato: 213 }, buy: { w: 'lb', step: 0.5 }, perish: 30, a: ['potato', 'potatoes', 'baby potatoes', 'yukon gold potatoes', 'gold potatoes', 'red potatoes', 'russet potatoes'] }),
    G('sweet-potato', 'Sweet potatoes', 'produce', { g: { 'sweet potato': 250 }, buy: { w: 'lb', step: 0.5, each: [250, 'sweet potato', 'sweet potatoes'] }, perish: 30, a: ['sweet potato', 'yams'] }),
    G('carrot', 'Carrots', 'produce', { g: { carrot: 61, cup: 128 }, show: [61, 'carrot', 'carrots'], buy: { pack: '1 lb bag', pl: '1 lb bags', g: 454 }, perish: 21, a: ['carrot', 'baby carrots'] }),
    G('celery', 'Celery', 'produce', { g: { stalk: 40, cup: 100 }, show: [40, 'stalk', 'stalks'], buy: { pack: 'bunch', pl: 'bunches', g: 450 }, perish: 14, a: ['celery stalks', 'celery stalk'] }),
    G('broccoli', 'Broccoli', 'produce', { g: { cup: 91, head: 300 }, buy: { count: 'head (crown)', pl: 'heads (crowns)', g: 300 }, perish: 7, a: ['broccoli crowns', 'broccoli florets', 'broccoli crown'] }),
    G('green-beans', 'Green beans', 'produce', { g: { cup: 100 }, buy: { w: 'lb', step: 0.25 }, perish: 7, a: ['string beans', 'green bean', 'haricots verts'] }),
    G('asparagus', 'Asparagus', 'produce', { g: { bunch: 454 }, show: [454, 'bunch', 'bunches'], buy: { pack: 'bunch (≈ 1 lb)', pl: 'bunches (≈ 1 lb each)', g: 454 }, perish: 5 }),
    G('zucchini', 'Zucchini', 'produce', { g: { zucchini: 200, cup: 124 }, buy: { count: 'zucchini', pl: 'zucchini', g: 200 }, perish: 7, a: ['courgette', 'zucchinis'] }),
    G('mushroom', 'Mushrooms', 'produce', { g: { cup: 70 }, buy: { pack: '8 oz pack', pl: '8 oz packs', g: 227 }, perish: 6, a: ['mushrooms', 'cremini mushrooms', 'baby bella mushrooms', 'white mushrooms', 'sliced mushrooms'] }),
    G('spinach', 'Baby spinach', 'produce', { g: { cup: 30 }, show: [30, 'cup', 'cups'], buy: { pack: '5 oz bag', pl: '5 oz bags', g: 142 }, perish: 5, a: ['spinach', 'fresh spinach'] }),
    G('coleslaw', 'Coleslaw mix (shredded cabbage)', 'produce', { nut: 'cabbage', g: { cup: 70, bag: 397 }, show: [70, 'cup', 'cups'], buy: { pack: '14 oz bag', pl: '14 oz bags', g: 397 }, perish: 7, a: ['coleslaw mix', 'shredded cabbage', 'cabbage', 'slaw mix'] }),
    G('green-onion', 'Green onions', 'produce', { g: { 'green onion': 15 }, show: [15, 'green onion', 'green onions'], buy: { pack: 'bunch (≈ 6)', pl: 'bunches (≈ 6 each)', g: 90 }, perish: 7, a: ['scallions', 'scallion', 'green onion', 'spring onions'] }),
    G('lettuce', 'Romaine lettuce', 'produce', { g: { cup: 47 }, buy: { count: 'romaine heart', pl: 'romaine hearts', g: 280 }, perish: 7, a: ['romaine', 'lettuce', 'romaine hearts'] }),
    G('cucumber', 'Cucumbers', 'produce', { g: { cucumber: 300, cup: 130 }, buy: { count: 'cucumber', pl: 'cucumbers', g: 300 }, perish: 7, a: ['cucumber', 'english cucumber'] }),
    G('lemon', 'Lemons', 'produce', { g: { lemon: 84, 'tbsp juice': 28 }, buy: { count: 'lemon', pl: 'lemons', g: 84 }, perish: 21, a: ['lemon', 'lemon juice'] }),
    G('lime', 'Limes', 'produce', { g: { lime: 67, 'tbsp juice': 33 }, buy: { count: 'lime', pl: 'limes', g: 67 }, perish: 21, a: ['lime', 'lime juice'] }),
    G('avocado', 'Avocados', 'produce', { g: { avocado: 136 }, buy: { count: 'avocado', pl: 'avocados', g: 136 }, perish: 4, a: ['avocado'] }),
    G('cilantro', 'Fresh cilantro', 'produce', { nut: 'herbs', show: [32, 'cup chopped', 'cups chopped'], buy: { pack: 'bunch', pl: 'bunches', g: 60 }, perish: 6, a: ['cilantro'] }),
    G('parsley', 'Fresh parsley', 'produce', { nut: 'herbs', show: [32, 'cup chopped', 'cups chopped'], buy: { pack: 'bunch', pl: 'bunches', g: 60 }, perish: 7, a: ['parsley', 'flat leaf parsley', 'italian parsley'] }),

    /* ── Meat & seafood ── */
    G('chicken-thigh', 'Boneless skinless chicken thighs', 'meat', { g: { thigh: 113 }, buy: { w: 'lb', step: 0.25, each: [113, 'thigh', 'thighs'] }, perish: 2, a: ['chicken thighs', 'chicken thigh', 'boneless chicken thighs', 'thighs'] }),
    G('chicken-breast', 'Boneless skinless chicken breasts', 'meat', { g: { breast: 227 }, buy: { w: 'lb', step: 0.25, each: [227, 'breast', 'breasts'] }, perish: 2, a: ['chicken breasts', 'chicken breast', 'boneless chicken breast', 'chicken'] }),
    G('ground-beef', 'Ground beef (90% lean)', 'meat', { kw: ['beef'], buy: { pack: '1 lb pack', pl: '1 lb packs', g: 454 }, perish: 2, a: ['ground beef', 'lean ground beef', 'hamburger meat', 'beef mince'] }),
    G('steak', 'Sirloin steak', 'meat', { kw: ['beef'], buy: { w: 'lb', step: 0.25 }, perish: 3, a: ['sirloin', 'top sirloin', 'steak', 'flank steak', 'beef sirloin'] }),
    G('ground-turkey', 'Ground turkey (93% lean)', 'meat', { buy: { pack: '1 lb pack', pl: '1 lb packs', g: 454 }, perish: 2, a: ['ground turkey', 'lean ground turkey', 'turkey mince'] }),
    G('ground-pork', 'Ground pork', 'meat', { buy: { pack: '1 lb pack', pl: '1 lb packs', g: 454 }, perish: 2, a: ['ground pork', 'pork mince'] }),
    G('italian-sausage', 'Italian sausage', 'meat', { g: { link: 100 }, buy: { pack: '1 lb pack (≈ 4–5 links)', pl: '1 lb packs (≈ 4–5 links each)', g: 454 }, perish: 3, a: ['italian sausages', 'sweet italian sausage', 'hot italian sausage', 'sausage links'] }),
    G('kielbasa', 'Kielbasa (smoked sausage)', 'meat', { kw: ['pork'], buy: { pack: '14 oz rope', pl: '14 oz ropes', g: 397 }, perish: 10, a: ['kielbasa', 'smoked sausage', 'polska kielbasa', 'andouille'] }),
    G('pork-chop', 'Boneless pork chops', 'meat', { g: { chop: 170 }, buy: { count: 'boneless chop (≈ 6 oz)', pl: 'boneless chops (≈ 6 oz each)', g: 170 }, perish: 3, a: ['pork chops', 'pork chop', 'boneless pork chops'] }),
    G('pork-tenderloin', 'Pork tenderloin', 'meat', { buy: { pack: 'tenderloin (≈ 1¼ lb)', pl: 'tenderloins (≈ 1¼ lb each)', g: 567 }, perish: 3, a: ['tenderloin', 'pork tenderloins'] }),
    G('shrimp', 'Shrimp (raw, peeled & deveined)', 'frozen', { kw: ['prawn', 'seafood'], buy: { pack: '1 lb bag', pl: '1 lb bags', g: 454 }, perish: 0, a: ['shrimp', 'prawns', 'raw shrimp', 'frozen shrimp', 'jumbo shrimp'] }),
    G('salmon', 'Salmon fillets', 'meat', { kw: ['seafood'], g: { fillet: 170 }, buy: { w: 'lb', step: 0.25, each: [170, 'fillet', 'fillets'] }, perish: 2, a: ['salmon', 'salmon fillet', 'atlantic salmon'] }),
    G('cod', 'Cod fillets', 'meat', { kw: ['seafood'], g: { fillet: 170 }, buy: { w: 'lb', step: 0.25, each: [170, 'fillet', 'fillets'] }, perish: 2, a: ['cod', 'cod fillet', 'white fish', 'haddock'] }),

    /* ── Dairy & eggs ── */
    G('eggs', 'Eggs (large)', 'dairy', { g: { egg: 50 }, show: [50, 'egg', 'eggs'], buy: { pack: 'dozen', pl: 'dozen', g: 600 }, perish: 28, a: ['egg', 'eggs', 'large eggs', 'dozen eggs'] }),
    G('sour-cream', 'Sour cream', 'dairy', { g: { cup: 230 }, show: [230, 'cup', 'cups'], buy: { pack: '16 oz tub', pl: '16 oz tubs', g: 454 }, perish: 14, a: ['sour cream'] }),
    G('greek-yogurt', 'Plain Greek yogurt', 'dairy', { approx: 'Greek yogurt uses nonfat values.', g: { cup: 227 }, show: [227, 'cup', 'cups'], buy: { pack: '16 oz tub', pl: '16 oz tubs', g: 454 }, perish: 14, a: ['greek yogurt', 'plain greek yogurt', 'yogurt'] }),
    G('cheddar', 'Shredded cheddar', 'dairy', { kw: ['cheese'], g: { cup: 113 }, show: [113, 'cup', 'cups'], buy: { pack: '8 oz bag', pl: '8 oz bags', g: 227 }, perish: 21, a: ['cheddar', 'cheddar cheese', 'shredded cheese', 'shredded cheddar'] }),
    G('mozzarella', 'Shredded mozzarella', 'dairy', { kw: ['cheese'], approx: 'Mozzarella uses part-skim values.', g: { cup: 113 }, show: [113, 'cup', 'cups'], buy: { pack: '8 oz bag', pl: '8 oz bags', g: 227 }, perish: 21, a: ['mozzarella', 'mozzarella cheese', 'shredded mozzarella'] }),
    G('parmesan', 'Grated Parmesan', 'dairy', { kw: ['cheese'], show: [80, 'cup', 'cups'], buy: { pack: '5 oz tub', pl: '5 oz tubs', g: 142 }, perish: 45, a: ['parmesan', 'parmesan cheese', 'parmigiano'] }),
    G('feta', 'Crumbled feta', 'dairy', { kw: ['cheese'], g: { cup: 150 }, buy: { pack: '4 oz container', pl: '4 oz containers', g: 113 }, perish: 10, a: ['feta', 'feta cheese'] }),
    G('cream-cheese', 'Cream cheese', 'dairy', { approx: 'Cream cheese uses light (⅓-less-fat) values; regular adds ≈ 40 cal per oz.', buy: { pack: '8 oz block', pl: '8 oz blocks', g: 227 }, perish: 21, a: ['cream cheese', 'light cream cheese'] }),
    G('milk', 'Milk', 'dairy', { g: { cup: 244 }, show: [244, 'cup', 'cups'], buy: { pack: 'quart', pl: 'quarts', g: 976 }, perish: 7, a: ['milk', '2% milk'] }),
    G('butter', 'Butter', 'dairy', { staple: true, buy: { pack: '1 lb (4 sticks)', g: 454 }, a: ['butter', 'unsalted butter', 'salted butter'] }),

    /* ── Bread & tortillas ── */
    G('tortilla', 'Tortillas (8-inch)', 'bakery', { kw: ['wheat'], g: { tortilla: 45 }, show: [45, 'tortilla', 'tortillas'], buy: { pack: '10-count pack', pl: '10-count packs', g: 450 }, perish: 10, a: ['tortillas', 'tortilla', 'wraps'] }),
    G('hoagie-roll', 'Hoagie rolls', 'bakery', { kw: ['wheat'], nut: 'bun', g: { roll: 85 }, show: [85, 'roll', 'rolls'], buy: { pack: '6-count pack', pl: '6-count packs', g: 510 }, perish: 5, a: ['hoagie rolls', 'sub rolls', 'rolls'] }),
    G('bun', 'Burger buns', 'bakery', { kw: ['wheat'], g: { bun: 52 }, show: [52, 'bun', 'buns'], buy: { pack: '8-count pack', pl: '8-count packs', g: 416 }, perish: 6, a: ['burger buns', 'hamburger buns', 'buns'] }),
    G('pita', 'Pita bread', 'bakery', { kw: ['wheat'], g: { pita: 64 }, show: [64, 'pita', 'pitas'], buy: { pack: '6-count pack', pl: '6-count packs', g: 384 }, perish: 6, a: ['pita', 'pitas', 'naan', 'flatbread'] }),

    /* ── Pantry & canned ── */
    G('rice', 'Long-grain white rice', 'pantry', { nut: 'rice-dry', g: { cup: 185 }, show: [185, 'cup dry', 'cups dry'], buy: { pack: '2 lb bag', pl: '2 lb bags', g: 907 }, a: ['rice', 'white rice', 'jasmine rice', 'basmati rice'] }),
    G('pasta', 'Pasta (dry)', 'pantry', { kw: ['wheat'], g: {}, buy: { pack: '1 lb box', pl: '1 lb boxes', g: 454 }, a: ['pasta', 'spaghetti', 'penne', 'rigatoni', 'rotini', 'fettuccine', 'linguine'] }),
    G('egg-noodles', 'Wide egg noodles', 'pantry', { kw: ['wheat'], buy: { pack: '12 oz bag', pl: '12 oz bags', g: 340 }, a: ['egg noodles', 'wide egg noodles', 'noodles'] }),
    G('canned-tomatoes', 'Canned diced tomatoes', 'pantry', { kw: ['tomato'], g: { can: 411, cup: 240 }, show: [411, 'can', 'cans'], buy: { pack: '14.5 oz can', pl: '14.5 oz cans', g: 411 }, a: ['diced tomatoes', 'canned tomatoes', 'crushed tomatoes', 'can of tomatoes'] }),
    G('tomato-paste', 'Tomato paste', 'pantry', { kw: ['tomato'], show: [16, 'tbsp', 'tbsp'], buy: { pack: '6 oz can', pl: '6 oz cans', g: 170 }, perish: 7, a: ['tomato paste'] }),
    G('marinara', 'Marinara sauce', 'pantry', { kw: ['tomato'], g: { cup: 250, jar: 680 }, show: [250, 'cup', 'cups'], buy: { pack: '24 oz jar', pl: '24 oz jars', g: 680 }, a: ['marinara', 'pasta sauce', 'spaghetti sauce', 'tomato sauce'] }),
    G('broth', 'Chicken broth', 'pantry', { tags: ['meat', 'poultry'], g: { cup: 240 }, show: [240, 'cup', 'cups'], buy: { pack: '32 oz carton', pl: '32 oz cartons', g: 960 }, perish: 10, a: ['chicken broth', 'chicken stock', 'broth', 'stock'] }),
    G('veg-broth', 'Vegetable broth', 'pantry', { nut: 'broth', g: { cup: 240 }, show: [240, 'cup', 'cups'], buy: { pack: '32 oz carton', pl: '32 oz cartons', g: 960 }, perish: 10, a: ['vegetable broth', 'vegetable stock', 'veggie broth'] }),
    G('beef-broth', 'Beef broth', 'pantry', { kw: ['beef'], tags: ['meat'], g: { cup: 240 }, show: [240, 'cup', 'cups'], buy: { pack: '32 oz carton', pl: '32 oz cartons', g: 960 }, perish: 10, a: ['beef broth', 'beef stock'] }),
    G('black-beans', 'Black beans (canned)', 'pantry', { g: { can: 240 }, show: [240, 'can', 'cans'], buy: { pack: '15 oz can', pl: '15 oz cans', g: 240 }, a: ['black beans', 'can of black beans'] }),
    G('kidney-beans', 'Kidney beans (canned)', 'pantry', { nut: 'black-beans', approx: 'Kidney beans use typical canned black-bean values (very similar).', g: { can: 240 }, show: [240, 'can', 'cans'], buy: { pack: '15 oz can', pl: '15 oz cans', g: 240 }, a: ['kidney beans', 'red kidney beans'] }),
    G('chickpeas', 'Chickpeas (canned)', 'pantry', { g: { can: 250 }, show: [250, 'can', 'cans'], buy: { pack: '15 oz can', pl: '15 oz cans', g: 250 }, a: ['chickpeas', 'garbanzo beans'] }),
    G('cannellini', 'Cannellini (white) beans, canned', 'pantry', { nut: 'chickpeas', approx: 'White beans use typical canned chickpea values (close; white beans have slightly fewer calories).', g: { can: 250 }, show: [250, 'can', 'cans'], buy: { pack: '15 oz can', pl: '15 oz cans', g: 250 }, a: ['white beans', 'cannellini beans', 'great northern beans', 'navy beans'] }),
    G('coconut-milk', 'Light coconut milk', 'pantry', { approx: 'Light coconut milk varies a lot by brand (≈ 60–125 cal per ¼ cup); check your can’s label.', g: { can: 400, cup: 240 }, show: [400, 'can', 'cans'], buy: { pack: '13.5 oz can', pl: '13.5 oz cans', g: 400 }, perish: 5, a: ['coconut milk', 'canned coconut milk'] }),
    G('lentils-dry', 'Red or brown lentils (dry)', 'pantry', { g: { cup: 192 }, show: [192, 'cup dry', 'cups dry'], buy: { pack: '1 lb bag', pl: '1 lb bags', g: 454 }, a: ['lentils', 'red lentils', 'brown lentils', 'dry lentils'] }),
    G('salsa', 'Salsa', 'pantry', { kw: ['tomato'], g: { cup: 260 }, show: [260, 'cup', 'cups'], buy: { pack: '16 oz jar', pl: '16 oz jars', g: 454 }, perish: 14, a: ['salsa', 'jarred salsa'] }),

    /* ── Frozen ── */
    G('peas', 'Frozen peas', 'frozen', { g: { cup: 144 }, show: [144, 'cup', 'cups'], buy: { pack: '12 oz bag', pl: '12 oz bags', g: 340 }, a: ['peas', 'frozen peas', 'green peas'] }),

    /* ── Oils, sauces & condiments (staples unless noted) ── */
    cond('olive-oil', 'Olive oil', { a: ['olive oil', 'oil', 'extra virgin olive oil'] }),
    cond('sesame-oil', 'Toasted sesame oil', { a: ['sesame oil'] }),
    cond('soy-sauce', 'Soy sauce', { a: ['soy sauce', 'low sodium soy sauce'] }),
    cond('honey', 'Honey', { a: ['honey'] }),
    cond('vinegar', 'Rice vinegar', { a: ['rice vinegar', 'red wine vinegar', 'vinegar'] }),
    cond('dijon', 'Dijon mustard', { a: ['dijon', 'mustard', 'dijon mustard'] }),
    cond('worcestershire', 'Worcestershire sauce', { a: ['worcestershire'] }),
    cond('sriracha', 'Sriracha', { a: ['sriracha', 'chili sauce'] }),
    cond('hot-sauce', 'Hot sauce (Frank’s-style)', { staple: false, buy: { pack: '12 oz bottle', pl: '12 oz bottles', g: 354 }, a: ['hot sauce', 'buffalo sauce', 'franks red hot', 'frank’s'] }),
    cond('potato-starch', 'Potato starch', { staple: false, buy: { pack: '16 oz bag', pl: '16 oz bags', g: 454 }, a: ['potato starch'] }), // not in most kitchens: listed to buy (remove it if you have some)
    cond('sesame-seeds', 'Sesame seeds', { a: ['sesame seeds'] }),

    /* ── Spices & seasonings (staples) ── */
    spice('salt-pepper', 'Salt and black pepper', { nut: 'salt-pepper', a: ['salt', 'black pepper', 'kosher salt', 'ground black pepper'] }),
    spice('garlic-powder', 'Garlic powder'),
    spice('onion-powder', 'Onion powder'),
    spice('paprika', 'Smoked paprika', { a: ['smoked paprika'] }),
    spice('sweet-paprika', 'Sweet paprika', { a: ['paprika', 'hungarian paprika'] }),
    spice('chili-powder', 'Chili powder'),
    spice('cumin', 'Ground cumin', { a: ['cumin'] }),
    spice('oregano', 'Dried oregano', { a: ['oregano'] }),
    spice('italian-seasoning', 'Italian seasoning'),
    spice('thyme', 'Dried thyme', { a: ['thyme'] }),
    spice('curry-powder', 'Curry powder', { a: ['curry'] }),
    spice('red-pepper-flakes', 'Red pepper flakes', { a: ['crushed red pepper', 'chili flakes'] }),
    spice('cajun', 'Cajun seasoning', { staple: false, a: ['cajun', 'creole seasoning'] }), // a blend many kitchens don't keep
  ];

  /* ═════════════════════ RECIPES ═════════════════════
   * protein  chicken · beef · pork · turkey · shrimp · fish · vegetarian (diet tags come from the ingredients)
   * style    what kind of dish it is (variety: no week of five pastas)   base  the starch it's built on
   * tags     one-pan · one-pot · sheet-pan · air-fryer · make-ahead · freezer · quick
   * cost     1 budget · 2 moderate · 3 pricier      keeps  days it keeps in the fridge (0 = best eaten fresh)
   */
  const R = (o) => Object.assign({ servings: 4, tags: [], cost: 2, keeps: 3, freezes: false }, o);
  WT.PLAN_RECIPES = [
    /* ───────── Chicken ───────── */
    R({ id: 'chicken-paprikash', name: 'Chicken paprikash with egg noodles', protein: 'chicken', cuisine: 'Hungarian', style: 'braise', base: 'noodles', tags: ['one-pot'], cost: 1, prep: 15, cook: 35, keeps: 3, freezes: true,
      summary: 'Chicken thighs simmered in a sweet-paprika, pepper and onion sauce, finished with sour cream and served over buttered egg noodles.',
      ing: [['chicken-thigh', 1.5, 'lb', 'cut into large chunks'], ['onion', 1, 'onion', 'diced'], ['bell-pepper', 1, 'pepper', 'diced'], ['garlic', 3, 'clove', 'minced'], ['sweet-paprika', 2, 'tbsp'], ['tomato-paste', 1, 'tbsp'], ['broth', 1, 'cup'], ['sour-cream', 0.5, 'cup'], ['egg-noodles', 8, 'oz'], ['butter', 1, 'tbsp'], ['olive-oil', 1, 'tbsp'], ['parsley', 2, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Pat the chicken thighs dry and season with salt and pepper. Heat the olive oil in a large pot or deep skillet over medium-high heat and brown the chicken on all sides, about 5 minutes. Transfer to a plate.',
        'Lower the heat to medium. Add the onion and bell pepper and cook until soft, 5–6 minutes, scraping up the browned bits. Stir in the garlic for 30 seconds.',
        'Take the pot off the heat and stir in the sweet paprika and tomato paste (paprika scorches easily). Return to the heat, pour in the chicken broth and bring to a simmer.',
        'Return the chicken and any juices. Cover and simmer gently for 20 minutes, until the chicken is tender and reaches 165°F (74°C). Uncover for the last 5 minutes so the sauce reduces and thickens.',
        'Meanwhile, cook the egg noodles in salted boiling water according to the package (about 7 minutes). Drain and toss with the butter.',
        'Take the pot off the heat. Temper the sour cream by stirring in a few spoonfuls of the hot sauce, then stir it into the pot (don’t boil it again or it can split). Season to taste.',
        'Serve the paprikash over the noodles, scattered with parsley.',
      ],
      storage: 'Keeps 3 days in the fridge. Store noodles separately if you can. Reheat gently with a splash of broth — don’t boil. The sauce (before adding sour cream) freezes for 3 months.' }),

    R({ id: 'lemon-garlic-chicken-potatoes', name: 'Lemon garlic chicken with crispy potatoes and green beans', protein: 'chicken', cuisine: 'American', style: 'sheet-pan', base: 'potato', tags: ['sheet-pan', 'one-pan'], cost: 1, prep: 15, cook: 35, keeps: 3,
      summary: 'Lemon, garlic and oregano chicken thighs roasted on one pan with crispy potatoes and green beans.',
      ing: [['chicken-thigh', 1.5, 'lb'], ['potato', 1.5, 'lb', 'halved or cut into 1-inch chunks'], ['green-beans', 0.75, 'lb', 'trimmed'], ['lemon', 1, 'lemon', 'zested and juiced'], ['garlic', 4, 'clove', 'minced'], ['olive-oil', 3, 'tbsp'], ['oregano', 2, 'tsp'], ['sweet-paprika', 1, 'tsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the oven to 425°F (220°C). Line a large sheet pan with foil or parchment.',
        'Toss the potatoes with 1½ tbsp of the olive oil, half the oregano, salt and pepper. Spread on the pan cut side down and roast for 15 minutes.',
        'Meanwhile, mix the remaining olive oil with the lemon zest, half the lemon juice, the garlic, the rest of the oregano, the paprika, salt and pepper. Toss the chicken thighs in it.',
        'Push the potatoes to the edges, add the chicken thighs in the middle and the green beans around them. Roast 18–22 minutes, until the chicken reaches 165°F (74°C) and the potatoes are crisp.',
        'Squeeze the remaining lemon juice over everything before serving.',
      ],
      storage: 'Keeps 3 days in the fridge. Re-crisp the potatoes in an air fryer at 380°F (195°C) for 4–5 minutes or a hot oven.' }),

    R({ id: 'chicken-fajitas', name: 'Chicken fajitas', protein: 'chicken', cuisine: 'Tex-Mex', style: 'tacos', base: 'tortilla', tags: ['one-pan', 'quick'], cost: 1, prep: 15, cook: 15, keeps: 3,
      summary: 'Chili-lime chicken strips seared with peppers and onions, served in warm tortillas with sour cream and cilantro.',
      ing: [['chicken-breast', 1.5, 'lb', 'sliced into thin strips'], ['bell-pepper', 3, 'pepper', 'sliced into strips'], ['onion', 1, 'onion', 'sliced'], ['lime', 1, 'lime', 'juiced'], ['chili-powder', 1, 'tbsp'], ['cumin', 1, 'tsp'], ['garlic-powder', 1, 'tsp'], ['paprika', 1, 'tsp'], ['olive-oil', 2, 'tbsp'], ['tortilla', 8, 'tortilla'], ['sour-cream', 0.5, 'cup'], ['cilantro', 0.25, 'cup', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Mix the chili powder, cumin, garlic powder, smoked paprika, salt and pepper. Toss the chicken strips with half the spice mix, 1 tbsp of the olive oil and half the lime juice.',
        'Heat a large skillet (cast iron is ideal) over medium-high heat. Cook the chicken in a single layer, in two batches if needed, 5–6 minutes until browned and cooked through (165°F / 74°C). Move to a plate.',
        'Add the remaining olive oil, the bell peppers, onion and the rest of the spice mix. Cook 5–6 minutes, until charred at the edges but still a little crisp.',
        'Return the chicken, squeeze over the remaining lime juice and toss.',
        'Warm the tortillas in a dry pan or wrapped in a damp paper towel in the microwave (30 seconds). Serve with the sour cream and cilantro.',
      ],
      storage: 'Keeps 3 days in the fridge; keep the tortillas separate. Reheat the filling in a hot skillet for 2–3 minutes.' }),

    R({ id: 'coconut-chicken-curry', name: 'Coconut chicken curry with spinach and rice', protein: 'chicken', cuisine: 'Indian-inspired', style: 'curry', base: 'rice', tags: ['one-pot', 'make-ahead'], cost: 1, prep: 15, cook: 30, keeps: 4, freezes: true,
      summary: 'Chicken thighs in a mild tomato–coconut curry with ginger and garlic, spinach stirred in at the end, over rice.',
      ing: [['chicken-thigh', 1.5, 'lb', 'cut into bite-size pieces'], ['onion', 1, 'onion', 'diced'], ['garlic', 4, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['curry-powder', 2, 'tbsp'], ['cumin', 1, 'tsp'], ['canned-tomatoes', 1, 'can'], ['coconut-milk', 1, 'can'], ['spinach', 3, 'cup'], ['rice', 1.25, 'cup'], ['olive-oil', 1, 'tbsp'], ['lime', 0.5, 'lime', 'juiced'], ['cilantro', 0.25, 'cup', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Rinse the rice and cook it with 2½ cups water: bring to a boil, cover, and simmer on low for 15 minutes; rest 5 minutes off the heat.',
        'Meanwhile, heat the olive oil in a large pot over medium heat. Cook the onion until soft and golden, 6–7 minutes. Add the garlic and ginger for 1 minute.',
        'Stir in the curry powder and cumin for 30 seconds until fragrant. Add the chicken thighs and stir to coat.',
        'Pour in the diced tomatoes and coconut milk, season with salt and pepper and bring to a simmer. Cook uncovered 15–18 minutes, stirring now and then, until the chicken is tender (165°F / 74°C) and the sauce has thickened.',
        'Stir in the spinach until wilted, then the lime juice. Taste for salt. Serve over the rice with cilantro.',
      ],
      storage: 'Tastes even better the next day. Keeps 4 days in the fridge, or freeze the curry (without rice) for up to 3 months. Reheat with a splash of water.' }),

    R({ id: 'honey-garlic-chicken-broccoli', name: 'Honey garlic chicken with broccoli and rice', protein: 'chicken', cuisine: 'Asian-inspired', style: 'stir-fry', base: 'rice', tags: ['one-pan'], cost: 1, prep: 10, cook: 25, keeps: 3,
      summary: 'Seared chicken in a glossy honey, garlic and soy glaze with tender-crisp broccoli over rice.',
      ing: [['chicken-thigh', 1.5, 'lb', 'cut into bite-size pieces'], ['broccoli', 1, 'head', 'cut into florets'], ['garlic', 4, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['soy-sauce', 0.25, 'cup'], ['honey', 3, 'tbsp'], ['vinegar', 1, 'tbsp'], ['potato-starch', 2, 'tsp'], ['olive-oil', 1, 'tbsp'], ['rice', 1.25, 'cup'], ['green-onion', 2, 'green onion', 'sliced'], ['sesame-seeds', 1, 'tsp']],
      steps: [
        'Cook the rice with 2½ cups water: boil, cover and simmer on low 15 minutes, then rest 5 minutes.',
        'Whisk the soy sauce, honey, rice vinegar, garlic, ginger, potato starch and 3 tbsp water in a bowl.',
        'Heat the olive oil in a large skillet over medium-high heat. Add the chicken thighs in a single layer — in two batches if they don’t fit — and cook 6–7 minutes, turning, until browned and cooked through (165°F / 74°C). Return all the chicken to the pan.',
        'Add the broccoli and 3 tbsp water, cover, and steam 3 minutes until bright green and tender-crisp.',
        'Stir the sauce, pour it in and toss for 1–2 minutes until it bubbles and turns glossy. Serve over the rice with green onions and sesame seeds.',
      ],
      storage: 'Keeps 3 days. Reheat in the microwave with a splash of water; the broccoli softens a little.' }),

    R({ id: 'air-fryer-cajun-chicken-sweet-potato', name: 'Air fryer Cajun chicken thighs with sweet potato wedges', protein: 'chicken', cuisine: 'Southern', style: 'roast', base: 'potato', tags: ['air-fryer'], cost: 1, prep: 10, cook: 40, keeps: 3,
      summary: 'Crisp-edged Cajun-spiced chicken thighs and smoky sweet potato wedges, with a cool yogurt-lime dip.',
      ing: [['chicken-thigh', 1.5, 'lb'], ['sweet-potato', 1.5, 'lb', 'cut into wedges'], ['cajun', 1, 'tbsp'], ['paprika', 1, 'tsp'], ['garlic-powder', 1, 'tsp'], ['olive-oil', 2, 'tbsp'], ['greek-yogurt', 0.5, 'cup'], ['lime', 1, 'lime', 'juiced'], ['green-onion', 2, 'green onion', 'sliced']],
      steps: [
        'Toss the sweet potato wedges with 1 tbsp olive oil, the smoked paprika and half the garlic powder. Air-fry in a single layer at 400°F (200°C) for 16–20 minutes, shaking once, until tender inside and browned — in two batches unless your basket is large. (Oven: 425°F / 220°C for 25–30 minutes on a sheet pan.)',
        'Rub the chicken thighs with the remaining olive oil, the Cajun seasoning and the rest of the garlic powder (Cajun seasoning is salty — no extra salt needed).',
        'Move the wedges to a plate. Air-fry the chicken in a single layer (in batches if needed) at 380°F (195°C) for 14–16 minutes, flipping halfway, until it reaches 165°F (74°C). Re-crisp the wedges for 2–3 minutes while the chicken rests. (Oven: add the chicken to the pan for the last 20 minutes.)',
        'Stir the Greek yogurt with half the lime juice and a pinch of the green onions for a dip. Squeeze the rest of the lime over the chicken and scatter the remaining green onions.',
      ],
      storage: 'Keeps 3 days. Re-crisp in the air fryer at 380°F (195°C) for 4–5 minutes. Keep the dip separate.' }),

    R({ id: 'white-bean-chicken-chili', name: 'White bean chicken chili', protein: 'chicken', cuisine: 'Tex-Mex', style: 'soup', base: 'beans', tags: ['one-pot', 'make-ahead', 'freezer'], cost: 1, prep: 15, cook: 35, keeps: 4, freezes: true, servings: 6,
      summary: 'A creamy, mildly spicy chili of chicken, white beans, jalapeño and cumin — thickened with mashed beans, no flour.',
      ing: [['chicken-breast', 1.5, 'lb'], ['cannellini', 3, 'can', 'drained and rinsed'], ['onion', 1, 'onion', 'diced'], ['jalapeno', 2, 'pepper', 'seeded and minced'], ['garlic', 4, 'clove', 'minced'], ['cumin', 2, 'tsp'], ['chili-powder', 1, 'tsp'], ['oregano', 1, 'tsp'], ['broth', 3, 'cup'], ['cream-cheese', 4, 'oz', 'softened'], ['lime', 1, 'lime', 'juiced'], ['cilantro', 0.25, 'cup', 'chopped'], ['olive-oil', 1, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large pot over medium heat. Cook the onion and jalapeños 5 minutes until soft, then the garlic, cumin, chili powder and oregano for 1 minute.',
        'Add the chicken breasts whole, the chicken broth and two cans of the white beans. Bring to a boil, then cover and simmer 20 minutes, until the chicken reaches 165°F (74°C).',
        'Meanwhile, mash the third can of beans with a fork into a rough paste.',
        'Lift out the chicken, shred it with two forks and return it to the pot with the mashed beans and the cream cheese. Simmer uncovered 8–10 minutes, stirring, until thick and creamy.',
        'Stir in the lime juice, season with salt and pepper, and serve topped with cilantro.',
      ],
      storage: 'Keeps 4 days in the fridge and freezes well for 3 months. Thicker after a night in the fridge — loosen with broth or water when reheating.' }),

    R({ id: 'greek-chicken-tzatziki', name: 'Sheet-pan Greek chicken with potatoes and tzatziki', protein: 'chicken', cuisine: 'Greek', style: 'sheet-pan', base: 'potato', tags: ['sheet-pan', 'one-pan'], cost: 2, prep: 20, cook: 35, keeps: 3,
      summary: 'Oregano-lemon chicken, potatoes, peppers and red onion roasted together, with a garlicky cucumber-yogurt tzatziki.',
      ing: [['chicken-breast', 1.5, 'lb', 'cut into 1½-inch chunks'], ['potato', 1.25, 'lb', 'cut into 1-inch chunks'], ['bell-pepper', 2, 'pepper', 'cut into chunks'], ['onion', 1, 'onion', 'cut into wedges'], ['lemon', 1.5, 'lemon', 'zested and juiced'], ['garlic', 4, 'clove', 'minced'], ['oregano', 1, 'tbsp'], ['olive-oil', 3, 'tbsp'], ['greek-yogurt', 1, 'cup'], ['cucumber', 0.5, 'cucumber', 'grated and squeezed dry'], ['feta', 2, 'oz'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the oven to 425°F (220°C). Toss the potatoes with 1 tbsp olive oil, salt and pepper and roast on a large sheet pan for 15 minutes.',
        'Mix 2 tbsp olive oil, the juice and zest of 1 lemon, three-quarters of the garlic, the oregano, salt and pepper. Toss the chicken, bell peppers and onion in it.',
        'Add the chicken and vegetables to the pan and roast 20 minutes, until the chicken reaches 165°F (74°C) and the edges are charred.',
        'For the tzatziki, stir the Greek yogurt with the grated cucumber, the remaining garlic, the juice of the remaining half lemon and a pinch of salt.',
        'Scatter the feta over the pan and serve with the tzatziki.',
      ],
      storage: 'Keeps 3 days; the tzatziki keeps 3 days in a sealed jar. Reheat the chicken and potatoes in the oven or air fryer.' }),

    R({ id: 'creamy-tuscan-chicken-pasta', name: 'Creamy Tuscan chicken pasta', protein: 'chicken', cuisine: 'Italian-American', style: 'pasta', base: 'pasta', tags: ['one-pan'], cost: 2, prep: 10, cook: 25, keeps: 3,
      summary: 'Seared chicken and penne in a Parmesan–cream cheese sauce with garlic, cherry tomatoes and spinach.',
      ing: [['chicken-breast', 1.25, 'lb', 'cut into bite-size pieces'], ['pasta', 10, 'oz', 'penne or rigatoni'], ['cherry-tomatoes', 1, 'pint', 'halved'], ['spinach', 3, 'cup'], ['garlic', 4, 'clove', 'minced'], ['cream-cheese', 3, 'oz'], ['broth', 1, 'cup'], ['parmesan', 0.5, 'cup'], ['italian-seasoning', 2, 'tsp'], ['red-pepper-flakes', 0.25, 'tsp'], ['olive-oil', 1, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Cook the pasta in salted boiling water until al dente. Save 1 cup of the pasta water, then drain.',
        'Meanwhile, season the chicken with the Italian seasoning, salt and pepper. Heat the olive oil in a large skillet over medium-high heat and cook the chicken 6–7 minutes until golden and cooked through (165°F / 74°C). Move to a plate.',
        'Lower the heat to medium. Add the cherry tomatoes and cook 5–6 minutes, pressing a few with a spoon, until they start to burst. Add the garlic and red pepper flakes for 30 seconds.',
        'Pour in the chicken broth, add the cream cheese and stir until smooth, 2 minutes. Stir in the spinach until it wilts, then the Parmesan.',
        'Toss in the pasta and chicken, adding splashes of pasta water until the sauce coats the pasta. Season to taste.',
      ],
      storage: 'Keeps 3 days. Reheat with a splash of water or broth to loosen the sauce.' }),

    R({ id: 'chicken-lo-mein', name: 'Chicken lo mein', protein: 'chicken', cuisine: 'Chinese-American', style: 'noodles', base: 'noodles', tags: ['one-pan', 'quick'], cost: 1, prep: 15, cook: 20, keeps: 3,
      summary: 'Egg noodles tossed with chicken, cabbage, carrots and peppers in a savory soy–sesame sauce.',
      ing: [['chicken-breast', 1, 'lb', 'thinly sliced'], ['egg-noodles', 8, 'oz'], ['coleslaw', 3, 'cup'], ['carrot', 2, 'carrot', 'cut into matchsticks'], ['bell-pepper', 1, 'pepper', 'thinly sliced'], ['green-onion', 4, 'green onion', 'cut into 1-inch pieces'], ['garlic', 3, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['soy-sauce', 3, 'tbsp'], ['honey', 1, 'tbsp'], ['sesame-oil', 2, 'tsp'], ['olive-oil', 1, 'tbsp']],
      steps: [
        'Cook the egg noodles 1 minute less than the package says. Drain and rinse briefly so they don’t stick.',
        'Whisk the soy sauce, honey, sesame oil and 2 tbsp water.',
        'Heat the olive oil in a large skillet or wok over high heat. Stir-fry the chicken 4–5 minutes until cooked through (165°F / 74°C). Push to the side.',
        'Add the carrots and bell pepper for 2 minutes, then the coleslaw mix, garlic, ginger and green onions for 1–2 minutes more.',
        'Add the noodles and sauce and toss for 1–2 minutes until everything is glossy and hot.',
      ],
      storage: 'Keeps 3 days. Reheat in a skillet or microwave with a splash of water.' }),

    R({ id: 'cheesy-chicken-broccoli-rice', name: 'One-pot cheesy chicken, broccoli and rice', protein: 'chicken', cuisine: 'American', style: 'casserole', base: 'rice', tags: ['one-pot'], cost: 1, prep: 10, cook: 30, keeps: 4, freezes: true,
      summary: 'Comfort-food skillet: chicken, rice and broccoli cooked together in broth and finished with melted cheddar.',
      ing: [['chicken-breast', 1.25, 'lb', 'cut into bite-size pieces'], ['rice', 1, 'cup'], ['broccoli', 1, 'head', 'cut into small florets'], ['onion', 0.5, 'onion', 'diced'], ['garlic', 2, 'clove', 'minced'], ['broth', 2.25, 'cup'], ['cheddar', 1, 'cup'], ['garlic-powder', 0.5, 'tsp'], ['sweet-paprika', 0.5, 'tsp'], ['olive-oil', 1, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Season the chicken with the garlic powder, paprika, salt and pepper. Heat the olive oil in a large deep skillet with a lid over medium-high heat and brown the chicken 4 minutes (it finishes cooking later).',
        'Add the onion and cook 3 minutes, then the garlic for 30 seconds. Stir in the rice to coat.',
        'Pour in the chicken broth, bring to a boil, then cover and simmer on low for 15 minutes.',
        'Scatter the broccoli on top, cover again and cook 5 minutes more, until the rice is tender, the broccoli is steamed and the chicken reaches 165°F (74°C).',
        'Take off the heat, stir in the cheddar until melted and season to taste.',
      ],
      storage: 'Keeps 4 days; freezes for 2 months. Add a splash of broth when reheating.' }),

    R({ id: 'buffalo-chicken-sweet-potatoes', name: 'Buffalo chicken stuffed sweet potatoes', protein: 'chicken', cuisine: 'American', style: 'stuffed', base: 'potato', tags: ['air-fryer', 'make-ahead'], cost: 1, prep: 10, cook: 40, keeps: 4,
      summary: 'Baked sweet potatoes filled with shredded buffalo chicken, topped with a yogurt-ranch drizzle and green onions.',
      ing: [['sweet-potato', 4, 'sweet potato', 'scrubbed'], ['chicken-breast', 1.25, 'lb'], ['hot-sauce', 0.33, 'cup'], ['butter', 1, 'tbsp', 'melted'], ['greek-yogurt', 0.5, 'cup'], ['garlic-powder', 0.5, 'tsp'], ['parsley', 1, 'tbsp', 'chopped'], ['celery', 2, 'stalk', 'finely diced'], ['green-onion', 2, 'green onion', 'sliced'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Prick the sweet potatoes and cook until soft: air fryer at 390°F (200°C) for 35–40 minutes, or oven at 400°F (200°C) for 45–50 minutes. (Microwave 8–10 minutes first to save time.)',
        'Meanwhile, put the chicken breasts in a pot, cover with water, add a pinch of salt and simmer gently 15–18 minutes until 165°F (74°C). Shred with two forks.',
        'Toss the chicken with the hot sauce and melted butter.',
        'Stir the Greek yogurt with the garlic powder, parsley, a pinch of salt and 1–2 tbsp water to make a drizzle.',
        'Split the sweet potatoes, fluff the insides and fill with the buffalo chicken. Top with celery, green onions and the yogurt drizzle.',
      ],
      storage: 'Keeps 4 days — store the chicken and potatoes separately and add the yogurt after reheating. Good for meal prep.' }),

    /* ───────── Beef ───────── */
    R({ id: 'beef-stuffed-peppers', name: 'Ground beef stuffed peppers', protein: 'beef', cuisine: 'American', style: 'stuffed', base: 'rice', tags: ['make-ahead', 'freezer'], cost: 1, prep: 20, cook: 40, keeps: 4, freezes: true,
      summary: 'Bell peppers filled with seasoned beef, rice and tomatoes, baked under melted mozzarella.',
      ing: [['bell-pepper', 4, 'pepper', 'tops cut off and seeded'], ['ground-beef', 1, 'lb'], ['rice', 0.5, 'cup'], ['onion', 1, 'onion', 'diced'], ['garlic', 3, 'clove', 'minced'], ['canned-tomatoes', 1, 'can'], ['tomato-paste', 1, 'tbsp'], ['italian-seasoning', 2, 'tsp'], ['mozzarella', 1, 'cup'], ['olive-oil', 1, 'tsp'], ['parsley', 1, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Cook the rice with 1 cup water: boil, cover and simmer on low 15 minutes. Heat the oven to 375°F (190°C).',
        'Heat the olive oil in a skillet over medium-high heat. Brown the ground beef with the onion, breaking it up, 7–8 minutes until no pink remains. Drain excess fat. Add the garlic for 30 seconds.',
        'Stir in the tomato paste, Italian seasoning, half the diced tomatoes, salt and pepper, and simmer 3 minutes. Mix in the cooked rice and half the mozzarella.',
        'Stand the peppers in a baking dish, fill them with the beef mixture and spoon the remaining diced tomatoes around them. Cover with foil and bake 25 minutes.',
        'Uncover, top with the remaining mozzarella and bake 10 minutes more until the peppers are tender and the cheese bubbles. Scatter with parsley. (Air fryer: microwave the empty peppers for 3 minutes first, then air-fry the filled peppers at 360°F / 180°C for 15–18 minutes, adding the cheese for the last 3.)',
      ],
      storage: 'Keeps 4 days and freezes well (wrap individually) for 3 months. Reheat covered at 350°F (175°C) or in the microwave.' }),

    R({ id: 'beef-stroganoff', name: 'Beef and mushroom stroganoff', protein: 'beef', cuisine: 'Russian-American', style: 'braise', base: 'noodles', tags: ['one-pan'], cost: 2, prep: 15, cook: 25, keeps: 3,
      summary: 'Seared sirloin strips and browned mushrooms in a tangy sour cream–Dijon sauce over egg noodles.',
      ing: [['steak', 1.5, 'lb', 'sliced into thin strips against the grain'], ['mushroom', 8, 'oz', 'sliced'], ['onion', 1, 'onion', 'thinly sliced'], ['garlic', 3, 'clove', 'minced'], ['beef-broth', 1.25, 'cup'], ['worcestershire', 1, 'tbsp'], ['dijon', 1, 'tsp'], ['potato-starch', 2, 'tsp'], ['sour-cream', 0.66, 'cup'], ['egg-noodles', 10, 'oz'], ['butter', 2, 'tbsp'], ['olive-oil', 1, 'tbsp'], ['parsley', 2, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Season the steak strips with salt and pepper. Heat the olive oil in a large skillet over high heat and sear the beef in two batches, 1–2 minutes per side — just browned, still pink inside. Move to a plate.',
        'Lower the heat to medium and add 1 tbsp of the butter. Cook the mushrooms and onion 8 minutes, until the mushrooms are browned and their liquid has evaporated. Add the garlic for 30 seconds.',
        'Whisk the potato starch into the beef broth with the Worcestershire sauce and Dijon. Pour it in and simmer 2–3 minutes until it thickens.',
        'Meanwhile, cook the egg noodles in salted water; drain and toss with the remaining butter.',
        'Take the skillet off the heat and stir in the sour cream, then return the beef and its juices and warm through gently for 1 minute (don’t boil). Serve over the noodles with parsley.',
      ],
      storage: 'Keeps 3 days. Reheat gently — on low heat or at half power — so the sour cream doesn’t split.' }),

    R({ id: 'ground-beef-tacos', name: 'Ground beef tacos with fresh pico de gallo', protein: 'beef', cuisine: 'Tex-Mex', style: 'tacos', base: 'tortilla', tags: ['one-pan', 'quick'], cost: 1, prep: 15, cook: 15, keeps: 3,
      summary: 'Homemade taco-spiced beef (no packet), quick pico de gallo, lettuce and cheddar in warm tortillas.',
      ing: [['ground-beef', 1, 'lb'], ['onion', 1, 'onion', 'finely diced, divided'], ['garlic', 2, 'clove', 'minced'], ['chili-powder', 1, 'tbsp'], ['cumin', 1.5, 'tsp'], ['paprika', 1, 'tsp'], ['oregano', 0.5, 'tsp'], ['tomato-paste', 1, 'tbsp'], ['tomato', 2, 'tomato', 'diced'], ['jalapeno', 1, 'pepper', 'seeded and minced'], ['lime', 1, 'lime', 'juiced'], ['cilantro', 0.25, 'cup', 'chopped'], ['lettuce', 2, 'cup', 'shredded'], ['cheddar', 0.75, 'cup'], ['tortilla', 8, 'tortilla'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Make the pico de gallo: mix the tomatoes, a quarter of the onion, the jalapeño, half the cilantro, half the lime juice and a pinch of salt. Set aside.',
        'Brown the ground beef with the rest of the onion in a large skillet over medium-high heat, breaking it up, 7–8 minutes until no pink remains. Drain excess fat.',
        'Add the garlic, chili powder, cumin, smoked paprika, oregano and tomato paste and stir 1 minute. Add ½ cup water and simmer 3–4 minutes until saucy. Finish with the remaining lime juice and season.',
        'Warm the tortillas in a dry skillet. Fill with the beef, lettuce, cheddar, pico de gallo and the rest of the cilantro.',
      ],
      storage: 'The beef keeps 3 days (and freezes for 3 months); the pico is best within 2 days. Keep tortillas and toppings separate.' }),

    R({ id: 'beef-and-broccoli', name: 'Beef and broccoli with rice', protein: 'beef', cuisine: 'Chinese-American', style: 'stir-fry', base: 'rice', tags: ['one-pan'], cost: 2, prep: 15, cook: 25, keeps: 3,
      summary: 'Takeout-style tender beef and broccoli in a ginger-garlic soy sauce, over rice.',
      ing: [['steak', 1.25, 'lb', 'sliced thin against the grain'], ['broccoli', 1, 'head', 'cut into florets'], ['garlic', 3, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['soy-sauce', 0.25, 'cup'], ['honey', 2, 'tbsp'], ['beef-broth', 0.5, 'cup'], ['potato-starch', 1, 'tbsp', 'divided'], ['sesame-oil', 1, 'tsp'], ['olive-oil', 1, 'tbsp'], ['rice', 1.25, 'cup'], ['green-onion', 2, 'green onion', 'sliced']],
      steps: [
        'Cook the rice with 2½ cups water: boil, cover, simmer on low 15 minutes, rest 5.',
        'Toss the steak with 1 tsp of the potato starch and 1 tbsp of the soy sauce. Whisk the rest of the soy sauce with the honey, beef broth, garlic, ginger, sesame oil and the remaining potato starch.',
        'Steam the broccoli: in a large skillet with ¼ cup water, covered, over high heat for 3 minutes. Drain and set aside.',
        'Wipe the skillet, heat the olive oil over high heat and sear the beef in a single layer, in two batches, 1–2 minutes per side (a crowded pan steams the beef grey). Return all the beef to the pan.',
        'Pour in the sauce and simmer 1–2 minutes until thick and glossy. Return the broccoli and toss. Serve over rice with green onions.',
      ],
      storage: 'Keeps 3 days. Reheat briefly so the beef stays tender.' }),

    R({ id: 'beef-bean-chili', name: 'Weeknight beef and bean chili', protein: 'beef', cuisine: 'American', style: 'soup', base: 'beans', tags: ['one-pot', 'make-ahead', 'freezer'], cost: 1, prep: 15, cook: 40, keeps: 5, freezes: true, servings: 6,
      summary: 'A thick, smoky chili of beef, two kinds of beans, peppers and tomatoes; topped with cheddar, sour cream and green onions.',
      ing: [['ground-beef', 1.5, 'lb'], ['onion', 1, 'onion', 'diced'], ['bell-pepper', 1, 'pepper', 'diced'], ['garlic', 4, 'clove', 'minced'], ['chili-powder', 2, 'tbsp'], ['cumin', 2, 'tsp'], ['paprika', 1, 'tsp'], ['oregano', 1, 'tsp'], ['tomato-paste', 2, 'tbsp'], ['canned-tomatoes', 2, 'can'], ['kidney-beans', 1, 'can', 'drained and rinsed'], ['black-beans', 1, 'can', 'drained and rinsed'], ['beef-broth', 1, 'cup'], ['cheddar', 0.75, 'cup'], ['sour-cream', 0.5, 'cup'], ['green-onion', 3, 'green onion', 'sliced'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'In a large pot over medium-high heat, brown the ground beef with the onion and bell pepper, breaking it up, 8–10 minutes. Drain excess fat.',
        'Add the garlic, chili powder, cumin, smoked paprika, oregano and tomato paste. Stir 1–2 minutes until the spices darken.',
        'Add the diced tomatoes, kidney beans, black beans and beef broth. Bring to a boil, then simmer uncovered 25–30 minutes, stirring occasionally, until thick. Mash a few beans against the side of the pot to thicken more.',
        'Season with salt and pepper. Serve topped with cheddar, sour cream and green onions.',
      ],
      storage: 'Better on day two. Keeps 5 days in the fridge and freezes for 4 months in portions.' }),

    R({ id: 'cottage-pie', name: 'Cottage pie (beef shepherd’s pie)', protein: 'beef', cuisine: 'British', style: 'casserole', base: 'potato', tags: ['make-ahead', 'freezer'], cost: 1, prep: 20, cook: 45, keeps: 4, freezes: true,
      summary: 'Savory beef, carrot and pea filling in a rich gravy under a golden mashed-potato top.',
      ing: [['ground-beef', 1.25, 'lb'], ['potato', 2, 'lb', 'peeled and cut into chunks'], ['onion', 1, 'onion', 'diced'], ['carrot', 2, 'carrot', 'diced'], ['peas', 1, 'cup'], ['garlic', 2, 'clove', 'minced'], ['tomato-paste', 2, 'tbsp'], ['worcestershire', 1, 'tbsp'], ['beef-broth', 1, 'cup'], ['thyme', 1, 'tsp'], ['milk', 0.5, 'cup'], ['butter', 2, 'tbsp'], ['cheddar', 0.5, 'cup'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Boil the potatoes in salted water until very tender, 15 minutes. Drain, then mash with the butter, milk, salt and pepper. Heat the oven to 400°F (200°C).',
        'Meanwhile, brown the ground beef in a large oven-safe skillet over medium-high heat, 6–7 minutes, breaking it up. Drain excess fat. Add the onion and carrots and cook 5 minutes, then the garlic.',
        'Stir in the tomato paste, thyme and Worcestershire sauce for 1 minute, then the beef broth. Simmer 8–10 minutes until the gravy is thick. Stir in the frozen peas and season.',
        'Spread the mashed potatoes over the filling (or transfer the filling to a baking dish first), rough up the top with a fork and sprinkle with the cheddar.',
        'Bake 20 minutes until bubbling and golden on top. Rest 5 minutes before serving.',
      ],
      storage: 'Keeps 4 days; freezes whole or in portions for 3 months. Reheat covered at 350°F (175°C), or microwave.' }),

    R({ id: 'spaghetti-meat-sauce', name: 'Spaghetti with simmered meat sauce', protein: 'beef', cuisine: 'Italian-American', style: 'pasta', base: 'pasta', tags: ['one-pot', 'freezer'], cost: 1, prep: 10, cook: 35, keeps: 4, freezes: true,
      summary: 'A proper weeknight ragù: beef, onion, carrot and garlic simmered with tomatoes and herbs, tossed with spaghetti and Parmesan.',
      ing: [['ground-beef', 1, 'lb'], ['pasta', 12, 'oz', 'spaghetti'], ['onion', 1, 'onion', 'finely diced'], ['carrot', 1, 'carrot', 'finely grated'], ['garlic', 4, 'clove', 'minced'], ['tomato-paste', 2, 'tbsp'], ['canned-tomatoes', 2, 'can', 'crushed or diced'], ['italian-seasoning', 2, 'tsp'], ['red-pepper-flakes', 0.25, 'tsp'], ['parmesan', 0.5, 'cup'], ['olive-oil', 1, 'tbsp'], ['parsley', 2, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large pot over medium heat. Cook the onion and carrot 6 minutes until soft. Add the garlic for 30 seconds.',
        'Raise the heat, add the ground beef and brown it, breaking it up, 6–7 minutes. Stir in the tomato paste, Italian seasoning and red pepper flakes for 1 minute.',
        'Add the canned tomatoes (blend or mash diced tomatoes for a smoother sauce), season with salt and pepper and simmer uncovered 20 minutes, stirring now and then, until thick.',
        'Cook the spaghetti in salted boiling water until al dente. Save ½ cup pasta water and drain.',
        'Toss the spaghetti with the sauce and half the Parmesan, loosening with pasta water. Serve with the rest of the Parmesan and parsley.',
      ],
      storage: 'The sauce keeps 4 days and freezes for 4 months. Store pasta and sauce separately for the best texture.' }),

    R({ id: 'garlic-butter-steak-bites', name: 'Garlic butter steak bites with air fryer potatoes', protein: 'beef', cuisine: 'American', style: 'skillet', base: 'potato', tags: ['air-fryer'], cost: 3, prep: 10, cook: 25, keeps: 2,
      summary: 'Seared sirloin bites in garlic-parsley butter with crispy air-fried potatoes and green beans.',
      ing: [['steak', 1.5, 'lb', 'cut into 1-inch cubes'], ['potato', 1.5, 'lb', 'cut into 1-inch chunks'], ['green-beans', 0.75, 'lb', 'trimmed'], ['garlic', 5, 'clove', 'minced'], ['butter', 2, 'tbsp'], ['olive-oil', 2, 'tbsp'], ['parsley', 2, 'tbsp', 'chopped'], ['sweet-paprika', 1, 'tsp'], ['garlic-powder', 0.5, 'tsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Toss the potatoes with 1 tbsp olive oil, the paprika, garlic powder, salt and pepper. Air-fry at 400°F (200°C) for 18–20 minutes, shaking twice, until crisp. (Oven: 425°F / 220°C, 30 minutes.)',
        'Toss the green beans with a little of the remaining olive oil and salt and air-fry 7–8 minutes after the potatoes (or roast alongside them for the last 15 minutes).',
        'Pat the steak dry and season well with salt and pepper. Heat the rest of the olive oil in a large skillet over high heat until shimmering. Sear the steak bites in a single layer in two or three batches — don’t crowd the pan — 2–3 minutes per batch, turning once, for medium (135°F / 57°C). Return all the steak to the pan.',
        'Lower the heat, add the butter and garlic and toss 1 minute until fragrant. Stir in the parsley. Serve with the potatoes and green beans, spooning over the garlic butter.',
      ],
      storage: 'Best fresh. Keeps 2 days; reheat the steak briefly in a hot pan so it doesn’t overcook.' }),

    R({ id: 'korean-beef-rice', name: 'Korean-style ground beef with rice and quick cucumbers', protein: 'beef', cuisine: 'Korean-inspired', style: 'skillet', base: 'rice', tags: ['one-pan'], cost: 1, prep: 10, cook: 25, keeps: 3,
      summary: 'Sweet-savory garlic-ginger ground beef over rice with crunchy quick-pickled cucumbers and green onions.',
      ing: [['ground-beef', 1, 'lb'], ['rice', 1.25, 'cup'], ['garlic', 4, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['soy-sauce', 0.25, 'cup'], ['honey', 2, 'tbsp'], ['sesame-oil', 2, 'tsp'], ['sriracha', 2, 'tsp'], ['cucumber', 1, 'cucumber', 'thinly sliced'], ['vinegar', 2, 'tbsp'], ['carrot', 1, 'carrot', 'grated'], ['green-onion', 3, 'green onion', 'sliced'], ['sesame-seeds', 1, 'tsp']],
      steps: [
        'Cook the rice with 2½ cups water: boil, cover, simmer on low 15 minutes, rest 5.',
        'Toss the cucumber with the rice vinegar and a pinch of salt; set aside to quick-pickle.',
        'Brown the ground beef in a large skillet over medium-high heat, breaking it up, 7–8 minutes. Drain excess fat. Add the garlic and ginger for 1 minute.',
        'Stir in the soy sauce, honey, sriracha and sesame oil and simmer 2 minutes until the beef is glazed.',
        'Serve the beef over rice with the cucumbers, grated carrot, green onions and sesame seeds.',
      ],
      storage: 'The beef keeps 3 days; the cucumbers 2 days. Reheat the beef and rice; add the cold toppings after.' }),

    /* ───────── Pork ───────── */
    R({ id: 'honey-mustard-pork-chops', name: 'Honey-mustard pork chops with roasted carrots and potatoes', protein: 'pork', cuisine: 'American', style: 'sheet-pan', base: 'potato', tags: ['sheet-pan', 'one-pan'], cost: 2, prep: 15, cook: 35, keeps: 3,
      summary: 'Juicy pork chops brushed with honey-Dijon and thyme, roasted on one pan with carrots and potatoes.',
      ing: [['pork-chop', 4, 'chop'], ['potato', 1.25, 'lb', 'cut into 1-inch chunks'], ['carrot', 4, 'carrot', 'cut into 2-inch sticks'], ['dijon', 2, 'tbsp'], ['honey', 2, 'tbsp'], ['garlic', 2, 'clove', 'minced'], ['thyme', 1, 'tsp'], ['olive-oil', 2, 'tbsp'], ['parsley', 1, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the oven to 425°F (220°C). Toss the potatoes and carrots with 1½ tbsp olive oil, half the thyme, salt and pepper and roast on a sheet pan for 20 minutes.',
        'Mix the Dijon, honey, garlic, the remaining thyme and remaining olive oil.',
        'Season the pork chops with salt and pepper and brush with most of the honey-mustard.',
        'Push the vegetables aside, add the pork chops and roast 12–15 minutes, until the pork reaches 145°F (63°C). Brush with the rest of the glaze and rest 5 minutes. Scatter with parsley.',
      ],
      storage: 'Keeps 3 days. Slice the pork before reheating so it warms quickly without drying.' }),

    R({ id: 'sausage-peppers-onions', name: 'Italian sausage, peppers and onions on hoagie rolls', protein: 'pork', cuisine: 'Italian-American', style: 'sandwich', base: 'bread', tags: ['one-pan', 'quick'], cost: 1, prep: 10, cook: 25, keeps: 3, freezes: true,
      summary: 'Browned Italian sausages with sweet peppers and onions simmered in a little tomato, piled into toasted rolls with melted mozzarella.',
      ing: [['italian-sausage', 1, 'lb'], ['bell-pepper', 2, 'pepper', 'sliced into strips'], ['onion', 1, 'onion', 'sliced'], ['garlic', 2, 'clove', 'minced'], ['canned-tomatoes', 0.5, 'can'], ['oregano', 1, 'tsp'], ['olive-oil', 1, 'tbsp'], ['hoagie-roll', 4, 'roll'], ['mozzarella', 0.5, 'cup'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large skillet over medium heat. Brown the sausages on all sides, about 8 minutes. Move to a board and slice into thick coins (they finish cooking in the sauce).',
        'Add the bell peppers and onion to the skillet and cook 8 minutes until soft and lightly charred. Add the garlic and oregano for 30 seconds.',
        'Return the sausage, add the diced tomatoes and simmer 6–8 minutes until the sausage reaches 160°F (71°C) and the sauce is thick. Season with salt and pepper.',
        'Split the rolls, fill with the sausage and peppers and top with mozzarella. Toast under the broiler or in the air fryer at 380°F (195°C) for 2–3 minutes until the cheese melts.',
      ],
      storage: 'The filling keeps 3 days and freezes for 3 months. Assemble the rolls fresh.' }),

    R({ id: 'kielbasa-potato-skillet', name: 'Kielbasa, potato and green bean skillet', protein: 'pork', cuisine: 'Polish-American', style: 'skillet', base: 'potato', tags: ['one-pan'], cost: 1, prep: 10, cook: 25, keeps: 3,
      summary: 'Crispy potatoes, smoky kielbasa coins, onion and green beans in one pan with a mustard-paprika finish.',
      ing: [['kielbasa', 14, 'oz', 'sliced into coins'], ['potato', 1.5, 'lb', 'cut into ¾-inch cubes'], ['green-beans', 0.5, 'lb', 'trimmed and halved'], ['onion', 1, 'onion', 'sliced'], ['garlic', 2, 'clove', 'minced'], ['paprika', 1, 'tsp'], ['dijon', 1, 'tbsp'], ['olive-oil', 1.5, 'tbsp'], ['parsley', 1, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Microwave the potatoes in a covered bowl with 2 tbsp water for 5 minutes to par-cook (or air-fry them at 400°F / 200°C for 10 minutes).',
        'Heat the olive oil in a large skillet over medium-high heat. Add the potatoes in a single layer and cook 8–10 minutes, turning occasionally, until golden and crisp.',
        'Add the kielbasa and onion and cook 5 minutes until the sausage is browned (it’s precooked — you’re crisping it).',
        'Add the green beans with 2 tbsp water, cover, and steam 4 minutes until tender-crisp. Uncover, add the garlic and smoked paprika and cook 1 minute.',
        'Stir in the Dijon, season and finish with parsley.',
      ],
      storage: 'Keeps 3 days. Re-crisp in a skillet or the air fryer.' }),

    R({ id: 'pork-tenderloin-sweet-potatoes', name: 'Roast pork tenderloin with sweet potatoes and broccoli', protein: 'pork', cuisine: 'American', style: 'sheet-pan', base: 'potato', tags: ['sheet-pan', 'one-pan'], cost: 2, prep: 15, cook: 30, keeps: 3,
      summary: 'Smoky-sweet rubbed pork tenderloin roasted with sweet potato cubes and broccoli, with a honey-Dijon glaze.',
      ing: [['pork-tenderloin', 1.25, 'lb'], ['sweet-potato', 1.5, 'lb', 'cut into ¾-inch cubes'], ['broccoli', 1, 'head', 'cut into florets'], ['paprika', 1, 'tsp'], ['garlic-powder', 1, 'tsp'], ['thyme', 0.5, 'tsp'], ['honey', 1, 'tbsp'], ['dijon', 1, 'tbsp'], ['olive-oil', 2, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the oven to 425°F (220°C). Toss the sweet potatoes with 1 tbsp olive oil, salt and pepper and roast on a sheet pan for 10 minutes.',
        'Mix the smoked paprika, garlic powder, thyme, salt and pepper. Rub the pork tenderloin with a little olive oil and the spice mix.',
        'Push the sweet potatoes aside, put the pork in the middle and roast 10 minutes. Toss the broccoli with the remaining olive oil and add it to the pan.',
        'Mix the honey and Dijon and brush over the pork. Roast 8–12 minutes more until the pork reaches 145°F (63°C). Rest 5 minutes, then slice.',
      ],
      storage: 'Keeps 3 days; sliced pork is also good cold in wraps or salads.' }),

    R({ id: 'sausage-spinach-pasta', name: 'Italian sausage pasta with spinach and Parmesan', protein: 'pork', cuisine: 'Italian-American', style: 'pasta', base: 'pasta', tags: ['one-pan', 'quick'], cost: 1, prep: 10, cook: 25, keeps: 3,
      summary: 'Crumbled Italian sausage in a garlicky tomato–cream cheese sauce with spinach, tossed with rigatoni.',
      ing: [['italian-sausage', 1, 'lb', 'casings removed'], ['pasta', 12, 'oz', 'rigatoni or penne'], ['onion', 0.5, 'onion', 'diced'], ['garlic', 3, 'clove', 'minced'], ['canned-tomatoes', 1, 'can'], ['cream-cheese', 2, 'oz'], ['spinach', 4, 'cup'], ['parmesan', 0.33, 'cup'], ['red-pepper-flakes', 0.25, 'tsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Cook the pasta in salted boiling water until al dente. Save 1 cup pasta water, then drain.',
        'Meanwhile, brown the sausage in a large skillet over medium-high heat, breaking it into crumbles, 7–8 minutes until cooked through (160°F / 71°C). Spoon off excess fat. Add the onion for 3 minutes, then the garlic and red pepper flakes.',
        'Add the diced tomatoes and simmer 5 minutes. Stir in the cream cheese until smooth.',
        'Add the spinach and stir until wilted. Toss in the pasta, the Parmesan and enough pasta water to make it silky. Season to taste.',
      ],
      storage: 'Keeps 3 days. Reheat with a splash of water.' }),

    R({ id: 'egg-roll-in-a-bowl', name: 'Egg roll in a bowl', protein: 'pork', cuisine: 'Chinese-American', style: 'stir-fry', base: 'rice', tags: ['one-pan', 'quick'], cost: 1, prep: 10, cook: 20, keeps: 3,
      summary: 'All the flavor of an egg roll without the wrapper: ground pork, cabbage and carrots stir-fried with ginger, garlic and soy.',
      ing: [['ground-pork', 1, 'lb'], ['coleslaw', 1, 'bag'], ['carrot', 1, 'carrot', 'grated'], ['garlic', 3, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['soy-sauce', 3, 'tbsp'], ['vinegar', 1, 'tbsp'], ['sesame-oil', 2, 'tsp'], ['sriracha', 2, 'tsp'], ['green-onion', 3, 'green onion', 'sliced'], ['rice', 0.75, 'cup']],
      steps: [
        'Cook the rice with 1½ cups water: boil, cover, simmer on low 15 minutes. (Skip the rice for a lower-carb meal.)',
        'Brown the ground pork in a large skillet over medium-high heat, breaking it up, 7–8 minutes until no pink remains (160°F / 71°C). Spoon off most of the fat.',
        'Add the garlic, ginger and most of the green onions for 1 minute.',
        'Add the coleslaw mix and carrot with the soy sauce and rice vinegar. Stir-fry 3–4 minutes until the cabbage is just wilted.',
        'Drizzle with the sesame oil and sriracha and top with the remaining green onions. Serve with the rice.',
      ],
      storage: 'Keeps 3 days. Reheat in a skillet; the cabbage softens a little.' }),

    /* ───────── Turkey ───────── */
    R({ id: 'turkey-meatballs-marinara', name: 'Air fryer turkey meatballs with marinara and spaghetti', protein: 'turkey', cuisine: 'Italian-American', style: 'pasta', base: 'pasta', tags: ['air-fryer', 'freezer'], cost: 1, prep: 20, cook: 20, keeps: 4, freezes: true,
      summary: 'Tender Parmesan-garlic turkey meatballs (no breadcrumbs) crisped in the air fryer, simmered in marinara and served over spaghetti.',
      ing: [['ground-turkey', 1.25, 'lb'], ['eggs', 1, 'egg'], ['parmesan', 0.5, 'cup', 'divided'], ['onion', 0.25, 'onion', 'grated'], ['garlic', 3, 'clove', 'minced'], ['italian-seasoning', 2, 'tsp'], ['parsley', 2, 'tbsp', 'chopped'], ['marinara', 1, 'jar'], ['pasta', 10, 'oz', 'spaghetti'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Mix the ground turkey, egg, two-thirds of the Parmesan, grated onion, garlic, Italian seasoning, half the parsley, salt and pepper with your hands — just until combined. Roll into 16 meatballs (wet hands help).',
        'Air-fry at 380°F (195°C) for 10–12 minutes, shaking once, until browned and 165°F (74°C) inside. (Oven: 400°F / 200°C on a lined sheet pan for 15–18 minutes.)',
        'Meanwhile, cook the spaghetti in salted boiling water until al dente and drain.',
        'Warm the marinara in a large skillet, add the meatballs and simmer 5 minutes.',
        'Serve over the spaghetti with the remaining Parmesan and parsley.',
      ],
      storage: 'Meatballs in sauce keep 4 days and freeze for 3 months. Store pasta separately.' }),

    R({ id: 'turkey-zucchini-boats', name: 'Turkey-stuffed zucchini boats', protein: 'turkey', cuisine: 'Italian-American', style: 'stuffed', base: 'none', tags: ['air-fryer'], cost: 1, prep: 15, cook: 25, keeps: 3,
      summary: 'Halved zucchini filled with an Italian-seasoned turkey and tomato filling, baked under mozzarella and Parmesan.',
      ing: [['zucchini', 4, 'zucchini', 'halved lengthwise'], ['ground-turkey', 1, 'lb'], ['onion', 0.5, 'onion', 'diced'], ['garlic', 2, 'clove', 'minced'], ['canned-tomatoes', 1, 'can', 'drained'], ['italian-seasoning', 2, 'tsp'], ['mozzarella', 0.75, 'cup'], ['parmesan', 0.25, 'cup'], ['olive-oil', 1, 'tbsp'], ['pita', 2, 'pita', 'warmed, to serve'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Scoop the centers out of the zucchini halves with a spoon, leaving ¼-inch walls. Chop the scooped flesh.',
        'Heat the olive oil in a skillet over medium-high heat. Brown the ground turkey with the onion and chopped zucchini, 7–8 minutes. Add the garlic and Italian seasoning for 1 minute, then the drained tomatoes; simmer 3 minutes and season.',
        'Fill the zucchini boats with the turkey mixture and top with the mozzarella and Parmesan.',
        'Air-fry at 370°F (190°C) for 10–12 minutes in batches until the zucchini is tender and the cheese golden. (Oven: 400°F / 200°C for 20 minutes.) Serve with warm pita.',
      ],
      storage: 'Keeps 3 days. Reheat in the air fryer or oven so the zucchini doesn’t go soggy.' }),

    R({ id: 'turkey-sweet-potato-skillet', name: 'Turkey and sweet potato skillet', protein: 'turkey', cuisine: 'Southwestern', style: 'skillet', base: 'potato', tags: ['one-pan'], cost: 1, prep: 10, cook: 25, keeps: 4,
      summary: 'Spiced ground turkey with diced sweet potato, peppers and spinach, finished with melted cheddar and salsa.',
      ing: [['ground-turkey', 1, 'lb'], ['sweet-potato', 1.25, 'lb', 'peeled and cut into ½-inch dice'], ['bell-pepper', 1, 'pepper', 'diced'], ['onion', 0.5, 'onion', 'diced'], ['garlic', 2, 'clove', 'minced'], ['spinach', 2, 'cup'], ['cumin', 1, 'tsp'], ['chili-powder', 1, 'tsp'], ['paprika', 1, 'tsp'], ['cheddar', 0.5, 'cup'], ['salsa', 0.5, 'cup'], ['olive-oil', 1, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large skillet with a lid over medium heat. Add the sweet potatoes and ¼ cup water, cover and cook 8–10 minutes, stirring once, until nearly tender.',
        'Uncover, push to the side and add the ground turkey and onion. Brown 6–7 minutes, breaking up the turkey, until cooked through (165°F / 74°C).',
        'Add the bell pepper, garlic, cumin, chili powder, smoked paprika, salt and pepper and cook 3 minutes.',
        'Stir in the spinach until wilted. Sprinkle with cheddar, cover for 1 minute to melt, and serve with salsa.',
      ],
      storage: 'Keeps 4 days — a good meal-prep lunch. Reheats well in the microwave.' }),

    R({ id: 'greek-turkey-burgers', name: 'Greek turkey burgers with cucumber-yogurt sauce', protein: 'turkey', cuisine: 'Greek', style: 'sandwich', base: 'bread', tags: ['air-fryer', 'quick'], cost: 2, prep: 15, cook: 15, keeps: 3, freezes: true,
      summary: 'Juicy turkey burgers with feta, spinach and oregano, on buns with tomato, red onion and a garlicky yogurt sauce.',
      ing: [['ground-turkey', 1.25, 'lb'], ['feta', 2, 'oz'], ['spinach', 1, 'cup', 'finely chopped'], ['garlic', 2, 'clove', 'minced'], ['oregano', 1, 'tsp'], ['bun', 4, 'bun'], ['greek-yogurt', 0.5, 'cup'], ['cucumber', 0.5, 'cucumber', 'grated and squeezed dry'], ['lemon', 0.5, 'lemon', 'juiced'], ['tomato', 1, 'tomato', 'sliced'], ['onion', 0.25, 'onion', 'thinly sliced'], ['olive-oil', 1, 'tsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Mix the ground turkey, feta, spinach, half the garlic, the oregano, salt and pepper. Shape into 4 patties about ¾ inch thick with a dimple in the center.',
        'Brush with the olive oil and air-fry at 375°F (190°C) for 10–12 minutes, flipping halfway, until 165°F (74°C). (Or cook in a skillet over medium heat, 5–6 minutes per side.)',
        'Stir the Greek yogurt with the cucumber, lemon juice, the rest of the garlic and a pinch of salt.',
        'Toast the buns and build the burgers with the sauce, tomato and onion.',
      ],
      storage: 'Cooked patties keep 3 days; raw patties freeze for 3 months (cook from frozen, adding 5 minutes).' }),

    /* ───────── Seafood ───────── */
    R({ id: 'garlic-butter-shrimp-potatoes', name: 'Garlic butter shrimp with roasted potatoes and asparagus', protein: 'shrimp', cuisine: 'American', style: 'sheet-pan', base: 'potato', tags: ['sheet-pan', 'one-pan'], cost: 2, prep: 15, cook: 35, keeps: 2,
      summary: 'Crispy roasted potatoes and asparagus with shrimp tossed in garlic-lemon butter and parsley.',
      ing: [['shrimp', 1.5, 'lb', 'thawed and patted dry'], ['potato', 1.5, 'lb', 'halved or quartered'], ['asparagus', 1, 'bunch', 'trimmed'], ['butter', 3, 'tbsp', 'melted'], ['garlic', 5, 'clove', 'minced'], ['lemon', 1, 'lemon', 'juiced'], ['parsley', 2, 'tbsp', 'chopped'], ['sweet-paprika', 0.5, 'tsp'], ['red-pepper-flakes', 0.25, 'tsp'], ['olive-oil', 1.5, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the oven to 425°F (220°C). Toss the potatoes with the olive oil, salt and pepper and roast on a sheet pan for 20 minutes. (Air fryer: 400°F / 200°C for 15 minutes, then transfer to the sheet pan.)',
        'Mix the melted butter with the garlic, paprika, red pepper flakes and half the lemon juice. Toss the shrimp in half of it.',
        'Add the asparagus to the pan and toss with the potatoes; roast 7 minutes.',
        'Add the shrimp in a single layer and roast 6–8 minutes, until pink and just opaque.',
        'Drizzle with the rest of the garlic butter and lemon juice and scatter with parsley.',
      ],
      storage: 'Best fresh; keeps 2 days. Reheat gently (or eat the shrimp cold) — reheated shrimp turn rubbery quickly.' }),

    R({ id: 'shrimp-tacos-lime-slaw', name: 'Chili-lime shrimp tacos with crunchy slaw', protein: 'shrimp', cuisine: 'Mexican-inspired', style: 'tacos', base: 'tortilla', tags: ['quick', 'air-fryer'], cost: 2, prep: 15, cook: 10, keeps: 1,
      summary: 'Spiced shrimp in warm tortillas with a lime-yogurt slaw, avocado and cilantro.',
      ing: [['shrimp', 1, 'lb', 'thawed and patted dry'], ['chili-powder', 2, 'tsp'], ['cumin', 1, 'tsp'], ['garlic-powder', 0.5, 'tsp'], ['lime', 2, 'lime', 'juiced'], ['olive-oil', 1, 'tbsp'], ['coleslaw', 3, 'cup'], ['greek-yogurt', 0.5, 'cup'], ['avocado', 1, 'avocado', 'sliced'], ['cilantro', 0.25, 'cup', 'chopped'], ['tortilla', 8, 'tortilla'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Make the slaw: stir the Greek yogurt with half the lime juice and a pinch of salt, then toss with the coleslaw mix and half the cilantro.',
        'Toss the shrimp with the olive oil, chili powder, cumin, garlic powder and a pinch of salt.',
        'Cook the shrimp in a hot skillet over medium-high heat 2 minutes per side, until pink and opaque (or air-fry at 400°F / 200°C for 6–7 minutes). Squeeze over the remaining lime juice.',
        'Warm the tortillas and fill with the slaw, shrimp, avocado and the rest of the cilantro.',
      ],
      storage: 'Best eaten fresh. Cooked shrimp keep 1–2 days in the fridge; the slaw goes soft after a day.' }),

    R({ id: 'shrimp-sausage-jambalaya', name: 'One-pot shrimp and sausage jambalaya', protein: 'shrimp', cuisine: 'Cajun', style: 'rice', base: 'rice', tags: ['one-pot'], cost: 2, prep: 15, cook: 35, keeps: 3,
      summary: 'Smoky sausage, shrimp, the “holy trinity” of onion, pepper and celery, tomatoes and Cajun spice, all cooked with the rice.',
      ing: [['shrimp', 0.75, 'lb', 'thawed'], ['kielbasa', 7, 'oz', 'sliced into coins'], ['rice', 1, 'cup'], ['onion', 1, 'onion', 'diced'], ['bell-pepper', 1, 'pepper', 'diced'], ['celery', 2, 'stalk', 'diced'], ['garlic', 3, 'clove', 'minced'], ['cajun', 1, 'tbsp'], ['thyme', 0.5, 'tsp'], ['canned-tomatoes', 1, 'can'], ['broth', 1.75, 'cup'], ['olive-oil', 1, 'tbsp'], ['green-onion', 2, 'green onion', 'sliced']],
      steps: [
        'Heat the olive oil in a large pot over medium-high heat. Brown the kielbasa 4 minutes. Add the onion, bell pepper and celery and cook 5 minutes until soft. Add the garlic, Cajun seasoning and thyme for 1 minute.',
        'Stir in the rice, then the diced tomatoes and chicken broth. Bring to a boil, cover, and simmer on low for 18 minutes without lifting the lid.',
        'Scatter the shrimp over the rice, cover again and cook 5–6 minutes, until the shrimp are pink and the rice is tender.',
        'Fluff, taste for salt (Cajun seasoning is salty) and top with green onions.',
      ],
      storage: 'Keeps 3 days. Reheat with a splash of water, just until hot so the shrimp stay tender.' }),

    R({ id: 'shrimp-fried-rice', name: 'Shrimp fried rice', protein: 'shrimp', cuisine: 'Chinese-American', style: 'rice', base: 'rice', tags: ['one-pan', 'make-ahead'], cost: 2, prep: 10, cook: 45, keeps: 3,
      summary: 'Classic fried rice with shrimp, scrambled egg, peas and carrots — best with rice cooked ahead.',
      ing: [['shrimp', 1, 'lb', 'thawed, large ones halved'], ['rice', 1.25, 'cup'], ['eggs', 3, 'egg', 'beaten'], ['peas', 1, 'cup'], ['carrot', 2, 'carrot', 'diced small'], ['green-onion', 4, 'green onion', 'sliced'], ['garlic', 3, 'clove', 'minced'], ['soy-sauce', 3, 'tbsp'], ['sesame-oil', 2, 'tsp'], ['olive-oil', 1.5, 'tbsp']],
      steps: [
        'Cook the rice with 2½ cups water (boil, cover, simmer on low 15 minutes), spread it on a tray and let it cool for at least 15 minutes — or use rice cooked a day ahead, which fries best and makes this a 20-minute dinner.',
        'Heat ½ tbsp olive oil in a large skillet or wok over medium-high heat. Scramble the eggs softly, then move to a plate.',
        'Add another ½ tbsp oil and cook the shrimp 2–3 minutes until pink. Move to the plate.',
        'Add the remaining oil, the carrots and the white parts of the green onions for 3 minutes, then the garlic and frozen peas for 1 minute.',
        'Add the rice and press it into the pan; let it sizzle undisturbed 1–2 minutes, then toss. Add the soy sauce, sesame oil, shrimp, eggs and green onion tops and toss until hot.',
      ],
      storage: 'Keeps 3 days. Reheat in a skillet or microwave until steaming hot.' }),

    R({ id: 'air-fryer-honey-garlic-salmon', name: 'Air fryer honey-garlic salmon with rice and broccoli', protein: 'fish', cuisine: 'Asian-inspired', style: 'roast', base: 'rice', tags: ['air-fryer', 'quick'], cost: 3, prep: 10, cook: 20, keeps: 2,
      summary: 'Sticky honey-garlic-soy glazed salmon from the air fryer, with steamed broccoli and rice.',
      ing: [['salmon', 4, 'fillet'], ['honey', 2, 'tbsp'], ['soy-sauce', 2, 'tbsp'], ['garlic', 3, 'clove', 'minced'], ['ginger', 1, 'tsp', 'grated'], ['broccoli', 1, 'head', 'cut into florets'], ['rice', 1, 'cup'], ['olive-oil', 1, 'tsp'], ['sesame-seeds', 1, 'tsp'], ['green-onion', 2, 'green onion', 'sliced'], ['lemon', 0.5, 'lemon', 'cut into wedges']],
      steps: [
        'Cook the rice with 2 cups water: boil, cover, simmer on low 15 minutes, rest 5.',
        'Whisk the honey, soy sauce, garlic and ginger. Brush the salmon fillets with the olive oil, then half the glaze.',
        'Air-fry the salmon skin side down at 400°F (200°C) for 8–10 minutes, brushing with more glaze halfway, until it flakes easily (145°F / 63°C). (Oven: 425°F / 220°C for 12–14 minutes.)',
        'Meanwhile, steam the broccoli in a covered pan with ¼ cup water for 4 minutes.',
        'Spoon the last of the glaze over the salmon, scatter with sesame seeds and green onions, and serve with rice, broccoli and lemon wedges.',
      ],
      storage: 'Keeps 2 days. Good cold, flaked over salad, or reheated gently at low power.' }),

    R({ id: 'cod-tomato-potatoes', name: 'Mediterranean cod with tomatoes and potatoes', protein: 'fish', cuisine: 'Mediterranean', style: 'braise', base: 'potato', tags: ['one-pan'], cost: 2, prep: 15, cook: 40, keeps: 2,
      summary: 'Flaky cod poached in a garlicky smoked-paprika tomato sauce with tender potatoes, finished with lemon and parsley.',
      ing: [['cod', 1.5, 'lb', 'cut into 4 pieces'], ['potato', 1, 'lb', 'sliced ¼ inch thick'], ['onion', 1, 'onion', 'thinly sliced'], ['garlic', 4, 'clove', 'sliced'], ['canned-tomatoes', 1, 'can'], ['paprika', 1, 'tsp'], ['oregano', 1, 'tsp'], ['veg-broth', 0.75, 'cup'], ['olive-oil', 2, 'tbsp'], ['lemon', 1, 'lemon', 'half juiced, half in wedges'], ['parsley', 2, 'tbsp', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large deep skillet with a lid over medium heat. Cook the onion 5 minutes until soft, then the garlic, smoked paprika and oregano for 1 minute.',
        'Add the potatoes and vegetable broth, season with salt and pepper, cover and simmer 10 minutes (potatoes soften slowly once tomatoes go in). Add the diced tomatoes, cover and simmer 10–12 minutes more, until a knife slides easily into the potatoes.',
        'Season the cod with salt and pepper and nestle it into the sauce. Cover and cook 8–10 minutes, until the fish flakes easily (145°F / 63°C).',
        'Squeeze over the lemon juice, scatter with parsley and serve with lemon wedges.',
      ],
      storage: 'Best fresh; keeps 2 days. Reheat gently, covered, so the fish stays moist.' }),

    /* ───────── Vegetarian ───────── */
    R({ id: 'chickpea-coconut-curry', name: 'Chickpea and spinach coconut curry', protein: 'vegetarian', cuisine: 'Indian-inspired', style: 'curry', base: 'rice', tags: ['one-pot', 'make-ahead', 'freezer'], cost: 1, prep: 10, cook: 25, keeps: 5, freezes: true,
      summary: 'A creamy, mildly spiced tomato–coconut curry with two cans of chickpeas and lots of spinach, over rice.',
      ing: [['chickpeas', 2, 'can', 'drained and rinsed'], ['onion', 1, 'onion', 'diced'], ['garlic', 4, 'clove', 'minced'], ['ginger', 1, 'tbsp', 'grated'], ['curry-powder', 2, 'tbsp'], ['cumin', 1, 'tsp'], ['canned-tomatoes', 1, 'can'], ['coconut-milk', 1, 'can'], ['spinach', 4, 'cup'], ['lime', 1, 'lime', 'juiced'], ['rice', 1.25, 'cup'], ['greek-yogurt', 0.5, 'cup'], ['olive-oil', 1, 'tbsp'], ['cilantro', 0.25, 'cup', 'chopped'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Cook the rice with 2½ cups water: boil, cover, simmer on low 15 minutes, rest 5.',
        'Heat the olive oil in a large pot over medium heat and cook the onion 6–7 minutes until golden. Add the garlic and ginger for 1 minute, then the curry powder and cumin for 30 seconds.',
        'Add the chickpeas, diced tomatoes and coconut milk. Simmer 12–15 minutes, mashing a few chickpeas against the pot to thicken the sauce.',
        'Stir in the spinach until wilted, then the lime juice. Season with salt and pepper.',
        'Serve over rice with a spoonful of Greek yogurt and cilantro.',
      ],
      storage: 'Keeps 5 days and freezes for 3 months — an easy batch-cook.' }),

    R({ id: 'shakshuka-feta', name: 'Shakshuka with feta and warm pita', protein: 'vegetarian', cuisine: 'North African', style: 'eggs', base: 'bread', tags: ['one-pan', 'quick'], cost: 1, prep: 10, cook: 25, keeps: 0,
      summary: 'Eggs gently poached in a spiced pepper-and-tomato sauce, with crumbled feta, herbs and pita for dipping.',
      ing: [['eggs', 8, 'egg'], ['canned-tomatoes', 2, 'can'], ['onion', 1, 'onion', 'diced'], ['bell-pepper', 1, 'pepper', 'diced'], ['garlic', 3, 'clove', 'minced'], ['cumin', 1, 'tsp'], ['paprika', 1, 'tsp'], ['red-pepper-flakes', 0.25, 'tsp'], ['feta', 2, 'oz'], ['olive-oil', 1, 'tbsp'], ['parsley', 2, 'tbsp', 'chopped'], ['pita', 4, 'pita'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large skillet with a lid over medium heat. Cook the onion and bell pepper 6–7 minutes until soft. Add the garlic, cumin, smoked paprika and red pepper flakes for 1 minute.',
        'Add the diced tomatoes, season with salt and pepper and simmer 10 minutes until thickened.',
        'Make 8 wells in the sauce and crack an egg into each. Cover and cook on low 6–8 minutes, until the whites are set and the yolks still runny (longer for firm yolks).',
        'Scatter with feta and parsley. Warm the pita and serve for dipping.',
      ],
      storage: 'Best eaten fresh. The sauce alone keeps 4 days — make it ahead and add the eggs when you reheat it.' }),

    R({ id: 'lentil-vegetable-soup', name: 'Hearty lentil and vegetable soup', protein: 'vegetarian', cuisine: 'Mediterranean', style: 'soup', base: 'none', tags: ['one-pot', 'make-ahead', 'freezer'], cost: 1, prep: 15, cook: 35, keeps: 5, freezes: true, servings: 6,
      summary: 'Lentils simmered with carrots, celery, onion, tomatoes and cumin, brightened with lemon and spinach; topped with Parmesan.',
      ing: [['lentils-dry', 1.5, 'cup', 'rinsed'], ['onion', 1, 'onion', 'diced'], ['carrot', 3, 'carrot', 'diced'], ['celery', 3, 'stalk', 'diced'], ['garlic', 4, 'clove', 'minced'], ['cumin', 2, 'tsp'], ['thyme', 1, 'tsp'], ['canned-tomatoes', 1, 'can'], ['veg-broth', 6, 'cup'], ['spinach', 3, 'cup'], ['lemon', 1, 'lemon', 'juiced'], ['parmesan', 0.5, 'cup'], ['olive-oil', 2, 'tbsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the olive oil in a large pot over medium heat. Cook the onion, carrots and celery 8 minutes until soft. Add the garlic, cumin and thyme for 1 minute.',
        'Add the lentils, diced tomatoes and vegetable broth. Bring to a boil, then simmer partly covered 25–30 minutes until the lentils are tender (red lentils are faster and break down into a thicker soup).',
        'Stir in the spinach until wilted and the lemon juice. Season well with salt and pepper.',
        'Serve with Parmesan on top.',
      ],
      storage: 'Keeps 5 days and freezes for 4 months. It thickens as it sits — add water or broth when reheating.' }),

    R({ id: 'spinach-feta-frittata', name: 'Potato, spinach and feta frittata', protein: 'vegetarian', cuisine: 'Mediterranean', style: 'eggs', base: 'potato', tags: ['one-pan', 'make-ahead'], cost: 1, prep: 10, cook: 35, keeps: 4,
      summary: 'A thick oven frittata of crisp potato, onion, spinach and feta — great hot for dinner or cold for lunch.',
      ing: [['eggs', 10, 'egg'], ['potato', 0.75, 'lb', 'diced small'], ['onion', 1, 'onion', 'diced'], ['spinach', 3, 'cup'], ['feta', 3, 'oz'], ['milk', 0.25, 'cup'], ['garlic', 1, 'clove', 'minced'], ['olive-oil', 1.5, 'tbsp'], ['oregano', 0.5, 'tsp'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Heat the oven to 375°F (190°C). Heat the olive oil in a 10-inch oven-safe nonstick skillet over medium heat. Cook the potatoes 10 minutes, stirring, until golden and tender.',
        'Add the onion for 4 minutes, then the garlic and spinach until wilted.',
        'Whisk the eggs with the milk, oregano, salt and pepper. Pour over the vegetables, scatter with feta and cook undisturbed 3 minutes until the edges set.',
        'Bake 15–20 minutes, until the center is just set (it barely jiggles). Rest 5 minutes and cut into wedges.',
      ],
      storage: 'Keeps 4 days. Eat cold, or reheat slices in the microwave for 45 seconds.' }),

    R({ id: 'black-bean-sweet-potato-tacos', name: 'Roasted sweet potato and black bean tacos', protein: 'vegetarian', cuisine: 'Tex-Mex', style: 'tacos', base: 'tortilla', tags: ['air-fryer'], cost: 1, prep: 15, cook: 25, keeps: 3,
      summary: 'Smoky roasted sweet potato and cumin black beans in warm tortillas with avocado, salsa and a lime-yogurt crema.',
      ing: [['sweet-potato', 1.25, 'lb', 'cut into ½-inch cubes'], ['black-beans', 2, 'can', 'drained and rinsed'], ['onion', 0.5, 'onion', 'finely diced'], ['cumin', 1.5, 'tsp'], ['chili-powder', 1, 'tsp'], ['paprika', 1, 'tsp'], ['olive-oil', 1.5, 'tbsp'], ['avocado', 1, 'avocado', 'diced'], ['salsa', 0.5, 'cup'], ['greek-yogurt', 0.5, 'cup'], ['lime', 1, 'lime', 'juiced'], ['cheddar', 0.5, 'cup'], ['tortilla', 8, 'tortilla'], ['salt-pepper', 1, 'pinch']],
      steps: [
        'Toss the sweet potatoes with 1 tbsp olive oil, the smoked paprika, half the chili powder, salt and pepper. Air-fry at 400°F (200°C) for 15–18 minutes, shaking twice, until crisp at the edges. (Oven: 425°F / 220°C for 25 minutes.)',
        'Heat the remaining olive oil in a saucepan over medium heat. Cook the onion 4 minutes, add the cumin and the rest of the chili powder, then the black beans and ¼ cup water. Simmer 5 minutes, lightly mashing some beans.',
        'Stir the Greek yogurt with half the lime juice and a pinch of salt.',
        'Warm the tortillas. Fill with beans, sweet potatoes, avocado, salsa, cheddar and the lime crema; squeeze over the rest of the lime.',
      ],
      storage: 'The filling keeps 3 days. Add avocado and crema just before eating.' }),
  ];
})();
