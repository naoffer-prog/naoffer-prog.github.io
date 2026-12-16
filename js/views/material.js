// Practice Material: every question type, grouped into four zones. Route: #/practice

import { html, mount, meter } from '../ui.js';
import { TYPES, ZONES, zoneOf } from '../types.js';
import { loadCounts } from '../content.js';
import { getAttempts, summarize } from '../store.js';
import { myPractice, practiceNote, practiceLockCard } from '../practice-access.js';

const stroke = (body) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ZONE_ICONS = {
  speaking: stroke(html`<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>`),
  writing: stroke(html`<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>`),
  reading: stroke(html`<path d="M3 5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15a2 2 0 0 0-2-2H3zM21 5a2 2 0 0 0-2-2h-5a2 2 0 0 0-2 2v15a2 2 0 0 1 2-2h7z"/>`),
  listening: stroke(html`<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>`),
};

export default async function material(main, ctx) {
  const [attempts, counts, access] = await Promise.all([getAttempts().catch(() => []), loadCounts(), myPractice()]);
  const lockCard = access.reached ? await practiceLockCard(access) : '';
  if (!ctx.alive) return;
  const { byType } = summarize(attempts);

  const card = (t) => {
    const total = counts[t.id] ?? 0;
    const done = Math.min(byType.get(t.id)?.items.size ?? 0, total);
    const pct = total ? Math.round((done / total) * 100) : 0;
    return html`<a class="type-card sec-${t.section}" href="#/practice/${t.id}">
      <span class="tc-title">${t.name}${t.isNew ? html` <span class="badge new">New</span>` : ''}</span>
      <span class="tc-meta"><span class="tag ${t.kind === 'objective' ? 'instant' : ''}">${t.kind === 'objective' ? 'Instant score' : 'Score estimate'}</span><span>${done}/${total} practised</span></span>
      ${meter(pct, { thin: true, label: `${done} of ${total} practised` })}
    </a>`;
  };

  mount(main, html`<div class="wrap">
    <h1>Practice Material</h1>
    <p class="instructions">Choose a question type. Each one has the real-test timings, tips, the scoring rules and model answers.</p>
    ${lockCard || (access.unlimited ? '' : html`<p class="free-line">${practiceNote(access)} <span class="small muted">Try any ${access.limit} questions, of any type. After that, message us on WhatsApp and we’ll unlock the rest for free.</span></p>`)}
    ${ZONES.map((z) => {
      const types = TYPES.filter((t) => zoneOf(t) === z.id);
      const total = types.reduce((s, t) => s + (counts[t.id] ?? 0), 0);
      const done = types.reduce((s, t) => s + Math.min(byType.get(t.id)?.items.size ?? 0, counts[t.id] ?? 0), 0);
      return html`<section class="section zone sec-${types[0]?.section}" aria-labelledby="zone-${z.id}">
        <div class="section-head">
          <h2 id="zone-${z.id}"><span class="sec-icon">${ZONE_ICONS[z.id]}</span>${z.name} Zone</h2>
          <span class="muted small">${done}/${total} questions practised</span>
        </div>
        <div class="type-grid">${types.map(card)}</div>
      </section>`;
    })}
  </div>`);
}
