import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  DEFAULT_WARNING_SETTINGS,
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
import { shouldTriggerNotification } from '../../js/ui.js';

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
  const add = (name, value) => {
    const input = { name, value, checked: false };
    inputs.push(input);
    return input;
  };

  return {
    inputs,
    add,
    querySelectorAll(selector) {
      const match = /^input\[name="([^"]+)"\](:checked)?$/.exec(selector);
      if (!match) throw new Error(`Unerwarteter Selektor: ${selector}`);
      const [, name, checkedOnly] = match;
      return inputs.filter(input => input.name === name && (!checkedOnly || input.checked));
    },
    querySelector(selector) {
      if (selector === 'input') return inputs[0] ?? null;
      const match = /^input\[name="([^"]+)"\]$/.exec(selector);
      if (!match) throw new Error(`Unerwarteter Selektor: ${selector}`);
      return inputs.find(input => input.name === match[1]) ?? null;
    }
  };
}

test('normalisiert Warnparameter und füllt ungültige Werte mit Defaults', () => {
  const defaults = normalizeWarningSettings(null);

  assert.deepEqual(defaults, {
    alerts: ['ACCIDENT', 'ROAD_CLOSED'],
    weather: false,
    jams: [3, 4, 5],
    methods: { sound: true, visual: true, popup: true, desktop: true }
  });

  for (const invalid of [undefined, 'kaputt', 42, [], true]) {
    assert.deepEqual(normalizeWarningSettings(invalid), defaults);
  }
});

test('filtert unbekannte und doppelte Werte, behält aber leere Listen', () => {
  const normalized = normalizeWarningSettings({
    alerts: ['JAM', 'UNKNOWN', 'ACCIDENT', 'JAM', 7],
    weather: 'ja',
    jams: [3, '5', 9, 3],
    methods: { sound: false, visual: 'nein', desktop: 0 }
  });

  assert.deepEqual(normalized, {
    alerts: ['JAM', 'ACCIDENT'],
    weather: false,
    jams: [3],
    methods: { sound: false, visual: true, popup: true, desktop: true }
  });

  const empty = normalizeWarningSettings({ alerts: [], jams: [] });
  assert.deepEqual(empty.alerts, []);
  assert.deepEqual(empty.jams, []);
});

test('liest Warnparameter fehlertolerant aus localStorage', () => {
  assert.deepEqual(getWarningSettings(), normalizeWarningSettings(null));

  withGlobals({
    localStorage: { getItem: () => { throw new Error('storage blocked'); } }
  }, () => assert.deepEqual(getWarningSettings(), normalizeWarningSettings(null)));

  withGlobals({
    localStorage: { getItem: () => '{kein json' }
  }, () => assert.deepEqual(getWarningSettings(), normalizeWarningSettings(null)));

  withGlobals({
    localStorage: { getItem: () => JSON.stringify({ alerts: ['ACCIDENT', 'FALSCH'], jams: [1, 9], weather: true }) }
  }, () => {
    assert.deepEqual(getWarningSettings(), {
      alerts: ['ACCIDENT'],
      weather: true,
      jams: [1],
      methods: { sound: true, visual: true, popup: true, desktop: true }
    });
  });
});

