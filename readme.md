# 🚦 Verkehrsdashboard für Feuerwehr Oberndorf

Ein modernes Echtzeit-Verkehrsdashboard zur Überwachung von Staus, Unfällen und Verkehrsstörungen in Oberndorf und Umgebung basierend auf Waze-Daten.

[![ Lizenz](https://img.shields.io/github/license/sebabahn/verkehr?color=informational)](LICENSE)
[![ Version](https://img.shields.io/github/package-json/v/sebabahn/verkehr)](package.json)
[![ Node.js](https://img.shields.io/badge/Node.js-%3E=20.0.0-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![ Waze](https://img.shields.io/badge/Waze-API-blue?logo=waze&logoColor=white)](https://www.waze.com/)

---

## 📋 Inhalt

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Installation](#installation)
- [Konfiguration](#konfiguration)
- [Projektstruktur](#projektstruktur)
- [Verwendung](#verwendung)
- [API/Integration](#apiintegration)
- [Deployment](#deployment)
- [Entwicklung](#entwicklung)
- [Häufige Fragen](#häufige-fragen)
- [Lizenz](#lizenz)

---

## ✨ Features

### 🚨 Echtzeit-Informationen
- **Aktuelle Staulagen** mit Live-Updates alle 15-300 Sekunden
- **Unfälle, Sperrungen & Gefahren** in Echtzeit
- **Verkehrsstörungen** (Baustellen, Fahrzeuge, Witterung)
- Zoom-basierte automatische Aktualisierung
- Statuspunkt neben der Überschrift: grün bei plangerechter Aktualisierung, gelb während des Abrufs, rot bei Ausfall; Stand und Countdown liegen unter **Werkzeuge**

### 🗺️ Interaktive Karte
- OpenStreetMap Integration mit Leaflet.js
- **Abschnittslinien** sind standardmäßig ausgeblendet und lassen sich über die Schaltfläche **„🛣️ Abschnittslinien“** in der linken Navigation ein- und ausblenden
- **Marker-Cluster** für bessere Übersicht
- Polygon- und linienbasierte Kategorisierung von Verkehrsmeldungen mit Fahrtrichtungserkennung
- **Routenfarben** basierend auf Stau-Level:
  - 🟡 Zähfließend (Level 1)
  - 🟠 Mäßiger Stau (Level 2)
  - 🔴 Starker Stau (Level 3)
  - 🔴 Dark Rot (Level 4)
  - ⚫ Sperrung (Level 5)

### 🔔 Alarm-System
- **Akustischer Alarm** (3x Piep-Signal)
- **Visueller Alarm** (roter Bildschirm-Blitz + Popup-Puls)
- **Desktop-Benachrichtigungen** (Browser-Berechtigung)
- **Warnmatrix über UI einstellbar** (⚙️ Warnungen): pro Bereich (inkl. „Außerhalb der Bereiche“) individuell ankreuzen, welche Meldungen (Unfall, Sperrung, Stau-Meldung, Baustelle, Gefahr), schlechtes Wetter und Stau-Level 1–5 alarmieren; Benachrichtigungswege (Ton, visueller Alarm, Popup, Desktop) global
- Einstellungen werden in `localStorage` (`warningSettings`) gespeichert
- **Export:** Warnparameter als direkt einfügbaren `DEFAULT_WARNING_SETTINGS`-Codeblock in die Zwischenablage kopieren (ohne Server, ohne Anmeldung)

### 📱 Responsive Design
- **Mobile-first** Ansatz
- Karten- und Listenansicht wechseln (Drag & Touch)
- Dunkler Modus für Nacht-Einsätze
- Optimiert für Touch-Interaktionen (48px Touch-Ziele)

### 🎯 Kategorien-System
Präzise Zuordnung von Verkehrsmeldungen zu geometrischen Polygonen und Linien (inkl. Fahrtrichtungserkennung auf der Autobahn):
- A3 RettZufahrt → RA Spessart Nord
- A3 RA Kohlsberg Nord → RettZufahrt
- A3 AS Marktheidenfeld → RA Kohlsberg Nord
- A3 RA Kohlsberg Süd → AS Marktheidenfeld
- A3 RA Spessart Nord → Rohrbrunn
- A3 AS Rohrbrunn → RA Spessart Süd
- St 2312
- Bischbrunn
- Andere (Fallback)

### ✏️ Grafischer Karten-Editor

- Aufruf über `editor.html` oder die Schaltfläche „✏️ Karten-Editor“ in der eingeklappten Leiste **Werkzeuge**; der frühere separate „Editieren“-Modus auf der Karte ist darin aufgegangen
- Übersichtliche Sidebar: Breite zwischen Liste und Karte frei ziehbar (Doppelklick setzt zurück), Liste nach Name und Typ filterbar (Tastenkürzel `/`), Hilfe einklappbar
- Die bestehenden Abschnittslinien aus dem Dashboard werden beim ersten Öffnen automatisch geladen und sind direkt im Editor bearbeitbar; die Verkehrskarte zeigt ausschließlich die Konfiguration aus `config/areas.json`
- Linien und Polygone im Browser anlegen, über ziehbare Knoten bearbeiten und löschen
- **Straßen-Snap**: Punkte rasten auf OSM-Straßen ein; Linien folgen zwischen Klickpunkten dem Straßenverlauf
- Jedes Element besitzt einen editierbaren Namen und eine eigene, gut unterscheidbare Farbe
- **Alphabetische Sortierung & Duplikat-Warnung:** Die Elementliste ist alphabetisch sortiert (deutsche Sortierung, numerisch); Elemente mit doppelter Bezeichnung werden mit gelbem Rahmen/Hintergrund und dem Badge **„⚠️ Doppelt“** hervorgehoben
- Automatische Speicherung in `localStorage`; Import und Export als JSON, GeoJSON oder WKT
- **areas.json-Export:** erzeugt JSON mit derselben Struktur wie `config/areas.json` (`bigPolygonWKT` plus Bereiche inkl. `Andere`); bestehende Warnregeln und `weather` bleiben erhalten
- „Bestand laden“ setzt den Editor auf den aktuellen Stand der Abschnittslinien und -polygone aus `config/areas.json` zurück

### ⚙️ Erweiterte Funktionen
- Testalarm-Button für Schulungszwecke (löst zusätzlich ntfy und optional Web Push aus)
- Manuelle Aktualisierung
- Konfigurierbares Refresh-Intervall
- Speicherung von Einstellungen (localStorage)
- PWA-Unterstützung mit Service Worker
- Fullscreen-Modus für Monitore

---

## 🛠️ Tech Stack

### Frontend
- **HTML5** - Semantische Struktur
- **CSS3** - Responsive Styling mit Dark Mode
- **Vanilla JavaScript (ES Modules)** - Kein Framework-Overhead
- **Leaflet.js 1.9.4** - Interaktive Karten
- **Turf.js 7.5.1** - Geospatial Analysis (Polygon-Zuordnung)
- **Leaflet.markercluster 1.5.3** - Marker-Clusterung

### Backend
- **PHP** - Server-seitiger Proxy zum Waze API
- **CORS-Handling** für Cross-Origin-Anfragen
- **ETag/Caching-Header** für Optimierung

### DevOps
- **ESLint** - Code-Qualität
- **Prettier** - Code-Formatierung
- **Service Worker** - Offline-Unterstützung
- **PWA Manifest** - Installierbare App

---

## 📥 Installation

### Voraussetzungen
- Node.js >= 20.0.0
- Web-Server mit PHP-Unterstützung (Apache/Nginx)
- Git (für clone)

### Schritt 1: Repository klonen
```bash
git clone https://github.com/sebabahn/verkehr.git
cd verkehr
```

### Schritt 2: Abhängigkeiten installieren
```bash
npm install
```

### Schritt 3: Konfiguration prüfen
Die Waze-Feed-URL wird **nicht** im Code konfiguriert, sondern über die Umgebungsvariable
`WAZE_API_URL` (`.env`-Datei) eingelesen. Siehe [Konfiguration](#konfiguration) weiter unten
für die Einrichtung.

### Schritt 4: Web-Server konfigurieren

#### Apache
```apache
<VirtualHost *:80>
    ServerName verkehr.example.com
    DocumentRoot /path/to/verkehr
    <Directory /path/to/verkehr>
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>
</VirtualHost>
```

#### Nginx
```nginx
server {
    listen 80;
    server_name verkehr.example.com;
    root /path/to/verkehr;
    index index.html;

    location / {
        try_files $uri $uri/ =404;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/var/run/php/php-fpm.sock;
        fastcgi_index index.php;
        include fastcgi_params;
    }
}
```

### Schritt 5: Start
```bash
# Entwicklungsserver (optional)
npx http-server -p 8080
```

---

## ⚙️ Konfiguration

### Verkehrsdaten-Proxy (Waze API)

Der Waze-JSON-Proxy (`proxy.php`) erfordert die Konfiguration der Waze API URL
über Umgebungsvariablen. Die Credentials werden **nicht** mehr im Code hardcodet.

#### Einrichtung

1. **Kopiere die Beispielkonfiguration:**
   ```bash
   cp .env.example .env
   ```

2. **Trage deine Waze API Credentials in `.env` ein:**
   ```
   WAZE_API_URL=https://www.waze.com/row-partnerhub-api/partners/{PARTNER_ID}/waze-feeds/{FEED_UUID}
   ```
   Ersetze `{PARTNER_ID}` und `{FEED_UUID}` mit deinen tatsächlichen Waze-Partner- und Feed-IDs.

3. **Trage die CORS-Whitelist in `proxy.php` ein:**
   ```php
   $allowedOrigins = [
       'https://sebabahn.at',
       'https://www.sebabahn.at',
       'https://sebabahn.github.io',
       'http://localhost:8080',
       'http://localhost:3000',
   ];
   ```

4. **Wichtig:** Die Datei `.env` ist in `.gitignore` eingetragen und wird nicht ins Repository
   committet. Stelle sicher, dass `.htaccess` den Web-Zugriff auf `.env` Dateien blockiert
   (ist bereits in der Standardkonfiguration enthalten).

#### Fehlerszenarien

- **Keine Konfiguration:** Der Proxy antwortet mit HTTP 503 und einer neutralen Fehlermeldung
- **Waze API nicht erreichbar:** Der Proxy antwortet mit HTTP 502 und einer neutralen Fehlermeldung
- **Keine URLs in Fehlermeldungen:** Sicherheitshalber enthalten Fehlermeldungen keine internen URLs

### Polygon- und Linien-Koordinaten anpassen

Koordinaten in `config/areas.json` anpassen. Abschnitte können als Polygon oder als Linie
(`LINESTRING(...)`) definiert werden; für die Zuordnung von Meldungen werden bei Linien
Punkte/Strecken im Umkreis von 100 m berücksichtigt. Bei richtungsgebundenen Linien (Name enthält
z. B. `(F)` oder `(Wü)`) entspricht die Punktreihenfolge in `LINESTRING(...)` der Fahrtrichtung; die
Zuordnung bevorzugt die zur Fahrtrichtung der Meldung passende Linie (Alerts: `magvar`, Staus:
Richtung und Überdeckungsanteil der Waze-Linie) und wählt bei mehreren Treffern die nächste Linie
bzw. den größten Überdeckungsanteil:

```json
{
  "bigPolygonWKT": "POLYGON((8.0 49.0,8.0 51.0,11.0 51.0,11.0 49.0,8.0 49.0))",
  "areas": [
    {
      "name": "A3 RettZufahrt -> RA Spessart Nord (F)",
      "wkt": "POLYGON((lng1 lat1, lng2 lat2, lng3 lat3, lng1 lat1))",
      "priority": 1,
      "notifications": {
        "alerts": ["ACCIDENT"],
        "jams": [5],
        "irregularities": ["HUGE"],
        "weather": false
      }
    }
  ]
}
```

Alternativ erzeugt der Karten-Editor über **„📋 areas.json“** dieselbe JSON-Struktur
direkt aus den bearbeiteten Elementen.

### Warnparameter anpassen (Warnmatrix)

Die Warnparameter werden pro Bereich als **Matrix** (Tabelle mit Kästchen) über den Button
**„⚙️ Warnungen“** im Dashboard eingestellt und in `localStorage` unter dem Key `warningSettings`
gespeichert. Zeilen sind alle Bereiche aus `js/data.js` (`rawCategories`) plus **„Außerhalb der
Bereiche“** (`Andere`); Spalten sind Unfall, Sperrung, Stau-Meldung, Baustelle, Gefahr (sonstige),
Schlechtes Wetter sowie Stau-Level 1–5. Die Benachrichtigungswege (Ton, visueller Alarm, Popup,
Desktop) gelten global. Die Logik liegt in `js/settings.js` (Defaults pro Bereich, Validierung,
Migration alter globaler Einstellungen) und `js/settings-ui.js` (Dialog).

Bereichsnamen werden dedupliziert; gespeicherte Warnparameter bleiben auch bei umbenannten Bereichen (Schreibweise/Reihenfolge) erhalten und werden bei Änderungen an `data.js` nicht durch Standardwerte überschrieben.

Der Warnmatrix-Dialog ist standardmäßig breit (bis 1400 px) und lässt sich über die Griffe am rechten Rand, unteren Rand oder der Ecke frei in Breite und Höhe ziehen. Ein Doppelklick auf die Ecke setzt die Größe zurück; die gewählte Größe wird im Browser gespeichert. Die Zeilen der Warnmatrix sind alphabetisch sortiert; „Außerhalb der Bereiche“ steht am Ende.

Standardwerte sind pro Bereich in `DEFAULT_WARNING_SETTINGS` (`js/settings.js`) hinterlegt.
Allgemeiner Standard (auch für neu hinzugekommene Bereiche, die noch nicht in
`DEFAULT_WARNING_SETTINGS` stehen):
- Meldungen: Unfall (`ACCIDENT`), Sperrung (`ROAD_CLOSED`), Stau-Meldung (`JAM`), Gefahr (`HAZARD`)
- Schlechtes Wetter: an (`HAZARD_WEATHER*` und `HAZARD_ON_ROAD_ICE`)
- Stau-Level: 3, 4 und 5
- Benachrichtigungswege: Ton, visueller Alarm, Popup und Desktop-Benachrichtigung aktiv

„Außerhalb der Bereiche“ (`Andere`) ist standardmäßig auf Unfall (`ACCIDENT`) beschränkt.
Bereichsnamen werden beim Laden dedupliziert, sodass doppelte Einträge in `rawCategories` weder
Matrix noch Export beeinflussen.

### Warnparameter exportieren

Im Abschnitt **„Export“** des Dialogs kopiert **„📋 DEFAULT_WARNING_SETTINGS kopieren“** die aktuell
gewählte Warnmatrix als fertigen Codeblock `export const DEFAULT_WARNING_SETTINGS = Object.freeze({...});`
mit einem `areas`-Objekt pro Bereich in die Zwischenablage. Der Block kann direkt in `js/settings.js`
anstelle des bestehenden `DEFAULT_WARNING_SETTINGS`-Objekts eingefügt werden. Das funktioniert lokal
über die Clipboard-API (mit Textarea-Fallback) – ohne Server-Speicherung und ohne Anmeldung.

### Refresh-Intervall konfigurieren

Standard: 30 Sekunden. Nach dem Aufklappen von **Werkzeuge** kann das Intervall zwischen 15, 30, 60, 120 und 300 Sekunden
gewählt werden; die Auswahl wird in `localStorage` gespeichert und ohne Seitenreload sofort
angewendet. Bei langsamen Verbindungen (`navigator.connection.effectiveType === 'slow-2g'`) wird das
effektive Intervall automatisch auf mindestens 60 Sekunden angehoben.

Konstanten in `js/refresh.js`:
```javascript
const REFRESH_INTERVAL_DEFAULT = 30;
const REFRESH_INTERVAL_OPTIONS = [15, 30, 60, 120, 300];
const SLOW_CONNECTION_MIN_INTERVAL = 60;
```

### Dark Mode Standard

Standardmäßig hell. In `js/theme.js` ändern:
```javascript
export function isDarkMode() {
  return false; // true für dunklen Modus als Standard
}
```

---

## 📁 Projektstruktur

```
verkehr/
├── assets/                 # Icons und Bilder
│   ├── AS.png             # Autobahn-Symbol
│   ├── B10.png            # St 2312 Symbol
│   ├── accident.png       # Unfall-Icon
│   ├── hazard.png         # Gefahr-Icon
│   ├── sperrung.png       # Sperrung-Icon
│   ├── stau.png           # Stau-Icon
│   └── favicon.*          # Favicon-Dateien
├── css/
│   ├── design.css         # Haupt-CSS mit Dark Mode
│   └── editor.css         # Styles für den Karten-Editor
├── js/
│   ├── app.js             # Hauptmodule-Import
│   ├── main.js            # Core-Logik, Data-Fetching
│   ├── data.js            # WKT-Polygone, Konstanten
│   ├── map.js             # Leaflet-Initialisierung
│   ├── ui.js              # UI-Rendering, Benachrichtigungen
│   ├── settings.js        # Warnparameter (Defaults, Validierung, localStorage, Export)
│   ├── settings-ui.js     # Einstellungsdialog inkl. Zwischenablage-Export
│   ├── geometry.js        # Turf.js Polygon-Logik
│   ├── editor.js          # Grafischer Karten-Editor (UI, Leaflet, Straßen-Snap)
│   ├── editor-core.js     # Editor-Geometrie (Snap, Routing, GeoJSON/WKT)
│   ├── locale.js          # Lokalisierung, Datumsformat
│   ├── theme.js           # Dark Mode Toggle
│   └── utils.js           # Helper-Funktionen
├── vendor/                # Externe Bibliotheken
│   ├── leaflet/           # Leaflet.js
│   ├── markercluster/     # Leaflet.markercluster
│   └── turf/              # Turf.js
├── .github/
│   ├── workflows/         # GitHub-Actions (CI, Deploy)
│   └── scripts/           # Tests (*.test.mjs)
├── tests/
│   └── proxy.test.php     # PHP-Test für den Proxy
├── sw.js                  # Service Worker (PWA)
├── manifest.json          # PWA Manifest
├── proxy.php              # Waze API Proxy
├── roads.php              # Overpass-Proxy für Straßen-Snap
├── index.html             # Haupt-HTML
├── editor.html            # Grafischer Karten-Editor
├── package.json           # Dependencies & Scripts
├── README.md              # Diese Datei
└── docs/                  # Erweiterte Dokumentation
    ├── ARCHITECTURE.md
    ├── USER_GUIDE.md
    ├── DEPLOYMENT.md
    └── API.md
```

---

## 🚀 Verwendung

### Für Einsatzkräfte

1. **Dashboard öffnen**: `https://verkehr.example.com`
2. **Kategorie prüfen**: Wählen Sie die relevante Route
3. **Einsatz entdecken**: Meldungen werden farblich markiert
4. **Alarm auslösen**: Bei wichtigen Meldungen (optional)

### Warnungen einstellen

Klappen Sie **Werkzeuge** auf, klicken Sie auf **"⚙️ Warnungen"** und kreuzen Sie in der Warnmatrix pro Bereich (inkl. „Außerhalb
der Bereiche“) an, welche Meldungen, schlechtes Wetter und Stau-Level alarmieren. Die
Benachrichtigungswege (Ton, visueller Alarm, Popup, Desktop-Benachrichtigung) gelten global.
Bestätigen Sie mit **"Speichern"**; mit **"Standard wiederherstellen"** lassen sich die
Standardwerte zurücksetzen.

### Testalarm

Klappen Sie **Werkzeuge** auf und klicken Sie auf **"🔔 Testalarm"**, um das Alarm-System zu testen. Der Testalarm
verwendet die aktuell eingestellten Benachrichtigungswege und sendet zusätzlich eine ntfy-Nachricht
an das gemeinsame Topic. Ist Web Push eingerichtet und auf dem Gerät aktiviert, erreicht derselbe
Testalarm auch die PWA. Dafür wird der Testalarm-Schlüssel aus der Server-Konfiguration benötigt.
Die Leiste ist beim Laden geschlossen.

### Kartenansicht maximieren

Klappen Sie **Werkzeuge** auf und klicken Sie auf **"📱 Karte vergrößern"** für den Fullscreen-Modus.

### Dark Mode aktivieren

Klappen Sie **Werkzeuge** auf und klicken Sie auf **"🌙 Dark Mode"** um zwischen Hell/Dunkel zu wechseln. Die Grundkarte
nutzt in beiden Modi direkte OpenStreetMap-Kacheln; im Dark Mode werden die Kacheln
per CSS-Filter (`css/design.css`, `.leaflet-tile`) abgedunkelt. Dadurch werden weder
ein API-Key noch ein zusätzlicher Kartenanbieter benötigt.

### Karten-Editor verwenden

Öffnen Sie den Editor über die Schaltfläche „✏️ Karten-Editor“ in der aufgeklappten Leiste **Werkzeuge** ganz links in der
Navigation oder unter `editor.html`. Der frühere separate Schalter „Editieren“ auf der
Karte ist in diesem Editor aufgegangen. Die bestehenden
Abschnittslinien aus dem Dashboard werden beim ersten Öffnen automatisch geladen und sind
direkt bearbeitbar. Die Verkehrskarte zeigt ausschließlich die Konfiguration aus
`config/areas.json`; bearbeitete Elemente übernimmst du über **„📋 areas.json“** in die
Datei `config/areas.json` per Pull Request und ein anschließendes Deployment. Dort
können Sie Linien und Polygone zeichnen, über ziehbare Knoten bearbeiten, umbenennen,
umfärben und löschen:

- **Linie zeichnen:** Klicken setzt Punkte, die bei aktivem **Straßen-Snap** auf den
  nächstgelegenen Straßenknoten einrasten. Zwischen zwei Klicks folgt die Linie dem
  Straßenverlauf (kürzester Weg im OSM-Straßennetz). Doppelklick oder `Enter` schließt
  die Linie ab, `Esc` bricht ab, `Rücktaste` entfernt den letzten Punkt.
- **Polygon zeichnen:** Klicken setzt die Eckpunkte, Doppelklick oder `Enter` schließt ab.
- **Bearbeiten:** Element anklicken und Eckpunkte ziehen (Anfang, Ende und Zwischenknoten).
  Doppelklick auf eine Kante fügt einen Knoten ein, Rechtsklick auf einen Knoten löscht ihn.
  `Entf` löscht das ausgewählte Element. Mit `Strg+Z` / `Cmd+Z` wird eine Änderung rückgängig gemacht.
- **Name und Farbe:** In der Seitenleiste links lassen sich Name und Farbe jedes Elements
  direkt ändern; neue Elemente erhalten automatisch eine noch wenig verwendete Farbe.
- **Übersicht & Filter:** Die linke Navigation lässt sich am Griff zwischen Liste und Karte
  frei in der Breite anpassen (Doppelklick setzt auf die Standardbreite zurück). Das
  Filterfeld durchsucht Namen (Tastenkürzel `/`), die Chips filtern nach Linien/Polygonen;
  die Zähleranzeige zeigt bei aktivem Filter „sichtbar / gesamt“. Die Liste ist
  alphabetisch sortiert; mehrfach vergebene Namen (unabhängig von Groß-/Kleinschreibung und
  Leerzeichen) werden visuell mit gelbem Rahmen und dem Badge **„⚠️ Doppelt“** markiert.
- **Sichern/Export:** Die Elemente werden automatisch im Browser gespeichert. Über die
  Kopfzeile lassen sich JSON, GeoJSON und WKT exportieren und JSON/GeoJSON importieren.
  **„📋 areas.json“** kopiert JSON mit derselben Struktur wie `config/areas.json`
  (`bigPolygonWKT` plus `areas` mit `name`, `wkt`, `priority`, `notifications`) in die
  Zwischenablage. Vorhandene Warnregeln und `weather` werden anhand der Bestands-ID bzw.
  des Namens übernommen, neue Elemente erhalten die Standard-Warnparameter; die Kategorie
  „Andere“ wird automatisch angehängt. Linien werden dabei als `LINESTRING(...)` exportiert
  und vom Dashboard ausgewertet.
  **„Bestand laden“** setzt den Editor auf den aktuellen Stand der Abschnittslinien und -polygone aus `config/areas.json` zurück. Ändert sich die Config (Deployment), werden lokale Editor-Entwürfe verworfen und der Editor startet mit genau der Konfiguration – so entstehen keine zusätzlichen Linien oder Polygone.

Die Straßendaten für den Snap werden über `roads.php` aus OpenStreetMap geladen und
serverseitig zwischengespeichert. Primär nutzt `roads.php` die offizielle OSM-API
(`/api/0.6/map.json`), die Straßenknoten und -wege zuverlässig als JSON liefert; schlägt
dies fehl, werden mehrere Overpass-Spiegel parallel abgefragt. Leere oder fehlerhafte
Antworten werden verworfen und nicht gecacht; Bounding-Boxes werden auf ein
0,01°-Raster ausgerichtet, damit der Cache beim Verschieben der Karte greift. Der Browser
versucht bei Proxy-Problemen zusätzlich die Overpass-Spiegel direkt. Dafür muss
`connect-src` in der Content-Security-Policy diese Spiegel erlauben. Der Snap ist ab
Zoomstufe 12 aktiv und lässt sich über **„↻ Straßen“** jederzeit neu laden. Der
PHP-Server benötigt dafür wie bei `tile.php` und `proxy.php` ausgehende
HTTPS-Verbindungen; ist kein Dienst erreichbar, bleibt freies Zeichnen ohne Snap
möglich.

---

## 🔌 API/Integration

### Waze API Proxy

Das Dashboard nutzt eine PHP-basierte Proxy-Schicht für die Waze API.
Die Ziel-URL wird über die Umgebungsvariable `WAZE_API_URL` konfiguriert
(`.env`-Datei, siehe [Konfiguration](#konfiguration)):

```php
// proxy.php – URL kommt aus der Umgebung, niemals hardcodet
$waze_api_url = getEnvVar('WAZE_API_URL', null);
```

Beispiel für den Wert in `.env`:

```
WAZE_API_URL=https://www.waze.com/row-partnerhub-api/partners/{PARTNER_ID}/waze-feeds/{FEED_UUID}
```

#### API-Endpunkte
- `proxy.php` - AJAX-Endpunkt für alle Verkehrsmeldungen
- Antwortformat: JSON mit `alerts`, `jams`, `irregularities`

### Frontend Integration

```javascript
import { refreshTrafficData } from './js/main.js';

// Manuelales Refresh
refreshTrafficData();

// Daten als Promise
refreshTrafficData().then(() => {
  console.log('Daten aktualisiert');
});
```

### Event Hooks

```javascript
// WENN Daten geladen sind
document.addEventListener('traffic-data-loaded', (e) => {
  console.log('Neue Daten:', e.detail);
});

// Beim Alarm
document.addEventListener('alarm-triggered', (e) => {
  console.log('Alarm:', e.detail);
});
```

---

## 🚢 Deployment

### Vorbereitung

1. **Assets komprimieren**: https://sebabahn.github.io/verkehr/assets
2. **Service Worker hinzufügen**: `sw.js` bereitstellen
3. **manifest.json konfigurieren**: App-Name und Icons anpassen

### Production Setup

```bash
# Production-Build (optional)
npm run lint
npm run format

# Dateien auf Server kopieren
scp -r * user@server:/path/to/verkehr/

# Berechtigungen setzen
chmod -R 755 /path/to/verkehr
chown -R www-data:www-data /path/to/verkehr
```

### HTTPS empfohlen

For push notifications und PWA:
```
https://verkehr.example.com
```

ACME/Let's Encrypt Setup:
```bash
certbot --apache -d verkehr.example.com
```

---

## 🧑‍💻 Entwicklung

### Dependencies verwalten

```bash
# Abhängigkeiten aktualisieren
npm update

# Dev-Dependencies aktualisieren
npm install -D eslint@latest prettier@latest

# Dependencies hinzufügen
npm install new-package
```

### Linting & Formatierung

```bash
# Code linten
npm run lint

# Code formatieren
npm run format

# Beides together
npm run lint && npm run format
```

### Lokaler Entwicklungsserver

```bash
# Mit http-server
npx http-server -p 8080

# Mit Python HTTP Server
python -m http.server 8080
```

### Service Worker Test

```bash
# In Chrome DevTools:
# Application > Service Workers > Update on reload
```

### Debugging

```javascript
// In main.js
console.log('Aktuelle Kategorien:', appState.categories);

// WKT-Polygon validieren
console.log('Polygon:', parseWKT(wktString));

// Alarm testen
triggerTestAlarm();
```

---

## ❓ Häufige Fragen

### Warum zeigt das Dashboard keine Daten an?

1. Prüfen Sie die Browser-Konsole auf CORS-Fehler
2. Stellen Sie sicher, dass `proxy.php` erreichbar ist
3. Waze API Token ist gültig
4. CORS-Whitelist enthält Ihre Domain

### Wie passe ich die Kartenansicht an?

In `css/design.css` die `#map-container` height anpassen:
```css
#map-container {
  height: 60%; /* Anpassen */
}
```

### Warum stürzt der Service Worker ab?

1. Entfernen Sie den Service Worker im Browser
2. Neu registrieren: `sw.js` existiert
3. Cache leeren

### Wie deaktiviere ich Dark Mode?

In `js/theme.js`:
```javascript
export function toggleDarkMode() {
  // return; // Deaktivieren
  // ... rest
}
```

### Warum funktioniert der Alarm nicht?

1. Browser-Berechtigung erteilen (Klick erforderlich)
2. Audio-Context initialisieren
3. `appState.userHasInteracted = true` setzen

---

## 📄 Lizenz

MIT License - siehe [LICENSE](LICENSE) Datei für Details.

---

## 👥 Contributors

- Feuerwehr Oberndorf
- GitHub Copilot

---

## 🐛 Known Issues

1. ⚠️ PWA-Offline-Cache muss manuell geleert werden
2. ⚠️ Bei schnellen Zoom-Wechseln kann es zu Doppel-Ladungen kommen
3. ⚠️ Dark Mode nicht in allen Browsern unterstützt

---

## 📬 Feedback & Support

GitHub Issues: https://github.com/sebabahn/verkehr/issues

---

## 🔗 Verwandte Projekte

- [sebabahn.at](https://sebabahn.at) - Haupt-Website
- [Verkehrslagebadge](https://github.com/sebabahn/verkehr-badge) - GitHub Badge

---

**Built with ❤️ for Feuerwehr Oberndorf**
