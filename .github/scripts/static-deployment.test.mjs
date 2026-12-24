import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../../', import.meta.url);

test('stellt den Browser-Einstieg und seine Dateien ohne Build bereit', async () => {
  const html = await readFile(new URL('index.html', root), 'utf8');
  const referencedFiles = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"/g)]
    .map(match => match[1].split('?')[0]);

  assert.ok(referencedFiles.includes('js/app.js'));
  assert.ok(referencedFiles.includes('vendor/leaflet/leaflet.js'));
  for (const path of [...referencedFiles, 'vendor/turf/geometry.js', 'sw.js', 'proxy.php', 'tile.php']) {
    await access(new URL(path.replace(/^\//, ''), root));
  }
});

test('verwendet keine Browserimporte, die einen Paket-Bundler benötigen', async () => {
  for (const file of await readdir(new URL('js/', root))) {
    if (!file.endsWith('.js')) continue;
    const source = await readFile(new URL(`js/${file}`, root), 'utf8');
    assert.doesNotMatch(source, /\bfrom\s*['"](?!\.{1,2}\/|\/|https?:)/, file);
    assert.doesNotMatch(source, /^\s*import\s*['"](?!\.{1,2}\/|\/|https?:)/m, file);
    assert.doesNotMatch(source, /(?:from\s*|import\s*)['"][^'"]+\.css['"]/, file);
  }
});
