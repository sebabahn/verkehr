// editor-core.js – reine Geometrie- und Datenlogik für den Karten-Editor
// (ohne DOM- oder Leaflet-Abhängigkeiten, damit testbar)

export const COLOR_PALETTE = [
  '#e6194b',
  '#3cb44b',
  '#4363d8',
  '#f58231',
  '#911eb4',
  '#42b8a6',
  '#f032e6',
  '#9a7b12',
  '#0082c8',
  '#d9411e',
  '#6b8e23',
  '#9a6324',
  '#800000',
  '#5f8f8f',
  '#000075',
  '#a05c7b'
];

export const EDITOR_STORAGE_KEY = 'verkehrEditorFeatures';
export const EDITOR_BASE_SEEDED_KEY = 'verkehrEditorBaseSeeded';

export const MIN_VERTICES = { line: 2, polygon: 3 };

// Prioritäts-Wert für Linien und Polygone. Kleinere Werte stehen weiter oben
// in der Hauptansicht; der Wertebereich ist offen (ganze Zahlen ab 1).
export const PRIORITY_MIN = 1;
export const PRIORITY_DEFAULT = 3;

const EARTH_RADIUS_METERS = 6371000;
const EPSILON = 1e-9;

export function toLng(point) {
  return point?.lng ?? point?.lon;
}

