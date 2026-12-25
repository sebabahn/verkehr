// map.js – Leaflet-Karteninitialisierung mit sicherer DOM-Prüfung

"use strict";

// Import für Abschnittslinien und Geometrie‑Hilfen
import { rawCategories } from './data.js';
import { parseWKT } from './geometry.js';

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

    // LayerGroup für Abschnittslinien (initial versteckt)
    const sectionLinesGroup = L.layerGroup();
    window.sectionLinesGroup = sectionLinesGroup; // globale Referenz für Toggle

    // Speicher für Polylines + zugehörige Kategorie‑Name
    const polylineInfos = [];

    // Erstelle Polylines aus den Polygonen in rawCategories
    rawCategories.forEach((cat, idx) => {
        if (!cat.wkt) return;
        const coords = parseWKT(cat.wkt);
        if (!coords || coords.length === 0) return;
        // Konvertiere [lng, lat] → [lat, lng]
        const latLngs = coords.map(c => [c[1], c[0]]);
        const polyline = L.polyline(latLngs, {
            color: getColor(idx),
            weight: 2,
            opacity: 0.7
        }).bindTooltip(cat.name, {permanent: false, direction: 'top'});
        sectionLinesGroup.addLayer(polyline);
        const info = {name: cat.name, polyline};
        polylineInfos.push(info);
        // Enable name editing via double-click
        enableNameEditing(polyline, info);
        // Enable adding vertices on click when edit mode active
        enableVertexAdding(polyline, info);
    });

    // UI‑Checkbox zum Ein-/Ausschalten der Linien
    const toggleContainer = document.createElement('div');
    toggleContainer.style.position = 'absolute';
    toggleContainer.style.top = '10px';
    toggleContainer.style.right = '10px';
    toggleContainer.style.background = 'rgba(255,255,255,0.8)';
    toggleContainer.style.padding = '5px 8px';
    toggleContainer.style.borderRadius = '4px';
    toggleContainer.style.zIndex = 1000;

    const linesCheckbox = document.createElement('input');
    linesCheckbox.type = 'checkbox';
    linesCheckbox.id = 'toggle-section-lines';
    const linesLabel = document.createElement('label');
    linesLabel.htmlFor = 'toggle-section-lines';
    linesLabel.textContent = 'Abschnittslinien';
    toggleContainer.appendChild(linesCheckbox);
    toggleContainer.appendChild(linesLabel);

    // UI‑Checkbox für Editiermodus und Export‑Button
    const editCheckbox = document.createElement('input');
    editCheckbox.type = 'checkbox';
    editCheckbox.id = 'edit-section-lines';
    const editLabel = document.createElement('label');
    editLabel.htmlFor = 'edit-section-lines';
    editLabel.textContent = 'Editieren';
    // Abstand zwischen den Checkboxen
    toggleContainer.appendChild(document.createTextNode('  '));
    toggleContainer.appendChild(editCheckbox);
    toggleContainer.appendChild(editLabel);

    // Export‑Button zum Kopieren der bearbeiteten Linien als WKT
    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.id = 'export-section-lines';
    exportBtn.textContent = 'Export WKT';
    exportBtn.style.marginLeft = '8px';
    toggleContainer.appendChild(exportBtn);

    // Funktion zum Exportieren der bearbeiteten Polylinien als WKT
    function exportPolylinesAsWKT() {
        const wktLines = polylineInfos.map(info => {
            const latLngs = info.polyline.getLatLngs();
            const coords = latLngs.map(pt => `${snapCoord(pt.lng)} ${snapCoord(pt.lat)}`).join(', ');
            return `# ${info.name}\nPOLYGON((${coords}))`;
        }).join('\n\n');
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(wktLines).then(() => alert('WKT in Zwischenablage.')).catch(err => prompt('WKT:', wktLines));
        } else { prompt('WKT:', wktLines); }
    }

    exportBtn.addEventListener('click', exportPolylinesAsWKT);

    // Hilfsfunktion: generiere unterschiedliche Farben
    function getColor(idx) {
        const palette = ['#e6194b','#3cb44b','#ffe119','#0082c8','#f58231','#911eb4','#46f0f0','#f032e6','#d2f53c','#fabebe'];
        return palette[idx % palette.length];
    }

    // UI‑Funktion zum Editieren des Namens (Tooltip) einer Linie
    function enableNameEditing(polyline, info) {
        polyline.on('dblclick', () => {
            const newName = prompt('Neuer Name für Abschnitt:', info.name);
            if (newName !== null && newName.trim() !== '') { info.name = newName.trim(); polyline.unbindTooltip().bindTooltip(info.name, {permanent:false,direction:'top'}); }
        });
    }

    // Aktiviert das Hinzufügen von Knoten beim Editiermodus
    function enableVertexAdding(polyline, info) {
        polyline.on('click', e => {
            if (!editCheckbox.checked) return;
            const latLngs = info.polyline.getLatLngs();
            // Füge neuen Punkt an Ende ein (einfachere Implementierung)
            latLngs.push(e.latlng);
            info.polyline.setLatLngs(latLngs);
        });
    }

    container.parentNode.appendChild(toggleContainer);

    // LayerGroup für Editier‑Marker (wird nur im Editiermodus angezeigt)
    const editMarkersGroup = L.layerGroup();
    window.editMarkersGroup = editMarkersGroup;

    // Hilfsfunktion: Runden / Snappen von Koordinaten (6 Nachkommastellen)
    function snapCoord(val) {
        return Math.round(val * 1e6) / 1e6;
    }

    // Aktiviert/Deaktiviert den Editiermodus
    editCheckbox.addEventListener('change', () => {
        if (editCheckbox.checked) {
            // Für jede Polyline Marker an allen Eckpunkten erzeugen
            polylineInfos.forEach(info => {
                const latLngs = info.polyline.getLatLngs();
                latLngs.forEach((pt, idx) => {
                    const marker = L.marker(pt, {draggable: true, opacity: 0.6});
                    marker.on('drag', e => {
                        // Live‑Update der Polyline während des Ziehens
                        const newPos = e.latlng;
                        latLngs[idx] = newPos;
                        info.polyline.setLatLngs(latLngs);
                    });
                    marker.on('dragend', e => {
                        // Snap‑Logik beim Loslassen
                        const snapped = L.latLng(snapCoord(e.latlng.lat), snapCoord(e.latlng.lng));
                        latLngs[idx] = snapped;
                        info.polyline.setLatLngs(latLngs);
                        marker.setLatLng(snapped);
                    });
                    editMarkersGroup.addLayer(marker);
                });
            });
            editMarkersGroup.addTo(map);
        } else {
            // Editier‑Marker entfernen
            map.removeLayer(editMarkersGroup);
            editMarkersGroup.clearLayers();
        }
    });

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

    console.log("✅ Leaflet Map erfolgreich initialisiert – Abschnittslinien und Editiermodus bereit");

    // WICHTIG: Starte main.js erst, wenn die Karte fertig ist
    if (typeof window.startMain === 'function') {
        window.startMain();
    }
});