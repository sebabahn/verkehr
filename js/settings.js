// settings.js – Benutzerdefinierbare Warnparameter (Speicherung in localStorage)

"use strict";

import { rawCategories } from './data.js';

export const WARNING_SETTINGS_STORAGE_KEY = 'warningSettings';

export const ALERT_TRIGGER_TYPES = ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD'];
export const JAM_LEVEL_OPTIONS = [1, 2, 3, 4, 5];
export const NOTIFICATION_METHODS = ['sound', 'visual', 'popup', 'desktop'];
export function getWarningAreaNames() {
  return Object.freeze([...new Set(rawCategories.map(category => category.name))]);
}

/** @deprecated Nutze getWarningAreaNames() nach loadAreasConfig() */
export const WARNING_AREA_NAMES = getWarningAreaNames();

const GENERAL_AREA_SETTINGS = Object.freeze({
  alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
  weather: true,
  jams: Object.freeze([3, 4, 5])
});

export const DEFAULT_WARNING_SETTINGS = Object.freeze({
  areas: Object.freeze({
    'A3 (Wü) Rastanlage Spessart Süd - Kohlsberg Süd': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'Bischbrunn': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD']),
      weather: true,
      jams: Object.freeze([1, 2, 3, 4, 5])
    }),
    'A3 (Wü) Kohlsberg Süd -> AS Altfeld': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 (Wü) AS Altfeld -> AS Bettingen': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 (F) Rettungszufahrt -> Spessart Nord': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'A3 (F) AS Rohrbrunn -> AS Weibersbrunn': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([5])
    }),
    'A3 (Wü) Spessart Süd -> Kohlsberg Süd': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'A3 (F) AS Bettingen -> AS Altfeld': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([5])
    }),
    'A3 (F) Spessart Nord -> AS Rohrbrunn': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'A3 (Wü) AS Rohrbrunn -> Spessart Süd': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([5])
    }),
    'A3 (F) Kohlsberg Nord -> Rettungszufahrt': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'St2312 Rohrbrunn - Bischbrunn': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([3, 4, 5])
    }),
    'St2312 Oberndorf': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([3, 4, 5])
    }),
    'St2312 Esselbach': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'Michelrieth': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'Steinmark': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'A3 (F) AS Altfeld -> Kohlsberg Nord': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'A3 (F) PP Kohlsberg Nord': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([4, 5])
    }),
    'A3 (Wü) PP Kohlsberg Süd': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM']),
      weather: false,
      jams: Object.freeze([3, 4, 5])
    }),
    'Andere': Object.freeze({
      alerts: Object.freeze(['ACCIDENT']),
      weather: false,
      jams: Object.freeze([])
    })
  }),
  methods: Object.freeze({
    sound: true,
    visual: true,
    popup: true,
    desktop: true
  })
});

const WEATHER_SUBTYPE_PREFIX = 'HAZARD_WEATHER';
const WEATHER_SUBTYPES = ['HAZARD_ON_ROAD_ICE'];

function uniqueAllowed(values, allowed) {
  if (!Array.isArray(values)) return null;

  const result = [];
  for (const value of values) {
    if (allowed.includes(value) && !result.includes(value)) {
      result.push(value);
    }
  }
  return result;
}

function normalizeAreaSettings(rawArea, fallbackArea) {
  if (!rawArea || typeof rawArea !== 'object' || Array.isArray(rawArea)) {
    return cloneAreaSettings(fallbackArea);
  }

  const alerts = uniqueAllowed(rawArea.alerts, ALERT_TRIGGER_TYPES);
  const jams = uniqueAllowed(rawArea.jams, JAM_LEVEL_OPTIONS);

  return {
    alerts: alerts ?? [...fallbackArea.alerts],
    weather: typeof rawArea.weather === 'boolean' ? rawArea.weather : fallbackArea.weather,
    jams: jams ?? [...fallbackArea.jams]
  };
}

function cloneAreaSettings(area) {
  return {
    alerts: [...area.alerts],
    weather: area.weather,
    jams: [...area.jams]
  };
}

