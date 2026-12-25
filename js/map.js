// map.js – Leaflet-Karteninitialisierung mit sicherer DOM-Prüfung
"use strict";

const L = window.L;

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

    // Light Layer: Direct OSM tiles (kein API-Key nötig)
    const mapTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
        subdomains: 'abc'
    });

    // Dark Layer: CartoDB Dark Matter (kostenlos, kein API-Key nötig)
    const darkLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        maxZoom: 19,
        subdomains: 'abcd'
    });

    window.lightTileLayer = mapTileLayer;
    window.darkTileLayer = darkLayer;

    const lightLayer = mapTileLayer;
    (document.documentElement.classList.contains('dark') ? darkLayer : lightLayer).addTo(map);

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
        iconUrl: 'vendor/leaflet/images/marker-icon.png',
        iconRetinaUrl: 'vendor/leaflet/images/marker-icon-2x.png',
        shadowUrl: 'vendor/leaflet/images/marker-shadow.png',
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