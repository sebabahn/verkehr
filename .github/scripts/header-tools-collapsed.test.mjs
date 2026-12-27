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

  assert.match(details, /id="last-updated"/, 'Aktueller Stand muss in den Werkzeugen liegen');
  assert.match(details, /id="countdown-timer"/, 'Nächste Aktualisierung muss in den Werkzeugen liegen');
  assert.doesNotMatch(
    html.replace(details, ''),
    /id="last-updated"|id="countdown-timer"/,
    'Aktueller Stand und Countdown dürfen außerhalb der Werkzeuge nicht mehr stehen'
  );
});

test('index.html zeigt neben der Überschrift einen dauerhaft sichtbaren Statuspunkt', async () => {
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
  const details = extractHeaderTools(html);
  const header = html.match(/<div class="header-section">[\s\S]*?<\/details>/)?.[0] ?? '';

  assert.match(header, /class="header-title-row"/);
  assert.match(header, /<h1>\s*Verkehrsansicht\s*<\/h1>/);
  assert.match(header, /id="refresh-status"/);
  assert.doesNotMatch(details, /id="refresh-status"/, 'Der Statuspunkt darf nicht in den eingeklappten Werkzeugen liegen');
  assert.match(html, /id="refresh-status"[^>]*data-state="updating"/);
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
