// Sign in, create an account, and forgotten password.
// Routes: #/login, #/signup, #/forgot, and #/admin/login (the same sign-in, without
// the student links, that opens the Admin Panel).
//
// With config.emailSignIn off, all three show one "Continue with Google" card.

import { html, mount } from '../ui.js';
import { config, accountsEnabled } from '../config.js';
import { auth, signInWithPassword, signUp, signInWithGoogle, sendResetEmail, friendlyError } from '../auth.js';
import { finishSignIn, rememberNext } from '../signin.js';
import { phoneField, readPhone } from '../phone.js';
import { mocksLocked, whatsappButton, whatsappLink } from '../mocks.js';
import { practiceLimit } from '../practice-access.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;

let turnstileLoading = null;
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  turnstileLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => { turnstileLoading = null; reject(new Error('Could not load the security check')); };
    document.head.append(s);
  });
  return turnstileLoading;
}

const googleIcon = html`<svg class="g-icon" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.7l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>`;

function passwordField({ id, label, autocomplete, hint = '' }) {
  return html`<div class="field">
    <label for="${id}">${label}</label>
    <div class="password-input">
      <input type="password" id="${id}" name="${id}" autocomplete="${autocomplete}" required minlength="${autocomplete === 'new-password' ? MIN_PASSWORD : 1}">
      <button type="button" class="reveal" data-reveal="${id}" aria-label="Show password" aria-pressed="false">Show</button>
    </div>
    ${hint ? html`<p class="hint">${hint}</p>` : ''}
  </div>`;
}

