# Verkehrsüberwachung mit Waze

Hinweise zur Einrichtung und zum Betrieb der Copilot-Issue-Workflows stehen in
[`docs/copilot-workflows.md`](docs/copilot-workflows.md).

## Automatische Aktualisierung

Das Verkehrs-Dashboard aktualisiert die Daten standardmässig alle 30 Sekunden.
Die Intervalldauer kann über die Auswahl „Automatische Aktualisierung“ in der Kopfzeile geändert werden.

Verfügbare Intervalle sind 15, 30, 60, 120 und 300 Sekunden. Die Auswahl wird unter dem
Local-Storage-Schlüssel `refreshInterval` gespeichert. Ungültige oder nicht unterstützte Werte
werden auf den Standardwert von 30 Sekunden zurückgesetzt.

## Browser-Cache

Der Service Worker lädt HTML und App-Dateien bei Online-Aufrufen zuerst vom
Server und verwendet den Cache nur als Offline-Fallback. `proxy.php` wird nie
gecacht. Nach einem Update kann ein bereits geöffneter Tab noch den alten
Service Worker verwenden; lade die Seite dann einmal neu.
