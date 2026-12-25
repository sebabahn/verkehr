import assert from 'node:assert/strict';
import test from 'node:test';

test('Abschnittslinien sind standardmäßig ausgeblendet und lassen sich ein- und ausblenden', async () => {
  const addedLayers = [];
  const removedLayers = [];
  const createdElements = [];
  let domReadyHandler;

  function createElement(tagName) {
    const listeners = new Map();
    const element = {
      tagName: tagName.toUpperCase(),
      id: '',
      style: {},
      children: [],
      parentNode: null,
      checked: false,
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
    setView() {
      return map;
    },
    addLayer(layer) {
      addedLayers.push(layer);
      return map;
    },
    removeLayer(layer) {
      removedLayers.push(layer);
      return map;
    },
    hasLayer(layer) {
      return addedLayers.includes(layer) && !removedLayers.includes(layer);
    }
  };

  const L = {
    map() {
      return map;
    },
    tileLayer() {
      return { addTo() { return this; } };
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

  const previous = new Map();
  for (const [name, value] of Object.entries({
    document: documentMock,
    window: {},
    L
  })) {
    previous.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }

  try {
    await import('../../js/map.js?test=section-lines');
    assert.equal(typeof domReadyHandler, 'function');

    domReadyHandler();

    const sectionLinesGroup = globalThis.window.sectionLinesGroup;
    assert.ok(sectionLinesGroup);
    assert.ok(sectionLinesGroup.layers.length > 0);
    assert.equal(map.hasLayer(sectionLinesGroup), false);

    const checkbox = createdElements.find(element => element.id === 'toggle-section-lines');
    assert.ok(checkbox);
    assert.equal(checkbox.checked, false);

    checkbox.checked = true;
    checkbox.dispatch('change');
    assert.equal(map.hasLayer(sectionLinesGroup), true);

    checkbox.checked = false;
    checkbox.dispatch('change');
    assert.equal(removedLayers.includes(sectionLinesGroup), true);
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
