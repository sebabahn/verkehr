import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  parseWKT,
  matchPointToLine,
  isPointInPolygonTurf
} from '../../js/geometry.js';

const phpRunner = fileURLToPath(new URL('./php-geometry-compare.php', import.meta.url));

function runPhpGeometry(cases) {
  return JSON.parse(execFileSync('php', [phpRunner], {
    input: JSON.stringify(cases),
    encoding: 'utf8'
  }));
}

test('PHP-Geometrie liefert dieselben Ergebnisse wie js/geometry.js', () => {
  const lineWkt = 'LINESTRING(9.5 49.8,9.51 49.8)';
  const polygonWkt =
    'POLYGON((9.5 49.8,9.501 49.8,9.501 49.801,9.5 49.801,9.5 49.8))';
  const boundaryPoints = [
    [49.801, 9.5005],
    [49.8005, 9.501],
    [49.8, 9.5005],
    [49.8005, 9.5],
    [49.8, 9.5],
    [49.8005, 9.5005],
    [49.802, 9.502]
  ];
  const cases = [
    { kind: 'parseWKT', wkt: lineWkt },
    { kind: 'parseWKT', wkt: polygonWkt },
    { kind: 'matchPointToLine', point: [49.80018, 9.505], wkt: lineWkt }
  ];
  for (const point of boundaryPoints) {
    cases.push({ kind: 'isPointInPolygon', point, wkt: polygonWkt });
  }

  const phpResults = runPhpGeometry(cases);
  const polygonCoords = parseWKT(polygonWkt);
  const jsResults = [
    parseWKT(lineWkt),
    polygonCoords,
    matchPointToLine([49.80018, 9.505], parseWKT(lineWkt)),
    ...boundaryPoints.map((point) => isPointInPolygonTurf(point, polygonCoords))
  ];

  assert.deepEqual(phpResults[0], jsResults[0]);
  assert.deepEqual(phpResults[1], jsResults[1]);
  assert.ok(phpResults[2] && jsResults[2]);
  assert.ok(Math.abs(phpResults[2].distance - jsResults[2].distance) < 0.5);
  for (let i = 3; i < jsResults.length; i++) {
    assert.equal(phpResults[i], jsResults[i], `Punkt ${boundaryPoints[i - 3]}`);
  }
});