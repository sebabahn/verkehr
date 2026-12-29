// map.js – Leaflet-Karteninitialisierung mit sicherer DOM-Prüfung

"use strict";

// Import für Abschnittslinien und Geometrie‑Hilfen
import { rawCategories, loadAreasConfig } from './data.js';
import { parseWKT } from './geometry.js';
import { COLOR_PALETTE } from './editor-core.js';

document.addEventListener('DOMContentLoaded', async function initMap() {
    const container = document.getElementById('map-container');
    if (!container) {
        console.error("FEHLER: #map-container wurde nicht gefunden!");
        return;
    }

    const areasLoadPromise = loadAreasConfig().catch(error => {
        window.__areasConfigLoadError = error;
        console.error('Abschnittslinien: areas-Konfiguration konnte nicht geladen werden', error);
        return null;
    });

    const map = L.map('map-container', {
        zoomControl: true,
        attributionControl: true
    }).setView([49.83, 9.50], 12);

    const osmTileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const osmTileOptions = {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
        subdomains: 'abc'
    };

    const lightLayer = L.tileLayer(osmTileUrl, osmTileOptions);
    const darkLayer = L.tileLayer(osmTileUrl, { ...osmTileOptions });

    window.lightTileLayer = lightLayer;
    window.darkTileLayer = darkLayer;

    const sectionLinesGroup = L.layerGroup();
    window.sectionLinesGroup = sectionLinesGroup;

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

    const linesToggleBtn = document.getElementById('toggle-section-lines');

    function updateLinesToggleButton(visible) {
        if (!linesToggleBtn) return;
        linesToggleBtn.classList.toggle('active', visible);
        linesToggleBtn.setAttribute('aria-pressed', String(visible));
    }

    updateLinesToggleButton(false);

    linesToggleBtn?.addEventListener('click', () => {
        const visible = !map.hasLayer(sectionLinesGroup);
        if (visible) {
            sectionLinesGroup.addTo(map);
        } else {
            map.removeLayer(sectionLinesGroup);
        }
        updateLinesToggleButton(visible);
    });

    (document.documentElement.classList.contains('dark') ? darkLayer : lightLayer).addTo(map);

    window.leafletMap = map;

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

  const areasLoaded = await areasLoadPromise;
    if (areasLoaded) {
        addBaseSectionLines();
        console.log("✅ Leaflet Map erfolgreich initialisiert – Abschnittslinien bereit");
    } else {
        console.warn('Karte ohne Abschnittslinien – areas-Konfiguration fehlt');
    }

    if (typeof window.startMain === 'function') {
        window.startMain();
    }
});