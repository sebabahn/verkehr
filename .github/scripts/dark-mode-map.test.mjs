import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const areasConfig = JSON.parse(
  await readFile(new URL('../../config/areas.json', import.meta.url), 'utf8')
);

test('Dark Mode nutzt schlüsselfreie OSM-Kacheln und dunkelt sie per CSS-Filter ab', async () => {
  const tileLayers = [];
  let domReadyHandler;

  function createElement(tagName) {
    return {
      tagName: tagName.toUpperCase(),
      id: '',
      style: {},
      children: [],
      parentNode: null,
      classList: { add() {}, remove() {}, contains: () => false },
      appendChild(child) {
        child.parentNode = this;
        this.children.push(child);
        return child;
      },
      addEventListener() {}
    };
  }

  const parent = createElement('div');
  const container = createElement('div');
  container.id = 'map-container';
  parent.appendChild(container);

  const documentMock = {
    documentElement: { classList: { contains: () => false } },
    addEventListener(type, handler) {
      if (type === 'DOMContentLoaded') domReadyHandler = handler;
    },
    getElementById(id) {
      return id === 'map-container' ? container : null;
    },
    createElement
  };

  const map = {
    setView() { return map; },
    addLayer() { return map; },
    removeLayer() { return map; },
    hasLayer() { return false; }
  };

  const L = {
    map() { return map; },
    tileLayer(url, options) {
      const layer = {
        url,
        options,
        addTo(targetMap) {
          targetMap.addLayer(layer);
          return layer;
        }
      };
      tileLayers.push(layer);
      return layer;
    },
    layerGroup() {
      const group = {
        addLayer() { return group; },
        addTo(targetMap) {
          targetMap.addLayer(group);
          return group;
        }
      };
      return group;
    },
    polyline() {
      return { bindTooltip() { return this; } };
    },
    icon(options) { return options; }
  };

  const fetchMock = async () => ({
    ok: true,
    json: async () => areasConfig
  });

  const previous = new Map();
  for (const [name, value] of Object.entries({
    document: documentMock,
    window: {},
    L,
    fetch: fetchMock
  })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }

  try {
    await import('../../js/map.js?test=dark-mode-map');
    assert.equal(typeof domReadyHandler, 'function');
    await domReadyHandler();
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        delete globalThis[name];
      }
    }
  }

  assert.ok(tileLayers.length >= 2, 'Light- und Dark-Layer müssen erstellt werden');
  for (const layer of tileLayers) {
    assert.equal(layer.url, 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png');
    assert.doesNotMatch(layer.url, /cartocdn|basemaps|apikey/i);
  }

  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');
  assert.match(
    css,
    /html\.dark\s+\.leaflet-tile\s*\{[^}]*filter:\s*invert\([^)]*\)\s+hue-rotate\([^)]*\)/s,
    'Dark Mode muss die Kacheln per CSS-Filter abdunkeln'
  );
});
