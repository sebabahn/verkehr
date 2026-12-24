import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workflows = new URL('../workflows/', import.meta.url);

test('label preparation does not assign Copilot or announce an assignment', async () => {
  const workflow = await readFile(new URL('auto-assign-copilot.yml', workflows), 'utf8');

  assert.match(workflow, /github\.event\.label\.name == 'ready-for-agent'/);
  assert.match(workflow, /permissions: \{\}/);
  assert.match(workflow, /Copilot-Umsetzung freigeben/);
  assert.doesNotMatch(workflow, /addAssignees|createComment|COPILOT_ASSIGNMENT_TOKEN/);
});

test('planner source and activation contain the issue-only guard', async () => {
  const source = await readFile(new URL('issue-plan.md', workflows), 'utf8');
  const compiled = await readFile(new URL('issue-plan.lock.yml', workflows), 'utf8');
  const condition = "github.event_name != 'issue_comment' || !github.event.issue.pull_request";

  assert.ok(source.includes(`if: ${condition}`));
  assert.ok(compiled.includes(`  activation:\n    name: activation\n    if: ${condition}\n`));
  assert.match(source, /Plan-Kommentar-ID/);
  assert.doesNotMatch(source, /Coding Agent automatisch zugewiesen/);
});
