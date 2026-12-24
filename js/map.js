// map.js – Leaflet-Karteninitialisierung mit sicherer DOM-Prüfung
"use strict";

import L from 'leaflet';
import 'leaflet.markercluster';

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

    // OpenStreetMap-Tiles werden in Light- und Dark-Mode verwendet
    const mapTileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
        maxRetries: 2
    });

    mapTileLayer.addTo(map);

    let tileErrorCount = 0;
    let fallbackTileLayer = null;

    mapTileLayer.on('tileerror', () => {
        tileErrorCount++;
        if (tileErrorCount < 3 || fallbackTileLayer) return;

        fallbackTileLayer = L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19,
            maxRetries: 1
        });
        fallbackTileLayer.addTo(map);
        map.removeLayer(mapTileLayer);
        window.mapTileLayer = fallbackTileLayer;
        console.warn('⚠️ OSM-Standardkacheln nicht erreichbar – verwende Fallback-Kachelserver');
    });

    // Globale Referenzen für andere Skripte
    window.leafletMap = map;
    window.mapTileLayer = mapTileLayer;

    const refreshMapSize = () => map.invalidateSize({ pan: false });
    requestAnimationFrame(refreshMapSize);
    window.addEventListener('resize', refreshMapSize);
    if (typeof ResizeObserver === 'function') {
        const mapResizeObserver = new ResizeObserver(refreshMapSize);
        mapResizeObserver.observe(container);
    }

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

    console.log("✅ Leaflet Map erfolgreich initialisiert");

    // WICHTIG: Starte main.js erst, wenn die Karte fertig ist
    if (typeof window.startMain === 'function') {
        window.startMain();
    }
});