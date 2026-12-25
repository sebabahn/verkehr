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
    const cleaned = wktString.replace('POLYGON((', '').replace('))', '').trim();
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