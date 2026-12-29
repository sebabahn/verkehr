import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  describeWebPushSupport,
  isIosDevice,
  isStandaloneDisplay,
  subscriptionMatchesServerKey,
  urlBase64ToUint8Array
} from '../../js/push-manager.js';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const root = new URL('../../', import.meta.url);

function phpEval(code, env = {}) {
  return execFileSync('php', ['-r', code], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, ...env }
  });
}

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

test('neue PHP-Dateien sind syntaktisch gültig', () => {
  for (const file of ['lib/webpush.php', 'lib/delivery.php', 'push-subscribe.php', 'alert.php']) {
    const out = execFileSync('php', ['-l', file], { cwd: repoRoot, encoding: 'utf8' });
    assert.match(out, /No syntax errors/);
  }
});

test('erzeugt VAPID-Schlüssel, JWT und entschlüsselt den Payload wieder', () => {
  const script = `
    require "lib/webpush.php";
    $vapid = webpushGenerateVapidKeys();
    putenv("WEB_PUSH_ENABLED=true");
    putenv("VAPID_PUBLIC_KEY=" . $vapid["publicKey"]);
    putenv("VAPID_PRIVATE_KEY=" . $vapid["privateKey"]);
    $keys = webpushLoadVapidKeys();
    $jwt = webpushCreateVapidJwt("https://fcm.googleapis.com", $keys);
    $ua = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
    $details = openssl_pkey_get_details($ua);
    $uaPub = chr(4) . webpushPadCoordinate($details["ec"]["x"]) . webpushPadCoordinate($details["ec"]["y"]);
    $auth = random_bytes(16);
    $subscription = [
      "endpoint" => "https://fcm.googleapis.com/fcm/send/test",
      "keys" => [
        "p256dh" => webpushBase64UrlEncode($uaPub),
        "auth" => webpushBase64UrlEncode($auth)
      ]
    ];
    $normalized = webpushNormalizeSubscription($subscription);
    $payload = "{\\"title\\":\\"Verkehr\\",\\"body\\":\\"Test\\"}";
    $encrypted = webpushEncryptPayload($normalized, $payload);
    $decrypted = webpushDecryptPayload($encrypted, $ua, $auth);
    echo json_encode([
      "ready" => webpushIsReady(),
      "jwtParts" => substr_count((string) $jwt, "."),
      "decrypted" => $decrypted,
      "payload" => $payload
    ]);
  `;
  const result = JSON.parse(phpEval(script));
  assert.equal(result.ready, true);
  assert.equal(result.jwtParts, 2);
  assert.equal(result.decrypted, result.payload);
});

test('überspringt Web Push ohne VAPID-Schlüssel und lässt delivery aufrufbar', () => {
  const storage = join(tmpdir(), `verkehr-webpush-missing-${process.pid}.json`);
  const script = `
    require "lib/delivery.php";
    echo json_encode([
      "enabled" => webpushIsEnabled(),
      "ready" => webpushIsReady(),
      "sent" => webpushSendToAll("T", "M")
    ]);
  `;
  const result = JSON.parse(phpEval(script, {
    WEB_PUSH_ENABLED: 'true',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: '',
    WEB_PUSH_SUBSCRIPTIONS_FILE: storage
  }));
  assert.equal(result.enabled, true);
  assert.equal(result.ready, false);
  assert.equal(result.sent, 0);
});

