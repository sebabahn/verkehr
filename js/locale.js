// locale.js – zentrale Locale- und Datumsformatierung
// Erkennung über navigator.language, optionaler Override per localStorage (Key "userLocale")

"use strict";

const STORAGE_KEY = 'userLocale';
const DEFAULT_LOCALE = 'de-DE';

function canonicalLocale(locale) {
  if (typeof locale !== 'string' || locale.trim() === '') return null;

  try {
    return Intl.getCanonicalLocales(locale)[0] ?? null;
  } catch (e) {
    return null;
  }
}

export function getLocale() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const validStoredLocale = canonicalLocale(stored);
    if (validStoredLocale) return validStoredLocale;
  } catch (e) {
    // localStorage kann in Privatmodus o. Ä. nicht verfügbar sein
  }

  const browserLocale = typeof navigator === 'undefined'
    ? null
    : canonicalLocale(navigator.language);
  return browserLocale || DEFAULT_LOCALE;
}

export function setLocale(locale) {
  const validLocale = canonicalLocale(locale);
  if (!validLocale) return;

  try {
    localStorage.setItem(STORAGE_KEY, validLocale);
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
