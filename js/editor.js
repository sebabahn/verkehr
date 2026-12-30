// editor.js – grafischer Browser-Editor für Abschnittslinien und Polygone
"use strict";

import { rawCategories, bigPolygonWKT, loadAreasConfig } from './data.js';
import { parseWKT } from './geometry.js';
import {
  COLOR_PALETTE,
  EDITOR_STORAGE_KEY,
  EDITOR_BASE_SEEDED_KEY,
  createEmptyGraph,
  normalizePoint,
  haversineDistance,
  buildRoadGraph,
  snapToRoad,
  routeAlongRoads,
  dedupePoints,
  nextColor,
  normalizeColor,
  createFeature,
  cloneFeatures,
  cloneFeature,
  isValidFeature,
  minVerticesFor,
  moveVertex,
  deleteVertex,
  addVertex,
  nearestSegmentToPoint,
  toGeoJSON,
  fromGeoJSON,
  exportWKT,
  serializeAreasConfig,
  buildBaseFeaturesFromCategories,
  sortFeaturesAlphabetically,
  getDuplicateFeatureIds,
  normalizePriority,
  PRIORITY_MIN,
  PRIORITY_DEFAULT
} from './editor-core.js';

const L = window.L;

const MAX_HISTORY = 60;
const ROAD_CACHE_LIMIT = 8;
const ROAD_ZOOM_MIN = 12;
const SNAP_PIXELS = 24;
const ROUTE_MAX_METERS = 40000;
const PROXY_TIMEOUT_MS = 28000;
const DIRECT_TIMEOUT_MS = 12000;
const OVERPASS_ENDPOINTS = [
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
const HIGHWAY_FILTER = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|road|track)(_link)?$';
const SIDEBAR_WIDTH_STORAGE_KEY = 'verkehrEditorSidebarWidth';
const SIDEBAR_WIDTH_DEFAULT = 330;
const SIDEBAR_WIDTH_MIN = 240;
const SIDEBAR_WIDTH_MAX = 640;

const state = {
  features: [],
  selectedId: null,
  mode: 'edit',
  snapEnabled: true,
  draft: null,
  history: [],
  filterText: '',
  typeFilter: 'all'
};

const roadState = {
  graph: createEmptyGraph(),
  cache: new Map(),
  loading: false,
  loaded: false,
  requestId: 0
};

let map;
let featuresLayer;
let vertexLayer;
let draftLayer;
const featureLayers = new Map();
let messageTimer = null;
let roadLoadTimer = null;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getFeatureById(id) {
  return state.features.find(feature => feature.id === id) || null;
}

function getSelectedFeature() {
  return getFeatureById(state.selectedId);
}

function getLatLngs(feature) {
  return feature.points.map(point => [point.lat, point.lng]);
}

function makeLabelContent(name) {
  const span = document.createElement('span');
  span.textContent = name || 'Unbenannt';
  return span;
}

function stopMapPropagation(event) {
  if (event?.originalEvent) event.originalEvent._stopped = true;
  L.DomEvent.stopPropagation(event);
}

// ================================================
// Meldungen und Status
// ================================================
function setMessage(text, { sticky = false } = {}) {
  const element = document.getElementById('editor-message');
  if (!element) return;
  if (messageTimer) {
    clearTimeout(messageTimer);
    messageTimer = null;
  }
  if (!text) {
    element.textContent = '';
    element.classList.remove('is-visible');
    return;
  }
  element.textContent = text;
  element.classList.add('is-visible');
  if (!sticky) {
    messageTimer = setTimeout(() => {
      element.classList.remove('is-visible');
      messageTimer = null;
    }, 4000);
  }
}

function setRoadStatus(text, kind = '') {
  const element = document.getElementById('road-status');
  if (!element) return;
  element.textContent = text;
  element.classList.toggle('is-ok', kind === 'ok');
  element.classList.toggle('is-warning', kind === 'warning');
}

function updateUndoButton() {
  const button = document.getElementById('undo-btn');
  if (button) button.disabled = state.history.length === 0;
}

// ================================================
// Persistenz
// ================================================
function saveFeatures() {
  try {
    localStorage.setItem(EDITOR_STORAGE_KEY, JSON.stringify(toGeoJSON(state.features)));
  } catch (error) {
    console.warn('Speichern im Browser fehlgeschlagen:', error);
    setMessage('Speichern im Browser nicht möglich (Speicher voll oder blockiert).');
  }
}

function loadStoredFeatures() {
  try {
    const raw = localStorage.getItem(EDITOR_STORAGE_KEY);
    if (!raw) return [];
    return fromGeoJSON(JSON.parse(raw));
  } catch (error) {
    console.warn('Gespeicherte Elemente konnten nicht gelesen werden:', error);
    return [];
  }
}

function pushHistorySnapshot(snapshot) {
  if (!snapshot) return;
  state.history.push(snapshot);
  if (state.history.length > MAX_HISTORY) state.history.shift();
  updateUndoButton();
}

function pushHistory() {
  pushHistorySnapshot(cloneFeatures(state.features));
}

function undo() {
  if (state.history.length === 0) {
    setMessage('Keine Änderung zum Rückgängigmachen.');
    return;
  }
  if (state.draft) cancelDraft({ silent: true });
  state.features = state.history.pop();
  if (state.selectedId && !getFeatureById(state.selectedId)) state.selectedId = null;
  renderAll();
  saveFeatures();
  setMessage('Letzte Änderung rückgängig gemacht.');
}

// ================================================
// Straßendaten und Snapping
// ================================================
function getSnapRadiusMeters(latLng) {
  const zoom = map.getZoom();
  const metersPerPixel = (40075016.686 * Math.cos((latLng.lat * Math.PI) / 180)) / (256 * Math.pow(2, zoom));
  return clamp(SNAP_PIXELS * metersPerPixel, 6, 100);
}

function resolveSnap(rawPoint) {
  const normalized = normalizePoint(rawPoint);
  if (!normalized) return null;
  if (!state.snapEnabled || !roadState.graph || roadState.graph.segmentCount === 0) {
    return { point: normalized, snap: null };
  }
  const snap = snapToRoad(normalized, roadState.graph, getSnapRadiusMeters(normalized));
  if (!snap) return { point: normalized, snap: null };
  return { point: { lat: snap.lat, lng: snap.lng }, snap };
}

