// settings.js – Warnparameter aus config/areas.json (Viewer); Methoden optional lokal

"use strict";

import { rawCategories, getLoadedAreasConfig } from './data.js';

export const WARNING_METHODS_STORAGE_KEY = 'warningNotificationMethods';

export const ALERT_TRIGGER_TYPES = ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD'];
export const JAM_LEVEL_OPTIONS = [1, 2, 3, 4, 5];
export const NOTIFICATION_METHODS = ['sound', 'visual', 'popup', 'desktop'];

export function getWarningAreaNames() {
  return Object.freeze([...new Set(rawCategories.map(category => category.name))]);
}

const LEGACY_WARNING_SETTINGS_KEY = 'warningSettings';

const DEFAULT_NOTIFICATION_METHODS = Object.freeze({
  sound: true,
  visual: true,
  popup: true,
  desktop: true
});

export const WEB_PUSH_SWITCHES = Object.freeze(['accidents', 'hazards', 'reports', 'jams']);

function cloneWebPush(webPush) {
  const source = webPush && typeof webPush === 'object' ? webPush : {};
  const cloned = {};
  for (const key of WEB_PUSH_SWITCHES) {
    cloned[key] = source[key] !== false;
  }
  return cloned;
}

function cloneAreaSettings(area) {
  return {
    alerts: [...area.alerts],
    weather: area.weather,
    jams: [...area.jams],
    irregularities: [...(area.irregularities || [])],
    webPush: cloneWebPush(area.webPush)
  };
}

const FALLBACK_AREA_NOTIFICATIONS = Object.freeze({
  alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
  weather: false,
  jams: Object.freeze([3, 4, 5]),
  irregularities: Object.freeze([]),
  webPush: Object.freeze({
    accidents: true,
    hazards: true,
    reports: true,
    jams: true
  })
});

function webPushFromNotifications(notifications) {
  const source = notifications && typeof notifications === 'object' ? notifications.webPush : null;
  const webPush = {};
  for (const key of WEB_PUSH_SWITCHES) {
    // Fehlende Schalter gelten als an. Nur explizites false schaltet aus.
    webPush[key] = !(source && typeof source === 'object' && source[key] === false);
  }
  return webPush;
}

