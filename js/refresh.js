// refresh.js – Konfigurierbares und netzwerkadaptives Refresh-Intervall

"use strict";

export const REFRESH_INTERVAL_DEFAULT = 30;
export const REFRESH_INTERVAL_OPTIONS = Object.freeze([15, 30, 60, 120, 300]);
export const REFRESH_INTERVAL_STORAGE_KEY = 'refreshInterval';
export const SLOW_CONNECTION_MIN_INTERVAL = 60;
export const REFRESH_STALE_GRACE_MS = 5000;
export const REFRESH_HEALTH = Object.freeze({
  OK: 'ok',
  UPDATING: 'updating',
  ERROR: 'error'
});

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

// Ein Refresh-Intervall in einen absoluten Zeitstempel (ms) umrechnen.
// Ein absoluter Deadline-Zeitstempel wird gegenüber einem reinen Tick-Zähler bevorzugt,
// weil er die Wand-Uhrzeit respektiert und sich nicht verschiebt, wenn der Browser
// Timer in Hintergrund-Tabs drosselt (weniger als 1 Tick pro Sekunde).
export function computeRefreshDeadline(now, intervalSeconds) {
  const interval = Number(intervalSeconds);
  const safeInterval = Number.isFinite(interval) && interval > 0 ? interval : REFRESH_INTERVAL_DEFAULT;
  return now + safeInterval * 1000;
}

// Verbleibende Millisekunden bis zum Deadline-Zeitstempel (0, wenn bereits erreicht/abgelaufen).
export function getRemainingMs(now, deadline) {
  const remaining = Number(deadline) - Number(now);
  return Number.isFinite(remaining) ? Math.max(0, remaining) : 0;
}

export function refreshHealthLabel(state) {
  if (state === REFRESH_HEALTH.UPDATING) return 'Aktualisierung läuft';
  if (state === REFRESH_HEALTH.ERROR) return 'Automatische Aktualisierung funktioniert nicht';
  return 'Aktualisierung läuft plangerecht';
}

// Zustand des sichtbaren Statuspunkts: gelb während eines laufenden Abrufs,
// grün nach erfolgreichem Refresh mit eingehaltenem Zeitplan, sonst rot.
export function resolveRefreshHealth({
  isLoading = false,
  hasAttemptedRefresh = false,
  lastRefreshOk = false,
  now = Date.now(),
  refreshDeadline = 0,
  online = true
} = {}) {
  if (isLoading || !hasAttemptedRefresh) {
    return REFRESH_HEALTH.UPDATING;
  }
  if (online === false || !lastRefreshOk) {
    return REFRESH_HEALTH.ERROR;
  }

  const deadline = Number(refreshDeadline);
  const timestamp = Number(now);
  if (
    Number.isFinite(deadline) &&
    deadline > 0 &&
    Number.isFinite(timestamp) &&
    timestamp > deadline + REFRESH_STALE_GRACE_MS
  ) {
    return REFRESH_HEALTH.ERROR;
  }

  return REFRESH_HEALTH.OK;
}