function scheduleRoadLoad(delay = 450) {
  if (roadLoadTimer) clearTimeout(roadLoadTimer);
  roadLoadTimer = setTimeout(() => {
    roadLoadTimer = null;
    loadRoadsForView();
  }, delay);
}

function clampBbox(bbox) {
  return {
    south: clamp(bbox.south, -90, 90),
    west: clamp(bbox.west, -180, 180),
    north: clamp(bbox.north, -90, 90),
    east: clamp(bbox.east, -180, 180)
  };
}

function getPaddedViewBbox() {
  const bounds = map.getBounds();
  const south = bounds.getSouth();
  const north = bounds.getNorth();
  const west = bounds.getWest();
  const east = bounds.getEast();
  const padLat = (north - south) * 0.12;
  const padLng = (east - west) * 0.12;
  let padded = clampBbox({
    south: south - padLat,
    west: west - padLng,
    north: north + padLat,
    east: east + padLng
  });
  const maxSpan = 1.9;
  if (padded.east - padded.west > maxSpan) {
    const center = (padded.east + padded.west) / 2;
    padded = { ...padded, west: center - maxSpan / 2, east: center + maxSpan / 2 };
  }
  if (padded.north - padded.south > maxSpan) {
    const center = (padded.north + padded.south) / 2;
    padded = { ...padded, south: center - maxSpan / 2, north: center + maxSpan / 2 };
  }
  const grid = 0.01;
  return {
    south: Math.floor(padded.south / grid) * grid,
    west: Math.floor(padded.west / grid) * grid,
    north: Math.ceil(padded.north / grid) * grid,
    east: Math.ceil(padded.east / grid) * grid
  };
}

function bboxKey(bbox) {
  return [bbox.south, bbox.west, bbox.north, bbox.east].map(value => value.toFixed(4)).join(',');
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRoadsFromProxy(bbox) {
  const params = new URLSearchParams({
    south: bbox.south.toFixed(6),
    west: bbox.west.toFixed(6),
    north: bbox.north.toFixed(6),
    east: bbox.east.toFixed(6)
  });
  const response = await fetchWithTimeout(`./roads.php?${params.toString()}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' }
  }, PROXY_TIMEOUT_MS);
  if (!response.ok) throw new Error(`roads.php HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.elements)) throw new Error('Ungültige Straßendaten vom Proxy');
  return data.elements;
}

async function fetchRoadsDirect(bbox) {
  const query = `[out:json][timeout:20];way["highway"~"${HIGHWAY_FILTER}"](${bbox.south.toFixed(6)},${bbox.west.toFixed(6)},${bbox.north.toFixed(6)},${bbox.east.toFixed(6)});out geom;`;
  let emptyResult = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`
      }, DIRECT_TIMEOUT_MS);
      if (!response.ok) continue;
      const data = await response.json();
      const remark = String(data?.remark || '').toLowerCase();
      if (remark && (remark.includes('error') || remark.includes('timed out') || remark.includes('timeout'))) continue;
      if (!Array.isArray(data?.elements)) continue;
      if (data.elements.length > 0) return data.elements;
      emptyResult = [];
    } catch (error) {
      console.warn(`Overpass-Endpunkt ${endpoint} nicht erreichbar:`, error);
    }
  }
  if (emptyResult !== null) return emptyResult;
  throw new Error('Straßendaten nicht erreichbar');
}

async function fetchRoads(bbox) {
  let proxyWays = null;
  let proxyError = null;
  try {
    proxyWays = await fetchRoadsFromProxy(bbox);
    if (proxyWays.length > 0) return proxyWays;
  } catch (error) {
    proxyError = error;
    console.warn('Straßen-Proxy fehlgeschlagen, versuche Overpass direkt:', error);
  }
  try {
    const directWays = await fetchRoadsDirect(bbox);
    if (directWays.length > 0) return directWays;
    return proxyWays ?? directWays;
  } catch (error) {
    if (proxyWays && proxyWays.length > 0) return proxyWays;
    throw proxyError || error;
  }
}

function useCachedGraph(key, graph) {
  roadState.graph = graph;
  roadState.loaded = true;
  roadState.loading = false;
  if (!state.snapEnabled) {
    setRoadStatus('Straßen-Snap aus – freies Zeichnen', 'warning');
  } else if (graph.segmentCount > 0) {
    setRoadStatus(`Straßen-Snap aktiv (${graph.nodeCount} Knoten)`, 'ok');
  } else {
    setRoadStatus('Keine Straßen im Ausschnitt gefunden – freie Punkte möglich', 'warning');
  }
  if (state.draft) {
    if (state.snapEnabled && graph.segmentCount > 0) {
      for (const click of state.draft.clicks) {
        if (click.snap) continue;
        const snap = snapToRoad(click.point, graph, getSnapRadiusMeters(click.point));
        if (snap) {
          click.point = { lat: snap.lat, lng: snap.lng };
          click.snap = snap;
        }
      }
    }
    rebuildDraftPoints();
    renderDraftLayer();
  }
  return key;
}

function forceReloadRoads() {
  roadState.cache.clear();
  roadState.requestId++;
  roadState.loading = false;
  if (!state.snapEnabled) {
    state.snapEnabled = true;
    const snapToggle = document.getElementById('snap-toggle');
    if (snapToggle) snapToggle.checked = true;
  }
  scheduleRoadLoad(0);
  setMessage('Straßendaten werden neu geladen …');
}

async function loadRoadsForView() {
  if (!state.snapEnabled) {
    setRoadStatus('Straßen-Snap aus – freies Zeichnen', 'warning');
    return;
  }
  if (map.getZoom() < ROAD_ZOOM_MIN) {
    setRoadStatus(`Straßen-Snap: bitte näher hineinzoomen (mind. Zoom ${ROAD_ZOOM_MIN})`, 'warning');
    return;
  }

  const bbox = getPaddedViewBbox();
  const key = bboxKey(bbox);

  if (roadState.cache.has(key)) {
    useCachedGraph(key, roadState.cache.get(key));
    return;
  }

  const requestId = ++roadState.requestId;
  roadState.loading = true;
  setRoadStatus('Straßendaten werden geladen …');

  try {
    const ways = await fetchRoads(bbox);
    if (requestId !== roadState.requestId) return;
    const graph = buildRoadGraph(ways);
    if (graph.segmentCount > 0) {
      roadState.cache.set(key, graph);
      while (roadState.cache.size > ROAD_CACHE_LIMIT) {
        const oldestKey = roadState.cache.keys().next().value;
        roadState.cache.delete(oldestKey);
      }
    }
    useCachedGraph(key, graph);
  } catch (error) {
    if (requestId !== roadState.requestId) return;
    roadState.loading = false;
    roadState.loaded = false;
    roadState.graph = createEmptyGraph();
    console.warn('Straßendaten konnten nicht geladen werden:', error);
    setRoadStatus('Straßen-Snap nicht verfügbar – freie Punkte möglich („↻ Straßen“ lädt neu)', 'warning');
  }
}

// ================================================
// Rendern der Elemente
// ================================================
function styleForFeature(feature, selected) {
  return {
    color: feature.color,
    weight: selected ? 5 : 3,
    opacity: 0.95,
    fillColor: feature.color,
    fillOpacity: feature.type === 'polygon' ? (selected ? 0.28 : 0.16) : 0,
    interactive: state.mode === 'edit'
  };
}

function renderFeatureLayers() {
  featuresLayer.clearLayers();
  featureLayers.clear();
  const editable = state.mode === 'edit';

  for (const feature of state.features) {
    if (!isValidFeature(feature)) continue;
    const selected = feature.id === state.selectedId;
    const latLngs = getLatLngs(feature);
    const style = styleForFeature(feature, selected);
    const layer = feature.type === 'polygon'
      ? L.polygon(latLngs, style)
      : L.polyline(latLngs, style);

    layer.bindTooltip(makeLabelContent(feature.name), {
      permanent: true,
      direction: 'center',
      className: 'editor-feature-label'
    });

    if (editable) {
      layer.on('click', event => {
        stopMapPropagation(event);
        selectFeature(feature.id);
      });
      layer.on('dblclick', event => {
        stopMapPropagation(event);
        handleInsertVertexAt(feature.id, event.latlng);
      });
    }

    featuresLayer.addLayer(layer);
    featureLayers.set(feature.id, layer);
  }
}

function updateFeatureStyles() {
  for (const feature of state.features) {
    const layer = featureLayers.get(feature.id);
    if (!layer) continue;
    const selected = feature.id === state.selectedId;
    layer.setStyle(styleForFeature(feature, selected));
    if (selected && typeof layer.bringToFront === 'function') layer.bringToFront();
  }
}

function updateFeatureGeometryOnMap(feature) {
  const layer = featureLayers.get(feature.id);
  if (layer) layer.setLatLngs(getLatLngs(feature));
}

function makeVertexIcon(feature) {
  return L.divIcon({
    className: 'editor-vertex-icon',
    html: `<span class="editor-vertex-marker" style="--vertex-color:${normalizeColor(feature.color)}"></span>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });
}

