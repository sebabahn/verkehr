// settings-ui.js – Einstellungsdialog für Warnparameter

"use strict";

import { jamLevelsTrans } from './data.js';
import { escapeHtml } from './ui.js';
import {
  ALERT_TRIGGER_TYPES,
  JAM_LEVEL_OPTIONS,
  NOTIFICATION_METHODS,
  WEB_PUSH_SWITCHES,
  getWarningAreaNames,
  copyWarningSettingsToClipboard,
  getWarningSettings,
  normalizeWarningSettings,
  resolveDraftWarningAreas,
  saveWarningSettings,
  resetWarningSettings
} from './settings.js';
import {
  buildCoverageSettingsMarkup,
  applyCoverageSettingsToForm,
  readCoverageSettingsFromForm
} from './coverage-ui.js';
import { getCoverageSettings, saveCoverageSettings, resetCoverageSettings } from './coverage-settings.js';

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

const WEB_PUSH_LABELS = {
  accidents: 'Unfälle',
  hazards: 'Gefahren',
  reports: 'Meldungen',
  jams: 'Stau'
};

export function getWarningSettingsOptions() {
  const sortedAreaNames = [...getWarningAreaNames()].sort((a, b) => {
    if (a === 'Andere') return 1;
    if (b === 'Andere') return -1;
    return a.localeCompare(b, 'de', { sensitivity: 'base', numeric: true });
  });

  return {
    areas: sortedAreaNames.map(value => ({
      value,
      label: value === 'Andere' ? 'Außerhalb der Bereiche' : value
    })),
    alerts: ALERT_TRIGGER_TYPES.map(value => ({
      value,
      label: ALERT_LABELS[value] || value
    })),
    weather: { value: 'weather', label: 'Schlechtes Wetter' },
    jams: JAM_LEVEL_OPTIONS.map(value => ({
      value,
      label: `Level ${value} – ${jamLevelsTrans[value] || value}`,
      shortLabel: `Level ${value}`
    })),
    webPush: WEB_PUSH_SWITCHES.map(value => ({
      value,
      label: WEB_PUSH_LABELS[value] || value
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

function matrixCell(area, field, option, ariaLabel) {
  return `<td class="settings-matrix-cell"><input type="checkbox" data-area="${escapeHtml(area.value)}" data-field="${field}" data-value="${escapeHtml(option.value)}" aria-label="${escapeHtml(ariaLabel)}"></td>`;
}

export function buildWarningSettingsMarkup() {
  const options = getWarningSettingsOptions();

  const alertHeaders = options.alerts.map(option =>
    `<th scope="col" class="settings-matrix-col" title="${escapeHtml(option.label)}"><span class="settings-matrix-col-label">${escapeHtml(option.label)}</span></th>`
  ).join('');
  const weatherHeader = `<th scope="col" class="settings-matrix-col" title="Schlechtes Wetter"><span class="settings-matrix-col-label">Schlechtes Wetter</span></th>`;
  const jamHeaders = options.jams.map(option =>
    `<th scope="col" class="settings-matrix-col" title="${escapeHtml(option.label)}"><span class="settings-matrix-col-label">${escapeHtml(option.shortLabel)}</span></th>`
  ).join('');
  const webPushHeaders = options.webPush.map(option =>
    `<th scope="col" class="settings-matrix-col" title="${escapeHtml(option.label)}"><span class="settings-matrix-col-label">${escapeHtml(option.label)}</span></th>`
  ).join('');

  const rows = options.areas.map(area => {
    const alertCells = options.alerts
      .map(option => matrixCell(area, 'alerts', option, `${option.label} – ${area.label}`))
      .join('');
    const weatherCell = matrixCell(area, 'weather', options.weather, `Schlechtes Wetter – ${area.label}`);
    const jamCells = options.jams
      .map(option => matrixCell(area, 'jams', option, `${option.label} – ${area.label}`))
      .join('');
    const webPushCells = options.webPush
      .map(option => matrixCell(area, 'webPush', option, `Web Push ${option.label} – ${area.label}`))
      .join('');
    return `<tr><th scope="row" class="settings-matrix-area">${escapeHtml(area.label)}</th>${alertCells}${weatherCell}${jamCells}${webPushCells}</tr>`;
  }).join('');

  return `
    <fieldset class="settings-group">
      <legend>Warnmatrix – was soll wo alarmieren?</legend>
      <p class="settings-hint">Die Warnmatrix zeigt die Regeln aus <code>config/areas.json</code>. Du kannst sie hier nur bearbeiten, um eine GitHub-Änderung vorzubereiten. Die Live-Regeln im Dashboard und beim Server-Push bleiben die ausgelieferte Config, bis ein Pull Request gemerged ist. Speichern übernimmt die Matrix nicht. Die Spalten unter „Web Push“ zeigen, ob Unfälle, Gefahren, Meldungen oder Stau zusätzlich per Web Push gehen. „Außerhalb der Bereiche“ gilt für alles ohne Bereichszuordnung.</p>
      <div class="settings-matrix-wrap">
        <table class="settings-matrix" aria-label="Warnmatrix pro Bereich">
          <thead>
            <tr>
              <th scope="col" rowspan="2" class="settings-matrix-area-head">Bereich</th>
              <th scope="colgroup" colspan="${options.alerts.length + 1}" class="settings-matrix-group">Meldungen</th>
              <th scope="colgroup" colspan="${options.jams.length}" class="settings-matrix-group">Stau-Level</th>
              <th scope="colgroup" colspan="${options.webPush.length}" class="settings-matrix-group">Web Push</th>
            </tr>
            <tr>
              ${alertHeaders}
              ${weatherHeader}
              ${jamHeaders}
              ${webPushHeaders}
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    </fieldset>
    <fieldset class="settings-group">
      <legend>Wie soll informiert werden?</legend>
      <div class="settings-options">
        ${options.methods.map(option => optionMarkup('method', option)).join('')}
      </div>
    </fieldset>
    <fieldset class="settings-group settings-webpush-group">
      <legend>Web Push auf diesem Gerät</legend>
      <p class="settings-hint">Zusätzlicher Kanal neben ntfy. Die Anmeldung erfolgt erst nach Ihrer Zustimmung über den Browser-Dialog. ntfy bleibt unabhängig davon nutzbar.</p>
      <p id="webpush-hint" class="settings-hint"></p>
      <p id="webpush-status" class="settings-webpush-status" role="status" aria-live="polite">Status wird geladen …</p>
      <div class="settings-webpush-actions">
        <button type="button" id="webpush-subscribe" class="settings-export-btn" disabled>Web Push aktivieren</button>
        <button type="button" id="webpush-unsubscribe" class="settings-export-btn" disabled>Web Push deaktivieren</button>
      </div>
    </fieldset>
    <fieldset class="settings-group settings-export-group">
      <legend>Export</legend>
      <p class="settings-hint">Die gerade angezeigte Matrix als gültiges JSON für <code>config/areas.json</code> kopieren und auf GitHub einfügen. irregularities und Geometrie bleiben aus der geladenen Datei.</p>
      <button type="button" id="settings-copy-clipboard" class="settings-export-btn">📋 Regeln exportieren</button>
      <p id="settings-export-status" class="settings-export-status" role="status" aria-live="polite"></p>
    </fieldset>
  `;
}

export function applyWarningSettingsToForm(form, settings) {
  const areas = resolveDraftWarningAreas(settings?.areas);
  const methods = settings?.methods && typeof settings.methods === 'object'
    ? settings.methods
    : normalizeWarningSettings(null).methods;

  form.querySelectorAll('input[data-area]').forEach(input => {
    input.disabled = false;
    const area = areas[input.dataset.area];
    const field = input.dataset.field;

    if (!area) {
      input.checked = false;
    } else if (field === 'alerts') {
      input.checked = area.alerts.includes(input.dataset.value);
    } else if (field === 'weather') {
      input.checked = area.weather === true;
    } else if (field === 'jams') {
      input.checked = area.jams.includes(Number.parseInt(input.dataset.value, 10));
    } else if (field === 'webPush') {
      input.checked = area.webPush?.[input.dataset.value] !== false;
    } else {
      input.checked = false;
    }
  });

  form.querySelectorAll('input[name="method"]').forEach(input => {
    input.checked = methods[input.value] === true;
  });
}

export function readWarningSettingsFromForm(form) {
  const liveAreas = normalizeWarningSettings(null).areas;
  const areas = {};
  for (const areaName of getWarningAreaNames()) {
    areas[areaName] = {
      alerts: [],
      weather: false,
      jams: [],
      irregularities: [...(liveAreas[areaName]?.irregularities || [])],
      webPush: {
        accidents: false,
        hazards: false,
        reports: false,
        jams: false
      }
    };
  }

  form.querySelectorAll('input[data-area]').forEach(input => {
    const area = areas[input.dataset.area];
    if (!area) return;

    const field = input.dataset.field;
    if (field === 'weather') {
      area.weather = input.checked;
    } else if (input.checked && field === 'alerts') {
      area.alerts.push(input.dataset.value);
    } else if (input.checked && field === 'jams') {
      area.jams.push(Number.parseInt(input.dataset.value, 10));
    } else if (field === 'webPush' && Object.prototype.hasOwnProperty.call(area.webPush, input.dataset.value)) {
      area.webPush[input.dataset.value] = input.checked;
    }
  });

  const methods = {};
  form.querySelectorAll('input[name="method"]').forEach(input => {
    methods[input.value] = input.checked;
  });

  return { areas: resolveDraftWarningAreas(areas), methods };
}

const DIALOG_SIZE_STORAGE_KEY = 'warningSettingsDialogSize';
const DIALOG_MIN_WIDTH = 420;
const DIALOG_MIN_HEIGHT = 320;

function setupSettingsDialogResize(dialog) {
  if (!dialog || typeof dialog.querySelectorAll !== 'function' || typeof window === 'undefined') return;
  const handles = dialog.querySelectorAll('[data-resize-handle]');
  if (!handles || handles.length === 0) return;

  const clampSize = (width, height) => {
    const maxWidth = Math.max(DIALOG_MIN_WIDTH, Math.min(1800, window.innerWidth - 24));
    const maxHeight = Math.max(DIALOG_MIN_HEIGHT, window.innerHeight - 24);
    return {
      width: Math.round(Math.min(Math.max(width, Math.min(DIALOG_MIN_WIDTH, maxWidth)), maxWidth)),
      height: Math.round(Math.min(Math.max(height, DIALOG_MIN_HEIGHT), maxHeight))
    };
  };

  const applySize = size => {
    if (!size) {
      dialog.style.width = '';
      dialog.style.height = '';
      return;
    }
    const clamped = clampSize(size.width, size.height);
    dialog.style.width = `${clamped.width}px`;
    dialog.style.height = `${clamped.height}px`;
  };

  try {
    const stored = localStorage.getItem(DIALOG_SIZE_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Number.isFinite(parsed?.width) && Number.isFinite(parsed?.height)) {
        applySize(parsed);
      }
    }
  } catch (error) {
    console.warn('Dialoggröße konnte nicht gelesen werden:', error);
  }

  const persistSize = () => {
    if (!dialog.style.width || !dialog.style.height) return;
    const rect = dialog.getBoundingClientRect();
    try {
      localStorage.setItem(DIALOG_SIZE_STORAGE_KEY, JSON.stringify({
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      }));
    } catch (error) {
      console.warn('Dialoggröße konnte nicht gespeichert werden:', error);
    }
  };

  handles.forEach(handle => {
    handle.addEventListener('pointerdown', event => {
      if (window.innerWidth <= 600) return;
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      const mode = handle.dataset.resizeHandle || 'corner';
      const rect = dialog.getBoundingClientRect();
      const start = { x: event.clientX, y: event.clientY, width: rect.width, height: rect.height };

      const onMove = moveEvent => {
        let width = start.width;
        let height = start.height;
        // Dialog ist zentriert: Größenänderung wirkt symmetrisch, daher doppelter Zeigerweg.
        if (mode === 'right' || mode === 'corner') {
          width = start.width + (moveEvent.clientX - start.x) * 2;
        }
        if (mode === 'bottom' || mode === 'corner') {
          height = start.height + (moveEvent.clientY - start.y) * 2;
        }
        applySize({ width, height });
      };

      const stop = stopEvent => {
        document.body.classList.remove('is-resizing-settings');
        try {
          handle.releasePointerCapture?.(stopEvent.pointerId);
        } catch {
          // Pointer-Capture ist optional
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        persistSize();
      };

      document.body.classList.add('is-resizing-settings');
      try {
        handle.setPointerCapture?.(event.pointerId);
      } catch {
        // Pointer-Capture ist optional
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });

    handle.addEventListener('dblclick', () => {
      applySize(null);
      try {
        localStorage.removeItem(DIALOG_SIZE_STORAGE_KEY);
      } catch (error) {
        console.warn('Dialoggröße konnte nicht zurückgesetzt werden:', error);
      }
    });
  });
}

export function initWarningSettingsUI({ onChange } = {}) {
  const openBtn = document.getElementById('warning-settings');
  const modal = document.getElementById('settings-modal');
  const form = document.getElementById('settings-form');
  const optionsContainer = document.getElementById('settings-options');
  const coverageContainer = document.getElementById('coverage-settings-section');
  const closeBtn = document.getElementById('settings-close');
  const resetBtn = document.getElementById('settings-reset');

  if (!openBtn || !modal || !form) return null;

  openBtn.setAttribute('aria-expanded', 'false');

  if (optionsContainer && optionsContainer.children.length === 0) {
    optionsContainer.innerHTML = buildWarningSettingsMarkup();
  }

  if (coverageContainer && coverageContainer.children.length === 0) {
    coverageContainer.innerHTML = buildCoverageSettingsMarkup();
  }

  setupSettingsDialogResize(modal);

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
    applyCoverageSettingsToForm(form, getCoverageSettings());
    setExportStatus('');
    modal.hidden = false;
    openBtn.setAttribute('aria-expanded', 'true');
    const firstMethod = form.querySelector('input[name="method"]:not([disabled])');
    if (firstMethod) firstMethod.focus();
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
    const methods = {};
    form.querySelectorAll('input[name="method"]').forEach(input => {
      methods[input.value] = input.checked;
    });
    const settings = saveWarningSettings({ methods });
    saveCoverageSettings(readCoverageSettingsFromForm(form));
    notifyChange(settings);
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
        setExportStatus('config/areas.json in die Zwischenablage kopiert.', 'success');
      } catch (error) {
        setExportStatus(error?.message || 'Kopieren in die Zwischenablage fehlgeschlagen.', 'error');
      } finally {
        copyBtn.disabled = false;
      }
    });
  }

  return { open, close };
}
