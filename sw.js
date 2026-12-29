// sw.js – App-Dateien immer aktuell vom Server laden (Network-First) mit Offline-Fallback
// Cache Cleanup: Nur Caches mit veralteter CACHE_VERSION werden gelöscht,
// alle aktuellen Caches (inkl. Workbox intern) bleiben erhalten für Offline-Funktionität

importScripts('https://storage.googleapis.com/workbox-cdn/releases/7.3.0/workbox-sw.js');

const APP_CACHE_PREFIX = 'feuerwehr-verkehr';
const CACHE_VERSION = 'v23';
const STATIC_CACHE_NAME = `${APP_CACHE_PREFIX}-static-${CACHE_VERSION}`;
const EXTERNAL_CACHE_NAME = `${APP_CACHE_PREFIX}-external-${CACHE_VERSION}`;
const APP_SHELL_FILES = [
  'index.html',
  'editor.html',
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
  'css/editor.css',
  'vendor/leaflet/leaflet.js',
  'vendor/markercluster/leaflet.markercluster.js',
  'js/app.js?v=9',
  'js/sw-register.js',
  'js/main.js',
  'js/fetch-helper.js',
  'js/refresh.js',
  'js/map.js',
  'js/data.js',
  'config/areas.json',
  'js/theme.js',
  'js/ui.js',
  'js/geometry.js',
  'js/locale.js',
  'js/utils.js',
  'js/settings.js',
  'js/settings-ui.js',
  'js/push-manager.js',
  'js/editor.js',
  'js/editor-core.js',
  'vendor/turf/geometry.js'
];

if (workbox) {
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

  // PHP-Endpunkte (Waze-Feed, Kacheln, Straßen) immer direkt vom Server laden.
  workbox.routing.registerRoute(
    ({ url }) => url.pathname.includes('proxy.php') || url.pathname.endsWith('.php'),
    new workbox.strategies.NetworkOnly()
  );

  workbox.routing.registerRoute(
    ({ url }) => url.pathname.endsWith('config/areas.json'),
    new workbox.strategies.NetworkFirst({
      cacheName: STATIC_CACHE_NAME,
      fetchOptions: { cache: 'no-cache' },
      plugins: [createExpirationPlugin()]
    })
  );

  // App-Dateien online immer frisch vom Server holen; die letzte erfolgreiche Antwort
  // bleibt für den Offline-Betrieb im Cache. So erscheinen Änderungen an data.js oder
  // settings.js direkt nach jedem Deployment ohne manuelle Revisionspflege.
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

  // Externe Ressourcen dürfen stalen Cache nutzen.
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

function parsePushPayload(event) {
  const fallback = { title: 'Verkehrshinweis', body: 'Neue Verkehrsmeldung', area: '' };
  if (!event.data) return fallback;
  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === 'object') {
      return {
        title: String(parsed.title || fallback.title),
        body: String(parsed.body || parsed.message || fallback.body),
        area: String(parsed.area || '')
      };
    }
  } catch {
    const text = event.data.text();
    if (text) return { ...fallback, body: text };
  }
  return fallback;
}

self.addEventListener('push', event => {
  const payload = parsePushPayload(event);
  const options = {
    body: payload.body,
    icon: new URL('assets/web-app-manifest-192x192.png', self.registration.scope).href,
    badge: new URL('assets/favicon-96x96.png', self.registration.scope).href,
    tag: payload.area ? `verkehr-${payload.area}` : 'verkehr-webpush',
    renotify: true,
    data: { url: new URL('index.html', self.registration.scope).href }
  };
  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || new URL('index.html', self.registration.scope).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        return;
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

self.addEventListener('install', event => {
  const cacheShell = caches.open(STATIC_CACHE_NAME).then(cache =>
    cache.addAll(APP_SHELL_FILES.map(file => new URL(file, self.registration.scope).href))
  );
  event.waitUntil(cacheShell);
  if (typeof self.skipWaiting === 'function') self.skipWaiting();
});

self.addEventListener('activate', event => {
  // Liste aller Caches, die bei der aktuellen Version erhalten bleiben sollen
  // Workbox erstellt Caches im Format: {prefix}-{type}-{version}
  const currentCaches = [
    STATIC_CACHE_NAME,
    EXTERNAL_CACHE_NAME,
    // Workbox interne Caches hinzufügen
    `${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`,
    `${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`
  ];

  const cleanup = caches.keys()
    .then(cacheNames =>
      Promise.all(cacheNames
        .filter(cacheName =>
          // Cache löschen, wenn er mit APP_CACHE_PREFIX beginnt,
          // aber nicht in der Liste der aktuellen Caches ist
          cacheName.startsWith(`${APP_CACHE_PREFIX}-`) &&
          !currentCaches.includes(cacheName)
        )
        .map(cacheName => caches.delete(cacheName))
      )
    )
    .then(() => console.log('✅ Alte App-Caches gelöscht – neuer SW aktiv'));

  const tasks = [cleanup];
  if (self.clients && typeof self.clients.claim === 'function') {
    tasks.push(self.clients.claim());
  }
  event.waitUntil(Promise.all(tasks));
});

console.log(`🚀 Workbox SW ${CACHE_VERSION} aktiv – App-Dateien werden online immer frisch geladen`);
