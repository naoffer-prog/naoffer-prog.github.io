// Numbered mock tests (Full Mock 1, Reading Mock 3, ...) and who may take them.
//
// Mock n uses question n of each question type, so every test in a kind has
// different questions. Each kind has as many tests as its smallest question
// file: add questions to every type in a section and more tests appear.
//
// With accounts on and config.lockMockTests, a student can only take the tests
// an admin has unlocked for them (table public.mock_access). Students ask for
// access by WhatsApp. Without accounts there is no one to give them to, so the
// mock test pages say "coming soon" until accounts are switched on.

import { TYPES, zoneOf } from './types.js';
import { loadItems, loadCounts } from './content.js';
import { config, accountsEnabled } from './config.js';
import { auth, rest } from './auth.js';
import { html } from './ui.js';

export const lockIcon = html`<svg class="lock-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 1 1 6 0v3H9z"/></svg>`;

export const MOCK_KINDS = [
  { id: 'full', name: 'Full Mock Test', short: 'Full Mock', zones: ['speaking', 'writing', 'reading', 'listening'], note: 'All 22 question types in real-test order · about 45 minutes · needs a microphone' },
  { id: 'speaking', name: 'Speaking', short: 'Speaking Mock', zones: ['speaking'], note: '7 question types · about 25 minutes · needs a microphone' },
  { id: 'writing', name: 'Writing', short: 'Writing Mock', zones: ['writing'], note: '2 question types · about 30 minutes' },
  { id: 'reading', name: 'Reading', short: 'Reading Mock', zones: ['reading'], note: '5 question types · about 10 minutes' },
  { id: 'listening', name: 'Listening', short: 'Listening Mock', zones: ['listening'], note: '8 question types · about 20 minutes' },
];

export const mockId = (kindId, n) => `${kindId}-${n}`;

/** "full-3" -> { kind, n }, or null for an unknown id. */
export function parseMockId(id) {
  const m = /^([a-z]+(?:-[a-z]+)*)-(\d{1,3})$/.exec(String(id ?? ''));
  const kind = m && MOCK_KINDS.find((k) => k.id === m[1]);
  return kind ? { kind, n: Number(m[2]) } : null;
}

/** "full-3" -> "Full Mock 3". */
export function mockTitle(id) {
  const p = parseMockId(id);
  return p ? `${p.kind.short} ${p.n}` : String(id);
}

export const kindTypes = (kind) => TYPES.filter((t) => kind.zones.includes(zoneOf(t)));

/** Number of tests in each kind, e.g. { full: 10, reading: 10, ... }. */
export async function mockCounts() {
  const sizes = await loadCounts();
  return Object.fromEntries(MOCK_KINDS.map((k) => [k.id, Math.min(...kindTypes(k).map((t) => sizes[t.id] ?? 0))]));
}

/** Questions in test n of a kind: question n of each type, in real-test order. */
export async function mockPlan(kind, n) {
  const plan = [];
  for (const type of kindTypes(kind)) {
    const items = await loadItems(type.id).catch(() => []);
    if (items.length) plan.push({ type, item: items[(n - 1) % items.length] });
  }
  return plan;
}

/** True while accounts are off: mock tests show "coming soon". */
export const mocksComingSoon = () => !accountsEnabled;

/** True when tests have to be unlocked by an admin. */
export const mocksLocked = () => accountsEnabled && config.lockMockTests !== false;

/** The tests this student may take: 'all', or a Set of ids such as "full-1". */
export async function myMockAccess() {
  if (!mocksLocked() || auth.isAdmin) return 'all';
  if (!auth.user) return new Set();
  const rows = await rest('mock_access?select=mock_id');
  return new Set((rows ?? []).map((r) => r.mock_id));
}

export const canTake = (access, id) => access === 'all' || access.has(id);

// ---------- Results of finished mock tests ----------
// Guests: kept in this browser. Signed-in students: table public.mock_results
// (kept in this browser too if saving fails, so nothing is lost).

const RESULTS_KEY = 'op.mockResults.v1';

function localResults() {
  try { return JSON.parse(localStorage.getItem(RESULTS_KEY)) || []; } catch { return []; }
}
function keepLocal(row) {
  try { localStorage.setItem(RESULTS_KEY, JSON.stringify([row, ...localResults()].slice(0, 200))); } catch { /* storage full */ }
}

/** result: { mock_id, answered, total, duration_ms, scores: { overall, speaking, writing, reading, listening } } */
export async function saveMockResult(result) {
  if (!auth.user) { keepLocal({ ...result, created_at: new Date().toISOString() }); return; }
  try {
    await rest('mock_results', { method: 'POST', body: [result], prefer: 'return=minimal' });
  } catch (e) {
    console.warn('Could not save the mock test result to the account; kept in this browser', e);
    keepLocal({ ...result, created_at: new Date().toISOString() });
  }
}

