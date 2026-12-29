import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  DEFAULT_WARNING_SETTINGS,
  WARNING_AREA_NAMES,
  WARNING_SETTINGS_STORAGE_KEY,
  copyWarningSettingsToClipboard,
  getWarningSettings,
  isWeatherAlert,
  normalizeWarningSettings,
  resetWarningSettings,
  saveWarningSettings,
  serializeWarningSettings
} from '../../js/settings.js';
import {
  applyWarningSettingsToForm,
  buildWarningSettingsMarkup,
  getWarningSettingsOptions,
  initWarningSettingsUI,
  readWarningSettingsFromForm
} from '../../js/settings-ui.js';
import { rawCategories, bigPolygonWKT, getLoadedAreasConfig } from '../../js/data.js';
import { parseWKT } from '../../js/geometry.js';
import { assignToCategory, shouldTriggerNotification } from '../../js/ui.js';

const ALERT_TYPES = ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD'];
const JAM_LEVELS = [1, 2, 3, 4, 5];
const WEB_PUSH_SWITCHES = ['accidents', 'hazards', 'reports', 'jams'];
const METHODS = ['sound', 'visual', 'popup', 'desktop'];
const WEIBERSBRUNN_AREA = 'A3 (F) AS Rohrbrunn -> AS Weibersbrunn';

// Spiegelt getDefaultAreaSettings() aus js/settings.js, inklusive des GENERAL_AREA_SETTINGS-Fallbacks.
function defaultAreaFor(areaName) {
  const category = rawCategories.find(item => item.name === areaName);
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

// Spiegelt die Sortierung aus js/settings-ui.js (localeCompare, "Andere" zuletzt)
function sortedAreaNames() {
  return [...WARNING_AREA_NAMES].sort((a, b) => {
    if (a === 'Andere') return 1;
    if (b === 'Andere') return -1;
    return a.localeCompare(b, 'de', { sensitivity: 'base', numeric: true });
  });
}

function defaultSettings() {
  const areas = {};
  for (const areaName of WARNING_AREA_NAMES) {
    areas[areaName] = defaultAreaFor(areaName);
  }
  return {
    areas,
    methods: { sound: true, visual: true, popup: true, desktop: true }
  };
}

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

async function withGlobalsAsync(values, callback) {
  const previous = new Map();

  for (const [name, value] of Object.entries(values)) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, value });
  }

  try {
    await callback();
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

function createFakeForm() {
  const inputs = [];
  const add = (name, value, dataset = {}) => {
    const input = { name, value, checked: false, disabled: false, dataset };
    inputs.push(input);
    return input;
  };

  // Coverage textarea (simulates #coverage-polygon)
  const coverageTextarea = { id: 'coverage-polygon', value: '' };

  return {
    inputs,
    add,
    coverageTextarea,
    querySelectorAll(selector) {
      if (selector === 'input[data-area]') {
        return inputs.filter(input => input.dataset && input.dataset.area !== undefined);
      }
      const match = /^input\[name="([^"]+)"\](:checked)?$/.exec(selector);
      if (!match) throw new Error(`Unerwarteter Selektor: ${selector}`);
      const [, name, checkedOnly] = match;
      return inputs.filter(input => input.name === name && (!checkedOnly || input.checked));
    },
    querySelector(selector) {
      if (selector === 'input') return inputs[0] ?? null;
      if (selector === '#coverage-polygon') return coverageTextarea;
      if (selector === 'input[name="method"]:not([disabled])') {
        return inputs.find(input => input.name === 'method' && !input.disabled) ?? null;
      }
      const match = /^input\[name="([^"]+)"\]$/.exec(selector);
      if (!match) throw new Error(`Unerwarteter Selektor: ${selector}`);
      return inputs.find(input => input.name === match[1]) ?? null;
    }
  };
}

function addMatrixInputs(form) {
  for (const area of WARNING_AREA_NAMES) {
    for (const type of ALERT_TYPES) {
      form.add('', '', { area, field: 'alerts', value: type });
    }
    form.add('', '', { area, field: 'weather', value: 'weather' });
    for (const level of JAM_LEVELS) {
      form.add('', '', { area, field: 'jams', value: String(level) });
    }
    for (const key of WEB_PUSH_SWITCHES) {
      form.add('', '', { area, field: 'webPush', value: key });
    }
  }
  for (const method of METHODS) {
    form.add('method', method);
  }
  for (const input of form.inputs) {
    input.focus = () => { input.focused = true; };
  }
}

