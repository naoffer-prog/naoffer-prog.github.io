import { config, accountsEnabled } from './config.js';
import { initAuth, auth, loadProfile, profileIncomplete, signOut } from './auth.js';
import { html, mount, setFlash, takeFlash } from './ui.js';
import { finishSignIn, rememberNext } from './signin.js';
import * as store from './store.js';
import home from './views/home.js';
import material from './views/material.js';
import list from './views/list.js';
import practice from './views/practice.js';
import dashboard from './views/dashboard.js';
import login from './views/login.js';
import profile from './views/profile.js';
import reset from './views/reset.js';
import account from './views/account.js';
import admin from './views/admin.js';
import privacy from './views/privacy.js';
import mock, { mockResults } from './views/mock.js';
import { flushMockResults } from './mocks.js';
import templates from './views/templates.js';
import daily from './views/daily.js';
import help from './views/help.js';
import mic from './views/mic.js';
import access from './views/access.js';
import notFound from './views/not-found.js';

// open: reachable without signing in, even when config.requireSignIn is on.
// setup: reachable while a new student still has to add their name and phone.
// nav: the menu item to highlight.
const routes = [
  { re: /^\/?$/, view: home, title: 'Home', nav: '/', open: true },
  { re: /^\/practice\/?$/, view: material, title: 'Practice Material', nav: '/practice', open: true },
  { re: /^\/practice\/([a-z-]+)\/?$/, view: list, title: 'Practice Material', nav: '/practice' },
  { re: /^\/practice\/([a-z-]+)\/(\d+)\/?$/, view: practice, title: 'Practice Material', nav: '/practice' },
  { re: /^\/templates\/?$/, view: templates, title: 'Templates', nav: '/templates' },
  { re: /^\/mock\/?$/, view: mock, title: 'Mock Tests', nav: '/mock' },
  { re: /^\/mock\/results\/?$/, view: mockResults, title: 'Test Results', nav: '/mock/results' },
  { re: /^\/dashboard\/?$/, view: dashboard, title: 'Dashboard', nav: '/dashboard' },
  { re: /^\/daily\/?$/, view: daily, title: 'Daily Feedback', nav: '/daily' },
  { re: /^\/mic\/?$/, view: mic, title: 'Microphone Check', nav: '/mic', open: true },
  { re: /^\/help\/?$/, view: help, title: 'Need Help', nav: '/help', open: true, setup: true },
  { re: /^\/access\/?$/, view: access, title: 'Unlock access', nav: '/mock' },
  { re: /^\/login\/?$/, view: (m, c) => login(m, c, 'login'), title: 'Sign in', nav: '', open: true, setup: true },
  { re: /^\/signup\/?$/, view: (m, c) => login(m, c, 'signup'), title: 'Create account', nav: '', open: true, setup: true },
  { re: /^\/forgot\/?$/, view: (m, c) => login(m, c, 'forgot'), title: 'Reset password', nav: '', open: true, setup: true },
  { re: /^\/reset\/?$/, view: reset, title: 'New password', nav: '', open: true, setup: true },
  { re: /^\/welcome\/?$/, view: (m, c) => profile(m, c, 'welcome'), title: 'Your details', nav: '', setup: true },
  { re: /^\/profile\/?$/, view: (m, c) => profile(m, c, 'profile'), title: 'My Profile', nav: '/account', setup: true },
  { re: /^\/account\/?$/, view: account, title: 'My Profile', nav: '/account', setup: true },
  { re: /^\/admin\/login\/?$/, view: (m, c) => login(m, c, 'admin'), title: 'Admin login', nav: '', open: true, setup: true },
  { re: /^\/admin\/?$/, view: admin, title: 'Admin Panel', nav: '/admin' },
  { re: /^\/admin\/student\/([0-9a-f-]{36})\/?$/, view: admin, title: 'Student · Admin Panel', nav: '/admin' },
  { re: /^\/privacy\/?$/, view: privacy, title: 'Privacy & terms', nav: '', open: true, setup: true },
];

const signInRequired = () => accountsEnabled && config.requireSignIn;

