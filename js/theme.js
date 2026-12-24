// theme.js – Optimierte Version mit Warte-Logik für Leaflet Map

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

  localStorage.setItem('theme', theme);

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
  let savedTheme = localStorage.getItem('theme');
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