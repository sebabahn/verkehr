// Tests for priority helpers
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRIORITY_MIN,
  PRIORITY_DEFAULT,
  normalizePriority,
  sortCategoriesByPriority,
  sortFeaturesByPriority,
  serializeRawCategories,
  buildBaseFeaturesFromCategories
} from '../../js/editor-core.js';

test('normalizePriority clamps and rounds', () => {
  assert.equal(normalizePriority(undefined), PRIORITY_DEFAULT);
  assert.equal(normalizePriority(null), PRIORITY_DEFAULT);
  assert.equal(normalizePriority('5'), 5);
  assert.equal(normalizePriority(2.7), 3);
  assert.equal(normalizePriority(-10), PRIORITY_MIN);
});

test('sortCategoriesByPriority respects priority and keeps "Andere" last', () => {
  const categories = [
    { name: 'A', priority: 5 },
    { name: 'B', priority: 2 },
    { name: 'Andere', wkt: '', notifications: {} }
  ];
  const sorted = sortCategoriesByPriority(categories);
  assert.equal(sorted[0].name, 'B');
  assert.equal(sorted[1].name, 'A');
  assert.equal(sorted[2].name, 'Andere');
});

test('sortFeaturesByPriority orders by priority then original index', () => {
  const features = [
    { id: 'f1', name: 'X', type: 'line', points: [], priority: 3 },
    { id: 'f2', name: 'Y', type: 'line', points: [], priority: 1 },
    { id: 'f3', name: 'Z', type: 'line', points: [], priority: 1 }
  ];
  const sorted = sortFeaturesByPriority(features);
  assert.equal(sorted[0].id, 'f2'); // same priority as f3 but earlier index
  assert.equal(sorted[1].id, 'f3');
  assert.equal(sorted[2].id, 'f1');
});

test('serializeRawCategories includes priority', () => {
  const features = [
    { id: 'a', name: 'CatA', type: 'line', points: [{ lat: 0, lng: 0 }, { lat: 1, lng: 1 }], priority: 4 },
    { id: 'b', name: 'Andere', type: 'line', points: [{ lat: 2, lng: 2 }, { lat: 3, lng: 3 }], priority: 2 }
  ];
  const codeStr = serializeRawCategories(features, []);
  const raw = new Function(codeStr.replace(/^export const rawCategories = /, 'return '))();
  // find entry for CatA
  const catA = raw.find(c => c.name === 'CatA');
  assert.ok(catA);
  assert.equal(catA.priority, 4);
});