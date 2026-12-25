import assert from 'node:assert/strict';
import test from 'node:test';
import { getWarningSettingsOptions } from '../../js/settings-ui.js';
import {
  WARNING_AREA_NAMES,
  WARNING_SETTINGS_STORAGE_KEY,
  getWarningSettings,
  normalizeWarningSettings,
  saveWarningSettings
} from '../../js/settings.js';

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

test('WARNING_AREA_NAMES enthält keine doppelten Bereiche', () => {
  assert.equal(new Set(WARNING_AREA_NAMES).size, WARNING_AREA_NAMES.length);
  assert.ok(WARNING_AREA_NAMES.includes('Andere'));
});

test('Standard-Warnparameter sind für jeden aktuellen Bereich gesetzt', () => {
  const defaults = normalizeWarningSettings(null);
  assert.deepEqual(Object.keys(defaults.areas).sort(), [...WARNING_AREA_NAMES].sort());
  for (const areaName of WARNING_AREA_NAMES) {
    const area = defaults.areas[areaName];
    assert.equal(typeof area.weather, 'boolean');
    if (areaName === 'Andere') {
      assert.deepEqual(area.alerts, ['ACCIDENT']);
      assert.deepEqual(area.jams, []);
    } else {
      assert.ok(area.alerts.length > 0, `${areaName} braucht Standard-Alerttypen`);
      assert.ok(area.jams.length > 0, `${areaName} braucht Standard-Staulevel`);
    }
  }
});

test('gespeicherte Warnparameter bleiben erhalten und werden nicht mit Standard überschrieben', () => {
  const areaName = WARNING_AREA_NAMES[0];
  const storage = new Map();
  const custom = {
    areas: {
      [areaName]: { alerts: ['JAM'], weather: false, jams: [2, 5] }
    },
    methods: { sound: false, visual: false, popup: true, desktop: false }
  };
  storage.set(WARNING_SETTINGS_STORAGE_KEY, JSON.stringify(custom));

  withLocalStorage(storage, () => {
    const loaded = getWarningSettings();
    assert.deepEqual(loaded.areas[areaName], { alerts: ['JAM'], weather: false, jams: [2, 5] });
    assert.equal(loaded.methods.sound, false);
    assert.equal(loaded.methods.desktop, false);

    const saved = saveWarningSettings(loaded);
    assert.deepEqual(saved.areas[areaName], custom.areas[areaName]);
    const rawStored = JSON.parse(storage.get(WARNING_SETTINGS_STORAGE_KEY));
    assert.deepEqual(rawStored.areas[areaName], custom.areas[areaName]);
    assert.equal(rawStored.methods.visual, false);
  });
});

test('Warnparameter bleiben bei umbenannter Schreibweise des Bereichs erhalten', () => {
  const areaName = WARNING_AREA_NAMES[0];
  const variant = areaName.toLowerCase().replace(/\s*->\s*/, ' - ');
  const normalized = normalizeWarningSettings({
    areas: {
      [variant]: { alerts: ['ACCIDENT'], weather: true, jams: [4] }
    }
  });
  assert.deepEqual(normalized.areas[areaName], {
    alerts: ['ACCIDENT'],
    weather: true,
    jams: [4]
  });
});

test('Warnparameter bleiben bei ähnlich benannten Bereichen erhalten', () => {
  const areaName = WARNING_AREA_NAMES.find(name => /\(F\)$/.test(name)) || WARNING_AREA_NAMES[0];
  const withoutSuffix = areaName.replace(/\s*\(F\)\s*$/, '').replace(/\s*->\s*/g, ' ');
  const normalized = normalizeWarningSettings({
    areas: {
      [withoutSuffix]: { alerts: ['ROAD_CLOSED'], weather: false, jams: [5] }
    }
  });
  assert.deepEqual(normalized.areas[areaName], {
    alerts: ['ROAD_CLOSED'],
    weather: false,
    jams: [5]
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
