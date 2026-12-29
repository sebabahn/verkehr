import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const htaccessUrl = new URL('../../.htaccess', import.meta.url);
const editorUrl = new URL('../../js/editor.js', import.meta.url);
const indexUrl = new URL('../../index.html', import.meta.url);
const swRegisterUrl = new URL('../../js/sw-register.js', import.meta.url);
const swUrl = new URL('../../sw.js', import.meta.url);

const WORKBOX_CDN = 'https://storage.googleapis.com';
const SECTION = /<(Files|FilesMatch)\s+([^>]+)>([\s\S]*?)<\/\1>/g;

function readSingleCsp(config, scope) {
  const lines = config.match(/^\s*Header\b.*Content-Security-Policy.*$/gim) ?? [];
  assert.equal(lines.length, 1, `${scope}: genau eine Content-Security-Policy erwartet`);
  // Ohne "always" landet der Header in einer anderen Apache-Tabelle und würde doppelt gesendet.
  const match = lines[0].match(/^\s*Header always set Content-Security-Policy "([^"]+)"\s*$/);
  assert.ok(match, `${scope}: Content-Security-Policy muss mit "Header always set" gesetzt sein`);
  return match[1];
}

function readCsp(htaccess) {
  return readSingleCsp(htaccess.replace(SECTION, ''), 'global');
}

function readServiceWorkerCsp(htaccess) {
  const sections = [...htaccess.matchAll(SECTION)].filter(([, , , body]) =>
    body.includes('Content-Security-Policy')
  );
  assert.deepEqual(
    sections.map(([, type, pattern]) => `${type} ${pattern}`),
    ['FilesMatch "^sw\\.js$"'],
    'Nur sw.js darf eine eigene Content-Security-Policy haben'
  );
  return readSingleCsp(sections[0][3], 'sw.js');
}

function directiveSources(csp, name) {
  const directive = csp
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `));
  assert.ok(directive, `${name} directive missing`);
  return directive.slice(name.length).trim().split(/\s+/);
}

test('.htaccess setzt die erforderlichen Security-Header', async () => {
  const content = await readFile(htaccessUrl, 'utf8');
  const required = [
    "Header always set Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://www.waze.com https://overpass.kumi.systems https://overpass-api.de https://overpass.private.coffee; frame-ancestors *;\"",
    'Header always set X-Content-Type-Options "nosniff"',
    'Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    'Header always set X-XSS-Protection "1; mode=block"'
  ];

  for (const line of required) {
    assert.ok(content.includes(line), `Missing header: ${line}`);
  }
});

test('Framing bleibt für die AMweb-Einbettung erlaubt', async () => {
  const content = await readFile(htaccessUrl, 'utf8');

  for (const csp of [readCsp(content), readServiceWorkerCsp(content)]) {
    assert.deepEqual(directiveSources(csp, 'frame-ancestors'), ['*']);
  }
  assert.doesNotMatch(content, /^\s*Header\b.*X-Frame-Options/im);
});

test('connect-src erlaubt die Overpass-Fallbacks des Editors', async () => {
  const [htaccess, editor] = await Promise.all([
    readFile(htaccessUrl, 'utf8'),
    readFile(editorUrl, 'utf8')
  ]);
  const sources = directiveSources(readCsp(htaccess), 'connect-src');
  const endpoints = [...editor.matchAll(/'(https:\/\/[^']+\/api\/interpreter)'/g)].map(
    (match) => new URL(match[1]).origin
  );

  assert.ok(endpoints.length >= 3, 'Editor-Overpass-Endpunkte fehlen');
  assert.ok(sources.includes("'self'"), "connect-src muss 'self' enthalten");

  for (const origin of endpoints) {
    assert.ok(sources.includes(origin), `connect-src fehlt ${origin}`);
  }
});

test('Workbox-CDN ist nur in der CSP von sw.js erlaubt', async () => {
  const [htaccess, sw] = await Promise.all([
    readFile(htaccessUrl, 'utf8'),
    readFile(swUrl, 'utf8')
  ]);
  const globalCsp = readCsp(htaccess);
  const swCsp = readServiceWorkerCsp(htaccess);

  assert.ok(!globalCsp.includes('storage.googleapis.com'), 'Globale CSP darf das CDN nicht erlauben');
  assert.deepEqual(directiveSources(globalCsp, 'script-src'), ["'self'"]);
  assert.deepEqual(directiveSources(swCsp, 'script-src'), ["'self'", WORKBOX_CDN]);
  assert.equal(swCsp.replace(` ${WORKBOX_CDN}`, ''), globalCsp, 'Übrige Direktiven müssen übereinstimmen');
  assert.ok(sw.includes(`importScripts('${WORKBOX_CDN}/`), 'sw.js lädt Workbox nicht vom erlaubten CDN');
});

test('Service Worker wird über eine externe Datei registriert', async () => {
  const [html, swRegister] = await Promise.all([
    readFile(indexUrl, 'utf8'),
    readFile(swRegisterUrl, 'utf8')
  ]);

  assert.match(html, /<script defer src="js\/sw-register\.js"><\/script>/);
  assert.doesNotMatch(html, /<script>\s*if \('serviceWorker'/);
  assert.match(swRegister, /navigator\.serviceWorker\.register\('sw\.js'\)/);
});

test('.htaccess erzwingt HTTPS und setzt HSTS (Issue #10)', async () => {
  const content = await readFile(htaccessUrl, 'utf8');
  
  // HTTPS-Umleitung
  assert.ok(content.includes('RewriteEngine On'), 'RewriteEngine fehlt');
  assert.ok(content.includes('RewriteCond %{HTTPS} !=on'), 'HTTPS-Bedingung fehlt');
  assert.ok(content.includes('RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]'), 'HTTPS-Redirect-Regel fehlt');
  
  // HSTS-Header
  assert.ok(
    content.includes('Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"'),
    'HSTS-Header fehlt'
  );
});

test('alert.php ist per .htaccess geschützt', async () => {
  const content = await readFile(htaccessUrl, 'utf8');
  assert.ok(content.includes('<Files "alert.php">'), 'alert.php nicht in .htaccess geschützt');
  assert.ok(content.includes('Order allow,deny'), '.htaccess: Order allow,deny fehlt');
  assert.ok(content.includes('Deny from all'), '.htaccess: Deny from all fehlt');
});

test('lib/*.php hat SAPI-Guard', async () => {
  const { readdir } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const libDir = join(__dirname, '../../lib/');
  
  const files = await readdir(libDir);
  const phpFiles = files.filter(f => f.endsWith('.php'));
  
  assert.ok(phpFiles.length > 0, 'Keine .php-Dateien in lib/ gefunden');
  
  for (const file of phpFiles) {
    const content = await readFile(join(libDir, file), 'utf8');
    assert.ok(
      content.includes('if (PHP_SAPI !== \'cli\')'),
      `${file} hat keinen SAPI-Guard`
    );
  }
});