function findInput(form, area, field, value) {
  return form.inputs.find(input =>
    input.dataset &&
    input.dataset.area === area &&
    input.dataset.field === field &&
    input.dataset.value === value
  );
}

function createFakeElement(id) {
  const attributes = new Map();
  const listeners = new Map();

  const element = {
    id,
    hidden: id === 'settings-modal',
    innerHTML: '',
    children: [],
    focused: false,
    textContent: id === 'settings-copy-clipboard' ? '📋 Regeln exportieren' : '',
    disabled: false,
    dataset: {},
    addEventListener(type, handler) {
      listeners.set(type, [...(listeners.get(type) || []), handler]);
    },
    dispatch(type, event = {}) {
      const results = (listeners.get(type) || []).map(handler =>
        handler({ preventDefault() {}, target: element, ...event })
      );
      return results.length <= 1 ? results[0] : Promise.all(results);
    },
    setAttribute(name, value) {
      attributes.set(name, value);
    },
    getAttribute(name) {
      return attributes.get(name);
    },
    focus() {
      element.focused = true;
    }
  };

  return element;
}

function createDialogFixture() {
  const elements = new Map();
  for (const id of [
    'warning-settings',
    'settings-modal',
    'settings-form',
    'settings-options',
    'settings-close',
    'settings-reset',
    'settings-copy-clipboard',
    'settings-export-status'
  ]) {
    elements.set(id, createFakeElement(id));
  }

  const form = elements.get('settings-form');
  Object.assign(form, createFakeForm());
  addMatrixInputs(form);

  const documentListeners = new Map();
  const document = {
    getElementById: id => elements.get(id) ?? null,
    addEventListener(type, handler) {
      documentListeners.set(type, [...(documentListeners.get(type) || []), handler]);
    }
  };

  const storage = new Map();
  const localStorage = {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  };

  return { elements, form, documentListeners, document, storage, localStorage };
}

function parseExportedAreasJson(text) {
  assert.equal(text.endsWith('\n'), true);
  const parsed = JSON.parse(text);
  assert.equal(typeof parsed.bigPolygonWKT, 'string');
  assert.equal(Array.isArray(parsed.areas), true);
  return parsed;
}

function exportedArea(parsed, name) {
  return parsed.areas.find(area => area.name === name);
}

test('normalisiert Warnparameter mit Defaults pro Bereich', () => {
  const defaults = normalizeWarningSettings(null);

  assert.deepEqual(defaults, defaultSettings());
  assert.deepEqual(WARNING_AREA_NAMES, [...new Set(rawCategories.map(category => category.name))]);
  assert.equal(new Set(WARNING_AREA_NAMES).size, WARNING_AREA_NAMES.length);
  assert.ok(WARNING_AREA_NAMES.includes('St2312 Oberndorf'));
  assert.ok(WARNING_AREA_NAMES.includes(WEIBERSBRUNN_AREA));
  assert.equal(WARNING_AREA_NAMES[WARNING_AREA_NAMES.length - 1], 'Andere');

  for (const invalid of [undefined, 'kaputt', 42, [], true]) {
    assert.deepEqual(normalizeWarningSettings(invalid), defaults);
  }
});

test('ignoriert clientseitige Bereichs-Overrides und liest Regeln aus der Config', () => {
  const normalized = normalizeWarningSettings({
    areas: {
      'St2312 Oberndorf': { alerts: ['JAM'], weather: true, jams: [2] }
    },
    methods: { sound: false, visual: 'nein', desktop: 0 }
  });

  assert.deepEqual(normalized.areas['St2312 Oberndorf'], defaultAreaFor('St2312 Oberndorf'));
  assert.deepEqual(normalized.areas['Andere'], defaultAreaFor('Andere'));
  assert.deepEqual(normalized.methods, {
    sound: false,
    visual: true,
    popup: true,
    desktop: true
  });
});

