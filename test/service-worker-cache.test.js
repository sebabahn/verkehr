// test/service-worker-cache.test.js - Tests for Service Worker cache cleanup logic

import assert from 'node:assert/strict';

// Mock the cache API
let mockCaches = new Map();

class MockCache {
  constructor(name) {
    this.name = name;
    this.entries = new Set();
  }

  async has(request) {
    return this.entries.has(request);
  }

  async match(request) {
    return this.entries.has(request) ? 'mock-response' : undefined;
  }

  async put(request, response) {
    this.entries.add(request);
    return response;
  }

  async delete(request) {
    return this.entries.delete(request);
  }

  async keys() {
    return Array.from(this.entries.values());
  }
}

global.caches = {
  keys: async () => Array.from(mockCaches.keys()),
  open: async (name) => {
    if (!mockCaches.has(name)) {
      mockCaches.set(name, new MockCache(name));
    }
    return mockCaches.get(name);
  },
  delete: async (name) => {
    return mockCaches.delete(name);
  }
};

// Mock service worker globals
const APP_CACHE_PREFIX = 'feuerwehr-verkehr';
const CACHE_VERSION = 'v12';
const STATIC_CACHE_NAME = `${APP_CACHE_PREFIX}-static-${CACHE_VERSION}`;
const EXTERNAL_CACHE_NAME = `${APP_CACHE_PREFIX}-external-${CACHE_VERSION}`;

// Import the cleanup logic
async function cleanupOldCaches() {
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

  return cleanup;
}

console.log('=== Testing Service Worker Cache Cleanup ===\n');

// Test 1: Clean slate - no caches
console.log('Test 1: Clean slate (no caches)');
mockCaches.clear();
await cleanupOldCaches();
assert.ok(mockCaches.size === 0, 'No caches should exist');
console.log('✓ No caches created on clean slate\n');

// Test 2: Only current caches exist - nothing should be deleted
console.log('Test 2: Only current caches exist');
mockCaches.clear();
mockCaches.set(STATIC_CACHE_NAME, new MockCache(STATIC_CACHE_NAME));
mockCaches.set(EXTERNAL_CACHE_NAME, new MockCache(EXTERNAL_CACHE_NAME));
mockCaches.set(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`));
const initialCount = mockCaches.size;
await cleanupOldCaches();
assert.ok(mockCaches.size === initialCount, 'Current caches should not be deleted');
console.log(`✓ Current caches preserved (${mockCaches.size} caches)\n`);

// Test 3: Old cache version exists - should be deleted
console.log('Test 3: Old cache version should be deleted');
mockCaches.clear();
mockCaches.set(STATIC_CACHE_NAME, new MockCache(STATIC_CACHE_NAME));
mockCaches.set(EXTERNAL_CACHE_NAME, new MockCache(EXTERNAL_CACHE_NAME));
mockCaches.set(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-static-v11`, new MockCache(`${APP_CACHE_PREFIX}-static-v11`));
mockCaches.set(`${APP_CACHE_PREFIX}-external-v10`, new MockCache(`${APP_CACHE_PREFIX}-external-v10`));
await cleanupOldCaches();
assert.ok(!mockCaches.has(`${APP_CACHE_PREFIX}-static-v11`), 'Old v11 static cache should be deleted');
assert.ok(!mockCaches.has(`${APP_CACHE_PREFIX}-external-v10`), 'Old v10 external cache should be deleted');
assert.ok(mockCaches.has(STATIC_CACHE_NAME), 'Current cache should remain');
assert.ok(mockCaches.size === 4, 'Only current caches should remain');
console.log('✓ Old cache versions deleted, current caches preserved\n');

// Test 4: Legacy cache names with feuerwehr-verkehr prefix but wrong version should be deleted
console.log('Test 4: Legacy cache names with wrong version should be deleted');
mockCaches.clear();
mockCaches.set(STATIC_CACHE_NAME, new MockCache(STATIC_CACHE_NAME));
mockCaches.set(EXTERNAL_CACHE_NAME, new MockCache(EXTERNAL_CACHE_NAME));
mockCaches.set(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`));
mockCaches.set('feuerwehr-verkehr-static-assets', new MockCache('feuerwehr-verkehr-static-assets'));
mockCaches.set('feuerwehr-verkehr-old-cache', new MockCache('feuerwehr-verkehr-old-cache'));
await cleanupOldCaches();
assert.ok(!mockCaches.has('feuerwehr-verkehr-static-assets'), 'Legacy cache with wrong name should be deleted');
assert.ok(!mockCaches.has('feuerwehr-verkehr-old-cache'), 'Old cache with wrong name should be deleted');
assert.ok(mockCaches.size === 4, 'Only current caches should remain');
console.log('✓ Legacy cache names deleted\n');

// Test 5: Non-feuerwehr-verkehr caches should not be touched
console.log('Test 5: Non-feuerwehr-verkehr caches should not be touched');
mockCaches.clear();
mockCaches.set(STATIC_CACHE_NAME, new MockCache(STATIC_CACHE_NAME));
mockCaches.set(EXTERNAL_CACHE_NAME, new MockCache(EXTERNAL_CACHE_NAME));
mockCaches.set(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`));
mockCaches.set('other-app-cache', new MockCache('other-app-cache'));
mockCaches.set('some-other-cache', new MockCache('some-other-cache'));
await cleanupOldCaches();
assert.ok(mockCaches.has('other-app-cache'), 'Non-matching cache should not be deleted');
assert.ok(mockCaches.has('some-other-cache'), 'Non-matching cache should not be deleted');
assert.ok(mockCaches.size === 6, 'All caches including non-feuerwehr-verkehr should remain');
console.log('✓ Non-matching caches preserved\n');

// Test 6: Multiple old versions with same cache type
console.log('Test 6: Multiple old versions with same cache type');
mockCaches.clear();
mockCaches.set(STATIC_CACHE_NAME, new MockCache(STATIC_CACHE_NAME));
mockCaches.set(EXTERNAL_CACHE_NAME, new MockCache(EXTERNAL_CACHE_NAME));
mockCaches.set(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-precache-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`, new MockCache(`${APP_CACHE_PREFIX}-runtime-${CACHE_VERSION}`));
mockCaches.set(`${APP_CACHE_PREFIX}-static-v1`, new MockCache(`${APP_CACHE_PREFIX}-static-v1`));
mockCaches.set(`${APP_CACHE_PREFIX}-static-v2`, new MockCache(`${APP_CACHE_PREFIX}-static-v2`));
mockCaches.set(`${APP_CACHE_PREFIX}-static-v3`, new MockCache(`${APP_CACHE_PREFIX}-static-v3`));
mockCaches.set(`${APP_CACHE_PREFIX}-external-v5`, new MockCache(`${APP_CACHE_PREFIX}-external-v5`));
await cleanupOldCaches();
assert.ok(!mockCaches.has(`${APP_CACHE_PREFIX}-static-v1`), 'v1 cache should be deleted');
assert.ok(!mockCaches.has(`${APP_CACHE_PREFIX}-static-v2`), 'v2 cache should be deleted');
assert.ok(!mockCaches.has(`${APP_CACHE_PREFIX}-static-v3`), 'v3 cache should be deleted');
assert.ok(!mockCaches.has(`${APP_CACHE_PREFIX}-external-v5`), 'v5 external cache should be deleted');
assert.ok(mockCaches.size === 4, 'Only current caches should remain');
console.log('✓ All old versions deleted\n');

console.log('=== All tests passed! ===');