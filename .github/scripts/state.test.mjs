import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

async function withStateDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'verkehr-state-'));
  const statePath = join(dir, 'alert_seen_ids.json');
  try {
    await run({ dir, statePath });
  } finally {
    await chmod(dir, 0o770).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  }
}

function phpState(code, statePath) {
  return execFileSync('php', ['-r', `require 'lib/state.php'; ${code}`], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, VERKEHR_STATE_PATH: statePath }
  });
}

function phpStateAsync(code, statePath) {
  return new Promise((resolve, reject) => {
    const child = spawn('php', ['-r', `require 'lib/state.php'; ${code}`], {
      cwd: repoRoot,
      env: { ...process.env, VERKEHR_STATE_PATH: statePath }
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => {
      stdout += chunk;
    });
    child.stderr.on('data', chunk => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', status => {
      if (status !== 0) {
        reject(new Error(stderr || `php exited ${status}`));
        return;
      }
      resolve(stdout);
    });
  });
}

test('stateSave und stateTryClaim sehen denselben Stand', async () => {
  await withStateDir(async ({ statePath }) => {
    assert.equal(phpState('echo stateSave(["a","b"]) ? "1" : "0";', statePath), '1');
    assert.deepEqual(JSON.parse(phpState('echo json_encode(stateLoad());', statePath)), ['a', 'b']);
    assert.equal(phpState('echo stateTryClaim("a") ? "1" : "0";', statePath), '0');
    assert.equal(phpState('echo stateTryClaim("c") ? "1" : "0";', statePath), '1');
    assert.deepEqual(JSON.parse(phpState('echo json_encode(stateLoad());', statePath)), ['a', 'b', 'c']);
    assert.equal(phpState('echo stateSave(["only"]) ? "1" : "0";', statePath), '1');
    assert.equal(phpState('echo stateTryClaim("c") ? "1" : "0";', statePath), '1');
    assert.deepEqual(JSON.parse(phpState('echo json_encode(stateLoad());', statePath)), ['only', 'c']);
  });
});

test('parallele Claims derselben ID gelingen nur einmal', async () => {
  await withStateDir(async ({ statePath }) => {
    const results = await Promise.all([
      phpStateAsync('echo stateTryClaim("shared") ? "1" : "0";', statePath),
      phpStateAsync('echo stateTryClaim("shared") ? "1" : "0";', statePath),
      phpStateAsync('echo stateTryClaim("shared") ? "1" : "0";', statePath)
    ]);
    assert.equal(results.filter(value => value === '1').length, 1);
    assert.deepEqual(JSON.parse(phpState('echo json_encode(stateLoad());', statePath)), ['shared']);
  });
});

test('fehlgeschlagenes Schreiben lässt den alten Inhalt erhalten', async () => {
  await withStateDir(async ({ dir, statePath }) => {
    assert.equal(phpState('echo stateSave(["keep-me"]) ? "1" : "0";', statePath), '1');
    const before = await readFile(statePath, 'utf8');
    await chmod(dir, 0o555);
    assert.equal(phpState('echo stateSave(["replaced"]) ? "1" : "0";', statePath), '0');
    assert.equal(phpState('echo stateTryClaim("new-id") ? "1" : "0";', statePath), '0');
    await chmod(dir, 0o770);
    assert.equal(await readFile(statePath, 'utf8'), before);
    assert.deepEqual(JSON.parse(phpState('echo json_encode(stateLoad());', statePath)), ['keep-me']);
  });
});

test('stateSave ersetzt die Liste unter der Sperre ohne Claim-Verlust bei sequentiellem Ablauf', async () => {
  await withStateDir(async ({ statePath }) => {
    assert.equal(phpState('echo stateTryClaim("claimed") ? "1" : "0";', statePath), '1');
    assert.equal(phpState('echo stateSave(["claimed","extra"]) ? "1" : "0";', statePath), '1');
    assert.equal(phpState('echo stateTryClaim("claimed") ? "1" : "0";', statePath), '0');
    await writeFile(statePath, '["claimed","extra"]');
    assert.deepEqual(JSON.parse(phpState('echo json_encode(stateLoad());', statePath)), ['claimed', 'extra']);
  });
});