test('speichert nur Benachrichtigungs-Methoden im localStorage', () => {
  const writes = [];
  const removed = [];

  withGlobals({
    localStorage: {
      setItem: (...args) => writes.push(args),
      removeItem: key => { removed.push(key); },
      getItem: () => null
    }
  }, () => {
    const saved = saveWarningSettings({
      methods: { sound: false, desktop: false }
    });

    assert.deepEqual(saved.areas['St2312 Oberndorf'], defaultAreaFor('St2312 Oberndorf'));
    assert.deepEqual(saved.methods, {
      sound: false,
      visual: true,
      popup: true,
      desktop: false
    });
    assert.deepEqual(writes, [[WARNING_SETTINGS_STORAGE_KEY, JSON.stringify(saved.methods)]]);

    const defaults = resetWarningSettings();
    assert.deepEqual(removed, [WARNING_SETTINGS_STORAGE_KEY, 'warningSettings']);
    assert.deepEqual(defaults, defaultSettings());
  });
});

test('Reset löscht Legacy-warningSettings, danach wieder Standard-Methoden', () => {
  const storage = new Map([
    ['warningSettings', JSON.stringify({
      methods: { sound: false, visual: false, popup: false, desktop: false }
    })]
  ]);
  const localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  };

  withGlobals({ localStorage }, () => {
    assert.equal(getWarningSettings().methods.desktop, false);
    resetWarningSettings();
    assert.equal(storage.has('warningSettings'), false);
    assert.deepEqual(getWarningSettings().methods, defaultSettings().methods);
  });
});

