import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  REFRESH_INTERVAL_DEFAULT,
  REFRESH_INTERVAL_OPTIONS,
  REFRESH_INTERVAL_STORAGE_KEY,
  SLOW_CONNECTION_MIN_INTERVAL,
  getAdaptiveRefreshInterval,
  getConfiguredRefreshInterval,
  normalizeRefreshInterval,
  saveConfiguredRefreshInterval
} from '../../js/refresh.js';

function createStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    }
  };
}

function withThrowingLocalStorage(callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('storage blocked');
    }
  });
  try {
    return callback();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
}

function withWarningSilenced(callback) {
  const previousWarn = console.warn;
  console.warn = () => {};
  try {
    return callback();
  } finally {
    console.warn = previousWarn;
  }
}

function withNavigator(value, callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
  try {
    return callback();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'navigator', previous);
    else delete globalThis.navigator;
  }
}

test('Refresh-Intervall fällt ohne gültigen Speicherwert auf 30 Sekunden zurück', () => {
  const emptyStorage = createStorage();
  assert.equal(REFRESH_INTERVAL_DEFAULT, 30);
  assert.equal(getConfiguredRefreshInterval(emptyStorage), 30);
  assert.equal(getConfiguredRefreshInterval(null), 30);

  for (const invalidValue of ['', '0', '31', '030', '30abc', '30.0', '60.5', 'invalid', ' 60']) {
    const storage = createStorage({ [REFRESH_INTERVAL_STORAGE_KEY]: invalidValue });
    assert.equal(getConfiguredRefreshInterval(storage), 30, invalidValue);
  }
});

test('Refresh-Intervall übernimmt alle erlaubten gespeicherten Optionen', () => {
  for (const option of REFRESH_INTERVAL_OPTIONS) {
    const storage = createStorage({ [REFRESH_INTERVAL_STORAGE_KEY]: String(option) });
    assert.equal(getConfiguredRefreshInterval(storage), option);
  }
});

test('Refresh-Intervall bleibt bei Speicherfehlern sicher', () => {
  withWarningSilenced(() => {
    const throwingReadStorage = {
      getItem() {
        throw new Error('read blocked');
      }
    };
    assert.equal(getConfiguredRefreshInterval(throwingReadStorage), 30);
    assert.equal(withThrowingLocalStorage(() => getConfiguredRefreshInterval()), 30);
  });
});

test('normalizeRefreshInterval akzeptiert nur exakte erlaubte Werte', () => {
  assert.equal(normalizeRefreshInterval(15), 15);
  assert.equal(normalizeRefreshInterval(300), 300);
  assert.equal(normalizeRefreshInterval('60'), 60);
  assert.equal(normalizeRefreshInterval('060'), null);
  assert.equal(normalizeRefreshInterval('15s'), null);
  assert.equal(normalizeRefreshInterval(45), null);
  assert.equal(normalizeRefreshInterval(null), null);
});

test('saveConfiguredRefreshInterval speichert nur gültige Optionen', () => {
  const storage = createStorage();
  assert.equal(saveConfiguredRefreshInterval(60, storage), true);
  assert.equal(storage.data.get(REFRESH_INTERVAL_STORAGE_KEY), '60');

  assert.equal(saveConfiguredRefreshInterval('120', storage), true);
  assert.equal(storage.data.get(REFRESH_INTERVAL_STORAGE_KEY), '120');

  assert.equal(saveConfiguredRefreshInterval(45, storage), false);
  assert.equal(saveConfiguredRefreshInterval('45', storage), false);
  assert.equal(storage.data.get(REFRESH_INTERVAL_STORAGE_KEY), '120');
  assert.equal(saveConfiguredRefreshInterval(30, null), false);
});

test('saveConfiguredRefreshInterval fängt Schreibfehler ab', () => {
  withWarningSilenced(() => {
    const throwingStorage = {
      setItem() {
        throw new Error('write blocked');
      }
    };
    assert.equal(saveConfiguredRefreshInterval(60, throwingStorage), false);
  });
});

test('slow-2g hebt kurze Intervalle auf mindestens 60 Sekunden an', () => {
  const slowConnection = { effectiveType: 'slow-2g' };
  assert.equal(SLOW_CONNECTION_MIN_INTERVAL, 60);
  assert.equal(getAdaptiveRefreshInterval(15, slowConnection), 60);
  assert.equal(getAdaptiveRefreshInterval(30, slowConnection), 60);
  assert.equal(getAdaptiveRefreshInterval(60, slowConnection), 60);
  assert.equal(getAdaptiveRefreshInterval(120, slowConnection), 120);
  assert.equal(getAdaptiveRefreshInterval(300, slowConnection), 300);
  assert.equal(getAdaptiveRefreshInterval(45, slowConnection), 60);
});

test('andere oder fehlende Verbindungstypen ändern das Intervall nicht', () => {
  for (const connection of [
    { effectiveType: '4g' },
    { effectiveType: '3g' },
    { effectiveType: '2g' },
    {},
    null,
    undefined
  ]) {
    assert.equal(getAdaptiveRefreshInterval(15, connection), 15);
    assert.equal(getAdaptiveRefreshInterval(30, connection), 30);
    assert.equal(getAdaptiveRefreshInterval(120, connection), 120);
  }
});

test('adaptive Berechnung nutzt navigator.connection als Standardquelle', () => {
  withNavigator(
    { connection: { effectiveType: 'slow-2g' } },
    () => assert.equal(getAdaptiveRefreshInterval(15), 60)
  );
  withNavigator(
    { connection: { effectiveType: '4g' } },
    () => assert.equal(getAdaptiveRefreshInterval(15), 15)
  );
  withNavigator(
    {},
    () => assert.equal(getAdaptiveRefreshInterval(30), 30)
  );
});

test('main.js nutzt das adaptive Intervall ohne Seitenreload', async () => {
  const mainSource = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');
  const swSource = await readFile(new URL('../../sw.js', import.meta.url), 'utf8');

  assert.match(mainSource, /getAdaptiveRefreshInterval\(refreshInterval/);
  assert.match(mainSource, /connection\.addEventListener\('change'/);
  assert.doesNotMatch(mainSource, /window\.location\.reload\(/);
  assert.match(swSource, /'js\/refresh\.js'/);
});
