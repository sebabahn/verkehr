import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Issue #217: Die Breite der linken Navigation (die Meldungsliste links,
// #list-container auf Desktop) soll sich dynamisch an den Inhalt anpassen,
// bis zu maximal 30% der Fensterbreite.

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

test('Desktop-Medienabfrage setzt eine inhaltsbasierte Breite für die Navigation', async () => {
  const css = await readCss();

  // Die Desktop-Media-Query (min-width: 901px) ist für die linke Navigation
  // entscheidend. Dort war bisher width: 35% hart verdrahtet. Die Änderung muss
  // die Breite des #list-container-Blocks in dieser Media-Query auf eine
  // inhaltsbasierte Breite setzen und die Obergrenze definieren.
  const desktopBlocks = extractMediaBlocks(css, '(min-width: 901px)');
  const hasDesktopNavBlock = desktopBlocks.some((block) =>
    /#list-container\s*\{[^}]*/.test(block)
  );
  assert.ok(
    hasDesktopNavBlock,
    'Die 901px-Media-Query muss einen #list-container-Block enthalten'
  );

  const desktopNavBlock = desktopBlocks.find((block) =>
    /#list-container\s*\{/.test(block)
  );

  assert.match(
    desktopNavBlock,
    /#list-container\s*\{[^}]*width:\s*fit-content/s,
    '#list-container muss im Desktop-Layout eine inhaltsbasierte Breite (fit-content) haben'
  );
  assert.match(
    desktopNavBlock,
    /#list-container\s*\{[^}]*max-width:\s*30%/s,
    '#list-container darf auf Desktop maximal 30% der Fensterbreite einnehmen'
  );
  assert.match(
    desktopNavBlock,
    /#list-container\s*\{[^}]*min-width:\s*260px/s,
    '#list-container braucht eine Mindestbreite, damit die Liste lesbar bleibt'
  );
});

test('Meldungsdetail-Raster bricht lange Ortsnamen ohne Überlauf', async () => {
  const css = await readCss();

  // Die fünf Felder des Meldungs-Rasters (Ort, Zeitstempel, Subtype,
  // Ausrichtung, Zuverlässigkeit) müssen in der schmalen Desktop-Navigation
  // ohne Überlauf bleiben. Deshalb muss .report-grid ein Umbrachverhalten für
  // lange Ortsnamen definieren, damit die Breite nicht über die 30%-Grenze
  // hinauswächst.
  assert.match(
    css,
    /\.report-grid\s*\{[^}]*overflow-wrap:\s*break-word[^}]*\}/s,
    '.report-grid muss ein Umbrachverhalten für lange Ortsnamen haben (overflow-wrap)'
  );
});