test('erkennt Wetterwarnungen anhand von Typ und Subtype', () => {
  assert.equal(isWeatherAlert({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }), true);
  assert.equal(isWeatherAlert({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_HEAVY_RAIN' }), true);
  assert.equal(isWeatherAlert({ type: 'HAZARD', subtype: 'hazard_weather_heavy_snow' }), true);
  assert.equal(isWeatherAlert({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_ICE' }), true);
  assert.equal(isWeatherAlert({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT' }), false);
  assert.equal(isWeatherAlert({ type: 'HAZARD', subtype: '' }), false);
  assert.equal(isWeatherAlert({ type: 'HAZARD' }), false);
  assert.equal(isWeatherAlert({ type: 'ACCIDENT', subtype: 'HAZARD_WEATHER_FOG' }), false);
  assert.equal(isWeatherAlert(null), false);
});

test('shouldTriggerNotification prüft die Einstellungen des jeweiligen Bereichs', () => {
  const base = normalizeWarningSettings(null);
  const custom = {
    areas: {
      'St2312 Oberndorf': { alerts: ['ACCIDENT', 'HAZARD'], weather: false, jams: [5], irregularities: [] },
      'Andere': { alerts: ['JAM'], weather: true, jams: [1], irregularities: [] }
    },
    methods: {}
  };

  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', 'St2312 Oberndorf', custom), true);
  assert.equal(shouldTriggerNotification({ type: 'ROAD_CLOSED' }, 'alerts', 'St2312 Oberndorf', custom), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT' }, 'alerts', 'St2312 Oberndorf', custom), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', 'St2312 Oberndorf', custom), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_ICE' }, 'alerts', 'St2312 Oberndorf', custom), false);

  assert.equal(shouldTriggerNotification({ type: 'JAM' }, 'alerts', 'Andere', custom), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', 'Andere', custom), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT' }, 'alerts', 'Andere', custom), false);
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', 'Andere', custom), false);
  assert.equal(shouldTriggerNotification({ type: 'JAM' }, 'alerts', 'Unbekannter Bereich', custom), true);
  assert.equal(shouldTriggerNotification({ type: 'UNKNOWN' }, 'alerts', 'Unbekannter Bereich', custom), false);

  assert.equal(shouldTriggerNotification({ level: 5 }, 'jams', 'St2312 Oberndorf', custom), true);
  assert.equal(shouldTriggerNotification({ level: 4 }, 'jams', 'St2312 Oberndorf', custom), false);
  assert.equal(shouldTriggerNotification({ level: 1 }, 'jams', 'Andere', custom), true);
  assert.equal(shouldTriggerNotification({ level: 5 }, 'jams', 'Bischbrunn', base), true);
  assert.equal(shouldTriggerNotification({ level: 2 }, 'jams', 'Bischbrunn', base), false);

  assert.equal(shouldTriggerNotification({ level: 5 }, 'jams', 'Bischbrunn', base), true);
  assert.equal(shouldTriggerNotification({ level: 1 }, 'jams', 'Bischbrunn', base), false);
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', 'Bischbrunn', base), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', 'Bischbrunn', base), true);
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', 'Andere', base), false);
  assert.equal(shouldTriggerNotification({ type: 'ROAD_CLOSED' }, 'alerts', 'Andere', base), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', 'Andere', base), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', WEIBERSBRUNN_AREA, base), false);
  assert.equal(shouldTriggerNotification(null, 'alerts', 'Andere', custom), false);

  const irregularitySettings = {
    areas: {
      Andere: { alerts: [], weather: false, jams: [], irregularities: ['HUGE'] }
    }
  };
  assert.equal(shouldTriggerNotification({ type: 'HUGE' }, 'irregularities', 'Andere', irregularitySettings), true);
  assert.equal(shouldTriggerNotification({ type: 'SMALL' }, 'irregularities', 'Andere', base), false);
});

test('neue Bereiche wie Weibersbrunn erhalten Standard-Warnparameter und alarmieren', () => {
  const defaults = normalizeWarningSettings(null);

  assert.equal(WARNING_AREA_NAMES.filter(name => name === WEIBERSBRUNN_AREA).length, 1);
  assert.deepEqual(defaults.areas[WEIBERSBRUNN_AREA], defaultAreaFor(WEIBERSBRUNN_AREA));
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', WEIBERSBRUNN_AREA, defaults), true);
  assert.equal(shouldTriggerNotification({ type: 'ROAD_CLOSED' }, 'alerts', WEIBERSBRUNN_AREA, defaults), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', WEIBERSBRUNN_AREA, defaults), false);
  assert.equal(shouldTriggerNotification({ level: 5 }, 'jams', WEIBERSBRUNN_AREA, defaults), true);
  assert.equal(shouldTriggerNotification({ level: 3 }, 'jams', WEIBERSBRUNN_AREA, defaults), false);
});

test('ordnet aktive Meldungen auf der Linie Weibersbrunn dem Bereich zu und alarmiert', () => {
  const weibersbrunn = rawCategories.find(category => category.name === WEIBERSBRUNN_AREA);
  assert.ok(weibersbrunn);
  const weibersbrunnCoords = parseWKT(weibersbrunn.wkt);
  const point = weibersbrunnCoords[Math.floor(weibersbrunnCoords.length / 2)];

  const categories = rawCategories.map(category => ({
    name: category.name,
    coords: parseWKT(category.wkt),
    geometryType: /^LINESTRING/i.test(String(category.wkt || '').trim()) ? 'line' : 'polygon',
    items: { alerts: [], jams: [], irregularities: [] }
  }));

  const alert = { type: 'ACCIDENT', location: { x: point[0], y: point[1] } };
  assert.equal(assignToCategory(alert, 'alerts', categories, parseWKT(bigPolygonWKT)), true);
  const category = categories.find(item => item.items.alerts.includes(alert));
  assert.equal(category?.name, WEIBERSBRUNN_AREA);
  assert.equal(shouldTriggerNotification(alert, 'alerts', category.name, normalizeWarningSettings(null)), true);

  // Aktive Waze-Meldung (Nebelwarnung) ca. 67 m neben der Linie
  categories.forEach(item => { item.items.alerts = []; });
  const activeAlert = {
    type: 'HAZARD',
    subtype: 'HAZARD_WEATHER_FOG',
    location: { x: 9.354138, y: 49.926695 }
  };
  assert.equal(assignToCategory(activeAlert, 'alerts', categories, parseWKT(bigPolygonWKT)), true);
  const activeCategory = categories.find(item => item.items.alerts.includes(activeAlert));
  assert.equal(activeCategory?.name, WEIBERSBRUNN_AREA);
  // Standard für diesen Bereich alarmiert nur bei ACCIDENT (weather=false), nicht bei Nebelwarnung.
  assert.equal(shouldTriggerNotification(activeAlert, 'alerts', activeCategory.name, normalizeWarningSettings(null)), false);
});

test('Formular-Mapping bildet Warnmatrix und Methoden verlustfrei auf Checkboxen ab', () => {
  const form = createFakeForm();
  addMatrixInputs(form);

  const settings = normalizeWarningSettings({
    methods: { sound: false, desktop: false }
  });

  applyWarningSettingsToForm(form, settings);

  assert.equal(findInput(form, 'St2312 Oberndorf', 'alerts', 'ACCIDENT').checked, defaultAreaFor('St2312 Oberndorf').alerts.includes('ACCIDENT'));
  assert.equal(findInput(form, 'St2312 Oberndorf', 'alerts', 'ROAD_CLOSED').checked, defaultAreaFor('St2312 Oberndorf').alerts.includes('ROAD_CLOSED'));
  assert.equal(findInput(form, 'Bischbrunn', 'alerts', 'ACCIDENT').checked, true);
  assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'sound').checked, false);
  assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked, false);
  assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'popup').checked, true);

  assert.equal(findInput(form, 'St2312 Oberndorf', 'alerts', 'ACCIDENT').disabled, false);
  assert.equal(findInput(form, 'St2312 Oberndorf', 'webPush', 'accidents').checked, true);
  assert.equal(findInput(form, 'St2312 Oberndorf', 'webPush', 'accidents').disabled, false);
  assert.equal(findInput(form, 'Bischbrunn', 'webPush', 'jams').checked, true);

  for (const input of form.inputs) input.checked = false;
  const emptyAreas = {};
  for (const areaName of WARNING_AREA_NAMES) {
    emptyAreas[areaName] = {
      alerts: [],
      weather: false,
      jams: [],
      irregularities: [...defaultAreaFor(areaName).irregularities],
      webPush: { accidents: false, hazards: false, reports: false, jams: false }
    };
  }
  assert.deepEqual(readWarningSettingsFromForm(form), {
    areas: emptyAreas,
    methods: { sound: false, visual: false, popup: false, desktop: false }
  });
  assert.deepEqual(normalizeWarningSettings(null).areas['Bischbrunn'], defaultAreaFor('Bischbrunn'));
});

