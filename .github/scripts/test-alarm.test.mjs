import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { readdir, readFile, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const repoRoot = fileURLToPath(root);

async function reservePort() {
  return await new Promise((resolve, reject) => {
    const server = createNetServer();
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

async function clearTestAlarmRateLimit() {
  const dir = tmpdir();
  const names = await readdir(dir);
  await Promise.all(
    names
      .filter(name =>
        name.startsWith('verkehr_rate_limit_test-alarm_')
        || name.startsWith('verkehr_rate_limit_test-alarm-global_')
        || name.startsWith('verkehr_rate_limit_test-alarm-auth_')
      )
      .map(name => unlink(join(dir, name)).catch(() => {}))
  );
}

function createIsolatedDocRoot() {
  // ntfyGetEnv liest <DocRoot>/.env. Eine Kopie ohne .env hält lokale Secrets
  // aus den HTTP-Assertions heraus.
  const dir = mkdtempSync(join(tmpdir(), 'verkehr-test-alarm-'));
  mkdirSync(join(dir, 'lib'));
  copyFileSync(join(repoRoot, 'test-alarm.php'), join(dir, 'test-alarm.php'));
  copyFileSync(join(repoRoot, 'rate-limit.php'), join(dir, 'rate-limit.php'));
  copyFileSync(join(repoRoot, 'lib/ntfy.php'), join(dir, 'lib/ntfy.php'));
  return dir;
}

function startNtfyMock() {
  const received = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      received.push({
        method: req.method,
        url: req.url,
        title: req.headers.title,
        message: req.headers.message,
        priority: req.headers.priority,
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"id":"mock"}');
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        received,
        port: address.port,
        close: () => new Promise(done => server.close(done)),
      });
    });
  });
}

test('Web Push liegt nicht auf diesem Stand', async () => {
  await assert.rejects(() => readFile(new URL('lib/webpush.php', root)));
  await assert.rejects(() => readFile(new URL('push-subscribe.php', root)));
  await assert.rejects(() => readFile(new URL('lib/delivery.php', root)));
});

test('Testalarm-Button ruft den ntfy-Endpunkt einmal auf', async () => {
  const mainJs = await readFile(new URL('js/main.js', root), 'utf8');
  const html = await readFile(new URL('index.html', root), 'utf8');
  assert.match(html, /id="test-alarm"/);
  assert.match(mainJs, /fetch\('test-alarm\.php'/);
  assert.match(mainJs, /method:\s*'POST'/);
  assert.match(mainJs, /X-Test-Alarm-Secret/);
  assert.match(mainJs, /isSendableTestAlarmSecret/);
  assert.match(mainJs, /storeTestAlarmSecret\(secret\)/);
  assert.match(mainJs, /if \(testAlarmInFlight\) return;/);
  assert.match(mainJs, /readStoredTestAlarmSecret\(\) === secret/);
  assert.doesNotMatch(mainJs, /if \(secret\) storeTestAlarmSecret\(secret\)/);
  assert.doesNotMatch(mainJs, /TEST_ALARM_SECRET\s*=\s*['"][^'"]+['"]/);
  const sendFn = mainJs.slice(mainJs.indexOf('async function sendTestAlarmPush'));
  assert.ok(sendFn.indexOf("fetch('test-alarm.php'") < sendFn.indexOf('storeTestAlarmSecret(secret)'));
  assert.throws(() => new Headers({ 'X-Test-Alarm-Secret': 'test-alarm-secret-€' }));
  assert.equal([...mainJs.matchAll(/addEventListener\('click', triggerTestAlarm\)/g)].length, 1);
});

test('test-alarm.php nutzt das gemeinsame ntfy-Topic und kein Web-Push-Modul', async () => {
  const php = await readFile(new URL('test-alarm.php', root), 'utf8');
  assert.match(php, /ntfyConfiguredTopic\(\)/);
  assert.match(php, /ntfySend\(/);
  assert.match(php, /lib\/ntfy\.php/);
  assert.doesNotMatch(php, /webpush\.php/);
  assert.doesNotMatch(php, /delivery\.php/);
  assert.match(php, /REQUEST_METHOD/);
  assert.match(php, /POST/);
  assert.match(php, /test-alarm-global/);
  assert.match(php, /'high'/);
  assert.match(php, /TEST_ALARM_SECRET/);
  assert.match(php, /hash_equals/);
  assert.doesNotMatch(php, /TEST_ALARM_SECRET',\s*'[^']+'/);
});

test('Wetterwarnungen bleiben vom ntfy-Push ausgeschlossen', async () => {
  const code = `
    require 'lib/alert-assign.php';
    $notifications = ['alerts' => ['HAZARD', 'ACCIDENT']];
    $weather = ['type' => 'HAZARD', 'subtype' => 'HAZARD_WEATHER_FOG'];
    $ice = ['type' => 'HAZARD', 'subtype' => 'HAZARD_ON_ROAD_ICE'];
    echo json_encode([
      alertShouldNotify($weather, 'alerts', $notifications),
      alertShouldNotify($ice, 'alerts', $notifications),
    ]);
  `;
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync('php', ['-r', code], { cwd: repoRoot, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), [false, false]);
});

const TEST_ALARM_SECRET = 'test-alarm-secret-ok';

test('ohne TEST_ALARM_SECRET sendet der Endpunkt kein ntfy', async () => {
  await clearTestAlarmRateLimit();
  const ntfy = await startNtfyMock();
  const docRoot = createIsolatedDocRoot();
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env };
  delete env.TEST_ALARM_SECRET;
  env.NTFY_SERVER = `http://127.0.0.1:${ntfy.port}`;
  env.NTFY_TOPIC = 'testalarm-topic';
  const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', docRoot], {
    stdio: 'ignore',
    env,
  });

  try {
    await waitForServer(`${baseUrl}/test-alarm.php`, php);
    const response = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Accept: 'application/json',
        'X-Test-Alarm-Secret': TEST_ALARM_SECRET,
      },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'secret_not_configured');
    assert.equal(ntfy.received.length, 0);
  } finally {
    php.kill();
    await ntfy.close();
    rmSync(docRoot, { recursive: true, force: true });
    await clearTestAlarmRateLimit();
  }
});

