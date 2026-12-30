/* Service worker: caches the app shell so Forge works fully offline. Bump VERSION on each deploy. */
const VERSION = 'forge-v35';
// Exercise illustrations live in their own cache: it survives app updates, so a demo is
// downloaded once and then always served locally. Bump only if the media files change.
const MEDIA = 'forge-media-v1';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/exercises.js', './js/core.js', './js/techniques.js', './js/foods.js', './js/fooddb.js', './js/products.js', './js/restaurants.js', './js/estimate.js', './js/brands.js', './js/nutrition.js', './js/lookup.js', './js/feedback.js',
  './js/engine.js', './js/analytics.js', './js/describe.js', './js/ingredients.js', './js/recipes.js', './js/meals.js', './js/planner.js', './js/achievements.js', './js/health.js', './js/biometrics.js', './js/intel-training.js', './js/intel.js', './js/intel-data.js', './js/widget.js', './js/media.js', './js/icons.js', './js/charts.js',
  './js/ui.js', './js/views-train.js', './js/views-data.js', './js/views-food.js', './js/views-meals.js', './js/views-plan.js', './js/views-progress.js', './js/views-health.js', './js/views-overall.js', './js/views-widget.js', './js/passport.js', './js/scan.js', './js/vendor/zxing.min.js', './js/data/usda.json',
  './fonts/inter-latin-opsz-normal.woff2',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => {
  // cache: 'reload' bypasses the browser's HTTP cache, so a new version never caches a stale file from the
  // previous deploy (hosts like GitHub Pages send max-age=600) next to new ones.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== MEDIA).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // YouTube etc. go to the network
  // The signed Apple Shortcut is always fetched fresh so a re-signed file is never served stale.
  if (url.pathname.includes('/shortcuts/')) return;
  // Demonstrations: cache-first (immutable files), fetched lazily the first time they're shown.
  if (url.pathname.includes('/media/')) {
    e.respondWith(
      caches.open(MEDIA).then(async (cache) => {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }
  // App shell: stale-while-revalidate.
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cached || (req.mode === 'navigate' ? cache.match('./index.html') : undefined));
      return cached || network;
    })
  );
});