test('erzeugt Warnmatrix-Markup mit allen Bereichen und Auslösern', () => {
  const options = getWarningSettingsOptions();

  assert.deepEqual(options.areas.map(option => option.value), sortedAreaNames());
  assert.equal(options.areas[options.areas.length - 1].label, 'Außerhalb der Bereiche');
  assert.deepEqual(options.alerts.map(option => option.value), ALERT_TYPES);
  assert.equal(options.weather.label, 'Schlechtes Wetter');
  assert.deepEqual(options.jams.map(option => option.value), JAM_LEVELS);
  assert.deepEqual(options.webPush.map(option => option.value), WEB_PUSH_SWITCHES);
  assert.deepEqual(options.webPush.map(option => option.label), ['Unfälle', 'Gefahren', 'Meldungen', 'Stau']);
  assert.deepEqual(options.methods.map(option => option.value), METHODS);

  const markup = buildWarningSettingsMarkup();
  assert.match(markup, /<table class="settings-matrix"/);
  assert.match(markup, /scope="colgroup"/);
  assert.match(markup, /Außerhalb der Bereiche/);
  assert.match(markup, /id="settings-copy-clipboard"/);
  assert.match(markup, /id="settings-export-status"/);
  assert.doesNotMatch(markup, /admin-password|settings-save-server/i);

  const cellCount = [...markup.matchAll(/data-area="/g)].length;
  assert.equal(cellCount, options.areas.length * (options.alerts.length + 1 + options.jams.length + 4));
  assert.match(markup, /data-area="St2312 Oberndorf" data-field="alerts" data-value="ACCIDENT"/);
  assert.match(markup, /data-area="A3 \(F\) AS Altfeld -&gt; Kohlsberg Nord"/);
  assert.match(markup, /data-area="Andere" data-field="jams" data-value="5"/);
  assert.match(markup, /data-area="Bischbrunn" data-field="weather" data-value="weather"/);
  assert.match(markup, /data-field="webPush"/);
  assert.match(markup, />Web Push</);
  assert.match(markup, /data-area="Bischbrunn" data-field="webPush" data-value="accidents"/);
  assert.match(markup, /Web-Push-Schalter|Web Push/);
  assert.match(markup, /GitHub-Änderung vorzubereiten/);
  assert.match(markup, /config\/areas\.json/);
  assert.doesNotMatch(markup, /DEFAULT_WARNING_SETTINGS/);
  assert.doesNotMatch(markup, /nur Lesen/);
});

test('fehlende Web-Push-Schalter in einer Fixture gelten als an', () => {
  const category = rawCategories.find(item => item.name === 'Bischbrunn');
  assert.ok(category);
  const previous = category.notifications.webPush;
  try {
    delete category.notifications.webPush;
    const missingObject = normalizeWarningSettings(null);
    assert.deepEqual(missingObject.areas.Bischbrunn.webPush, {
      accidents: true,
      hazards: true,
      reports: true,
      jams: true
    });

    category.notifications.webPush = { accidents: false };
    const partial = normalizeWarningSettings(null);
    assert.equal(partial.areas.Bischbrunn.webPush.accidents, false);
    assert.equal(partial.areas.Bischbrunn.webPush.hazards, true);
    assert.equal(partial.areas.Bischbrunn.webPush.reports, true);
    assert.equal(partial.areas.Bischbrunn.webPush.jams, true);
  } finally {
    if (previous === undefined) delete category.notifications.webPush;
    else category.notifications.webPush = previous;
  }
});

test('initialisiert den Einstellungsdialog, speichert und setzt zurück', () => {
  const { elements, form, documentListeners, document, storage, localStorage } = createDialogFixture();

  withGlobals({ document, localStorage }, () => {
    const changes = [];
    const ui = initWarningSettingsUI({ onChange: settings => changes.push(settings) });
    const openBtn = elements.get('warning-settings');
    const modal = elements.get('settings-modal');

    assert.ok(ui);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'false');
    assert.match(elements.get('settings-options').innerHTML, /data-area="St2312 Oberndorf"/);

    openBtn.dispatch('click');
    assert.equal(modal.hidden, false);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'true');
    const focusedMethod = form.inputs.find(input => input.name === 'method' && input.focused);
    assert.ok(focusedMethod);

    assert.equal(findInput(form, 'St2312 Oberndorf', 'alerts', 'ACCIDENT').checked, true);
    assert.equal(findInput(form, 'St2312 Oberndorf', 'alerts', 'ROAD_CLOSED').checked, true);
    assert.equal(findInput(form, 'St2312 Oberndorf', 'alerts', 'JAM').checked, true);
    assert.equal(findInput(form, 'St2312 Oberndorf', 'weather', 'weather').checked, false);
    assert.equal(findInput(form, 'St2312 Oberndorf', 'webPush', 'reports').checked, true);
    assert.equal(findInput(form, 'St2312 Oberndorf', 'webPush', 'reports').disabled, false);
    assert.equal(findInput(form, 'Andere', 'alerts', 'ACCIDENT').checked, defaultAreaFor('Andere').alerts.includes('ACCIDENT'));
    assert.equal(findInput(form, 'Andere', 'jams', '1').checked, false);
    assert.equal(findInput(form, WEIBERSBRUNN_AREA, 'alerts', 'ACCIDENT').checked, true);
    assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked, true);

    form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked = false;

    form.dispatch('submit');
    assert.equal(modal.hidden, true);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(openBtn.focused, true);

    const stored = getWarningSettings();
    assert.deepEqual(stored.areas['St2312 Oberndorf'], defaultAreaFor('St2312 Oberndorf'));
    assert.deepEqual(stored.areas['Andere'], defaultAreaFor('Andere'));
    assert.deepEqual(stored.methods, {
      sound: true,
      visual: true,
      popup: true,
      desktop: false
    });
    assert.deepEqual(changes, [stored]);

    assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked, false);

    elements.get('settings-reset').dispatch('click');
    assert.equal(storage.has(WARNING_SETTINGS_STORAGE_KEY), false);
    assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked, true);
    assert.deepEqual(changes[1], defaultSettings());

    documentListeners.get('keydown')[0]({ key: 'Escape' });
    assert.equal(modal.hidden, true);

    openBtn.dispatch('click');
    modal.dispatch('click', { target: modal });
    assert.equal(modal.hidden, true);
    elements.get('settings-close').dispatch('click');
  });
});