function renderVertices() {
  vertexLayer.clearLayers();
  if (state.mode !== 'edit') return;
  const feature = getSelectedFeature();
  if (!feature) return;

  feature.points.forEach((point, index) => {
    const marker = L.marker([point.lat, point.lng], {
      draggable: true,
      icon: makeVertexIcon(feature),
      zIndexOffset: 1000,
      keyboard: false
    });

    marker.on('click', event => stopMapPropagation(event));

    marker.on('dragstart', () => {
      pushHistory();
    });

    marker.on('drag', event => {
      const current = getFeatureById(feature.id);
      if (!current) return;
      const updated = moveVertex(current, index, event.latlng);
      replaceFeature(updated);
      updateFeatureGeometryOnMap(updated);
    });

    marker.on('dragend', event => {
      const current = getFeatureById(feature.id);
      if (!current) return;
      let point = normalizePoint(event.latlng);
      if (!point) return;
      if (state.snapEnabled && roadState.graph.segmentCount > 0) {
        const snap = snapToRoad(point, roadState.graph, getSnapRadiusMeters(point));
        if (snap) point = { lat: snap.lat, lng: snap.lng };
      } else if (state.snapEnabled && !roadState.loading) {
        scheduleRoadLoad(0);
      }
      const updated = moveVertex(current, index, point);
      replaceFeature(updated);
      marker.setLatLng([point.lat, point.lng]);
      updateFeatureGeometryOnMap(updated);
      saveFeatures();
    });

    marker.on('contextmenu', event => {
      if (event.originalEvent?.preventDefault) event.originalEvent.preventDefault();
      stopMapPropagation(event);
      deleteVertexFromFeature(feature.id, index);
    });

    vertexLayer.addLayer(marker);
  });
}

function renderDraftLayer() {
  draftLayer.clearLayers();
  if (!state.draft) return;
  const { points, type, clicks } = state.draft;
  if (points.length >= 2) {
    const latLngs = getLatLngs({ points });
    if (type === 'polygon' && points.length >= 3) {
      draftLayer.addLayer(L.polygon([...latLngs, latLngs[0]], {
        color: '#1f7ae0',
        weight: 3,
        dashArray: '8 6',
        fillColor: '#1f7ae0',
        fillOpacity: 0.12,
        interactive: false
      }));
    } else {
      draftLayer.addLayer(L.polyline(latLngs, {
        color: '#1f7ae0',
        weight: 3,
        dashArray: '8 6',
        interactive: false
      }));
    }
  }
  for (const click of clicks) {
    draftLayer.addLayer(L.marker([click.point.lat, click.point.lng], {
      interactive: false,
      icon: L.divIcon({
        className: 'editor-vertex-icon',
        html: '<span class="editor-draft-vertex"></span>',
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      })
    }));
  }
}

function updateDuplicateIndicators(container = document.getElementById('feature-list')) {
  if (!container) return;
  const duplicateIds = getDuplicateFeatureIds(state.features);
  container.querySelectorAll('.feature-item').forEach(item => {
    const isDuplicate = duplicateIds.has(item.dataset.id);
    item.classList.toggle('has-duplicate-name', isDuplicate);
    const badge = item.querySelector('.feature-duplicate-badge');
    if (badge) badge.hidden = !isDuplicate;
    const nameInput = item.querySelector('.feature-name');
    if (nameInput) {
      nameInput.title = isDuplicate
        ? 'Doppelte Bezeichnung – bitte eindeutig benennen'
        : 'Name bearbeiten';
    }
  });
}

