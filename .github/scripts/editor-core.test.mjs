import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLOR_PALETTE,
  buildRoadGraph,
  snapToRoad,
  findRoadPath,
  routeAlongRoads,
  dedupePoints,
  nextColor,
  normalizeColor,
  createFeature,
  addVertex,
  moveVertex,
  deleteVertex,
  isValidFeature,
  nearestSegmentToPoint,
  toGeoJSON,
  fromGeoJSON,
  toWKT,
  exportWKT
} from '../../js/editor-core.js';

function makeGraph() {
  const ways = [
    {
      id: 1,
      nodes: [101, 102, 103],
      geometry: [
        { lat: 49.8, lon: 9.5 },
        { lat: 49.8, lon: 9.501 },
        { lat: 49.801, lon: 9.501 }
      ]
    },
    {
      id: 2,
      nodes: [101, 104, 103],
      geometry: [
        { lat: 49.8, lon: 9.5 },
        { lat: 49.799, lon: 9.5005 },
        { lat: 49.801, lon: 9.501 }
      ]
    }
  ];
  return buildRoadGraph(ways);
}

test('buildRoadGraph erzeugt Knoten, Kanten und Segmente', () => {
  const graph = makeGraph();
  assert.equal(graph.nodeCount, 4);
  assert.equal(graph.segmentCount, 4);
  assert.ok(graph.nodes['101']);
  assert.equal(graph.nodes['101'].lng, 9.5);
  assert.equal(graph.adjacency['101'].length, 2);
});

test('snapToRoad rastet bevorzugt auf Straßenknoten ein', () => {
  const graph = makeGraph();
  const snap = snapToRoad({ lat: 49.80001, lng: 9.50101 }, graph, 40);
  assert.ok(snap);
  assert.equal(snap.snappedTo, 'node');
  assert.equal(snap.lat, 49.8);
  assert.equal(snap.lng, 9.501);
  assert.equal(snap.anchorNodeId, '102');
});

test('snapToRoad projiziert auf das nächste Segment und ignoriert ferne Punkte', () => {
  const graph = buildRoadGraph([
    { id: 1, nodes: [1, 2], geometry: [{ lat: 49.8, lon: 9.5 }, { lat: 49.8, lon: 9.502 }] }
  ]);
  const snap = snapToRoad({ lat: 49.8002, lng: 9.501 }, graph, 60);
  assert.ok(snap);
  assert.equal(snap.snappedTo, 'segment');
  assert.ok(Math.abs(snap.lat - 49.8) < 1e-6);
  assert.ok(Math.abs(snap.lng - 9.501) < 1e-6);
  assert.ok(snap.distance > 20 && snap.distance < 25);
  assert.equal(snapToRoad({ lat: 49.82, lng: 9.52 }, graph, 50), null);
  assert.equal(snapToRoad({ lat: 49.8, lng: 9.5 }, null, 50), null);
});

test('findRoadPath wählt den kürzesten Weg und routeAlongRoads folgt den Straßenknoten', () => {
  const graph = makeGraph();
  const path = findRoadPath(graph, '101', '103', 5000);
  assert.deepEqual(path.nodeIds, ['101', '102', '103']);

  const startSnap = { lat: 49.8, lng: 9.5001, anchorNodeId: '101' };
  const endSnap = { lat: 49.801, lng: 9.5009, anchorNodeId: '103' };
  const route = routeAlongRoads(graph, startSnap, endSnap, 5000);
  assert.ok(route.length >= 5);
  assert.deepEqual(route[0], { lat: startSnap.lat, lng: startSnap.lng });
  const nodeB = route.find(point => Math.abs(point.lat - 49.8) < 1e-9 && Math.abs(point.lng - 9.501) < 1e-9);
  assert.ok(nodeB, 'Zwischenknoten 102 muss Teil der Route sein');
  assert.deepEqual(route[route.length - 1], { lat: endSnap.lat, lng: endSnap.lng });
});

test('routeAlongRoads fällt ohne Pfad nicht künstlich auf Umwege zurück', () => {
  const graph = makeGraph();
  assert.equal(routeAlongRoads(graph, { lat: 49.8, lng: 9.5, anchorNodeId: '101' }, { lat: 49.9, lng: 9.6, anchorNodeId: '999' }, 5000), null);
  assert.deepEqual(
    routeAlongRoads(null, { lat: 49.8, lng: 9.5 }, { lat: 49.801, lng: 9.501 }),
    [{ lat: 49.8, lng: 9.5 }, { lat: 49.801, lng: 9.501 }]
  );
});

