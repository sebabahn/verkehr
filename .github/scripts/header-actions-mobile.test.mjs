import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Issue #122: Auf schmalen Bildschirmen dürfen die Aktions-Buttons die Karte
// nicht verdrängen. Darum muss .header-actions mobil ein kompaktes Grid sein
// und keine hohe Stapelspalte.

test('Mobile Aktions-Buttons nutzen ein kompaktes Grid statt einer Stapelspalte', async () => {
  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');

  // Basis-Layout (Mobile-first) muss ein Grid sein, keine flexible Stapelspalte.
  assert.match(
    css,
    /\.header-actions\s*\{[^}]*display:\s*grid[^}]*\}/s,
    '.header-actions muss mobil ein Grid-Layout verwenden'
  );
  assert.match(
    css,
    /\.header-actions\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\([^)]*\)[^}]*\}/s,
    '.header-actions muss responsive Spalten über auto-fit/minmax definieren'
  );
  assert.doesNotMatch(
    css,
    /\.header-actions\s*\{[^}]*flex-direction:\s*column/s,
    '.header-actions darf mobil nicht als hohe Stapelspalte (flex-direction: column) gestaltet sein'
  );

  // Die Buttons selbst müssen kompakt bleiben: feste, reduzierte Mindesthöhe.
  assert.match(
    css,
    /\.header-actions button[^{]*\{[^}]*min-height:\s*44px[^}]*\}/s,
    'Die Aktions-Buttons müssen eine kompakte Mindesthöhe von 44px haben'
  );
});

test('Aktualisierungs-Intervall passt sich dem kompakten Grid an', async () => {
  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');

  // Der Label-Container muss sich der Grid-Zelle anpassen und nicht höher sein
  // als die Buttons.
  assert.match(
    css,
    /\.refresh-interval-control\s*\{[^}]*min-height:\s*44px[^}]*\}/s,
    '.refresh-interval-control muss die kompakte Mindesthöhe von 44px nutzen'
  );
  assert.match(
    css,
    /\.refresh-interval-control\s*\{[^}]*box-sizing:\s*border-box[^}]*\}/s,
    '.refresh-interval-control muss border-box für konsistente Grid-Zellen verwenden'
  );
});

test('Desktop-Layout behält das horizontale Flex-Toolbar-Override', async () => {
  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');

  // Es muss ein Desktop-Media-Query geben, das .header-actions auf Flex umstellt.
  assert.match(
    css,
    /@media\s*\(min-width:\s*901px\)/,
    'Es muss ein Desktop-Media-Query (min-width: 901px) geben'
  );

  // Ab 901px kehrt .header-actions zurück zum horizontalen Flex-Toolbar. Da die
  // Basisregel display: grid nutzt, kann eine .header-actions-Regel mit
  // display: flex nur der Desktop-Override sein.
  assert.match(
    css,
    /\.header-actions\s*\{[^}]*display:\s*flex[^}]*\}/s,
    'Es muss eine .header-actions-Regel mit display: flex geben (Desktop-Toolbar)'
  );
  assert.match(
    css,
    /\.header-actions\s*\{[^}]*flex-direction:\s*row[^}]*\}/s,
    'Das Desktop-Layout muss .header-actions als Zeilen-Toolbar (flex-direction: row) anlegen'
  );
  assert.match(
    css,
    /\.header-actions\s*\{[^}]*flex-wrap:\s*wrap[^}]*\}/s,
    'Das Desktop-Toolbar muss umbrechen dürfen (flex-wrap: wrap)'
  );
});

test('Keine redundanten Mobile-Gap-Overrides mehr', async () => {
  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');

  // Das frühere @media (max-width: 900px)-Override, das nur .header-actions
  // gap: 10px setzte, ist überflüssig, weil das Grid den Gap selbst definiert.
  assert.doesNotMatch(
    css,
    /@media\s*\(max-width:\s*900px\)\s*\{\s*\.header-actions\s*\{[^}]*gap/s,
    'Es darf kein separates max-width-900px-Gap-Override für .header-actions geben'
  );
});