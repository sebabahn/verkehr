// coverage-settings.js – Benutzerdefinierbare Coverage-Bereiche (Speicherung in localStorage)

"use strict";

export const COVERAGE_SETTINGS_STORAGE_KEY = 'coverageSettings';

export const DEFAULT_COVERAGE_POLYGON = "POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))";

export function normalizeCoverageSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { polygon: DEFAULT_COVERAGE_POLYGON };
  }

  const polygon = typeof raw.polygon === 'string' && raw.polygon.trim() !== ''
    ? raw.polygon.trim()
    : DEFAULT_COVERAGE_POLYGON;

  return { polygon };
}

export function getCoverageSettings() {
  try {
    const stored = localStorage.getItem(COVERAGE_SETTINGS_STORAGE_KEY);
    if (stored !== null && stored !== '') {
      return normalizeCoverageSettings(JSON.parse(stored));
    }
  } catch (error) {
    console.warn('Coverage-Konfiguration konnte nicht gelesen werden:', error);
  }
  return normalizeCoverageSettings(null);
}

export function saveCoverageSettings(settings) {
  const normalized = normalizeCoverageSettings(settings);
  try {
    localStorage.setItem(COVERAGE_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    console.warn('Coverage-Konfiguration konnte nicht gespeichert werden:', error);
  }
  return normalized;
}

export function resetCoverageSettings() {
  try {
    localStorage.removeItem(COVERAGE_SETTINGS_STORAGE_KEY);
  } catch (error) {
    console.warn('Coverage-Konfiguration konnte nicht zurückgesetzt werden:', error);
  }
  return normalizeCoverageSettings(null);
}
