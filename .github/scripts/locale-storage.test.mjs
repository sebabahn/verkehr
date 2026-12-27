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

test('theme initializes and toggles, and lets storage failures propagate', async () => {
  const source = await readFile(new URL('../../js/theme.js', import.meta.url), 'utf8');

  const load = (readyState, failure, writes) => {
    const classes = new Set();
    const handlers = new Map();
    const button = {
      textContent: '',
      addEventListener: (name, callback) => handlers.set(name, callback)
    };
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
      configurable: true,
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

    const run = () => {
      runInNewContext(source.replace('export function initTheme', 'function initTheme'), context);
      if (readyState === 'loading' && handlers.get('DOMContentLoaded')) {
        handlers.get('DOMContentLoaded')();
      }
    };

    return { context, button, classes, handlers, writes, run };
  };

  for (const readyState of ['loading', 'interactive']) {
    // A working store: dark wins over prefers-color-scheme and the toggle round-trips.
    {
      const writes = [];
      const { button, classes, handlers, run } = load(readyState, 'none', writes);
      assert.doesNotThrow(run, `${readyState}: init`);
      assert.deepEqual([...classes], ['dark'], `${readyState}: initial class`);
      assert.equal(button.textContent, '☀️ Light Mode');
      assert.equal(handlers.has('click'), true);

      handlers.get('click')();
      assert.deepEqual([...classes], ['light'], `${readyState}: toggled class`);
      assert.equal(button.textContent, '🌙 Dark Mode');
      assert.deepEqual(writes, [['theme', 'dark'], ['theme', 'light']]);
    }

    // js/theme.js touches localStorage unguarded, so the error surfaces to the caller
    // and the theme is only applied as far as the failing call allowed.
    for (const failure of ['read', 'write', 'access']) {
      const writes = [];
      const { button, classes, handlers, run } = load(readyState, failure, writes);

      assert.throws(run, `${readyState}: ${failure}`);
      assert.equal(button.textContent, failure === 'write' ? '☀️ Light Mode' : '');
      assert.deepEqual([...classes], failure === 'write' ? ['dark'] : [], `${readyState}: ${failure} class`);
      assert.deepEqual(writes, []);
    }
  }
});
