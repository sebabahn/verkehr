// theme.js – Theme-Verwaltung für Oberfläche und Leaflet-Karte

"use strict";

const html = document.documentElement;
const toggleBtn = document.getElementById('theme-toggle');

const THEME_CONFIG = {
  dark: {
    class: 'dark',
    buttonText: '☀️ Light Mode'
  },
  light: {
    class: 'light',
    buttonText: '🌙 Dark Mode'
  }
};

let currentTheme = 'light';

// ================================================
// Karte aktualisieren, falls sie bereits bereit ist
// ================================================
function updateMapTheme(desiredLayer) {
  const map = window.leafletMap;
  const lightLayer = window.lightTileLayer;
  const darkLayer = window.darkTileLayer;

  if (!map || !lightLayer || !darkLayer) return;

  performLayerSwitch(map, lightLayer, darkLayer, desiredLayer);
}

function performLayerSwitch(map, lightLayer, darkLayer, desiredLayer) {
  try {
    if (desiredLayer === 'dark') {
      if (map.hasLayer(lightLayer)) map.removeLayer(lightLayer);
      if (!map.hasLayer(darkLayer)) map.addLayer(darkLayer);
    } else {
      if (map.hasLayer(darkLayer)) map.removeLayer(darkLayer);
      if (!map.hasLayer(lightLayer)) map.addLayer(lightLayer);
    }
  } catch (e) {
    console.error("Fehler beim Layer-Wechsel:", e);
  }
}

// ================================================
// Theme anwenden
// ================================================
function applyTheme(theme) {
  if (!THEME_CONFIG[theme]) theme = 'light';

  const config = THEME_CONFIG[theme];
  currentTheme = theme;

  html.classList.remove('dark', 'light');
  html.classList.add(config.class);

  if (toggleBtn) {
    toggleBtn.textContent = config.buttonText;
  }

  try {
    localStorage.setItem('theme', theme);
  } catch (error) {
    console.warn('Theme konnte nicht gespeichert werden:', error);
  }

  console.log(`✅ Theme gewechselt zu: ${theme}`);
}

// ================================================
// Toggle-Button + Tastatur
// ================================================
function setupThemeToggle() {
  if (!toggleBtn) return;

  toggleBtn.addEventListener('click', () => {
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    applyTheme(newTheme);
  });
}

// ================================================
// Initialisierung
// ================================================
export function initTheme() {
  let savedTheme;
  try {
    savedTheme = localStorage.getItem('theme');
  } catch (error) {
    console.warn('Theme konnte nicht aus dem Speicher gelesen werden:', error);
  }
  if (!savedTheme) {
    savedTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  applyTheme(savedTheme);
  setupThemeToggle();

  console.log("✅ Theme-System erfolgreich initialisiert");
}

// Automatischer Start
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initTheme);
} else {
  initTheme();
}

// Öffentliche API
window.switchTheme = applyTheme;