export function normalizePoint(point) {
  const lat = Number(point?.lat);
  const lng = Number(toLng(point));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function haversineDistance(a, b) {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((toLng(b) - toLng(a)) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function projectPointToSegment(point, a, b) {
  const refLat = (point.lat * Math.PI) / 180;
  const scaleX = Math.cos(refLat) * 111320;
  const scaleY = 110540;
  const ax = toLng(a) * scaleX;
  const ay = a.lat * scaleY;
  const bx = toLng(b) * scaleX;
  const by = b.lat * scaleY;
  const px = toLng(point) * scaleX;
  const py = point.lat * scaleY;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq < EPSILON ? 0 : ((px - ax) * dx + (py - ay) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const lng = toLng(a) + (toLng(b) - toLng(a)) * t;
  const lat = a.lat + (b.lat - a.lat) * t;
  const projected = { lat, lng };
  return { ...projected, t, distance: haversineDistance(point, projected) };
}

export function buildRoadGraph(ways) {
  const nodes = {};
  const adjacency = {};
  const segments = [];

  for (const way of Array.isArray(ways) ? ways : []) {
    const geometry = Array.isArray(way?.geometry) ? way.geometry : [];
    if (geometry.length < 2) continue;
    const nodeIds = Array.isArray(way.nodes) ? way.nodes : [];
    const ids = geometry.map((_, index) => String(nodeIds[index] ?? `${way.id ?? 'way'}:${index}`));

    ids.forEach((id, index) => {
      const p = normalizePoint(geometry[index]);
      if (!p) return;
      if (!nodes[id]) nodes[id] = { id, lat: p.lat, lng: p.lng };
      if (!adjacency[id]) adjacency[id] = [];
    });

    for (let i = 0; i < ids.length - 1; i++) {
      const aId = ids[i];
      const bId = ids[i + 1];
      const a = nodes[aId];
      const b = nodes[bId];
      if (!a || !b) continue;
      const distance = haversineDistance(a, b);
      segments.push({ aId, bId, a, b, distance, wayId: way.id ?? null });
      if (aId !== bId) {
        adjacency[aId].push({ to: bId, distance });
        adjacency[bId].push({ to: aId, distance });
      }
    }
  }

  return {
    nodes,
    adjacency,
    segments,
    nodeCount: Object.keys(nodes).length,
    segmentCount: segments.length
  };
}

export function createEmptyGraph() {
  return { nodes: {}, adjacency: {}, segments: [], nodeCount: 0, segmentCount: 0 };
}

const NODE_SNAP_DISTANCE_METERS = 15;

export function snapToRoad(point, graph, maxDistanceMeters = 40) {
  const target = normalizePoint(point);
  if (!target || !graph || !Array.isArray(graph.segments)) return null;

  let best = null;
  for (const segment of graph.segments) {
    const projection = projectPointToSegment(target, segment.a, segment.b);
    if (projection.distance > maxDistanceMeters) continue;
    if (!best || projection.distance < best.projection.distance) {
      best = { segment, projection };
    }
  }
  if (!best) return null;

  const { segment, projection } = best;
  const distanceToA = haversineDistance(projection, segment.a);
  const distanceToB = haversineDistance(projection, segment.b);
  const nearestEndpoint = distanceToA <= distanceToB ? { node: segment.a, distance: distanceToA } : { node: segment.b, distance: distanceToB };

  if (nearestEndpoint.distance <= NODE_SNAP_DISTANCE_METERS) {
    const nodeDistance = haversineDistance(target, nearestEndpoint.node);
    if (nodeDistance <= maxDistanceMeters) {
      return {
        lat: nearestEndpoint.node.lat,
        lng: nearestEndpoint.node.lng,
        distance: nodeDistance,
        segmentDistance: projection.distance,
        t: projection.t,
        wayId: segment.wayId,
        anchorNodeId: nearestEndpoint.node.id,
        snappedTo: 'node'
      };
    }
  }

  return {
    lat: projection.lat,
    lng: projection.lng,
    distance: projection.distance,
    segmentDistance: projection.distance,
    t: projection.t,
    wayId: segment.wayId,
    anchorNodeId: nearestEndpoint.node.id,
    snappedTo: 'segment'
  };
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  push(priority, value) {
    const item = { priority, value };
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.items[parent].priority <= item.priority) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }

  pop() {
    if (this.items.length === 0) return null;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last) {
      this.items[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < this.items.length && this.items[left].priority < this.items[smallest].priority) smallest = left;
        if (right < this.items.length && this.items[right].priority < this.items[smallest].priority) smallest = right;
        if (smallest === index) break;
        const temp = this.items[index];
        this.items[index] = this.items[smallest];
        this.items[smallest] = temp;
        index = smallest;
      }
    }
    return top;
  }

  get size() {
    return this.items.length;
  }
}

export function findRoadPath(graph, startId, endId, maxDistanceMeters = 30000) {
  if (!graph?.nodes || !graph.adjacency) return null;
  const startKey = String(startId);
  const endKey = String(endId);
  if (!graph.nodes[startKey] || !graph.nodes[endKey]) return null;
  if (startKey === endKey) return { nodeIds: [startKey], distance: 0 };

  const distances = new Map([[startKey, 0]]);
  const previous = new Map();
  const visited = new Set();
  const queue = new MinHeap();
  queue.push(0, startKey);

  while (queue.size > 0) {
    const current = queue.pop();
    if (!current) break;
    const currentId = current.value;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    if (currentId === endKey) break;

    for (const edge of graph.adjacency[currentId] || []) {
      if (visited.has(edge.to)) continue;
      const nextDistance = current.priority + edge.distance;
      if (nextDistance > maxDistanceMeters) continue;
      if (nextDistance < (distances.get(edge.to) ?? Infinity)) {
        distances.set(edge.to, nextDistance);
        previous.set(edge.to, currentId);
        queue.push(nextDistance, edge.to);
      }
    }
  }

  if (!distances.has(endKey)) return null;

  const nodeIds = [];
  let cursor = endKey;
  while (cursor !== undefined) {
    nodeIds.push(cursor);
    if (cursor === startKey) break;
    cursor = previous.get(cursor);
  }
  if (nodeIds[nodeIds.length - 1] !== startKey) return null;
  nodeIds.reverse();
  return { nodeIds, distance: distances.get(endKey) };
}

export function dedupePoints(points, toleranceMeters = 1) {
  const result = [];
  for (const raw of Array.isArray(points) ? points : []) {
    const point = normalizePoint(raw);
    if (!point) continue;
    const last = result[result.length - 1];
    if (last && haversineDistance(last, point) <= toleranceMeters) continue;
    result.push(point);
  }
  return result;
}

export function routeAlongRoads(graph, startSnap, endSnap, maxPathMeters = 30000) {
  const start = normalizePoint(startSnap);
  const end = normalizePoint(endSnap);
  if (!start || !end) return null;
  if (!graph || !startSnap.anchorNodeId || !endSnap.anchorNodeId) return [start, end];
  if (String(startSnap.anchorNodeId) === String(endSnap.anchorNodeId)) return dedupePoints([start, end]);

  const path = findRoadPath(graph, startSnap.anchorNodeId, endSnap.anchorNodeId, maxPathMeters);
  if (!path) return null;

  const points = [start];
  for (const nodeId of path.nodeIds) {
    const node = graph.nodes[nodeId];
    if (node) points.push({ lat: node.lat, lng: node.lng });
  }
  points.push(end);
  return dedupePoints(points);
}

export function nextColor(features) {
  const counts = new Map(COLOR_PALETTE.map(color => [color, 0]));
  for (const feature of Array.isArray(features) ? features : []) {
    const color = String(feature?.color || '').toLowerCase();
    if (counts.has(color)) counts.set(color, counts.get(color) + 1);
  }
  let bestColor = COLOR_PALETTE[0];
  let bestCount = Infinity;
  for (const color of COLOR_PALETTE) {
    const count = counts.get(color);
    if (count < bestCount) {
      bestCount = count;
      bestColor = color;
    }
  }
  return bestColor;
}

export function normalizeColor(color, fallback = COLOR_PALETTE[0]) {
  const value = String(color || '').trim();
  if (/^#[0-9a-fA-F]{3}$/.test(value) || /^#[0-9a-fA-F]{6}$/.test(value)) {
    if (value.length === 4) {
      return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`.toLowerCase();
    }
    return value.toLowerCase();
  }
  return fallback;
}

export function createId(type = 'feature') {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${type}-${Date.now().toString(36)}-${randomPart}`;
}

export function createFeature(type, options = {}) {
  const featureType = type === 'polygon' ? 'polygon' : 'line';
  const point = options.point ? normalizePoint(options.point) : null;
  return {
    id: options.id || createId(featureType),
    type: featureType,
    name: String(options.name || (featureType === 'line' ? 'Neue Linie' : 'Neues Polygon')),
    color: normalizeColor(options.color, COLOR_PALETTE[0]),
    priority: normalizePriority(options.priority),
    points: point ? [point] : []
  };
}

export function cloneFeature(feature) {
  return {
    ...feature,
    points: feature.points.map(point => ({ lat: point.lat, lng: point.lng }))
  };
}

export function cloneFeatures(features) {
  return (features || []).map(cloneFeature);
}

export function normalizeFeatureNameKey(name) {
  return String(name ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
}

export function sortFeaturesAlphabetically(features, locale = 'de-DE') {
  const list = Array.isArray(features) ? features : [];
  return list
    .map((feature, index) => ({ feature, index }))
    .sort((a, b) => {
      const nameA = String(a.feature?.name ?? '').trim();
      const nameB = String(b.feature?.name ?? '').trim();
      const comparison = nameA.localeCompare(nameB, locale, {
        sensitivity: 'base',
        numeric: true
      });
      return comparison !== 0 ? comparison : a.index - b.index;
    })
    .map(entry => entry.feature);
}

// Prioritätswert auf eine ganze Zahl ab PRIORITY_MIN begrenzen.
// Nicht-numerische oder fehlende Werte fallen auf PRIORITY_DEFAULT zurück.
export function normalizePriority(value) {
  // Treat null or undefined as missing value
  if (value == null) return PRIORITY_DEFAULT;
  const number = Number(value);
  if (!Number.isFinite(number)) return PRIORITY_DEFAULT;
  return Math.max(PRIORITY_MIN, Math.round(number));
}

// Liefert eine neue, nach Priorität aufsteigend sortierte Kopie der Kategorienliste.
// Die Original-Reihenfolge bleibt für die Zuweisungslogik (assignToCategory) erhalten.
// "Andere" ist der Sammel-Filter und wird immer zuletzt einsortiert, unabhängig von der Priorität.
export function sortCategoriesByPriority(categories) {
  const list = Array.isArray(categories) ? categories : [];
  return list
    .map((category, index) => ({
      category,
      index,
      priority: normalizePriority(category?.priority),
      isFallback: String(category?.name ?? '').trim() === 'Andere'
    }))
    .sort((a, b) => {
      if (a.isFallback !== b.isFallback) return a.isFallback ? 1 : -1;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.index - b.index;
    })
    .map(entry => entry.category);
}

// Liefert eine neue, nach Priorität aufsteigend sortierte Kopie der Feature-Liste
// (gleiche Reihenfolge wie die Hauptansicht). Bei gleicher Priorität bleibt die
// ursprüngliche Reihenfolge erhalten.
export function sortFeaturesByPriority(features) {
  const list = Array.isArray(features) ? features : [];
  return list
    .map((feature, index) => ({ feature, index, priority: normalizePriority(feature?.priority) }))
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return a.index - b.index;
    })
    .map(entry => entry.feature);
}

export function getDuplicateFeatureIds(features) {
  const list = Array.isArray(features) ? features : [];
  const counts = new Map();
  for (const feature of list) {
    const key = normalizeFeatureNameKey(feature?.name);
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const duplicateIds = new Set();
  for (const feature of list) {
    const key = normalizeFeatureNameKey(feature?.name);
    if (key && (counts.get(key) || 0) > 1 && feature?.id !== undefined) {
      duplicateIds.add(feature.id);
    }
  }
  return duplicateIds;
}

export function minVerticesFor(type) {
  return MIN_VERTICES[type] ?? 2;
}

export function isValidFeature(feature) {
  if (!feature || !['line', 'polygon'].includes(feature.type)) return false;
  return Array.isArray(feature.points) && feature.points.length >= minVerticesFor(feature.type);
}

export function addVertex(feature, point, index = feature.points.length) {
  const normalized = normalizePoint(point);
  if (!normalized) return feature;
  const points = feature.points.map(p => ({ ...p }));
  const safeIndex = Math.max(0, Math.min(points.length, index));
  points.splice(safeIndex, 0, normalized);
  return { ...feature, points };
}

export function moveVertex(feature, index, point) {
  const normalized = normalizePoint(point);
  if (!normalized || !feature.points[index]) return feature;
  const points = feature.points.map(p => ({ ...p }));
  points[index] = normalized;
  return { ...feature, points };
}

export function deleteVertex(feature, index) {
  if (!feature.points[index]) return feature;
  const points = feature.points.filter((_, i) => i !== index).map(p => ({ ...p }));
  return { ...feature, points };
}

export function nearestSegmentToPoint(feature, point) {
  const target = normalizePoint(point);
  if (!target || !feature?.points?.length) return null;
  const points = feature.points;
  const segmentCount = feature.type === 'polygon' ? points.length : points.length - 1;
  let best = null;
  for (let i = 0; i < segmentCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if (!a || !b) continue;
    const projection = projectPointToSegment(target, a, b);
    if (!best || projection.distance < best.projection.distance) {
      best = { segmentIndex: i, projection, insertIndex: i + 1 };
    }
  }
  return best;
}

export function toGeoJSON(features) {
  return {
    type: 'FeatureCollection',
    features: (features || []).filter(isValidFeature).map(feature => {
      const coordinates = feature.points.map(point => [point.lng, point.lat]);
      let geometry;
      if (feature.type === 'polygon') {
        const first = coordinates[0];
        const last = coordinates[coordinates.length - 1];
        const ring = first[0] === last[0] && first[1] === last[1]
          ? coordinates
          : [...coordinates, [first[0], first[1]]];
        geometry = { type: 'Polygon', coordinates: [ring] };
      } else {
        geometry = { type: 'LineString', coordinates };
      }
      return {
        type: 'Feature',
        id: feature.id,
        properties: { id: feature.id, name: feature.name, color: feature.color, type: feature.type, priority: normalizePriority(feature.priority) },
        geometry
      };
    })
  };
}

export function fromGeoJSON(input) {
  const rawFeatures = Array.isArray(input)
    ? input
    : Array.isArray(input?.features)
      ? input.features
      : input?.type === 'Feature'
        ? [input]
        : [];

  const features = [];
  for (const raw of rawFeatures) {
    if (!raw || raw.type !== 'Feature' || !raw.geometry) continue;
    let type = null;
    let coordinates = [];
    if (raw.geometry.type === 'LineString') {
      type = 'line';
      coordinates = raw.geometry.coordinates || [];
    } else if (raw.geometry.type === 'Polygon') {
      type = 'polygon';
      coordinates = raw.geometry.coordinates?.[0] || [];
    } else {
      continue;
    }

    let points = coordinates
      .map(coord => normalizePoint({ lat: coord?.[1], lng: coord?.[0] }))
      .filter(Boolean);
    if (type === 'polygon' && points.length >= 2) {
      const first = points[0];
      const last = points[points.length - 1];
      if (Math.abs(first.lat - last.lat) < EPSILON && Math.abs(first.lng - last.lng) < EPSILON) {
        points = points.slice(0, -1);
      }
    }
    points = dedupePoints(points, 0.01);

    const props = raw.properties || {};
    const featureType = type;
    if (points.length < minVerticesFor(featureType)) continue;

    features.push({
      id: String(props.id || raw.id || createId(featureType)),
      type: featureType,
      name: String(props.name || (featureType === 'line' ? `Linie ${features.length + 1}` : `Polygon ${features.length + 1}`)),
      color: normalizeColor(props.color, nextColor(features)),
      priority: normalizePriority(props.priority),
      points
    });
  }
  return features;
}

export function toWKT(feature) {
  if (!isValidFeature(feature)) return '';
  const pairs = feature.points.map(point => `${point.lng} ${point.lat}`);
  if (feature.type === 'polygon') {
    const first = feature.points[0];
    pairs.push(`${first.lng} ${first.lat}`);
    return `POLYGON ((${pairs.join(', ')}))`;
  }
  return `LINESTRING (${pairs.join(', ')})`;
}

export function exportWKT(features) {
  return (features || [])
    .filter(isValidFeature)
    .map(feature => `# ${feature.name}\n${toWKT(feature)}`)
    .join('\n\n');
}

const WEB_PUSH_SWITCHES = Object.freeze(['accidents', 'hazards', 'reports', 'jams']);

export const DEFAULT_NOTIFICATIONS = Object.freeze({
  alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
  jams: Object.freeze([1, 2, 3, 4, 5]),
  irregularities: Object.freeze(['SMALL', 'MEDIUM', 'LARGE', 'HUGE']),
  webPush: Object.freeze({
    accidents: true,
    hazards: true,
    reports: true,
    jams: true
  })
});

const EMPTY_NOTIFICATIONS = Object.freeze({
  alerts: Object.freeze([]),
  jams: Object.freeze([]),
  irregularities: Object.freeze([])
});

const FALLBACK_ANDERE_WKT = 'POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))';

function formatWktNumber(value) {
  let text = (Math.round(value * 1e7) / 1e7).toFixed(7).replace(/0+$/, '').replace(/\.$/, '');
  if (text === '-0') text = '0';
  return text;
}

function toCompactWKT(feature) {
  const pairs = feature.points.map(point => `${formatWktNumber(point.lng)} ${formatWktNumber(point.lat)}`);
  if (feature.type === 'polygon') {
    const first = feature.points[0];
    pairs.push(`${formatWktNumber(first.lng)} ${formatWktNumber(first.lat)}`);
    return `POLYGON((${pairs.join(',')}))`;
  }
  return `LINESTRING(${pairs.join(',')})`;
}

function normalizeWebPush(webPush) {
  if (!webPush || typeof webPush !== 'object' || Array.isArray(webPush)) {
    return null;
  }
  const normalized = {};
  for (const key of WEB_PUSH_SWITCHES) {
    if (typeof webPush[key] === 'boolean') {
      normalized[key] = webPush[key];
    }
  }
  return normalized;
}

function normalizeCategoryNotifications(notifications, fallback) {
  if (!notifications || typeof notifications !== 'object') {
    const defaults = {
      alerts: [...fallback.alerts],
      jams: [...fallback.jams],
      irregularities: [...fallback.irregularities]
    };
    if (typeof fallback.weather === 'boolean') {
      defaults.weather = fallback.weather;
    }
    const fallbackWebPush = normalizeWebPush(fallback.webPush);
    if (fallbackWebPush) {
      defaults.webPush = fallbackWebPush;
    }
    return defaults;
  }
  const normalized = {
    alerts: Array.isArray(notifications.alerts)
      ? notifications.alerts.map(value => String(value))
      : [...fallback.alerts],
    jams: Array.isArray(notifications.jams)
      ? notifications.jams.map(Number).filter(Number.isFinite)
      : [...fallback.jams],
    irregularities: Array.isArray(notifications.irregularities)
      ? notifications.irregularities.map(value => String(value))
      : [...fallback.irregularities]
  };
  if (typeof notifications.weather === 'boolean') {
    normalized.weather = notifications.weather;
  } else if (typeof fallback.weather === 'boolean') {
    normalized.weather = fallback.weather;
  }
  const webPush = normalizeWebPush(notifications.webPush);
  if (webPush) {
    normalized.webPush = webPush;
  }
  return normalized;
}

function findExistingCategory(feature, existingCategories) {
  const list = Array.isArray(existingCategories) ? existingCategories : [];
  const idMatch = /^bestand-(\d+)$/.exec(String(feature.id || ''));
  if (idMatch) {
    const existing = list[Number(idMatch[1]) - 1];
    if (existing) return existing;
  }
  return list.find(category => category && category.name === feature.name) || null;
}

export function serializeAreasConfig(features, existingCategories = [], bigPolygonWKT = '') {
  const validFeatures = (features || []).filter(isValidFeature);
  const existingList = Array.isArray(existingCategories) ? existingCategories : [];
  const areas = validFeatures.map(feature => {
    const existing = findExistingCategory(feature, existingList);
    return {
      name: feature.name || 'Unbenannt',
      wkt: toCompactWKT(feature),
      priority: normalizePriority(feature.priority),
      notifications: normalizeCategoryNotifications(existing?.notifications, DEFAULT_NOTIFICATIONS)
    };
  });

  const andere = existingList.find(category => category && category.name === 'Andere');
  areas.push({
    name: 'Andere',
    wkt: String(andere?.wkt || FALLBACK_ANDERE_WKT),
    priority: normalizePriority(andere?.priority),
    notifications: normalizeCategoryNotifications(andere?.notifications, EMPTY_NOTIFICATIONS)
  });

  const polygonWkt = typeof bigPolygonWKT === 'string' && bigPolygonWKT.trim() !== ''
    ? bigPolygonWKT
    : String(andere?.wkt || FALLBACK_ANDERE_WKT);

  return `${JSON.stringify({ bigPolygonWKT: polygonWkt, areas }, null, 2)}\n`;
}

export function buildBaseFeaturesFromCategories(categories, parseWkt, palette = COLOR_PALETTE) {
  const imported = [];
  (Array.isArray(categories) ? categories : []).forEach((category, index) => {
    if (!category?.wkt || category.name === 'Andere') return;
    const wkt = String(category.wkt).trim();
    const isLineWkt = /^LINESTRING\b/i.test(wkt);
    const coords = typeof parseWkt === 'function' ? parseWkt(category.wkt) : [];
    const minPoints = isLineWkt ? 2 : 3;
    if (!Array.isArray(coords) || coords.length < minPoints) return;

    let points = dedupePoints(coords.map(coord => ({ lat: coord[1], lng: coord[0] })), 0.1);
    if (!isLineWkt && points.length > 1 && haversineDistance(points[0], points[points.length - 1]) < 0.5) {
      points = points.slice(0, -1);
    }
    if (points.length < minPoints) return;

    imported.push({
      id: `bestand-${index + 1}`,
      type: isLineWkt ? 'line' : 'polygon',
      name: category.name,
      color: palette[index % palette.length],
      priority: normalizePriority(category.priority),
      points
    });
  });
  return imported;
}
