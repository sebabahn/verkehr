import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { rawCategories, bigPolygonWKT } from '../../js/data.js';

const config = JSON.parse(
  await readFile(new URL('../../config/areas.json', import.meta.url), 'utf8')
);

test('config/areas.json enthält 19 Bereiche und bigPolygonWKT', () => {
  assert.equal(config.areas.length, 19);
  assert.equal(config.bigPolygonWKT, bigPolygonWKT);
  assert.deepEqual(
    config.areas.map(area => area.name).sort(),
    rawCategories.map(area => area.name).sort()
  );
});

test('jeder Bereich hat notifications mit Arrays', () => {
  for (const area of config.areas) {
    assert.ok(area.notifications);
    assert.ok(Array.isArray(area.notifications.alerts));
    assert.ok(Array.isArray(area.notifications.jams));
    assert.ok(Array.isArray(area.notifications.irregularities));
  }
});

test('jeder Bereich hat notifications.webPush mit vier Boolean-Schaltern', () => {
  const keys = ['accidents', 'hazards', 'reports', 'jams'];
  assert.equal(config.areas.length, 19);
  for (const area of config.areas) {
    assert.equal(typeof area.notifications.webPush, 'object');
    assert.equal(Array.isArray(area.notifications.webPush), false);
    for (const key of keys) {
      assert.equal(typeof area.notifications.webPush[key], 'boolean', `${area.name}.${key}`);
    }
  }
});