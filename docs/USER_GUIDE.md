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
│ Verkehrsansicht ● ⚙️  (Werkzeuge; standardmäßig eingeklappt)               │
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

Die Aktionsleiste (Karten-Editor, Testalarm, Aktualisieren, Dark Mode, Warnungen, Karte vergrößern, Abschnittslinien, Auto-Refresh) sowie **Aktueller Stand** und **Nächste Aktualisierung** liegen im **Werkzeuge**-Menü, das über das ⚙️-Zahnradsymbol direkt neben dem Statuspunkt gesteuert wird. Es ist beim Laden geschlossen, damit mehr Ereignisse sichtbar sind. Ein Klick auf das **Zahnradsymbol** klappt die Leiste auf, ein weiterer Klick wieder zu. Der Zustand wird nicht gespeichert.

Neben der Überschrift bleibt ein kleiner Statuspunkt dauerhaft sichtbar:
- **Grün:** Die automatische Aktualisierung läuft plangerecht und die letzte Abfrage war erfolgreich.
- **Gelb:** Eine Aktualisierung läuft gerade.
- **Rot:** Die automatische Aktualisierung funktioniert nicht (fehlgeschlagene Abfrage, Offline-Zustand oder ausbleibender Refresh).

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

Das Dashboard lädt automatisch beim Öffnen. Beim ersten Laden erscheint der Hinweis
„Daten werden vom Proxy geladen...“.

Spätere automatische und manuelle Aktualisierungen laufen im Hintergrund: Die aktuelle
Liste, die Scrollposition, aufgeklappte Abschnitte und die Kartenmarker bleiben sichtbar.
Der Zeitstempel „Aktueller Stand“ und der Countdown zeigen die Aktualisierung an.
Der Ladehinweis erscheint nur beim ersten Laden oder bei einem Fehler.

**Manuell aktualisieren:**
- Öffnen Sie das **⚙️**-Symbol und klicken Sie auf "↻ Aktualisieren"
- Der Button zeigt kurz „Lädt...“; die Seite wird dabei nicht neu aufgebaut

### 3. Kategorie wählen

Wählen Sie die relevante Route:
- **A3** - Autobahnverkehr
- **St 2312** - Landesstraßen
- **Bischbrunn** - Lokale Straßen

### 4. Meldungen anzeigen

Die Liste zeigt aktuelle Meldungen sortiert nach:
1. Schwere (Severity)
2. Zeitstempel

Jeder Bereich beginnt mit dem Bereichsnamen. Liegen dort Meldungen außer Unfällen und Sperrungen, klappt ein Klick auf den Bereichsnamen diese Karten auf oder zu. Unfälle, Staus, Sperrungen und Verkehrsstörungen bleiben eigene, weiterhin ausklappbare Abschnitte.

---

## ⚡ Funktionen

### 🔔 Testalarm

**Zweck:** Alarm-System für Schulungen testen.

**Verwendung:**
1. Öffnen Sie das **⚙️**-Symbol und klicken Sie auf "🔔 Testalarm"
2. Der Alarm wird ausgeführt:
   - Akustisch (3x Beep)
   - Visuell (roter Bildschirm)
   - Desktop-Benachrichtigung nur auf dem Gerät, das den Testalarm auslöst
   - ntfy-Nachricht `Verkehr: Testalarm` an das gemeinsame Topic (`NTFY_TOPIC`, sonst `NTFY_FALLBACK_TOPIC`, sonst `feuerwehr-oberndorf-verkehr`)
   - Web-Push-Nachricht an jedes Gerät, das Web Push aktiviert hat und dessen Subscription der Server gespeichert hat

