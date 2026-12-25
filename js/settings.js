// settings.js – Benutzerdefinierbare Warnparameter (Speicherung in localStorage)

"use strict";

export const WARNING_SETTINGS_STORAGE_KEY = 'warningSettings';

export const ALERT_TRIGGER_TYPES = ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'CONSTRUCTION', 'HAZARD'];
export const JAM_LEVEL_OPTIONS = [1, 2, 3, 4, 5];
export const NOTIFICATION_METHODS = ['sound', 'visual', 'popup', 'desktop'];

export const DEFAULT_WARNING_SETTINGS = Object.freeze({
  alerts: Object.freeze(['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD']),
  weather: false,
  jams: Object.freeze([3, 4, 5]),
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

export function normalizeWarningSettings(raw) {
  const fallback = {
    alerts: [...DEFAULT_WARNING_SETTINGS.alerts],
    weather: DEFAULT_WARNING_SETTINGS.weather,
    jams: [...DEFAULT_WARNING_SETTINGS.jams],
    methods: { ...DEFAULT_WARNING_SETTINGS.methods }
  };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;

  const alerts = uniqueAllowed(raw.alerts, ALERT_TRIGGER_TYPES);
  const jams = uniqueAllowed(raw.jams, JAM_LEVEL_OPTIONS);
  const rawMethods = raw.methods && typeof raw.methods === 'object' ? raw.methods : {};

  return {
    alerts: alerts ?? fallback.alerts,
    weather: typeof raw.weather === 'boolean' ? raw.weather : fallback.weather,
    jams: jams ?? fallback.jams,
    methods: {
      sound: typeof rawMethods.sound === 'boolean' ? rawMethods.sound : fallback.methods.sound,
      visual: typeof rawMethods.visual === 'boolean' ? rawMethods.visual : fallback.methods.visual,
      popup: typeof rawMethods.popup === 'boolean' ? rawMethods.popup : fallback.methods.popup,
      desktop: typeof rawMethods.desktop === 'boolean' ? rawMethods.desktop : fallback.methods.desktop
    }
  };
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

export function serializeWarningSettings(settings) {
  const normalized = normalizeWarningSettings(settings);
  const alerts = normalized.alerts.map(value => `'${value}'`).join(', ');
  const jams = normalized.jams.join(', ');

  return [
    'export const DEFAULT_WARNING_SETTINGS = Object.freeze({',
    `  alerts: Object.freeze([${alerts}]),`,
    `  weather: ${normalized.weather},`,
    `  jams: Object.freeze([${jams}]),`,
    '  methods: Object.freeze({',
    `    sound: ${normalized.methods.sound},`,
    `    visual: ${normalized.methods.visual},`,
    `    popup: ${normalized.methods.popup},`,
    `    desktop: ${normalized.methods.desktop}`,
    '  })',
    '});'
  ].join('\n');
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
