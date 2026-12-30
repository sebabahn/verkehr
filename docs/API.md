# 🔌 API-Dokumentation - Verkehrsdashboard

Dokumentation der API-Endpunkte und Integrationen für das Verkehrsdashboard.

---

## 📖 Inhalt

- [Übersicht](#übersicht)
- [Waze API Proxy](#waze-api-proxy)
- [Tile Proxy](#tile-proxy)
- [Web-Push-Subscriptions](#web-push-subscriptions)
- [Testalarm](#testalarm)
- [Frontend Integration](#frontend-integration)
- [Event API](#event-api)
- [Data Models](#data-models)
- [Sample Requests](#sample-requests)

---

## 🌐 Übersicht

### API-Endpunkte

| Endpunkt | Methode | Beschreibung | Auth |
|----------|---------|--------------|------|
| `/proxy.php` | GET | Waze Traffic Data | kein |
| `/tile.php` | GET | OpenStreetMap Tiles | kein |
| `/push-subscribe.php` | GET, POST | Web-Push-Status und Subscriptions | kein |
| `/test-alarm.php` | POST | Testalarm per ntfy und optional Web Push | Origin plus `TEST_ALARM_SECRET` |
| `/sw.js` | GET | Service Worker | kein |
| `/manifest.json` | GET | PWA Manifest | kein |

### Antwort-Formate

- **JSON:** `application/json`
- **Tiles:** `image/png`
- **HTML:** `text/html`
- **CSS:** `text/css`
- **JS:** `application/javascript`

### Caching Headers

```
Cache-Control: no-cache, no-store, must-revalidate
ETag: "abc123..."
X-Proxy-Cache: MISS/HIT
```

---

## 🔌 Waze API Proxy

### Endpunkt

```
GET /proxy.php
```

### Parameter

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `format` | int | no | 1 | Response format |
| `types` | string | no | all | Filter types (alerts,jams,irregularities) |
| `thumbsup` | string | no | false | Include thumbs up count |

### Request Beispiel

```bash
curl -X GET "https://verkehr.example.com/proxy.php?format=1&thumbsup=true"
```

### Antwort Format

```json
{
  "alerts": [
    {
      "id": "alert-1698765432-123456",
      "startTime": 1698765432000,
      "endTime": 0,
      "roadName": "A3",
      "roadSegmentId": "123456789",
      "location": {
        "x": 11.123456,
        "y": 49.234567
      },
      "subtype": "ACCIDENT_MAJOR",
      "type": "ACCIDENT",
      "severity": 4,
      "confidence": 0.95,
      "thumbsUp": 15,
      "reportDescription": "Mehrere Autos an der Unfallstelle",
      "reportRating": 5
    }
  ],
  "jams": [
    {
      "id": "jam-1698765432-123456",
      "startTime": 1698765432000,
      "endTime": 0,
      "roadName": "St 2312",
      "roadSegmentId": "987654321",
      "location": {
        "x": 11.234567,
        "y": 49.345678
      },
      "seconds": 300,
      "length": 1500,
      "speed": 10,
      "severity": 2,
      "level": 3,
      "thumbsUp": 5,
      "delay": 300,
      "jammedSpeed": 10,
      "waitingForTraffic": 0
    }
  ],
  "irregularities": [
    {
      "id": "irregular-1698765432-123456",
      "startTime": 1698765432000,
      "endTime": 0,
      "roadName": "Bischbrunn",
      "roadSegmentId": "456789123",
      "location": {
        "x": 11.345678,
        "y": 49.456789
      },
      "type": "CONSTRUCTION",
      "subtype": "ROAD_WORKS_MAJOR",
      "severity": "HUGE",
      "speed": 0,
      "thumbsUp": 2,
      "regularSpeed": 50,
      "congestion": "HIGH"
    }
  ]
}
```

### Status Codes

| Code | Beschreibung |
|------|--------------|
| 200 | OK - Daten erfolgreich abgerufen |
| 304 | Not Modified - ETag unchanged |
| 400 | Bad Request - Invalid parameters |
| 404 | Not Found - Resource not found |
| 502 | Bad Gateway - Waze API error |
| 503 | Service Unavailable - Konfiguration fehlt (`config_missing`) |
| 504 | Gateway Timeout - Waze API timeout |

### Konfiguration

Die Ziel-URL der Waze API wird über die Umgebungsvariable `WAZE_API_URL` konfiguriert
(`.env`-Datei im Projekt-Wurzelverzeichnis, Vorlage in `.env.example`). Die URL wird
**niemals** im Code hardcodet und taucht auch nicht in Fehlermeldungen auf.

### Error Response

Fehlermeldungen sind generisch und enthalten **keine** internen URLs oder Konfigurationsdaten:

```json
{
  "error": "config_missing",
  "message": "Konfigurationsfehler: WAZE_API_URL nicht gesetzt",
  "time": "2024-11-15T10:30:00+01:00"
}
```

```json
{
  "error": "could_not_fetch",
  "message": "Fehler beim Abruf des Waze-Feeds",
  "time": "2024-11-15T10:30:00+01:00"
}
```

---

## 🗺️ Tile Proxy

### Endpunkt

```
GET /tile.php
```

### Parameter

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `x` | int | yes | - | Tile X coordinate |
| `y` | int | yes | - | Tile Y coordinate |
| `z` | int | yes | - | Zoom level |
| `type` | string | no | map | Tile type (map, satellite) |

### Request Beispiel

```bash
curl -X GET "https://verkehr.example.com/tile.php?x=12345&y=67890&z=15"
```

### Antwort

- **Content-Type:** `image/png`
- **Cache-Control:** `max-age=31536000`

---

## Web-Push-Subscriptions

Neuer, klar begrenzter Endpunkt. `proxy.php` bleibt unverändert.

### Status

```
GET /push-subscribe.php
```

```json
{
  "enabled": true,
  "publicKey": "BASE64URL_VAPID_PUBLIC_KEY",
  "reason": null
}
```

`enabled` ist nur `true`, wenn `WEB_PUSH_ENABLED` aktiv ist und gültige VAPID-Schlüssel
vorliegen. Sonst ist `publicKey` `null` und `reason` ist `disabled` oder `vapid_missing`.
Der private VAPID-Schlüssel wird nie ausgeliefert.

### Anmelden

```
POST /push-subscribe.php
Content-Type: application/json
```

```json
{
  "action": "subscribe",
  "subscription": {
    "endpoint": "https://fcm.googleapis.com/fcm/send/…",
    "keys": {
      "p256dh": "…",
      "auth": "…"
    }
  }
}
```

Nur HTTPS-Endpunkte der Push-Dienste FCM, Mozilla autopush, Apple Web Push und
Windows Notification Service. Erfolg: `{ "ok": true }`. Dieselbe Subscription darf
erneut gesendet werden; der Server aktualisiert den Eintrag und behält die übrigen Geräte.
Ohne Server-Konfiguration: HTTP `503` und `webpush_unavailable`.
Ist die Subscription-Grenze erreicht, antwortet der Endpunkt mit HTTP `409` und
`subscription_limit`. Bestehende Geräte werden dabei nicht verdrängt.

### Abmelden

```json
{
  "action": "unsubscribe",
  "endpoint": "https://fcm.googleapis.com/fcm/send/…"
}
```

POST braucht einen passenden `Origin`- oder `Referer`-Host. Fehlt beides oder weicht der
Host ab, antwortet der Endpunkt mit HTTP `403`. Der Endpunkt ist rate-limitiert.

---

## 🔔 Testalarm

### Endpunkt

```
POST /test-alarm.php
```

Sendet eine ntfy-Nachricht an das gemeinsame Topic (`NTFY_TOPIC`, sonst `NTFY_FALLBACK_TOPIC`,
sonst `feuerwehr-oberndorf-verkehr`) mit Priorität `high` und dem Titel `Verkehr: Testalarm`.
Nach erfolgreichem ntfy-Versand sendet der Endpunkt denselben Testalarm zusätzlich per
Web Push an gespeicherte Subscriptions, wenn `WEB_PUSH_ENABLED` aktiv ist und gültige
VAPID-Schlüssel vorliegen. Fehlt die Web-Push-Konfiguration, bleibt der ntfy-Testalarm
erfolgreich und die Antwort setzt `"webPush": false`.
Der Aufruf muss vom Dashboard-Origin kommen und den Header `X-Test-Alarm-Secret` mit dem
Wert aus `TEST_ALARM_SECRET` tragen. Alternativ gilt `Authorization: Bearer …`.
Andere Methoden liefern 405, fremde Origins oder ein falsches Geheimnis 403.
Ist `TEST_ALARM_SECRET` leer oder kürzer als 16 Zeichen, antwortet der Endpunkt mit 503
und sendet kein ntfy. Pro Client gelten 5 erfolgreiche Aufrufe in 60 Sekunden, serverweit 10.
Das Geheimnis steht nur in der Server-`.env`, nicht im Client-Code.
Das Dashboard speichert den eingegebenen Schlüssel erst nach einer erfolgreichen Antwort.

`"webPush": true` gilt nur, wenn mindestens eine gespeicherte Subscription den Push
angenommen hat. Verkehrswarnungen laufen weiter über `alert.php`.
Die Bereichsschalter `notifications.webPush` gelten für den Testalarm nicht;
er sendet weiter an alle gespeicherten Web-Push-Geräte.

### Request Beispiel

```bash
curl -X POST "https://verkehr.example.com/test-alarm.php" \
  -H "Origin: https://verkehr.example.com" \
  -H "Accept: application/json" \
  -H "X-Test-Alarm-Secret: $TEST_ALARM_SECRET"
```

### Antwort bei Erfolg

```json
{
  "ok": true,
  "ntfy": true,
  "webPush": true
}
```

Ohne Web-Push-Konfiguration oder ohne erfolgreiche Zustellung an eine Subscription
ist `"webPush"` `false`. Der ntfy-Testalarm bleibt davon unberührt.

---

## 💻 Frontend Integration

### JavaScript Integration

```javascript
// Import module
import { refreshTrafficData, getTrafficData, getAlerts } from './js/main.js';

// Data laden
await refreshTrafficData();

// Daten abrufen
const data = getTrafficData();
console.log('Jams:', data.jams);
console.log('Alerts:', data.alerts);

// Alerts abrufen
const alerts = getAlerts();
alerts.forEach(alert => {
  console.log(alert.location);
});
```

### Event API

```javascript
// Event listeners
document.addEventListener('traffic-data-loaded', (e) => {
  console.log('Daten geladen:', e.detail);
});

document.addEventListener('alarm-triggered', (e) => {
  console.log('Alarm ausgelöst:', e.detail);
});

document.addEventListener('theme-changed', (e) => {
  console.log('Theme geändert:', e.detail);
});

document.addEventListener('zoom-changed', (e) => {
  console.log('Zoom geändert:', e.detail);
});
```

### Event Details

#### traffic-data-loaded
```javascript
{
  type: 'traffic-data-loaded',
  detail: {
    jams: [...],
    alerts: [...],
    irregularities: [...],
    timestamp: 1698765432000,
    categories: [...]
  }
}
```

#### alarm-triggered
```javascript
{
  type: 'alarm-triggered',
  detail: {
    type: 'test' | 'jam' | 'alert' | 'irregularity',
    data: {...},
    severity: 1-5,
    category: "A3 RettZufahrt..."
  }
}
```

#### theme-changed
```javascript
{
  type: 'theme-changed',
  detail: {
    isDark: boolean,
    theme: 'light' | 'dark'
  }
}
```

---

## 📦 Data Models

### Alert Model

```typescript
interface Alert {
  id: string;
  startTime: number;      // Unix timestamp (ms)
  endTime: number;
  roadName: string;
  roadSegmentId: string;
  location: {
    x: number;            // longitude
    y: number;            // latitude
  };
  subtype: string;
  type: 'ACCIDENT' | 'ROAD_CLOSED' | 'JAM' | 'HAZARD';
  severity: 1-5;
  confidence: number;     // 0.0-1.0
  thumbsUp: number;
  reportDescription: string;
  reportRating: number;
  category?: string;
  severityLevel?: number;
}
```

### Jam Model

```typescript
interface Jam {
  id: string;
  startTime: number;
  endTime: number;
  roadName: string;
  roadSegmentId: string;
  location: {
    x: number;
    y: number;
  };
  seconds: number;
  length: number;         // in meters
  speed: number;          // current speed
  severity: 1-5;
  level: 1-5;
  thumbsUp: number;
  delay: number;
  jammedSpeed: number;
  waitingForTraffic: number;
  category?: string;
  severityLevel?: number;
}
```

### Irregularity Model

```typescript
interface Irregularity {
  id: string;
  startTime: number;
  endTime: number;
  roadName: string;
  roadSegmentId: string;
  location: {
    x: number;
    y: number;
  };
  type: 'CONSTRUCTION' | 'MAINTENANCE' | 'EVENT' | 'OTHER';
  subtype: string;
  severity: 'SMALL' | 'MEDIUM' | 'LARGE' | 'HUGE';
  speed: number;
  thumbsUp: number;
  regularSpeed: number;
  congestion: string;
  category?: string;
  severityLevel?: number;
}
```

### Category Model

```typescript
interface Category {
  name: string;
  wkt: string;
  notifications: {
    alerts: string[];
    weather?: boolean;
    jams: number[];
    irregularities: string[];
    webPush?: {
      accidents: boolean;
      hazards: boolean;
      reports: boolean;
      jams: boolean;
    };
  };
}
```

`notifications.webPush` steuert je Bereich, ob ein bereits für ntfy freigegebenes
Ereignis zusätzlich per Web Push geht. Unfälle sind `ACCIDENT`, Gefahren `HAZARD`
ohne Wetter und Glatteis, Meldungen `JAM`, `CONSTRUCTION`, `ROAD_CLOSED` und
Irregularities, Stau die Jam-Level des Bereichs einschließlich Level 5. Fehlt das
Objekt oder ein einzelner Schalter, gilt der Schalter als an. Nur explizites
`false` schaltet die Gruppe für Web Push aus. ntfy folgt weiter nur der bisherigen
Bereichsregel.

---

## 🔍 Sample Requests

### 1. Alle Verkehrsmeldungen abrufen

```bash
curl -X GET "https://verkehr.example.com/proxy.php" \
  -H "User-Agent: Dashboard/1.3" \
  -H "Accept: application/json"
```

### 2. Nur Staus abrufen

```bash
curl -X GET "https://verkehr.example.com/proxy.php?types=jams" \
  -H "User-Agent: Dashboard/1.3"
```

### 3. Nur Unfälle abrufen

```bash
curl -X GET "https://verkehr.example.com/proxy.php?types=alerts&alerts=accident" \
  -H "User-Agent: Dashboard/1.3"
```

### 4. Mit Thumbs-Up

```bash
curl -X GET "https://verkehr.example.com/proxy.php?thumbsup=true" \
  -H "User-Agent: Dashboard/1.3"
```

### 5. Tile abrufen

```bash
curl -X GET "https://verkehr.example.com/tile.php?x=12345&y=67890&z=15" \
  -H "Accept: image/png"
```

---

## 🧪 Testing

### 1. Proxy Test

```bash
# response time
time curl -o /dev/null -s -w "%{http_code}" "https://verkehr.example.com/proxy.php"

# response size
curl -s "https://verkehr.example.com/proxy.php" | wc -c

# error rate
curl -s "https://verkehr.example.com/proxy.php" | jq '.error'
```

### 2. Tile Test

```bash
# Tile laden
curl -s -o tile.png "https://verkehr.example.com/tile.php?x=12345&y=67890&z=15"

# Dateigröße prüfen
ls -lh tile.png
```

### 3. Frontend Test

```javascript
// Console test
const startTime = performance.now();
fetch('/proxy.php')
  .then(res => res.json())
  .then(data => {
    const endTime = performance.now();
    console.log(`Load time: ${endTime - startTime}ms`);
    console.log('Jams:', data.jams.length);
    console.log('Alerts:', data.alerts.length);
  });
```

---

## 🔐 Security

### CORS Headers

```php
// proxy.php
$allowedOrigins = [
    'https://verkehr.example.com',
    'https://www.verkehr.example.com',
];

if (isset($_SERVER['HTTP_ORIGIN']) && in_array($_SERVER['HTTP_ORIGIN'], $allowedOrigins)) {
    header('Access-Control-Allow-Origin: ' . $_SERVER['HTTP_ORIGIN']);
}
```

### Rate Limiting

`proxy.php` begrenzt Anfragen pro Client über ein Zeitfenster in `rate-limit.php`
(siehe `.env.example` für die Konfiguration):

| Variable | Bedeutung | Default |
|---|---|---|
| `RATE_LIMIT_MAX_REQUESTS` | Maximale Requests pro Zeitfenster | `120` |
| `RATE_LIMIT_WINDOW_SECONDS` | Länge des Zeitfensters | `300` |
| `RATE_LIMIT_SECRET_KEY` | Server-seitiger Secret für den Client-Key | (entfällt) |

Der Client-Key ist ein HMAC aus IP-Endpunkt und Secret; die rohe IP wird nicht
auf der Platte gespeichert. Bei Überschreitung antwortet `proxy.php` mit HTTP `429`
und `Retry-After`-Header:

```json
{
  "error": "rate_limit_exceeded",
  "message": "Rate-Limit überschritten. Bitte später erneut versuchen.",
  "retryAfter": 246
}
```

### XSS Protection

#### Server-Sanitization (PHP)

```php
// Input sanitization
$types = filter_input(INPUT_GET, 'types', FILTER_SANITIZE_SPECIAL_CHARS);
$thumbsup = filter_input(INPUT_GET, 'thumbsup', FILTER_VALIDATE_BOOLEAN);
```

#### Client-Sanitization (JavaScript)

Alle user-provided Daten aus dem Waze-Feed (Straßen-, Stadt-, Meldungs-Typ- und
Kategorie-Namen) werden vor dem Einfügen in den DOM über `escapeHtml()` HTML-
escapt, damit kein prägendes Markup eingeschleust werden kann. Die zentrale
Funktion liegt in `js/ui.js` und wird von den Content-Buildern
(`buildAlertContent`, `buildJamContent`, `buildIrregularityContent`),
`formatCategoryName`, dem Benachrichtigungs-Popup (`showImportantPopup` in
`js/main.js`) sowie dem Warnungs-Einstellungsdialog (`js/settings-ui.js`)
verwendet.

```javascript
// js/ui.js – zentraler Escaping-Helper
function escapeHtml(unsafe) {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
```

Die Escaping-Logik ist durch Tests in `.github/scripts/escaping.test.mjs`
abgesichert und wird in CI mit `node --test .github/scripts/*.test.mjs` ausgeführt.

---

## 📚 Referenzen

- [Waze Partner Hub API](https://www.waze.com/partnerhub)
- [OpenStreetMap Tiles](https://wiki.openstreetmap.org/wiki/Tile_servers)
- [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)
- [CORS Documentation](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS)

---

**Version**: 1.3.0  
**Letzte Aktualisierung**: 2024-11-15