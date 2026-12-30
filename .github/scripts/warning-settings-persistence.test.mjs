import assert from 'node:assert/strict';
import test from 'node:test';
import { getWarningSettingsOptions } from '../../js/settings-ui.js';
import {
  WARNING_AREA_NAMES,
  WARNING_SETTINGS_STORAGE_KEY,
  getWarningSettings,
  normalizeWarningSettings,
  resetWarningSettings,
  saveWarningSettings
} from '../../js/settings.js';
import { rawCategories } from '../../js/data.js';

function withLocalStorage(storage, callback) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key)
    }
  });
  try {
    return callback();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
}

function configArea(name) {
  const category = rawCategories.find(item => item.name === name);
  const notifications = category?.notifications ?? {};
  return {
    alerts: [...(notifications.alerts ?? [])],
    weather: notifications.weather === true,
    jams: [...(notifications.jams ?? [])],
    irregularities: [...(notifications.irregularities ?? [])],
    webPush: {
      accidents: notifications.webPush?.accidents !== false,
      hazards: notifications.webPush?.hazards !== false,
      reports: notifications.webPush?.reports !== false,
      jams: notifications.webPush?.jams !== false
    }
  };
}

test('WARNING_AREA_NAMES enthält keine doppelten Bereiche', () => {
  assert.equal(new Set(WARNING_AREA_NAMES).size, WARNING_AREA_NAMES.length);
  assert.ok(WARNING_AREA_NAMES.includes('Andere'));
});

test('Warnregeln kommen aus config/areas.json', () => {
  const settings = normalizeWarningSettings(null);
  assert.deepEqual(Object.keys(settings.areas).sort(), [...WARNING_AREA_NAMES].sort());
  for (const areaName of WARNING_AREA_NAMES) {
    assert.deepEqual(settings.areas[areaName], configArea(areaName));
  }
});

test('gespeicherte Methoden bleiben erhalten, Bereiche bleiben aus der Config', () => {
  const storage = new Map();
  storage.set(WARNING_SETTINGS_STORAGE_KEY, JSON.stringify({
    sound: false,
    visual: false,
    popup: true,
    desktop: false
  }));

  withLocalStorage(storage, () => {
    const loaded = getWarningSettings();
    assert.deepEqual(loaded.areas['Bischbrunn'], configArea('Bischbrunn'));
    assert.equal(loaded.methods.sound, false);
    assert.equal(loaded.methods.desktop, false);

    const saved = saveWarningSettings({ methods: { desktop: true } });
    assert.equal(saved.methods.desktop, true);
    assert.deepEqual(saved.areas['Bischbrunn'], configArea('Bischbrunn'));
    assert.deepEqual(saved.areas['Bischbrunn'].webPush, configArea('Bischbrunn').webPush);
    const rawStored = JSON.parse(storage.get(WARNING_SETTINGS_STORAGE_KEY));
    assert.equal(rawStored.desktop, true);
    assert.equal(rawStored.webPush, undefined);
  });
});

test('Warnmatrix ist alphabetisch sortiert und Andere steht am Ende', () => {
  const areas = getWarningSettingsOptions().areas.map(area => area.value);
  const regularAreas = areas.filter(name => name !== 'Andere');
  const expected = [...regularAreas].sort((a, b) =>
    a.localeCompare(b, 'de', { sensitivity: 'base', numeric: true })
  );
  assert.deepEqual(regularAreas, expected);
  assert.equal(areas[areas.length - 1], 'Andere');
});

test('resetWarningSettings setzt nur die Methoden zurück', () => {
  const storage = new Map();
  storage.set(WARNING_SETTINGS_STORAGE_KEY, JSON.stringify({ sound: false, visual: true, popup: true, desktop: true }));

  withLocalStorage(storage, () => {
    const defaults = resetWarningSettings();
    assert.equal(storage.has(WARNING_SETTINGS_STORAGE_KEY), false);
    assert.equal(defaults.methods.sound, true);
    assert.deepEqual(defaults.areas['Bischbrunn'], configArea('Bischbrunn'));
  });
});