test('speichert normalisierte Warnparameter und setzt sie zurück', () => {
  const writes = [];
  let removed = null;

  withGlobals({
    localStorage: {
      setItem: (...args) => writes.push(args),
      removeItem: key => { removed = key; }
    }
  }, () => {
    const saved = saveWarningSettings({
      alerts: ['JAM', 'NOPE'],
      weather: true,
      jams: [2, 9],
      methods: { sound: false }
    });

    assert.deepEqual(saved, {
      alerts: ['JAM'],
      weather: true,
      jams: [2],
      methods: { sound: false, visual: true, popup: true, desktop: true }
    });
    assert.deepEqual(writes, [[WARNING_SETTINGS_STORAGE_KEY, JSON.stringify(saved)]]);

    const defaults = resetWarningSettings();
    assert.equal(removed, WARNING_SETTINGS_STORAGE_KEY);
    assert.deepEqual(defaults, normalizeWarningSettings(null));
  });

  withGlobals({
    localStorage: {
      setItem: () => { throw new Error('write blocked'); },
      removeItem: () => { throw new Error('remove blocked'); }
    }
  }, () => {
    assert.deepEqual(saveWarningSettings({ alerts: ['ACCIDENT'] }).alerts, ['ACCIDENT']);
    assert.deepEqual(resetWarningSettings(), normalizeWarningSettings(null));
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

test('shouldTriggerNotification nutzt Alert-Typen, Wetter-Schalter und Stau-Level', () => {
  const settings = normalizeWarningSettings({
    alerts: ['ACCIDENT', 'HAZARD'],
    weather: false,
    jams: [5]
  });

  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', settings), true);
  assert.equal(shouldTriggerNotification({ type: 'ROAD_CLOSED' }, 'alerts', settings), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT' }, 'alerts', settings), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', settings), false);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_ICE' }, 'alerts', settings), false);

  const weatherSettings = normalizeWarningSettings({ alerts: [], weather: true, jams: [] });
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG' }, 'alerts', weatherSettings), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_ICE' }, 'alerts', weatherSettings), true);
  assert.equal(shouldTriggerNotification({ type: 'HAZARD', subtype: 'HAZARD_ON_ROAD_OBJECT' }, 'alerts', weatherSettings), false);
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts', weatherSettings), false);

  assert.equal(shouldTriggerNotification({ level: 5 }, 'jams', settings), true);
  assert.equal(shouldTriggerNotification({ level: 4 }, 'jams', settings), false);
  assert.equal(shouldTriggerNotification({ level: 4 }, 'jams', weatherSettings), false);

  assert.equal(shouldTriggerNotification({ level: 1 }, 'jams'), false);
  assert.equal(shouldTriggerNotification({ level: 5 }, 'jams'), true);
  assert.equal(shouldTriggerNotification({ type: 'ACCIDENT' }, 'alerts'), true);
  assert.equal(shouldTriggerNotification(null, 'alerts', settings), false);
  assert.equal(shouldTriggerNotification({ type: 'HUGE' }, 'irregularities', { irregularities: ['HUGE'] }), true);
  assert.equal(shouldTriggerNotification({ type: 'SMALL' }, 'irregularities', settings), false);
});

test('Formular-Mapping bildet Einstellungen verlustfrei auf Checkboxen ab', () => {
  const form = createFakeForm();

  for (const type of ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD']) {
    form.add('alert', type);
  }
  form.add('weather', 'weather');
  for (const level of ['1', '2', '3', '4', '5']) {
    form.add('jam', level);
  }
  for (const method of ['sound', 'visual', 'popup', 'desktop']) {
    form.add('method', method);
  }

  const settings = normalizeWarningSettings({
    alerts: ['ACCIDENT', 'JAM'],
    weather: true,
    jams: [3, 5],
    methods: { sound: false, desktop: false }
  });

  applyWarningSettingsToForm(form, settings);

  assert.deepEqual(
    form.inputs.filter(input => input.checked).map(input => `${input.name}:${input.value}`),
    ['alert:ACCIDENT', 'alert:JAM', 'weather:weather', 'jam:3', 'jam:5', 'method:visual', 'method:popup']
  );

  assert.deepEqual(readWarningSettingsFromForm(form), settings);

  for (const input of form.inputs) input.checked = false;
  assert.deepEqual(readWarningSettingsFromForm(form), {
    alerts: [],
    weather: false,
    jams: [],
    methods: { sound: false, visual: false, popup: false, desktop: false }
  });
});

