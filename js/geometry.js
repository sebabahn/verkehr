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
const ZERO_LENGTH_EPSILON = 1e-6;

function coordinateToLatLng(coord) {
  return { lat: coord[1], lng: coord[0] };
}

function linePolylinePoints(lineCoords) {
  return (Array.isArray(lineCoords) ? lineCoords : [])
    .filter(isValidCoordinate)
    .map(coordinateToLatLng);
}

function validLatLng(pointLatLng) {
  return pointLatLng !== null &&
    typeof pointLatLng === "object" &&
    isFiniteNumber(pointLatLng.lat) &&
    isFiniteNumber(pointLatLng.lng) &&
    pointLatLng.lat >= -90 && pointLatLng.lat <= 90 &&
    pointLatLng.lng >= -180 && pointLatLng.lng <= 180;
}

export function bearingBetween(a, b) {
  if (!validLatLng(a) || !validLatLng(b)) return null;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const deltaLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(deltaLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng);
  if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) return null;
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function directionAlignment(headingDegrees, lineDegrees) {
  if (!isFiniteNumber(headingDegrees) || !isFiniteNumber(lineDegrees)) return null;
  return Math.cos(((headingDegrees - lineDegrees) * Math.PI) / 180);
}

function latitudeLongitudeBounds(points) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const pointLatLng of points) {
    minLat = Math.min(minLat, pointLatLng.lat);
    maxLat = Math.max(maxLat, pointLatLng.lat);
    minLng = Math.min(minLng, pointLatLng.lng);
    maxLng = Math.max(maxLng, pointLatLng.lng);
  }
  return { minLat, maxLat, minLng, maxLng };
}

function boundsOverlap(a, b, paddingMeters = 0) {
  const midLat = (((a.minLat + a.maxLat + b.minLat + b.maxLat) / 4) * Math.PI) / 180;
  const latPadding = paddingMeters / 110540;
  const lngPadding = paddingMeters / (111320 * Math.max(Math.cos(midLat), 1e-6));
  return a.maxLat + latPadding >= b.minLat &&
    a.minLat - latPadding <= b.maxLat &&
    a.maxLng + lngPadding >= b.minLng &&
    a.minLng - lngPadding <= b.maxLng;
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

export function matchPointToLine(coords, lineCoords, maxDistanceMeters = LINE_MATCH_TOLERANCE_METERS) {
  if (!Array.isArray(coords) || coords.length < 2 || !isValidCoordinate([coords[1], coords[0]])) {
    return null;
  }
  const linePoints = linePolylinePoints(lineCoords);
  if (linePoints.length === 0) return null;

  const target = { lat: coords[0], lng: coords[1] };
  const pointBounds = {
    minLat: target.lat,
    maxLat: target.lat,
    minLng: target.lng,
    maxLng: target.lng
  };
  if (!boundsOverlap(latitudeLongitudeBounds(linePoints), pointBounds, maxDistanceMeters)) {
    return null;
  }

  if (linePoints.length === 1) {
    const distance = haversineDistance(target, linePoints[0]);
    return distance <= maxDistanceMeters ? { distance, direction: null } : null;
  }

  let bestDistance = Infinity;
  let bestDirection = null;
  for (let i = 0; i < linePoints.length - 1; i++) {
    const projection = projectPointToSegment(target, linePoints[i], linePoints[i + 1]);
    if (projection.distance < bestDistance) {
      bestDistance = projection.distance;
      bestDirection = bearingBetween(linePoints[i], linePoints[i + 1]);
    }
  }
  if (bestDistance > maxDistanceMeters) return null;
  return { distance: bestDistance, direction: bestDirection };
}

export function matchLineToLine(line, lineCoords, maxDistanceMeters = LINE_MATCH_TOLERANCE_METERS) {
  if (!Array.isArray(line) || line.length === 0) return null;
  if (!Array.from(line).every(isValidLinePoint)) return null;

  const linePoints = linePolylinePoints(lineCoords);
  if (linePoints.length === 0) return null;

  const wazePoints = line.map(p => ({ lat: p.y, lng: p.x }));
  const wazeBounds = latitudeLongitudeBounds(wazePoints);
  const lineBounds = latitudeLongitudeBounds(linePoints);
  if (!boundsOverlap(wazeBounds, lineBounds, maxDistanceMeters)) return null;

  if (linePoints.length === 1) {
    let minDistance = Infinity;
    for (const pointLatLng of wazePoints) {
      minDistance = Math.min(minDistance, haversineDistance(pointLatLng, linePoints[0]));
    }
    if (minDistance > maxDistanceMeters) return null;
    return { distance: minDistance, nearLength: 0, totalLength: 0, coverage: 1, directionScore: null };
  }

  if (wazePoints.length === 1) {
    const match = matchPointToLine([wazePoints[0].lat, wazePoints[0].lng], lineCoords, maxDistanceMeters);
    if (!match) return null;
    return { distance: match.distance, nearLength: 0, totalLength: 0, coverage: 1, directionScore: null };
  }

  let totalLength = 0;
  let nearLength = 0;
  let alignedSum = 0;
  let directionalLength = 0;
  let minDistance = Infinity;

  for (let i = 0; i < wazePoints.length - 1; i++) {
    const a = wazePoints[i];
    const b = wazePoints[i + 1];
    const segmentLength = haversineDistance(a, b);
    if (segmentLength <= ZERO_LENGTH_EPSILON) continue;
    totalLength += segmentLength;

    const wazeDirection = bearingBetween(a, b);
    let bestDistance = Infinity;
    let bestDirection = null;
    for (let j = 0; j < linePoints.length - 1; j++) {
      const c = linePoints[j];
      const d = linePoints[j + 1];
      const distance = segmentDistanceMeters(a, b, c, d);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestDirection = bearingBetween(c, d);
      }
    }

    if (bestDistance <= maxDistanceMeters) {
      nearLength += segmentLength;
      if (bestDistance < minDistance) minDistance = bestDistance;
      if (wazeDirection !== null && bestDirection !== null) {
        const alignment = directionAlignment(wazeDirection, bestDirection);
        if (alignment !== null) {
          alignedSum += segmentLength * alignment;
          directionalLength += segmentLength;
        }
      }
    }
  }

  if (nearLength <= ZERO_LENGTH_EPSILON) {
    const first = wazePoints[0];
    const hasNonZeroSegment = wazePoints.some(pointLatLng => haversineDistance(first, pointLatLng) > ZERO_LENGTH_EPSILON);
    if (hasNonZeroSegment) return null;
    const match = matchPointToLine([first.lat, first.lng], lineCoords, maxDistanceMeters);
    if (!match) return null;
    return { distance: match.distance, nearLength: 0, totalLength: 0, coverage: 1, directionScore: null };
  }

  return {
    distance: minDistance,
    nearLength,
    totalLength,
    coverage: totalLength > 0 ? nearLength / totalLength : 0,
    directionScore: directionalLength > 0 ? alignedSum / directionalLength : null
  };
}

