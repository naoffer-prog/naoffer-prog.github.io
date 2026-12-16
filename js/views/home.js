import { html, mount, meter } from '../ui.js';
import { aiOn } from '../ai.js';
import { SECTIONS, TYPES, COMING_SOON, SKILLS, SKILL_NAMES } from '../types.js';
import { loadCounts } from '../content.js';
import { getAttempts, summarize } from '../store.js';
import { practiceLimit } from '../practice-access.js';
import { skillEstimates } from '../scoring.js';
import { auth } from '../auth.js';
import { accountsEnabled, config } from '../config.js';
import { mocksComingSoon } from '../mocks.js';

const ICONS = {
  'speaking-writing': html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`,
  reading: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15a2 2 0 0 0-2-2H3zM21 5a2 2 0 0 0-2-2h-5a2 2 0 0 0-2 2v15a2 2 0 0 1 2-2h7z"/></svg>`,
  listening: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/></svg>`,
};

const EXAMPLE = { speaking: 68, writing: 72, reading: 75, listening: 70 };

export default async function home(main, ctx) {
  const [attempts, counts] = await Promise.all([getAttempts().catch(() => []), loadCounts()]);
  if (!ctx.alive) return;
  const { byType } = summarize(attempts);
  const totalQuestions = Object.values(counts).reduce((a, b) => a + b, 0);
  const est = skillEstimates(attempts, TYPES);
  const soon = COMING_SOON.filter((c) => !(aiOn() && c.live));
  const mine = SKILLS.some((s) => est[s].estimate !== null);
  const signUpFirst = accountsEnabled && config.requireSignIn && !auth.user;
  const signUpWith = !config.googleSignIn ? 'your email' : config.emailSignIn ? 'Google or email' : 'Google';
  const first = auth.profile?.full_name?.split(/\s+/)[0];

  const card = (t) => {
    const total = counts[t.id] ?? 0;
    const done = Math.min(byType.get(t.id)?.items.size ?? 0, total);
    const pct = total ? Math.round((done / total) * 100) : 0;
    const instant = t.kind === 'objective';
    return html`
      <a class="type-card sec-${t.section}" href="#/practice/${t.id}">
        <span class="tc-title">${t.name}${t.isNew ? html` <span class="badge new">New</span>` : ''}</span>
        <span class="tc-meta">
          <span class="tag ${instant ? 'instant' : ''}">${instant ? 'Instant score' : t.kind === 'speaking' ? 'Speaking · estimate' : 'Writing · estimate'}</span>
          <span>${done ? `${done}/${total} done` : `${total} questions`}</span>
        </span>
        ${meter(pct, { thin: true, label: `${done} of ${total} done` })}
      </a>`;
  };

  const panelSkills = SKILLS.map((s) => {
    const v = mine ? est[s].estimate : EXAMPLE[s];
    const pct = v ? Math.round(((v - 10) / 80) * 100) : 0;
    return html`<div class="hero-skill"><span>${SKILL_NAMES[s]}</span>${meter(pct, { label: `${SKILL_NAMES[s]} ${v ?? 'not yet'} out of 90` })}<span class="val">${v ?? '—'}</span></div>`;
  });
  const overall = mine ? est.overall.estimate : Math.round(Object.values(EXAMPLE).reduce((a, b) => a + b, 0) / 4);

  mount(main, html`
    <div class="wrap">
      <section class="hero">
        <div>
          <p class="eyebrow">${first ? `Welcome back, ${first}` : 'Free PTE Academic practice'}</p>
          <h1>Practise every PTE question type. <span class="accent">Free.</span></h1>
          <p>All 22 question types in the current test format, with instant scoring for reading and listening, ${mocksComingSoon() ? 'and practice estimates for speaking and writing. Full mock tests are coming soon.' : 'practice estimates for speaking and writing, and full mock tests.'}</p>
          <div class="hero-actions">
            ${signUpFirst
              ? html`<a class="btn primary" href="#/signup">Create free account</a><a class="btn" href="#/login">Sign in</a>`
              : html`<a class="btn primary" href="#/practice/${TYPES[0].id}">Start practising</a>${mocksComingSoon() ? '' : html`<a class="btn" href="#/mock">Take a mock test</a>`}`}
          </div>
          <p class="hero-note">${signUpFirst ? `Sign up with ${signUpWith} in under a minute. ${practiceLimit() ? `Try any ${practiceLimit()} questions straight away, then message us on WhatsApp to unlock the rest for free.` : 'No card needed.'}`
            : auth.user ? 'Your progress saves to your account.'
            : accountsEnabled ? 'No account needed to start. Sign up to keep your progress on any device.'
            : 'No account needed. Your progress is saved in this browser.'}</p>
        </div>
        <aside class="hero-panel" aria-label="${mine ? 'Your practice estimate' : 'Example skill report'}">
          <h2>${mine ? 'Your practice estimate' : 'Example: your skill report'}</h2>
          <div class="hero-skills">${panelSkills}</div>
          <div class="overall"><span class="muted small">${mine ? 'Overall (10–90)' : 'Example overall (10–90)'}</span><strong>${overall ?? '—'}</strong></div>
        </aside>
      </section>

      <div class="stat-strip" role="list" aria-label="At a glance">
        <div role="listitem"><strong>22</strong><span>question types</span></div>
        <div role="listitem"><strong>${totalQuestions}</strong><span>practice questions</span></div>
        <div role="listitem"><strong>10–90</strong><span>skill estimates</span></div>
        <div role="listitem"><strong>Free</strong><span>for every student</span></div>
      </div>

      <section class="how" aria-label="How it works">
        <div class="how-step"><span class="how-num">1</span><div><strong>Pick a question type</strong><p class="small muted">Each one has tips, timings and the scoring rules.</p></div></div>
        <div class="how-step"><span class="how-num">2</span><div><strong>Answer under real timings</strong><p class="small muted">Turn on test conditions for one-play audio and auto-stop recording.</p></div></div>
        <div class="how-step"><span class="how-num">3</span><div><strong>See exactly what to fix</strong><p class="small muted">Get a score, a breakdown and a sample answer, then track your progress.</p></div></div>
      </section>

      ${SECTIONS.map((s) => html`
        <section class="section sec-${s.id}" aria-labelledby="sec-${s.id}">
          <div class="section-head">
            <h2 id="sec-${s.id}"><span class="sec-icon">${ICONS[s.id]}</span>${s.name}</h2>
            <span class="muted small">Real test: ${s.time}</span>
          </div>
          <div class="type-grid">${TYPES.filter((t) => t.section === s.id).map(card)}</div>
        </section>`)}

      ${soon.length ? html`<section class="section" aria-labelledby="sec-soon">
        <div class="section-head"><h2 id="sec-soon">Coming next</h2></div>
        <div class="type-grid">${soon.map((c) => html`
          <div class="type-card soon"><span class="tc-title">${c.name}</span><span class="small">${c.note}</span></div>`)}
        </div>
      </section>` : ''}
    </div>
  `);
}