function normalizeFilterText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function isFeatureFilterActive() {
  return state.filterText.trim() !== '' || state.typeFilter !== 'all';
}

function getFilteredFeatures() {
  const sortedFeatures = sortFeaturesAlphabetically(state.features);
  const query = normalizeFilterText(state.filterText);
  return sortedFeatures.filter(feature => {
    if (state.typeFilter !== 'all' && feature.type !== state.typeFilter) return false;
    if (!query) return true;
    return normalizeFilterText(feature.name).includes(query);
  });
}

function resetFeatureFilter() {
  state.filterText = '';
  state.typeFilter = 'all';
  const input = document.getElementById('feature-filter');
  if (input) input.value = '';
  renderFeatureList();
}

function syncFilterControls(visibleCount, totalCount) {
  const input = document.getElementById('feature-filter');
  if (input && input.value !== state.filterText) input.value = state.filterText;
  const clearBtn = document.getElementById('feature-filter-clear');
  const active = isFeatureFilterActive();
  if (clearBtn) clearBtn.hidden = !active;
  document.querySelectorAll('[data-type-filter]').forEach(button => {
    const isActive = button.dataset.typeFilter === state.typeFilter;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
  const count = document.getElementById('feature-count');
  if (count) {
    count.textContent = active ? `${visibleCount} / ${totalCount}` : String(totalCount);
    count.classList.toggle('is-filtered', active);
    count.title = active ? `${visibleCount} von ${totalCount} Elementen sichtbar` : `${totalCount} Elemente`;
  }
}

function renderFeatureList() {
  const container = document.getElementById('feature-list');
  if (!container) return;
  const filteredFeatures = getFilteredFeatures();
  syncFilterControls(filteredFeatures.length, state.features.length);
  container.textContent = '';

  if (state.features.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'feature-list-empty';
    empty.textContent = 'Noch keine Elemente. Wähle „Linie zeichnen“ oder „Polygon zeichnen“ oder lade den Bestand.';
    container.appendChild(empty);
    return;
  }

  if (filteredFeatures.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'feature-list-empty';
    const text = document.createElement('span');
    text.textContent = 'Keine Elemente passen zum Filter.';
    const resetButton = document.createElement('button');
    resetButton.type = 'button';
    resetButton.className = 'feature-empty-action';
    resetButton.textContent = 'Filter zurücksetzen';
    resetButton.addEventListener('click', resetFeatureFilter);
    empty.append(text, resetButton);
    container.appendChild(empty);
    return;
  }

  for (const feature of filteredFeatures) {
    const item = document.createElement('div');
    item.className = 'feature-item';
    item.dataset.id = feature.id;
    if (feature.id === state.selectedId) item.classList.add('is-selected');

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'feature-color';
    colorInput.value = normalizeColor(feature.color);
    colorInput.title = 'Farbe ändern';
    colorInput.setAttribute('aria-label', `Farbe von ${feature.name}`);

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'feature-name';
    nameInput.value = feature.name;
    nameInput.maxLength = 120;
    nameInput.setAttribute('aria-label', `Name von ${feature.name}`);
    nameInput.title = 'Name bearbeiten';

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'feature-delete';
    deleteBtn.title = 'Element löschen';
    deleteBtn.setAttribute('aria-label', `${feature.name} löschen`);
    deleteBtn.textContent = '🗑';

    const meta = document.createElement('div');
    meta.className = 'feature-meta';
    const badge = document.createElement('span');
    badge.className = `feature-type-badge ${feature.type === 'polygon' ? 'is-polygon' : 'is-line'}`;
    badge.textContent = feature.type === 'polygon' ? 'Polygon' : 'Linie';
    const pointCount = document.createElement('span');
    pointCount.textContent = `${feature.points.length} Knoten`;
    // priority input
    const priorityInput = document.createElement('input');
    priorityInput.type = 'number';
    priorityInput.min = String(PRIORITY_MIN);
    priorityInput.className = 'feature-priority';
    priorityInput.value = feature.priority ?? PRIORITY_DEFAULT;
    priorityInput.title = 'Priorität ändern (kleinere Werte oben)';
    priorityInput.setAttribute('aria-label', `Priorität von ${feature.name}`);
    const duplicateBadge = document.createElement('span');
    duplicateBadge.className = 'feature-duplicate-badge';
    duplicateBadge.textContent = '⚠️ Doppelt';
    duplicateBadge.title = 'Bezeichnung mehrfach vergeben – bitte eindeutig benennen';
    duplicateBadge.hidden = true;
    meta.append(badge, pointCount, priorityInput, duplicateBadge);

    item.append(colorInput, nameInput, meta, deleteBtn);

    item.addEventListener('click', event => {
      if (event.target.closest('input, button')) return;
      selectFeature(feature.id, { focus: true });
    });

    let colorSnapshot = null;
    colorInput.addEventListener('input', () => {
      const current = getFeatureById(feature.id);
      if (!current) return;
      if (!colorSnapshot) colorSnapshot = cloneFeatures(state.features);
      current.color = normalizeColor(colorInput.value, current.color);
      const layer = featureLayers.get(feature.id);
      if (layer) layer.setStyle(styleForFeature(current, feature.id === state.selectedId));
      renderVertices();
      saveFeatures();
    });

    colorInput.addEventListener('change', () => {
      const current = getFeatureById(feature.id);
      const original = colorSnapshot?.find(item => item.id === feature.id);
      if (colorSnapshot && original && original.color !== current?.color) {
        pushHistorySnapshot(colorSnapshot);
      }
      colorSnapshot = null;
    });

    let nameSnapshot = null;
    let nameBeforeEdit = '';
    nameInput.addEventListener('focus', () => {
      nameSnapshot = cloneFeatures(state.features);
      nameBeforeEdit = getFeatureById(feature.id)?.name ?? '';
    });
    nameInput.addEventListener('input', () => {
      const current = getFeatureById(feature.id);
      if (!current) return;
      current.name = nameInput.value;
      const layer = featureLayers.get(feature.id);
      if (layer && layer.getTooltip()) layer.setTooltipContent(makeLabelContent(current.name));
      updateDuplicateIndicators(container);
      saveFeatures();
    });
    nameInput.addEventListener('change', () => {
      const current = getFeatureById(feature.id);
      if (nameSnapshot && current && current.name !== nameBeforeEdit) {
        pushHistorySnapshot(nameSnapshot);
      }
      nameSnapshot = null;
      renderFeatureList();
    });
    nameInput.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        nameInput.blur();
      }
    });

    // priority input event listeners
    let prioritySnapshot = null;
    let priorityBeforeEdit = '';
    priorityInput.addEventListener('focus', () => {
      prioritySnapshot = cloneFeatures(state.features);
      const cur = getFeatureById(feature.id);
      priorityBeforeEdit = cur ? String(cur.priority ?? PRIORITY_DEFAULT) : '';
    });
    priorityInput.addEventListener('input', () => {
      const current = getFeatureById(feature.id);
      if (!current) return;
      current.priority = normalizePriority(priorityInput.value);
      saveFeatures();
    });
    priorityInput.addEventListener('change', () => {
      const current = getFeatureById(feature.id);
      if (prioritySnapshot && current && String(current.priority) !== priorityBeforeEdit) {
        pushHistorySnapshot(prioritySnapshot);
      }
      prioritySnapshot = null;
      renderFeatureList();
    });

    deleteBtn.addEventListener('click', event => {
      event.stopPropagation();
      deleteFeature(feature.id);
    });

    container.appendChild(item);
  }
  updateDuplicateIndicators(container);
}

