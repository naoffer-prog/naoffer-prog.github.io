// Accounts through Supabase Auth's HTTP API (no SDK, so no build step).
//
// Ways in:
//  - Google: redirects back here with the session in the URL fragment.
//  - Email and password (if config.emailSignIn): sign up and sign in on the
//    login page. A forgotten password is reset with an emailed link, which
//    opens the "choose a new password" page.
// Every student also has a profile (full name and mobile number), kept in the
// public.profiles table. See supabase/schema.sql. Nothing here sends text
// messages, so nothing costs money to run.

import { config, accountsEnabled } from './config.js';

const SESSION_KEY = 'op.session.v1';
const listeners = new Set();

export const auth = {
  // { access_token, refresh_token, expires_at (seconds), user, profile, isAdmin }
  session: null,
  get user() { return this.session?.user ?? null; },
  /** { full_name, phone } once loaded, otherwise null. */
  get profile() { return this.session?.profile ?? null; },
  get isAdmin() { return Boolean(this.session?.isAdmin); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

const base = () => config.supabaseUrl.replace(/\/+$/, '');

function save(session) {
  auth.session = session;
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
  listeners.forEach((fn) => { try { fn(session); } catch (e) { console.error(e); } });
}

function patchSession(changes) {
  if (auth.session) save({ ...auth.session, ...changes });
}

async function gotrue(path, { method = 'POST', body, token, query } = {}) {
  const url = new URL(`${base()}/auth/v1/${path}`);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
  const headers = { apikey: config.supabaseKey, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.msg || data.error_description || data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.error_code || data.error || '';
    throw err;
  }
  return data;
}

function withCaptcha(body, captchaToken) {
  return captchaToken ? { ...body, gotrue_meta_security: { captcha_token: captchaToken } } : body;
}

/** The parts of a Supabase user the site needs. */
function mapUser(u) {
  if (!u) return null;
  const meta = u.user_metadata ?? {};
  return {
    id: u.id,
    email: u.email ?? '',
    created_at: u.created_at,
    provider: u.app_metadata?.provider ?? 'email',
    name: meta.full_name || meta.name || '',
  };
}

function fromTokens({ access_token, refresh_token, expires_in, expires_at, user }, keep = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token,
    refresh_token,
    expires_at: Number(expires_at) || now + (Number(expires_in) || 3600),
    user: user?.app_metadata || user?.user_metadata ? mapUser(user) : (user ?? null),
    profile: keep.profile ?? null,
    isAdmin: keep.isAdmin ?? false,
  };
}

/** Where Google, confirmation emails and reset emails send the student back to. */
function redirectUrl() {
  return `${location.origin}${location.pathname}`;
}

/**
 * Call once at start-up, before routing. Picks up a session from the URL after
 * a Google sign-in, a confirmation email or a reset email, or restores the saved one.
 * Returns { justSignedIn, recovery, error }.
 */
export async function initAuth() {
  if (!accountsEnabled) return {};
  const fragment = location.hash.startsWith('#') ? location.hash.slice(1) : '';

  if (/(^|&)(access_token|error|error_description)=/.test(fragment)) {
    const p = new URLSearchParams(fragment);
    if (p.get('error') || p.get('error_description')) {
      history.replaceState(null, '', `${location.pathname}#/login`);
      const msg = (p.get('error_description') || '').replace(/\+/g, ' ');
      if (/expired|invalid/i.test(msg)) return { error: 'That link has expired or was already used. Please request a new one.' };
      // The student pressed Cancel on Google's page. Google may not send a description.
      if (p.get('error') === 'access_denied' && (!msg || /denied|cancel/i.test(msg))) {
        return { error: 'You didn’t finish signing in with Google. Try again, or use your email instead.' };
      }
      return { error: msg || 'Sign-in didn’t work. Please try again.' };
    }
    const recovery = p.get('type') === 'recovery';
    history.replaceState(null, '', `${location.pathname}${location.search}#/${recovery ? 'reset' : 'dashboard'}`);
    try {
      const access = p.get('access_token');
      const user = await gotrue('user', { method: 'GET', token: access });
      save(fromTokens({
        access_token: access,
        refresh_token: p.get('refresh_token'),
        expires_in: p.get('expires_in'),
        expires_at: p.get('expires_at'),
        user,
      }));
      return { justSignedIn: true, recovery };
    } catch (e) {
      return { error: `Sign-in failed: ${e.message}` };
    }
  }

  try {
    const stored = JSON.parse(localStorage.getItem(SESSION_KEY));
    if (stored?.access_token) {
      auth.session = stored;
      await getAccessToken(); // refreshes if expired, signs out if the refresh token is dead
    }
  } catch {
    if (auth.session && !navigator.onLine) return {}; // keep the session while offline
    save(null);
  }
  return {};
}

let refreshing = null;

/** A valid access token, refreshing it when it is about to expire. */
export async function getAccessToken() {
  const s = auth.session;
  if (!s) return null;
  if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
  if (!refreshing) {
    refreshing = gotrue('token', { query: { grant_type: 'refresh_token' }, body: { refresh_token: s.refresh_token } })
      .then((data) => { save(fromTokens({ ...data, user: data.user ?? s.user }, s)); return data.access_token; })
      .catch((e) => {
        if (e.status && e.status < 500) save(null); // refresh token revoked or expired
        throw e;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

// ---------- Signing in and up ----------

export function signInWithGoogle() {
  const url = new URL(`${base()}/auth/v1/authorize`);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', redirectUrl());
  location.assign(url.toString());
}

export async function signInWithPassword(email, password, captchaToken) {
  const data = await gotrue('token', {
    query: { grant_type: 'password' },
    body: withCaptcha({ email, password }, captchaToken),
  });
  save(fromTokens(data));
}

/**
 * Create an account. Returns { signedIn: true } when Supabase signs the student
 * straight in, or { confirmEmail: true } when "Confirm email" is switched on.
 */
export async function signUp({ email, password, fullName, phone, captchaToken }) {
  const data = await gotrue('signup', {
    query: { redirect_to: redirectUrl() },
    body: withCaptcha({ email, password, data: { full_name: fullName, phone } }, captchaToken),
  });
  if (data.access_token) {
    save(fromTokens(data));
    return { signedIn: true };
  }
  // With email confirmation on, Supabase returns the same answer whether or
  // not the address was already registered, so nobody can probe for accounts.
  return { confirmEmail: true };
}

export async function signOut() {
  const token = auth.session?.access_token;
  save(null);
  if (token) await gotrue('logout', { token }).catch(() => {});
}

// ---------- Forgotten password ----------

/** Emails a link that signs the student in on the "choose a new password" page. */
export async function sendResetEmail(email, captchaToken) {
  await gotrue('recover', { query: { redirect_to: redirectUrl() }, body: withCaptcha({ email }, captchaToken) });
}

export async function updatePassword(password) {
  const token = await getAccessToken();
  const user = await gotrue('user', { method: 'PUT', token, body: { password } });
  patchSession({ user: mapUser(user) });
}

// ---------- Profile: name and phone ----------

/** Loads the student's profile and admin flag into the session. */
export async function loadProfile() {
  if (!auth.user) return null;
  const [rows, admin] = await Promise.all([
    rest(`profiles?select=full_name,phone&id=eq.${encodeURIComponent(auth.user.id)}`),
    rest('rpc/is_admin', { method: 'POST', body: {} }).catch(() => false),
  ]);
  const profile = { full_name: rows?.[0]?.full_name ?? null, phone: rows?.[0]?.phone ?? null };
  patchSession({ profile, isAdmin: admin === true });
  return profile;
}

export async function saveProfile(changes) {
  const row = { id: auth.user.id, ...changes };
  const rows = await rest('profiles?on_conflict=id', {
    method: 'POST', body: [row], prefer: 'resolution=merge-duplicates,return=representation',
  });
  const saved = rows?.[0] ?? row;
  patchSession({ profile: { full_name: saved.full_name ?? null, phone: saved.phone ?? null } });
}

/** True while a signed-in student still has to add their name or phone. */
export function profileIncomplete() {
  if (!accountsEnabled || !auth.user || !auth.profile) return false;
  const p = auth.profile;
  return !p.full_name || !p.phone;
}

// ---------- Database ----------

/** PostgREST call as the signed-in student. Row-level security limits what they can reach. */
/** Calls a Supabase Edge Function as the signed-in student. Returns { status, data }. */
export async function callFunction(name, body) {
  const token = await getAccessToken();
  if (!token) return { status: 401, data: { error: 'signed_out' } };
  const res = await fetch(`${base()}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: config.supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

export async function rest(path, { method = 'GET', body, prefer } = {}, retried = false) {
  const token = await getAccessToken();
  if (!token) throw new Error('Not signed in');
  const headers = { apikey: config.supabaseKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${base()}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (res.status === 401 && !retried && auth.session) {
    // The token was rejected (revoked, or the account was removed): renew it
    // once; if that fails too, getAccessToken signs the student out.
    auth.session.expires_at = 0;
    try { await getAccessToken(); } catch { /* signed out below */ }
    if (auth.session) return rest(path, { method, body, prefer }, true);
    const err = new Error('Your session has ended. Please sign in again.');
    err.status = 401;
    throw err;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.code || '';
    throw err;
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function deleteAccount() {
  await rest('rpc/delete_my_account', { method: 'POST', body: {} });
  save(null);
}

/** Plain-English versions of Supabase's error messages. */
export function friendlyError(e) {
  const m = `${e?.code ?? ''} ${e?.message ?? ''}`;
  if (/invalid login credentials|invalid_grant/i.test(m)) return 'That email and password don’t match. Check them, or use “Forgot password”.';
  if (/email not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox (and spam folder) for the link.';
  if (/already (been )?registered|user_already_exists|email_exists/i.test(m)) return 'An account with this email already exists. Sign in instead, or use “Forgot password”.';
  if (/weak_password|password should/i.test(m)) return 'Please choose a longer password (at least 8 characters).';
  if (/otp_expired|token has expired/i.test(m)) return 'That link has expired or was already used. Please request a new one.';
  if (/rate.?limit|too many|only request this after/i.test(m) || e?.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  if (/captcha/i.test(m)) return 'The security check failed. Please try it again.';
  if (/error sending|smtp|email.*(send|deliver)/i.test(m)) return 'We couldn’t send the email just now. Please try again later.';
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Couldn’t reach the server. Check your internet connection and try again.';
  return e?.message || 'Something went wrong. Please try again.';
}
