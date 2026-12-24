# Verkehrsüberwachung mit Waze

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