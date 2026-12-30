// ui.js – Bereinigte Version mit visueller Markierung für "Andere"

"use strict";

import {
  jamLevelsTrans,
  alertTypesTrans,
  alertSubtypesTrans,
  irrTypesTrans
} from './data.js';

import {
  isPointInPolygonTurf,
  isLineInPolygonTurf,
  matchPointToLine,
  matchLineToLine,
  lineCoverageInPolygon,
  directionAlignment
} from './geometry.js';

import { formatDateTime } from './locale.js';

import {
  getDefaultWarningSettings,
  isWeatherAlert
} from './settings.js';

import { sortCategoriesByPriority } from './editor-core.js';

// ================================================
// HTML Escaping (XSS Protection)
// ================================================
function escapeHtml(unsafe) {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ================================================
// Formatierungen
// ================================================
function formatDate(millis) {
  if (!millis) return 'Keine Angabe';
  return formatDateTime(millis) + ' Uhr';
}

function getJamColorClass(level) {
  switch (level) {
    case 1: return 'color-gold';
    case 2: return 'color-orange';
    case 3: return 'color-red';
    case 4: return 'color-darkred';
    case 5: return 'color-darkred';
    default: return 'color-gray';
  }
}

function getJamMapColor(level) {
  switch (level) {
    case 1: return '#f1c40f';
    case 2: return '#f39c12';
    case 3: return '#e74c3c';
    case 4: return '#c0392b';
    case 5: return '#8e0000';
    default: return '#95a5a6';
  }
}

function formatCategoryName(name) {
  let n = escapeHtml((name || '').trim());

  if (n === 'Andere') {
    return '<span style="color:#777;">Andere <small style="font-weight:normal;">(nicht zugeordnete Meldungen)</small></span>';
  }

  n = n.replace('A3', '<img src="./assets/AS.png" alt="A3" style="height:1.2em; vertical-align:middle; margin-right:5px;"> A3');
  n = n.replace('St 2312', '<img src="./assets/B10.png" alt="St 2312" style="height:1.2em; vertical-align:middle; margin-right:5px;"> St 2312');

  if (n === 'Stadtgebiet Stuttgart') {
    n = '<img src="./assets/S.png" alt="Stadtgebiet Stuttgart" style="height:1.2em; vertical-align:middle; margin-right:5px;"> Stadtgebiet Stuttgart';
  }

  return n;
}

// ================================================
// Content Builder (unverändert)
// ================================================
function buildAlertContent(d) {
  const typeText = alertTypesTrans[d.type] || d.type;
  const subtypeText = alertSubtypesTrans[d.subtype] || d.subtype || 'Keine Angabe';

  let iconFile = '';
  if (d.type === 'ACCIDENT') iconFile = '../assets/accident.png';
  else if (d.type === 'JAM') iconFile = '../assets/stau.png';
  else if (d.type === 'ROAD_CLOSED') iconFile = '../assets/sperrung.png';
  else if (d.type === 'HAZARD') iconFile = '../assets/hazard.png';

  const iconHtml = iconFile ? `<img src="${iconFile}" alt="${escapeHtml(typeText)}" style="height:1.2em; margin-right:6px;">` : '';
  const thumbsUp = (d.numberOfThumbsUp && d.numberOfThumbsUp > 0)
    ? `<span style="margin-left:8px; color:#e74c3c; font-weight:bold;">👍 ${escapeHtml(d.numberOfThumbsUp)}</span>`
    : '';

  // Compact layout: max three lines, combine location with orientation and include kilometer placeholder (km) if available.
  const locationLine = `${escapeHtml(d.street || 'N/A')}, ${escapeHtml(d.city || 'N/A')} ${d.kilometer ? '(' + d.kilometer + ' km)' : ''} – ${d.magvar != null ? escapeHtml(d.magvar + '°') : 'N/A'}`;
  const infoLine = `${escapeHtml(subtypeText)} / ${escapeHtml(d.confidence || 'N/A')}`;

  return `
    <div class="report-title">${iconHtml}${escapeHtml(typeText)}${thumbsUp}</div>
    <div class="report-grid">
      <span>Ort & Ausrichtung:</span> <strong>${locationLine}</strong>
      <span>Zeitstempel:</span> <strong>${formatDate(d.pubMillis)}</strong>
      <span>Info:</span> <strong>${infoLine}</strong>
    </div>
  `;
}

function buildJamContent(d) {
  const titleText = jamLevelsTrans[d.level] || `Stau (Level ${d.level})`;
  const iconFile = d.level === 5 ? '../assets/sperrung.png' : '../assets/stau.png';

  // Compact layout: combine location, orientation and kilometer; summarize length, speed, delay in info line.
  const locationLine = `${escapeHtml(d.street || 'N/A')}, ${escapeHtml(d.city || 'N/A')} ${d.kilometer ? '(' + d.kilometer + ' km)' : ''} – ${d.magvar != null ? escapeHtml(d.magvar + '°') : 'N/A'}`;
  const infoLine = `Länge: ${escapeHtml(d.length)} m / Geschwindigkeit: ${escapeHtml(d.speedKMH)} km/h / Verzögerung: ${d.delay > -1 ? Math.round(d.delay / 60) + ' min' : 'N/A'}`;

  return `
    <div class="report-title"><img src="${iconFile}" alt="${escapeHtml(titleText)}" style="height:1.2em; margin-right:6px;">${escapeHtml(titleText)}</div>
    <div class="report-grid">
      <span>Ort & Ausrichtung:</span> <strong>${locationLine}</strong>
      <span>Zeitstempel:</span> <strong>${formatDate(d.pubMillis)}</strong>
      <span>Info:</span> <strong>${infoLine}</strong>
    </div>
  `;
}

function buildIrregularityContent(d) {
  const typeText = irrTypesTrans[d.type] || d.type;

  return `
    <div class="report-title">${escapeHtml(typeText)}</div>
    <div class="report-grid">
      <span>Ort:</span> <strong>${escapeHtml(d.street || 'N/A')}, ${escapeHtml(d.city || 'N/A')}</strong>
      <span>Zeitstempel:</span> <strong>${formatDate(d.updateDateMillis)}</strong>
      <span>Länge:</span> <strong>${escapeHtml(d.length)} m</strong>
      <span>Geschwindigkeit:</span> <strong>${escapeHtml(d.speed ? Math.round(d.speed) : 0)} km/h</strong>
      <span>Verzögerung:</span> <strong>${escapeHtml(Math.round(d.delaySeconds / 60))} min</strong>
      <span>Fahrer / Alerts:</span> <strong>${escapeHtml(d.driversCount || 0)} / ${escapeHtml(d.alertsCount || 0)}</strong>
    </div>
  `;
}

// ================================================
// Interaktion
// ================================================
function addZoomClickEvent(div, itemData) {
  div.style.cursor = 'pointer';
  div.onclick = () => {
    const map = window.leafletMap;
    if (!map || !itemData?._leafletLayer) return;

    if (itemData._leafletLayer.getBounds) {
      map.fitBounds(itemData._leafletLayer.getBounds(), { padding: [50, 50], maxZoom: 16 });
    } else {
      map.setView(itemData._leafletLayer.getLatLng(), 16);
    }
    itemData._leafletLayer.openPopup();
  };
}

// ================================================
// Kategorisierung
// ================================================
const DIRECTIONAL_LINE_PATTERN = /\((?:wü|wue|wu|w|f)\)/i;

function isDirectionalLineName(name) {
  return DIRECTIONAL_LINE_PATTERN.test(String(name || ''));
}

function normalizeHeading(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  return ((numeric % 360) + 360) % 360;
}

function assignToCategory(itemData, itemType, categories, bigPolygonCoords) {
  const isAlert = itemType === 'alerts';
  let isInBigPolygon = false;

  if (isAlert) {
    const point = [itemData.location.y, itemData.location.x];
    isInBigPolygon = isPointInPolygonTurf(point, bigPolygonCoords);
  } else {
    isInBigPolygon = isLineInPolygonTurf(itemData.line, bigPolygonCoords);
  }

  if (!isInBigPolygon && bigPolygonCoords.length > 0) return false;

  const alertHeading = isAlert ? normalizeHeading(itemData?.magvar) : null;
  const candidates = [];

  for (let i = 0; i < categories.length - 1; i++) {
    const cat = categories[i];
    const isLineGeometry = cat.geometryType === 'line';
    const directionalLine = isLineGeometry && isDirectionalLineName(cat.name);

    if (isAlert) {
      const point = [itemData.location.y, itemData.location.x];
      if (isLineGeometry) {
        const match = matchPointToLine(point, cat.coords);
        if (!match) continue;
        const directionScore = directionalLine && alertHeading !== null && match.direction !== null
          ? directionAlignment(alertHeading, match.direction)
          : null;
        candidates.push({
          category: cat,
          order: i,
          distance: match.distance,
          coverage: 1,
          directionScore
        });
      } else if (isPointInPolygonTurf(point, cat.coords)) {
        candidates.push({
          category: cat,
          order: i,
          distance: 0,
          coverage: 1,
          directionScore: null
        });
      }
      continue;
    }

    if (isLineGeometry) {
      const match = matchLineToLine(itemData.line, cat.coords);
      if (!match) continue;
      candidates.push({
        category: cat,
        order: i,
        distance: match.distance,
        coverage: match.coverage,
        directionScore: directionalLine ? match.directionScore : null
      });
    } else {
      const coverage = lineCoverageInPolygon(itemData.line, cat.coords);
      if (coverage > 0) {
        candidates.push({
          category: cat,
          order: i,
          distance: 0,
          coverage,
          directionScore: null
        });
      }
    }
  }

  if (candidates.length === 0) {
    // Fallback → "Andere"
    categories[categories.length - 1].items[itemType].push(itemData);
    return true;
  }

  const hasAlignedCandidate = candidates.some(candidate => candidate.directionScore !== null && candidate.directionScore > 0);
  const pool = hasAlignedCandidate
    ? candidates.filter(candidate => candidate.directionScore === null || candidate.directionScore > 0)
    : candidates;

  pool.sort((a, b) => {
    if (isAlert) {
      return a.distance - b.distance || a.order - b.order;
    }
    return b.coverage - a.coverage || a.distance - b.distance || a.order - b.order;
  });

  pool[0].category.items[itemType].push(itemData);
  return true;
}

// ================================================
// Benachrichtigungs-Prüfung
// ================================================
function shouldTriggerNotification(itemData, itemType, areaName, settings) {
  if (!settings) {
    settings = getDefaultWarningSettings();
  }
  if (!itemData || !settings || !settings.areas || typeof settings.areas !== 'object') return false;

  const area = settings.areas[areaName] || settings.areas.Andere;
  if (!area) return false;

  if (itemType === 'alerts') {
    if (isWeatherAlert(itemData)) return area.weather === true;
    return Array.isArray(area.alerts) && area.alerts.includes(itemData.type);
  }
  if (itemType === 'jams') {
    return Array.isArray(area.jams) && area.jams.includes(itemData.level);
  }
  if (itemType === 'irregularities') {
    return Array.isArray(area.irregularities) && area.irregularities.includes(itemData.type);
  }
  return false;
}

// ================================================
// Haupt-Render Funktion mit visueller Markierung für "Andere"
// ================================================
function detailsSectionKey(categoryName, sectionName) {
  return `${categoryName}\0${sectionName}`;
}

function renderUI(categories) {
  const container = document.getElementById('categories-container');
  if (!container) {
    console.error("renderUI: #categories-container nicht gefunden!");
    return;
  }

  const listContainer = document.getElementById('list-container');
  const previousScrollTop = listContainer ? listContainer.scrollTop : 0;
  const previousDetailsState = new Map();

  container.querySelectorAll('details[data-category][data-section]').forEach((details) => {
    previousDetailsState.set(
      detailsSectionKey(details.dataset.category, details.dataset.section),
      details.open
    );
  });

  const fragment = document.createDocumentFragment();

  const sectionConfig = {
    'Unfälle': { open: true },
    'Meldungen': { open: true },
    'Staus': { open: true },
    'Sperrungen': { open: false },
    'Verkehrsstörungen': { open: false }
  };

  let rendered = 0;

  // Anzeige-Reihenfolge nach Priorität sortieren (kleinere Werte zuerst).
  // "Andere" bleibt immer zuletzt. Die Original-Reihenfolge von appState.categories
  // bleibt für die Zuweisungslogik (assignToCategory) erhalten – hier wird nur
  // eine sortierte Kopie für das Rendering erzeugt.
  const orderedCategories = sortCategoriesByPriority(categories);

  orderedCategories.forEach(cat => {
    const totalItems = cat.items.alerts.length + cat.items.jams.length + cat.items.irregularities.length;
    if (totalItems === 0) return;

    rendered++;

    const section = document.createElement('div');
    section.className = 'category-section';

    // Visuelle Markierung für "Andere"
    if (cat.name === 'Andere') {
      section.classList.add('category-andere');
    }

    // Separate accidents to display first
    const accidentAlerts = cat.items.alerts.filter(a => a.type === 'ACCIDENT');
    const otherAlerts = cat.items.alerts.filter(a => a.type !== 'ACCIDENT' && a.type !== 'ROAD_CLOSED');
    const realJams = cat.items.jams.filter(jam => jam.level < 5);

    // Die früheren Meldungen klappen über den Bereichsnamen auf und zu.
    // Unfälle, Stauübersicht und die übrigen Abschnitte bleiben eigene Zeilen.
    if (otherAlerts.length > 0) {
      const categoryDetails = document.createElement('details');
      categoryDetails.className = 'category-details';
      categoryDetails.dataset.category = cat.name;
      categoryDetails.dataset.section = 'Meldungen';

      const savedKey = detailsSectionKey(cat.name, 'Meldungen');
      const isOpen = previousDetailsState.has(savedKey)
        ? previousDetailsState.get(savedKey)
        : Boolean(sectionConfig.Meldungen?.open) && cat.name !== 'Andere';
      if (isOpen) categoryDetails.setAttribute('open', '');

      const summary = document.createElement('summary');
      summary.className = 'category-header';
      summary.innerHTML = `${formatCategoryName(cat.name)} <span class="item-count">${otherAlerts.length}</span>`;
      categoryDetails.appendChild(summary);
      section.appendChild(categoryDetails);
    } else {
      const header = document.createElement('div');
      header.className = 'category-header';
      header.innerHTML = formatCategoryName(cat.name);
      section.appendChild(header);
    }

    if (realJams.length > 0) {
      let totalLen = 0, totalDelay = 0, speedSum = 0, speedCount = 0;
      realJams.forEach(j => {
        totalLen += (j.length || 0);
        if (j.delay > -1) totalDelay += j.delay;
        if (j.speedKMH > 0) {
          speedSum += j.speedKMH;
          speedCount++;
        }
      });

      const avgSpeed = speedCount > 0 ? Math.round(speedSum / speedCount) : 0;

      const summary = document.createElement('div');
      summary.className = 'summary-section';
      summary.innerHTML = `
        <div class="summary-title">
          <img src="../assets/stau.png" alt="Stau" style="height:1.2em;"> Stauübersicht aktuell
        </div>
        <div class="report-grid">
          <span>Gesamtlänge:</span> <strong>${totalLen} m</strong>
          <span>Ø Geschwindigkeit:</span> <strong>${avgSpeed} km/h</strong>
          <span>Verzögerung gesamt:</span> <strong>${Math.round(totalDelay / 60)} min</strong>
        </div>
      `;
      section.appendChild(summary);
    }

    function appendReportCards(parent, items, builderFn, extraClass = '') {
      items.forEach(item => {
        const div = document.createElement('div');
        div.className = `report-item ${extraClass || getItemColorClass(item)}`;
        div.innerHTML = builderFn(item);
        addZoomClickEvent(div, item);
        parent.appendChild(div);
      });
    }

    function createDetail(title, items, builderFn, sectionKey, extraClass = '') {
      if (items.length === 0) return null;

      const det = document.createElement('details');
      det.dataset.category = cat.name;
      det.dataset.section = sectionKey;

      const savedKey = detailsSectionKey(cat.name, sectionKey);
      const isOpen = previousDetailsState.has(savedKey)
        ? previousDetailsState.get(savedKey)
        : Boolean(sectionConfig[sectionKey]?.open);
      if (isOpen) det.setAttribute('open', '');

      const summaryHTML = sectionKey === 'Sperrungen' ? `<strong>${title}</strong>` : title;
      det.innerHTML = `<summary>${summaryHTML}</summary>`;

      const content = document.createElement('div');
      content.className = `details-content ${extraClass}`;
      appendReportCards(content, items, builderFn, extraClass);

      det.appendChild(content);
      return det;
    }

    function getItemColorClass(item) {
      if (item.level !== undefined) return getJamColorClass(item.level);
      if (item.type === 'HAZARD') return 'color-gold';
      if (item.type === 'ACCIDENT') return 'color-gray';
      if (item.type === 'JAM') return 'color-red';
      return 'color-purple';
    }

    const accidentsDetail = createDetail(`Unfälle (${accidentAlerts.length})`, accidentAlerts, buildAlertContent, 'Unfälle', 'accident-section');
    if (accidentsDetail) section.appendChild(accidentsDetail);

    if (otherAlerts.length > 0) {
      const reports = document.createElement('div');
      reports.className = 'category-reports details-content';
      appendReportCards(reports, otherAlerts, buildAlertContent);
      section.appendChild(reports);
    }

    const stausDetail = createDetail(`Staus (${realJams.length})`, realJams, buildJamContent, 'Staus');
    if (stausDetail) section.appendChild(stausDetail);

    const closures = [
      ...cat.items.jams.filter(j => j.level === 5),
      ...cat.items.irregularities.filter(i => i.level === 5 || i.type === "HUGE"),
      ...cat.items.alerts.filter(a => a.type === 'ROAD_CLOSED')
    ];

    const sperrungenDetail = createDetail(`Sperrungen (${closures.length})`, closures,
      (item) => item.level === 5 ? buildJamContent(item) :
                item.type === 'ROAD_CLOSED' ? buildAlertContent(item) : buildIrregularityContent(item),
      'Sperrungen', 'bg-striped');
    if (sperrungenDetail) section.appendChild(sperrungenDetail);

    const otherIrr = cat.items.irregularities.filter(i => i.level !== 5 && i.type !== "HUGE");
    const irrDetail = createDetail(`Verkehrsstörungen (${otherIrr.length})`, otherIrr, buildIrregularityContent, 'Verkehrsstörungen');
    if (irrDetail) section.appendChild(irrDetail);

    fragment.appendChild(section);
  });

  container.replaceChildren(fragment);

  if (listContainer) {
    listContainer.scrollTop = previousScrollTop;
  }

  console.log(`✅ renderUI fertig – ${rendered} Kategorien angezeigt`);
}

// ================================================
// EINZIGER Export-Block
// ================================================
export {
  escapeHtml,
  formatDate,
  getJamColorClass,
  getJamMapColor,
  formatCategoryName,
  buildAlertContent,
  buildJamContent,
  buildIrregularityContent,
  addZoomClickEvent,
  assignToCategory,
  renderUI,
  shouldTriggerNotification
};