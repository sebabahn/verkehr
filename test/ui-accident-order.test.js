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
const accidentDetail = container.querySelector('details[data-section="Unfälle"]');
const otherReport = container.querySelector('.category-reports .report-item');
assert.ok(accidentDetail, 'Unfall-Abschnitt gefunden');
assert.ok(otherReport, 'weitere Meldung gefunden');
console.log('Rendered HTML:', container.innerHTML);
const summary = accidentDetail.querySelector('summary');
assert.ok(summary && summary.textContent.includes('Unfälle'), "Accidents section exists");
assert.ok(
  accidentDetail.compareDocumentPosition(otherReport) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
  'Accidents rendered before other alerts'
);
assert.doesNotMatch(container.textContent, /Meldungen \(/, 'keine Zwischenüberschrift Meldungen');
console.log('✅ Accident ordering test passed');