test('erzeugt Options-Markup für alle Warnparameter', () => {
  const options = getWarningSettingsOptions();

  assert.deepEqual(options.alerts.map(option => option.value), ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD']);
  assert.equal(options.weather.label, 'Schlechtes Wetter');
  assert.deepEqual(options.jams.map(option => option.value), [1, 2, 3, 4, 5]);
  assert.deepEqual(options.methods.map(option => option.value), ['sound', 'visual', 'popup', 'desktop']);

  const markup = buildWarningSettingsMarkup();
  for (const name of ['alert', 'weather', 'jam', 'method']) {
    assert.match(markup, new RegExp(`name="${name}"`));
  }
  assert.match(markup, /value="ACCIDENT"/);
  assert.match(markup, /value="weather"/);
  assert.match(markup, /value="5"/);
  assert.match(markup, /value="desktop"/);
  assert.match(markup, /id="settings-copy-clipboard"/);
  assert.match(markup, /id="settings-export-status"/);
  assert.doesNotMatch(markup, /admin-password|settings-save-server/i);
});

function createFakeElement(id) {
  const attributes = new Map();
  const listeners = new Map();

  const element = {
    id,
    hidden: id === 'settings-modal',
    innerHTML: '',
    children: [],
    focused: false,
    textContent: id === 'settings-copy-clipboard' ? '📋 In Zwischenablage kopieren' : '',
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

test('initialisiert den Einstellungsdialog, speichert und setzt zurück', () => {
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
  for (const type of ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD']) {
    form.add('alert', type);
  }
  form.add('weather', 'weather');
  for (const level of ['1', '2', '3', '4', '5']) {
    form.add('jam', level);
  }
  for (const method of ['sound', 'visual', 'popup', 'desktop']) {
    form.add('method', method);
  }
  for (const input of form.inputs) {
    input.focused = false;
    input.focus = () => { input.focused = true; };
  }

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

  withGlobals({ document, localStorage }, () => {
    const changes = [];
    const ui = initWarningSettingsUI({ onChange: settings => changes.push(settings) });
    const openBtn = elements.get('warning-settings');
    const modal = elements.get('settings-modal');

    assert.ok(ui);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'false');
    assert.match(elements.get('settings-options').innerHTML, /value="ACCIDENT"/);

    openBtn.dispatch('click');
    assert.equal(modal.hidden, false);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'true');
    assert.equal(form.inputs[0].focused, true);

    const checked = () => form.inputs.filter(input => input.checked).map(input => `${input.name}:${input.value}`);
    assert.deepEqual(checked(), [
      'alert:ACCIDENT',
      'alert:ROAD_CLOSED',
      'jam:3',
      'jam:4',
      'jam:5',
      'method:sound',
      'method:visual',
      'method:popup',
      'method:desktop'
    ]);

    form.inputs.find(input => input.name === 'weather').checked = true;
    form.inputs.find(input => input.name === 'jam' && input.value === '5').checked = false;
    form.inputs.find(input => input.name === 'jam' && input.value === '4').checked = true;
    form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked = false;

    form.dispatch('submit');
    assert.equal(modal.hidden, true);
    assert.equal(openBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(openBtn.focused, true);

    const stored = getWarningSettings();
    assert.deepEqual(stored, {
      alerts: ['ACCIDENT', 'ROAD_CLOSED'],
      weather: true,
      jams: [3, 4],
      methods: { sound: true, visual: true, popup: true, desktop: false }
    });
    assert.deepEqual(changes, [stored]);

    openBtn.dispatch('click');
    assert.equal(form.inputs.find(input => input.name === 'weather').checked, true);
    assert.equal(form.inputs.find(input => input.name === 'jam' && input.value === '4').checked, true);
    assert.equal(form.inputs.find(input => input.name === 'method' && input.value === 'desktop').checked, false);

    elements.get('settings-reset').dispatch('click');
    assert.equal(storage.has(WARNING_SETTINGS_STORAGE_KEY), false);
    assert.equal(form.inputs.find(input => input.name === 'weather').checked, false);
    assert.equal(changes[1].weather, false);
    assert.deepEqual(changes[1].jams, [3, 4, 5]);

    documentListeners.get('keydown')[0]({ key: 'Escape' });
    assert.equal(modal.hidden, true);

    openBtn.dispatch('click');
    modal.dispatch('click', { target: modal });
    assert.equal(modal.hidden, true);
    elements.get('settings-close').dispatch('click');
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

  assert.deepEqual(DEFAULT_WARNING_SETTINGS.alerts, ['ACCIDENT', 'ROAD_CLOSED']);
  assert.deepEqual(DEFAULT_WARNING_SETTINGS.jams, [3, 4, 5]);
});

function evaluateExportedBlock(block) {
  const source = `${block.replace('export const DEFAULT_WARNING_SETTINGS', 'const DEFAULT_WARNING_SETTINGS')}\nJSON.stringify(DEFAULT_WARNING_SETTINGS);`;
  return JSON.parse(runInNewContext(source, {}));
}

test('serialisiert Warnparameter als DEFAULT_WARNING_SETTINGS-Codeblock für js/settings.js', () => {
  const block = serializeWarningSettings({
    alerts: ['JAM', 'UNBEKANNT'],
    weather: true,
    jams: [9, 3],
    methods: { sound: false }
  });

  assert.match(block, /^export const DEFAULT_WARNING_SETTINGS = Object\.freeze\(\{$/m);
  assert.match(block, /^  alerts: Object\.freeze\(\['JAM'\]\),$/m);
  assert.match(block, /^  weather: true,$/m);
  assert.match(block, /^  jams: Object\.freeze\(\[3\]\),$/m);
  assert.match(block, /^  methods: Object\.freeze\(\{$/m);
  assert.match(block, /^    sound: false,$/m);
  assert.match(block, /^\}\);$/m);
  assert.deepEqual(evaluateExportedBlock(block), {
    alerts: ['JAM'],
    weather: true,
    jams: [3],
    methods: { sound: false, visual: true, popup: true, desktop: true }
  });
  assert.deepEqual(evaluateExportedBlock(serializeWarningSettings(DEFAULT_WARNING_SETTINGS)), normalizeWarningSettings(null));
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
    const text = await copyWarningSettingsToClipboard({ alerts: ['ACCIDENT'], jams: [5] });
    assert.equal(copiedText, text);
    assert.match(text, /^export const DEFAULT_WARNING_SETTINGS = Object\.freeze\(\{$/m);
    assert.deepEqual(evaluateExportedBlock(text).alerts, ['ACCIDENT']);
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

test('exportiert Warnparameter über den Dialog in die Zwischenablage', async () => {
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
  for (const type of ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD']) {
    form.add('alert', type);
  }
  form.add('weather', 'weather');
  for (const level of ['1', '2', '3', '4', '5']) {
    form.add('jam', level);
  }
  for (const method of ['sound', 'visual', 'popup', 'desktop']) {
    form.add('method', method);
  }
  for (const input of form.inputs) {
    input.focus = () => { input.focused = true; };
  }

  const documentListeners = new Map();
  const fakeDocument = {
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

  await withGlobalsAsync({ document: fakeDocument, localStorage, navigator }, async () => {
    assert.ok(initWarningSettingsUI());
    const openBtn = elements.get('warning-settings');
    const copyBtn = elements.get('settings-copy-clipboard');
    const status = elements.get('settings-export-status');

    openBtn.dispatch('click');
    form.inputs.find(input => input.name === 'weather').checked = true;
    form.inputs.find(input => input.name === 'jam' && input.value === '4').checked = true;

    await copyBtn.dispatch('click');

    assert.equal(copyBtn.disabled, false);
    assert.equal(status.dataset.state, 'success');
    assert.equal(status.textContent, 'DEFAULT_WARNING_SETTINGS in die Zwischenablage kopiert.');
    assert.match(clipboardText, /^export const DEFAULT_WARNING_SETTINGS = Object\.freeze\(\{$/m);
    const exported = evaluateExportedBlock(clipboardText);
    assert.deepEqual(exported, {
      alerts: ['ACCIDENT', 'ROAD_CLOSED'],
      weather: true,
      jams: [3, 4, 5],
      methods: { sound: true, visual: true, popup: true, desktop: true }
    });
    assert.equal(storage.has(WARNING_SETTINGS_STORAGE_KEY), false);

    clipboardFails = true;
    await copyBtn.dispatch('click');
    assert.equal(copyBtn.disabled, false);
    assert.equal(status.dataset.state, 'error');
    assert.equal(status.textContent, 'Kopieren in die Zwischenablage ist nicht möglich.');
  });
});
