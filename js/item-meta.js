// Per-question extras for the question lists: titles, difficulty and bookmarks.

const BOOKMARKS_KEY = 'op.bookmarks.v1';

/** Titles never reveal what a listening question says. */
export function itemTitle(item, index) {
  return item.title || `Question ${index + 1}`;
}

function size(item) {
  const main = item.text || item.passage || item.audioText || item.sentence || item.prompt || item.situation
    || JSON.stringify(item.dialogue || item.paragraphs || item.chart || item.options || '');
  return String(main).length;
}

/**
 * Difficulty for each question in a type: the item's own "difficulty" field
 * if it has one, otherwise by length (shortest third Easy, longest third Hard).
 * Returns Map(id -> 'Easy' | 'Medium' | 'Hard').
 */
export function difficulties(items) {
  const order = items.map((it) => ({ id: it.id, n: size(it) })).sort((a, b) => a.n - b.n);
  const out = new Map();
  order.forEach((x, i) => {
    out.set(x.id, i < order.length / 3 ? 'Easy' : i < (2 * order.length) / 3 ? 'Medium' : 'Hard');
  });
  for (const it of items) {
    const d = String(it.difficulty ?? '').toLowerCase();
    if (['easy', 'medium', 'hard'].includes(d)) out.set(it.id, d[0].toUpperCase() + d.slice(1));
  }
  return out;
}

export function bookmarks() {
  try { return new Set(JSON.parse(localStorage.getItem(BOOKMARKS_KEY)) || []); } catch { return new Set(); }
}

/** Adds or removes a bookmark. Returns true when the question is now bookmarked. */
export function toggleBookmark(id) {
  const set = bookmarks();
  const on = !set.has(id);
  if (on) set.add(id); else set.delete(id);
  try { localStorage.setItem(BOOKMARKS_KEY, JSON.stringify([...set])); } catch { /* storage full */ }
  return on;
}

export const bookmarkIcon = (on) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="bm-icon"><path fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M6 3h12v18l-6-4-6 4z"/></svg>`;