test('test-alarm.php sendet ntfy nur per POST vom gleichen Origin mit Secret', async () => {
  await clearTestAlarmRateLimit();
  const ntfy = await startNtfyMock();
  const docRoot = createIsolatedDocRoot();
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', docRoot], {
    stdio: 'ignore',
    env: {
      ...process.env,
      NTFY_SERVER: `http://127.0.0.1:${ntfy.port}`,
      NTFY_TOPIC: 'testalarm-topic',
      NTFY_FALLBACK_TOPIC: 'fallback-darf-nicht-gelten',
      TEST_ALARM_SECRET,
    },
  });

  try {
    await waitForServer(`${baseUrl}/test-alarm.php`, php);

    const getResponse = await fetch(`${baseUrl}/test-alarm.php`);
    assert.equal(getResponse.status, 405);

    const foreign = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'X-Test-Alarm-Secret': TEST_ALARM_SECRET,
      },
    });
    assert.equal(foreign.status, 403);

    const missingOrigin = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: { 'X-Test-Alarm-Secret': TEST_ALARM_SECRET },
    });
    assert.equal(missingOrigin.status, 403);

    const missingSecret = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Accept: 'application/json',
      },
    });
    assert.equal(missingSecret.status, 403);
    assert.equal(ntfy.received.length, 0);

    const wrongSecret = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Accept: 'application/json',
        'X-Test-Alarm-Secret': 'wrong-secret-value',
      },
    });
    assert.equal(wrongSecret.status, 403);
    assert.equal(ntfy.received.length, 0);

    const ok = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Accept: 'application/json',
        'X-Test-Alarm-Secret': TEST_ALARM_SECRET,
      },
    });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true, ntfy: true, webPush: false });
    assert.equal(ntfy.received.length, 1);
    assert.equal(ntfy.received[0].method, 'POST');
    assert.equal(ntfy.received[0].url, '/testalarm-topic');
    assert.equal(ntfy.received[0].title, 'Verkehr: Testalarm');
    assert.equal(ntfy.received[0].message, 'TESTALARM - Feuerwehr Oberndorf');
    assert.equal(ntfy.received[0].priority, 'high');
  } finally {
    php.kill();
    await ntfy.close();
    rmSync(docRoot, { recursive: true, force: true });
    await clearTestAlarmRateLimit();
  }
});

test('ohne NTFY_TOPIC nutzt der Testalarm NTFY_FALLBACK_TOPIC', async () => {
  await clearTestAlarmRateLimit();
  const ntfy = await startNtfyMock();
  const docRoot = createIsolatedDocRoot();
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const env = { ...process.env };
  delete env.NTFY_TOPIC;
  env.NTFY_SERVER = `http://127.0.0.1:${ntfy.port}`;
  env.NTFY_FALLBACK_TOPIC = 'fallback-topic';
  env.TEST_ALARM_SECRET = TEST_ALARM_SECRET;
  const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', docRoot], {
    stdio: 'ignore',
    env,
  });

  try {
    await waitForServer(`${baseUrl}/test-alarm.php`, php);
    const ok = await fetch(`${baseUrl}/test-alarm.php`, {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Accept: 'application/json',
        'X-Test-Alarm-Secret': TEST_ALARM_SECRET,
      },
    });
    assert.equal(ok.status, 200);
    assert.equal(ntfy.received[0].url, '/fallback-topic');
  } finally {
    php.kill();
    await ntfy.close();
    rmSync(docRoot, { recursive: true, force: true });
    await clearTestAlarmRateLimit();
  }
});