test('speichert und entfernt Subscriptions in einer eigenen Datei', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verkehr-webpush-'));
  const storage = join(dir, 'subs.json');
  try {
    const subscribe = `
      require "lib/webpush.php";
      $ua = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
      $details = openssl_pkey_get_details($ua);
      $uaPub = chr(4) . webpushPadCoordinate($details["ec"]["x"]) . webpushPadCoordinate($details["ec"]["y"]);
      $ok = webpushSaveSubscription([
        "endpoint" => "https://fcm.googleapis.com/fcm/send/abc",
        "keys" => [
          "p256dh" => webpushBase64UrlEncode($uaPub),
          "auth" => webpushBase64UrlEncode(random_bytes(16))
        ]
      ]);
      echo json_encode(["ok" => $ok, "count" => count(webpushLoadSubscriptions())]);
    `;
    const saved = JSON.parse(phpEval(subscribe, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(saved.ok, true);
    assert.equal(saved.count, 1);

    const second = JSON.parse(phpEval(`
      require "lib/webpush.php";
      $ua = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
      $details = openssl_pkey_get_details($ua);
      $uaPub = chr(4) . webpushPadCoordinate($details["ec"]["x"]) . webpushPadCoordinate($details["ec"]["y"]);
      $ok = webpushSaveSubscription([
        "endpoint" => "https://fcm.googleapis.com/fcm/send/xyz",
        "keys" => [
          "p256dh" => webpushBase64UrlEncode($uaPub),
          "auth" => webpushBase64UrlEncode(random_bytes(16))
        ]
      ]);
      $loaded = webpushLoadSubscriptions();
      echo json_encode([
        "ok" => $ok,
        "count" => count($loaded),
        "endpoints" => array_column($loaded, "endpoint")
      ]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(second.ok, true);
    assert.equal(second.count, 2);
    assert.deepEqual(second.endpoints, [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com/fcm/send/xyz'
    ]);

    const resynced = JSON.parse(phpEval(`
      require "lib/webpush.php";
      file_put_contents(webpushStoragePath(), '[]');
      $ua = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
      $details = openssl_pkey_get_details($ua);
      $uaPub = chr(4) . webpushPadCoordinate($details["ec"]["x"]) . webpushPadCoordinate($details["ec"]["y"]);
      $keys = [
        "p256dh" => webpushBase64UrlEncode($uaPub),
        "auth" => webpushBase64UrlEncode(random_bytes(16))
      ];
      $first = webpushSaveSubscription([
        "endpoint" => "https://fcm.googleapis.com/fcm/send/abc",
        "keys" => $keys
      ]);
      $again = webpushSaveSubscription([
        "endpoint" => "https://fcm.googleapis.com/fcm/send/xyz",
        "keys" => $keys
      ]);
      echo json_encode([
        "first" => $first,
        "again" => $again,
        "count" => count(webpushLoadSubscriptions())
      ]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(resynced.first, true);
    assert.equal(resynced.again, true);
    assert.equal(resynced.count, 2);

    const removed = JSON.parse(phpEval(`
      require "lib/webpush.php";
      webpushRemoveSubscription("https://fcm.googleapis.com/fcm/send/abc");
      webpushRemoveSubscription("https://fcm.googleapis.com/fcm/send/xyz");
      echo json_encode(["count" => count(webpushLoadSubscriptions())]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(removed.count, 0);

    const source = await readFile(new URL('lib/webpush.php', root), 'utf8');
    assert.match(source, /LOCK_SH/);
    assert.match(source, /rename\(\$temp, \$path\)/);
    assert.match(source, /chmod\(\$temp, 0660\)/);
    assert.doesNotMatch(source, /ftruncate\(/);
    assert.equal(await readFile(storage, 'utf8'), '[]');
    const mode = (await stat(storage)).mode & 0o777;
    assert.equal(mode & 0o004, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('liest vorhandene Subscriptions ohne beschreibbares Lock-Verzeichnis', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verkehr-webpush-ro-'));
  const storage = join(dir, 'subs.json');
  const lock = `${storage}.lock`;
  try {
    const saved = JSON.parse(phpEval(`
      require "lib/webpush.php";
      $ua = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
      $details = openssl_pkey_get_details($ua);
      $uaPub = chr(4) . webpushPadCoordinate($details["ec"]["x"]) . webpushPadCoordinate($details["ec"]["y"]);
      $ok = webpushSaveSubscription([
        "endpoint" => "https://fcm.googleapis.com/fcm/send/readonly",
        "keys" => [
          "p256dh" => webpushBase64UrlEncode($uaPub),
          "auth" => webpushBase64UrlEncode(random_bytes(16))
        ]
      ]);
      echo json_encode(["ok" => $ok]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(saved.ok, true);
    await unlink(lock);
    await chmod(dir, 0o555);
    const withoutLock = JSON.parse(phpEval(`
      require "lib/webpush.php";
      echo json_encode(["count" => count(webpushLoadSubscriptions())]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(withoutLock.count, 1);

    await chmod(dir, 0o755);
    await writeFile(lock, '');
    await chmod(lock, 0o444);
    await chmod(dir, 0o555);
    const withLock = JSON.parse(phpEval(`
      require "lib/webpush.php";
      echo json_encode(["count" => count(webpushLoadSubscriptions())]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(withLock.count, 1);
  } finally {
    await chmod(dir, 0o755).catch(() => {});
    await chmod(lock, 0o644).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
});

test('lehnt unsichere Subscription-Endpunkte ab', () => {
  const result = JSON.parse(phpEval(`
    require "lib/webpush.php";
    echo json_encode([
      "http" => webpushEndpointLooksValid("http://fcm.googleapis.com/fcm/send/x"),
      "local" => webpushEndpointLooksValid("https://localhost/push"),
      "foreign" => webpushEndpointLooksValid("https://example.com/push"),
      "fcm" => webpushEndpointLooksValid("https://fcm.googleapis.com/fcm/send/x"),
      "mozilla" => webpushEndpointLooksValid("https://updates.push.services.mozilla.com/wpush/v2/x"),
      "apple" => webpushEndpointLooksValid("https://web.push.apple.com/x"),
      "windows" => webpushEndpointLooksValid("https://wns2-par02p.notify.windows.com/x"),
      "pinned" => webpushPinnedUrl("https://fcm.googleapis.com/fcm/send/x?y=1", "8.8.8.8")
    ]);
  `));
  assert.equal(result.http, false);
  assert.equal(result.local, false);
  assert.equal(result.foreign, false);
  assert.equal(result.fcm, true);
  assert.equal(result.mozilla, true);
  assert.equal(result.apple, true);
  assert.equal(result.windows, true);
  assert.equal(result.pinned, 'https://8.8.8.8/fcm/send/x?y=1');
});

test('lehnt unpassende VAPID-Schlüssel ab und verdrängt keine Subscriptions', async () => {
  const mismatch = JSON.parse(phpEval(`
    require "lib/webpush.php";
    $a = webpushGenerateVapidKeys();
    $b = webpushGenerateVapidKeys();
    putenv("WEB_PUSH_ENABLED=true");
    putenv("VAPID_PUBLIC_KEY=" . $a["publicKey"]);
    putenv("VAPID_PRIVATE_KEY=" . $b["privateKey"]);
    echo json_encode(["ready" => webpushIsReady(), "loaded" => webpushLoadVapidKeys() === null]);
  `));
  assert.equal(mismatch.ready, false);
  assert.equal(mismatch.loaded, true);

  const dir = await mkdtemp(join(tmpdir(), 'verkehr-webpush-cap-'));
  const storage = join(dir, 'subs.json');
  try {
    const result = JSON.parse(phpEval(`
      require "lib/webpush.php";
      $ua = openssl_pkey_new(["private_key_type" => OPENSSL_KEYTYPE_EC, "curve_name" => "prime256v1"]);
      $details = openssl_pkey_get_details($ua);
      $uaPub = chr(4) . webpushPadCoordinate($details["ec"]["x"]) . webpushPadCoordinate($details["ec"]["y"]);
      $keys = [
        "p256dh" => webpushBase64UrlEncode($uaPub),
        "auth" => webpushBase64UrlEncode(random_bytes(16))
      ];
      $entries = [];
      for ($i = 0; $i < WEBPUSH_MAX_SUBSCRIPTIONS; $i++) {
        $entries[] = [
          "endpoint" => "https://fcm.googleapis.com/fcm/send/device-$i",
          "keys" => $keys
        ];
      }
      file_put_contents(webpushStoragePath(), json_encode($entries));
      $first = $entries[0]["endpoint"];
      $added = webpushSaveSubscription([
        "endpoint" => "https://fcm.googleapis.com/fcm/send/device-new",
        "keys" => $keys
      ]);
      $updated = webpushSaveSubscription([
        "endpoint" => $first,
        "keys" => $keys
      ]);
      $loaded = webpushLoadSubscriptions();
      $endpoints = array_column($loaded, "endpoint");
      echo json_encode([
        "added" => $added,
        "updated" => $updated,
        "count" => count($loaded),
        "keptFirst" => in_array($first, $endpoints, true),
        "hasNew" => in_array("https://fcm.googleapis.com/fcm/send/device-new", $endpoints, true)
      ]);
    `, { WEB_PUSH_SUBSCRIPTIONS_FILE: storage }));
    assert.equal(result.added, false);
    assert.equal(result.updated, true);
    assert.equal(result.count, 200);
    assert.equal(result.keptFirst, true);
    assert.equal(result.hasNew, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('alert.php versendet das gemeinsame Topic über die Zustellschicht', async () => {
  const alertPhp = await readFile(new URL('alert.php', root), 'utf8');
  const deliveryPhp = await readFile(new URL('lib/delivery.php', root), 'utf8');
  assert.match(alertPhp, /ntfyConfiguredTopic\(\)/);
  assert.match(alertPhp, /deliverySend\(\$topic, \$title, \$message, \$areaName, \$sendWebPush\)/);
  assert.doesNotMatch(alertPhp, /topicSlugFromAreaName/);
  assert.doesNotMatch(alertPhp, /lib\/topics\.php/);
  assert.match(deliveryPhp, /ntfySend\(\$topic, \$title, \$message\)/);
  assert.doesNotMatch(deliveryPhp, /topicSlugFromAreaName/);
  assert.doesNotMatch(deliveryPhp, /NTFY_FALLBACK_TOPIC/);
});

test('deliverySend gilt als Erfolg, wenn nur Web Push zugestellt hat', () => {
  const source = execFileSync('php', ['-r', 'echo file_get_contents("lib/delivery.php");'], {
    cwd: repoRoot,
    encoding: 'utf8'
  });
  assert.match(source, /return \$ntfyOk \|\| \$webPushSent > 0;/);
  assert.match(source, /bool \$sendWebPush = true/);
});

test('deliverySend kann Web Push unterdrücken, ohne ntfy zu überspringen', async () => {
  const { createServer } = await import('node:http');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const execFileAsync = promisify(execFile);
  const received = [];
  const server = createServer((req, res) => {
    received.push({ method: req.method, url: req.url });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"id":"mock"}');
  });
  const port = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
  const logPath = join(tmpdir(), `verkehr-delivery-webpush-${process.pid}.log`);
  const run = async sendWebPush => {
    const { stdout } = await execFileAsync('php', ['-r', `
      require "lib/delivery.php";
      ini_set("log_errors", "1");
      ini_set("error_log", ${JSON.stringify(logPath)});
      echo json_encode([
        "ok" => deliverySend("webpush-gate", "T", "M", "Bischbrunn"${sendWebPush === undefined ? '' : `, ${sendWebPush ? 'true' : 'false'}`})
      ]);
    `], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        NTFY_SERVER: `http://127.0.0.1:${port}`,
        NTFY_TOPIC: 'webpush-gate',
        WEB_PUSH_ENABLED: 'true',
        VAPID_PUBLIC_KEY: 'ungueltig',
        VAPID_PRIVATE_KEY: 'ungueltig'
      }
    });
    return JSON.parse(stdout);
  };
  try {
    const skipped = await run(false);
    assert.equal(skipped.ok, true);
    assert.equal(received.length, 1);
    const skippedLog = await readFile(logPath, 'utf8').catch(() => '');
    assert.equal(skippedLog.includes('VAPID-Schlüssel fehlen'), false);

    await writeFile(logPath, '');
    const enabled = await run(true);
    assert.equal(enabled.ok, true);
    assert.equal(received.length, 2);
    const enabledLog = await readFile(logPath, 'utf8');
    assert.match(enabledLog, /VAPID-Schlüssel fehlen/);

    await writeFile(logPath, '');
    const defaults = await run(undefined);
    assert.equal(defaults.ok, true);
    assert.equal(received.length, 3);
    const defaultLog = await readFile(logPath, 'utf8');
    assert.match(defaultLog, /VAPID-Schlüssel fehlen/);

    const testAlarm = await readFile(new URL('test-alarm.php', root), 'utf8');
    assert.doesNotMatch(testAlarm, /deliverySend\(/);
    assert.match(testAlarm, /deliverySendWebPush\(/);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(logPath, { force: true }).catch(() => {});
  }
});

test('begrenzt die Zeit für den Web-Push-Versand', async () => {
  const source = await readFile(new URL('lib/webpush.php', root), 'utf8');
  assert.match(source, /WEBPUSH_HTTP_TIMEOUT_SECONDS = 5/);
  assert.match(source, /WEBPUSH_SEND_BUDGET_SECONDS = 20/);
  assert.match(source, /Zeitbudget für diesen Versand erreicht/);
});

test('push-subscribe.php liefert Status ohne privaten Schlüssel', async () => {
  const port = await reservePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const php = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', repoRoot], {
    stdio: 'ignore',
    env: { ...process.env, WEB_PUSH_ENABLED: 'false' }
  });

  try {
    await waitForServer(`${baseUrl}/push-subscribe.php`, php);
    const response = await fetch(`${baseUrl}/push-subscribe.php`);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.enabled, false);
    assert.equal(body.publicKey, null);
    assert.equal(body.reason, 'disabled');
    assert.equal(JSON.stringify(body).includes('PRIVATE'), false);

    const rejected = await fetch(`${baseUrl}/push-subscribe.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'subscribe', subscription: {} })
    });
    assert.equal(rejected.status, 403);

    const sameOrigin = await fetch(`${baseUrl}/push-subscribe.php`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl
      },
      body: JSON.stringify({ action: 'subscribe', subscription: {} })
    });
    assert.equal(sameOrigin.status, 503);
  } finally {
    php.kill();
  }
});

test('Service Worker zeigt Push-Nachrichten an', async () => {
  const source = await readFile(new URL('sw.js', root), 'utf8');
  assert.match(source, /addEventListener\('push'/);
  assert.match(source, /showNotification/);
  assert.match(source, /addEventListener\('notificationclick'/);
  assert.match(source, /js\/push-manager\.js/);

  const notifications = [];
  const listeners = {};
  runInNewContext(source, {
    importScripts: () => {},
    workbox: null,
    URL,
    console: { log() {}, error() {} },
    caches: { open: async () => ({ addAll: async () => {} }), keys: async () => [], delete: async () => true, match: async () => undefined },
    self: {
      location: { origin: 'https://production.example' },
      registration: {
        scope: 'https://production.example/',
        showNotification: async (title, options) => {
          notifications.push({ title, options });
        }
      },
      clients: { matchAll: async () => [], openWindow: async () => {} },
      addEventListener: (name, handler) => {
        listeners[name] = handler;
      },
      skipWaiting: () => {}
    }
  });

  let waited;
  listeners.push({
    data: { json: () => ({ title: 'Verkehr: Test', body: 'Unfall', area: 'Bischbrunn' }), text: () => '' },
    waitUntil: promise => { waited = promise; }
  });
  await waited;
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].title, 'Verkehr: Test');
  assert.equal(notifications[0].options.body, 'Unfall');
});

test('Client meldet sich nicht ohne Zustimmung an und beschreibt Plattformen', async () => {
  const source = await readFile(new URL('js/push-manager.js', root), 'utf8');
  assert.match(source, /Notification\.requestPermission/);
  assert.match(source, /webpush-subscribe/);
  assert.match(source, /subscribeBtn\.addEventListener\('click'/);

  const subscribeFn = source.slice(source.indexOf('export async function subscribeWebPush'));
  assert.match(subscribeFn, /requestPermission/);
  assert.ok(subscribeFn.indexOf('requestPermission') < subscribeFn.indexOf('pushManager.subscribe'));
  assert.equal(subscribeFn.includes('loadWebPushServerStatus'), false);
  assert.equal(subscribeFn.includes('serviceWorker.ready'), false);
  assert.match(subscribeFn, /prefetchWebPushClient/);
  assert.match(subscribeFn, /subscriptionKeyIsStale/);
  assert.match(subscribeFn, /action: 'unsubscribe'/);
  assert.ok(subscribeFn.indexOf("action: 'unsubscribe'") < subscribeFn.indexOf('pushManager.subscribe'));
  assert.match(subscribeFn, /const createdNew = !existing/);
  assert.match(subscribeFn, /if \(createdNew\) \{\s*await subscription\.unsubscribe/);
  assert.match(source, /prefetchWebPushClient/);
  assert.match(source, /Serverschlüssel geändert/);

  const settingsUi = await readFile(new URL('js/settings-ui.js', root), 'utf8');
  assert.match(settingsUi, /id="webpush-subscribe"[^>]*disabled/);
  assert.match(settingsUi, /id="webpush-unsubscribe"[^>]*disabled/);

  const matching = { options: { applicationServerKey: urlBase64ToUint8Array('AQID').buffer } };
  assert.equal(subscriptionMatchesServerKey(matching, 'AQID'), true);
  assert.equal(subscriptionMatchesServerKey(matching, 'AQIE'), false);
  assert.equal(subscriptionMatchesServerKey({ options: {} }, 'AQID'), false);
  assert.match(source, /SW_READY_TIMEOUT_MS/);
  assert.equal(source.includes('initWebPushSettingsUI() {\n  subscribeWebPush'), false);
  assert.match(source, /export async function syncExistingWebPushSubscription/);
  const syncFn = source.slice(
    source.indexOf('export async function syncExistingWebPushSubscription'),
    source.indexOf('export async function unsubscribeWebPush')
  );
  assert.match(syncFn, /registerSubscriptionWithServer/);
  assert.doesNotMatch(syncFn, /requestPermission/);
  assert.doesNotMatch(syncFn, /pushManager\.subscribe/);
  const refreshFn = source.slice(source.indexOf('export async function refreshWebPushSettingsUI'));
  assert.match(refreshFn, /syncExistingWebPushSubscription/);

  assert.equal(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X)', 'iPhone', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Linux; Android 14)', 'Linux armv8l', 5), false);
  assert.equal(isStandaloneDisplay(() => ({ matches: true }), false), true);

  const iosHint = describeWebPushSupport({ supported: true, ios: true, standalone: false, permission: 'default' });
  assert.equal(iosHint.canSubscribe, false);
  assert.match(iosHint.message, /Home-Screen-PWA/);

  const androidHint = describeWebPushSupport({ supported: true, ios: false, standalone: false, permission: 'default' });
  assert.equal(androidHint.canSubscribe, true);
  assert.match(androidHint.message, /Android/);

  const key = urlBase64ToUint8Array('AQID');
  assert.equal(key.length, 3);
});

test('Dokumentation und .env.example beschreiben Web Push ohne echte Schlüssel', async () => {
  const envExample = await readFile(new URL('.env.example', root), 'utf8');
  assert.match(envExample, /VAPID_PUBLIC_KEY=\s*$/m);
  assert.match(envExample, /VAPID_PRIVATE_KEY=\s*$/m);
  assert.match(envExample, /WEB_PUSH_ENABLED=false/);

  const userGuide = await readFile(new URL('docs/USER_GUIDE.md', root), 'utf8');
  assert.match(userGuide, /Android/);
  assert.match(userGuide, /iOS 16\.4/);
  assert.match(userGuide, /Home-Screen-PWA/);
  assert.match(userGuide, /jedes Gerät, das Web Push aktiviert hat/);
  assert.match(userGuide, /kein Web Push/);

  const api = await readFile(new URL('docs/API.md', root), 'utf8');
  assert.match(api, /push-subscribe\.php/);
  assert.match(api, /subscription_limit/);
  assert.match(api, /Origin/);

  const architecture = await readFile(new URL('docs/ARCHITECTURE.md', root), 'utf8');
  assert.match(architecture, /lib\/delivery\.php/);
  assert.match(architecture, /lib\/webpush\.php/);
});
