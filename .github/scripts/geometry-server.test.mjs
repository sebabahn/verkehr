import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  parseWKT,
  matchPointToLine,
  isPointInPolygonTurf,
  isLineInPolygonTurf,
  lineCoverageInPolygon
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

test('PHP parseWKT überspringt dieselben ungültigen Tokens wie js/geometry.js', () => {
  const wkts = [
    'POLYGON((NaN 48.2,13.6 48.2,13.6 48.3,13.5 48.2))',
    'POLYGON((Infinity 48.2,13.6 48.2,13.6 48.3,13.5 48.2))',
    'POLYGON((13.6abc 48.2,13.6 48.2,13.6 48.3,13.5 48.2))',
    'LINESTRING(9.5abc 49.8,9.51 49.8)',
    'POLYGON((NaN 48.2,Infinity 48.2,200 48.2))'
  ];
  const phpResults = runPhpGeometry(wkts.map(wkt => ({ kind: 'parseWKT', wkt })));
  wkts.forEach((wkt, index) => {
    assert.deepEqual(phpResults[index], parseWKT(wkt), wkt);
  });
  assert.equal(phpResults[0].some(coord => coord[0] === 0), false);
  assert.equal(phpResults[3].length, 1);
});

test('nicht exakt geschlossene Ringe mit Abstand <= 1e-8 sind in PHP und JS ungültig', () => {
  const nearlyClosed = [
    [9.5, 49.8],
    [9.501, 49.8],
    [9.501, 49.801],
    [9.5, 49.801],
    [9.5 + 5e-9, 49.8]
  ];
  const openRing = [
    [9.5, 49.8],
    [9.501, 49.8],
    [9.501, 49.801],
    [9.5, 49.801]
  ];
  const exactRing = [...openRing, [9.5, 49.8]];
  const point = [49.8005, 9.5005];
  const line = [{ x: 9.499, y: 49.8005 }, { x: 9.502, y: 49.8005 }];

  assert.equal(Math.abs(nearlyClosed[0][0] - nearlyClosed[4][0]) <= 1e-8, true);
  assert.notEqual(nearlyClosed[0][0], nearlyClosed[4][0]);

  const cases = [
    { kind: 'isPointInPolygon', point, coords: nearlyClosed },
    { kind: 'isLineInPolygon', line, coords: nearlyClosed },
    { kind: 'lineCoverageInPolygon', line, coords: nearlyClosed },
    { kind: 'isPointInPolygon', point, coords: openRing },
    { kind: 'isLineInPolygon', line, coords: openRing },
    { kind: 'lineCoverageInPolygon', line, coords: openRing },
    { kind: 'isPointInPolygon', point, coords: exactRing },
    { kind: 'isLineInPolygon', line, coords: exactRing },
    { kind: 'lineCoverageInPolygon', line, coords: exactRing }
  ];
  const phpResults = runPhpGeometry(cases);
  const jsResults = [
    isPointInPolygonTurf(point, nearlyClosed),
    isLineInPolygonTurf(line, nearlyClosed),
    lineCoverageInPolygon(line, nearlyClosed),
    isPointInPolygonTurf(point, openRing),
    isLineInPolygonTurf(line, openRing),
    lineCoverageInPolygon(line, openRing),
    isPointInPolygonTurf(point, exactRing),
    isLineInPolygonTurf(line, exactRing),
    lineCoverageInPolygon(line, exactRing)
  ];

  assert.deepEqual(jsResults.slice(0, 3), [false, false, 0]);
  assert.equal(jsResults[3], true);
  assert.equal(jsResults[4], true);
  assert.ok(jsResults[5] > 0);
  assert.deepEqual(phpResults, jsResults);
});