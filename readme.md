# Verkehrsüberwachung mit Waze

## Lokale Entwicklung und Build

Voraussetzungen: Node.js 20 oder neuer.

```bash
npm install
npm run dev
```

Für die lokale Entwicklung mit dem PHP-Datenproxy müssen Vite und PHP getrennt gestartet
werden:

```bash
# Terminal 1
npm run dev:php

# Terminal 2
npm run dev
```

Vite leitet `/proxy.php` unter der Standardkonfiguration an den PHP-Server auf Port `4173`
weiter. Wird der PHP-Server nicht gestartet, meldet das Dashboard einen Datenladefehler;
der Kartencontainer und Leaflet bleiben davon getrennt.

Für einen optimierten Production-Build:

```bash
npm run build
npm run preview
```

Die Build-Ausgabe liegt in `dist/`. Vite bündelt JavaScript und CSS und minimiert die
Assets. Der Workbox-Service-Worker `public/sw.js` sowie `proxy.php` werden unverändert
in die Ausgabe übernommen; `proxy.php` wird vom Service Worker mit `NetworkOnly`
behandelt, damit Verkehrsdaten nie aus dem Browser-Cache geliefert werden.

Für die Bereitstellung den Inhalt von `dist/` auf einen PHP-fähigen Webserver
kopieren, nicht den Git-Checkout ausliefern. Die unverarbeitete `index.html`
lädt JavaScript-Module, deren Paketimporte der Browser ohne Vite nicht auflösen
kann. Der Webserver muss `tile.php` ausführen und die OpenStreetMap-Kachelserver
per HTTPS erreichen können.

Bei automatischem Git-Deployment über Plesk den Branch `dev` in einen
Checkout-Ordner außerhalb des öffentlichen Webverzeichnisses deployen. In
**Websites & Domains > Git > Repository Settings** zusätzliche Deployment-Aktionen
aktivieren und im Checkout `npm ci && npm run build` ausführen. Dafür muss
eine von Vite unterstützte Node.js-Version für den Deployment-Benutzer
verfügbar sein. In den Hosting-Einstellungen der Testdomain den DocumentRoot
auf `dist/` innerhalb dieses Checkouts setzen und PHP aktiviert lassen.

Hinweise zur Einrichtung und zum Betrieb der Copilot-Issue-Workflows stehen in
[`docs/copilot-workflows.md`](docs/copilot-workflows.md).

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
Server und verwendet den Cache nur als Offline-Fallback. `proxy.php` wird nie
gecacht. Nach einem Update kann ein bereits geöffneter Tab noch den alten
Service Worker verwenden; lade die Seite dann einmal neu.

Bei Änderungen an Cache-Aufbau oder Versionierung ist der gemeinsame Wert
`CACHE_VERSION` in `public/sw.js` zu erhöhen. Workbox- und eigene Cache-Namen bleiben
dadurch synchron, und der Activation-Cleanup entfernt nur veraltete
`feuerwehr-verkehr-`-Caches. Die Cache-Tests verwenden diese Version automatisch.