function areaSettingsFromNotifications(notifications) {
  const source = notifications && typeof notifications === 'object' ? notifications : {};
  const hasAlerts = Object.prototype.hasOwnProperty.call(source, 'alerts');
  const hasJams = Object.prototype.hasOwnProperty.call(source, 'jams');
  const hasIrregularities = Object.prototype.hasOwnProperty.call(source, 'irregularities');

  const alerts = Array.isArray(source.alerts)
    ? source.alerts.filter(value => ALERT_TRIGGER_TYPES.includes(value))
    : hasAlerts
      ? []
      : [...FALLBACK_AREA_NOTIFICATIONS.alerts];
  const jams = Array.isArray(source.jams)
    ? source.jams.map(Number).filter(value => JAM_LEVEL_OPTIONS.includes(value))
    : hasJams
      ? []
      : [...FALLBACK_AREA_NOTIFICATIONS.jams];
  const irregularities = Array.isArray(source.irregularities)
    ? source.irregularities.map(value => String(value))
    : hasIrregularities
      ? []
      : [...FALLBACK_AREA_NOTIFICATIONS.irregularities];
  const weather = typeof source.weather === 'boolean'
    ? source.weather
    : FALLBACK_AREA_NOTIFICATIONS.weather;

  return {
    alerts,
    weather,
    jams,
    irregularities,
    webPush: webPushFromNotifications(source)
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
    const legacy = localStorage.getItem(LEGACY_WARNING_SETTINGS_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      if (parsed?.methods) {
        return normalizeMethods(parsed.methods);
      }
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
    localStorage.removeItem(LEGACY_WARNING_SETTINGS_KEY);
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

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function sanitizeDraftArea(raw, fallback) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const alerts = Array.isArray(source.alerts)
    ? source.alerts.filter(value => ALERT_TRIGGER_TYPES.includes(value))
    : [...fallback.alerts];
  const jams = Array.isArray(source.jams)
    ? source.jams.map(Number).filter(value => JAM_LEVEL_OPTIONS.includes(value))
    : [...fallback.jams];
  const weather = typeof source.weather === 'boolean' ? source.weather : fallback.weather;
  const webPushSource = source.webPush && typeof source.webPush === 'object'
    ? source.webPush
    : fallback.webPush;

  return {
    alerts,
    weather,
    jams,
    irregularities: [...(fallback.irregularities || [])],
    webPush: cloneWebPush(webPushSource)
  };
}

/**
 * Draft-Bereiche für den Dialog-Export. Live-Alarme nutzen weiter normalizeWarningSettings().
 * irregularities kommen immer aus der geladenen Config, nicht aus der Matrix.
 */
export function resolveDraftWarningAreas(draftAreas) {
  const liveAreas = buildAreasFromConfig();
  const source = draftAreas && typeof draftAreas === 'object' && !Array.isArray(draftAreas)
    ? draftAreas
    : null;
  const areas = {};
  for (const areaName of getWarningAreaNames()) {
    const fallback = liveAreas[areaName];
    areas[areaName] = source && source[areaName]
      ? sanitizeDraftArea(source[areaName], fallback)
      : cloneAreaSettings(fallback);
  }
  return areas;
}

function overlayDraftNotifications(area, draft) {
  if (!area || typeof area !== 'object') return;
  const notifications = area.notifications && typeof area.notifications === 'object' && !Array.isArray(area.notifications)
    ? area.notifications
    : {};
  notifications.alerts = [...draft.alerts];
  notifications.jams = [...draft.jams];
  if (!Array.isArray(notifications.irregularities)) {
    notifications.irregularities = [...(draft.irregularities || [])];
  }
  notifications.weather = draft.weather === true;
  const existingPush = notifications.webPush && typeof notifications.webPush === 'object' && !Array.isArray(notifications.webPush)
    ? notifications.webPush
    : {};
  for (const key of WEB_PUSH_SWITCHES) {
    existingPush[key] = draft.webPush[key] !== false;
  }
  notifications.webPush = existingPush;
  area.notifications = notifications;
}

/**
 * Exportiert den aktuellen Matrix-Entwurf als JSON für config/areas.json.
 * Geometrie, Namen, irregularities und unbekannte Felder bleiben aus der geladenen Datei.
 */
export function serializeWarningSettings(settings) {
  const loaded = getLoadedAreasConfig();
  if (!loaded || typeof loaded !== 'object') {
    throw new Error('areas-Konfiguration ist nicht geladen.');
  }

  const cloned = cloneJson(loaded);
  const draftAreas = resolveDraftWarningAreas(settings?.areas);
  const areas = Array.isArray(cloned.areas) ? cloned.areas : [];
  for (const area of areas) {
    const draft = area && typeof area.name === 'string' ? draftAreas[area.name] : null;
    if (draft) overlayDraftNotifications(area, draft);
  }

  return `${JSON.stringify(cloned, null, 2)}\n`;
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

export function getDefaultWarningSettings() {
  return normalizeWarningSettings(null);
}

/** @deprecated Nutze getWarningAreaNames() – nach loadAreasConfig() aktuell */
export const WARNING_AREA_NAMES = getWarningAreaNames();

/**
 * Abwärtskompatibilität: in Node mit vorab geladener Config gültig; im Browser nach
 * loadAreasConfig() getDefaultWarningSettings() oder getWarningSettings() nutzen.
 */
export const DEFAULT_WARNING_SETTINGS = getDefaultWarningSettings();
export const WARNING_SETTINGS_STORAGE_KEY = WARNING_METHODS_STORAGE_KEY;