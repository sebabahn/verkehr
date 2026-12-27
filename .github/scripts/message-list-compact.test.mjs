import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Issue #64: Die linke Meldungsliste soll kompakter sein, damit mehr Meldungen
// auf einen Blick sichtbar sind. Darum müssen .report-item, .report-grid und
// summary reduzierte Abstände und keine hohen Mindesthöhen haben.

async function readCss() {
  return readFile(new URL('../../css/design.css', import.meta.url), 'utf8');
}

// Liefert den Inhalt aller Blöcke der jeweiligen @media-Query. Media-Blöcke
// enthalten geschachtelte Regeln mit eigenen schließenden Klammern, deshalb kann
// hier kein einfacher [^}]-Regex den ganzen Block erfassen – wir zählen die
// Klammern aus, um jeden Block vollständig zu erfassen.
function extractMediaBlocks(css, mediaQuery) {
  const blocks = [];
  const marker = `@media ${mediaQuery}`;
  let searchFrom = 0;
  for (;;) {
    const start = css.indexOf(marker, searchFrom);
    if (start === -1) break;
    const openBrace = css.indexOf('{', start + marker.length);
    if (openBrace === -1) break;
    let depth = 1;
    let i = openBrace + 1;
    while (i < css.length && depth > 0) {
      const ch = css[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      i += 1;
    }
    blocks.push(css.slice(openBrace + 1, i - 1));
    searchFrom = i;
  }
  return blocks;
}

test('Meldungskarten sind kompakt (kein hohes min-height, reduziertes Padding)', async () => {
  const css = await readCss();

  // .report-item muss ein kompaktes Padding verwenden, damit die Karten dicht
  // beieinander stehen.
  assert.match(
    css,
    /\.report-item\s*\{[^}]*padding:\s*8px 12px[^}]*\}/s,
    '.report-item muss ein kompaktes Padding (8px 12px) verwenden'
  );
  assert.match(
    css,
    /\.report-item\s*\{[^}]*margin-bottom:\s*6px[^}]*\}/s,
    '.report-item muss einen reduzierten unteren Abstand (6px) haben'
  );

  // Die frühere hohe Mindesthöhe von 52px würde leere Flächen erzeugen und die
  // Liste unnötig in die Höhe treiben.
  assert.doesNotMatch(
    css,
    /\.report-item\s*\{[^}]*min-height:\s*52px/s,
    '.report-item darf keine hohe Mindesthöhe (52px) mehr haben'
  );
});

test('Meldungsdetail-Raster ist engmaschig', async () => {
  const css = await readCss();

  // .report-grid muss einen kompakten Zeilenabstand haben, damit die fünf Felder
  // (Ort, Zeitstempel, Subtype, Ausrichtung, Zuverlässigkeit) dicht stehen.
  assert.match(
    css,
    /\.report-grid\s*\{[^}]*gap:\s*2px 8px[^}]*\}/s,
    '.report-grid muss einen kompakten Abstand (2px 8px) verwenden'
  );
  assert.match(
    css,
    /\.report-grid\s*\{[^}]*grid-template-columns:\s*130px 1fr[^}]*\}/s,
    '.report-grid muss eine feste Label-Spalte (130px) verwenden'
  );
});

test('Übersichts-Elemente sind kompakt', async () => {
  const css = await readCss();

  // summary (Bereichs-Überschriften) dürfen keine hohe Mindesthöhe haben.
  assert.match(
    css,
    /summary\s*\{[^}]*padding:\s*8px 12px[^}]*\}/s,
    'summary muss ein kompaktes Padding (8px 12px) verwenden'
  );
  assert.match(
    css,
    /summary\s*\{[^}]*min-height:\s*40px[^}]*\}/s,
    'summary muss eine kompakte Mindesthöhe (40px) haben'
  );

  // Kategorienamen und Zusammenfassungen brauchen weniger Weißraum.
  assert.match(
    css,
    /\.category-section\s*\{[^}]*margin-bottom:\s*12px[^}]*\}/s,
    '.category-section muss einen reduzierten unteren Abstand (12px) haben'
  );
  assert.match(
    css,
    /\.category-header\s*\{[^}]*font-size:\s*1\.2em[^}]*\}/s,
    '.category-header muss eine kompakte Schriftgröße (1.2em) haben'
  );
});

test('Meldungsliste bleibt auf sehr schmalen Bildschirmen lesbar', async () => {
  const css = await readCss();

  // Auf sehr schmalen Bildschirmen (< 380px) muss die Label-Spalte des
  // Meldungs-Rasters eine feste Pixelbreite behalten. Fiele sie auf auto/
  // min-content zusammen, würden die längsten Labels ("Verzögerung gesamt:",
  // "Geschwindigkeit:", "Fahrer / Alerts:") unkontrolliert umbrechen und die
  // Zeilen – und damit die Liste – wieder höher machen.
  const narrowBlocks = extractMediaBlocks(css, '(max-width: 380px)');
  const hasFixedLabelColumn = narrowBlocks.some((block) =>
    /\.report-grid\s*\{[^}]*grid-template-columns:\s*\d+px\s+1fr/.test(block)
  );
  assert.ok(
    hasFixedLabelColumn,
    'Die 380px-Media-Query muss die Label-Spalte von .report-grid auf eine feste Pixelbreite setzen'
  );
});