**Wichtig:** Browser-Berechtigung erforderlich! Die ntfy-App muss das gemeinsame Topic abonniert haben.
Für die ntfy-Nachricht fragt das Dashboard beim ersten Mal nach dem Testalarm-Schlüssel.
Diesen Wert setzt der Betrieb auf dem Server; er steht nicht in der App.
Der Schlüssel wird erst nach einem erfolgreichen Versand lokal gespeichert.
Ein falscher oder nicht sendbarer Schlüssel wird verworfen und beim nächsten Klick erneut abgefragt.
Während ein Testalarm läuft, bleibt der Button gesperrt, damit ein zweiter Klick den gespeicherten Schlüssel nicht überschreibt.
Für die PWA-Benachrichtigung muss Web Push unter ⚙️-Werkzeuge → **Warnungen** auf **jedem** Gerät aktiviert sein. Das Öffnen der PWA allein reicht nicht. Die Desktop-Benachrichtigung des Testalarms erscheint nur auf dem auslösenden Gerät und ist kein Web Push.

### 📱 Karte vergrößern

**Zweck:** Fullscreen-Kartenansicht für Monitore.

**Verwendung:**
1. Öffnen Sie das **⚙️**-Symbol und klicken Sie auf "📱 Karte vergrößern"
2. Karte füllt den gesamten Bildschirm
3. Drücken Sie ESC oder klicken Sie auf "🏠 Karte verkleinern"

### 🛣️ Abschnittslinien

**Zweck:** Ein- und Ausblenden der Abschnittslinien auf der Karte.

**Verwendung:**
1. Die Abschnittslinien sind beim Laden standardmäßig ausgeblendet.
2. Öffnen Sie das **⚙️**-Symbol und klicken Sie auf **„🛣️ Abschnittslinien“**, um sie einzublenden.
3. Ein erneuter Klick blendet sie wieder aus; die aktive Schaltfläche ist orange hinterlegt.

### 🌙 Dark Mode

**Zweck:** Augenfreundliches Design für Nacht-Einsätze.

**Verwendung:**
1. Öffnen Sie das **⚙️**-Symbol und klicken Sie auf "🌙 Dark Mode"
2. Theme wechselt zwischen Hell/Dunkel
3. Einstellung wird gespeichert (localStorage)

Die Grundkarte wird im Dark Mode über einen CSS-Filter auf den OpenStreetMap-Kacheln abgedunkelt. Dafür ist kein API-Key und kein zusätzlicher Kartenanbieter nötig; Marker, Abschnittslinien und Popups behalten ihre Farben.

### ⏱️ Auto-Refresh

**Zweck:** Automatische Datenaktualisierung.

**Verfügbare Intervalle:**
- 15s - Sehr häufig (für aktive Einsätze)
- 30s - Standard
- 60s - Normal
- 120s - Selten
- 300s - Minimal (Energie sparen)

**Verwendung:**
1. Tippen Sie auf das **⚙️**-Symbol und wählen Sie unter **„Automatische Aktualisierung“** das gewünschte Intervall
2. Die Änderung wird gespeichert und sofort ohne Seitenreload angewendet

Jede automatische Aktualisierung ersetzt die Daten an Ort und Stelle. Scrollposition,
aufgeklappte Listenabschnitte und Kartenmarker bleiben erhalten. Das Ladebanner erscheint
dabei nicht erneut.

Bei einer langsamen Verbindung (`slow-2g`) wird automatisch auf mindestens 60 Sekunden gedrosselt.
Das aktuell effektive Intervall ist nach dem Öffnen der ⚙️-Werkzeuge im Countdown sichtbar.
Der Statuspunkt neben der Überschrift zeigt unabhängig davon, ob die automatische Aktualisierung gerade läuft.

### ⚙️ Warnungen

**Zweck:** Die ausgelieferten Regeln aus `config/areas.json` anzeigen, die Matrix nur als Entwurf
für eine GitHub-Änderung bearbeiten und einstellen, **wie** das Dashboard Sie informiert.

**Verwendung:**
1. Öffnen Sie das **⚙️**-Symbol und klicken Sie auf **"⚙️ Warnungen"**
2. Die **Warnmatrix** zeigt die serverseitigen Regeln und lässt sich bearbeiten, damit Sie die
   Konfiguration kopieren und auf GitHub in `config/areas.json` einfügen können. Die Bearbeitung
   ändert den laufenden Betrieb nicht. Lokale Alarme, ntfy und Web Push bleiben bei der
   ausgelieferten Config, bis ein Pull Request gemerged ist.
