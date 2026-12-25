// geometry.js – Stabile Version für korrekte Kategorien-Zuordnung

"use strict";

import {
  point,
  polygon,
  lineString,
  booleanPointInPolygon,
  booleanIntersects,
  booleanContains
} from '../vendor/turf/geometry.js';
import { haversineDistance, projectPointToSegment } from './editor-core.js';

// Schließt Polygon zuverlässig für Turf.js
function closeRing(coords) {
  if (!Array.isArray(coords) || coords.length < 3) return coords;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-8 || Math.abs(first[1] - last[1]) > 1e-8) {
    return [...coords, first];
  }
  return coords;
}

function isFiniteNumber(v) {
  return typeof v === "number" && Number.isFinite(v);
}

// coord = [lng, lat]
function isValidCoordinate(coord) {
  return Array.isArray(coord) && coord.length >= 2 &&
    isFiniteNumber(coord[0]) && isFiniteNumber(coord[1]) &&
    coord[0] >= -180 && coord[0] <= 180 &&
    coord[1] >= -90 && coord[1] <= 90;
}

function validateCoordinates(coords) {
  return Array.isArray(coords) && Array.from(coords).every(isValidCoordinate);
}

function samePoint(a, b) {
  return Math.abs(a[0] - b[0]) <= 1e-8 && Math.abs(a[1] - b[1]) <= 1e-8;
}

// Ring mit >= 3 eindeutigen, gültigen Punkten (geschlossen oder schließbar)
function isValidRing(coords) {
  if (!validateCoordinates(coords) || coords.length < 3) return false;
  const unique = [];
  for (const c of coords) {
    if (!unique.some(u => samePoint(u, c))) {
      unique.push(c);
      if (unique.length === 3) return true;
    }
  }
  return false;
}

function isValidLinePoint(p) {
  return p !== null && typeof p === "object" && isValidCoordinate([p.x, p.y]);
}

export function parseWKT(wktString) {
  if (!wktString || typeof wktString !== "string" || wktString.includes("...")) {
    return [];
  }

  try {
    const trimmed = wktString.trim();
    const polygonMatch = trimmed.match(/^POLYGON\s*\(\(\s*([\s\S]*?)\s*\)\)$/i);
    const lineMatch = trimmed.match(/^LINESTRING\s*\(\s*([\s\S]*?)\s*\)$/i);
    let cleaned;
    if (polygonMatch) cleaned = polygonMatch[1];
    else if (lineMatch) cleaned = lineMatch[1];
    else cleaned = trimmed.replace(/^[A-Z]+/i, '').replace(/^\(+/, '').replace(/\)+$/, '').trim();
    const pairs = cleaned.split(',');
    const coords = [];

    for (let pair of pairs) {
      const trimmed = pair.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/\s+/);
      const lng = Number(parts[0]);
      const lat = Number(parts[1]);
      if (parts.length === 2 && isValidCoordinate([lng, lat])) {
        coords.push([lng, lat]);   // Turf: [lng, lat]
      } else {
        console.warn("WKT: ungültiges Koordinatenpaar ignoriert:", trimmed);
      }
    }
    return coords;
  } catch (e) {
    console.error("WKT Parsing Fehler:", e);
    return [];
  }
}

export function isPointInPolygonTurf(coords, polygonCoords) {
  if (!Array.isArray(coords) || coords.length < 2 || !isValidCoordinate([coords[1], coords[0]])) {
    console.warn("PointInPolygon: ungültiger Punkt");
    return false;
  }
  if (!isValidRing(polygonCoords)) {
    console.warn("PointInPolygon: ungültiges Polygon");
    return false;
  }
  try {
    const closed = closeRing(polygonCoords);
    const pt = point([coords[1], coords[0]]); // [lat, lng] → [lng, lat]
    const poly = polygon([closed]);
    return booleanPointInPolygon(pt, poly);
  } catch (e) {
    console.warn("PointInPolygon Fehler:", e.message);
    return false;
  }
}

export function isLineInPolygonTurf(line, polygonCoords) {
  if (!Array.isArray(line) || line.length < 2) {
    console.warn("LineInPolygon: ungültige Linie");
    return false;
  }
  if (!isValidRing(polygonCoords)) {
    console.warn("LineInPolygon: ungültiges Polygon");
    return false;
  }
  try {
    const closed = closeRing(polygonCoords);
    if (!Array.from(line).every(isValidLinePoint)) {
      console.warn("LineInPolygon: ungültige Linienpunkte");
      return false;
    }
    const lineCoords = line.map(p => [p.x, p.y]);

    // mindestens 2 unterschiedliche Punkte nötig
    if (lineCoords.length < 2 || !lineCoords.some(c => !samePoint(c, lineCoords[0]))) {
      console.warn("LineInPolygon: Linie hat zu wenige eindeutige Punkte");
      return false;
    }

    const lineStringFeature = lineString(lineCoords);
    const poly = polygon([closed]);

    return booleanIntersects(lineStringFeature, poly) || 
           booleanContains(poly, lineStringFeature);
  } catch (e) {
    console.warn("LineInPolygon Fehler:", e.message);
    return false;
  }
}

