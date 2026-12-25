// settings.js – Benutzerdefinierbare Warnparameter (Speicherung in localStorage)

"use strict";

import { rawCategories } from './data.js';

export const WARNING_SETTINGS_STORAGE_KEY = 'warningSettings';

export const ALERT_TRIGGER_TYPES = ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD'];
export const JAM_LEVEL_OPTIONS = [1, 2, 3, 4, 5];
export const NOTIFICATION_METHODS = ['sound', 'visual', 'popup', 'desktop'];
export const WARNING_AREA_NAMES = Object.freeze([
  ...new Set(rawCategories.map(category => category.name))
]);

const GENERAL_AREA_SETTINGS = Object.freeze({
  alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
  weather: true,
  jams: Object.freeze([3, 4, 5])
});

export const DEFAULT_WARNING_SETTINGS = Object.freeze({
  areas: Object.freeze({
    'A3 AS Altfeld -> Kohlsberg Nord (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'Bettingen - Altfeld (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 AS Marktheidenfeld -> RA Kohlsberg Nord (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'Rastanlage Spessart Nord - Rohrbrunn (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'Rastanlage Spessart Süd - Kohlsberg Süd (W)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'St 2312': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'Bischbrunn': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD']),
      weather: true,
      jams: Object.freeze([2, 3, 4, 5])
    }),
    'A3 Kohlsberg Süd -> AS Altfeld (Wü)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 AS Altfeld -> AS Bettingen (Wü)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 AS Bettingen -> AS Altfeld (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 Kohlsberg Nord -> Rettungszufahrt (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 Rettungszufahrt -> Spessart Nord (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 Spessart Nord -> AS Rohrbrunn (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 AS Rohrbrunn -> AS Weibersbrunn (F)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 Spessart Süd -> Kohlsberg Süd (Wü)': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
      jams: Object.freeze([3, 4, 5])
    }),
    'A3 AS Rohrbrunn -> Spessart Süd': Object.freeze({
      alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
      weather: true,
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
  for (const areaName of WARNING_AREA_NAMES) {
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
    for (const areaName of WARNING_AREA_NAMES) {
      areas[areaName] = normalizeAreaSettings(rawAreas[areaName], getDefaultAreaSettings(areaName));
    }
    return { areas, methods };
  }

  // Migration alter global gespeicherter Warnparameter: auf alle Bereiche anwenden
  if ('alerts' in raw || 'weather' in raw || 'jams' in raw) {
    const legacyArea = normalizeAreaSettings(raw, getDefaultAreaSettings(WARNING_AREA_NAMES[0]));
    const areas = {};
    for (const areaName of WARNING_AREA_NAMES) {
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

  WARNING_AREA_NAMES.forEach((areaName, index) => {
    const area = normalized.areas[areaName];
    const alerts = area.alerts.map(toJsString).join(', ');
    const jams = area.jams.join(', ');
    const suffix = index < WARNING_AREA_NAMES.length - 1 ? ',' : '';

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
