import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { rawCategories, bigPolygonWKT } from '../../js/data.js';
import { parseWKT } from '../../js/geometry.js';
import { assignToCategory } from '../../js/ui.js';

const BIG_POLYGON = parseWKT(bigPolygonWKT);

function makeCategory(name, wkt) {
  return {
    name,
    coords: parseWKT(wkt),
    geometryType: /^LINESTRING/i.test(String(wkt || '').trim()) ? 'line' : 'polygon',
    items: { alerts: [], jams: [], irregularities: [] }
  };
}

function makeRealCategories() {
  return rawCategories.map(category => makeCategory(category.name, category.wkt));
}

function assignedCategory(categories, itemType, item) {
  return categories.find(category => category.items[itemType].includes(item))?.name;
}

function makeParallelLineCategories(order) {
  const westbound = makeCategory(
    'A3 (F) Testabschnitt',
    'LINESTRING(9.520 49.85018,9.500 49.85018)'
  );
  const eastbound = makeCategory(
    'A3 (Wü) Testabschnitt',
    'LINESTRING(9.500 49.850,9.520 49.850)'
  );
  const byKey = { F: westbound, Wü: eastbound };
  return {
    westbound,
    eastbound,
    categories: [...order.map(key => byKey[key]), makeCategory('Andere', 'POLYGON((8 49,8 51,11 51,11 49,8 49))')]
  };
}

test('ordnet Autobahn-Alerts nach Fahrtrichtung statt nach Listenreihenfolge zu', () => {
  const { categories, eastbound } = makeParallelLineCategories(['F', 'Wü']);
  // 11 m nördlich der Wü-Linie und 9 m südlich der F-Linie: die F-Linie ist näher,
  // liegt aber in Gegenrichtung und wird in rawCategories zuerst geprüft.
  const alert = { type: 'ACCIDENT', magvar: 90, location: { x: 9.510, y: 49.85010 } };

  assert.equal(assignToCategory(alert, 'alerts', categories, BIG_POLYGON), true);
  assert.equal(assignedCategory(categories, 'alerts', alert), eastbound.name);
});

test('ordnet Alerts ohne Fahrtrichtung der nächstgelegenen Linie zu', () => {
  const { categories, westbound } = makeParallelLineCategories(['Wü', 'F']);
  const alert = { type: 'HAZARD', location: { x: 9.510, y: 49.85010 } };

  assert.equal(assignToCategory(alert, 'alerts', categories, BIG_POLYGON), true);
  assert.equal(assignedCategory(categories, 'alerts', alert), westbound.name);
});

test('behält die einzige Linie in Reichweite als Fallback bei Gegenrichtung', () => {
  const westbound = makeCategory(
    'A3 (F) AS Rohrbrunn -> AS Weibersbrunn',
    'LINESTRING(9.520 49.85018,9.500 49.85018)'
  );
  const categories = [westbound, makeCategory('Andere', 'POLYGON((8 49,8 51,11 51,11 49,8 49))')];
  const alert = { type: 'HAZARD', magvar: 90, location: { x: 9.510, y: 49.85010 } };

  assert.equal(assignToCategory(alert, 'alerts', categories, BIG_POLYGON), true);
  assert.equal(assignedCategory(categories, 'alerts', alert), westbound.name);
});

