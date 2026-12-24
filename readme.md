# Verkehrsüberwachung mit Waze

Hinweise zur Einrichtung und zum Betrieb der Copilot-Issue-Workflows stehen in
[`docs/copilot-workflows.md`](docs/copilot-workflows.md).

## Kartenquelle

Die Karte verwendet ausschließlich OpenStreetMap-Tiles über
`https://tile.openstreetmap.org`. Das Theme (Light oder Dark) betrifft nur die
Oberfläche des Dashboards; der Kartendienst bleibt für beide Themes gleich.
OpenStreetMap-Tiles sind abhängig von der Erreichbarkeit und den Nutzungsrichtlinien
des OpenStreetMap-Tile-Dienstes.

## Browser-Cache

Der Service Worker lädt HTML und App-Dateien bei Online-Aufrufen zuerst vom
Server und verwendet den Cache nur als Offline-Fallback. `proxy.php` wird nie
gecacht. Nach einem Update kann ein bereits geöffneter Tab noch den alten
Service Worker verwenden; lade die Seite dann einmal neu.

Bei Änderungen an Cache-Aufbau oder Versionierung ist der gemeinsame Wert
`CACHE_VERSION` in `sw.js` zu erhöhen. Workbox- und eigene Cache-Namen bleiben
dadurch synchron, und der Activation-Cleanup entfernt nur veraltete
`feuerwehr-verkehr-`-Caches.
