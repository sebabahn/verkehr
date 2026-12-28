export async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} – ${res.statusText}`);
  }
  let data;
  try {
    data = await res.json();
  } catch (e) {
    throw new Error('Invalid JSON response');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid response format');
  }
  // Expect at least one of the expected top‑level arrays
  if (!Array.isArray(data.alerts) && !Array.isArray(data.jams)) {
    throw new Error('Invalid response format');
  }
  return data;
}
