import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const htaccessUrl = new URL('../../.htaccess', import.meta.url);

test('.htaccess setzt die erforderlichen Security-Header', async () => {
  const content = await readFile(htaccessUrl, 'utf8');
  const required = [
    "Header always set Content-Security-Policy \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self'; connect-src 'self' https://www.waze.com;\"",
    'Header always set X-Frame-Options "DENY"',
    'Header always set X-Content-Type-Options "nosniff"',
    'Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    'Header always set X-XSS-Protection "1; mode=block"'
  ];

  for (const line of required) {
    assert.ok(content.includes(line), `Missing header: ${line}`);
  }
});
