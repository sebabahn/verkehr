# Verkehrsüberwachung mit Waze

## Lokale Entwicklung und Build

Voraussetzungen: Node.js 20 oder neuer.

```bash
npm install
npm run dev
```

Für einen optimierten Production-Build:

```bash
npm run build
npm run preview
```

Die Build-Ausgabe liegt in `dist/`. Vite bündelt JavaScript und CSS, minimiert die Assets
und erzeugt einen Workbox-Service-Worker. `proxy.php` wird unverändert in die Ausgabe
übernommen und vom Service Worker mit `NetworkOnly` behandelt, damit Verkehrsdaten nie
aus dem Browser-Cache geliefert werden.

Hinweise zur Einrichtung und zum Betrieb der Copilot-Issue-Workflows stehen in
[`docs/copilot-workflows.md`](docs/copilot-workflows.md).