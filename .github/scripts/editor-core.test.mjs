import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseWKT } from '../../js/geometry.js';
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
  exportWKT,
  serializeAreasConfig,
  DEFAULT_NOTIFICATIONS,
  buildBaseFeaturesFromCategories,
  normalizeFeatureNameKey,
  sortFeaturesAlphabetically,
  getDuplicateFeatureIds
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


test('serializeAreasConfig erzeugt config/areas.json mit übernommenen Warnregeln', () => {
  const existing = [
    {
      name: 'Bestand A',
      wkt: 'POLYGON((9.5 49.8,9.501 49.8,9.501 49.801,9.5 49.8))',
      notifications: {
        alerts: ['ACCIDENT', 'ROAD_CLOSED'],
        jams: [5],
        irregularities: ['HUGE'],
        weather: true,
        webPush: {
          accidents: true,
          hazards: false,
          reports: true,
          jams: true
        }
      }
    },
    {
      name: 'Andere',
      wkt: 'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))',
      notifications: { alerts: [], jams: [], irregularities: [], weather: false }
    }
  ];
  const features = [
    {
      id: 'bestand-1',
      type: 'polygon',
      name: 'Umbenannter Abschnitt "A"',
      color: '#e6194b',
      points: [
        { lat: 49.8, lng: 9.5 },
        { lat: 49.8, lng: 9.501 },
        { lat: 49.801, lng: 9.501 }
      ]
    },
    {
      id: 'line-1',
      type: 'line',
      name: 'Neue Straßenlinie',
      color: '#3cb44b',
      points: [{ lat: 49.8, lng: 9.5 }, { lat: 49.801, lng: 9.501 }]
    }
  ];

  const json = serializeAreasConfig(
    features,
    existing,
    'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))'
  );
  assert.doesNotMatch(json, /export const rawCategories/);
  const config = JSON.parse(json);
  assert.equal(config.bigPolygonWKT, 'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))');
  assert.equal(config.areas.length, 3);
  assert.equal(config.areas[0].name, 'Umbenannter Abschnitt "A"');
  assert.match(config.areas[0].wkt, /^POLYGON\(\(/);
  assert.deepEqual(config.areas[0].notifications, existing[0].notifications);
  assert.equal(config.areas[0].notifications.webPush.hazards, false);
  assert.equal(config.areas[1].name, 'Neue Straßenlinie');
  assert.match(config.areas[1].wkt, /^LINESTRING\(/);
  assert.deepEqual(config.areas[1].notifications, {
    alerts: [...DEFAULT_NOTIFICATIONS.alerts],
    jams: [...DEFAULT_NOTIFICATIONS.jams],
    irregularities: [...DEFAULT_NOTIFICATIONS.irregularities],
    webPush: { ...DEFAULT_NOTIFICATIONS.webPush }
  });
  assert.equal(config.areas[2].name, 'Andere');
  assert.deepEqual(config.areas[2].notifications, {
    alerts: [],
    jams: [],
    irregularities: [],
    weather: false
  });
});


test('Bestandsdaten aus rawCategories laden Linien und Polygone', () => {
  const categories = [
    {
      name: 'A3 Testlinie',
      wkt: 'LINESTRING(9.5 49.8,9.501 49.801,9.502 49.802)',
      notifications: { alerts: ['ACCIDENT'], jams: [5], irregularities: ['HUGE'] }
    },
    {
      name: 'Testpolygon',
      wkt: 'POLYGON((9.5 49.8,9.501 49.8,9.501 49.801,9.5 49.8))',
      notifications: { alerts: ['ACCIDENT'], jams: [5], irregularities: ['HUGE'] }
    },
    {
      name: 'Andere',
      wkt: 'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))',
      notifications: { alerts: [], jams: [], irregularities: [] }
    }
  ];
  const features = buildBaseFeaturesFromCategories(categories, parseWKT);
  assert.equal(features.length, 2);
  assert.equal(features[0].type, 'line');
  assert.equal(features[0].id, 'bestand-1');
  assert.equal(features[0].name, 'A3 Testlinie');
  assert.deepEqual(features[0].points[0], { lat: 49.8, lng: 9.5 });
  assert.equal(features[0].points.length, 3);
  assert.equal(features[1].type, 'polygon');
  assert.equal(features[1].id, 'bestand-2');
  assert.equal(features[1].points.length, 3);
});

test('serializeAreasConfig behält webPush einschließlich false und lässt ungültige Werte weg', () => {
  const existing = [
    {
      name: 'Bestand A',
      wkt: 'POLYGON((9.5 49.8,9.501 49.8,9.501 49.801,9.5 49.8))',
      notifications: {
        alerts: ['ACCIDENT'],
        jams: [5],
        irregularities: ['HUGE'],
        webPush: {
          accidents: false,
          hazards: true,
          reports: false,
          jams: true,
          extra: false
        }
      }
    },
    {
      name: 'Andere',
      wkt: 'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))',
      notifications: { alerts: [], jams: [], irregularities: [], webPush: 'nein' }
    }
  ];
  const features = [
    {
      id: 'bestand-1',
      type: 'polygon',
      name: 'Bestand A',
      color: '#e6194b',
      points: [
        { lat: 49.8, lng: 9.5 },
        { lat: 49.8, lng: 9.501 },
        { lat: 49.801, lng: 9.501 }
      ]
    }
  ];
  const config = JSON.parse(serializeAreasConfig(
    features,
    existing,
    'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))'
  ));
  assert.deepEqual(config.areas[0].notifications.webPush, {
    accidents: false,
    hazards: true,
    reports: false,
    jams: true
  });
  assert.equal(config.areas[1].notifications.webPush, undefined);
});

test('sortiert Elemente alphabetisch und stabil nach Bezeichnung', () => {
  const features = [
    { id: '1', name: 'Zeile B' },
    { id: '2', name: 'alpha' },
    { id: '3', name: 'Änderung' },
    { id: '4', name: 'Alpha' },
    { id: '5', name: 'Zeile A' }
  ];

  const sorted = sortFeaturesAlphabetically(features);
  assert.deepEqual(sorted.map(feature => feature.id), ['2', '4', '3', '5', '1']);
  assert.deepEqual(features.map(feature => feature.id), ['1', '2', '3', '4', '5']);

  const numbered = [
    { id: 'a', name: 'Abschnitt 10' },
    { id: 'b', name: 'Abschnitt 2' },
    { id: 'c', name: 'abschnitt 1' }
  ];
  assert.deepEqual(sortFeaturesAlphabetically(numbered).map(feature => feature.id), ['c', 'b', 'a']);
  assert.deepEqual(sortFeaturesAlphabetically([]), []);
  assert.deepEqual(sortFeaturesAlphabetically(null), []);
});

test('erkennt doppelte Bezeichnungen unabhängig von Groß-/Kleinschreibung und Leerzeichen', () => {
  const features = [
    { id: 'a', name: 'St 2312' },
    { id: 'b', name: '  st   2312 ' },
    { id: 'c', name: 'Bischbrunn' },
    { id: 'd', name: 'A3 -> Bischbrunn' },
    { id: 'e', name: 'Weibersbrunn' }
  ];

  assert.equal(normalizeFeatureNameKey('  St   2312 '), 'st 2312');
  assert.deepEqual([...getDuplicateFeatureIds(features)].sort(), ['a', 'b']);
  assert.deepEqual([...getDuplicateFeatureIds([{ id: 'x', name: 'Einzigartig' }])], []);
  assert.deepEqual([...getDuplicateFeatureIds([{ id: 'e' }, { id: 'f', name: '   ' }])], []);
});

test('Karteneditor sortiert die Liste und markiert doppelte Bezeichnungen visuell', async () => {
  const source = await readFile(new URL('../../js/editor.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../../editor.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../css/editor.css', import.meta.url), 'utf8');

  assert.match(source, /sortFeaturesAlphabetically\(state\.features\)/);
  assert.match(source, /getDuplicateFeatureIds\(state\.features\)/);
  assert.match(source, /feature-duplicate-badge/);
  assert.match(source, /has-duplicate-name/);
  assert.match(html, /alphabetisch sortiert/);
  assert.match(css, /\.feature-item\.has-duplicate-name/);
  assert.match(css, /\.feature-duplicate-badge/);
});
