// Choose a new password, after a reset email link or a texted code. Route: #/reset

import { html, mount, setFlash } from '../ui.js';
import { auth, updatePassword, friendlyError, profileIncomplete } from '../auth.js';
import { wirePasswordToggles, MIN_PASSWORD } from './login.js';

export default async function reset(main) {
  if (!auth.user) {
    mount(main, html`<div class="wrap narrow card">
      <h1>This reset link has expired</h1>
      <p>Reset links and codes only work once and for a short time. Please ask for a new one.</p>
      <a class="btn primary" href="#/forgot">Reset my password</a>
    </div>`);
    return;
  }

  mount(main, html`<div class="wrap narrow">
    <div class="card auth-card">
      <h1>Choose a new password</h1>
      <p class="muted">For ${auth.user.email}</p>
      <form id="reset-form" novalidate>
        <div class="field">
          <label for="password">New password</label>
          <div class="password-input">
            <input type="password" id="password" name="password" autocomplete="new-password" required minlength="${MIN_PASSWORD}">
            <button type="button" class="reveal" data-reveal="password" aria-label="Show password" aria-pressed="false">Show</button>
          </div>
          <p class="hint">At least ${MIN_PASSWORD} characters.</p>
        </div>
        <div class="field">
          <label for="confirm">Type it again</label>
          <input type="password" id="confirm" name="confirm" autocomplete="new-password" required>
        </div>
        <button type="submit" class="btn primary wide">Save new password</button>
      </form>
      <div id="reset-status" aria-live="polite"></div>
      <p class="small"><a href="#/dashboard">Skip for now</a></p>
    </div>
  </div>`);

  wirePasswordToggles(main);
  const form = main.querySelector('#reset-form');
  const say = (text) => mount(main.querySelector('#reset-status'), html`<div class="notice error" role="alert"><p>${text}</p></div>`);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = form.password.value;
    if (pw.length < MIN_PASSWORD) { say(`Please use at least ${MIN_PASSWORD} characters.`); form.password.focus(); return; }
    if (pw !== form.confirm.value) { say('The two passwords don’t match.'); form.confirm.focus(); return; }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await updatePassword(pw);
      setFlash('Your new password is saved. Use it next time you sign in.', 'ok');
      location.hash = profileIncomplete() ? '#/welcome' : '#/dashboard';
    } catch (err) {
      say(friendlyError(err));
      button.disabled = false;
    }
  });
}
