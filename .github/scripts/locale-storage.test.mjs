import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { getLocale, setLocale } from '../../js/locale.js';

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

test('invalid stored locales fall back to the browser locale and default', () => {
  withGlobals({
    localStorage: { getItem: () => 'not_a_locale' },
    navigator: { language: 'en-us' }
  }, () => assert.equal(getLocale(), 'en-US'));

  withGlobals({
    localStorage: { getItem: () => 'not_a_locale' },
    navigator: { language: 'also_not_a_locale' }
  }, () => assert.equal(getLocale(), 'de-DE'));
});

test('locale storage failures fall back safely', () => {
  withGlobals({
    localStorage: { getItem: () => { throw new Error('storage blocked'); } },
    navigator: { language: 'fr-fr' }
  }, () => assert.equal(getLocale(), 'fr-FR'));
});

test('setLocale canonicalizes valid locales and ignores invalid ones', () => {
  const writes = [];
  withGlobals({
    localStorage: { setItem: (...args) => writes.push(args) }
  }, () => {
    setLocale('en-us');
    setLocale('not_a_locale');
  });

  assert.deepEqual(writes, [['userLocale', 'en-US']]);
});

test('application keeps synchronous static imports for startup', async () => {
  const appSource = await readFile(new URL('../../js/app.js', import.meta.url), 'utf8');

  assert.equal(appSource.trim(), "import './map.js';\nimport './theme.js';\nimport './main.js';");
});

test('theme initializes and toggles when storage reads, writes or access fail', async () => {
  const source = await readFile(new URL('../../js/theme.js', import.meta.url), 'utf8');

  for (const readyState of ['loading', 'interactive']) {
    for (const failure of ['read', 'write', 'access', 'none']) {
      const classes = new Set();
      const handlers = new Map();
      const button = {
        textContent: '',
        addEventListener: (name, callback) => handlers.set(name, callback)
      };
      const writes = [];
      const context = {
        console: { log() {}, warn() {} },
        document: {
          readyState,
          documentElement: {
            classList: {
              remove: (...names) => names.forEach(name => classes.delete(name)),
              add: name => classes.add(name)
            }
          },
          getElementById: () => button,
          addEventListener: (name, callback) => handlers.set(name, callback)
        },
        window: { matchMedia: () => ({ matches: true }) }
      };
      Object.defineProperty(context, 'localStorage', {
        get() {
          if (failure === 'access') throw new Error('storage blocked');
          return {
            getItem() {
              if (failure === 'read') throw new Error('read blocked');
              return null;
            },
            setItem(...args) {
              if (failure === 'write') throw new Error('write blocked');
              writes.push(args);
            }
          };
        }
      });

      runInNewContext(source.replace('export function initTheme', 'function initTheme'), context);
      if (readyState === 'loading') handlers.get('DOMContentLoaded')();

      assert.deepEqual([...classes], ['dark'], `${readyState}: ${failure}`);
      assert.equal(button.textContent, '☀️ Light Mode');
      handlers.get('click')();
      assert.deepEqual([...classes], ['light'], `${readyState}: ${failure}`);
      assert.equal(button.textContent, '🌙 Dark Mode');
      context.window.switchTheme('dark');
      assert.deepEqual([...classes], ['dark']);
      if (failure === 'none' || failure === 'read') {
        assert.deepEqual(writes, [['theme', 'dark'], ['theme', 'light'], ['theme', 'dark']]);
      }
    }
  }
});
