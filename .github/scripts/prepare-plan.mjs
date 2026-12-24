import { createHash } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { githubRequest } from './request.mjs';

const PLAN_MARKER = '<!-- copilot-issue-plan:v1 -->';

export async function preparePlan({ env, request, token }) {
  const { GITHUB_REPOSITORY: repo, ISSUE_NUMBER: issueNumber, PLAN_COMMENT_ID: commentId } = env;
  if (!token || !/^[^/]+\/[^/]+$/.test(repo ?? '') ||
      !/^[1-9]\d*$/.test(issueNumber ?? '') || !/^[1-9]\d*$/.test(commentId ?? '')) {
    throw new Error('Ungültige Issue- oder Kommentar-ID oder fehlendes Token.');
  }
  const base = `/repos/${repo}`;
  const issue = await request(`${base}/issues/${issueNumber}`, token);
  if (issue.pull_request || issue.state !== 'open') {
    throw new Error('Das angegebene Issue ist kein offenes Issue.');
  }
  if (issue.assignees?.some(user => ['copilot-swe-agent', 'copilot-swe-agent[bot]'].includes(user.login))) {
    throw new Error('Copilot ist diesem Issue bereits zugewiesen.');
  }

  const plan = await request(`${base}/issues/comments/${commentId}`, token);
  const metadataText = plan.body?.match(/<!-- gh-aw-execution:\s*(\{[^\n]*\})\s*-->/)?.[1];
  let metadata;
  try {
    metadata = JSON.parse(metadataText);
  } catch {
    throw new Error('Der Plan besitzt keine gültigen Workflow-Herkunftsdaten.');
  }
  const url = `https://github.com/${repo}/issues/${issueNumber}#issuecomment-${commentId}`;
  if (plan.user?.login !== 'github-actions[bot]' || !plan.body?.includes(PLAN_MARKER) ||
      plan.issue_url !== `https://api.github.com${base}/issues/${issueNumber}` ||
      plan.html_url !== url || metadata.version !== 1 || metadata.repository !== repo ||
      metadata.aw_workflow_id !== 'issue-plan') {
    throw new Error('Der angegebene Kommentar ist kein Plan dieses Workflows für das Issue.');
  }
  const hash = createHash('sha256')
    .update(JSON.stringify([issue.title, issue.body, plan.id, plan.body, plan.updated_at]))
    .digest('hex');
  return { hash, url };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { hash, url } = await preparePlan({ env: process.env, request: githubRequest, token: process.env.GH_TOKEN });
    await appendFile(process.env.GITHUB_OUTPUT, `plan_hash=${hash}\n`);
    await appendFile(process.env.GITHUB_STEP_SUMMARY,
      `## Menschliche Prüfung erforderlich\n\nIssue und Plan vor Freigabe prüfen: ${url}\n`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