3. In der Matrix können Sie ankreuzen:
   - **Zeilen (Bereiche):** jeder angelegte Bereich (z. B. Bettingen – Altfeld, St 2312, Bischbrunn) sowie **„Außerhalb der Bereiche“** für Meldungen, die keinem Bereich zugeordnet werden können
   - **Spalten (Meldungen):** Unfall, Sperrung, Stau (Meldung), Baustelle, Gefahr (sonstige) sowie **Schlechtes Wetter** (Wetterwarnungen wie Nebel, Starkregen, Schnee, Hagel oder Blitzeis)
   - **Spalten (Stau-Level):** Level 1 (Zähfließender Verkehr) bis Level 5 (Sperrung)
   - **Spalten (Web Push):** Unfälle, Gefahren, Meldungen und Stau. Diese Schalter gelten nur für den zusätzlichen Web-Push-Kanal, nicht für ntfy und nicht für die lokalen Dashboard-Alarme.
4. Unter **Benachrichtigungswege** wählen Sie global, wie informiert wird: Akustischer Alarm, visueller Alarm, Popup, Desktop-Benachrichtigung
5. Klicken Sie auf **"Speichern"** (speichert nur die Benachrichtigungswege lokal, nicht die Matrix)
6. Mit **"Benachrichtigungs-Methoden zurücksetzen"** setzen Sie die Wege zurück und zeigen die Matrix wieder aus `config/areas.json`
7. Schließen mit **"×"**, Klick außerhalb des Dialogs oder **ESC**. Beim erneuten Öffnen oder nach einem Reload steht wieder die ausgelieferte Matrix.

Die Benachrichtigungswege (`methods`) werden lokal unter `warningNotificationMethods` gespeichert.
Bereichsregeln kommen aus `config/areas.json`. Geometrie und Warnregeln pflegst du in dieser Datei
per Pull Request. Der Karten-Editor exportiert über **„📋 areas.json“** dieselbe JSON-Struktur
(`bigPolygonWKT` plus Bereiche mit `notifications`, inklusive `weather` und `webPush` falls vorhanden).

### 📱 Push auf dem Smartphone (ntfy)

Für Benachrichtigungen **ohne offenes Dashboard** abonnieren Sie in der ntfy-App das eine
gemeinsame Topic, das der Betrieb in `.env` als `NTFY_TOPIC` setzt. Ist die Variable nicht
gesetzt, lautet der Default `feuerwehr-oberndorf-verkehr`. Fragen Sie den genauen Namen bei der
Person nach, die den Server betreibt. Bereichs-Topics `verkehr-…` erhalten keine Warnungen mehr.
Der Bereich steht im Titel der Nachricht (`Verkehr: …`). Der Server pollt `alert.php` per Cron
und sendet bei neuen, passenden Meldungen an dieses Topic. Der **Testalarm** sendet zusätzlich
sofort eine ntfy-Nachricht an dasselbe Topic und, sofern eingerichtet, einen Web Push
an angemeldete Geräte, wenn der Testalarm-Schlüssel eingegeben wurde.
Wetterwarnungen und Glatteis werden weiterhin nicht per ntfy verschickt. ntfy bleibt der Standardkanal.

### 📲 Web Push auf diesem Gerät

Zusätzlich zu ntfy kann das Dashboard Web-Push-Nachrichten empfangen, ohne die ntfy-App.
Die Anmeldung startet **nicht** automatisch: unter ⚙️-Werkzeuge → **Warnungen** auf
**„Web Push aktivieren“** tippen und die Browser-Berechtigung erteilen. Mit
**„Web Push deaktivieren“** melden Sie das Gerät wieder ab.

Plattformhinweise:

- **Android:** Web Push funktioniert ohne Installation der PWA, sofern die
  System-Benachrichtigungen für den Browser erlaubt sind.
- **iOS:** Web Push ist erst ab iOS 16.4 möglich und nur für die installierte
  Home-Screen-PWA. Ohne Installation auf dem Home-Bildschirm kommt keine Web-Push-Nachricht an.
- Ist Web Push auf dem Server nicht eingerichtet, bleibt ntfy unverändert nutzbar.
- Wechselt der Betrieb den Serverschlüssel, zeigt der Dialog die erneute Aktivierung an.
- Nach dem ersten Aktivieren meldet die PWA eine vorhandene Subscription beim nächsten
  Öffnen erneut am Server an. So bleiben weitere Geräte erreichbar, auch wenn die
  Serverliste zwischendurch fehlte.
- Der Testalarm sendet denselben Hinweis per Web Push an alle gespeicherten Subscriptions,
  nicht nur an das Gerät, das den Button gedrückt hat. Die Bereichsschalter
  `notifications.webPush` gelten für den Testalarm nicht.
- Web Push schickt eine Warnung nur zusätzlich, wenn die bisherige Bereichsregel sie
  schon für ntfy freigibt und der passende Schalter unter `notifications.webPush`
  nicht auf `false` steht. Fehlende Schalter gelten als an.

### 📋 Warnregeln exportieren

Im Dialog **„⚙️ Warnungen“** kopiert **„📋 Regeln exportieren“** den gerade in der Matrix
angezeigten Entwurf als gültiges JSON für `config/areas.json` in die Zwischenablage.
Enthalten sind `bigPolygonWKT`, Bereichsgeometrie und -namen, die angekreuzten Regeln
inklusive `webPush` sowie die `irregularities` aus der geladenen Datei (diese Spalte gibt
es in der Matrix nicht). Unbekannte Felder der Datei bleiben erhalten. Die lokalen
Benachrichtigungswege gehören nicht in diese Datei. Fügen Sie den Text auf GitHub in
`config/areas.json` ein und mergen Sie den Pull Request, bevor die neuen Regeln live gelten.

---

## 🔔 Alarm-System

### Alarm-Auslöser

Welche Meldungen einen Alarm auslösen, steht pro Bereich in **`config/areas.json`**
(siehe Warnmatrix unter **"⚙️ Warnungen"**; dortige Entwürfe gelten erst nach Merge). Eine Meldung wird dem Bereich
zugeordnet, in dessen Fläche sie liegt; alles andere fällt unter **„Außerhalb der Bereiche“**.
Ein Alarm wird nur ausgelöst, wenn die Meldung den Kriterien ihres Bereichs entspricht:

| Typ | Bedingung im Bereich |
|-----|----------------------|
| **Alerts (Unfall, Sperrung, Baustelle, Gefahr)** | Alert-Typ steht unter `warnings.alerts` des Bereichs in `config/areas.json` |
| **Schlechtes Wetter** | HAZARD-Wetterwarnung und `warnings.weather: true` für den Bereich |
| **Stau-Meldung** | Alert-Typ `JAM` ist in `warnings.alerts` enthalten |
| **Jams (Staus)** | Stau-Level in `warnings.jams` des Bereichs |

**Push (ntfy):** Dieselben Regeln nutzt `alert.php` auf dem Server; Änderungen wirken nach Deploy
und beim nächsten Cron-Lauf. Im Browser gelten zusätzlich Ihre gewählten **Benachrichtigungswege**
(lokal gespeichert).

**Web Push:** Zusätzlich zu einer aktiven ntfy-Regel kann derselbe Alarm an angemeldete
Geräte gehen. Pro Bereich steuern `notifications.webPush.accidents`, `hazards`,
`reports` und `jams` in `config/areas.json`, welche Gruppen das tun. Unfälle sind
`ACCIDENT`. Gefahren sind `HAZARD` ohne Wetter und Glatteis. Meldungen sind `JAM`,
`CONSTRUCTION`, `ROAD_CLOSED` und Irregularities. Stau sind die Jam-Level des Bereichs,
einschließlich Level 5. Ist ein Schalter `false`, bleibt die ntfy-Nachricht bestehen
und es geht kein Web Push für diese Gruppe raus.