test('serialisiert den Matrix-Entwurf als config/areas.json', async () => {
  const settings = normalizeWarningSettings({ methods: { sound: false } });
  const text = serializeWarningSettings(settings);
  const parsed = parseExportedAreasJson(text);
  const loaded = getLoadedAreasConfig();

  assert.equal(parsed.bigPolygonWKT, loaded.bigPolygonWKT);
  assert.equal(parsed.areas.length, loaded.areas.length);
  assert.equal(parsed.methods, undefined);
  assert.deepEqual(exportedArea(parsed, 'Bischbrunn').notifications.alerts, defaultAreaFor('Bischbrunn').alerts);
  assert.deepEqual(exportedArea(parsed, 'Bischbrunn').notifications.webPush, defaultAreaFor('Bischbrunn').webPush);
  assert.deepEqual(exportedArea(parsed, 'Bischbrunn').notifications.irregularities, defaultAreaFor('Bischbrunn').irregularities);
  assert.equal(exportedArea(parsed, 'Bischbrunn').wkt, loaded.areas.find(area => area.name === 'Bischbrunn').wkt);
});

test('kopiert Warnparameter über die Clipboard-API oder den Fallback', async () => {
  let copiedText = null;
  await withGlobalsAsync({
    navigator: {
      clipboard: {
        writeText: async text => { copiedText = text; }
      }
    }
  }, async () => {
    const text = await copyWarningSettingsToClipboard({
      areas: { 'St2312 Oberndorf': { alerts: ['ACCIDENT'], jams: [5] } }
    });
    assert.equal(copiedText, text);
    const parsed = parseExportedAreasJson(text);
    assert.deepEqual(exportedArea(parsed, 'St2312 Oberndorf').notifications.alerts, ['ACCIDENT']);
    assert.deepEqual(exportedArea(parsed, 'St2312 Oberndorf').notifications.jams, [5]);
    assert.deepEqual(exportedArea(parsed, 'Andere').notifications.alerts, defaultAreaFor('Andere').alerts);
  });

  const textarea = {
    value: '',
    style: {},
    selected: false,
    removed: false,
    setAttribute() {},
    select() { this.selected = true; },
    remove() { this.removed = true; }
  };
  const appended = [];
  const fakeDocument = {
    createElement: tag => {
      assert.equal(tag, 'textarea');
      return textarea;
    },
    execCommand: command => command === 'copy',
    body: { appendChild: element => appended.push(element) }
  };

  await withGlobalsAsync({
    navigator: { clipboard: { writeText: async () => { throw new Error('denied'); } } },
    document: fakeDocument
  }, async () => {
    const text = await copyWarningSettingsToClipboard(DEFAULT_WARNING_SETTINGS);
    assert.equal(textarea.value, text);
    assert.equal(textarea.selected, true);
    assert.deepEqual(appended, [textarea]);
    assert.equal(textarea.removed, true);
  });

  await assert.rejects(
    withGlobalsAsync({
      navigator: {},
      document: undefined
    }, () => copyWarningSettingsToClipboard(DEFAULT_WARNING_SETTINGS)),
    error => error.code === 'clipboard_unavailable'
  );
});

