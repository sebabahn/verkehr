// test/geometry.test.js - Tests for geometry.js input validation

import assert from 'node:assert/strict';

import {
  parseWKT,
  isPointInPolygonTurf,
  isLineInPolygonTurf
} from '../js/geometry.js';

// Mock Turf.js since we only need the validation logic
global.turf = {
  point: (coords) => ({ type: 'Point', coordinates: coords }),
  lineString: (coords) => ({ type: 'LineString', coordinates: coords }),
  polygon: (coords) => ({ type: 'Polygon', coordinates: coords }),
  booleanPointInPolygon: () => true,
  booleanIntersects: () => true,
  booleanContains: () => true
};

console.log('=== Testing parseWKT ===');

// Valid WKT
let wktValid = 'POLYGON((13.5 48.2,13.6 48.2,13.6 48.3,13.5 48.3,13.5 48.2))';
let result = parseWKT(wktValid);
assert.ok(result.length === 5, 'Valid WKT should parse 5 points');
console.log('✓ Valid WKT parses correctly');

// Invalid WKT - out of range (one invalid point, one valid)
let wktOutOfRange = 'POLYGON((200 48.2,13.6 48.2,13.6 48.3,13.5 48.3,13.5 48.2))';
result = parseWKT(wktOutOfRange);
assert.ok(result.length === 4, 'WKT with out-of-range coord should skip invalid point');
console.log('✓ Out-of-range coordinates are skipped');

// Invalid WKT - NaN (one invalid point, one valid)
let wktNaN = 'POLYGON((NaN 48.2,13.6 48.2))';
result = parseWKT(wktNaN);
assert.ok(result.length === 1, 'WKT with NaN should skip invalid point, keep valid');
console.log('✓ NaN coordinates are skipped');

// Invalid WKT - Infinity (one invalid point, one valid)
let wktInfinity = 'POLYGON((Infinity 48.2,13.6 48.2))';
result = parseWKT(wktInfinity);
assert.ok(result.length === 1, 'WKT with Infinity should skip invalid point, keep valid');
console.log('✓ Infinity coordinates are skipped');

// Empty/invalid input
assert.ok(parseWKT('').length === 0, 'Empty string returns empty array');
assert.ok(parseWKT(null).length === 0, 'null returns empty array');
assert.ok(parseWKT(123).length === 0, 'number returns empty array');
console.log('✓ Invalid inputs return empty array');

// All points invalid
let wktAllInvalid = 'POLYGON((NaN 48.2,Infinity 48.2,200 48.2))';
result = parseWKT(wktAllInvalid);
assert.ok(result.length === 0, 'WKT with all invalid points returns empty array');
console.log('✓ All-invalid WKT returns empty array');

console.log('\n=== Testing isPointInPolygonTurf ===');

// Valid point and polygon
let validPoint = [48.2, 13.5]; // [lat, lng]
let validPolygon = [
  [13.5, 48.2],
  [13.6, 48.2],
  [13.6, 48.3],
  [13.5, 48.3]
];
assert.ok(isPointInPolygonTurf(validPoint, validPolygon) === true, 'Valid point in valid polygon');
console.log('✓ Valid point and polygon');

// Invalid point - out of range
let invalidPointOutOfRange = [100, 13.5];
assert.ok(isPointInPolygonTurf(invalidPointOutOfRange, validPolygon) === false, 'Out-of-range point returns false');
console.log('✓ Out-of-range point returns false');

// Invalid point - NaN
let invalidPointNaN = [NaN, 13.5];
assert.ok(isPointInPolygonTurf(invalidPointNaN, validPolygon) === false, 'NaN point returns false');
console.log('✓ NaN point returns false');

// Invalid point - Infinity
let invalidPointInfinity = [Infinity, 13.5];
assert.ok(isPointInPolygonTurf(invalidPointInfinity, validPolygon) === false, 'Infinity point returns false');
console.log('✓ Infinity point returns false');

// Invalid polygon - too few points
let invalidPolygonFewPoints = [[13.5, 48.2], [13.6, 48.2]];
assert.ok(isPointInPolygonTurf(validPoint, invalidPolygonFewPoints) === false, 'Polygon with <3 points returns false');
console.log('✓ Polygon with <3 points returns false');

// Invalid polygon - duplicate points (only 2 unique)
let invalidPolygonDuplicates = [
  [13.5, 48.2],
  [13.5, 48.2],
  [13.5, 48.2]
];
assert.ok(isPointInPolygonTurf(validPoint, invalidPolygonDuplicates) === false, 'Polygon with <3 unique points returns false');
console.log('✓ Polygon with <3 unique points returns false');

// Invalid polygon - out of range
let invalidPolygonOutOfRange = [
  [200, 48.2],
  [13.6, 48.2],
  [13.6, 48.3],
  [13.5, 48.3]
];
assert.ok(isPointInPolygonTurf(validPoint, invalidPolygonOutOfRange) === false, 'Polygon with out-of-range point returns false');
console.log('✓ Polygon with out-of-range point returns false');

