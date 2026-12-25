import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);

async function readRepoFile(relativePath) {
  return readFile(new URL(relativePath, root), 'utf8');
}

// Echte Waze-Partner-Credentials dürfen nirgends mehr vorkommen:
// weder im Code noch in der Dokumentation. Die URL-Struktur mit
// Platzhaltern ist un problematisch, echte IDs/UUIDs nicht.
const REAL_PARTNER_ID = /\bpartners\/\d{6,}\b/;
const REAL_FEED_UUID = /\bwaze-feeds\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

const placeholderPartner = 'partners/{PARTNER_ID}';

function assertNoRealCredentials(content, source) {
  assert.ok(
    !REAL_PARTNER_ID.test(content),
    `${source} enthält eine hardcodete Waze-Partner-ID`
  );
  assert.ok(
    !REAL_FEED_UUID.test(content),
    `${source} enthält eine hardcodete Waze-Feed-UUID`
  );
}

async function collectDocFiles(dir, files = []) {
  const entries = await readdir(new URL(dir, root), { withFileTypes: true });
  for (const entry of entries) {
    const relative = `${dir}${entry.name}`;
    if (entry.isDirectory()) {
      await collectDocFiles(`${relative}/`, files);
    } else if (entry.name.endsWith('.md')) {
      files.push(relative);
    }
  }
  return files;
}

test('proxy.php liest die Waze-URL nur aus der Umgebung', async () => {
  const content = await readRepoFile('proxy.php');

  assertNoRealCredentials(content, 'proxy.php');

  assert.ok(
    content.includes("getEnvVar('WAZE_API_URL'") || content.includes('getenv(\'WAZE_API_URL\''),
    'proxy.php sollte WAZE_API_URL aus der Umgebung lesen'
  );
  assert.ok(
    !/\$waze_api_url\s*=\s*['"]https?:\/\//.test(content),
    'proxy.php darf keine hardcodete Waze-URL enthalten'
  );
});

test('.env.example enthält nur Platzhalter', async () => {
  const content = await readRepoFile('.env.example');

  assertNoRealCredentials(content, '.env.example');

  assert.ok(
    content.includes('WAZE_API_URL=') && content.includes(placeholderPartner),
    '.env.example sollte die WAZE_API_URL-Vorlage mit Platzhaltern enthalten'
  );
});

test('.gitignore schließt .env-Dateien aus', async () => {
  const content = await readRepoFile('.gitignore');

  for (const pattern of ['.env', '.env.local', '.env.*.local']) {
    assert.ok(
      content.split('\n').includes(pattern),
      `.gitignore sollte ${pattern} ausschließen`
    );
  }
});

test('.htaccess blockt den Web-Zugriff auf .env-Dateien', async () => {
  const content = await readRepoFile('.htaccess');

  assert.ok(
    /<Files\s+~\s*["']\^?\\\.env/.test(content),
    '.htaccess sollte Zugriffe auf .env-Dateien blockieren'
  );
});

test('Dokumentation enthält keine echten Waze-Credentials', async () => {
  const docFiles = (await collectDocFiles('docs/')).concat(['readme.md']);

  for (const file of docFiles) {
    let content;
    try {
      content = await readRepoFile(file);
    } catch {
      continue; // Datei existiert nicht (optional)
    }

    assertNoRealCredentials(content, file);
  }
});
