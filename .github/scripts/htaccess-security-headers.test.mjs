import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const htaccessUrl = new URL('../../.htaccess', import.meta.url);
const editorUrl = new URL('../../js/editor.js', import.meta.url);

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
    "Header always set Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://www.waze.com https://overpass.kumi.systems https://overpass-api.de https://overpass.private.coffee;\"",
    'Header always set X-Frame-Options "DENY"',
    'Header always set X-Content-Type-Options "nosniff"',
    'Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    'Header always set X-XSS-Protection "1; mode=block"'
  ];

  for (const line of required) {
    assert.ok(content.includes(line), `Missing header: ${line}`);
  }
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
