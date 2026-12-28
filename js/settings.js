// settings.js – Warnparameter aus config/areas.json (Viewer); Methoden optional lokal

"use strict";

import { rawCategories } from './data.js';

export const WARNING_METHODS_STORAGE_KEY = 'warningNotificationMethods';

export const ALERT_TRIGGER_TYPES = ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD'];
export const JAM_LEVEL_OPTIONS = [1, 2, 3, 4, 5];
export const NOTIFICATION_METHODS = ['sound', 'visual', 'popup', 'desktop'];

export function getWarningAreaNames() {
  return Object.freeze([...new Set(rawCategories.map(category => category.name))]);
}

/** @deprecated Nutze getWarningAreaNames() nach loadAreasConfig() */
export const WARNING_AREA_NAMES = getWarningAreaNames();

const DEFAULT_NOTIFICATION_METHODS = Object.freeze({
  sound: true,
  visual: true,
  popup: true,
  desktop: true
});

function cloneAreaSettings(area) {
  return {
    alerts: [...area.alerts],
    weather: area.weather,
    jams: [...area.jams],
    irregularities: [...(area.irregularities || [])]
  };
}

function areaSettingsFromNotifications(notifications) {
  const source = notifications && typeof notifications === 'object' ? notifications : {};
  const alerts = Array.isArray(source.alerts)
    ? source.alerts.filter(value => ALERT_TRIGGER_TYPES.includes(value))
    : [];
  const jams = Array.isArray(source.jams)
    ? source.jams.map(Number).filter(value => JAM_LEVEL_OPTIONS.includes(value))
    : [];
  const irregularities = Array.isArray(source.irregularities)
  ? source.irregularities.map(value => String(value))
    : [];

  return {
    alerts,
    weather: false,
    jams,
    irregularities
  };
}

function buildAreasFromConfig() {
  const areas = {};
  for (const category of rawCategories) {
    areas[category.name] = areaSettingsFromNotifications(category.notifications);
  }
  return areas;
}

function normalizeMethods(rawMethods) {
  const source = rawMethods && typeof rawMethods === 'object' && !Array.isArray(rawMethods) ? rawMethods : {};
  const methods = {};
  for (const key of NOTIFICATION_METHODS) {
    methods[key] = typeof source[key] === 'boolean' ? source[key] : DEFAULT_NOTIFICATION_METHODS[key];
  }
  return methods;
}

function loadStoredMethods() {
  try {
    const stored = localStorage.getItem(WARNING_METHODS_STORAGE_KEY);
    if (stored) {
      return normalizeMethods(JSON.parse(stored));
    }
  } catch (error) {
    console.warn('Benachrichtigungs-Methoden konnten nicht gelesen werden:', error);
  }
  return { ...DEFAULT_NOTIFICATION_METHODS };
}

export function normalizeWarningSettings(raw) {
  const areas = buildAreasFromConfig();
  const methods = normalizeMethods(raw?.methods);
  return { areas, methods };
}

export function getWarningSettings() {
  return normalizeWarningSettings({ methods: loadStoredMethods() });
}

export function saveWarningSettings(settings) {
  const normalized = normalizeWarningSettings(settings);
  try {
    localStorage.setItem(WARNING_METHODS_STORAGE_KEY, JSON.stringify(normalized.methods));
  } catch (error) {
    console.warn('Benachrichtigungs-Methoden konnten nicht gespeichert werden:', error);
  }
  return normalized;
}

export function resetWarningSettings() {
  try {
    localStorage.removeItem(WARNING_METHODS_STORAGE_KEY);
  } catch (error) {
    console.warn('Benachrichtigungs-Methoden konnten nicht zurückgesetzt werden:', error);
  }
  return normalizeWarningSettings(null);
}

export function canonicalAreaName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s*(?:->|→|–|—|-)\s*/g, ' ')
    .replace(/\s+/g, ' ');
}

const WEATHER_SUBTYPE_PREFIX = 'HAZARD_WEATHER';
const WEATHER_SUBTYPES = ['HAZARD_ON_ROAD_ICE'];

export function isWeatherAlert(item) {
  if (!item || item.type !== 'HAZARD') return false;

  const subtype = typeof item.subtype === 'string' ? item.subtype.trim().toUpperCase() : '';
  return subtype.startsWith(WEATHER_SUBTYPE_PREFIX) || WEATHER_SUBTYPES.includes(subtype);
}

function toJsString(value) {
  return `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/**
 * Exportiert die aktuellen Regeln als Codeblock (kompatibel zu früheren Workflows;
 * Werte stammen aus config/areas.json).
 */
export function serializeWarningSettings(settings) {
  const normalized = normalizeWarningSettings(settings);
  const lines = [
    '// Regeln aus config/areas.json – zum Aktualisieren per Pull Request eintragen',
    'export const DEFAULT_WARNING_SETTINGS = Object.freeze({',
    '  areas: Object.freeze({'
  ];

  const areaNames = getWarningAreaNames();
  areaNames.forEach((areaName, index) => {
    const area = normalized.areas[areaName];
    const alerts = area.alerts.map(toJsString).join(', ');
    const jams = area.jams.join(', ');
    const irregularities = (area.irregularities || []).map(toJsString).join(', ');
    const suffix = index < areaNames.length - 1 ? ',' : '';

    lines.push(`    ${toJsString(areaName)}: Object.freeze({`);
    lines.push(`      alerts: Object.freeze([${alerts}]),`);
    lines.push(`      weather: ${area.weather},`);
    lines.push(`      jams: Object.freeze([${jams}]),`);
    lines.push(`      irregularities: Object.freeze([${irregularities}])`);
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
      // Fallback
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

function defaultWarningSettingsSnapshot() {
  return normalizeWarningSettings(null);
}

// Abwärtskompatibilität für bestehende Imports/Tests (ohne localStorage-Zugriff beim Import)
export const DEFAULT_WARNING_SETTINGS = defaultWarningSettingsSnapshot();
export const WARNING_SETTINGS_STORAGE_KEY = WARNING_METHODS_STORAGE_KEY;