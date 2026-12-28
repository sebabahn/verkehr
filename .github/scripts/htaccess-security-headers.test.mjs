import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const htaccessUrl = new URL('../../.htaccess', import.meta.url);
const editorUrl = new URL('../../js/editor.js', import.meta.url);
const indexUrl = new URL('../../index.html', import.meta.url);
const swRegisterUrl = new URL('../../js/sw-register.js', import.meta.url);
const swUrl = new URL('../../sw.js', import.meta.url);

function readCsp(htaccess) {
  const match = htaccess.match(/Header always set Content-Security-Policy "([^"]+)"/);
  assert.ok(match, 'Content-Security-Policy header missing');
  return match[1];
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
    "Header always set Content-Security-Policy \"default-src 'self'; script-src 'self' https://storage.googleapis.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://www.waze.com https://overpass.kumi.systems https://overpass-api.de https://overpass.private.coffee; frame-ancestors *;\"",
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
  const csp = readCsp(content);
  const frameAncestors = directiveSources(csp, 'frame-ancestors');

  assert.deepEqual(frameAncestors, ['*']);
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

test('script-src erlaubt Workbox und die externe Service-Worker-Registrierung', async () => {
  const [htaccess, html, swRegister, sw] = await Promise.all([
    readFile(htaccessUrl, 'utf8'),
    readFile(indexUrl, 'utf8'),
    readFile(swRegisterUrl, 'utf8'),
    readFile(swUrl, 'utf8')
  ]);
  const sources = directiveSources(readCsp(htaccess), 'script-src');

  assert.ok(sources.includes("'self'"), "script-src muss 'self' enthalten");
  assert.ok(sources.includes('https://storage.googleapis.com'), 'script-src fehlt Workbox-CDN');
  assert.match(sw, /storage\.googleapis\.com/);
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
