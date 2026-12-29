# 📚 Dokumentation - Verkehrsdashboard

Dies ist der Haupt-Dokumentationsindex für das Verkehrsdashboard für Feuerwehr Oberndorf.

---

## 📖 Verfügbare Dokumente

| Dokument | Beschreibung | Link |
|----------|--------------|------|
| **ARCHITECTURE.md** | Technische Architektur, Datenfluss, Modulübersicht | [📄 Architektur](ARCHITECTURE.md) |
| **USER_GUIDE.md** | Benutzerhandbuch, Features, Problemlösung | [📱 Benutzerhandbuch](USER_GUIDE.md) |
| **DEPLOYMENT.md** | Deployment-Guide, Server Setup, HTTPS | [🚀 Deployment](DEPLOYMENT.md) |
| **API.md** | API-Dokumentation, Endpunkte, Integration | [🔌 API-Dokumentation](API.md) |

---

## 🎯 Schnellstart

### Für Benutzer

1. Lesen Sie das **[Benutzerhandbuch](USER_GUIDE.md)**
2. Dashboard öffnen: `https://verkehr.example.com`
3. Kategorien auswählen
4. Warnparameter unter **„⚙️ Warnungen“** einstellen
5. Alarm-System testen

### Für Entwickler

1. Lesen Sie die **[Architektur-Dokumentation](ARCHITECTURE.md)**
2. Repository klonen: `git clone https://github.com/sebabahn/verkehr.git`
3. Server starten: `php -S 127.0.0.1:8000`
4. Dashboard öffnen: `http://127.0.0.1:8000`

### Für Administratoren

1. Lesen Sie die **[Deployment-Anleitung](DEPLOYMENT.md)**
2. Server konfigurieren (Apache/Nginx)
3. HTTPS einrichten
4. CORS konfigurieren

### Für Integrationen

1. Lesen Sie die **[API-Dokumentation](API.md)**
2. Proxy-Endpunkt nutzen: `proxy.php`
3. Frontend Events abonnieren
4. Alarm-System integrieren

---

## 📁 Projektstruktur

```
verkehr/
├── docs/                           # Dokumentation
│   ├── ARCHITECTURE.md            # Architektur & Modulübersicht
│   ├── USER_GUIDE.md              # Benutzerhandbuch
│   ├── DEPLOYMENT.md              # Deployment-Anleitung
│   └── API.md                     # API-Dokumentation
├── js/                            # JavaScript-Module
│   ├── app.js                     # Haupt-Entry Point
│   ├── main.js                    # Core-Logik
│   ├── map.js                     # Leaflet Map
│   ├── ui.js                      # UI-Rendering
│   ├── settings.js                # Warnparameter (Defaults, Validierung, localStorage, Export)
│   ├── settings-ui.js             # Einstellungsdialog inkl. Zwischenablage-Export
│   ├── data.js                    # WKT-Polygone
│   ├── geometry.js                # Turf.js Helpers
│   ├── locale.js                  # i18n
│   ├── theme.js                   # Dark Mode
│   └── utils.js                   # Helper Functions
├── css/                           # Stylesheets
│   └── design.css                 # Haupt-CSS
├── assets/                        # Icons & Bilder
│   ├── AS.png
│   ├── B10.png
│   ├── accident.png
│   ├── hazard.png
│   ├── sperrung.png
│   ├── stau.png
│   └── favicon.*
├── vendor/                        # Externe Bibliotheken
│   ├── leaflet/                   # Leaflet.js
│   ├── markercluster/             # Leaflet.markercluster
│   └── turf/                      # Turf.js
├── sw.js                          # Service Worker
├── manifest.json                  # PWA Manifest
├── proxy.php                      # Waze API Proxy
├── tile.php                       # Tile Proxy
├── index.html                     # Haupt-HTML
├── package.json                   # Dependencies
└── README.md                      # Projekt-README
```

---

## 🚀 Features

### Echtzeit-Überwachung
- Staulagen in Echtzeit
- Unfälle & Sperrungen
- Verkehrsstörungen
- Auto-Refresh (15-300s, adaptiv mindestens 60s bei `slow-2g`)

### Interaktive Karte
- OpenStreetMap Integration
- Abschnittslinien standardmäßig ausgeblendet (Schaltfläche **„🛣️ Abschnittslinien“** in der linken Navigation zum Ein-/Ausblenden)
- Marker-Cluster
- Polygon- und Linien-Kategorisierung mit Fahrtrichtungserkennung
- Fullscreen-Modus

### Alarm-System
- Akustischer Alarm (3x Beep)
- Visueller Alarm (roter Blitz)
- Popup mit automatischem Schließen
- Desktop-Benachrichtigungen
- Warnmatrix über UI einstellbar: pro Bereich (inkl. „Außerhalb der Bereiche“) individuelle Auswahl von Meldungstypen, schlechtem Wetter und Stau-Leveln; Benachrichtigungswege global
- Warnparameter-Export als `DEFAULT_WARNING_SETTINGS`-Codeblock in die Zwischenablage (lokal, ohne Anmeldung)
- Testalarm-Button (nutzt die eingestellten Benachrichtigungswege und sendet ntfy sowie optional Web Push nach Eingabe des Testalarm-Schlüssels)

### Responsive Design
- Mobile-first
- Dark Mode
- Touch-Optimiert
- Drag & Drop

---

## 🛠️ Tech Stack

### Frontend
- **HTML5** - Semantische Struktur
- **CSS3** - Responsive Styling
- **Vanilla JS (ES Modules)** - Kein Framework
- **Leaflet.js 1.9.4** - Karten
- **Turf.js 7.5.1** - Geospatial Analysis
- **Leaflet.markercluster 1.5.3** - Cluster

### Backend
- **PHP 7.4+** - Proxy Server
- **CORS Handling** - Cross-Origin
- **ETag Caching** - Optimierung

### DevOps
- **ESLint** - Code Quality
- **Prettier** - Code Formatting
- **Service Worker** - Offline Support
- **PWA Manifest** - Installable App

---

## 📞 Support

### Fragen?
- GitHub Issues: https://github.com/sebabahn/verkehr/issues
- Documentation: siehe oben

### Bug melden?
1. Issue im Repository erstellen
2. Screenshots hinzufügen
3. Steps to reproduce beschreiben

### Feature request?
1. Issue im Repository erstellen
2. Feature beschreiben
3. Use case erläutern

---

## 📝 Changelog

### v1.3.0 (Aktuell)
- 🎨 Dark Mode eingefügt
- 🔔 Alarm-System erweitert
- 🗺️ Polygon-Kategorisierung verbessert
- ⚡ Performance-Optimierung
- 📱 Mobile-First Design

### v1.2.0
- 📊 Real-time Updates
- 🌍 Lokalisierung
- 🎯 Alarm-System
- 📲 PWA Support

### v1.1.0
- 🗺️ Leaflet Integration
- 🔗 Waze API Proxy
- 🎨 Responsive Design
- 💾 LocalStorage

### v1.0.0
- 🚀 Erste Version
- 📱 Basic Features
- 📊 Datenanzeige
- 🔌 API Integration

---

## 📜 Lizenz

MIT License - siehe [LICENSE](LICENSE) Datei.

---

**Built with ❤️ for Feuerwehr Oberndorf**