// Invalid inputs
assert.ok(isPointInPolygonTurf(null, validPolygon) === false, 'null point returns false');
assert.ok(isPointInPolygonTurf([1], validPolygon) === false, 'wrong point length returns false');
assert.ok(isPointInPolygonTurf(validPoint, null) === false, 'null polygon returns false');
assert.ok(isPointInPolygonTurf(validPoint, []) === false, 'empty polygon returns false');
console.log('✓ Invalid inputs return false');

console.log('\n=== Testing isLineInPolygonTurf ===');

// Valid line and polygon
let validLine = [{x: 13.5, y: 48.2}, {x: 13.6, y: 48.2}];
assert.ok(isLineInPolygonTurf(validLine, validPolygon) === true, 'Valid line in valid polygon');
console.log('✓ Valid line and polygon');

for (const index of [0, 1, 3]) {
  const sparsePolygon = [...validPolygon];
  delete sparsePolygon[index];
  assert.equal(isPointInPolygonTurf(validPoint, sparsePolygon), false, 'Sparse polygon rejects point');
  assert.equal(isLineInPolygonTurf(validLine, sparsePolygon), false, 'Sparse polygon rejects line');
}

const lateThirdPoint = [[13.5, 48.2], [13.6, 48.2], [13.5, 48.2], [13.6, 48.3]];
const twoUniquePoints = lateThirdPoint.slice(0, 3);
const invalidLastPoint = [...validPolygon, [NaN, 48.2]];
for (const predicate of [
  polygon => isPointInPolygonTurf(validPoint, polygon),
  polygon => isLineInPolygonTurf(validLine, polygon)
]) {
  assert.equal(predicate(lateThirdPoint), true, 'Third distinct point may occur late');
  assert.equal(predicate(twoUniquePoints), false, 'Two distinct points are insufficient');
  assert.equal(predicate(invalidLastPoint), false, 'Invalid points after three distinct points are rejected');
}

let coordinateReads = 0;
const longPolygon = Array.from({ length: 128 }, (_, i) => {
  const coord = [i, 48.2];
  Object.defineProperty(coord, 0, { get() { coordinateReads++; return i; } });
  return coord;
});
assert.equal(isPointInPolygonTurf(validPoint, longPolygon), true);
assert.ok(coordinateReads < 20 * longPolygon.length, 'Distinct-point validation scales linearly');

// Invalid line - wrong format
assert.ok(isLineInPolygonTurf(null, validPolygon) === false, 'null line returns false');
assert.ok(isLineInPolygonTurf([], validPolygon) === false, 'empty line returns false');
assert.ok(isLineInPolygonTurf([{x: 13.5, y: 48.2}], validPolygon) === false, 'single point line returns false');
console.log('✓ Invalid line formats return false');

// Invalid line point - out of range
let invalidLineOutOfRange = [{x: 200, y: 48.2}, {x: 13.6, y: 48.2}];
assert.ok(isLineInPolygonTurf(invalidLineOutOfRange, validPolygon) === false, 'Line with out-of-range point returns false');
console.log('✓ Line with out-of-range point returns false');

// Invalid line point - NaN
let invalidLineNaN = [{x: NaN, y: 48.2}, {x: 13.6, y: 48.2}];
assert.ok(isLineInPolygonTurf(invalidLineNaN, validPolygon) === false, 'Line with NaN point returns false');
console.log('✓ Line with NaN point returns false');

// Invalid line point - Infinity
let invalidLineInfinity = [{x: Infinity, y: 48.2}, {x: 13.6, y: 48.2}];
assert.ok(isLineInPolygonTurf(invalidLineInfinity, validPolygon) === false, 'Line with Infinity point returns false');
console.log('✓ Line with Infinity point returns false');

for (const invalidVertex of [{x: NaN, y: 48.2}, {x: 200, y: 48.2}, undefined]) {
  const line = [validLine[0], invalidVertex, validLine[1]];
  assert.equal(isLineInPolygonTurf(line, validPolygon), false, 'Invalid middle vertex rejects whole line');
}
const sparseLine = [validLine[0], , validLine[1]];
assert.equal(isLineInPolygonTurf(sparseLine, validPolygon), false, 'Sparse line rejects whole line');

// Invalid line - identical points
let invalidLineIdentical = [{x: 13.5, y: 48.2}, {x: 13.5, y: 48.2}];
assert.ok(isLineInPolygonTurf(invalidLineIdentical, validPolygon) === false, 'Line with identical points returns false');
console.log('✓ Line with identical points returns false');

// Invalid polygon for line test
assert.ok(isLineInPolygonTurf(validLine, null) === false, 'null polygon returns false');
assert.ok(isLineInPolygonTurf(validLine, []) === false, 'empty polygon returns false');
assert.ok(isLineInPolygonTurf(validLine, invalidPolygonFewPoints) === false, 'Polygon with <3 points returns false');
console.log('✓ Invalid polygon returns false');

console.log('\n=== All tests completed ===');