function updateToolbar() {
  document.querySelectorAll('[data-mode]').forEach(button => {
    const active = button.dataset.mode === state.mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const drawingActions = document.getElementById('drawing-actions');
  if (drawingActions) drawingActions.hidden = state.mode === 'edit';
  const snapToggle = document.getElementById('snap-toggle');
  if (snapToggle) snapToggle.checked = state.snapEnabled;
  updateUndoButton();
}

function renderAll() {
  renderFeatureLayers();
  renderVertices();
  renderFeatureList();
  renderDraftLayer();
  updateToolbar();
}

// ================================================
// Auswahl und Bearbeiten
// ================================================
function selectFeature(id, { focus = false } = {}) {
  state.selectedId = id;
  updateFeatureStyles();
  renderVertices();
  renderFeatureList();
  if (id && focus) {
    const layer = featureLayers.get(id);
    if (layer && typeof layer.getBounds === 'function') {
      map.fitBounds(layer.getBounds(), { padding: [60, 60], maxZoom: 17 });
    }
  }
}

function replaceFeature(updated, { save = false } = {}) {
  const index = state.features.findIndex(feature => feature.id === updated.id);
  if (index === -1) return;
  state.features[index] = updated;
  if (save) saveFeatures();
}

function deleteFeature(id) {
  const feature = getFeatureById(id);
  if (!feature) return;
  pushHistory();
  state.features = state.features.filter(item => item.id !== id);
  if (state.selectedId === id) state.selectedId = null;
  renderAll();
  saveFeatures();
  setMessage(`${feature.name || 'Element'} gelöscht.`);
}

function deleteVertexFromFeature(featureId, index) {
  const feature = getFeatureById(featureId);
  if (!feature) return;
  const updated = deleteVertex(feature, index);
  if (!isValidFeature(updated)) {
    setMessage(`Mindestens ${minVerticesFor(feature.type)} Knoten erforderlich.`);
    return;
  }
  pushHistory();
  replaceFeature(updated);
  renderAll();
  saveFeatures();
  setMessage('Knoten gelöscht.');
}

function handleInsertVertexAt(featureId, latLng) {
  if (state.mode !== 'edit') return;
  const feature = getFeatureById(featureId);
  if (!feature) return;
  const nearest = nearestSegmentToPoint(feature, latLng);
  if (!nearest) return;
  const resolved = resolveSnap(latLng);
  const point = resolved ? resolved.point : normalizePoint(latLng);
  if (!point) return;
  const updated = addVertex(feature, point, nearest.insertIndex);
  pushHistory();
  replaceFeature(updated);
  selectFeature(featureId);
  updateFeatureGeometryOnMap(updated);
  renderVertices();
  renderFeatureList();
  saveFeatures();
  setMessage('Knoten hinzugefügt.');
}

// ================================================
// Zeichnen
// ================================================
function cancelDraft({ silent = false } = {}) {
  if (!state.draft) return;
  state.draft = null;
  draftLayer.clearLayers();
  if (!silent) setMessage('Zeichnen abgebrochen.');
}

function rebuildDraftPoints() {
  const draft = state.draft;
  if (!draft) return;

  if (draft.type === 'polygon') {
    draft.points = dedupePoints(draft.clicks.map(click => click.point), 0.5);
    return;
  }

  const points = [];
  for (let i = 0; i < draft.clicks.length; i++) {
    const click = draft.clicks[i];
    if (i === 0) {
      points.push(click.point);
      continue;
    }
    const previous = draft.clicks[i - 1];
    let route = null;
    if (state.snapEnabled && click.snap && previous.snap && roadState.graph.segmentCount > 0) {
      route = routeAlongRoads(roadState.graph, previous.snap, click.snap, ROUTE_MAX_METERS);
    }
    if (route && route.length > 1) {
      points.push(...route.slice(1));
    } else {
      points.push(click.point);
    }
  }
  draft.points = dedupePoints(points, 0.5);
}

function addDraftPoint(latLng) {
  if (state.mode !== 'line' && state.mode !== 'polygon') return;
  if (state.snapEnabled && roadState.graph.segmentCount === 0 && !roadState.loading) {
    scheduleRoadLoad(0);
  }
  const resolved = resolveSnap(latLng);
  if (!resolved) return;

  if (!state.draft) {
    state.draft = { type: state.mode, clicks: [], points: [] };
  }

  const draft = state.draft;
  const lastClick = draft.clicks[draft.clicks.length - 1];
  if (lastClick && haversineDistance(lastClick.point, resolved.point) < 0.75) {
    return;
  }

  draft.clicks.push({ point: resolved.point, snap: resolved.snap });
  rebuildDraftPoints();
  renderDraftLayer();

  const needed = minVerticesFor(draft.type);
  if (state.snapEnabled && !resolved.snap && draft.type === 'line') {
    if (roadState.loading) {
      setMessage('Straßendaten werden geladen – Punkt frei gesetzt und nach dem Laden automatisch nachgerastet.', { sticky: true });
    } else if (roadState.graph.segmentCount === 0) {
      setMessage('Keine Straßendaten verfügbar – Punkt frei gesetzt. Mit „↻ Straßen“ erneut laden.', { sticky: true });
    } else {
      setMessage('Kein Straßen-Snap an dieser Stelle – Punkt frei gesetzt.', { sticky: true });
    }
  } else if (draft.points.length < needed) {
    setMessage(`${needed - draft.points.length} weiteren Punkt setzen …`, { sticky: true });
  } else {
    setMessage('Doppelklick oder Enter schließt das Zeichnen ab, Esc bricht ab.', { sticky: true });
  }
}

function removeLastDraftPoint() {
  if (!state.draft || state.draft.clicks.length === 0) return;
  state.draft.clicks.pop();
  if (state.draft.clicks.length === 0) {
    state.draft = null;
    draftLayer.clearLayers();
    setMessage('Zeichnen abgebrochen.');
    return;
  }
  rebuildDraftPoints();
  renderDraftLayer();
}

function nextDefaultName(type) {
  const prefix = type === 'polygon' ? 'Polygon' : 'Linie';
  let number = state.features.filter(feature => feature.type === type).length + 1;
  while (state.features.some(feature => feature.name === `${prefix} ${number}`)) number++;
  return `${prefix} ${number}`;
}

function finishDraft() {
  if (!state.draft) return;
  const draft = state.draft;
  let points = dedupePoints(draft.points, 0.5);
  if (draft.type === 'polygon' && points.length >= 2) {
    const first = points[0];
    const last = points[points.length - 1];
    if (haversineDistance(first, last) < 1) points = points.slice(0, -1);
  }
  if (points.length < minVerticesFor(draft.type)) {
    setMessage(`Mindestens ${minVerticesFor(draft.type)} Punkte erforderlich.`, { sticky: true });
    return;
  }

  const feature = createFeature(draft.type, {
    point: points[0],
    name: nextDefaultName(draft.type),
    color: nextColor(state.features)
  });
  const created = { ...feature, points };

  pushHistory();
  state.features.push(created);
  state.draft = null;
  draftLayer.clearLayers();
  state.mode = 'edit';
  state.selectedId = created.id;
  renderAll();
  saveFeatures();
  setMessage(`${created.name} angelegt – Name und Farbe in der Liste anpassbar.`);
}

function setMode(mode) {
  if (!['edit', 'line', 'polygon'].includes(mode)) return;
  if (state.draft) cancelDraft({ silent: true });
  state.mode = mode;
  if (mode === 'edit') {
    state.draft = null;
    draftLayer.clearLayers();
  }
  renderFeatureLayers();
  renderVertices();
  renderFeatureList();
  renderDraftLayer();
  updateToolbar();
  if (mode === 'line') {
    setMessage('Linie zeichnen: Klicken setzt Punkte mit Straßen-Snap. Doppelklick/Enter schließt ab, Esc bricht ab.', { sticky: true });
  } else if (mode === 'polygon') {
    setMessage('Polygon zeichnen: Klicken setzt Eckpunkte. Doppelklick/Enter schließt ab, Esc bricht ab.', { sticky: true });
  } else {
    setMessage('');
  }
  if (state.snapEnabled) scheduleRoadLoad(0);
}

// ================================================
// Import / Export / Bestand
// ================================================
function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ensureValidFeatures(features) {
  return features.filter(isValidFeature).map(feature => ({
    ...feature,
    color: normalizeColor(feature.color, COLOR_PALETTE[0]),
    name: feature.name || (feature.type === 'polygon' ? 'Polygon' : 'Linie')
  }));
}

function exportJson() {
  const features = ensureValidFeatures(state.features);
  if (features.length === 0) {
    setMessage('Keine Elemente zum Exportieren.');
    return;
  }
  downloadFile('abschnitte.json', JSON.stringify(toGeoJSON(features), null, 2), 'application/json');
  setMessage(`${features.length} Elemente als JSON exportiert.`);
}

function exportGeoJson() {
  const features = ensureValidFeatures(state.features);
  if (features.length === 0) {
    setMessage('Keine Elemente zum Exportieren.');
    return;
  }
  downloadFile('abschnitte.geojson', JSON.stringify(toGeoJSON(features), null, 2), 'application/geo+json');
  setMessage('GeoJSON exportiert.');
}

function exportWktFile() {
  const features = ensureValidFeatures(state.features);
  if (features.length === 0) {
    setMessage('Keine Elemente zum Exportieren.');
    return;
  }
  downloadFile('abschnitte.wkt', exportWKT(features), 'text/plain;charset=utf-8');
  setMessage('WKT exportiert.');
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      console.warn('Clipboard-API nicht verfügbar, versuche Fallback:', error);
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch (error) {
    console.warn('Kopieren fehlgeschlagen:', error);
    return false;
  }
}

async function exportAreasConfig() {
  const features = ensureValidFeatures(state.features);
  if (features.length === 0) {
    setMessage('Keine Elemente für config/areas.json vorhanden.');
    return;
  }
  const json = serializeAreasConfig(features, rawCategories, bigPolygonWKT);
  const copied = await copyTextToClipboard(json);
  if (copied) {
    setMessage(`areas.json (${features.length + 1} Bereiche inkl. Andere) kopiert – Datei config/areas.json per Pull Request ersetzen.`);
  } else {
    downloadFile('areas.json', json, 'application/json;charset=utf-8');
    setMessage('Kopieren nicht möglich – areas.json wurde als Datei heruntergeladen.');
  }
}

function mergeImported(imported, replace) {
  if (imported.length === 0) {
    setMessage('Keine gültigen Linien oder Polygone in der Datei gefunden.');
    return;
  }
  pushHistory();
  if (replace) {
    state.features = imported;
    state.selectedId = null;
  } else {
    for (const feature of imported) {
      let id = feature.id;
      let suffix = 1;
      while (state.features.some(existing => existing.id === id)) {
        id = `${feature.id}-${suffix++}`;
      }
      state.features.push({ ...feature, id });
    }
  }
  renderAll();
  saveFeatures();
  setMessage(`${imported.length} Elemente importiert.`);
}

function importFromFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const imported = fromGeoJSON(parsed);
      const replace = state.features.length === 0
        ? true
        : window.confirm('Vorhandene Elemente durch die importierte Datei ersetzen?\nOK = ersetzen, Abbrechen = zusammenführen.');
      mergeImported(imported, replace);
    } catch (error) {
      console.warn('Import fehlgeschlagen:', error);
      setMessage('Import fehlgeschlagen: ungültige JSON-Datei.');
    }
  };
  reader.onerror = () => setMessage('Datei konnte nicht gelesen werden.');
  reader.readAsText(file);
}

