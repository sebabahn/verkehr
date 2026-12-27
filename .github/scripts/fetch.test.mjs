import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchJson } from '../../js/fetch-helper.js';

// Helper to mock global.fetch
function mockFetch(response) {
  globalThis.fetch = async () => response;
}

test('fetchJson returns valid data on successful response', async () => {
  const dummyData = { alerts: [], jams: [] };
  mockFetch({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => dummyData
  });
  const data = await fetchJson('https://example.com');
  assert.deepEqual(data, dummyData);
});

test('fetchJson throws on non‑OK HTTP status', async () => {
  mockFetch({ ok: false, status: 500, statusText: 'Server Error' });
  await assert.rejects(
    fetchJson('https://example.com'),
    err => err.message === 'HTTP 500 – Server Error'
  );
});

test('fetchJson throws on invalid JSON', async () => {
  mockFetch({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => { throw new Error('bad json'); }
  });
  await assert.rejects(
    fetchJson('https://example.com'),
    err => err.message === 'Invalid JSON response'
  );
});

test('fetchJson throws on empty or malformed data structure', async () => {
  mockFetch({
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({}) // no alerts/jams
  });
  await assert.rejects(
    fetchJson('https://example.com'),
    err => err.message === 'Invalid response format'
  );
});