// Loads question files from site/content/<type>.json (cached per page load).

import { TYPES } from './types.js';

const cache = new Map();

export function loadItems(typeId) {
  if (!cache.has(typeId)) {
    const p = fetch(`content/${typeId}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Could not load questions (${res.status})`);
        return res.json();
      })
      .then((data) => data.items ?? []);
    p.catch(() => cache.delete(typeId));
    cache.set(typeId, p);
  }
  return cache.get(typeId);
}

let counts = null;

/**
 * { typeId: number of questions } for every type, from content/counts.json
 * (written by dev/update_counts.py), so a page that only needs the numbers
 * doesn't download every question.
 */
export function loadCounts() {
  counts ??= fetch('content/counts.json')
    .then((res) => {
      if (!res.ok) throw new Error(`Could not load the question counts (${res.status})`);
      return res.json();
    })
    .catch(async () => {
      counts = null;
      const pairs = await Promise.all(TYPES.map(async (t) => [t.id, (await loadItems(t.id).catch(() => [])).length]));
      return Object.fromEntries(pairs);
    });
  return counts;
}