function buildBaseFeatures() {
  return buildBaseFeaturesFromCategories(rawCategories, parseWKT, COLOR_PALETTE);
}

function computeBaseSignature(baseFeatures) {
  const content = baseFeatures
    .map(feature => {
      const first = feature.points[0];
      const last = feature.points[feature.points.length - 1];
      return `${feature.id}:${feature.type}:${feature.name}:${feature.points.length}:${first?.lat},${first?.lng}:${last?.lat},${last?.lng}`;
    })
    .join('|');
  let hash = 2166136261;
  for (let index = 0; index < content.length; index++) {
    hash ^= content.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function markBaseSeeded(signature) {
  try {
    localStorage.setItem(EDITOR_BASE_SEEDED_KEY, signature || '1');
  } catch (error) {
    console.warn('Seed-Status konnte nicht gespeichert werden:', error);
  }
}

function syncBaseFeatures() {
  const base = buildBaseFeatures();
  if (base.length === 0) return { updated: false, base: [], signature: null };

  const signature = computeBaseSignature(base);
  let storedSignature = null;
  try {
    storedSignature = localStorage.getItem(EDITOR_BASE_SEEDED_KEY);
  } catch {
    storedSignature = null;
  }
  if (storedSignature === signature) {
    return { updated: false, base, signature };
  }

  // Nach einer Änderung an js/data.js (Deployment) sind ausschließlich die
  // aktuellen Bestandselemente aus der Konfiguration gültig. Alte Entwürfe aus
  // localStorage dürfen nicht erneut als zusätzliche Elemente erscheinen.
  state.features = base.map(cloneFeature);
  markBaseSeeded(signature);
  saveFeatures();
  return { updated: true, base, signature };
}

function fitToFeatures() {
  if (state.features.length === 0) return;
  const bounds = featuresLayer.getBounds();
  if (!bounds.isValid()) return;
  map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
  if (map.getZoom() < ROAD_ZOOM_MIN) {
    map.setView(bounds.getCenter(), ROAD_ZOOM_MIN, { animate: false });
  }
}

function loadExistingCategories() {
  const base = buildBaseFeatures();
  if (base.length === 0) {
    setMessage('Keine Bestandsdaten in data.js gefunden.');
    return;
  }
  pushHistory();
  // „Bestand laden“ setzt den Editor auf den Stand der Konfigurationsdatei
  // zurück, damit keine veralteten lokalen Elemente mit exportiert werden.
  state.features = base.map(cloneFeature);
  state.selectedId = null;
  markBaseSeeded(computeBaseSignature(base));
  renderAll();
  saveFeatures();
  fitToFeatures();
  const lineCount = base.filter(feature => feature.type === 'line').length;
  const polygonCount = base.length - lineCount;
  setMessage(`${base.length} Bestandselemente aus data.js geladen (${lineCount} Linien, ${polygonCount} Polygone).`);
}

function initFeatureFilter() {
  const input = document.getElementById('feature-filter');
  const clearBtn = document.getElementById('feature-filter-clear');

  if (input) {
    input.addEventListener('input', () => {
      state.filterText = input.value;
      renderFeatureList();
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        state.filterText = '';
        input.value = '';
        renderFeatureList();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const firstItem = document.querySelector('#feature-list .feature-name');
        if (firstItem) firstItem.focus();
      }
    });
  }

  if (clearBtn) clearBtn.addEventListener('click', resetFeatureFilter);

  document.querySelectorAll('[data-type-filter]').forEach(button => {
    button.addEventListener('click', () => {
      state.typeFilter = button.dataset.typeFilter;
      renderFeatureList();
    });
  });
}

function clampSidebarWidth(width) {
  const viewportMax = Math.max(SIDEBAR_WIDTH_MIN, Math.min(SIDEBAR_WIDTH_MAX, window.innerWidth * 0.55));
  return Math.round(clamp(width, SIDEBAR_WIDTH_MIN, viewportMax));
}

function applySidebarWidth(width, { persist = false } = {}) {
  const workspace = document.getElementById('editor-workspace');
  if (!workspace) return;
  const clamped = clampSidebarWidth(width);
  workspace.style.setProperty('--sidebar-width', `${clamped}px`);
  if (persist) {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(clamped));
    } catch (error) {
      console.warn('Sidebar-Breite konnte nicht gespeichert werden:', error);
    }
  }
}

