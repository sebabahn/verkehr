/// data.js – Waze-URL, areas-Loader und Übersetzungen

"use strict";

export const WAZE_URL = 'proxy.php';

export let bigPolygonWKT = '';
export let rawCategories = [];

let areasConfigCache = null;
let areasConfigPromise = null;

function applyAreasConfig(config) {
  bigPolygonWKT = typeof config?.bigPolygonWKT === 'string' ? config.bigPolygonWKT : '';
  rawCategories = Array.isArray(config?.areas) ? config.areas : [];
  areasConfigCache = config;
}

const isNodeRuntime = typeof process !== 'undefined' && Boolean(process.versions?.node);

if (isNodeRuntime) {
  try {
    const [{ readFileSync }, { dirname, join }, { fileURLToPath }] = await Promise.all([
      import('node:fs'),
      import('node:path'),
      import('node:url')
    ]);
    const configPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'config', 'areas.json');
    applyAreasConfig(JSON.parse(readFileSync(configPath, 'utf8')));
  } catch (error) {
    console.warn('areas-Konfiguration konnte in Node nicht vorab geladen werden:', error);
  }
}

/**
 * Lädt config/areas.json und aktualisiert rawCategories/bigPolygonWKT.
 */
export async function loadAreasConfig() {
  if (areasConfigCache) {
    return areasConfigCache;
  }
  if (areasConfigPromise) {
    return areasConfigPromise;
  }

  areasConfigPromise = (async () => {
    const response = await fetch('config/areas.json', { cache: 'no-store' });
    if (!response.ok) {
      const error = new Error('areas-Konfiguration konnte nicht geladen werden');
      error.code = 'areas_config_load_failed';
      throw error;
    }
    const config = await response.json();
    applyAreasConfig(config);
    return config;
  })();

  try {
    return await areasConfigPromise;
  } catch (error) {
    areasConfigPromise = null;
    throw error;
  }
}

export async function loadAreas() {
  const config = await loadAreasConfig();
  return config.areas;
}

/**
 * Geladene areas.json (inkl. unbekannter Felder). Für den GitHub-Export der Warnmatrix.
 */
export function getLoadedAreasConfig() {
  return areasConfigCache;
}

export const jamLevelsTrans = {
    1: "Zähfließender Verkehr",
    2: "Mäßiger Stau",
    3: "Starker Stau",
    4: "Stillstand",
    5: "Sperrung"
};

export const alertTypesTrans = {
    "HAZARD": "Gefahr",
    "JAM": "Stau",
    "ACCIDENT": "Unfall",
    "ROAD_CLOSED": "Sperrung",
    "CONSTRUCTION": "Baustelle"
};

export const alertSubtypesTrans = {
    "ACCIDENT_MINOR": "Leichter Unfall",
    "ACCIDENT_MAJOR": "Schwerer Unfall",
    "JAM_MODERATE_TRAFFIC": "Mäßiger Stau",
    "JAM_HEAVY_TRAFFIC": "Starker Stau",
    "JAM_STAND_STILL_TRAFFIC": "Stillstand",
    "JAM_LIGHT_TRAFFIC": "Zähfließender Verkehr",
    "HAZARD_ON_ROAD": "Gefahr auf der Straße",
    "HAZARD_ON_SHOULDER": "Gefahr am Straßenrand",
    "HAZARD_WEATHER": "Witterungsbedingte Gefahr",
    "HAZARD_ON_ROAD_OBJECT": "Gegenstände auf der Fahrbahn",
    "HAZARD_ON_ROAD_POT_HOLE": "Schlagloch auf der Fahrbahn",
    "HAZARD_ON_ROAD_ROAD_KILL": "Totes Tier auf der Fahrbahn",
    "HAZARD_ON_SHOULDER_CAR_STOPPED": "Stehendes Fahrzeug am Straßenrand",
    "HAZARD_ON_SHOULDER_ANIMALS": "Totes Tier am Straßenrand",
    "HAZARD_ON_SHOULDER_MISSING_SIGN": "Fehlendes Verkehrszeichen",
    "HAZARD_WEATHER_FOG": "Nebelwarnung",
    "HAZARD_WEATHER_HAIL": "Hagelwarnung",
    "HAZARD_WEATHER_HEAVY_RAIN": "Starkregenwarnung",
    "HAZARD_WEATHER_HEAVY_SNOW": "Starker Schneefall",
    "HAZARD_WEATHER_FLOOD": "Überflutungsgefahr",
    "HAZARD_WEATHER_MONSOON": "Monsoonwarnung",
    "HAZARD_WEATHER_TORNADO": "Tornadowarnung",
    "HAZARD_WEATHER_HEAT_WAVE": "Hitzewarnung",
    "HAZARD_WEATHER_HURRICANE": "Hurrikanwarnung",
    "HAZARD_WEATHER_FREEZING_RAIN": "Gefahr vor gefrierendem Regen",
    "HAZARD_ON_ROAD_LANE_CLOSED": "Gesperrte Spur",
    "HAZARD_ON_ROAD_OIL": "Ölspur",
    "HAZARD_ON_ROAD_ICE": "Blitzeiswarnung",
    "HAZARD_ON_ROAD_CONSTRUCTION": "Baustelle",
    "HAZARD_ON_ROAD_CAR_STOPPED": "Stehendes Fahrzeug auf der Fahrbahn",
    "HAZARD_ON_ROAD_TRAFFIC_LIGHT_FAULT": "Defekte Ampelanlage",
    "HAZARD_ON_ROAD_EMERGENCY_VEHICLE": "Einsatzfahrzeuge auf der Fahrbahn",
    "ROAD_CLOSED_HAZARD": "Sperrung durch Gefahr auf der Straße",
    "ROAD_CLOSED_CONSTRUCTION": "Sperrung durch Baustelle",
    "ROAD_CLOSED_EVENT": "Sperrung durch Veranstaltung"
};

export const irrTypesTrans = {
    "SMALL": "Kleine Verkehrsstörung",
    "MEDIUM": "Mittlere Verkehrsstörung",
    "LARGE": "Große Verkehrsstörung",
    "HUGE": "Außergewöhnliche Verkehrsstörung"
};