const icon = (d) => html`<svg class="side-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const ICONS = {
  home: icon('M12 3 2 11h3v9h6v-6h2v6h6v-9h3L12 3z'),
  grid: icon('M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z'),
  book: icon('M5 3h11a3 3 0 0 1 3 3v15H7a2 2 0 0 1-2-2V3zm2 2v12h10V6a1 1 0 0 0-1-1H7zm0 14h10v-1H7v1z'),
  doc: icon('M6 2h9l5 5v15H6V2zm8 1.5V8h4.5L14 3.5zM8 11v2h8v-2H8zm0 4v2h8v-2H8z'),
  clock: icon('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5v5.4l4 2.3-1 1.7-5-2.9V7h2z'),
  chart: icon('M4 20V10h3v10H4zm6 0V4h3v16h-3zm6 0v-7h3v7h-3z'),
  cal: icon('M7 2h2v2h6V2h2v2h3v18H4V4h3V2zm-1 8v10h12V10H6zm2 2h3v3H8v-3z'),
  mic: icon('M12 15a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v7a3 3 0 0 0 3 3zm6-3h-2a4 4 0 0 1-8 0H6a6 6 0 0 0 5 5.9V21h2v-3.1a6 6 0 0 0 5-5.9z'),
  help: icon('M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 16h-2v-2h2v2zm1.9-7.7-.9.9c-.7.7-1 1.3-1 2.8h-2v-.5c0-1.1.4-2.1 1.2-2.8l1.2-1.3a1.9 1.9 0 1 0-3.3-1.3H8a4 4 0 1 1 6.9 2.2z'),
  user: icon('M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0 2c-4.4 0-8 2.2-8 5v3h16v-3c0-2.8-3.6-5-8-5z'),
  shield: icon('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3zm-1 14-4-4 1.4-1.4L11 13.2l4.6-4.6L17 10l-6 6z'),
  out: icon('M10 17v-3H3v-4h7V7l5 5-5 5zm2-15h8v20h-8v-2h6V4h-6V2z'),
};

function renderNav(active) {
  const item = (href, label, ic) => html`<a href="#${href}" class="side-link ${active === href ? 'active' : ''}" ${active === href ? html`aria-current="page"` : ''}>${ICONS[ic]}<span>${label}</span></a>`;
  const signedIn = Boolean(auth.user);
  mount(document.getElementById('nav'), html`
    ${signedIn || !accountsEnabled ? item('/dashboard', 'Dashboard', 'grid') : item('/', 'Home', 'home')}
    ${item('/practice', 'Practice Material', 'book')}
    ${item('/templates', 'Templates', 'doc')}
    <p class="side-label">Mock Tests</p>
    ${item('/mock', 'Take Test', 'clock')}
    ${item('/mock/results', 'Test Results', 'chart')}
    <p class="side-label">More</p>
    ${item('/daily', 'Daily Feedback', 'cal')}
    ${item('/mic', 'Microphone Check', 'mic')}
    ${item('/help', 'Need Help', 'help')}
    ${accountsEnabled && signedIn ? item('/account', 'My Profile', 'user') : ''}
    ${auth.isAdmin ? item('/admin', 'Admin Panel', 'shield') : ''}
    ${accountsEnabled ? html`<div class="side-foot">
      ${signedIn
        ? html`<button type="button" class="side-link" data-act="signout">${ICONS.out}<span>Log out</span></button>`
        : html`<a class="btn primary wide" href="#/signup">Sign up free</a><a class="btn wide" href="#/login">Sign in</a>`}
    </div>` : ''}
  `);

  const first = auth.profile?.full_name || auth.user?.name || '';
  const initials = first.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
  mount(document.getElementById('topbar-user'), accountsEnabled ? (signedIn
    ? html`<a class="user-chip" href="#/account" title="My Profile"><span class="avatar" aria-hidden="true">${initials}</span><span class="user-name">${first || 'My Profile'}</span></a>`
    : html`<a class="btn small" href="#/login">Sign in</a><a class="btn primary small" href="#/signup">Sign up free</a>`) : '');
  document.getElementById('brand-link').setAttribute('href', signedIn ? '#/dashboard' : '#/');
}

function renderFlash() {
  const f = takeFlash();
  const box = document.getElementById('flash');
  if (!f) { box.innerHTML = ''; return; }
  mount(box, html`<div class="notice ${f.kind}">${f.text}</div>`);
}

// ---- Menu on small screens ----
const sidebar = () => document.getElementById('sidebar');
function setMenu(open) {
  sidebar().classList.toggle('open', open);
  document.getElementById('scrim').hidden = !open;
  document.getElementById('menu-btn').setAttribute('aria-expanded', String(open));
  document.getElementById('menu-btn').setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
}

let current = null;
let activeNav = '/';

async function route() {
  // A sign-in or reset link opened while the site was already open in this tab:
  // reload so start-up picks the session out of the address.
  if (/(^#|&)(access_token|error_description)=/.test(location.hash)) {
    location.reload();
    return;
  }
  setMenu(false);
  if (current) current.dispose();
  const ctx = {
    alive: true,
    cleanups: [],
    onCleanup(fn) { this.cleanups.push(fn); },
    dispose() {
      this.alive = false;
      this.cleanups.splice(0).forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    },
  };
  current = ctx;

  const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  const match = routes.map((r) => ({ r, m: path.match(r.re) })).find((x) => x.m);

  // Signed-in students start on their dashboard.
  if (match?.r.view === home && auth.user) {
    location.replace('#/dashboard');
    return;
  }
  // Gates: signed-out admins go to the admin login and signed-out students to sign-up;
  // new students finish their profile first.
  if (match?.r.view === admin && accountsEnabled && !auth.user) {
    rememberNext(path);
    location.replace('#/admin/login');
    return;
  }
  if (match && signInRequired() && !auth.user && !match.r.open) {
    rememberNext(path);
    setFlash('Create a free account, or sign in, to start practising.', 'info');
    location.replace('#/signup');
    return;
  }
  if (match && profileIncomplete() && !match.r.setup) {
    rememberNext(path);
    location.replace('#/welcome');
    return;
  }

  const main = document.getElementById('app');
  activeNav = match?.r.nav ?? '';
  renderNav(activeNav);
  renderFlash();
  const title = match ? match.r.title : 'Not found';
  document.getElementById('page-title').textContent = title;
  document.title = `${title} · ${config.siteName}`;

  try {
    if (match) await match.r.view(main, ctx, ...match.m.slice(1));
    else notFound(main);
  } catch (e) {
    console.error(e);
    if (ctx.alive) mount(main, html`<div class="wrap"><div class="notice error">Something went wrong: ${e.message}. Please reload the page.</div></div>`);
  }
  if (ctx.alive) {
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }
}

async function boot() {
  document.querySelectorAll('[data-site-name]').forEach((n) => { n.textContent = config.siteName; });
  document.getElementById('menu-btn').addEventListener('click', () => setMenu(!sidebar().classList.contains('open')));
  document.getElementById('scrim').addEventListener('click', () => setMenu(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sidebar().classList.contains('open')) setMenu(false); });
  document.getElementById('nav').addEventListener('click', async (e) => {
    if (!e.target.closest('[data-act="signout"]')) return;
    await signOut();
    setFlash('You’ve logged out.', 'info');
    if (location.hash === '#/') route(); else location.hash = '#/';
  });

  const result = await initAuth();
  if (result.error) setFlash(result.error, 'error');
  if (result.justSignedIn) {
    const next = await finishSignIn({ recovery: result.recovery });
    history.replaceState(null, '', `${location.pathname}${location.search}${next}`);
  } else if (auth.user) {
    store.flushPending();
    flushMockResults();
    // Refresh name, phone and admin status in the background; the saved copy is used meanwhile.
    const before = profileIncomplete();
    loadProfile()
      .then(() => { if (profileIncomplete() !== before) route(); else renderNav(activeNav); })
      .catch((e) => {
        console.warn('Could not refresh the profile', e);
        if (!auth.user) { setFlash('Your session has ended. Please sign in again.', 'info'); route(); }
      });
  }
  auth.onChange(() => renderNav(activeNav));
  window.addEventListener('hashchange', route);
  route();
}

boot();