Meldungen auf Linien-Bereichen (`LINESTRING`) werden erkannt, wenn sie bis zu 100 m von der Linie
entfernt liegen. Liegen mehrere Linien in Reichweite, wird die zur Fahrtrichtung passende Linie
bevorzugt: bei Alerts über die Waze-Ausrichtung (`magvar`), bei Staus über die Richtung der
Waze-Linienzüge und den größten Überdeckungsanteil. Bei Linien-Bereichen mit Fahrtrichtungsangabe
im Namen (z. B. `A3 (F)` oder `A3 (Wü)`) entspricht die Reihenfolge der WKT-Punkte der
Fahrtrichtung; damit werden auf der Autobahn die beiden Richtungsfahrbahnen getrennt zugeordnet.
Alerts ohne Ausrichtung werden der nächstgelegenen Linie zugeordnet.

### Alarm-Features

#### 1. Akustisch
- 3x Piep-Signal (880 Hz, ca. 350 ms pro Signal, 450 ms Abstand)
- Abspielbar, sobald der Nutzer die Seite einmal angeklickt hat (Browser-Autoplay-Regel)

#### 2. Visuell
- Dreimaliger roter Bildschirm-Blitz
- Pulsierendes Popup

#### 3. Popup
- Automatisch schließendes Hinweis-Popup (30 Sekunden) mit Details zur Meldung

#### 4. Desktop-Benachrichtigung
- Browser-Benachrichtigung (Berechtigung des Browsers erforderlich)
- Titel und Inhalt aus dem Meldungstyp, z. B. „Unfall – A3“

> **Hinweis:** Die Desktop-Benachrichtigung setzt voraus, dass der Browser die Notification API
> unterstützt. In Browsern ohne Unterstützung wird dieser Benachrichtigungsweg übersprungen;
> akustischer Alarm, visueller Alarm und Popup bleiben verfügbar.

### Alarm-Deaktivierung

Alle Benachrichtigungswege lassen sich über **"⚙️ Warnungen"** einzeln abschalten. Alternativ
können die Werte in `localStorage` zurückgesetzt werden:

```javascript
localStorage.removeItem('warningSettings');
```

Der Testalarm (**"🔔 Testalarm"**) verwendet die aktuell eingestellten Benachrichtigungswege
und sendet zusätzlich eine ntfy-Nachricht an das gemeinsame Topic sowie, sofern eingerichtet,
einen Web Push an die PWA, wenn der Testalarm-Schlüssel bekannt ist.

---

## 🗺️ Karten-Features

---

### 🔧 Kompakte Meldungsnavigation (linke Navigation)

Die linke Navigationsleiste für die Meldungen wurde kompakter gestaltet:
- Abstand zwischen Listenelementen reduziert.
- Padding und Margin von `.report-item`, `.summary` und Kategorien verringert.
- Grid‑Abstände (`gap`) verkleinert, um mehr Meldungen gleichzeitig sichtbar zu machen.
- Alle bisherigen Informationen (Ort, Zeitstempel, Typ, etc.) bleiben erhalten.

Damit passen nun mehr Meldungen in den sichtbaren Bereich, besonders auf kleineren Bildschirmen.

Zusätzlich ist die Aktionsleiste unter dem Titel als **Werkzeuge** (⚙️-Symbol) standardmäßig eingeklappt. So bleibt der obere Bereich der linken Navigation frei für Ereignisse; die Schaltflächen sowie der aktuelle Stand und der Countdown erscheinen erst nach dem Aufklappen. Der Statuspunkt neben der Überschrift bleibt dabei sichtbar.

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
- Auch dieser Refresh läuft im Hintergrund; Liste und Marker bleiben sichtbar, das Ladebanner erscheint nicht erneut