test('ordnet Staus nach Fahrtrichtung und Überdeckung der längsten Linie zu', () => {
  const jamLine = [
    { x: 9.500, y: 49.850 },
    { x: 9.502, y: 49.850 },
    { x: 9.504, y: 49.850 },
    { x: 9.506, y: 49.850 },
    { x: 9.508, y: 49.850 },
    { x: 9.510, y: 49.850 }
  ];
  const jam = { level: 4, street: 'A3 - E41', line: jamLine };
  const categories = [
    makeCategory('A3 (Wü) Rastanlage Test', 'POLYGON((9.500 49.8499,9.501 49.8499,9.501 49.8501,9.500 49.8501,9.500 49.8499))'),
    makeCategory('A3 (F) Gegenrichtung', 'LINESTRING(9.510 49.85015,9.500 49.85015)'),
    makeCategory('A3 (Wü) Hauptlinie', 'LINESTRING(9.503 49.850,9.510 49.850)'),
    makeCategory('Andere', 'POLYGON((8 49,8 51,11 51,11 49,8 49))')
  ];

  assert.equal(assignToCategory(jam, 'jams', categories, BIG_POLYGON), true);
  assert.equal(assignedCategory(categories, 'jams', jam), 'A3 (Wü) Hauptlinie');
});

test('ordnet Staus auf der Gegenrichtung der dort verlaufenden Linie zu', () => {
  const { categories, westbound } = makeParallelLineCategories(['Wü', 'F']);
  const jam = {
    level: 4,
    street: 'A3 - E41',
    line: [
      { x: 9.510, y: 49.85018 },
      { x: 9.505, y: 49.85018 },
      { x: 9.500, y: 49.85018 }
    ]
  };

  assert.equal(assignToCategory(jam, 'jams', categories, BIG_POLYGON), true);
  assert.equal(assignedCategory(categories, 'jams', jam), westbound.name);
});

test('löst die gemeldete A3-Fehlzuordnung aus den Beispieldaten korrekt auf', async () => {
  const example = JSON.parse(await readFile(new URL('../../beispiele/beispiel.json', import.meta.url), 'utf8'));
  const bigPolygonCoords = parseWKT(bigPolygonWKT);
  const categories = makeRealCategories();

  const wuerzburgAlert = example.alerts.find(alert => alert.magvar === 121 && alert.location.x === 9.438304);
  assert.ok(wuerzburgAlert);
  assert.equal(assignToCategory(wuerzburgAlert, 'alerts', categories, bigPolygonCoords), true);
  assert.equal(
    assignedCategory(categories, 'alerts', wuerzburgAlert),
    'A3 (Wü) Spessart Süd -> Kohlsberg Süd'
  );

  const frankfurtAlert = example.alerts.find(alert => alert.magvar === 313 && alert.location.x === 9.443368);
  assert.ok(frankfurtAlert);
  assert.equal(assignToCategory(frankfurtAlert, 'alerts', categories, bigPolygonCoords), true);
  assert.equal(
    assignedCategory(categories, 'alerts', frankfurtAlert),
    'A3 (F) Rettungszufahrt -> Spessart Nord'
  );

  const longJam = example.jams.find(jam => jam.street === 'A3 - E41' && jam.level === 4);
  assert.ok(longJam);
  assert.equal(assignToCategory(longJam, 'jams', categories, bigPolygonCoords), true);
  assert.equal(
    assignedCategory(categories, 'jams', longJam),
    'A3 (Wü) Spessart Süd -> Kohlsberg Süd'
  );
});

test('behält Weibersbrunn-Meldungen auch bei Gegenrichtung in der einzigen Linie', () => {
  const bigPolygonCoords = parseWKT(bigPolygonWKT);
  const categories = makeRealCategories();
  const areaName = 'A3 (F) AS Rohrbrunn -> AS Weibersbrunn';

  const alertWithoutHeading = { type: 'HAZARD', subtype: 'HAZARD_WEATHER_FOG', location: { x: 9.354138, y: 49.926695 } };
  assert.equal(assignToCategory(alertWithoutHeading, 'alerts', categories, bigPolygonCoords), true);
  assert.equal(assignedCategory(categories, 'alerts', alertWithoutHeading), areaName);

  const alertWithOppositeHeading = { ...alertWithoutHeading, magvar: 134 };
  assert.equal(assignToCategory(alertWithOppositeHeading, 'alerts', categories, bigPolygonCoords), true);
  assert.equal(assignedCategory(categories, 'alerts', alertWithOppositeHeading), areaName);
});