function initSidebarResizer() {
  const resizer = document.getElementById('sidebar-resizer');
  const workspace = document.getElementById('editor-workspace');
  const sidebar = document.getElementById('editor-sidebar');
  if (!resizer || !workspace || !sidebar) return;

  let savedWidth = null;
  try {
    savedWidth = Number(localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
  } catch {
    savedWidth = null;
  }
  if (Number.isFinite(savedWidth) && savedWidth >= SIDEBAR_WIDTH_MIN) {
    applySidebarWidth(savedWidth);
  }

  let dragState = null;

  const onPointerMove = event => {
    if (!dragState) return;
    const width = dragState.startWidth + (event.clientX - dragState.startX);
    applySidebarWidth(width);
  };

  const stopDrag = event => {
    if (!dragState) return;
    const finalWidth = sidebar.getBoundingClientRect().width;
    dragState = null;
    document.body.classList.remove('is-resizing-sidebar');
    try {
      resizer.releasePointerCapture?.(event.pointerId);
    } catch {
      // Pointer-Capture ist optional
    }
    applySidebarWidth(finalWidth, { persist: true });
    if (map) map.invalidateSize({ pan: false });
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('pointercancel', stopDrag);
  };

  resizer.addEventListener('pointerdown', event => {
    if (window.innerWidth <= 900) return;
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    dragState = {
      startX: event.clientX,
      startWidth: sidebar.getBoundingClientRect().width
    };
    document.body.classList.add('is-resizing-sidebar');
    try {
      resizer.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer-Capture ist optional
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
  });

  resizer.addEventListener('dblclick', () => {
    applySidebarWidth(SIDEBAR_WIDTH_DEFAULT, { persist: true });
    if (map) map.invalidateSize({ pan: false });
  });

  resizer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const delta = event.key === 'ArrowRight' ? 20 : -20;
      applySidebarWidth(sidebar.getBoundingClientRect().width + delta, { persist: true });
      if (map) map.invalidateSize({ pan: false });
    } else if (event.key === 'Home') {
      event.preventDefault();
      applySidebarWidth(SIDEBAR_WIDTH_DEFAULT, { persist: true });
      if (map) map.invalidateSize({ pan: false });
    }
  });

  window.addEventListener('resize', () => {
    applySidebarWidth(sidebar.getBoundingClientRect().width);
    if (map) map.invalidateSize({ pan: false });
  });
}

