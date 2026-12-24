import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../../', import.meta.url);

async function reservePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

async function waitForServer(url, process) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (process.exitCode !== null) {
      throw new Error(`PHP server exited with code ${process.exitCode}`);
    }
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  throw new Error(`PHP server did not become ready at ${url}`);
}

test('tile.php validates missing and malformed coordinates', async () => {
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', fileURLToPath(root)], {
    stdio: 'ignore',
  });

  try {
    await waitForServer(baseUrl, php);

    const cases = [
      ['/tile.php', 400, 'invalid_tile_coordinates'],
      ['/tile.php?x=0&y=0', 400, 'invalid_tile_coordinates'],
      ['/tile.php?z=0&y=0', 400, 'invalid_tile_coordinates'],
      ['/tile.php?z=0&x=0', 400, 'invalid_tile_coordinates'],
      ['/tile.php?z=1&x=abc&y=0', 400, 'invalid_tile_coordinates'],
      ['/tile.php?z=0&x=1&y=0', 404, 'tile_out_of_range'],
    ];

    for (const [path, status, error] of cases) {
      const response = await fetch(`${baseUrl}${path}`);
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), { error });
    }
  } finally {
    php.kill();
  }
});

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
