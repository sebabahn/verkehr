// sw.js – Network-First für App-Dateien (Workbox v6)
// proxy.php wird garantiert NIE aus dem Cache ausgeliefert

importScripts('https://storage.googleapis.com/workbox-cdn/releases/7.3.0/workbox-sw.js');

const APP_CACHE_PREFIX = 'feuerwehr-verkehr';
const CACHE_VERSION = 'v10';
const STATIC_CACHE_NAME = `${APP_CACHE_PREFIX}-static-${CACHE_VERSION}`;
const EXTERNAL_CACHE_NAME = `${APP_CACHE_PREFIX}-external-${CACHE_VERSION}`;
const APP_SHELL_FILES = [
  'index.html',
  'manifest.json',
  'favicon.svg',
  'favicon.ico',
  'assets/favicon-96x96.png',
  'assets/apple-touch-icon.png',
  'assets/web-app-manifest-192x192.png',
  'assets/web-app-manifest-512x512.png',
  'assets/A8.png',
  'assets/A81.png',
  'assets/AS.png',
  'assets/B10.png',
  'assets/S.png',
  'assets/U18.png',
  'assets/accident.png',
  'assets/hazard.png',
  'assets/sperrung.png',
  'assets/stau.png',
  'vendor/leaflet/leaflet.css',
  'vendor/markercluster/MarkerCluster.css',
  'vendor/markercluster/MarkerCluster.Default.css',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'css/design.css',
  'vendor/leaflet/leaflet.js',
  'vendor/markercluster/leaflet.markercluster.js',
  'js/app.js?v=9',
  'js/main.js',
  'js/map.js',
  'js/data.js',
  'js/theme.js',
  'js/ui.js',
  'js/geometry.js',
  'js/locale.js',
  'js/utils.js',
  'vendor/turf/geometry.js'
];

if (workbox) {
  console.log('✅ Workbox geladen – proxy.php wird nicht gecacht, App-Dateien werden revalidiert');

  workbox.core.setCacheNameDetails({
    prefix: APP_CACHE_PREFIX,
    suffix: CACHE_VERSION,
    precache: 'precache',
    runtime: 'runtime'
  });

// ================================================
  // 1. Precache statischer Assets
  // ================================================
  workbox.precaching.precacheAndRoute([
    { url: './', revision: '20260404' },
    { url: 'index.html', revision: '20260404' },
    { url: 'manifest.json', revision: '20260404' },
    { url: 'css/design.css', revision: '20260404' },
    { url: 'js/map.js', revision: '20260404-2' },
    { url: 'js/main.js', revision: '20260404' },
    { url: 'js/ui.js', revision: '20260404' },
    { url: 'js/theme.js', revision: '20260404-2' },
    { url: 'js/data.js', revision: '20260404' },
    { url: 'js/geometry.js', revision: '20260404' },
    { url: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', revision: '1' },
    { url: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', revision: '1' },
    { url: 'https://unpkg.com/leaflet.markercluster@1.4.1/dist/MarkerCluster.css', revision: '1' },
    { url: 'https://unpkg.com/leaflet.markercluster@1.4.1/dist/MarkerCluster.Default.css', revision: '1' },
    { url: 'https://cdn.jsdelivr.net/npm/@turf/turf@7/turf.min.js', revision: '1' }
  ]);

  const createExpirationPlugin = () => new workbox.expiration.ExpirationPlugin({
    maxEntries: 250,
    maxAgeSeconds: 30 * 24 * 60 * 60,
    purgeOnQuotaError: true
  });

  // Den Datenfeed immer direkt vom Server laden.
  workbox.routing.registerRoute(
    ({ url }) => url.pathname.includes('proxy.php') || url.pathname.endsWith('.php'),
    new workbox.strategies.NetworkOnly()
  );

  // Online aktuelle App-Dateien laden; die letzte erfolgreiche Antwort offline behalten.
  workbox.routing.registerRoute(
    ({ request, url }) =>
      url.origin === self.location.origin &&
      (request.destination === 'document' ||
        request.destination === 'style' ||
        request.destination === 'script' ||
        request.destination === 'image' ||
        request.destination === 'font' ||
        /\.(?:js|css|png|jpg|jpeg|svg|webp|woff2?|ico|manifest)$/.test(url.pathname)),
    new workbox.strategies.NetworkFirst({
      cacheName: STATIC_CACHE_NAME,
      fetchOptions: { cache: 'no-cache' },
      plugins: [createExpirationPlugin()]
    })
  );

  workbox.routing.registerRoute(
    ({ request, url }) =>
      url.origin !== self.location.origin &&
      (request.destination === 'style' ||
        request.destination === 'script' ||
        request.destination === 'image' ||
        request.destination === 'font' ||
        /\.(?:js|css|png|jpg|jpeg|svg|webp|woff2?|ico)$/.test(url.pathname)),
    new workbox.strategies.StaleWhileRevalidate({
      cacheName: EXTERNAL_CACHE_NAME,
      plugins: [createExpirationPlugin()]
    })
  );

  // Offline-Fallback
  workbox.routing.setCatchHandler(({ event }) => {
    if (event.request.destination === 'document') {
      return caches.match(event.request).then(response => {
        if (response) return response;
        return caches.match(new URL('index.html', self.registration.scope).href)
          .then(fallback => fallback || Response.error());
      });
    }
    return Response.error();
  });

} else {
  console.error('❌ Workbox konnte nicht geladen werden!');
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE_NAME).then(cache =>
      cache.addAll(APP_SHELL_FILES.map(file => new URL(file, self.registration.scope).href))
    )
  );
});

// Remove obsolete app caches, including the old fixed-revision precache.
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(cacheNames
        .filter(cacheName =>
          cacheName === 'static-assets' ||
          (cacheName.startsWith(`${APP_CACHE_PREFIX}-`) &&
            cacheName !== STATIC_CACHE_NAME &&
            cacheName !== EXTERNAL_CACHE_NAME)
        )
        .map(cacheName => caches.delete(cacheName))
      )
    ).then(() => console.log('✅ Alte App-Caches gelöscht – neuer SW aktiv'))
  );
});

console.log(`🚀 Workbox SW ${CACHE_VERSION} aktiv – App-Dateien werden online revalidiert`);