// ================================================
// Initialisierung
// ================================================
async function initEditor() {
  if (!L) {
    console.error('Leaflet wurde nicht geladen.');
    return;
  }

  try {
    await loadAreasConfig();
  } catch (error) {
    console.error('Editor: areas-Konfiguration konnte nicht geladen werden', error);
    setMessage('areas-Konfiguration konnte nicht geladen werden.', true);
    return;
  }

  map = L.map('editor-map', {
    zoomControl: true,
    attributionControl: true,
    doubleClickZoom: false
  }).setView([49.83, 9.50], 13);

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    subdomains: 'abc'
  }).addTo(map);

  featuresLayer = L.layerGroup().addTo(map);
  draftLayer = L.layerGroup().addTo(map);
  vertexLayer = L.layerGroup().addTo(map);

  state.features = loadStoredFeatures();
  const baseSync = syncBaseFeatures();

  initFeatureFilter();
  initSidebarResizer();

  document.querySelectorAll('[data-mode]').forEach(button => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  });

  const finishBtn = document.getElementById('finish-drawing');
  if (finishBtn) finishBtn.addEventListener('click', finishDraft);

  const cancelBtn = document.getElementById('cancel-drawing');
  if (cancelBtn) cancelBtn.addEventListener('click', () => {
    cancelDraft();
    setMode('edit');
  });

  const snapToggle = document.getElementById('snap-toggle');
  if (snapToggle) {
    snapToggle.addEventListener('change', () => {
      state.snapEnabled = snapToggle.checked;
      if (state.snapEnabled) {
        scheduleRoadLoad(0);
        setMessage('Straßen-Snap aktiviert.');
      } else {
        setRoadStatus('Straßen-Snap aus – freies Zeichnen', 'warning');
        setMessage('Straßen-Snap deaktiviert – Punkte werden frei gesetzt.');
      }
    });
  }

  const reloadRoadsBtn = document.getElementById('reload-roads');
  if (reloadRoadsBtn) reloadRoadsBtn.addEventListener('click', forceReloadRoads);

  const undoBtn = document.getElementById('undo-btn');
  if (undoBtn) undoBtn.addEventListener('click', undo);

  const loadBtn = document.getElementById('load-existing');
  if (loadBtn) loadBtn.addEventListener('click', loadExistingCategories);

  const importBtn = document.getElementById('import-btn');
  const importInput = document.getElementById('import-input');
  if (importBtn && importInput) {
    importBtn.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', () => {
      const file = importInput.files?.[0];
      if (file) importFromFile(file);
      importInput.value = '';
    });
  }

  const exportJsonBtn = document.getElementById('export-json');
  if (exportJsonBtn) exportJsonBtn.addEventListener('click', exportJson);
  const exportGeoJsonBtn = document.getElementById('export-geojson');
  if (exportGeoJsonBtn) exportGeoJsonBtn.addEventListener('click', exportGeoJson);
  const exportWktBtn = document.getElementById('export-wkt');
  if (exportWktBtn) exportWktBtn.addEventListener('click', exportWktFile);
  const exportRawBtn = document.getElementById('export-raw-categories');
  if (exportRawBtn) exportRawBtn.addEventListener('click', exportAreasConfig);

  map.on('click', event => {
    if (state.mode === 'edit') {
      if (state.selectedId) selectFeature(null);
      return;
    }
    if (event.originalEvent && event.originalEvent.detail > 1) return;
    addDraftPoint(event.latlng);
  });

  map.on('dblclick', () => {
    if (state.mode === 'line' || state.mode === 'polygon') finishDraft();
  });

  map.on('moveend zoomend', () => scheduleRoadLoad(300));

  document.addEventListener('keydown', event => {
    const target = event.target;
    const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

    if (event.key === 'Escape') {
      if (state.draft) {
        cancelDraft();
        setMode('edit');
      } else if (state.selectedId && !isTyping) {
        selectFeature(null);
      }
      return;
    }
    if (isTyping) return;

    if (event.key === '/' && !state.draft && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const filterInput = document.getElementById('feature-filter');
      if (filterInput) {
        filterInput.focus();
        filterInput.select?.();
      }
      return;
    }

    if (event.key === 'Enter' && state.draft) {
      event.preventDefault();
      finishDraft();
      return;
    }
    if (event.key === 'Backspace' && state.draft) {
      event.preventDefault();
      removeLastDraftPoint();
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && state.selectedId && !state.draft) {
      event.preventDefault();
      deleteFeature(state.selectedId);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      undo();
    }
  });

  renderAll();
  setMode('edit');
  fitToFeatures();
  if (baseSync.updated) {
    const lineCount = baseSync.base.filter(feature => feature.type === 'line').length;
    const polygonCount = baseSync.base.length - lineCount;
    setMessage(`Abschnittslinien aus data.js geladen (${lineCount} Linien, ${polygonCount} Polygone) – direkt im Editor bearbeitbar.`);
  } else if (state.features.length === 0) {
    setMessage('Noch keine Elemente – starte mit „Linie zeichnen“ oder lade den Bestand.');
  }
  scheduleRoadLoad(0);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEditor);
} else {
  initEditor();
}