const forServer = ({ created_at: _at, user: _user, ...row }) => row;
const sameRow = (a, b) => a.mock_id === b.mock_id && a.created_at === b.created_at;
const dropLocal = (row) => {
  try { localStorage.setItem(RESULTS_KEY, JSON.stringify(localResults().filter((r) => !sameRow(r, row)))); } catch { /* ignore */ }
};

/**
 * For a report waiting for AI scores. Keeps the result in this browser (sent on
 * the next visit if the page closes) and returns finish(result), which saves it once.
 */
export function holdMockResult(result) {
  const held = { ...result, created_at: new Date().toISOString(), user: auth.user?.id };
  keepLocal(held);
  return async (final) => {
    if (auth.user?.id !== held.user || !localResults().some((r) => sameRow(r, held))) return; // signed out, or already sent
    dropLocal(held);
    const row = { ...held, ...final };
    keepLocal(row);
    await sendHeld(row);
  };
}

async function sendHeld(row) {
  try {
    await rest('mock_results', { method: 'POST', body: [forServer(row)], prefer: 'return=minimal' });
    dropLocal(row);
  } catch (e) { console.warn('Could not save the mock test result; will retry on the next visit', e); }
}

/** Sends results that were still waiting when the page closed. */
export async function flushMockResults() {
  for (const row of localResults()) if (auth.user && row.user === auth.user.id) await sendHeld(row);
}

/** Finished mock tests, newest first. */
export async function getMockResults() {
  if (!auth.user) return localResults();
  const rows = await rest('mock_results?select=mock_id,answered,total,duration_ms,scores,created_at&order=created_at.desc&limit=200');
  return [...localResults(), ...(rows ?? [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export function clearLocalMockResults() {
  localStorage.removeItem(RESULTS_KEY);
}

/**
 * A wa.me link that opens a chat with the site owner, with a message already
 * filled in so they can find the student on the admin page. Null when no
 * WhatsApp number is set. purpose: 'unlock' (ask for mock tests), 'practice'
 * (ask for more practice questions), 'start' (both, right after signing up),
 * 'help', or 'reset' (forgotten password).
 */
export function whatsappLink(user = auth.user, profile = auth.profile, purpose = 'unlock') {
  const number = String(config.whatsappNumber ?? '').replace(/\D/g, '');
  if (!number) return null;
  const name = profile?.full_name || user?.name || '';
  const lines = [{
    help: `Hi! I have a question about ${config.siteName}.`,
    start: `Hi! I’ve signed up on ${config.siteName}. Please unlock free practising and my mock tests.`,
    practice: `Hi! Please unlock free practising for me on ${config.siteName}.`,
    reset: `Hi! I’ve forgotten my ${config.siteName} password. Please set a new one for me.`,
  }[purpose] ?? `Hi! I’ve signed up on ${config.siteName}. Please unlock my mock tests.`];
  if (name) lines.push(`Name: ${name}`);
  if (user?.email) lines.push(`${user.provider === 'google' ? 'Google sign-up mail ID' : ['practice', 'start'].includes(purpose) ? 'Sign-up mail ID' : 'Email'}: ${user.email}`);
  return `https://wa.me/${number}?text=${encodeURIComponent(lines.join('\n'))}`;
}

const chatIcon = html`<svg class="wa-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.2.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>`;

/** The green "Message us on WhatsApp" button, or '' when no number is set. */
export function whatsappButton(label = 'Message us on WhatsApp', extra = '', purpose = 'unlock', user = auth.user, profile = auth.profile) {
  const href = whatsappLink(user, profile, purpose);
  if (!href) return '';
  return html`<a class="btn whatsapp ${extra}" href="${href}" target="_blank" rel="noopener noreferrer">${chatIcon}<span>${label}</span></a>`;
}

/** A chat with someone else's number (a student's), with no message filled in. */
export function whatsappChat(phone, label) {
  const number = String(phone ?? '').replace(/\D/g, '');
  if (!number) return '';
  return html`<a class="btn whatsapp" href="https://wa.me/${number}" target="_blank" rel="noopener noreferrer">${chatIcon}<span>${label}</span></a>`;
}

/** How a student gets their mock tests (or practice, or both) unlocked. */
export function unlockSteps(purpose = 'unlock') {
  const wa = Boolean(whatsappLink());
  const what = { practice: 'the rest of the practice questions', start: 'all practice questions and your mock tests' }[purpose] ?? 'your mock tests';
  const page = purpose === 'unlock' ? html`<a href="#/mock">Mock tests</a>` : html`<a href="#/practice">Practice Material</a>`;
  return html`<ol class="steps-list">
    <li>${wa ? 'Tap the button below. WhatsApp opens with a message that has your name and email already filled in.' : 'Contact your teacher or the site team and give them the email you signed up with.'}</li>
    <li>${wa ? `Send the message. We’ll unlock ${what}, usually within a day.` : `Ask them to unlock ${what}.`}</li>
    <li>Come back to ${page} and start.</li>
  </ol>`;
}
