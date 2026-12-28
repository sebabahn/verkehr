// Test that .htaccess contains required security headers
import { strict as assert } from 'assert';
import { promises as fs } from 'fs';
import path from 'path';

const htaccessPath = path.resolve(process.cwd(), '.htaccess');

export async function test() {
  const content = await fs.readFile(htaccessPath, 'utf8');
  // Header lines to verify (exact strings as added)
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
}
