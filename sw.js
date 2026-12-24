// sw.js – Network-First für App-Dateien (Workbox v6)
// proxy.php wird garantiert NIE aus dem Cache ausgeliefert

importScripts('https://storage.googleapis.com/workbox-cdn/releases/7.3.0/workbox-sw.js');

const APP_CACHE_PREFIX = 'feuerwehr-verkehr';
const CACHE_VERSION = 'v9';
const STATIC_CACHE_NAME = `${APP_CACHE_PREFIX}-static-${CACHE_VERSION}`;
const EXTERNAL_CACHE_NAME = `${APP_CACHE_PREFIX}-external-${CACHE_VERSION}`;

if (workbox) {
  console.log('✅ Workbox geladen – proxy.php wird nicht gecacht, App-Dateien werden revalidiert');

  workbox.core.setCacheNameDetails({
    prefix: APP_CACHE_PREFIX,
    suffix: CACHE_VERSION,
    precache: 'precache',
    runtime: 'runtime'
  });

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