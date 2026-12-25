import assert from 'node:assert/strict';
import test from 'node:test';
import { isPointInPolygonTurf, isLineInPolygonTurf } from '../../js/geometry.js';
const square = [[0, 0], [2, 0], [2, 2], [0, 2]];

test('ordnet Punkte innerhalb und außerhalb eines Polygons zu', () => {
  assert.equal(isPointInPolygonTurf([1, 1], square), true);
  assert.equal(isPointInPolygonTurf([3, 3], square), false);
});

test('erkennt Linien, die ein Polygon schneiden', () => {
  assert.equal(isLineInPolygonTurf([{ x: -1, y: 1 }, { x: 3, y: 1 }], square), true);
  assert.equal(isLineInPolygonTurf([{ x: 3, y: 3 }, { x: 4, y: 4 }], square), false);
});
