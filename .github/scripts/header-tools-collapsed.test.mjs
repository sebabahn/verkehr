import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

// Issue #208: Die frühere Text-Überschrift „Werkzeuge" wurde durch ein
// Zahnradsymbol-Button in der Title-Row ersetzt, das die Werkzeugleiste
// ein- und ausblendet. Der Aufklappzustand wird weiterhin nicht gespeichert.

const ACTION_IDS = [
  'open-editor',
  'test-alarm',
  'manual-refresh',
  'theme-toggle',
  'warning-settings',
  'toggle-view',
  'toggle-section-lines',
  'refresh-interval'
];

function extractHeaderTools(html) {
  const match = html.match(/<div\b[^>]*id="header-tools"[^>]*class="header-tools"[^>]*>[\s\S]*?<\/div>\s*<\/div>/);
  return match?.[0] ?? '';
}

test('index.html blendet die Aktionsleiste standardmäßig aus', async () => {
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');

  assert.match(
    html,
    /<div\s+id="header-tools"\s+class="header-tools"\s+hidden>/,
    'Die Aktionsleiste muss als <div id="header-tools" class="header-tools" hidden> starten'
  );
  assert.doesNotMatch(
    html,
    /<summary>/,
    'Es darf keine summary-Überschrift mehr geben'
  );

  const tools = extractHeaderTools(html);
  assert.match(tools, /class="header-actions"/);

  for (const id of ACTION_IDS) {
    assert.match(
      tools,
      new RegExp(`id="${id}"`),
      `#${id} muss innerhalb der Werkzeugleiste liegen`
    );
  }

  assert.match(tools, /id="last-updated"/, 'Aktueller Stand muss in den Werkzeugen liegen');
  assert.match(tools, /id="countdown-timer"/, 'Nächste Aktualisierung muss in den Werkzeugen liegen');
  assert.doesNotMatch(
    html.replace(tools, ''),
    /id="last-updated"|id="countdown-timer"/,
    'Aktueller Stand und Countdown dürfen außerhalb der Werkzeuge nicht mehr stehen'
  );
});

test('index.html zeigt in der Title-Row einen Zahnradsymbol-Button statt einer Text-Überschrift', async () => {
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
  const titleRow = html.match(/<div class="header-title-row">[\s\S]*?<\/div>/)?.[0] ?? '';

  assert.match(titleRow, /<h1>\s*Verkehrsansicht\s*<\/h1>/);
  assert.match(titleRow, /id="refresh-status"/);
  assert.match(
    titleRow,
    /<button\s+id="tools-toggle"\s+class="tools-toggle"/,
    'Der Zahnrad-Button muss in der Title-Row liegen'
  );
  assert.match(titleRow, /aria-controls="header-tools"/, 'Der Zahnrad-Button braucht aria-controls');
  assert.match(titleRow, /aria-expanded="false"/, 'Der Zahnrad-Button startet zugeklappt');
  assert.match(titleRow, /⚙️/, 'Der Zahnrad-Button muss das Zahnradsymbol zeigen');
  assert.match(html, /id="refresh-status"[^>]*data-state="updating"/);
});

test('Aufklappzustand der Werkzeuge wird nicht in localStorage gespeichert', async () => {
  const jsDir = new URL('../../js/', import.meta.url);
  const files = (await readdir(jsDir)).filter(name => name.endsWith('.js'));
  const sources = await Promise.all(
    files.map(name => readFile(new URL(name, jsDir), 'utf8'))
  );
  const combined = sources.join('\n');

  assert.doesNotMatch(
    combined,
    /localStorage\.(?:get|set|remove)Item\(\s*['"][^'"]*(?:headerTools|header-tools|werkzeuge)[^'"]*['"]/i,
    'Es darf keinen localStorage-Schlüssel für den Aufklappzustand der Werkzeuge geben'
  );
});

test('index.html verdrahtet den Zahnrad-Button mit der Werkzeugleiste', async () => {
  const mainJs = await readFile(new URL('../../js/main.js', import.meta.url), 'utf8');

  assert.match(
    mainJs,
    /getElementById\('tools-toggle'\)/,
    'main.js muss den Zahnrad-Button registrieren'
  );
  assert.match(
    mainJs,
    /getElementById\('header-tools'\)/,
    'main.js muss die Werkzeugleiste umschalten'
  );
  assert.match(
    mainJs,
    /toolsPanel\.hidden\s*=|toggleBtn\.hidden\s*=/,
    'Der Zahnrad-Button muss die Sichtbarkeit der Werkzeugleiste umschalten'
  );
  assert.match(
    mainJs,
    /aria-expanded/,
    'Der Zahnrad-Button muss aria-expanded pflegen'
  );
});

test('CSS hält den Zahnradsymbol-Button kompakt und blendet die Werkzeugleiste bei vergrößerter Karte aus', async () => {
  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');

  assert.match(
    css,
    /\.tools-toggle\s*\{[^}]*display:\s*inline-flex[^}]*\}/s,
    '.tools-toggle muss ein kompakter Icon-Button sein'
  );
  assert.match(
    css,
    /body\.map-expanded[\s\S]*\.header-tools[\s\S]*display:\s*none/,
    'Im Modus Karte vergrößern muss die Werkzeugleiste ausgeblendet sein'
  );
  assert.match(
    css,
    /\.refresh-status\[data-state="ok"\]/,
    'Der Statuspunkt braucht einen grünen Zustand'
  );
  assert.match(
    css,
    /\.refresh-status\[data-state="updating"\]/,
    'Der Statuspunkt braucht einen gelben Zustand'
  );
  assert.match(
    css,
    /\.refresh-status\[data-state="error"\]/,
    'Der Statuspunkt braucht einen roten Zustand'
  );
  assert.match(
    css,
    /body\.map-expanded[\s\S]*\.refresh-status[\s\S]*display:\s*inline-block/,
    'Der Statuspunkt muss auch bei vergrößerter Karte sichtbar bleiben'
  );
  assert.match(
    css,
    /#back-to-list-btn\s*\{[^}]*top:\s*80px[^}]*\}/s,
    'Der Zurück-Button muss unter der Titelleiste auf der Karte sitzen, damit der Statuspunkt sichtbar bleibt'
  );
});
