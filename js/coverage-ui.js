// coverage-ui.js – Feld für benutzerdefinierte Coverage-Bereiche im Einstellungsdialog

"use strict";

import { DEFAULT_COVERAGE_POLYGON, getCoverageSettings } from "./coverage-settings.js";

export function buildCoverageSettingsMarkup() {
  const settings = getCoverageSettings();
  const polygon = typeof settings?.polygon === "string" && settings.polygon.trim() !== ""
    ? settings.polygon.trim()
    : "";

  return `
    <fieldset class="settings-group">
      <legend>Coverage-Bereich</legend>
      <p class="settings-hint">Lege fest, welcher geografische Bereich vom Dashboard überwacht wird. Leere Eingabe = Standard.</p>

      <textarea
        id="coverage-polygon"
        class="settings-textarea"
        rows="4"
        placeholder="${DEFAULT_COVERAGE_POLYGON}"
      >${polygon}</textarea>
    </fieldset>
  `;
}

export function applyCoverageSettingsToForm(form, settings) {
  const textarea = form.querySelector("#coverage-polygon");
  if (!textarea) return;

  const polygon = settings && typeof settings.polygon === "string" ? settings.polygon.trim() : "";
  textarea.value = polygon;
}

export function readCoverageSettingsFromForm(form) {
  const textarea = form.querySelector("#coverage-polygon");
  const polygon = textarea ? textarea.value.trim() : "";

  return {
    polygon: polygon !== "" ? polygon : DEFAULT_COVERAGE_POLYGON
  };
}