test('exportiert die Warnmatrix über den Dialog in die Zwischenablage', async () => {
  const { elements, form, document, localStorage, storage } = createDialogFixture();

  let clipboardText = null;
  let clipboardFails = false;
  const navigator = {
    clipboard: {
      writeText: async text => {
        if (clipboardFails) throw new Error('denied');
        clipboardText = text;
      }
    }
  };

  await withGlobalsAsync({ document, localStorage, navigator }, async () => {
    assert.ok(initWarningSettingsUI());
    const openBtn = elements.get('warning-settings');
    const copyBtn = elements.get('settings-copy-clipboard');
    const status = elements.get('settings-export-status');

    openBtn.dispatch('click');
    findInput(form, 'St2312 Oberndorf', 'weather', 'weather').checked = false;
    findInput(form, 'St2312 Oberndorf', 'alerts', 'ACCIDENT').checked = false;
    findInput(form, 'Andere', 'jams', '1').checked = true;
    form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked = false;

    await copyBtn.dispatch('click');

    assert.equal(copyBtn.disabled, false);
    assert.equal(status.dataset.state, 'success');
    assert.match(status.textContent, /Zwischenablage kopiert/);
    const exported = parseExportedAreasJson(clipboardText);
    const fromForm = readWarningSettingsFromForm(form);
    assert.deepEqual(exportedArea(exported, 'St2312 Oberndorf').notifications.alerts, fromForm.areas['St2312 Oberndorf'].alerts);
    assert.equal(exportedArea(exported, 'St2312 Oberndorf').notifications.weather, fromForm.areas['St2312 Oberndorf'].weather);
    assert.deepEqual(exportedArea(exported, 'Andere').notifications.jams, fromForm.areas['Andere'].jams);
    assert.equal(exported.methods, undefined);
    assert.equal(fromForm.methods.desktop, false);
    assert.equal(storage.has(WARNING_SETTINGS_STORAGE_KEY), false);

    clipboardFails = true;
    await copyBtn.dispatch('click');
    assert.equal(copyBtn.disabled, false);
    assert.equal(status.dataset.state, 'error');
    assert.equal(status.textContent, 'Kopieren in die Zwischenablage ist nicht möglich.');
  });
});

