// Name and mobile number. Routes: #/welcome (required step after signing up,
// for example after Google) and #/profile (editing later).

import { html, mount, setFlash } from '../ui.js';
import { auth, saveProfile, profileIncomplete, loadProfile, signOut, friendlyError } from '../auth.js';
import { phoneField, readPhone } from '../phone.js';
import { takeNext } from '../signin.js';
import { mocksLocked } from '../mocks.js';
import { practiceLimit } from '../practice-access.js';

export default async function profile(main, ctx, mode = 'profile') {
  if (!auth.user) { location.hash = '#/login'; return; }
  if (!auth.profile) {
    try { await loadProfile(); } catch (e) { console.warn(e); }
    if (!ctx.alive) return;
  }
  const welcome = mode === 'welcome' || profileIncomplete();
  const p = auth.profile ?? {};
  const name = p.full_name || auth.user.name || '';

  mount(main, html`<div class="wrap narrow">
    <div class="card auth-card">
      ${welcome ? html`<p class="eyebrow">One last step</p><h1>Your name and mobile number</h1>
        <p class="muted">We ask every student for these, so we know who you are and can contact you about your account.</p>`
        : html`<h1>Your details</h1>`}
      <form id="profile-form" novalidate>
        <div class="field">
          <label for="fullName">Full name</label>
          <input id="fullName" name="fullName" autocomplete="name" required maxlength="100" value="${name}">
        </div>
        ${phoneField({ value: p.phone ?? '', hint: 'We never share it.' })}
        <button type="submit" class="btn primary wide">${welcome ? 'Save and start practising' : 'Save changes'}</button>
      </form>
      <div id="profile-status" aria-live="polite"></div>
      ${welcome ? html`<p class="small muted">Signed in as ${auth.user.email}. Not you? <button type="button" class="btn link inline" data-act="signout">Sign out</button></p>`
        : html`<p class="small"><a href="#/account">Back to your account</a></p>`}
    </div>
  </div>`);

  const form = main.querySelector('#profile-form');
  const status = main.querySelector('#profile-status');
  const say = (kind, text) => mount(status, html`<div class="notice ${kind}" role="${kind === 'error' ? 'alert' : 'status'}"><p>${text}</p></div>`);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = form.fullName.value.trim().replace(/\s+/g, ' ');
    if (!fullName) { say('error', 'Please enter your full name.'); form.fullName.focus(); return; }
    const ph = readPhone(form);
    if (ph.error) { say('error', ph.error); form.phone.focus(); return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await saveProfile({ full_name: fullName, phone: ph.phone });
      setFlash(welcome ? `Thanks, ${fullName.split(' ')[0]}. You’re all set.` : 'Your details are saved.', 'ok');
      // New students see how to unlock mock tests next; that page then carries on
      // to where they were going.
      if (!welcome) location.hash = '#/account';
      else location.hash = (mocksLocked() || practiceLimit()) && !auth.isAdmin ? '#/access' : `#${takeNext() ?? '/dashboard'}`;
    } catch (err) {
      say('error', friendlyError(err));
    } finally {
      button.disabled = false;
    }
  });

  main.querySelector('[data-act="signout"]')?.addEventListener('click', async () => {
    await signOut();
    setFlash('You’ve signed out.', 'info');
    location.hash = '#/';
  });
}
