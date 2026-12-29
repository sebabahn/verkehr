import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

const alertPhp = await readFile(new URL('../../alert.php', import.meta.url), 'utf8');

test('alert.php ist CLI-only und bindet alle Module', () => {
  assert.match(alertPhp, /PHP_SAPI !== 'cli'/);
  assert.match(alertPhp, /http_response_code\(403\)/);
  assert.match(alertPhp, /lib\/areas\.php/);
  assert.match(alertPhp, /lib\/state\.php/);
  assert.match(alertPhp, /lib\/delivery\.php/);
  assert.match(alertPhp, /deliverySend\(/);
  assert.match(alertPhp, /Waze-JSON-Proxy\/1\.3/);
});

test('topic-Slug-Beispiele sind deterministisch', () => {
  const code = "require 'lib/topics.php'; echo json_encode([topicSlugFromAreaName('St2312 Oberndorf'), topicSlugFromAreaName('A3 (Wü) Kohlsberg Süd -> AS Altfeld')]);";
  const out = execFileSync('php', ['-r', code], { cwd: repoRoot, encoding: 'utf8' });
  const slugs = JSON.parse(out);
  assert.equal(slugs[0], 'verkehr-st2312-oberndorf');
  assert.match(slugs[1], /^verkehr-a3-/);
});