# Verkehrsüberwachung mit Waze

## Lokale Entwicklung und Bereitstellung

Für die Anwendung wird PHP mit HTTPS-Unterstützung benötigt, aber kein Node.js,
npm oder Build-Schritt. JavaScript und CSS liegen browserfähig im Repository;
Leaflet, MarkerCluster und Turf werden lokal aus `vendor/` geladen.

```bash
php -S 127.0.0.1:8000
```

Die Anwendung ist dann unter `http://127.0.0.1:8000/` erreichbar. Der Server
muss für Verkehrsdaten und Kartenkacheln die jeweiligen externen Dienste über
HTTPS erreichen können.

Bei Plesk-Git-Deployment das Repository in das PHP-fähige DocumentRoot der
Testdomain deployen; `index.html`, `js/`, `vendor/`, `assets/`, `sw.js`,
`manifest.json`, `proxy.php` und `tile.php` müssen dort erreichbar sein.
Den früher eingerichteten Deployment-Befehl `npm ci && npm run build` entfernen
und den DocumentRoot nicht auf `dist/` setzen. Vor der Umstellung den Zustand
des abgebrochenen Plesk-Vorgangs und die vorhandenen Dateien prüfen.
Die vendorten Bibliotheksversionen entsprechen der `package-lock.json`; ihre
Lizenzdateien befinden sich in den jeweiligen `vendor/`-Verzeichnissen. Das
Turf-Modul enthält nur die verwendeten Funktionen und deren Abhängigkeiten;
es ist als fertiges Browsermodul eingecheckt.
Node.js wird nur für die optionalen CI- und Workflow-Tests verwendet.

Hinweise zur Einrichtung und zum Betrieb der Copilot-Issue-Workflows stehen in
[`docs/copilot-workflows.md`](docs/copilot-workflows.md).

## Locale & Datumsformat

Die zentrale Locale- und Datumsformatierung bündelt das Modul
[`js/locale.js`](js/locale.js) – alle Zeitstempel-Anzeigen (z. B. „Zeitstempel"
in den Meldungsübersichten und „Aktueller Stand") laufen über einen
gemeinsamen Formatter.

- **Erkennung:** Die Locale wird automatisch über `navigator.language`
  ermittelt.
- **Override:** Eine abweichende Locale lässt sich dauerhaft per
  `localStorage`-Schlüssel `userLocale` setzen, z. B. per
  `setLocale('en-US')` aus der Konsole.
- **Fallback:** Ist weder ein gespeicherter Wert noch
  `navigator.language` verfügbar, wird `de-DE` verwendet.

## Automatische Aktualisierung

Das Verkehrs-Dashboard aktualisiert die Daten standardmässig alle 30 Sekunden.
Die Intervalldauer kann über die Auswahl „Automatische Aktualisierung“ in der Kopfzeile geändert werden.

Verfügbare Intervalle sind 15, 30, 60, 120 und 300 Sekunden. Die Auswahl wird unter dem
Local-Storage-Schlüssel `refreshInterval` gespeichert. Ungültige oder nicht unterstützte Werte
werden auf den Standardwert von 30 Sekunden zurückgesetzt.

## Kartenquelle

Die Karte verwendet ausschließlich OpenStreetMap-Tiles über
`https://tile.openstreetmap.org` und einen serverseitigen Fallback über
`https://tile.openstreetmap.de`. Der Browser ruft diese Dienste nicht direkt auf,
sondern lädt Kachelbilder über `tile.php`. Das Theme (Light oder Dark) betrifft nur
die Oberfläche des Dashboards; der Kartendienst bleibt für beide Themes gleich.

## Browser-Cache

Der Service Worker lädt HTML und App-Dateien bei Online-Aufrufen zuerst vom
Server und verwendet den Cache nur als Offline-Fallback. Bei der Installation
legt er außerdem den lokalen App-Shell einschließlich HTML, Skripten und Styles
im Cache ab, damit der Einstieg nach einem bereits erfolgten Online-Aufruf
offline geöffnet werden kann. Die Shell-Dateien werden relativ zum
Service-Worker-Scope gecacht, einschließlich bei Bereitstellung in einem
Unterverzeichnis. `proxy.php` wird nie gecacht. Nach einem Update
kann ein bereits geöffneter Tab noch den alten Service Worker verwenden; lade
die Seite dann einmal neu.

Bei Änderungen an Cache-Aufbau oder Versionierung ist der gemeinsame Wert
`CACHE_VERSION` in `sw.js` zu erhöhen. Workbox- und eigene Cache-Namen bleiben
dadurch synchron, und der Activation-Cleanup entfernt nur veraltete
`feuerwehr-verkehr-`-Caches. Die Cache-Tests verwenden diese Version automatisch.
