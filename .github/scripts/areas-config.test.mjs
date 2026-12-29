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