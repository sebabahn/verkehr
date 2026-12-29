import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const areasConfig = JSON.parse(
  await readFile(new URL('../../config/areas.json', import.meta.url), 'utf8')
);

test('Abschnittslinien sind standardmäßig ausgeblendet und lassen sich über die Navigations-Schaltfläche ein- und ausblenden', async () => {
  const createdElements = [];
  const activeLayers = new Set();
  const buttonListeners = new Map();
  const buttonClasses = new Set();
  const buttonAttributes = new Map([['aria-pressed', 'false']]);
  let domReadyHandler;

  function createElement(tagName) {
    const listeners = new Map();
    const element = {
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
      addEventListener(type, handler) {
        listeners.set(type, handler);
      },
      dispatch(type) {
        listeners.get(type)?.({ target: this });
      }
    };
    createdElements.push(element);
    return element;
  }

  const parent = createElement('div');
  const container = createElement('div');
  container.id = 'map-container';
  parent.appendChild(container);

  const sectionLinesButton = {
    id: 'toggle-section-lines',
    classList: {
      toggle(className, force) {
        const active = force === undefined ? !buttonClasses.has(className) : Boolean(force);
        if (active) {
          buttonClasses.add(className);
        } else {
          buttonClasses.delete(className);
        }
        return active;
      },
      add(className) {
        buttonClasses.add(className);
      },
      remove(className) {
        buttonClasses.delete(className);
      },
      contains(className) {
        return buttonClasses.has(className);
      }
    },
    setAttribute(name, value) {
      buttonAttributes.set(name, String(value));
    },
    getAttribute(name) {
      return buttonAttributes.get(name) ?? null;
    },
    addEventListener(type, handler) {
      buttonListeners.set(type, handler);
    },
    click() {
      buttonListeners.get('click')?.({ target: sectionLinesButton });
    }
  };

  const documentMock = {
    documentElement: { classList: { contains: () => false } },
    addEventListener(type, handler) {
      if (type === 'DOMContentLoaded') domReadyHandler = handler;
    },
    getElementById(id) {
      if (id === 'map-container') return container;
      if (id === 'toggle-section-lines') return sectionLinesButton;
      return null;
    },
    createElement
  };

  const map = {
    setView() {
      return map;
    },
    addLayer(layer) {
      activeLayers.add(layer);
      return map;
    },
    removeLayer(layer) {
      activeLayers.delete(layer);
      return map;
    },
    hasLayer(layer) {
      return activeLayers.has(layer);
    }
  };

  const L = {
    map() {
      return map;
    },
    tileLayer() {
      return { addTo(targetMap) { targetMap.addLayer(this); return this; } };
    },
    layerGroup() {
      const group = {
        layers: [],
        addLayer(layer) {
          this.layers.push(layer);
          return group;
        },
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
    icon(options) {
      return options;
    }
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
    await import('../../js/map.js?test=section-lines');
    assert.equal(typeof domReadyHandler, 'function');

    await domReadyHandler();

    const sectionLinesGroup = globalThis.window.sectionLinesGroup;
    assert.ok(sectionLinesGroup);
    assert.ok(sectionLinesGroup.layers.length > 0);
    assert.equal(map.hasLayer(sectionLinesGroup), false);
    assert.equal(createdElements.some(element => element.tagName === 'INPUT'), false);
    assert.equal(sectionLinesButton.classList.contains('active'), false);
    assert.equal(sectionLinesButton.getAttribute('aria-pressed'), 'false');

    sectionLinesButton.click();
    assert.equal(map.hasLayer(sectionLinesGroup), true);
    assert.equal(sectionLinesButton.classList.contains('active'), true);
    assert.equal(sectionLinesButton.getAttribute('aria-pressed'), 'true');

    sectionLinesButton.click();
    assert.equal(map.hasLayer(sectionLinesGroup), false);
    assert.equal(sectionLinesButton.classList.contains('active'), false);
    assert.equal(sectionLinesButton.getAttribute('aria-pressed'), 'false');
  } finally {
    for (const [name, descriptor] of previous) {
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        delete globalThis[name];
      }
    }
  }
});