const LINE_MATCH_TOLERANCE_METERS = 100;

function coordinateToLatLng(coord) {
  return { lat: coord[1], lng: coord[0] };
}

function linePolylinePoints(lineCoords) {
  return (Array.isArray(lineCoords) ? lineCoords : [])
    .filter(isValidCoordinate)
    .map(coordinateToLatLng);
}

function pointToPolylineDistance(pointLatLng, polylinePoints) {
  if (polylinePoints.length === 1) {
    return haversineDistance(pointLatLng, polylinePoints[0]);
  }
  let best = Infinity;
  for (let i = 0; i < polylinePoints.length - 1; i++) {
    const projection = projectPointToSegment(pointLatLng, polylinePoints[i], polylinePoints[i + 1]);
    if (projection.distance < best) best = projection.distance;
  }
  return best;
}

function toLocalMeters(pointLatLng, origin) {
  const scaleX = Math.cos((origin.lat * Math.PI) / 180) * 111320;
  const scaleY = 110540;
  return {
    x: (pointLatLng.lng - origin.lng) * scaleX,
    y: (pointLatLng.lat - origin.lat) * scaleY
  };
}

function planarOrientation(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a, b, c, d) {
  const origin = a;
  const pa = toLocalMeters(a, origin);
  const pb = toLocalMeters(b, origin);
  const pc = toLocalMeters(c, origin);
  const pd = toLocalMeters(d, origin);
  const eps = 1e-9;
  const o1 = planarOrientation(pa, pb, pc);
  const o2 = planarOrientation(pa, pb, pd);
  const o3 = planarOrientation(pc, pd, pa);
  const o4 = planarOrientation(pc, pd, pb);
  const opposite = (x, y) => (x > eps && y < -eps) || (x < -eps && y > eps);
  if (opposite(o1, o2) && opposite(o3, o4)) return true;

  const onSegment = (p, q, r) => (
    r.x >= Math.min(p.x, q.x) - eps && r.x <= Math.max(p.x, q.x) + eps &&
    r.y >= Math.min(p.y, q.y) - eps && r.y <= Math.max(p.y, q.y) + eps
  );
  if (Math.abs(o1) <= eps && onSegment(pa, pb, pc)) return true;
  if (Math.abs(o2) <= eps && onSegment(pa, pb, pd)) return true;
  if (Math.abs(o3) <= eps && onSegment(pc, pd, pa)) return true;
  if (Math.abs(o4) <= eps && onSegment(pc, pd, pb)) return true;
  return false;
}

function segmentDistanceMeters(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    projectPointToSegment(a, c, d).distance,
    projectPointToSegment(b, c, d).distance,
    projectPointToSegment(c, a, b).distance,
    projectPointToSegment(d, a, b).distance
  );
}

export function isPointNearLineTurf(coords, lineCoords, maxDistanceMeters = LINE_MATCH_TOLERANCE_METERS) {
  if (!Array.isArray(coords) || coords.length < 2 || !isValidCoordinate([coords[1], coords[0]])) {
    return false;
  }
  const linePoints = linePolylinePoints(lineCoords);
  if (linePoints.length === 0) return false;
  return pointToPolylineDistance({ lat: coords[0], lng: coords[1] }, linePoints) <= maxDistanceMeters;
}

export function isLineNearLineTurf(line, lineCoords, maxDistanceMeters = LINE_MATCH_TOLERANCE_METERS) {
  if (!Array.isArray(line) || line.length === 0) return false;
  if (!Array.from(line).every(isValidLinePoint)) return false;
  const linePoints = linePolylinePoints(lineCoords);
  if (linePoints.length === 0) return false;
  const wazePoints = line.map(p => ({ lat: p.y, lng: p.x }));

  if (linePoints.length === 1) {
    return wazePoints.some(pointLatLng => haversineDistance(pointLatLng, linePoints[0]) <= maxDistanceMeters);
  }
  if (wazePoints.length === 1) {
    return pointToPolylineDistance(wazePoints[0], linePoints) <= maxDistanceMeters;
  }
  for (let i = 0; i < wazePoints.length - 1; i++) {
    for (let j = 0; j < linePoints.length - 1; j++) {
      if (segmentDistanceMeters(wazePoints[i], wazePoints[i + 1], linePoints[j], linePoints[j + 1]) <= maxDistanceMeters) {
        return true;
      }
    }
  }
  return false;
}
