// refresh.js – Konfigurierbares und netzwerkadaptives Refresh-Intervall

"use strict";

export const REFRESH_INTERVAL_DEFAULT = 30;
export const REFRESH_INTERVAL_OPTIONS = Object.freeze([15, 30, 60, 120, 300]);
export const REFRESH_INTERVAL_STORAGE_KEY = 'refreshInterval';
export const SLOW_CONNECTION_MIN_INTERVAL = 60;

function getDefaultStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function getDefaultConnection() {
  try {
    return globalThis.navigator?.connection;
  } catch {
    return undefined;
  }
}

export function normalizeRefreshInterval(value) {
  if (typeof value === 'string') {
    return REFRESH_INTERVAL_OPTIONS.find(option => String(option) === value) ?? null;
  }
  if (Number.isInteger(value) && REFRESH_INTERVAL_OPTIONS.includes(value)) {
    return value;
  }
  return null;
}

export function getConfiguredRefreshInterval(storage = getDefaultStorage()) {
  try {
    const storedValue = storage?.getItem(REFRESH_INTERVAL_STORAGE_KEY);
    const parsedValue = normalizeRefreshInterval(storedValue);
    if (parsedValue !== null) {
      return parsedValue;
    }
  } catch (error) {
    console.warn("Refresh-Intervall konnte nicht aus dem Speicher gelesen werden:", error);
  }
  return REFRESH_INTERVAL_DEFAULT;
}

export function saveConfiguredRefreshInterval(seconds, storage = getDefaultStorage()) {
  const normalized = normalizeRefreshInterval(seconds);
  if (normalized === null) {
    return false;
  }

  try {
    if (!storage) {
      return false;
    }
    storage.setItem(REFRESH_INTERVAL_STORAGE_KEY, String(normalized));
    return true;
  } catch (error) {
    console.warn("Refresh-Intervall konnte nicht im Speicher abgelegt werden:", error);
    return false;
  }
}

export function getAdaptiveRefreshInterval(configuredInterval = REFRESH_INTERVAL_DEFAULT, connection = getDefaultConnection()) {
  const baseInterval = normalizeRefreshInterval(configuredInterval) ?? REFRESH_INTERVAL_DEFAULT;
  if (connection?.effectiveType === 'slow-2g') {
    return Math.max(baseInterval, SLOW_CONNECTION_MIN_INTERVAL);
  }
  return baseInterval;
}