test('index.html bindet Warnparameter-Button und Einstellungsdialog ein', async () => {
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');

  assert.match(html, /id="warning-settings"/);
  assert.match(html, /id="settings-modal"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /id="settings-form"/);
  assert.match(html, /id="settings-options"/);
  assert.match(html, /id="settings-close"/);
  assert.match(html, /id="settings-reset"/);

  assert.deepEqual(DEFAULT_WARNING_SETTINGS.alerts, undefined);
  assert.deepEqual(DEFAULT_WARNING_SETTINGS.areas[WEIBERSBRUNN_AREA], defaultAreaFor(WEIBERSBRUNN_AREA));
  assert.match(html, /config\/areas\.json/);
  assert.match(html, /GitHub-Änderung vorzubereiten/);
  assert.deepEqual(DEFAULT_WARNING_SETTINGS.areas['Andere'].alerts, defaultAreaFor('Andere').alerts);
});

test('bearbeitete Checkbox ändert den Clipboard-JSON und nicht die lokale Alarmauswertung', async () => {
  const form = createFakeForm();
  addMatrixInputs(form);
  applyWarningSettingsToForm(form, getWarningSettings());

  const accidentBox = findInput(form, 'Bischbrunn', 'alerts', 'ACCIDENT');
  const webPushBox = findInput(form, 'Bischbrunn', 'webPush', 'accidents');
  assert.equal(accidentBox.disabled, false);
  assert.equal(accidentBox.checked, true);
  accidentBox.checked = false;
  webPushBox.checked = false;

  const draft = readWarningSettingsFromForm(form);
  assert.equal(draft.areas.Bischbrunn.alerts.includes('ACCIDENT'), false);
  assert.equal(draft.areas.Bischbrunn.webPush.accidents, false);

  const parsed = parseExportedAreasJson(serializeWarningSettings(draft));
  assert.equal(exportedArea(parsed, 'Bischbrunn').notifications.alerts.includes('ACCIDENT'), false);
  assert.equal(exportedArea(parsed, 'Bischbrunn').notifications.webPush.accidents, false);
  assert.deepEqual(
    exportedArea(parsed, 'Bischbrunn').notifications.irregularities,
    defaultAreaFor('Bischbrunn').irregularities
  );

  const live = getWarningSettings();
  assert.equal(live.areas.Bischbrunn.alerts.includes('ACCIDENT'), true);
  assert.equal(live.areas.Bischbrunn.webPush.accidents, true);
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', 'Bischbrunn', live), true);

  const loaded = getLoadedAreasConfig();
  loaded.exportKeep = 'keep-me';
  loaded.areas[0].customFlag = true;
  try {
    const preserved = parseExportedAreasJson(serializeWarningSettings(getWarningSettings()));
    assert.equal(preserved.exportKeep, 'keep-me');
    assert.equal(preserved.areas[0].customFlag, true);
  } finally {
    delete loaded.exportKeep;
    delete loaded.areas[0].customFlag;
  }
});
