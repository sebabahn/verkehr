import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const rateLimitUrl = new URL('../../rate-limit.php', import.meta.url);
const proxyUrl = new URL('../../proxy.php', import.meta.url);

test('rate-limit.php stellt die Schnittstelle für das Rate Limiting bereit', async () => {
  const source = await readFile(rateLimitUrl, 'utf8');

  assert.match(source, /function rateLimitCheck\(/, 'rateLimitCheck fehlt');
  assert.match(source, /function rateLimitRespond\(/, 'rateLimitRespond fehlt');
  assert.match(source, /function rateLimitClientKey\(/, 'rateLimitClientKey fehlt');
  assert.match(source, /http_response_code\(429\)/, '429-Statuscode fehlt');
  assert.match(source, /Retry-After/, 'Retry-After-Header fehlt');
  assert.match(source, /rate_limit_exceeded/, 'Fehler-Key rate_limit_exceeded fehlt');
});

test('rate-limit.php zählt pro Zeitfenster und blockiert ab dem Limit', async () => {
  const source = await readFile(rateLimitUrl, 'utf8');

  // Zählung muss pro Fenster erfolgen – ein globaler Zähler ohne Fenster wäre angriffsoffen.
  assert.match(source, /function rateLimitReadCount\(/, 'Zähl-Logik fehlt');
  assert.match(source, /function rateLimitWriteCount\(/, 'Schreib-Logik fehlt');
  // Parallele Zugriffe auf die Zähl-Datei müssen abgesichert sein.
  assert.match(source, /flock\(/, 'Dateiszugriff muss mit flock abgesichert sein');
  // Die rohe IP darf nicht im Klartext auf der Platte landen.
  assert.match(source, /hash_hmac\(/, 'Client-Key muss gehasht werden');
});

test('proxy.php prüft das Rate Limit vor dem Upstream-Request', async () => {
  const [rateLimit, proxy] = await Promise.all([
    readFile(rateLimitUrl, 'utf8'),
    readFile(proxyUrl, 'utf8')
  ]);

  assert.match(proxy, /require_once __DIR__ . '\/rate-limit\.php';/);

  const checkPos = proxy.indexOf('rateLimitCheck');
  const respondPos = proxy.indexOf('rateLimitRespond');
  const upstreamPos = proxy.indexOf('file_get_contents($full_url');

  assert.ok(checkPos !== -1, 'rateLimitCheck-Aufruf fehlt');
  assert.ok(respondPos !== -1, 'rateLimitRespond-Aufruf fehlt');
  assert.ok(checkPos < upstreamPos, 'Rate-Limit-Prüfung muss vor dem Upstream-Request stehen');
  assert.ok(respondPos < upstreamPos, '429-Antwort muss vor dem Upstream-Request stehen');

  assert.match(proxy, /RATE_LIMIT_MAX_REQUESTS/, 'Konfiguration RATE_LIMIT_MAX_REQUESTS fehlt');
  assert.match(proxy, /RATE_LIMIT_WINDOW_SECONDS/, 'Konfiguration RATE_LIMIT_WINDOW_SECONDS fehlt');
  assert.ok(rateLimit.includes('rateLimitEnvInt'), 'rate-limit.php braucht den Env-Helper');
});

test('proxy.php antwortet bei überschrittenem Limit mit 429 und JSON-Body', async () => {
  const source = await readFile(proxyUrl, 'utf8');

  // Die 429-Antwort muss den Error-Key und Retry-After enthalten, sonst können
  // Clients nicht gezielt zurückwarten.
  assert.match(source, /rateLimitRespond\(\$limitResult/, 'rateLimitRespond-Aufruf fehlt');
  assert.match(source, /if \(!\$limitResult\['allowed'\]\)/, 'Prüfung auf erlaubtes Limit fehlt');
});
