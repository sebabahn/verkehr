import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_COVERAGE_POLYGON,
  COVERAGE_SETTINGS_STORAGE_KEY,
  getCoverageSettings,
  normalizeCoverageSettings,
  resetCoverageSettings,
  saveCoverageSettings
} from '../../js/coverage-settings.js';

function withGlobals(values, callback) {
  const previous = new Map();

  for (const [name, value] of Object.entries(values)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }

  try {
    callback();
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        delete globalThis[name];
      }
    }
  }
}

function createMockStorage() {
  const store = new Map();
  return {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
    clear: () => store.clear(),
    get length() { return store.size; },
    key: index => [...store.keys()][index] ?? null
  };
}

test('normalizeCoverageSettings filled', () => {
  const raw = { polygon: 'POLYGON((8 49,8 51,11 51,11 49,8 49))' };
  const settings = normalizeCoverageSettings(raw);
  assert.equal(settings.polygon, 'POLYGON((8 49,8 51,11 51,11 49,8 49))');
});

test('normalizeCoverageSettings malformed', () => {
  const settings = normalizeCoverageSettings(null);
  assert.equal(settings.polygon, DEFAULT_COVERAGE_POLYGON);
});

test('getCoverageSettings default', () => {
  const storage = createMockStorage();
  withGlobals({ localStorage: storage }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, DEFAULT_COVERAGE_POLYGON);
  });
});

test('getCoverageSettings saved', () => {
  const storage = createMockStorage();
  const raw = { polygon: 'POLYGON((9 49,9 51,10 51,10 49,9 49))' };
  storage.setItem(COVERAGE_SETTINGS_STORAGE_KEY, JSON.stringify(raw));
  withGlobals({ localStorage: storage }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, 'POLYGON((9 49,9 51,10 51,10 49,9 49))');
  });
});

test('getCoverageSettings invalid JSON fallback', () => {
  const storage = createMockStorage();
  storage.setItem(COVERAGE_SETTINGS_STORAGE_KEY, '{not-valid-json');
  withGlobals({ localStorage: storage }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, DEFAULT_COVERAGE_POLYGON);
  });
});

test('saveCoverageSettings roundtrip', () => {
  const storage = createMockStorage();
  const input = { polygon: 'POLYGON((7 48,7 52,12 52,12 48,7 48))' };
  withGlobals({ localStorage: storage }, () => {
    saveCoverageSettings(input);
    const stored = JSON.parse(storage.getItem(COVERAGE_SETTINGS_STORAGE_KEY));
    assert.equal(stored.polygon, input.polygon);
  });
  withGlobals({ localStorage: storage }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, input.polygon);
  });
});

test('saveCoverageSettings malformed input', () => {
  const storage = createMockStorage();
  withGlobals({ localStorage: storage }, () => {
    saveCoverageSettings(null);
    const stored = JSON.parse(storage.getItem(COVERAGE_SETTINGS_STORAGE_KEY));
    assert.equal(stored.polygon, DEFAULT_COVERAGE_POLYGON);
  });
  withGlobals({ localStorage: storage }, () => {
    saveCoverageSettings({ polygon: 123});
    const stored = JSON.parse(storage.getItem(COVERAGE_SETTINGS_STORAGE_KEY));
    assert.equal(stored.polygon, DEFAULT_COVERAGE_POLYGON);
  });
  withGlobals({ localStorage: storage }, () => {
    saveCoverageSettings({ polygon: '   '});
    const stored = JSON.parse(storage.getItem(COVERAGE_SETTINGS_STORAGE_KEY));
    assert.equal(stored.polygon, DEFAULT_COVERAGE_POLYGON);
  });
});

test('resetCoverageSettings removes storage', () => {
  const storage = createMockStorage();
  storage.setItem(COVERAGE_SETTINGS_STORAGE_KEY, '{"polygon":"custom"}');
  withGlobals({ localStorage: storage }, () => {
    resetCoverageSettings();
    assert.equal(storage.getItem(COVERAGE_SETTINGS_STORAGE_KEY), null);
  });
  withGlobals({ localStorage: storage }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, DEFAULT_COVERAGE_POLYGON);
  });
});

test('resetCoverageSettings returns default', () => {
  const storage = createMockStorage();
  withGlobals({ localStorage: storage }, () => {
    const result = resetCoverageSettings();
    assert.equal(result.polygon, DEFAULT_COVERAGE_POLYGON);
  });
  withGlobals({ localStorage: storage }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, DEFAULT_COVERAGE_POLYGON);
  });
});

test('saveCoverageSettings invalid storage', () => {
  const storage = createMockStorage();
  withGlobals({
    localStorage: {
      getItem: () => { throw new Error('read error'); },
      setItem: () => { throw new Error('write error'); }
    }
  }, () => {
    const settings = getCoverageSettings();
    assert.equal(settings.polygon, DEFAULT_COVERAGE_POLYGON);
  });
});
