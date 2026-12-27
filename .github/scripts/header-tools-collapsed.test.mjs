import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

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
  const match = html.match(/<details\b[^>]*class="header-tools"[^>]*>[\s\S]*?<\/details>/);
  return match?.[0] ?? '';
}

test('index.html klappt die Aktionsleiste standardmäßig als Werkzeuge ein', async () => {
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
  const details = extractHeaderTools(html);

  assert.match(
    html,
    /<details\s+class="header-tools">/,
    'Die Aktionsleiste muss in <details class="header-tools"> ohne open liegen'
  );
  assert.doesNotMatch(
    html,
    /<details\s+class="header-tools"[^>]*\sopen\b/,
    'Werkzeuge dürfen beim Laden nicht geöffnet sein'
  );
  assert.match(details, /<summary>\s*Werkzeuge\s*<\/summary>/);
  assert.match(details, /class="header-actions"/);

  for (const id of ACTION_IDS) {
    assert.match(
      details,
      new RegExp(`id="${id}"`),
      `#${id} muss innerhalb der eingeklappten Werkzeugleiste liegen`
    );
  }
});

test('Aufklappzustand der Werkzeuge wird nicht in localStorage gespeichert', async () => {
  const jsDir = new URL('../../js/', import.meta.url);
  const files = (await readdir(jsDir)).filter(name => name.endsWith('.js'));
  const sources = await Promise.all(
    files.map(name => readFile(new URL(name, jsDir), 'utf8'))
  );
  const combined = sources.join('\n');
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');

  assert.doesNotMatch(
    combined,
    /localStorage\.(?:get|set|remove)Item\(\s*['"][^'"]*(?:headerTools|header-tools|werkzeuge)[^'"]*['"]/i,
    'Es darf keinen localStorage-Schlüssel für den Aufklappzustand der Werkzeuge geben'
  );
  assert.doesNotMatch(
    html,
    /header-tools[^>]*\sopen\b/,
    'Nach dem Laden muss die Werkzeugleiste ohne gespeicherten Öffnungszustand geschlossen sein'
  );
});

test('CSS hält die Werkzeugleiste kompakt und blendet sie bei vergrößerter Karte aus', async () => {
  const css = await readFile(new URL('../../css/design.css', import.meta.url), 'utf8');

  assert.match(
    css,
    /\.header-tools\s*>\s*summary\s*\{[^}]*min-height:\s*44px[^}]*\}/s,
    'Die Werkzeuge-Summary muss eine touch-taugliche Mindesthöhe haben'
  );
  assert.match(
    css,
    /body\.map-expanded[\s\S]*\.header-tools[\s\S]*display:\s*none/,
    'Im Modus Karte vergrößern muss die Werkzeugleiste ausgeblendet sein'
  );
});
