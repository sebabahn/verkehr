import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDateTime, getLocale, setLocale } from '../../js/locale.js';

test('verwendet gültige Overrides und fällt bei ungültigen Werten auf die Browser-Locale zurück', t => {
  let stored;
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => {
    for (const [name, descriptor] of [['localStorage', originalStorage], ['navigator', originalNavigator]]) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => stored,
      setItem: (key, value) => { stored = value; }
    }
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { language: 'fr-FR' }
  });

  setLocale('en-us');
  assert.equal(getLocale(), 'en-US');
  setLocale('en_US');
  assert.equal(getLocale(), 'fr-FR');
  assert.equal(formatDateTime(0), new Date(0).toLocaleString('fr-FR', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }));
  stored = '';
  assert.equal(getLocale(), 'fr-FR');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  assert.equal(getLocale(), 'de-DE');
  delete globalThis.navigator;
  assert.equal(getLocale(), 'de-DE');
  assert.equal(formatDateTime(0), new Date(0).toLocaleString('de-DE', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }));
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => { throw new Error('unavailable'); }
  });
  assert.equal(getLocale(), 'de-DE');
});
