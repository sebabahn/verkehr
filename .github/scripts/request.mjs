export async function githubRequest(path, token, options = {}) {
  const url = new URL(path, 'https://api.github.com');
  if (url.origin !== 'https://api.github.com') throw new Error('Ungültige GitHub-API-Adresse.');
  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`GitHub-API ${response.status} bei ${url.pathname}.`);
  return response.json();
}
