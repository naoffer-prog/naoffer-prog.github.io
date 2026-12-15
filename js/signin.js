// What happens right after a student signs in, whichever way they did it.

import { auth, loadProfile, profileIncomplete } from './auth.js';
import { setFlash } from './ui.js';
import * as store from './store.js';

const NEXT_KEY = 'op.next';

/** Remember a page to return to after signing in (e.g. the question they tried to open). */
export function rememberNext(path) {
  try { sessionStorage.setItem(NEXT_KEY, path); } catch { /* private mode */ }
}

export function takeNext() {
  try {
    const next = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return next && next.startsWith('/') && !/^\/(login|welcome|reset)/.test(next) ? next : null;
  } catch {
    return null;
  }
}

/**
 * Loads the profile, moves guest answers into the account, sets a welcome
 * message and returns the page to open next (as a hash, e.g. "#/dashboard").
 */
export async function finishSignIn({ recovery = false } = {}) {
  try {
    await loadProfile();
  } catch (e) {
    console.warn('Could not load the profile', e);
  }
  const moved = await store.claimGuestAttempts();
  if (recovery) return '#/reset';
  if (profileIncomplete()) {
    setFlash(moved ? `Welcome! ${moved} practice answer${moved === 1 ? '' : 's'} from this browser moved into your account.` : 'Welcome! Just one more step.', 'ok');
    return '#/welcome';
  }
  const first = auth.profile?.full_name?.split(/\s+/)[0];
  // An account made in the last few minutes is a new sign-up, not a return visit.
  const isNew = auth.user?.created_at && Date.now() - new Date(auth.user.created_at).getTime() < 10 * 60 * 1000;
  const hello = isNew ? `Welcome${first ? `, ${first}` : ''}! Your account is ready.` : first ? `Welcome back, ${first}.` : 'You’re signed in.';
  setFlash(
    `${hello} ${moved ? `${moved} practice answer${moved === 1 ? '' : 's'} from this browser moved into your account.` : 'Your progress saves to your account.'}`,
    'ok',
  );
  const next = takeNext();
  return `#${next ?? '/dashboard'}`;
}