#### Handeling
- Drag zum Verschieben
- Scroll zum Zoomen
- Touch-Gesten (Mobile)

### Karten-Schichten

- **Standard & Dark Mode:** direkte OpenStreetMap-Kacheln (`tile.openstreetmap.org`), im Dark Mode per CSS-Filter abgedunkelt
- **Kein API-Key:** Die Karte verwendet keinen Schlüssel und keinen kostenpflichtigen Kartenanbieter; `tile.php` bleibt nur als optionaler Proxy für eigene Zwecke bestehen
- **Abschnittslinien:** Standardmäßig ausgeblendet; nach dem Öffnen der ⚙️-Werkzeuge blendet die Schaltfläche **„🛣️ Abschnittslinien“** sie ein oder aus

---

## ⚙️ Einstellungen

### LOCAL Storage Keys

| Key | Type | Standard | Beschreibung |
|-----|------|----------|--------------|
| `userLocale` | string | `de-DE` | Sprache |
| `refreshInterval` | number | 30 | Auto-Refresh (Sekunden); effektiv mindestens 60 s bei `slow-2g` |
| `theme` | string | `light` | Dark Mode (`dark`/`light`) |
| `warningNotificationMethods` | object (JSON) | alle Wege aktiv | Nur Benachrichtigungswege (Ton, visuell, Popup, Desktop) |

Bereichsregeln (`alerts`, `weather`, `jams`, `webPush`) liegen in **`config/areas.json`**, nicht in `localStorage`.
Ältere Keys wie `warningSettings` werden beim Laden nicht mehr als Quelle verwendet.

#### Beispiel `warningNotificationMethods` (JSON)

```json
{
  "methods": {
    "sound": true,
    "visual": true,
    "popup": true,
    "desktop": true
  }
}
```

#### (Historisch) `warningSettings` — nicht mehr als Speicher

Früher lagen Bereichsregeln unter `warningSettings`. Dieses Format dient nur noch der Migration/
Dokumentation; Beispielstruktur:

```json
{
  "areas": {
    "St 2312": {
      "alerts": ["ACCIDENT", "ROAD_CLOSED", "JAM", "HAZARD"],
      "weather": false,
      "jams": [3, 4, 5]
    },
    "Andere": {
      "alerts": ["ACCIDENT", "ROAD_CLOSED", "JAM", "HAZARD"],
      "weather": false,
      "jams": [3, 4, 5]
    }
  },
  "methods": {
    "sound": true,
    "visual": true,
    "popup": true,
    "desktop": true
  }
}
```

Aktuelle Quelle für `areas`: `config/areas.json` (Feld `warnings` pro Eintrag).

### Einstellungen ändern

Am einfachsten über die Oberfläche: zuerst das **⚙️**-Symbol antippen, dann **„⚙️ Warnungen“** bzw. das Refresh-Intervall-Dropdown.
Alternativ in der Browser-Konsole (F12):

```javascript
localStorage.setItem('refreshInterval', 60);
localStorage.setItem('theme', 'dark');
```

### Einstellungen zurücksetzen

```javascript
localStorage.clear();
```

---

## 🐛 Häufige Probleme

### Problem: Seite lädt nicht in Alamos AMweb

Die Verkehrsansicht wird in AMweb als eingebettete Webseite angezeigt. Wenn das Widget leer bleibt, die Live-Seite aber im normalen Browser funktioniert, blockieren meist Framing-Header die Einbettung. Nach einem Deployment den AMweb-Cache leeren und das Widget neu laden.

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
3. In **„⚙️ Warnungen“** sind die passenden Auslöser oder Benachrichtigungswege deaktiviert

**Lösung:**
1. Klicken Sie irgendwo auf die Seite (Interaction erforderlich)
2. Berechtigung für Benachrichtigungen erteilen
3. Prüfen Sie die eingestellten Warnparameter unter **„⚙️ Warnungen“**
4. Browser neu laden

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