export function wirePasswordToggles(root) {
  root.querySelectorAll('[data-reveal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = root.querySelector(`#${btn.dataset.reveal}`);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  });
}

function benefits() {
  return html`<aside class="auth-aside" aria-label="Why sign up">
    <h2>Free for every student</h2>
    <ul class="ticks">
      <li>All 22 PTE Academic question types</li>
      <li>Instant practice scores and model answers</li>
      <li>Full mock test with a 10–90 skill estimate</li>
      <li>Your progress on any phone or computer</li>
    </ul>
    <p class="small muted">No card needed. We never sell your data.</p>
  </aside>`;
}

function notice(kind, content) {
  return html`<div class="notice ${kind}" role="${kind === 'error' ? 'alert' : 'status'}"><p>${content}</p></div>`;
}

const legal = html`<p class="small muted login-legal">By continuing you agree to our <a href="#/privacy">privacy policy and terms</a>. Any guest practice in this browser moves into your account.</p>`;

function googleButton() {
  return html`<button type="button" class="btn google wide" data-act="google">${googleIcon}<span>Continue with Google</span></button>`;
}

/** Google sign-in only (config.emailSignIn is off). */
function googleOnly(main, mode) {
  if (mode === 'forgot') { location.replace('#/login'); return; }
  const ready = Boolean(config.googleSignIn);
  mount(main, html`<div class="wrap auth-wrap">
    <div class="card auth-card">
      <h1>${mode === 'signup' ? 'Create your free account' : 'Sign in or create an account'}</h1>
      <p class="muted">Use your Google account. It’s the same button whether you’re new or coming back.</p>
      ${ready ? googleButton() : html`<div class="notice error"><p>Sign-in isn’t set up yet. Site owner: turn on <code>googleSignIn</code> (or <code>emailSignIn</code>) in <code>js/config.js</code>.</p></div>`}
      <p class="small muted">New here? After Google, we’ll ask for your full name and mobile number. There’s no password to remember.</p>
      ${legal}
    </div>
    ${benefits()}
  </div>`);
  main.querySelector('[data-act="google"]')?.addEventListener('click', signInWithGoogle);
}

export default async function login(main, ctx, mode = 'login') {
  const forAdmin = mode === 'admin';
  if (forAdmin) mode = 'login';
  if (auth.user && mode !== 'forgot') { location.hash = forAdmin ? '#/admin' : '#/account'; return; }

  if (!accountsEnabled) {
    mount(main, html`<div class="wrap narrow card">
      <h1>Accounts aren’t switched on yet</h1>
      <p>You can still practise everything as a guest. Your progress is saved in this browser.</p>
      <p class="small muted">Site owner: add your Supabase URL and key in <code>js/config.js</code> to turn on sign-up. See README.md.</p>
      <a class="btn primary" href="#/">Start practising</a>
    </div>`);
    return;
  }

  if (!config.emailSignIn) { googleOnly(main, mode); return; }

  const google = config.googleSignIn && mode !== 'forgot' ? html`
    ${googleButton()}
    <div class="divider"><span>or use your email</span></div>` : '';

  const tabs = mode === 'forgot' || forAdmin ? '' : html`<nav class="auth-tabs" aria-label="Sign in or create an account">
    <a href="#/login" class="${mode === 'login' ? 'active' : ''}" ${mode === 'login' ? html`aria-current="page"` : ''}>Sign in</a>
    <a href="#/signup" class="${mode === 'signup' ? 'active' : ''}" ${mode === 'signup' ? html`aria-current="page"` : ''}>Create account</a>
  </nav>`;

  const adminReset = mode === 'forgot' && config.passwordReset !== 'email';

  let body;
  if (adminReset) {
    // No reset emails: the student asks the site team, who set a new password.
    const wa = whatsappButton('Ask on WhatsApp', 'wide', 'reset', { email: '' }, null);
    body = html`
      <p class="muted">We reset passwords for you. Send us a message with the email you signed up with, and we’ll set a new password and send it to you, usually within a day.</p>
      <div class="field">
        <label for="email">Email you signed up with</label>
        <input type="email" id="email" name="email" autocomplete="email" placeholder="you@example.com">
      </div>
      ${wa || html`<div class="notice info"><p>Contact the site team${config.contactEmail ? html` at <a href="mailto:${config.contactEmail}">${config.contactEmail}</a>` : ''} and tell them the email you signed up with.</p></div>`}
      <p class="small muted">After you sign in with the new password, you can change it on your My Profile page.</p>
      <p class="small"><a href="#/login">Back to sign in</a></p>`;
  } else if (mode === 'signup') {
    body = html`<form id="auth-form" novalidate>
      <div class="field">
        <label for="fullName">Full name</label>
        <input id="fullName" name="fullName" autocomplete="name" required maxlength="100" placeholder="As you’d like it on your profile">
      </div>
      <div class="field">
        <label for="email">Email address</label>
        <input type="email" id="email" name="email" autocomplete="email" required placeholder="you@example.com">
      </div>
      ${passwordField({ id: 'password', label: 'Create a password', autocomplete: 'new-password', hint: `At least ${MIN_PASSWORD} characters.` })}
      ${phoneField({ hint: 'So we can contact you about your account. We never share it.' })}
      <div class="field" id="turnstile"></div>
      <button type="submit" class="btn primary wide">Create free account</button>
    </form>`;
  } else if (mode === 'forgot') {
    body = html`
      <p class="muted">Enter the email you signed up with and we’ll send you a link to choose a new password.</p>
      <form id="email-form" novalidate>
        <div class="field">
          <label for="email">Email address</label>
          <input type="email" id="email" name="email" autocomplete="email" required placeholder="you@example.com">
        </div>
        <div class="field" id="turnstile"></div>
        <button type="submit" class="btn primary wide">Email me a reset link</button>
      </form>
      <p class="small"><a href="#/login">Back to sign in</a></p>
      ${config.googleSignIn ? html`<p class="small muted">Signed up with Google? You don’t need a password: just use “Continue with Google”.</p>` : ''}`;
  } else {
    body = html`<form id="auth-form" novalidate>
      <div class="field">
        <label for="email">Email address</label>
        <input type="email" id="email" name="email" autocomplete="username" required placeholder="you@example.com">
      </div>
      ${passwordField({ id: 'password', label: 'Password', autocomplete: 'current-password' })}
      ${forAdmin ? '' : html`<p class="forgot-link"><a href="#/forgot">Forgot password?</a></p>`}
      <div class="field" id="turnstile"></div>
      <button type="submit" class="btn primary wide">Sign in</button>
    </form>`;
  }

  const heading = forAdmin ? 'Admin login' : { login: 'Welcome back', signup: 'Create your free account', forgot: adminReset ? 'Forgot your password?' : 'Reset your password' }[mode];
  const lead = forAdmin ? 'Sign in with your admin account to open the Admin Panel.' : {
    login: 'Sign in to carry on practising.',
    signup: practiceLimit()
      ? `It takes a minute. Try any ${practiceLimit()} questions straight away, then message us on WhatsApp to unlock the rest for free.`
      : 'It takes a minute. Then practise every question type for free.',
    forgot: '',
  }[mode];

  mount(main, html`<div class="wrap ${forAdmin ? 'narrow' : 'auth-wrap'}">
    <div class="card auth-card">
      <h1>${heading}</h1>
      ${lead ? html`<p class="muted">${lead}</p>` : ''}
      ${tabs}
      ${google}
      ${body}
      <div id="auth-status" aria-live="polite"></div>
      ${forAdmin ? html`<p class="small muted login-legal">Are you a student? <a href="#/login">Sign in here</a>.</p>` : mode === 'forgot' ? '' : legal}
    </div>
    ${forAdmin ? '' : benefits()}
  </div>`);

  const status = main.querySelector('#auth-status');
  const say = (kind, text) => mount(status, notice(kind, text));
  wirePasswordToggles(main);

  if (adminReset) {
    // Keep the WhatsApp message in step with the email typed in.
    const input = main.querySelector('#email');
    const link = main.querySelector('a.whatsapp');
    input.addEventListener('input', () => {
      const email = input.value.trim();
      if (link) link.href = whatsappLink(EMAIL_RE.test(email) ? { email } : { email: '' }, null, 'reset');
    });
    return;
  }
  main.querySelector('[data-act="google"]')?.addEventListener('click', () => {
    if (forAdmin) rememberNext('/admin');
    signInWithGoogle();
  });

  // Bot check: one widget for the page; every request uses a fresh token.
  let captchaToken = null;
  let widgetId = null;
  const slot = main.querySelector('#turnstile');
  if (config.turnstileSiteKey) {
    try {
      const ts = await loadTurnstile();
      if (!ctx.alive) return;
      widgetId = ts.render(slot, {
        sitekey: config.turnstileSiteKey,
        callback: (t) => { captchaToken = t; },
        'expired-callback': () => { captchaToken = null; },
      });
    } catch (e) {
      say('error', `${e.message}. Please reload the page.`);
    }
  } else {
    slot.remove();
  }
  const needCaptcha = () => {
    if (config.turnstileSiteKey && !captchaToken) { say('error', 'Please complete the security check.'); return true; }
    return false;
  };
  const usedCaptcha = () => { captchaToken = null; if (widgetId !== null) window.turnstile?.reset(widgetId); };

  async function busy(button, label, fn) {
    const old = button.textContent;
    button.disabled = true;
    button.textContent = label;
    try { await fn(); } finally { if (button.isConnected) { button.disabled = false; button.textContent = old; } }
  }

  if (mode === 'login' || mode === 'signup') {
    const form = main.querySelector('#auth-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = form.email.value.trim();
      const password = form.password.value;
      if (mode === 'signup' && !form.fullName.value.trim()) { say('error', 'Please enter your full name.'); form.fullName.focus(); return; }
      if (!EMAIL_RE.test(email)) { say('error', 'Please enter a valid email address.'); form.email.focus(); return; }
      if (!password) { say('error', 'Please enter your password.'); form.password.focus(); return; }
      let phone = null;
      if (mode === 'signup') {
        if (password.length < MIN_PASSWORD) { say('error', `Please use at least ${MIN_PASSWORD} characters for your password.`); form.password.focus(); return; }
        const p = readPhone(form);
        if (p.error) { say('error', p.error); form.phone.focus(); return; }
        phone = p.phone;
      }
      if (needCaptcha()) return;
      const button = form.querySelector('button[type="submit"]');
      await busy(button, mode === 'signup' ? 'Creating your account…' : 'Signing in…', async () => {
        try {
          if (mode === 'login') {
            await signInWithPassword(email, password, captchaToken);
          } else {
            const r = await signUp({ email, password, fullName: form.fullName.value.trim(), phone, captchaToken });
            if (r.confirmEmail) {
              mount(main.querySelector('.auth-card'), html`<h1>Check your inbox</h1>
                <div class="notice ok"><p>We sent a confirmation link to <strong>${email}</strong>. Open it on this device to finish creating your account. It can take a minute, so check your spam folder too.</p></div>
                <p class="small"><a href="#/login">Back to sign in</a></p>`);
              return;
            }
          }
          let dest = await finishSignIn();
          if (forAdmin) {
            // Back to the admin page they asked for, or the student list.
            if (dest !== '#/welcome' && !dest.startsWith('#/admin')) dest = '#/admin';
          } else if (dest.startsWith('#/admin') && !auth.isAdmin) {
            dest = '#/dashboard';
          }
          if (mode === 'signup' && dest !== '#/welcome' && (mocksLocked() || practiceLimit()) && !auth.isAdmin) {
            // New account: show how to unlock everything, then carry on to where they were going.
            rememberNext(dest.slice(1));
            location.hash = '#/access';
          } else {
            location.hash = dest;
          }
        } catch (err) {
          const text = friendlyError(err);
          // The admin login has no “Forgot password” link to point to.
          say('error', forAdmin ? text.replace('Check them, or use “Forgot password”.', 'Check them and try again.') : text);
        } finally {
          usedCaptcha();
        }
      });
    });
    return;
  }

  // ---- Forgot password: emailed link ----
  const emailForm = main.querySelector('#email-form');
  emailForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = emailForm.email.value.trim();
    if (!EMAIL_RE.test(email)) { say('error', 'Please enter a valid email address.'); emailForm.email.focus(); return; }
    if (needCaptcha()) return;
    await busy(emailForm.querySelector('button[type="submit"]'), 'Sending…', async () => {
      try {
        await sendResetEmail(email, captchaToken);
        say('ok', `If an account uses ${email}, we’ve sent it a link to choose a new password. Open it on this device. Check your spam folder too.`);
      } catch (err) {
        say('error', friendlyError(err));
      } finally {
        usedCaptcha();
      }
    });
  });
}
