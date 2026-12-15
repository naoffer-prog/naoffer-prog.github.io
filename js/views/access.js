// Shown right after signing up: practice is open, and mock tests are unlocked
// after the student messages the site team on WhatsApp. Route: #/access

import { html, mount } from '../ui.js';
import { auth } from '../auth.js';
import { takeNext } from '../signin.js';
import { mocksLocked, myMockAccess, whatsappButton, unlockSteps } from '../mocks.js';

export default async function access(main, ctx) {
  const next = takeNext() ?? '/practice';
  let unlocked = 0;
  if (mocksLocked()) {
    const a = await myMockAccess().catch(() => new Set());
    if (!ctx.alive) return;
    unlocked = a === 'all' ? Infinity : a.size;
  }
  if (!mocksLocked() || unlocked) { location.replace(`#${next}`); return; }

  const first = (auth.profile?.full_name || auth.user?.name || '').split(/\s+/)[0];
  mount(main, html`<div class="wrap narrow">
    <div class="card auth-card access-card">
      <p class="eyebrow">You’re in${first ? `, ${first}` : ''}!</p>
      <h1>One more step for mock tests</h1>
      <p>All practice questions and templates are open to you now. Mock tests are unlocked by our team for each student.</p>
      ${unlockSteps()}
      <div class="stack">
        ${whatsappButton('Message us on WhatsApp', 'wide')}
        <a class="btn wide" href="#${next}">Start practising now</a>
      </div>
      <p class="small muted">You can do this later from the Mock Tests page.</p>
    </div>
  </div>`);
}
