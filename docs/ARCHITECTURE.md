# 📚 Verkehrsdashboard - Dokumentation

Dieses Dokument enthält detaillierte technische Informationen zum Verkehrsdashboard für Feuerwehr Oberndorf.

---

## 📖 Inhalt

- [Architektur](#architektur)
- [Datenfluss](#datenfluss)
- [Polygon-System](#polygon-system)
- [Alarm-System](#alarm-system)
- [API-Integration](#api-integration)
- [Deployment](#deployment)
- [Entwicklung](#entwicklung)

---

## 🏗️ Architektur

### Systemübersicht

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            CLIENT (Browser)                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │   index.html │  │  main.js     │  │    map.js    │  │    ui.js     │   │
│  │   (PWA)      │  │  (Core)      │  │  (Leaflet)   │  │  (Rendering) │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │   data.js    │  │  geometry.js │  │   locale.js  │  │   theme.js   │   │
│  │  (Polygons)  │  │  (Turf.js)   │  │  (i18n)      │  │   (Dark)     │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │   utils.js   │  │   app.js     │  │    sw.js     │  │ manifest.json│   │
│  │  (Helper)    │  │  (Entry)     │  │  (Offline)   │  │   (PWA)      │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            SERVER (PHP)                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │  proxy.php   │  │   tile.php   │  │    sw.js     │  │ manifest.json│   │
│  │ (Waze API)   │  │ (Tile Proxy) │  │ (Offline)    │  │  (PWA)       │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
│                                    │                                        │
│                                    ▼                                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │   Waze       │  │ OpenStreetMap│  │     CDN      │  │    Cache     │   │
│  │   API        │  │    Tiles     │  │   Assets     │  │   (Optional) │   │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Modulübersicht

| Modul | Datei | Verantwortung | Abhängigkeiten |
|-------|-------|---------------|----------------|
| `app.js` | `js/app.js` | Haupt-Entry Point | map, theme, main |
| `sw-register.js` | `js/sw-register.js` | Service-Worker-Registrierung (externe Datei wegen CSP) | - |
| `main.js` | `js/main.js` | Core-Logik, Data-Fetching, Alarm-Ausführung, Statuspunkt der Aktualisierung | data, ui, geometry, locale, settings, settings-ui, utils, refresh, fetch-helper |
| `fetch-helper.js` | `js/fetch-helper.js` | Fetch mit Status- und JSON-Prüfung | - |
| `map.js` | `js/map.js` | Leaflet Map mit direkten OpenStreetMap-Kacheln (Dark Mode per CSS-Filter auf `.leaflet-tile`, kein API-Key), Markers, Abschnittslinien-Toggle (standardmäßig ausgeblendet, Schaltfläche in der eingeklappten Leiste Werkzeuge) | Leaflet, Turf |
| `ui.js` | `js/ui.js` | DOM-Manipulation, Rendering, `shouldTriggerNotification`, zentraler `escapeHtml`-Helper (XSS-Schutz) | data, geometry, locale, settings |
| `settings.js` | `js/settings.js` | Warnparameter: Defaults, Validierung, localStorage, Export | - |
| `settings-ui.js` | `js/settings-ui.js` | Einstellungsdialog inkl. Zwischenablage-Export | settings, data, locale |
| `push-manager.js` | `js/push-manager.js` | Web-Push-Anmeldung nach Permission-Prompt, Abmelden in den Einstellungen | Service Worker, Notification API |
| `data.js` | `js/data.js` | WKT-Polygone, Übersetzungen | geometry |
| `geometry.js` | `js/geometry.js` | Turf.js Helpers | Turf.js |
| `locale.js` | `js/locale.js` | i18n, Date Formatting | Intl API |
| `theme.js` | `js/theme.js` | Dark/Light Mode | CSS Variables |
| `utils.js` | `js/utils.js` | Helper Functions | - |

---

## 📊 Datenfluss

### 1. Start-up Sequence

```
1. index.html lädt
   │
   ├─► sw.js (Service Worker, Registrierung über js/sw-register.js)
   ├─► manifest.json (PWA)
   └─► js/app.js
         │
         └─► js/main.js (importiert alle Module)
               │
               ├─► initMap()     → js/map.js
               ├─► initUI()      → js/ui.js
               ├─► loadData()    → proxy.php
               └─► startTimer()  → refreshLoop()
```

### 2. Data Fetching

```
1. refreshTrafficData()
   │
   ├─► fetch(proxy.php)
   │
   ├─► JSON.parse(response)
   │   ├─► alerts
   │   ├─► jams
   │   └─► irregularities
   │
   ├─► parseWKT() → js/data.js
   │   └─► Polygon Coords
   │
   ├─► categorizeByGeometry() → js/geometry.js
   │   ├─► isPointInPolygonTurf()
   │   └─► isLineInPolygonTurf()
   │
   ├─► filterAndTagData()
   │   ├─► severityLevel (1-5)
   │   └─► category name
   │
   └─► renderData()
       ├─► renderJams()     → js/ui.js
       ├─► renderAlerts()   → js/ui.js
       └─► renderMarkers()  → js/map.js
```

Die tatsächliche Laufzeit nutzt `refreshData()` in `js/main.js`. Der Abruf läuft
im Hintergrund: `#status` erscheint nur beim ersten Laden oder bei einem Fehler.
Spätere Auto-, Manuell-, Zoom- und Sichtbarkeits-Refreshes lassen die aktuelle
Liste und Karte stehen, bis die neuen Daten bereit sind. `#last-updated` und der
Countdown liegen in der eingeklappten Leiste **Werkzeuge**. Dauerhaft sichtbar
bleibt der Statuspunkt `#refresh-status` neben der Überschrift: grün bei
plangerecht laufender Aktualisierung, gelb während eines Abrufs, rot wenn die
automatische Aktualisierung nicht funktioniert. Den Zustand berechnet
`resolveRefreshHealth()` in `js/refresh.js`.

`renderUI()` in `js/ui.js` merkt sich vor dem Neuaufbau die Scrollposition von
`#list-container` und den Auf-/Zuklappzustand jedes Abschnitts über
`data-category` und `data-section`. Nach `replaceChildren` werden beide wiederhergestellt.
Neue Abschnitte verwenden die bisherigen Standardwerte. Die früheren Meldungen
eines Bereichs haben keine eigene Zwischenüberschrift mehr: der Bereichsname
selbst klappt diese Karten auf und zu. Unfälle, Staus, Sperrungen und
Verkehrsstörungen behalten ihre eigenen Abschnitte.

Kartenlayer werden ohne leeren Zwischenzustand getauscht: neue Unfallmarker,
Cluster-Marker und Stau-Linien werden zuerst gebaut, dann hinzugefügt und die
vorherigen Layer entfernt. `alertClusterGroup` verwendet `chunkedLoading: false`,
damit Marker nicht in Chunks neu erscheinen.

### 3. Polygon-zuordnung

```
JAM/ALERT with lat/lng
   │
   ├─► check each category polygon
   │   │
   │   ├─► parseWKT()
   │   │   └─► Array of [lng, lat]
   │   │
   │   ├─► isPointInPolygonTurf()
   │   │   ├─► turf.point([lat, lng])
   │   │   ├─► turf.polygon([coords])
   │   │   └─► turf.booleanPointInPolygon()
   │   │
   │   └─► isLineInPolygonTurf()
   │       ├─► turf.lineString([points])
   │       └─► turf.booleanIntersects()
   │
   └─► Tag with category
       ├─► Add severity (1-5)
       └─► Add category name
```

---

## 🗺️ Polygon-System

### WKT Format

```wkt
POLYGON((lng1 lat1, lng2 lat2, lng3 lat3, lng1 lat1))
```

Beispiel:
```javascript
const wkt = "POLYGON((11.123 49.234, 11.234 49.345, 11.345 49.456, 11.123 49.234))";
```

### Polygon-Struktur

```javascript
{
  name: "A3 RettZufahrt -> RA Spessart Nord (F)",
  wkt: "POLYGON((...))"
}
```

> Hinweis: Die früheren `notifications`-Blöcke in `js/data.js` sind für die
> Benachrichtigungsprüfung nicht mehr maßgeblich. Warnparameter werden global über die UI
> eingestellt und in `js/settings.js` verwaltet.

### Validierung

```javascript
// geometry.js
function isValidRing(coords) {
  if (!validateCoordinates(coords) || coords.length < 3) {
    return false;
  }
  // Mindestens 3 eindeutige Punkte
  const unique = [];
  for (const c of coords) {
    if (!unique.some(u => samePoint(u, c))) {
      unique.push(c);
      if (unique.length === 3) return true;
    }
  }
  return false;
}
```

### Aktuelle Polygone

| Name | Typ | Beschreibung |
|------|-----|--------------|
| A3 RettZufahrt → RA Spessart Nord | A3 | Rettungszugang |
| A3 RA Kohlsberg Nord → RettZufahrt | A3 | Nordabschnitt |
| A3 AS Marktheidenfeld → RA Kohlsberg Nord | A3 | Mitte |
| A3 RA Kohlsberg Süd → AS Marktheidenfeld | A3 | Südabschnitt |
| A3 RA Spessart Nord → Rohrbrunn | A3 | Nord |
| A3 AS Rohrbrunn → RA Spessart Süd | A3 | Süd |
| St 2312 | Local | Strecke |
| Bischbrunn | Local | Ort |
| Other | Fallback | Alle anderen |

---

## 🔔 Alarm-System

### Warnparameter (UI)

Die **Warnregeln pro Bereich** liegen in `config/areas.json` (Feld `notifications` je Area) und sind
die Source of Truth für Dashboard **und** server-seitigen Push (`alert.php`). Über **„⚙️ Warnungen“**
lässt sich die Matrix als Entwurf bearbeiten, damit die Konfiguration in die Zwischenablage und
danach per Git/PR in die JSON kommt. Der Entwurf bleibt im offenen Dialog. Speichern, erneutes
Öffnen und ein Reload stellen wieder die ausgelieferte Config her. Live-Alarme, ntfy und Web Push
lesen weiter `config/areas.json`. Nur die **Benachrichtigungs-Methoden** (sound/visual/popup/desktop)
bleiben lokal unter `warningNotificationMethods` in `localStorage`. Verwaltet wird das in
`js/settings.js`, UI in `js/settings-ui.js`.

```javascript
{
  areas: {
    'St 2312': {                         // Bereichsname aus rawCategories
      alerts: ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD'],
      weather: false,                    // HAZARD_WEATHER* und HAZARD_ON_ROAD_ICE
      jams: [3, 4, 5],                   // Stau-Level 1-5
      webPush: {                         // Zusatzkanal; fehlende Schalter gelten als an
        accidents: true,                 // ACCIDENT
        hazards: true,                   // HAZARD ohne Wetter und Glatteis
        reports: true,                   // JAM, CONSTRUCTION, ROAD_CLOSED, Irregularities
        jams: true                       // Jam-Level des Bereichs, einschließlich Level 5
      }
    },
    'Andere': {                          // alles außerhalb der angelegten Bereiche
      alerts: ['ACCIDENT', 'ROAD_CLOSED', 'JAM', 'HAZARD'],
      weather: false,
      jams: [3, 4, 5],
      webPush: { accidents: true, hazards: true, reports: true, jams: true }
    }
    // ... weitere Bereiche aus WARNING_AREA_NAMES
  },
  methods: {                             // globale Benachrichtigungswege
    sound: true,
    visual: true,
    popup: true,
    desktop: true
  }
}
```

- `WARNING_AREA_NAMES` wird aus `rawCategories` abgeleitet (inkl. `Andere` für den Fallback außerhalb
  der Polygone) und über `new Set(...)` dedupliziert, damit doppelte Kategorienamen nicht zu doppelten
  Matrixzeilen oder Export-Keys führen. `DEFAULT_WARNING_SETTINGS` enthält pro Bereich `alerts`,
  `weather`, `jams`.
- `normalizeWarningSettings()` filtert unbekannte Bereiche/Werte, entfernt Duplikate, füllt
  fehlende Bereiche aus den Defaults (bzw. `GENERAL_AREA_SETTINGS` für neue/unbekannte Bereiche) und
  migriert alte globale Einstellungen (`alerts`/`weather`/`jams` auf oberster Ebene) auf alle
  Bereiche; leere Listen bleiben erhalten.
- Linien-Bereichen (`LINESTRING`) werden Meldungen über `matchPointToLine` / `matchLineToLine`
  mit `LINE_MATCH_TOLERANCE_METERS = 100` (100 m) zugeordnet; damit werden auch leicht neben der
  gezeichneten Linie liegende Waze-Meldungen erkannt. `isPointNearLineTurf` / `isLineNearLineTurf`
  bleiben als boolesche Wrapper erhalten.
- `assignToCategory()` bewertet alle Kategorien statt beim ersten Treffer abzubrechen. Bei
  richtungsgebundenen Linien (Name enthält `(F)`, `(Wü)`/`(Wu)`/`(Wue)` oder `(W)`) entspricht die
  WKT-Punktreihenfolge der Fahrtrichtung; die Fahrtrichtung von Alerts kommt aus `magvar`, die von
  Staus aus der Reihenfolge der Waze-Liniensegmente. Passende Kandidaten werden gegenüber
  Gegenrichtungs-Kandidaten bevorzugt, richtungsneutrale Polygone und nicht richtungsgebundene
  Linien bleiben im Rennen. Alerts werden nach kleinster Distanz, Staus nach größtem
  Abdeckungsanteil (innerhalb der 100-m-Toleranz bzw. im Polygon) gewählt; Tie-Break ist die
  Reihenfolge in `rawCategories`. Gibt es nur eine Gegenrichtungs-Linie in Reichweite, wird sie als
  Fallback weiter verwendet, damit Bereiche ohne eigene Gegenrichtungs-Linie (z. B.
  Weibersbrunn–Rohrbrunn) weiter alarmieren.
- `getWarningSettings()` liest Bereichsregeln aus `config/areas.json` (via `loadAreasConfig()`);
  `saveWarningSettings()` / `resetWarningSettings()` betreffen nur noch die Methoden.
- `isWeatherAlert(item)` erkennt Wetterwarnungen: `type === 'HAZARD'` und `subtype` beginnt mit
  `HAZARD_WEATHER` oder ist `HAZARD_ON_ROAD_ICE`.
- `normalizeWarningSettings()` baut die Live-Bereiche weiter nur aus `config/areas.json`.
  `readWarningSettingsFromForm()` liest den Matrix-Entwurf inklusive `webPush`; `irregularities`
  bleiben aus der geladenen Config.
- `serializeWarningSettings(settings)` schreibt die geladene `areas.json` als gültiges JSON
  (2 Leerzeichen, abschließender Zeilenumbruch). Übernommen werden der Matrix-Entwurf für
  `alerts`, `weather`, `jams` und `webPush`. `bigPolygonWKT`, Geometrie, Namen, `irregularities`
  und unbekannte Felder bleiben aus der geladenen Datei. `methods` gehören nicht in den Export.
- `copyWarningSettingsToClipboard(settings)` kopiert dieses JSON über die Clipboard-API
  (`navigator.clipboard.writeText`), mit Fallback über eine temporäre Textarea und
  `document.execCommand('copy')`. Die Export-Sektion im Dialog kopiert die aktuelle Formularauswahl
  und zeigt Erfolg/Fehler über `#settings-export-status`; es gibt keine Server-Speicherung und keine
  Anmeldung.

### Push-Benachrichtigungen (ntfy und Web Push)

```
config/areas.json
    ├─► js/data.js (loadAreasConfig) → Dashboard
    └─► lib/areas.php → alert.php (CLI, cron)
            ├─► lib/geometry.php + lib/alert-assign.php (Zuordnung wie Client)
            ├─► lib/state.php (gesehene IDs, exklusive Lock-Datei + atomares JSON in sys_get_temp_dir)
            └─► lib/delivery.php
                    ├─► lib/ntfy.php (ein gemeinsames Topic) → ntfy.sh / self-hosted
                    └─► lib/webpush.php (VAPID) → Browser-Push-Dienst → sw.js
```

- `alert.php` ist **nur per CLI** ausführbar; HTTP-Aufrufe erhalten **403**.
- Topic: alle ntfy-Warnungen gehen an ein Topic. Der Name kommt aus `NTFY_TOPIC` in `.env`.
  Ist die Variable leer, gilt noch `NTFY_FALLBACK_TOPIC`. Sind beide leer, ist der Default
  `feuerwehr-oberndorf-verkehr`. Bereichs-Slugs `verkehr-…` sind kein Versandziel mehr.
  Der Bereichsname steht weiter im Nachrichtentitel.
- Wetter: `alertShouldNotify()` in `lib/alert-assign.php` sendet keine Wetterwarnungen
  (`HAZARD_WEATHER…`) und kein Glatteis (`HAZARD_ON_ROAD_ICE`).
- Waze-Feed: dieselbe `WAZE_API_URL` und derselbe `User-Agent` wie `proxy.php`.
- ntfy bleibt der Standardkanal und folgt `alertShouldNotify()`. Web Push ist zusätzlich
  über `WEB_PUSH_ENABLED` und ein VAPID-Schlüsselpaar konfigurierbar und hängt zusätzlich
  an `alertShouldSendWebPush()`. Fehlen die Schlüssel, wird Web Push übersprungen;
  der ntfy-Versand läuft weiter. `deliverySend()` kann Web Push mit dem fünften Argument
  unterdrücken, ohne ntfy zu überspringen. Fehlende `notifications.webPush`-Schalter
  gelten als an; nur explizites `false` schaltet eine Gruppe aus.
- Unfälle sind `ACCIDENT`. Gefahren sind `HAZARD` ohne Wetter und Glatteis. Meldungen
  sind `JAM`, `CONSTRUCTION`, `ROAD_CLOSED` und Irregularities. Stau sind die Jam-Level
  des Bereichs, einschließlich Level 5.
- Die lokalen Dashboard-Alarme (`shouldTriggerNotification()`) bleiben unverändert und
  folgen den Web-Push-Schaltern nicht.
- Die Verschlüsselung (RFC 8291 / RFC 8188) und VAPID (RFC 8292) nutzen die vorhandene
  PHP-OpenSSL-Erweiterung, ohne zusätzliche Composer-Bibliothek.
- Clients melden sich über `push-subscribe.php` an, erst nach explizitem Permission-Prompt.
  VAPID-Status und Service-Worker-Registrierung werden vorher geladen, damit
  `pushManager.subscribe` noch in der Nutzeraktivierung liegt.
  Eine bereits vorhandene Subscription wird beim nächsten Öffnen ohne neuen Prompt
  erneut an den Server geschickt.
  `sw.js` zeigt eingehende Pushes mit `showNotification` an, auch wenn kein Tab offen ist.
- Der Zustell-Claim bleibt bestehen, sobald ntfy oder mindestens ein Web-Push-Ziel
  erfolgreich war. So wiederholt ein ntfy-Fehler keine bereits zugestellten Web-Push-Nachrichten.
- Subscription-Endpunkte sind auf bekannte Push-Hosts begrenzt. Vor dem Versand wird die
  aufgelöste öffentliche IP festgehalten und die Verbindung dorthin mit dem ursprünglichen
  Hostnamen aufgebaut. Ein einzelner Versandversuch hat 5 Sekunden, der gesamte
  Web-Push-Lauf höchstens 20 Sekunden.
- Die Subscription-Datei wird unter einer eigenen Lock-Datei gelesen und per Temp-Datei
  plus `rename` ersetzt. Ein abgebrochener Schreibvorgang lässt die vorherige Liste stehen.
  Die Temp-Datei wird vor dem Schreiben auf `0660` gesetzt, damit Endpunkte und
  `auth`-Geheimnisse nicht kurzzeitig weltlesbar sind. Fehlt die Lock-Datei oder ist das
  Verzeichnis nur lesbar, bleibt eine vorhandene Liste trotzdem lesbar.
  Nach einem Wechsel des VAPID-Schlüssels gilt eine bestehende Browser-Anmeldung als
  veraltet. Beim erneuten Aktivieren wird der bisherige Endpunkt auf dem Server entfernt.
  Beim Öffnen der PWA meldet `syncExistingWebPushSubscription()` eine vorhandene,
  passende Browser-Subscription erneut per `POST push-subscribe.php` an. Der Abgleich
  fragt keine neue Berechtigung an und legt keine neue Subscription an.
- Testalarm: `js/main.js` ruft `POST test-alarm.php` auf. Der Endpunkt sendet über
  `lib/ntfy.php` an dasselbe Topic mit Priorität `high` und Titel `Verkehr: Testalarm`.
  Nach erfolgreichem ntfy-Versand ruft er `deliverySendWebPush()` aus `lib/delivery.php`
  auf und erreicht damit alle gespeicherten PWA-Subscriptions über `lib/webpush.php`.
  Die Bereichsschalter `notifications.webPush` gelten für den Testalarm nicht.
  Die lokale Desktop-Benachrichtigung des Buttons erscheint nur auf dem auslösenden Gerät.
  Ist Web Push deaktiviert oder fehlen VAPID-Schlüssel, bleibt der ntfy-Testalarm
  erfolgreich und die Antwort setzt `"webPush": false`.
  Er ist per HTTP erreichbar, nur POST, nur gleicher Origin, und verlangt
  `TEST_ALARM_SECRET` aus der Server-`.env` im Header `X-Test-Alarm-Secret`.
  Das Geheimnis ist kein Client-Default. Fehlt es auf dem Server, sendet der Endpunkt
  kein ntfy. Zusätzlich gelten Rate-Limits pro Client und serverweit.
  Der Versand echter Verkehrswarnungen bleibt in `alert.php`.

### Alarm-Trigger

```
1. Nutzer klickt "Testalarm" oder
2. refreshData() lädt Alerts/Staus von proxy.php
   │
   ├─► assignToCategory() → Kategorie (Bereich oder „Andere“)
   ├─► shouldTriggerNotification(item, itemType, category.name, warningSettings) → js/ui.js
   │     ├─► Bereichseinstellungen = warningSettings.areas[category.name] (Fallback „Andere“)
   │     ├─► alerts: Wetterwarnung → bereich.weather
   │     │           sonstige → bereich.alerts.includes(item.type)
   │     ├─► jams: bereich.jams.includes(item.level)
   │     └─► irregularities: bereich.irregularities (falls mitgeliefert)
   │
   └─► triggerImportantAlert(item, itemType, categoryName) → js/main.js
         ├─► dedupliziert über appState.notifiedIds
         ├─► methods.sound   → playAttentionBeep(3) (880 Hz, 3× ca. 350 ms)
         ├─► methods.visual  → triggerVisualAlarm() (3× roter Blitz + Popup-Puls)
         ├─► methods.popup   → showImportantPopup() (30 s Countdown)
         └─► methods.desktop → Notification API (nur wenn unterstützt; Berechtigung erteilt)
```

Ton und visueller Alarm laufen nur nach der ersten Nutzer-Interaktion (Autoplay-Regel) und
werden über `appState.isAlarmPlaying` gegen Überlagerung geschützt. Der Testalarm verwendet
ebenfalls die konfigurierten Benachrichtigungswege und sendet zusätzlich `POST test-alarm.php`
für die ntfy-Nachricht und, sofern eingerichtet, den Web Push an die PWA.

Die Notification API wird nur genutzt, wenn der Browser sie unterstützt: `isNotificationSupported()`
prüft `window.Notification`, bevor eine Berechtigung angefragt oder eine Benachrichtigung erzeugt
wird. Ist die API nicht verfügbar (z. B. ältere Browser oder nicht-sichere Kontexte), entfallen
nur die Desktop-Benachrichtigungen; akustischer Alarm, visueller Alarm und Popup bleiben verfügbar.

### XSS-Schutz (Escaping)

Alle user-provided Daten aus dem Waze-Feed werden vor dem Einfügen in den DOM über den
zentralen `escapeHtml`-Helper in `js/ui.js` HTML-escapt. Die Funktion wandelt die fünf
HTML-spezifischen Zeichen (`&`, `<`, `>`, `"` und `'`) in harmlose Entities um und gibt
leere oder falsche Werte als leeren String zurück.

Genutzt wird der Helper von:

- den Content-Buildern `buildAlertContent`, `buildJamContent` und
  `buildIrregularityContent` (Straßen-, Stadt- und Meldungs-Typen),
- `formatCategoryName` (Kategorie-Überschrift im Rendering),
- `showImportantPopup` in `js/main.js` (Titel, Kategorie und Body des Benachrichtigungs-Popup),
- dem Warnungs-Einstellungsdialog in `js/settings-ui.js` (Bereiche, Felder und Options-Labels).

Damit kann aus keinem API-Feld prägendes Markup eingeschleust werden. Die Escaping-Logik ist
durch Tests in `.github/scripts/escaping.test.mjs` abgesichert.

## 🔌 API-Integration

### Waze Partner Hub API

Die Ziel-URL der Waze-Partner-Hub-API wird **nicht** im Code konfiguriert, sondern über
die Umgebungsvariable `WAZE_API_URL` eingelesen (siehe `.env.example`):

```php
// proxy.php – URL kommt aus der Umgebung, niemals hardcodet
$waze_api_url = getEnvVar('WAZE_API_URL', null);
```

Beispiel für den Wert in `.env`:

```
WAZE_API_URL=https://www.waze.com/row-partnerhub-api/partners/{PARTNER_ID}/waze-feeds/{FEED_UUID}
```

### Rate Limiting

`proxy.php` limitiert Anfragen pro Client, damit die Upstream-Waze-API nicht geflutet
wird. Die Konfiguration erfolgt über Umgebungsvariablen (siehe `.env.example`):

| Variable | Bedeutung | Default |
|---|---|---|
| `RATE_LIMIT_MAX_REQUESTS` | Maximale Requests pro Zeitfenster | `120` |
| `RATE_LIMIT_WINDOW_SECONDS` | Länge des Zeitfensters | `300` |
| `RATE_LIMIT_SECRET_KEY` | Server-seitiger Secret für den Client-Key | (entfällt) |

Der Client-Key ist ein HMAC aus IP-Endpunkt und Secret – die rohe IP wird nicht
auf der Platte gespeichert. Die Zählung lebt in einer JSON-Datei unter
`sys_get_temp_dir()`, gesichert gegen parallele Zugriffe mit `flock()`.

Bei Überschreitung antwortet `proxy.php` mit HTTP `429` und einem `Retry-After`-Header:

```json
{
  "error": "rate_limit_exceeded",
  "message": "Rate-Limit überschritten. Bitte später erneut versuchen.",
  "retryAfter": 246
}
```

#### Antwort-Format

```json
{
  "alerts": [
    {
      "id": "alert-123",
      "startTime": 1698765432000,
      "roadName": "A3",
      "location": {
        "x": 11.1234,
        "y": 49.2345
      },
      "type": "ACCIDENT",
      "subtype": "ACCIDENT_MAJOR",
      "severity": 4,
      "thumbsUp": 15,
      "confidence": 0.95
    }
  ],
  "jams": [
    {
      "id": "jam-456",
      "startTime": 1698765432000,
      "roadName": "St 2312",
      "location": {
        "x": 11.2345,
        "y": 49.3456
      },
      "seconds": 300,
      "length": 1500,
      "speed": 10,
      "severity": 2,
      "level": 3
    }
  ],
  "irregularities": [
    {
      "id": "irregular-789",
      "startTime": 1698765432000,
      "roadName": "Bischbrunn",
      "location": {
        "x": 11.3456,
        "y": 49.4567
      },
      "type": "CONSTRUCTION",
      "severity": "HUGE",
      "speed": 0
    }
  ]
}
```

### Security-Header und AMweb

Apache setzt die Header in `.htaccess`. Die globale CSP erlaubt nur eigene Skripte (`script-src 'self'`), Waze/Overpass-Verbindungen und OpenStreetMap-Bilder. `sw.js` erhält eine eigene CSP, die in `script-src` zusätzlich das Workbox-CDN `https://storage.googleapis.com` erlaubt und sonst der globalen Policy entspricht; für einen Service Worker gilt die CSP seiner eigenen Skript-Antwort, nicht die der Seite. `frame-ancestors *` lässt die Einbettung in Alamos AMweb zu. `X-Frame-Options: DENY` darf nicht gesetzt werden, weil AMweb die Seite als iframe lädt.

### CORS-Handling

```php
// proxy.php
$allowedOrigins = [
    'https://sebabahn.at',
    'https://www.sebabahn.at',
    'https://sebabahn.github.io',
    'http://localhost:8080',
    'http://localhost:3000',
];

if (isset($_SERVER['HTTP_ORIGIN']) && in_array($_SERVER['HTTP_ORIGIN'], $allowedOrigins)) {
    header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);
}
```

### ETag-Caching

```php
$our_etag = '"' . md5($full_url . date('Y-m-d\TH')) . '"';

if ($_SERVER['HTTP_IF_NONE_MATCH'] === $our_etag) {
    http_response_code(304);
    exit;
}
header('ETag: ' . $our_etag);
```

---

## 🚢 Deployment

### Voraussetzungen

- PHP >= 7.4 mit `openssl` und `curl`
- Apache/Nginx mit PHP-FPM
- HTTPS (empfohlen für PWA und Notifications)

### Apache Konfiguration

```apache
<VirtualHost *:80>
    ServerName verkehr.example.com
    DocumentRoot /var/www/verkehr
    RewriteEngine On
    RewriteCond %{HTTPS} off
    RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
</VirtualHost>

<VirtualHost *:443>
    ServerName verkehr.example.com
    DocumentRoot /var/www/verkehr
    SSLEngine on
    SSLCertificateFile /etc/ssl/certs/example.com.crt
    SSLCertificateKeyFile /etc/ssl/private/example.com.key
    
    <Directory /var/www/verkehr>
        Options Indexes FollowSymLinks
        AllowOverride All
        Require all granted
        
        # Service Worker Scope
        Header set Service-Worker-Allowed "/"
        
        # Cache-Control für statische Assets
        <FilesMatch "\.(js|css|png|jpg|ico)$">
            Header set Cache-Control "max-age=31536000"
        </FilesMatch>
    </Directory>
</VirtualHost>
```

### Nginx Konfiguration

```nginx
server {
    listen 80;
    server_name verkehr.example.com;
    return 301 https://$server_name$request_uri;
}

server {
    listen 443 ssl;
    server_name verkehr.example.com;
    
    root /var/www/verkehr;
    index index.html;
    
    ssl_certificate /etc/ssl/certs/example.com.crt;
    ssl_certificate_key /etc/ssl/private/example.com.key;
    
    location / {
        try_files $uri $uri/ =404;
    }
    
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/var/run/php/php-fpm.sock;
    }
    
    location /sw.js {
        add_header Cache-Control "no-cache";
    }
    
    location /manifest.json {
        add_header Cache-Control "public, max-age=86400";
    }
}
```

### Plesk Deployment

1. Repository in Plesk verlinken
2. Deployment-Befehl entfernen: `npm ci && npm run build`
3. DocumentRoot auf Hauptverzeichnis setzen
4. Dateien prüfen:
   - ✅ `index.html`
   - ✅ `js/app.js`
   - ✅ `proxy.php`
   - ✅ `sw.js`
   - ✅ `manifest.json`
   - ✅ `vendor/`

### HTTPS mit Let's Encrypt

```bash
sudo apt install certbot python3-certbot-apache
sudo certbot --apache -d verkehr.example.com
sudo systemctl reload apache2
```

---

## 👨‍💻 Entwicklung

### Local Development

```bash
# PHP built-in server
php -S 127.0.0.1:8000

# Mit http-server (Node.js)
npx http-server -p 8080
```

### Linting

```bash
# ESLint
npx eslint js/*.js

# Formatierung
npx prettier --write js/*.css css/*.css
```

### Testen

Die Tests liegen als `*.test.mjs` unter `.github/scripts/` und nutzen die eingebaute
`node:test`-Laufzeit — es gibt keine externe Test-Framework-Abhängigkeit.

```bash
# Alle Tests ausführen
node --test .github/scripts/*.test.mjs

# Einzelne Testdatei ausführen
node --test .github/scripts/geometry.test.mjs
```

Der PHP-Test `tests/proxy.test.php` (CORS-Validierung für `proxy.php`) läuft separat
und setzt einen laufenden Server voraus; er wird nicht in der CI ausgeführt.

### Debugging

```javascript
// Browser Console
// 1. Daten anzeigen
console.log(appState.data);

// 2. Polygone validieren
console.log(appState.categories);

// 3. Alarm testen
import { triggerTestAlarm } from './js/main.js';
triggerTestAlarm();
```

### Service Worker Update

1. `CACHE_VERSION` in `sw.js` erhöhen
2. Seite neu laden (Ctrl+Shift+R)
3. DevTools > Application > Service Workers > Unregister
4. Seite neu laden

---

## 📈 Performance

### Optimierungen

| Optimierung | Vorher | Nachher |
|-------------|--------|---------|
| Load Time | 2.5s | 1.2s |
| First Interactive | 3.8s | 1.8s |
| Bundle Size | 450KB | 320KB |
| Lighthouse PWA | 78 | 98 |

### Empfehlungen

- ✅ Service Worker für Caching
- ✅ Image-Optimierung (WebP)
- ✅ CSS/JS Minification
- ✅ HTTP/2 aktivieren
- ✅ CDN für Assets

---

## 🐛 Troubleshooting

### Problem: Keine Daten angezeigt

**Lösung:**
1. Browser Console prüfen (F12)
2. `proxy.php` direkt aufrufen
3. CORS-Header prüfen
4. Waze API Token validieren

### Problem: Service Worker Cache-Probleme

**Lösung:**
```javascript
// In der Konsole
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => {
    for (let registration of registrations) {
      registration.unregister();
    }
  });
}
```

### Problem: Dark Mode nicht sichtbar

**Lösung:**
```css
/* In css/design.css */
:root {
  --bg-color: #ffffff;
  --text-color: #333333;
}
.dark-mode {
  --bg-color: #1a1a1a;
  --text-color: #f0f0f0;
}
```

---

## 📚 Referenzen

- [Leaflet.js Documentation](https://leafletjs.com/)
- [Turf.js Documentation](https://turfjs.org/)
- [Waze Partner Hub API](https://www.waze.com/partnerhub)
- [PWA Specification](https://web.dev/progressive-web-apps/)
- [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)

---

**Version**: 1.3.0  
**Letzte Aktualisierung**: 2024-11-15