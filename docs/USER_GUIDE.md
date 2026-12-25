# 📱 Benutzerhandbuch - Verkehrsdashboard

Eine Anleitung zur Verwendung des Verkehrsdashboards für Feuerwehr Oberndorf.

---

## 📖 Inhalt

- [Dashboard-Übersicht](#dashboard-übersicht)
- [Schnellstart](#schnellstart)
- [Funktionen](#funktionen)
- [Alarm-System](#alarm-system)
- [Karten-Features](#karten-features)
- [Einstellungen](#einstellungen)
- [Häufige Probleme](#häufige-probleme)

---

## 🎯 Dashboard-Übersicht

### Layout

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 🔔 Testalarm  🌙 Dark Mode  📱 Karte vergrößern  ⏱️ Auto-Refresh [30s]     │
├──────────────────────────────────────────────────────────────────────────────┤
│  🔴 A3 RettZufahrt (3)  🟠 St 2312 (2)  🟡 Bischbrunn (1)                 │
│  ─────────────────────────────────────────────────────────────────────────  │
│  🚨 3 Unfälle, 🚧 2 Baustellen, 🚗 15 Staus                               │
└──────────────────────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────────────────────┐
│  🗺️  Kartenansicht mit aktuellen Verkehrsmeldungen                        │
│     (Zum Vergrößern klicken)                                               │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Kategorien

| Symbol | Kategorie | Beschreibung |
|--------|-----------|--------------|
| 🔴 | A3 (Autobahn) | Alle Autobahn-Abschnitte |
| 🟠 | St 2312 (Strecke) | Landesstraßen |
| 🟡 | Bischbrunn (Ort) |lokale Straßen |
| ⚪ | Other (Fallback) | Alle anderen Meldungen |

---

## 🚀 Schnellstart

### 1. Dashboard öffnen

```
https://verkehr.example.com
```

### 2. Daten laden

Das Dashboard lädt automatisch beim Öffnen.

**Manuell aktualisieren:**
- Klicken Sie auf "🔄 Aktualisieren"
- Oder nutzen Sie den Button in der Kopfzeile

### 3. Kategorie wählen

Wählen Sie die relevante Route:
- **A3** - Autobahnverkehr
- **St 2312** - Landesstraßen
- **Bischbrunn** - Lokale Straßen

### 4. Meldungen anzeigen

Die Liste zeigt aktuelle Meldungen sortiert nach:
1. Schwere (Severity)
2. Zeitstempel

---

## ⚡ Funktionen

### 🔔 Testalarm

**Zweck:** Alarm-System für Schulungen testen.

**Verwendung:**
1. Klicken Sie auf "🔔 Testalarm"
2. Der Alarm wird ausgeführt:
   - Akustisch (3x Beep)
   - Visuell (roter Bildschirm)
   - Desktop-Benachrichtigung

**Wichtig:** Browser-Berechtigung erforderlich!

### 📱 Karte vergrößern

**Zweck:** Fullscreen-Kartenansicht für Monitore.

**Verwendung:**
1. Klicken Sie auf "📱 Karte vergrößern"
2. Karte füllt den gesamten Bildschirm
3. Drücken Sie ESC oder klicken Sie auf "🏠 Karte verkleinern"

### 🌙 Dark Mode

**Zweck:** Augenfreundliches Design für Nacht-Einsätze.

**Verwendung:**
1. Klicken Sie auf "🌙 Dark Mode"
2. Theme wechselt zwischen Hell/Dunkel
3. Einstellung wird gespeichert (localStorage)

### ⏱️ Auto-Refresh

**Zweck:** Automatische Datenaktualisierung.

**Verfügbare Intervalle:**
- 15s - Sehr häufig (für aktive Einsätze)
- 30s - Standard
- 60s - Normal
- 120s - Selten
- 300s - Minimal (Energie sparen)

**Verwendung:**
1. Klicken Sie auf das ⏱️-Symbol in der Kopfzeile
2. Wählen Sie das gewünschte Intervall
3. Einstellung wird gespeichert

---

## 🔔 Alarm-System

### Alarm-Auslöser

Der Alarm wird automatisch bei folgenden Bedingungen ausgelöst:

| Typ | Bedingung |
|-----|-----------|
| **Jams (Staus)** | Severity >= 3 |
| **Alerts (Unfälle)** | Typ in Konfiguration |
| **Irregularities (Baustellen)** | Severity HIGH/HUGE |

### Alarm-Features

#### 1. Akustisch
- 3x Beep-Signal
- Frequenz: 440Hz (A4)
- Dauer: 500ms pro Signal
- Pause: 1000ms

#### 2. Visuell
- Roter Bildschirm-Overlay
- Pulsierendes Popup
- Konfigurierbare Intensität

#### 3. Desktop-Benachrichtigung
- Browser-Benachrichtigung
- Titel: "Verkehrsmeldung"
- Nachricht: Details zur Meldung

### Alarm-Deaktivierung

Alarme können in `js/main.js` konfiguriert werden:

```javascript
const ALARM_CONFIG = {
  jams: {
    trigger: "any",
    minSeverity: 3,  // Auf 99 setzen zum Deaktivieren
    audio: true,
    visual: true,
    notification: true
  },
  alerts: {
    trigger: "any",
    types: ["ACCIDENT", "ROAD_CLOSED"],
    audio: true,
    visual: true,
    notification: true
  }
};
```

---

## 🗺️ Karten-Features

### Marker-Interaktion

#### Marker klicken
- Zeigt Details zur Meldung
- Entfernung anzeigen
- Option zum Zoomen

#### Marker-Cluster
- Gruppen von Markern bei Zoom-Out
- Anzahl der Marker im Cluster
- Klicken zum Entclusteren

### Zoom-Features

#### Automatische Aktualisierung
- Zoom-In: Neu laden (2s Debounce)
- Zoom-Out: Neu laden (2s Debounce)

#### Handeling
- Drag zum Verschieben
- Scroll zum Zoomen
- Touch-Gesten (Mobile)

### Karten-Schichten

- **Standard:** OpenStreetMap
- **Dark Mode:** Gleiche Tiles (kein Theme-Wechsel)
- **Tiles über:** `tile.php` (Proxy)

---

## ⚙️ Einstellungen

###LOCAL Storage Keys

| Key | Type | Standard | Beschreibung |
|-----|------|----------|--------------|
| `userLocale` | string | `de-DE` | Sprache |
| `refreshInterval` | number | 30 | Auto-Refresh (Sekunden) |
| `darkMode` | boolean | `false` | Dark Mode |
| `alarmEnabled` | boolean | `true` | Alarm aktivieren |
| `notificationEnabled` | boolean | `false` | Desktop-Notifications |

### Einstellungen ändern

```javascript
// In der Browser-Konsole (F12)
localStorage.setItem('refreshInterval', 60);
localStorage.setItem('darkMode', true);
```

### Einstellungen zurücksetzen

```javascript
localStorage.clear();
```

---

## 🐛 Häufige Probleme

### Problem: Keine Daten angezeigt

**Ursachen:**
1. CORS-Fehler
2. Waze API nicht erreichbar
3. Browser-Cache

**Lösung:**
```javascript
// Console prüfen
console.log(appState.error);

// Cache leeren
localStorage.clear();
```

### Problem: Alarm funktioniert nicht

**Ursachen:**
1. Keine Browser-Berechtigung
2. Audio-Context blockiert

**Lösung:**
1. Klicken Sie irgendwo auf die Seite (Interaction erforderlich)
2. Berechtigung für Benachrichtigungen erteilen
3. Browser neu laden

### Problem: Service Worker Cache-Probleme

**Lösung:**
```javascript
// Console
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => {
    for (let registration of registrations) {
      registration.unregister();
    }
  });
}
```

### Problem: Dark Mode nicht speichern

**Lösung:**
- localStorage aktivieren
- Kein Privatmodus verwenden
- Berechtigungen prüfen

---

## 📞 Support

### Hilfe suchen

1. Browser-Konsole (F12) prüfen
2. Browser-Cache leeren
3. Service Worker deinstallieren
4. GitHub Issues besuchen

### Feedback geben

GitHub Issues: https://github.com/sebabahn/verkehr/issues

---

## 📚 Referenzen

- [Technische Dokumentation](docs/ARCHITECTURE.md)
- [API-Dokumentation](docs/API.md)
- [Deployment-Guide](docs/DEPLOYMENT.md)

---

**Viel Erfolg beim Einsatz!**