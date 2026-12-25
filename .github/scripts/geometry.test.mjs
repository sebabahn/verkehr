import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseWKT,
  isPointInPolygonTurf,
  isLineInPolygonTurf,
  isPointNearLineTurf,
  isLineNearLineTurf
} from '../../js/geometry.js';
const square = [[0, 0], [2, 0], [2, 2], [0, 2]];

test('ordnet Punkte innerhalb und außerhalb eines Polygons zu', () => {
  assert.equal(isPointInPolygonTurf([1, 1], square), true);
  assert.equal(isPointInPolygonTurf([3, 3], square), false);
});

test('erkennt Linien, die ein Polygon schneiden', () => {
  assert.equal(isLineInPolygonTurf([{ x: -1, y: 1 }, { x: 3, y: 1 }], square), true);
  assert.equal(isLineInPolygonTurf([{ x: 3, y: 3 }, { x: 4, y: 4 }], square), false);
});


test('parseWKT unterstützt POLYGON und LINESTRING', () => {
  const polygon = parseWKT('POLYGON((9.5 49.8,9.501 49.8,9.501 49.801,9.5 49.8))');
  assert.deepEqual(polygon, [[9.5, 49.8], [9.501, 49.8], [9.501, 49.801], [9.5, 49.8]]);

  const line = parseWKT('LINESTRING(9.5 49.8,9.501 49.801,9.502 49.803)');
  assert.deepEqual(line, [[9.5, 49.8], [9.501, 49.801], [9.502, 49.803]]);
});

test('ordnet Punkte und Linien auch linearen Kategorien zu', () => {
  const section = parseWKT('LINESTRING(9.5 49.8,9.51 49.8)');
  // Punkt liegt ca. 20 m nördlich der Linie
  assert.equal(isPointNearLineTurf([49.80018, 9.505], section), true);
  // Punkt liegt ca. 110 m entfernt
  assert.equal(isPointNearLineTurf([49.801, 9.505], section), false);

  const jamOnLine = [{ x: 9.502, y: 49.8002 }, { x: 9.504, y: 49.8002 }];
  const jamFarAway = [{ x: 9.502, y: 49.81 }, { x: 9.504, y: 49.81 }];
  assert.equal(isLineNearLineTurf(jamOnLine, section), true);
  assert.equal(isLineNearLineTurf(jamFarAway, section), false);
});
