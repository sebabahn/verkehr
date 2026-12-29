import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const serviceWorkerSource = await readFile(new URL('../../sw.js', import.meta.url), 'utf8');

function loadServiceWorker(scope = 'https://production.example/') {
  const routes = [];
  const deletedCaches = [];
  const cacheNames = [
    'static-assets',
    'feuerwehr-verkehr-precache-v5',
    'unrelated-cache'
  ];
  let activateHandler;
  let installHandler;
  let catchHandler;
  let precacheCalls = 0;
  let cacheDetails;
  const cachedUrls = new Set();

  class Strategy {
    constructor(kind, options) {
      this.kind = kind;
      this.options = options;
    }
  }

  const workbox = {
    core: { setCacheNameDetails: details => { cacheDetails = details; } },
    expiration: {
      ExpirationPlugin: class {
        constructor(options) {
          this.options = options;
        }
      }
    },
    strategies: {
      NetworkOnly: class extends Strategy {
        constructor(options) { super('network-only', options); }
      },
      NetworkFirst: class extends Strategy {
        constructor(options) { super('network-first', options); }
      },
      StaleWhileRevalidate: class extends Strategy {
        constructor(options) { super('stale-while-revalidate', options); }
      }
    },
    routing: {
      registerRoute: (match, strategy) => routes.push({ match, strategy }),
      setCatchHandler: handler => { catchHandler = handler; }
    },
    precaching: {
      precacheAndRoute: () => { precacheCalls++; }
    }
  };

  runInNewContext(serviceWorkerSource, {
    importScripts: () => {},
    workbox,
    self: {
      location: { origin: 'https://production.example' },
      registration: { scope },
      addEventListener: (name, handler) => {
        if (name === 'install') installHandler = handler;
        if (name === 'activate') activateHandler = handler;
      }
    },
    caches: {
      keys: async () => cacheNames,
      open: async () => ({
        addAll: async urls => urls.forEach(url => cachedUrls.add(url))
      }),
      delete: async name => {
        deletedCaches.push(name);
        return true;
      },
      match: async request => cachedUrls.has(typeof request === 'string' ? request : request.url)
        ? { url: typeof request === 'string' ? request : request.url }
        : undefined
    },
    URL,
    Response: { error: () => new Error('offline') },
    console: { log: () => {}, error: () => {} }
  });

  return {
    routes, deletedCaches, cacheNames, activateHandler, installHandler, catchHandler,
    precacheCalls, cacheDetails, cachedUrls
  };
}

test('revalidiert App-Dateien und trennt den Cache externer Ressourcen', () => {
  const { routes, precacheCalls, cacheDetails } = loadServiceWorker();
  const [phpRoute, areasRoute, appRoute, externalRoute] = routes;
  const request = (destination, href) => ({ request: { destination }, url: new URL(href) });

  assert.equal(precacheCalls, 0); // sw.js pflegt den Cache selbst und ruft die Workbox-Precaching-API nicht auf
  assert.equal(routes.length, 4);
  assert.match(cacheDetails.suffix, /^v[1-9]\d*$/);
  assert.equal(appRoute.strategy.options.cacheName, `feuerwehr-verkehr-static-${cacheDetails.suffix}`);
  assert.equal(externalRoute.strategy.options.cacheName, `feuerwehr-verkehr-external-${cacheDetails.suffix}`);
  assert.equal(phpRoute.strategy.kind, 'network-only');
  assert.equal(phpRoute.match(request('', 'https://production.example/proxy.php')), true);
  assert.equal(areasRoute.strategy.kind, 'network-first');
  assert.equal(areasRoute.match(request('', 'https://production.example/config/areas.json')), true);
  assert.equal(appRoute.strategy.kind, 'network-first');
  assert.equal(appRoute.strategy.options.fetchOptions.cache, 'no-cache');
  assert.equal(appRoute.match(request('document', 'https://production.example/')), true);
  assert.equal(appRoute.match(request('', 'https://production.example/proxy.php')), false);
  assert.equal(externalRoute.strategy.kind, 'stale-while-revalidate');
  assert.equal(externalRoute.match(request('script', 'https://cdn.example/app.js')), true);
  assert.equal(externalRoute.match(request('script', 'https://production.example/js/main.js')), false);
});

test('entfernt alte App-Caches, aber behält aktuelle und fremde Caches', async () => {
  const { activateHandler, deletedCaches, cacheNames, cacheDetails } = loadServiceWorker();
  // Nur Caches mit dem App-Präfix werden entfernt – und nur wenn sie nicht mehr
  // zur aktuellen CACHE_VERSION gehören.
  cacheNames.push(
    `feuerwehr-verkehr-static-${cacheDetails.suffix}`,
    `feuerwehr-verkehr-external-${cacheDetails.suffix}`,
    `feuerwehr-verkehr-runtime-${cacheDetails.suffix}`
  );
  let activation;

  activateHandler({ waitUntil: promise => { activation = promise; } });
  await activation;

  // 'static-assets' und 'unrelated-cache' tragen das Präfix nicht und bleiben erhalten,
  // ebenso die zur laufenden Version gehörigen Caches. Nur die veraltete v5 fliegt raus.
  assert.deepEqual(deletedCaches, ['feuerwehr-verkehr-precache-v5']);
  assert.equal(cacheNames.includes('static-assets'), true);
  assert.equal(cacheNames.includes('unrelated-cache'), true);
  assert.equal(cacheNames.includes(`feuerwehr-verkehr-static-${cacheDetails.suffix}`), true);
});

test('legt den App-Shell-Cache für den Offline-Start an und nutzt index.html als Fallback', async () => {
  const scope = 'https://production.example/verkehr/';
  const { installHandler, catchHandler, cachedUrls, cacheDetails } = loadServiceWorker(scope);
  let installation;

  installHandler({ waitUntil: promise => { installation = promise; } });
  await installation;

  assert.match(cacheDetails.suffix, /^v[1-9]\d*$/);
  assert.ok(cachedUrls.has('https://production.example/verkehr/index.html'));
  assert.ok(cachedUrls.has('https://production.example/verkehr/js/app.js?v=9'));
  assert.ok(cachedUrls.has('https://production.example/verkehr/config/areas.json'));
  assert.ok(cachedUrls.has('https://production.example/verkehr/vendor/turf/geometry.js'));
  assert.ok(cachedUrls.has('https://production.example/verkehr/css/design.css'));
  assert.ok(cachedUrls.has('https://production.example/verkehr/assets/stau.png'));
  assert.ok(cachedUrls.has('https://production.example/verkehr/vendor/leaflet/images/marker-icon.png'));
  assert.ok(!cachedUrls.has('https://production.example/assets/stau.png'));

  const fallback = await catchHandler({
    event: { request: { destination: 'document', url: 'https://production.example/verkehr/another-page' } }
  });
  assert.equal(fallback.url, 'https://production.example/verkehr/index.html');
});
