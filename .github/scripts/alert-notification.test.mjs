import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const alertPhp = await readFile(new URL('../../alert.php', import.meta.url), 'utf8');
const ntfyPhp = await readFile(new URL('../../lib/ntfy.php', import.meta.url), 'utf8');

function topicWithEnv(extraEnv) {
  const env = { ...process.env };
  delete env.NTFY_TOPIC;
  delete env.NTFY_FALLBACK_TOPIC;
  Object.assign(env, extraEnv);
  // ntfyGetEnv liest <Projekt>/.env relativ zu lib/ntfy.php, nicht die Prozess-cwd.
  // Eine Kopie ohne .env hält lokale Topic-Werte aus den Assertions heraus.
  const dir = mkdtempSync(join(tmpdir(), 'verkehr-ntfy-topic-'));
  try {
    mkdirSync(join(dir, 'lib'));
    copyFileSync(join(repoRoot, 'lib/ntfy.php'), join(dir, 'lib/ntfy.php'));
    const code = "require 'lib/ntfy.php'; echo ntfyConfiguredTopic();";
    return execFileSync('php', ['-r', code], { cwd: dir, encoding: 'utf8', env });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('alert.php ist CLI-only und bindet alle Module', () => {
  assert.match(alertPhp, /PHP_SAPI !== 'cli'/);
  assert.match(alertPhp, /http_response_code\(403\)/);
  assert.match(alertPhp, /lib\/areas\.php/);
  assert.match(alertPhp, /lib\/state\.php/);
  assert.match(alertPhp, /lib\/delivery\.php/);
  assert.match(alertPhp, /deliverySend\(/);
  assert.match(alertPhp, /Waze-JSON-Proxy\/1\.3/);
});

test('alle Warnungen gehen an das konfigurierte gemeinsame Topic', () => {
  assert.match(alertPhp, /ntfyConfiguredTopic\(\)/);
  assert.match(alertPhp, /deliverySend\(\$topic, \$title, \$message, \$areaName\)/);
  assert.doesNotMatch(alertPhp, /topicSlugFromAreaName/);
  assert.doesNotMatch(alertPhp, /lib\/topics\.php/);
  assert.match(ntfyPhp, /function ntfyConfiguredTopic/);
});

test('NTFY_TOPIC hat Vorrang vor dem alten Fallback-Namen', () => {
  assert.equal(topicWithEnv({ NTFY_TOPIC: 'gemeinsam-test' }), 'gemeinsam-test');
  assert.equal(
    topicWithEnv({ NTFY_TOPIC: 'gemeinsam-test', NTFY_FALLBACK_TOPIC: 'altes-fallback' }),
    'gemeinsam-test'
  );
});

test('ohne NTFY_TOPIC bleibt NTFY_FALLBACK_TOPIC wirksam', () => {
  assert.equal(topicWithEnv({ NTFY_FALLBACK_TOPIC: 'altes-fallback' }), 'altes-fallback');
});

test('ohne Topic-Variable gilt der bisherige Default', () => {
  assert.equal(topicWithEnv({}), 'feuerwehr-oberndorf-verkehr');
});

test('Wetterwarnungen bleiben vom Push ausgeschlossen', () => {
  const code = `
    require 'lib/alert-assign.php';
    $notifications = ['alerts' => ['HAZARD', 'ACCIDENT']];
    $weather = ['type' => 'HAZARD', 'subtype' => 'HAZARD_WEATHER_FOG'];
    $ice = ['type' => 'HAZARD', 'subtype' => 'HAZARD_ON_ROAD_ICE'];
    $accident = ['type' => 'ACCIDENT', 'subtype' => ''];
    echo json_encode([
      alertShouldNotify($weather, 'alerts', $notifications),
      alertShouldNotify($ice, 'alerts', $notifications),
      alertShouldNotify($accident, 'alerts', $notifications),
    ]);
  `;
  const out = execFileSync('php', ['-r', code], { cwd: repoRoot, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(out), [false, false, true]);
});
