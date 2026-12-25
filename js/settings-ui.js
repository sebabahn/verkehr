// settings-ui.js – Einstellungsdialog für Warnparameter

"use strict";

import { jamLevelsTrans } from './data.js';
import {
  ALERT_TRIGGER_TYPES,
  JAM_LEVEL_OPTIONS,
  NOTIFICATION_METHODS,
  copyWarningSettingsToClipboard,
  getWarningSettings,
  normalizeWarningSettings,
  saveWarningSettings,
  resetWarningSettings
} from './settings.js';

const ALERT_LABELS = {
  ACCIDENT: 'Unfall',
  ROAD_CLOSED: 'Sperrung',
  JAM: 'Stau (Meldung)',
  CONSTRUCTION: 'Baustelle',
  HAZARD: 'Gefahr (sonstige)'
};

const METHOD_LABELS = {
  sound: 'Akustischer Alarm (3× Piep)',
  visual: 'Visueller Alarm (roter Bildschirm-Blitz)',
  popup: 'Popup auf dem Dashboard',
  desktop: 'Desktop-Benachrichtigung'
};

export function getWarningSettingsOptions() {
  return {
    alerts: ALERT_TRIGGER_TYPES.map(value => ({
      value,
      label: ALERT_LABELS[value] || value
    })),
    weather: { value: 'weather', label: 'Schlechtes Wetter' },
    jams: JAM_LEVEL_OPTIONS.map(value => ({
      value,
      label: `Level ${value} – ${jamLevelsTrans[value] || value}`
    })),
    methods: NOTIFICATION_METHODS.map(value => ({
      value,
      label: METHOD_LABELS[value] || value
    }))
  };
}

function optionMarkup(name, { value, label }) {
  return `<label class="settings-option"><input type="checkbox" name="${name}" value="${value}"><span>${label}</span></label>`;
}

export function buildWarningSettingsMarkup() {
  const options = getWarningSettingsOptions();

  return `
    <fieldset class="settings-group">
      <legend>Wann soll alarmiert werden?</legend>
      <h3 class="settings-subtitle">Meldungen</h3>
      <div class="settings-options">
        ${options.alerts.map(option => optionMarkup('alert', option)).join('')}
        ${optionMarkup('weather', options.weather)}
      </div>
      <h3 class="settings-subtitle">Stau-Level</h3>
      <div class="settings-options">
        ${options.jams.map(option => optionMarkup('jam', option)).join('')}
      </div>
    </fieldset>
    <fieldset class="settings-group">
      <legend>Wie soll informiert werden?</legend>
      <div class="settings-options">
        ${options.methods.map(option => optionMarkup('method', option)).join('')}
      </div>
    </fieldset>
    <fieldset class="settings-group settings-export-group">
      <legend>Export</legend>
      <p class="settings-hint">Aktuelle Warnparameter als DEFAULT_WARNING_SETTINGS-Codeblock für js/settings.js in die Zwischenablage kopieren.</p>
      <button type="button" id="settings-copy-clipboard" class="settings-export-btn">📋 DEFAULT_WARNING_SETTINGS kopieren</button>
      <p id="settings-export-status" class="settings-export-status" role="status" aria-live="polite"></p>
    </fieldset>
  `;
}

export function applyWarningSettingsToForm(form, settings) {
  const normalized = normalizeWarningSettings(settings);

  form.querySelectorAll('input[name="alert"]').forEach(input => {
    input.checked = normalized.alerts.includes(input.value);
  });

  const weatherInput = form.querySelector('input[name="weather"]');
  if (weatherInput) weatherInput.checked = normalized.weather;

  form.querySelectorAll('input[name="jam"]').forEach(input => {
    input.checked = normalized.jams.includes(Number.parseInt(input.value, 10));
  });

  form.querySelectorAll('input[name="method"]').forEach(input => {
    input.checked = normalized.methods[input.value] === true;
  });
}

export function readWarningSettingsFromForm(form) {
  const checkedValues = name =>
    Array.from(form.querySelectorAll(`input[name="${name}"]:checked`)).map(input => input.value);

  const weatherInput = form.querySelector('input[name="weather"]');
  const methods = {};
  form.querySelectorAll('input[name="method"]').forEach(input => {
    methods[input.value] = input.checked;
  });

  return normalizeWarningSettings({
    alerts: checkedValues('alert'),
    weather: Boolean(weatherInput?.checked),
    jams: checkedValues('jam').map(value => Number.parseInt(value, 10)),
    methods
  });
}

export function initWarningSettingsUI({ onChange } = {}) {
  const openBtn = document.getElementById('warning-settings');
  const modal = document.getElementById('settings-modal');
  const form = document.getElementById('settings-form');
  const optionsContainer = document.getElementById('settings-options');
  const closeBtn = document.getElementById('settings-close');
  const resetBtn = document.getElementById('settings-reset');

  if (!openBtn || !modal || !form) return null;

  openBtn.setAttribute('aria-expanded', 'false');

  if (optionsContainer && optionsContainer.children.length === 0) {
    optionsContainer.innerHTML = buildWarningSettingsMarkup();
  }

  const copyBtn = document.getElementById('settings-copy-clipboard');
  const exportStatus = document.getElementById('settings-export-status');

  const notifyChange = settings => {
    if (typeof onChange === 'function') onChange(settings);
  };

  const setExportStatus = (message, state = '') => {
    if (!exportStatus) return;
    exportStatus.textContent = message;
    exportStatus.dataset.state = state;
  };

  const open = () => {
    applyWarningSettingsToForm(form, getWarningSettings());
    setExportStatus('');
    modal.hidden = false;
    openBtn.setAttribute('aria-expanded', 'true');
    const firstInput = form.querySelector('input');
    if (firstInput) firstInput.focus();
  };

  const close = () => {
    modal.hidden = true;
    openBtn.setAttribute('aria-expanded', 'false');
    openBtn.focus();
  };

  openBtn.addEventListener('click', open);
  if (closeBtn) closeBtn.addEventListener('click', close);

  modal.addEventListener('click', event => {
    if (event.target === modal) close();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !modal.hidden) close();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    notifyChange(saveWarningSettings(readWarningSettingsFromForm(form)));
    close();
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const defaults = resetWarningSettings();
      applyWarningSettingsToForm(form, defaults);
      notifyChange(defaults);
      setExportStatus('');
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      copyBtn.disabled = true;
      setExportStatus('');

      try {
        await copyWarningSettingsToClipboard(readWarningSettingsFromForm(form));
        setExportStatus('DEFAULT_WARNING_SETTINGS in die Zwischenablage kopiert.', 'success');
      } catch (error) {
        setExportStatus(error?.message || 'Kopieren in die Zwischenablage fehlgeschlagen.', 'error');
      } finally {
        copyBtn.disabled = false;
      }
    });
  }

  return { open, close };
}
