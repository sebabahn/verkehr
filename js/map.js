// map.js – Leaflet-Karteninitialisierung mit sicherer DOM-Prüfung

"use strict";

// Import für Abschnittslinien und Geometrie‑Hilfen
import { rawCategories } from './data.js';
import { parseWKT } from './geometry.js';
import {
    COLOR_PALETTE,
    EDITOR_STORAGE_KEY,
    EDITOR_BASE_SEEDED_KEY,
    fromGeoJSON
} from './editor-core.js';

document.addEventListener('DOMContentLoaded', function initMap() {
    const container = document.getElementById('map-container');
    if (!container) {
        console.error("FEHLER: #map-container wurde nicht gefunden!");
        return;
    }

    const map = L.map('map-container', {
        zoomControl: true,
        attributionControl: true
    }).setView([49.83, 9.50], 12);

    // Tile Layers
    const lightLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
    });

    const darkLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        maxZoom: 19,
        subdomains: 'abcd'
    });

    (document.documentElement.classList.contains('dark') ? darkLayer : lightLayer).addTo(map);

    // LayerGroup für Abschnittslinien (ein-/ausschaltbar)
    const sectionLinesGroup = L.layerGroup();
    window.sectionLinesGroup = sectionLinesGroup;

    function addEditorSectionLines(features) {
        features.forEach((feature, index) => {
            if (!feature?.points || feature.points.length < 2) return;
            const latLngs = feature.points.map(point => [point.lat, point.lng]);
            const color = feature.color || COLOR_PALETTE[index % COLOR_PALETTE.length];
            const layer = feature.type === 'polygon'
                ? L.polygon(latLngs, { color, weight: 2, opacity: 0.75, fillColor: color, fillOpacity: 0.12 })
                : L.polyline(latLngs, { color, weight: 3, opacity: 0.85 });
            layer.bindTooltip(feature.name || 'Unbenannt', { permanent: false, direction: 'top' });
            sectionLinesGroup.addLayer(layer);
        });
    }

    function addBaseSectionLines() {
        rawCategories.forEach((category, index) => {
            if (!category?.wkt) return;
            const coords = parseWKT(category.wkt);
            if (!coords || coords.length === 0) return;
            const latLngs = coords.map(coord => [coord[1], coord[0]]);
            const color = COLOR_PALETTE[index % COLOR_PALETTE.length];
            const polyline = L.polyline(latLngs, {
                color,
                weight: 2,
                opacity: 0.75
            }).bindTooltip(category.name, { permanent: false, direction: 'top' });
            sectionLinesGroup.addLayer(polyline);
        });
    }

    function getStoredEditorFeatures() {
        try {
            const seeded = localStorage.getItem(EDITOR_BASE_SEEDED_KEY) !== null;
            const raw = localStorage.getItem(EDITOR_STORAGE_KEY);
            if (seeded && raw !== null) return fromGeoJSON(JSON.parse(raw));
        } catch (error) {
            console.warn('Editor-Elemente konnten nicht gelesen werden:', error);
        }
        return null;
    }

    const editorFeatures = getStoredEditorFeatures();
    if (editorFeatures !== null) {
        addEditorSectionLines(editorFeatures);
    } else {
        addBaseSectionLines();
    }
    sectionLinesGroup.addTo(map);

    // UI-Leiste auf der Karte: Sichtbarkeit der Abschnittslinien + zentraler Einstieg in den Karten-Editor
    const toggleContainer = document.createElement('div');
    toggleContainer.style.position = 'absolute';
    toggleContainer.style.top = '10px';
    toggleContainer.style.right = '10px';
    toggleContainer.style.background = 'rgba(255,255,255,0.9)';
    toggleContainer.style.padding = '6px 10px';
    toggleContainer.style.borderRadius = '6px';
    toggleContainer.style.zIndex = 1000;
    toggleContainer.style.display = 'flex';
    toggleContainer.style.alignItems = 'center';
    toggleContainer.style.gap = '10px';

    const linesCheckbox = document.createElement('input');
    linesCheckbox.type = 'checkbox';
    linesCheckbox.id = 'toggle-section-lines';
    linesCheckbox.checked = true;

    const linesLabel = document.createElement('label');
    linesLabel.htmlFor = 'toggle-section-lines';
    linesLabel.textContent = 'Abschnittslinien';
    linesLabel.style.margin = '0';
    toggleContainer.appendChild(linesCheckbox);
    toggleContainer.appendChild(linesLabel);

    const editLink = document.createElement('a');
    editLink.id = 'open-editor-from-map';
    editLink.href = 'editor.html';
    editLink.textContent = '✏️ Karten-Editor';
    editLink.title = 'Abschnittslinien im Karten-Editor bearbeiten';
    editLink.style.color = '#1f7ae0';
    editLink.style.fontWeight = '600';
    editLink.style.textDecoration = 'none';
    toggleContainer.appendChild(editLink);

    container.parentNode.appendChild(toggleContainer);

    linesCheckbox.addEventListener('change', () => {
        if (linesCheckbox.checked) {
            sectionLinesGroup.addTo(map);
        } else {
            map.removeLayer(sectionLinesGroup);
        }
    });

    // Globale Referenzen für andere Skripte
    window.leafletMap = map;
    window.lightTileLayer = lightLayer;
    window.darkTileLayer = darkLayer;

    // Icons
    const iconConfig = {
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        popupAnchor: [0, -12]
    };

    const icons = {
        'JAM': L.icon({ iconUrl: '../assets/stau.png', ...iconConfig }),
        'HAZARD': L.icon({ iconUrl: '../assets/hazard.png', ...iconConfig }),
        'ACCIDENT': L.icon({ iconUrl: '../assets/accident.png', ...iconConfig }),
        'ROAD_CLOSED': L.icon({ iconUrl: '../assets/sperrung.png', ...iconConfig })
    };

    const defaultAlertIcon = L.icon({
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [1, -34],
        shadowSize: [41, 41]
    });

    window.alertIcons = icons;
    window.defaultAlertIcon = defaultAlertIcon;

    console.log("✅ Leaflet Map erfolgreich initialisiert – Abschnittslinien bereit");

    // WICHTIG: Starte main.js erst, wenn die Karte fertig ist
    if (typeof window.startMain === 'function') {
        window.startMain();
    }
});