function getDefaultAreaSettings(areaName) {
  return DEFAULT_WARNING_SETTINGS.areas[areaName] || GENERAL_AREA_SETTINGS;
}

function canonicalAreaName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s*(?:->|→|–|—|-)\s*/g, ' ')
    .replace(/\s+/g, ' ');
}

function directionOf(name) {
  const match = String(name || '').trim().match(/\((f|w|wü|wu|wue)\)\s*$/i);
  if (!match) return null;
  return match[1].toLowerCase().replace('wue', 'wü').replace('wu', 'wü');
}

function areaTokens(name) {
  return canonicalAreaName(name)
    .replace(/[()]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function findSimilarStoredKey(rawKeys, usedKeys, areaName) {
  const tokens = new Set(areaTokens(areaName));
  const direction = directionOf(areaName);
  let bestKey = null;
  let bestScore = 0;
  let tied = false;

  for (const key of rawKeys) {
    if (usedKeys.has(key)) continue;
    const keyDirection = directionOf(key);
    if (direction && keyDirection && direction !== keyDirection) continue;
    const keyTokens = new Set(areaTokens(key));
    let intersection = 0;
    for (const token of tokens) {
      if (keyTokens.has(token)) intersection++;
    }
    const union = tokens.size + keyTokens.size - intersection;
    const score = union > 0 ? intersection / union : 0;
    if (score > bestScore + 1e-9) {
      bestScore = score;
      bestKey = key;
      tied = false;
    } else if (bestKey && Math.abs(score - bestScore) < 1e-9) {
      tied = true;
    }
  }

  if (bestKey && !tied && bestScore >= 0.65) {
    usedKeys.add(bestKey);
    return bestKey;
  }
  return null;
}

function findStoredArea(rawAreas, rawKeys, usedKeys, areaName, index, allowPositional) {
  if (Object.prototype.hasOwnProperty.call(rawAreas, areaName) && !usedKeys.has(areaName)) {
    usedKeys.add(areaName);
    return rawAreas[areaName];
  }

  const canonical = canonicalAreaName(areaName);
  const fuzzyMatches = rawKeys.filter(key => !usedKeys.has(key) && canonicalAreaName(key) === canonical);
  if (fuzzyMatches.length === 1) {
    usedKeys.add(fuzzyMatches[0]);
    return rawAreas[fuzzyMatches[0]];
  }

  const similarKey = findSimilarStoredKey(rawKeys, usedKeys, areaName);
  if (similarKey !== null) {
    return rawAreas[similarKey];
  }

  if (allowPositional) {
    const candidateKey = rawKeys[index];
    if (candidateKey !== undefined && !usedKeys.has(candidateKey)) {
      usedKeys.add(candidateKey);
      return rawAreas[candidateKey];
    }
  }

  return undefined;
}

function normalizeMethods(rawMethods, fallbackMethods) {
  const source = rawMethods && typeof rawMethods === 'object' && !Array.isArray(rawMethods) ? rawMethods : {};
  const methods = {};
  for (const key of NOTIFICATION_METHODS) {
    methods[key] = typeof source[key] === 'boolean' ? source[key] : fallbackMethods[key];
  }
  return methods;
}

export function normalizeWarningSettings(raw) {
  const defaultAreas = {};
  for (const areaName of getWarningAreaNames()) {
    defaultAreas[areaName] = cloneAreaSettings(getDefaultAreaSettings(areaName));
  }

  const fallback = {
    areas: defaultAreas,
    methods: { ...DEFAULT_WARNING_SETTINGS.methods }
  };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;

  const methods = normalizeMethods(raw.methods, fallback.methods);
  const rawAreas = raw.areas && typeof raw.areas === 'object' && !Array.isArray(raw.areas) ? raw.areas : null;

  if (rawAreas) {
    const areas = {};
    const rawKeys = Object.keys(rawAreas);
    const usedKeys = new Set();
    // Umbenannte Bereiche behalten ihre gespeicherten Warnparameter über
    // Schreibweisen-Abgleich bzw. Positionszuordnung bei gleicher Bereichsanzahl.
    const areaNames = getWarningAreaNames();
    const allowPositional = rawKeys.length === areaNames.length;
    areaNames.forEach((areaName, index) => {
      const storedArea = findStoredArea(rawAreas, rawKeys, usedKeys, areaName, index, allowPositional);
      areas[areaName] = normalizeAreaSettings(storedArea, getDefaultAreaSettings(areaName));
    });
    return { areas, methods };
  }

  // Migration alter global gespeicherter Warnparameter: auf alle Bereiche anwenden
  if ('alerts' in raw || 'weather' in raw || 'jams' in raw) {
    const areaNames = getWarningAreaNames();
    const legacyArea = normalizeAreaSettings(raw, getDefaultAreaSettings(areaNames[0]));
    const areas = {};
    for (const areaName of areaNames) {
      areas[areaName] = cloneAreaSettings(legacyArea);
    }
    return { areas, methods };
  }

  return { areas: fallback.areas, methods };
}

export function getWarningSettings() {
  try {
    const stored = localStorage.getItem(WARNING_SETTINGS_STORAGE_KEY);
    if (stored !== null && stored !== '') {
      return normalizeWarningSettings(JSON.parse(stored));
    }
  } catch (error) {
    console.warn('Warnparameter konnten nicht aus dem Speicher gelesen werden:', error);
  }
  return normalizeWarningSettings(null);
}

export function saveWarningSettings(settings) {
  const normalized = normalizeWarningSettings(settings);
  try {
    localStorage.setItem(WARNING_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    console.warn('Warnparameter konnten nicht gespeichert werden:', error);
  }
  return normalized;
}

export function resetWarningSettings() {
  try {
    localStorage.removeItem(WARNING_SETTINGS_STORAGE_KEY);
  } catch (error) {
    console.warn('Warnparameter konnten nicht zurückgesetzt werden:', error);
  }
  return normalizeWarningSettings(null);
}

export function isWeatherAlert(item) {
  if (!item || item.type !== 'HAZARD') return false;

  const subtype = typeof item.subtype === 'string' ? item.subtype.trim().toUpperCase() : '';
  return subtype.startsWith(WEATHER_SUBTYPE_PREFIX) || WEATHER_SUBTYPES.includes(subtype);
}

function toJsString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

export function serializeWarningSettings(settings) {
  const normalized = normalizeWarningSettings(settings);
  const lines = [
    'export const DEFAULT_WARNING_SETTINGS = Object.freeze({',
    '  areas: Object.freeze({'
  ];

  const areaNames = getWarningAreaNames();
  areaNames.forEach((areaName, index) => {
    const area = normalized.areas[areaName];
    const alerts = area.alerts.map(toJsString).join(', ');
    const jams = area.jams.join(', ');
    const suffix = index < areaNames.length - 1 ? ',' : '';

    lines.push(`    ${toJsString(areaName)}: Object.freeze({`);
    lines.push(`      alerts: Object.freeze([${alerts}]),`);
    lines.push(`      weather: ${area.weather},`);
    lines.push(`      jams: Object.freeze([${jams}])`);
    lines.push(`    })${suffix}`);
  });

  lines.push('  }),');
  lines.push('  methods: Object.freeze({');
  lines.push(`    sound: ${normalized.methods.sound},`);
  lines.push(`    visual: ${normalized.methods.visual},`);
  lines.push(`    popup: ${normalized.methods.popup},`);
  lines.push(`    desktop: ${normalized.methods.desktop}`);
  lines.push('  })');
  lines.push('});');

  return lines.join('\n');
}

export async function copyWarningSettingsToClipboard(settings) {
  const text = serializeWarningSettings(settings);
  const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : null;

  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(text);
      return text;
    } catch (error) {
      // Fallback für Browser ohne Clipboard-Berechtigung
    }
  }

  if (typeof document !== 'undefined' &&
      typeof document.createElement === 'function' &&
      typeof document.execCommand === 'function' &&
      document.body) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }
    textarea.remove();
    if (copied) return text;
  }

  const error = new Error('Kopieren in die Zwischenablage ist nicht möglich.');
  error.code = 'clipboard_unavailable';
  throw error;
}
