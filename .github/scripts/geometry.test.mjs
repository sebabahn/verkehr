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

// ---------------------------------------------------------------------------
// Eingabe-Validierung (aus dem ehemaligen test/-Ordner übernommen)
// ---------------------------------------------------------------------------

test('parseWKT überspringt ungültige Koordinatenpaare', () => {
  // Außerhalb des gültigen Bereichs: eine ungültige Koordinate wird übersprungen.
  assert.equal(parseWKT('POLYGON((200 48.2,13.6 48.2,13.6 48.3,13.5 48.3,13.5 48.2))').length, 4);
  // NaN und Infinity werden jeweils übersprungen, gültige Punkte bleiben erhalten.
  assert.equal(parseWKT('POLYGON((NaN 48.2,13.6 48.2))').length, 1);
  assert.equal(parseWKT('POLYGON((Infinity 48.2,13.6 48.2))').length, 1);
});

test('parseWKT liefert bei leeren oder ungültigen Eingaben ein leeres Array', () => {
  assert.deepEqual(parseWKT(''), []);
  assert.deepEqual(parseWKT(null), []);
  assert.deepEqual(parseWKT(123), []);
  assert.deepEqual(parseWKT('POLYGON((NaN 48.2,Infinity 48.2,200 48.2))'), []);
});

test('isPointInPolygonTurf lehnt Punkte mit ungültigen Koordinaten ab', () => {
  const polygon = [[13.5, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3]];
  // coords sind [lat, lng]; 100 als latitude liegt außerhalb des gültigen Bereichs.
  assert.equal(isPointInPolygonTurf([100, 13.5], polygon), false);
  assert.equal(isPointInPolygonTurf([NaN, 13.5], polygon), false);
  assert.equal(isPointInPolygonTurf([Infinity, 13.5], polygon), false);
  assert.equal(isPointInPolygonTurf(null, polygon), false);
  assert.equal(isPointInPolygonTurf([1], polygon), false);
});

test('isPointInPolygonTurf und isLineInPolygonTurf verlangen ein Polygon mit mindestens drei eindeutigen, gültigen Punkten', () => {
  const point = [48.2, 13.5]; // [lat, lng]
  const line = [{ x: 13.5, y: 48.2 }, { x: 13.6, y: 48.2 }];

  const fewPoints = [[13.5, 48.2], [13.6, 48.2]];
  const duplicates = [[13.5, 48.2], [13.5, 48.2], [13.5, 48.2]];
  const outOfRange = [[200, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3]];

  assert.equal(isPointInPolygonTurf(point, fewPoints), false);
  assert.equal(isPointInPolygonTurf(point, duplicates), false);
  assert.equal(isPointInPolygonTurf(point, outOfRange), false);
  assert.equal(isLineInPolygonTurf(line, fewPoints), false);
  assert.equal(isLineInPolygonTurf(line, duplicates), false);
  assert.equal(isLineInPolygonTurf(line, outOfRange), false);
});

test('isPointInPolygonTurf und isLineInPolygonTurf akzeptieren gültige Punkt-/Linien-Kombinationen', () => {
  const point = [48.2, 13.5]; // [lat, lng]
  const polygon = [[13.5, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3]];
  const line = [{ x: 13.5, y: 48.2 }, { x: 13.6, y: 48.2 }];

  assert.equal(isPointInPolygonTurf(point, polygon), true);
  assert.equal(isLineInPolygonTurf(line, polygon), true);
});

test('dünn besetzte Polygone werden von der Punkt- und Linienprüfung abgelehnt', () => {
  const point = [48.2, 13.5];
  const line = [{ x: 13.5, y: 48.2 }, { x: 13.6, y: 48.2 }];
  const validPolygon = [[13.5, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3]];

  for (const index of [0, 1, 3]) {
    const sparsePolygon = [...validPolygon];
    delete sparsePolygon[index];
    assert.equal(isPointInPolygonTurf(point, sparsePolygon), false, ' Polygon mit Lücke bei Index ' + index);
    assert.equal(isLineInPolygonTurf(line, sparsePolygon), false, ' Linie gegen Polygon mit Lücke bei Index ' + index);
  }
});

test('isPointInPolygonTurf und isLineInPolygonTurf erkennen ein drittes eindeutiges Punkt auch später im Ring', () => {
  const point = [48.2, 13.5];
  const line = [{ x: 13.5, y: 48.2 }, { x: 13.6, y: 48.2 }];
  const lateThirdPoint = [[13.5, 48.2], [13.6, 48.2], [13.5, 48.2], [13.6, 48.3]];
  const twoUniquePoints = lateThirdPoint.slice(0, 3);
  const invalidLastPoint = [[13.5, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3], [NaN, 48.2]];

  for (const predicate of [
    polygon => isPointInPolygonTurf(point, polygon),
    polygon => isLineInPolygonTurf(line, polygon)
  ]) {
    assert.equal(predicate(lateThirdPoint), true, 'ein drittes eindeutiges Punkt darf später auftreten');
    assert.equal(predicate(twoUniquePoints), false, 'zwei eindeutige Punkte reichen nicht aus');
    assert.equal(predicate(invalidLastPoint), false, 'ungültige Punkte nach drei eindeutigen Punkten werden abgelehnt');
  }
});

test('isLineInPolygonTurf lehnt Linien mit ungültigen oder identischen Punkten ab', () => {
  const validPolygon = [[13.5, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3]];

  assert.equal(isLineInPolygonTurf(null, validPolygon), false);
  assert.equal(isLineInPolygonTurf([], validPolygon), false);
  assert.equal(isLineInPolygonTurf([{ x: 13.5, y: 48.2 }], validPolygon), false);
  assert.equal(isLineInPolygonTurf([{ x: 200, y: 48.2 }, { x: 13.6, y: 48.2 }], validPolygon), false);
  assert.equal(isLineInPolygonTurf([{ x: NaN, y: 48.2 }, { x: 13.6, y: 48.2 }], validPolygon), false);
  assert.equal(isLineInPolygonTurf([{ x: Infinity, y: 48.2 }, { x: 13.6, y: 48.2 }], validPolygon), false);
  assert.equal(isLineInPolygonTurf([{ x: 13.5, y: 48.2 }, { x: 13.5, y: 48.2 }], validPolygon), false);
});

test('isLineInPolygonTurf akzeptiert keine dünn besetzte Linie', () => {
  const validPolygon = [[13.5, 48.2], [13.6, 48.2], [13.6, 48.3], [13.5, 48.3]];
  const sparseLine = [{ x: 13.5, y: 48.2 }, , { x: 13.6, y: 48.2 }];
  assert.equal(isLineInPolygonTurf(sparseLine, validPolygon), false);
});

test('isPointInPolygonTurf prüft eindeutige Punkte in linearer Zeit zur Polygonlänge', () => {
  const point = [48.2, 13.5];
  let coordinateReads = 0;
  const longPolygon = Array.from({ length: 128 }, (_, i) => {
    const coord = [i, 48.2];
    Object.defineProperty(coord, 0, { get() { coordinateReads++; return i; } });
    return coord;
  });
  assert.equal(isPointInPolygonTurf(point, longPolygon), true);
  assert.ok(coordinateReads < 20 * longPolygon.length, 'die Prüfung auf eindeutige Punkte skaliert linear');
});
