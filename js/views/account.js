import { html, mount, setFlash } from '../ui.js';
import { config } from '../config.js';
import { auth, signOut, deleteAccount, updatePassword, loadProfile, friendlyError } from '../auth.js';
import { clearLocal } from '../store.js';
import { formatPhone } from '../phone.js';
import { mocksLocked, myMockAccess, whatsappLink, clearLocalMockResults } from '../mocks.js';
import { myPractice, practiceNote } from '../practice-access.js';
import { wirePasswordToggles, MIN_PASSWORD } from './login.js';

export default async function account(main, ctx) {
  if (!auth.user) { location.hash = '#/login'; return; }
  if (!auth.profile) {
    try { await loadProfile(); } catch (e) { console.warn(e); }
    if (!ctx.alive) return;
  }
  const u = auth.user;
  const p = auth.profile ?? {};
  const google = u.provider === 'google';
  let access = 'all';
  if (mocksLocked()) {
    access = await myMockAccess().catch(() => null);
    if (!ctx.alive) return;
  }
  const practice = await myPractice();
  if (!ctx.alive) return;
  const practiceRow = practice.unlimited ? ''
    : html`<div><dt>Practice</dt><dd>${practiceNote(practice)} ${whatsappLink() ? html`<a href="${whatsappLink(u, p, 'practice')}" target="_blank" rel="noopener noreferrer">Ask on WhatsApp to unlock</a>` : html`<a href="#/help">How to unlock</a>`}</dd></div>`;
  const mockRow = !mocksLocked() || access === 'all' ? ''
    : access === null ? html`<div><dt>Mock tests</dt><dd><span class="muted">Couldn’t check right now</span></dd></div>`
      : access.size ? html`<div><dt>Mock tests</dt><dd>${access.size} unlocked · <a href="#/mock">Take a test</a></dd></div>`
        : html`<div><dt>Mock tests</dt><dd><span class="badge warn">Locked</span> ${whatsappLink() ? html`<a href="${whatsappLink()}" target="_blank" rel="noopener noreferrer">Ask on WhatsApp to unlock</a>` : html`<a href="#/help">How to unlock</a>`}</dd></div>`;

  mount(main, html`<div class="wrap narrow">
    <div class="card">
      <h1>My Profile</h1>
      <dl class="details">
        <div><dt>Name</dt><dd>${p.full_name || html`<span class="muted">Not added yet</span>`}</dd></div>
        <div><dt>Email</dt><dd>${u.email}</dd></div>
        <div><dt>Mobile</dt><dd>${p.phone ? formatPhone(p.phone) : html`<span class="muted">Not added yet</span>`}</dd></div>
        <div><dt>Signs in with</dt><dd>${google ? 'Google' : 'Email and password'}</dd></div>
        ${u.created_at ? html`<div><dt>Member since</dt><dd>${new Date(u.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</dd></div>` : ''}
        ${practiceRow}
        ${mockRow}
      </dl>
      <div class="q-actions">
        <a class="btn" href="#/profile">Edit name or number</a>
        <a class="btn" href="#/dashboard">My progress</a>
        ${auth.isAdmin ? html`<a class="btn" href="#/admin">Admin</a>` : ''}
        <button type="button" class="btn" data-act="signout">Sign out</button>
      </div>
    </div>

    <div class="card" ${google && !config.emailSignIn ? html`hidden` : ''}>
      <h2>${google ? 'Add a password (optional)' : 'Change password'}</h2>
      ${google ? html`<p class="small muted">You sign in with Google, so you don’t need one. A password also lets you sign in with your email.</p>` : ''}
      <form id="password-form" novalidate>
        <div class="field">
          <label for="password">New password</label>
          <div class="password-input">
            <input type="password" id="password" name="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required>
            <button type="button" class="reveal" data-reveal="password" aria-label="Show password" aria-pressed="false">Show</button>
          </div>
          <p class="hint">At least ${MIN_PASSWORD} characters.</p>
        </div>
        <button type="submit" class="btn">Save password</button>
      </form>
      <div id="password-status" aria-live="polite"></div>
    </div>

    <div class="card">
      <h2>Delete account</h2>
      <p class="small">This permanently deletes your account, your details and all your practice history. It can’t be undone.</p>
      <button type="button" class="btn danger" data-act="delete">Delete my account and data</button>
      <div id="account-status" aria-live="polite"></div>
    </div>
  </div>`);

  wirePasswordToggles(main);

  main.querySelector('[data-act="signout"]').addEventListener('click', async () => {
    await signOut();
    setFlash('You’ve signed out.', 'info');
    location.hash = '#/';
  });

  const pwForm = main.querySelector('#password-form');
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = main.querySelector('#password-status');
    const pw = pwForm.password.value;
    if (pw.length < MIN_PASSWORD) {
      mount(box, html`<div class="notice error" role="alert"><p>Please use at least ${MIN_PASSWORD} characters.</p></div>`);
      return;
    }
    const button = pwForm.querySelector('button');
    button.disabled = true;
    try {
      await updatePassword(pw);
      pwForm.reset();
      mount(box, html`<div class="notice ok" role="status"><p>Password saved.</p></div>`);
    } catch (err) {
      mount(box, html`<div class="notice error" role="alert"><p>${friendlyError(err)}</p></div>`);
    } finally {
      button.disabled = false;
    }
  });

  main.querySelector('[data-act="delete"]').addEventListener('click', async (e) => {
    if (!confirm('Delete your account and all your practice history permanently? This can’t be undone.')) return;
    e.target.disabled = true;
    try {
      await deleteAccount();
      clearLocal();
      clearLocalMockResults();
      setFlash('Your account and data have been deleted.', 'ok');
      location.hash = '#/';
    } catch (err) {
      e.target.disabled = false;
      mount(main.querySelector('#account-status'), html`<div class="notice error"><p>Couldn’t delete your account: ${friendlyError(err)}</p></div>`);
    }
  });
}