test('dedupePoints entfernt direkt aufeinanderfolgende Duplikate', () => {
  const points = dedupePoints([
    { lat: 49.8, lng: 9.5 },
    { lat: 49.8, lng: 9.5 },
    { lat: 49.801, lng: 9.501 }
  ], 1);
  assert.equal(points.length, 2);
});

test('nextColor vergibt gut unterscheidbare, möglichst wenig genutzte Farben', () => {
  const features = [];
  const colors = [];
  for (let i = 0; i < 6; i++) {
    const color = nextColor(features);
    colors.push(color);
    features.push(createFeature('line', { color, id: `f-${i}` }));
  }
  assert.equal(new Set(colors).size, 6);
  assert.deepEqual(colors, COLOR_PALETTE.slice(0, 6));
  assert.equal(normalizeColor('#ABCDEF'), '#abcdef');
  assert.equal(normalizeColor('rot', '#123456'), '#123456');
});

test('createFeature, addVertex, moveVertex und deleteVertex pflegen die Geometrie', () => {
  let line = createFeature('line', { id: 'l1', name: 'Testlinie', point: { lat: 49.8, lng: 9.5 } });
  assert.equal(isValidFeature(line), false);
  line = addVertex(line, { lat: 49.801, lng: 9.501 });
  assert.equal(isValidFeature(line), true);
  line = moveVertex(line, 1, { lat: 49.802, lng: 9.502 });
  assert.deepEqual(line.points[1], { lat: 49.802, lng: 9.502 });
  line = deleteVertex(line, 1);
  assert.equal(isValidFeature(line), false);

  let polygon = createFeature('polygon', { id: 'p1', color: '#E6194B' });
  polygon = addVertex(polygon, { lat: 49.8, lng: 9.5 });
  polygon = addVertex(polygon, { lat: 49.801, lng: 9.5 });
  assert.equal(isValidFeature(polygon), false);
  polygon = addVertex(polygon, { lat: 49.801, lng: 9.501 });
  assert.equal(isValidFeature(polygon), true);
  assert.equal(polygon.color, '#e6194b');
});

test('nearestSegmentToPoint findet Einfügeposition auch an der Polygonschlusskante', () => {
  const line = {
    id: 'l',
    type: 'line',
    name: 'L',
    color: '#000000',
    points: [
      { lat: 49.8, lng: 9.5 },
      { lat: 49.8, lng: 9.501 },
      { lat: 49.801, lng: 9.501 }
    ]
  };
  const lineNearest = nearestSegmentToPoint(line, { lat: 49.8005, lng: 9.501 });
  assert.equal(lineNearest.segmentIndex, 1);
  assert.equal(lineNearest.insertIndex, 2);

  const polygon = {
    id: 'p',
    type: 'polygon',
    name: 'P',
    color: '#000000',
    points: [
      { lat: 49.8, lng: 9.5 },
      { lat: 49.8, lng: 9.501 },
      { lat: 49.801, lng: 9.501 },
      { lat: 49.801, lng: 9.5 }
    ]
  };
  const polygonNearest = nearestSegmentToPoint(polygon, { lat: 49.8005, lng: 9.5 });
  assert.equal(polygonNearest.segmentIndex, 3);
  assert.equal(polygonNearest.insertIndex, 4);
});

test('GeoJSON- und WKT-Exporte sind konsistent und importierbar', () => {
  const line = {
    id: 'l1',
    type: 'line',
    name: 'Linie A',
    color: '#e6194b',
    points: [{ lat: 49.8, lng: 9.5 }, { lat: 49.801, lng: 9.501 }]
  };
  const polygon = {
    id: 'p1',
    type: 'polygon',
    name: 'Polygon B',
    color: '#3cb44b',
    points: [
      { lat: 49.8, lng: 9.5 },
      { lat: 49.8, lng: 9.501 },
      { lat: 49.801, lng: 9.501 }
    ]
  };

  const geoJson = toGeoJSON([line, polygon]);
  assert.equal(geoJson.type, 'FeatureCollection');
  assert.equal(geoJson.features[0].geometry.type, 'LineString');
  assert.equal(geoJson.features[1].geometry.type, 'Polygon');
  assert.equal(geoJson.features[1].geometry.coordinates[0].length, 4);

  const imported = fromGeoJSON(geoJson);
  assert.equal(imported.length, 2);
  assert.equal(imported[0].name, 'Linie A');
  assert.equal(imported[1].type, 'polygon');
  assert.equal(imported[1].points.length, 3);

  assert.equal(toWKT(line), 'LINESTRING (9.5 49.8, 9.501 49.801)');
  assert.match(toWKT(polygon), /^POLYGON \(\(9\.5 49\.8, .*9\.5 49\.8\)\)$/);
  assert.match(exportWKT([line, polygon]), /# Linie A\nLINESTRING/);
});
