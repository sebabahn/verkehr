import test from 'node:test';
import assert from 'node:assert/strict';
import { assignCopilot } from './assign-copilot.mjs';
import { preparePlan } from './prepare-plan.mjs';

const repo = 'example/project';
const env = {
  GITHUB_REPOSITORY: repo,
  GITHUB_RUN_ID: '88',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_REF: 'refs/heads/main',
  ISSUE_NUMBER: '42',
  PLAN_COMMENT_ID: '99',
  COPILOT_ASSIGNMENT_TOKEN: 'test-token',
};

function fixture() {
  const issue = { state: 'open', assignees: [], title: 'Problem', body: 'Beschreibung' };
  const plan = {
    id: 99,
    user: { login: 'github-actions[bot]' },
    issue_url: `https://api.github.com/repos/${repo}/issues/42`,
    html_url: `https://github.com/${repo}/issues/42#issuecomment-99`,
    updated_at: '2026-01-01T00:00:00Z',
    body: '<!-- copilot-issue-plan:v1 -->\nPlan\n' +
      `<!-- gh-aw-execution: ${JSON.stringify({ version: 1, repository: repo, aw_workflow_id: 'issue-plan' })} -->`,
  };
  const environment = { id: 12, protection_rules: [{ type: 'required_reviewers', reviewers: [{ id: 1 }] }] };
  const approvals = [{ state: 'approved', environments: [{ id: 12, name: 'copilot-implementation' }] }];
  const state = { issue, plan, environment, approvals, calls: [], assignment: true };
  const request = async (path, token, options = {}) => {
    state.calls.push({ path, token, options });
    if (path.endsWith('/environments/copilot-implementation')) return state.environment;
    if (path.endsWith('/actions/runs/88/approvals')) return state.approvals;
    if (path.endsWith('/issues/42')) return state.issue;
    if (path.endsWith('/issues/comments/99')) return state.plan;
    if (path.endsWith('/issues/42/assignees')) {
      return { assignees: state.assignment ? [{ login: 'copilot-swe-agent[bot]' }] : [] };
    }
    throw new Error(`Unexpected request: ${path}`);
  };
  return { state, request };
}

async function setup() {
  const { state, request } = fixture();
  const { hash } = await preparePlan({ env, request, token: 'test-token' });
  state.calls.length = 0;
  return { state, request, runEnv: { ...env, EXPECTED_PLAN_HASH: hash } };
}

test('weist nach Prüfung von Plan und Freigabe mit Zielbranch dev zu', async () => {
  const { state, request, runEnv } = await setup();
  assert.match(await assignCopilot({ env: runEnv, request }), /Zielbranch dev/);
  const post = state.calls.find(call => call.options.method === 'POST');
  assert.equal(post.options.body.agent_assignment.base_branch, 'dev');
  assert.equal(post.options.body.agent_assignment.target_repo, repo);
  assert.match(post.options.body.agent_assignment.custom_instructions, /issuecomment-99/);
});

for (const [name, change, message] of [
  ['fehlender Pflichtfreigabe', state => { state.environment.protection_rules = []; }, /Pflichtfreigabe/],
  ['fehlender Environment-ID', state => { delete state.environment.id; }, /Pflichtfreigabe/],
  ['fehlender Lauf-Freigabe', state => { state.approvals = []; }, /Environment-Freigabe/],
  ['abgelehnter Freigabe', state => { state.approvals[0].state = 'rejected'; }, /Environment-Freigabe/],
  ['falschem Environment', state => { state.approvals[0].environments[0].id = 13; }, /Environment-Freigabe/],
  ['geändertem Issue', state => { state.issue.body = 'geändert'; }, /seit Beginn/],
  ['geändertem Plan', state => { state.plan.body += ' geändert'; }, /seit Beginn/],
  ['geschlossenem Issue', state => { state.issue.state = 'closed'; }, /offenes Issue/],
  ['bereits zugewiesenem Copilot', state => { state.issue.assignees = [{ login: 'copilot-swe-agent' }]; }, /bereits zugewiesen/],
  ['fremdem Kommentar', state => { state.plan.user.login = 'someone'; }, /kein Plan/],
  ['falschem Issue', state => { state.plan.issue_url = `https://api.github.com/repos/${repo}/issues/43`; }, /kein Plan/],
  ['gefälschter Herkunft', state => { state.plan.body = '<!-- copilot-issue-plan:v1 -->'; }, /Herkunftsdaten/],
  ['falschem Workflow', state => { state.plan.body = state.plan.body.replace('issue-plan"', 'other-workflow"'); }, /kein Plan/],
]) {
  test(`verweigert Zuweisung bei ${name}`, async () => {
    const { state, request, runEnv } = await setup();
    change(state);
    await assert.rejects(assignCopilot({ env: runEnv, request }), message);
    assert.equal(state.calls.some(call => call.options.method === 'POST'), false);
  });
}

test('verweigert Wiederholungsversuche und unzulässige Eingaben vor API-Aufrufen', async () => {
  const { state, request, runEnv } = await setup();
  for (const change of [
    { GITHUB_RUN_ATTEMPT: '2' },
    { GITHUB_REF: 'refs/heads/dev' },
    { ISSUE_NUMBER: '42;echo unsafe' },
    { COPILOT_ASSIGNMENT_TOKEN: '' },
  ]) {
    await assert.rejects(assignCopilot({ env: { ...runEnv, ...change }, request }), /Ungültige Eingaben/);
  }
  assert.equal(state.calls.length, 0);
});

test('meldet eine von der API nicht bestätigte Zuweisung als Fehler', async () => {
  const { state, request, runEnv } = await setup();
  state.assignment = false;
  await assert.rejects(assignCopilot({ env: runEnv, request }), /nicht bestätigt/);
});

test('meldet API-Fehler ohne Erfolgsmeldung', async () => {
  const { runEnv } = await setup();
  await assert.rejects(assignCopilot({
    env: runEnv,
    request: async () => { throw new Error('GitHub-API 403'); },
  }), /GitHub-API 403/);
});
