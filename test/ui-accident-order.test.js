// test/ui-accident-order.test.js - Verify accidents appear before other alerts in UI
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

// Load the UI module after setting up globals
const dom = new JSDOM(`<!DOCTYPE html><html><body><div id='categories-container'></div></body></html>`);
global.window = dom.window;
global.document = dom.window.document;

import { renderUI } from '../js/ui.js';

// Mock category with mixed alerts
const mockCategory = {
  name: 'TestKateg',
  items: {
    alerts: [
      { type: 'ACCIDENT', street: 'A', city: 'C' },
      { type: 'JAM', street: 'B', city: 'D' }
    ],
    jams: [],
    irregularities: []
  }
};

// Run renderUI on single category array
renderUI([mockCategory]);

const container = document.getElementById('categories-container');
assert.ok(container, 'Container exists');
// First details should be accidents section (class includes accident-section)
const firstDetail = container.querySelector('.category-section details');
assert.ok(firstDetail, 'First detail element found');
console.log('Rendered HTML:', container.innerHTML);
const summary = firstDetail.querySelector('summary');
assert.ok(summary && summary.textContent.includes('Unfälle'), "Accidents rendered first");
console.log('✅ Accident ordering test passed');
