import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const serviceWorkerSource = await readFile(new URL('../../public/sw.js', import.meta.url), 'utf8');

function loadServiceWorker() {
  const routes = [];
  const deletedCaches = [];
  const cacheNames = [
    'static-assets',
    'feuerwehr-verkehr-precache-v5',
    'feuerwehr-verkehr-static-v6',
    'feuerwehr-verkehr-external-v6',
    'unrelated-cache'
  ];
  let activateHandler;
  let precacheCalls = 0;
  let cacheDetails;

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
      setCatchHandler: () => {}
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
      registration: { scope: 'https://production.example/' },
      addEventListener: (name, handler) => {
        if (name === 'activate') activateHandler = handler;
      }
    },
    caches: {
      keys: async () => cacheNames,
      delete: async name => {
        deletedCaches.push(name);
        return true;
      },
      match: async () => undefined
    },
    URL,
    Response: { error: () => new Error('offline') },
    console: { log: () => {}, error: () => {} }
  });

  return { routes, deletedCaches, cacheNames, activateHandler, precacheCalls, cacheDetails };
}

test('revalidiert App-Dateien und trennt den Cache externer Ressourcen', () => {
  const { routes, precacheCalls, cacheDetails } = loadServiceWorker();
  const [phpRoute, appRoute, externalRoute] = routes;
  const request = (destination, href) => ({ request: { destination }, url: new URL(href) });

  assert.equal(precacheCalls, 0);
  assert.equal(cacheDetails.suffix, 'v6');
  assert.ok(appRoute.strategy.options.cacheName.endsWith(`-${cacheDetails.suffix}`));
  assert.ok(externalRoute.strategy.options.cacheName.endsWith(`-${cacheDetails.suffix}`));
  assert.equal(phpRoute.strategy.kind, 'network-only');
  assert.equal(phpRoute.match(request('', 'https://production.example/proxy.php')), true);
  assert.equal(appRoute.strategy.kind, 'network-first');
  assert.equal(appRoute.strategy.options.fetchOptions.cache, 'no-cache');
  assert.equal(appRoute.match(request('document', 'https://production.example/')), true);
  assert.equal(appRoute.match(request('', 'https://production.example/proxy.php')), false);
  assert.equal(externalRoute.strategy.kind, 'stale-while-revalidate');
  assert.equal(externalRoute.match(request('script', 'https://cdn.example/app.js')), true);
  assert.equal(externalRoute.match(request('script', 'https://production.example/js/main.js')), false);
});

test('entfernt alte App-Caches, aber behält aktuelle und fremde Caches', async () => {
  const { activateHandler, deletedCaches, cacheNames } = loadServiceWorker();
  let activation;

  activateHandler({ waitUntil: promise => { activation = promise; } });
  await activation;

  assert.deepEqual(deletedCaches, ['static-assets', 'feuerwehr-verkehr-precache-v5']);
  assert.ok(cacheNames.includes('feuerwehr-verkehr-static-v6'));
  assert.ok(cacheNames.includes('feuerwehr-verkehr-external-v6'));
  assert.ok(cacheNames.includes('unrelated-cache'));
});
