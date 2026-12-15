// Small DOM helpers. html`...` escapes every value unless it is itself html`...`
// (or raw()), so question text and user input can never inject markup.

class Raw {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

export const raw = (s) => new Raw(String(s));

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function renderValue(v) {
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(renderValue).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += renderValue(v) + strings[i + 1]; });
  return new Raw(out);
}

export function mount(el, content) {
  el.innerHTML = renderValue(content);
  applyMeters(el);
}

/** Meters carry data-pct; widths are set here because the CSP blocks inline style attributes. */
export function applyMeters(root) {
  root.querySelectorAll('[data-pct]').forEach((node) => {
    const pct = Math.max(0, Math.min(100, Number(node.dataset.pct) || 0));
    node.style.width = `${pct}%`;
  });
}

export function meter(pct, { thin = false, label = '' } = {}) {
  return html`<div class="meter${thin ? ' thin' : ''}" role="img" aria-label="${label || `${pct}%`}"><div class="meter-fill" data-pct="${pct}"></div></div>`;
}

export function paragraphs(text) {
  return String(text ?? '').split(/\n{2,}/).map((p) => html`<p>${p}</p>`);
}

export const LETTERS = 'ABCDEFGHIJ';

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A shuffle that never returns the original order (for lists of 2+). */
export function shuffleChanged(list) {
  if (list.length < 2) return [...list];
  let a;
  do { a = shuffle(list); } while (a.every((x, i) => x === list[i]));
  return a;
}

// One-shot messages shown at the top of the next page.
let flashMessage = null;
export function setFlash(text, kind = 'info') { flashMessage = { text, kind }; }
export function takeFlash() { const f = flashMessage; flashMessage = null; return f; }

export function formatDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) +
    ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
