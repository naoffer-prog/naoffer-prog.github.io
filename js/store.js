// Practice attempts. Guests: kept in this browser (localStorage).
// Signed-in students: saved to Supabase; anything that fails to send is queued
// locally and retried on the next visit.

import { auth, rest } from './auth.js';

const GUEST_KEY = 'op.attempts.v1';
const PENDING_KEY = 'op.pending.v1';
const GUEST_LIMIT = 1000;
const CLAIM_LIMIT = 500;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
}
function write(key, list) {
  try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { console.warn('Could not save progress locally', e); }
}

let remote = null; // cached attempts for the signed-in student, newest first
let recent = []; // practice questions answered since the page loaded
let recentUser = null;

auth.onChange(() => { remote = null; });

/** The database needs the same columns in every row it's sent. */
const forServer = (rows) => rows.map((r) => ({ ...r, mock: Boolean(r.mock) }));

/**
 * Practice questions (not mock tests) this browser knows about, oldest first.
 * Guests: everything they've done. Signed in: answers that may not have
 * reached the database yet.
 */
export function practisedHere() {
  if (!auth.user) return read(GUEST_KEY).filter((a) => !a.mock).reverse();
  return [...read(PENDING_KEY).filter((a) => !a.mock).reverse(), ...(recentUser === auth.user.id ? recent : [])];
}

function newRow(attempt) {
  const row = { ...attempt, mock: Boolean(attempt.mock), created_at: new Date().toISOString() };
  if (auth.user && !row.mock) {
    if (recentUser !== auth.user.id) { recentUser = auth.user.id; recent = []; }
    recent.push({ item_id: row.item_id, item_type: row.item_type });
  }
  return row;
}

/**
 * For answers waiting for an AI score. Keeps the attempt in this browser, so it
 * is sent on the next visit if the page closes, and returns finish(changes),
 * which sends it once with the final score.
 */
export function holdAttempt(attempt) {
  const row = newRow(attempt);
  const user = auth.user?.id;
  const same = (a) => a.item_id === row.item_id && a.created_at === row.created_at;
  write(PENDING_KEY, [row, ...read(PENDING_KEY)].slice(0, GUEST_LIMIT));
  if (remote) remote.unshift(row);
  return async (changes) => {
    const waiting = read(PENDING_KEY);
    if (auth.user?.id !== user || !waiting.some(same)) return; // signed out, or already sent by another tab
    Object.assign(row, changes);
    write(PENDING_KEY, waiting.map((a) => (same(a) ? row : a)));
    try {
      await rest('attempts', { method: 'POST', body: forServer([row]), prefer: 'return=minimal' });
      write(PENDING_KEY, read(PENDING_KEY).filter((a) => !same(a)));
    } catch (e) {
      console.warn('Saving attempt failed; will retry', e);
    }
  };
}

/** attempt: { item_id, item_type, score, max_score, duration_ms, response, mock } */
export async function recordAttempt(attempt) {
  const row = newRow(attempt);
  if (!auth.user) {
    write(GUEST_KEY, [row, ...read(GUEST_KEY)].slice(0, GUEST_LIMIT));
    return;
  }
  if (remote) remote.unshift(row);
  try {
    await rest('attempts', { method: 'POST', body: [row], prefer: 'return=minimal' });
  } catch (e) {
    console.warn('Saving attempt failed; will retry', e);
    write(PENDING_KEY, [row, ...read(PENDING_KEY)].slice(0, GUEST_LIMIT));
  }
}

export async function getAttempts() {
  if (!auth.user) return read(GUEST_KEY);
  if (!remote) {
    remote = await rest('attempts?select=item_id,item_type,score,max_score,duration_ms,created_at&order=created_at.desc&limit=1000');
    // Include anything still waiting to upload so the dashboard is complete.
    remote = [...read(PENDING_KEY), ...remote];
  }
  return remote;
}

/** Retry attempts that failed to upload earlier. */
export async function flushPending() {
  const pending = read(PENDING_KEY);
  if (!auth.user || !pending.length) return;
  try {
    await rest('attempts', { method: 'POST', body: forServer(pending), prefer: 'return=minimal' });
    write(PENDING_KEY, []);
    remote = null;
  } catch (e) {
    console.warn('Still cannot upload pending attempts', e);
  }
}

/** After signing in, move this browser's guest attempts into the account. Returns how many moved. */
export async function claimGuestAttempts() {
  await flushPending();
  const guest = read(GUEST_KEY).slice(0, CLAIM_LIMIT);
  if (!auth.user || !guest.length) return 0;
  try {
    await rest('attempts', { method: 'POST', body: forServer(guest), prefer: 'return=minimal' });
    localStorage.removeItem(GUEST_KEY);
    remote = null;
    return guest.length;
  } catch (e) {
    console.warn('Could not move guest attempts', e);
    return 0;
  }
}

/** Forget everything stored in this browser (used when deleting an account). */
export function clearLocal() {
  localStorage.removeItem(GUEST_KEY);
  localStorage.removeItem(PENDING_KEY);
  remote = null;
}

// ---------- Summaries used by the home page, list and dashboard ----------

export function summarize(attempts) {
  const byType = new Map();
  const byItem = new Map();
  for (const a of attempts) {
    const t = byType.get(a.item_type) ?? { attempts: 0, score: 0, max: 0, items: new Set() };
    t.attempts += 1;
    t.score += a.score;
    t.max += a.max_score;
    t.items.add(a.item_id);
    byType.set(a.item_type, t);
    const pct = a.max_score ? a.score / a.max_score : 0;
    const best = byItem.get(a.item_id);
    if (!best || pct > best.pct) byItem.set(a.item_id, { pct, score: a.score, max: a.max_score });
  }
  return { byType, byItem };
}

/** Consecutive days with practice, counting back from today (or yesterday). */
export function streak(attempts) {
  const days = new Set(attempts.map((a) => new Date(a.created_at).toDateString()));
  const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  let count = 0;
  while (days.has(d.toDateString())) {
    count += 1;
    d.setDate(d.getDate() - 1);
  }
  return count;
}
