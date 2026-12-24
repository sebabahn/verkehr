// locale.js – zentrale Locale- und Datumsformatierung
// Erkennung über navigator.language, optionaler Override per localStorage (Key "userLocale")

"use strict";

const STORAGE_KEY = 'userLocale';
const DEFAULT_LOCALE = 'de-DE';

export function getLocale() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return Intl.getCanonicalLocales(stored)[0];
  } catch (e) {
    // localStorage kann nicht verfügbar oder die gespeicherte Locale ungültig sein
  }
  return globalThis.navigator?.language || DEFAULT_LOCALE;
}

export function setLocale(locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch (e) {
    console.warn('Locale konnte nicht gespeichert werden:', e);
  }
}

export function formatDateTime(value) {
  return new Date(value).toLocaleString(getLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}
