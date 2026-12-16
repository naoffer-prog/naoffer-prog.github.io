// Shown right after signing up: what's open now, and how to unlock the rest by
// sending the sign-up mail ID to the site team on WhatsApp. Route: #/access

import { html, mount } from '../ui.js';
import { auth } from '../auth.js';
import { takeNext } from '../signin.js';
import { mocksLocked, myMockAccess, whatsappButton, unlockSteps } from '../mocks.js';
import { myPractice, practiceButtonLabel } from '../practice-access.js';

export default async function access(main, ctx) {
  const next = takeNext() ?? '/practice';
  const [mocks, practice] = await Promise.all([myMockAccess().catch(() => new Set()), myPractice()]);
  if (!ctx.alive) return;
  const needMocks = mocksLocked() && mocks !== 'all' && !mocks.size;
  const needPractice = !practice.unlimited;
  if (!needMocks && !needPractice) { location.replace(`#${next}`); return; }

  const first = (auth.profile?.full_name || auth.user?.name || '').split(/\s+/)[0];
  mount(main, html`<div class="wrap narrow">
    <div class="card auth-card access-card">
      <p class="eyebrow">You’re in${first ? `, ${first}` : ''}!</p>
      <h1>${needPractice ? 'One more step to unlock everything' : 'One more step for mock tests'}</h1>
      <p>${needPractice
        ? `You can do any ${practice.limit} practice questions now. Our team unlocks the rest${needMocks ? ', and your mock tests,' : ''} for free for each student.`
        : 'All practice questions and templates are open to you now. Mock tests are unlocked by our team for each student.'}</p>
      ${unlockSteps(needPractice ? (needMocks ? 'start' : 'practice') : 'unlock')}
      <div class="stack">
        ${needPractice ? whatsappButton(practiceButtonLabel(), 'wide long', needMocks ? 'start' : 'practice') : whatsappButton('Message us on WhatsApp', 'wide')}
        <a class="btn wide" href="#${next}">${needPractice ? `Start with ${practice.limit} free questions` : 'Start practising now'}</a>
      </div>
      <p class="small muted">You can do this later from the ${needPractice ? 'Practice Material' : 'Mock Tests'} page.</p>
    </div>
  </div>`);
}