export function lineCoverageInPolygon(line, polygonCoords) {
  if (!isValidRing(polygonCoords) || !Array.isArray(line) || line.length < 2) return 0;
  if (!Array.from(line).every(isValidLinePoint)) return 0;

  const linePoints = line.map(p => ({ lat: p.y, lng: p.x }));
  const polygonPoints = polygonCoords.map(coordinateToLatLng);
  if (linePoints.length < 2 || polygonPoints.length < 3) return 0;
  if (!boundsOverlap(latitudeLongitudeBounds(linePoints), latitudeLongitudeBounds(polygonPoints))) {
    return 0;
  }

  try {
    const poly = polygon([closeRing(polygonCoords)]);
    const samples = [0.25, 0.5, 0.75];
    let totalLength = 0;
    let insideLength = 0;

    for (let i = 0; i < linePoints.length - 1; i++) {
      const a = linePoints[i];
      const b = linePoints[i + 1];
      const segmentLength = haversineDistance(a, b);
      if (segmentLength <= ZERO_LENGTH_EPSILON) continue;
      totalLength += segmentLength;

      let insideSamples = 0;
      for (const t of samples) {
        const lat = a.lat + (b.lat - a.lat) * t;
        const lng = a.lng + (b.lng - a.lng) * t;
        if (booleanPointInPolygon(point([lng, lat]), poly)) insideSamples++;
      }
      insideLength += segmentLength * (insideSamples / samples.length);
    }

    return totalLength > 0 ? insideLength / totalLength : 0;
  } catch (e) {
    console.warn("LineCoverageInPolygon Fehler:", e.message);
    return 0;
  }
}

export function isPointNearLineTurf(coords, lineCoords, maxDistanceMeters = LINE_MATCH_TOLERANCE_METERS) {
  return matchPointToLine(coords, lineCoords, maxDistanceMeters) !== null;
}

export function isLineNearLineTurf(line, lineCoords, maxDistanceMeters = LINE_MATCH_TOLERANCE_METERS) {
  return matchLineToLine(line, lineCoords, maxDistanceMeters) !== null;
}
