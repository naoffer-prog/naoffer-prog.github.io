// Free practice limit. Each student can do config.freePracticeLimit different
// practice questions of any type, as often as they like. After that they
// message the site owner on WhatsApp, who unlocks the rest on the admin page
// (table public.practice_access). Admins are never limited, and mock test
// answers don't count.

import { config, accountsEnabled } from './config.js';
import { auth, rest } from './auth.js';
import { practisedHere } from './store.js';
import { getType } from './types.js';
import { loadItems } from './content.js';
import { html } from './ui.js';
import { whatsappButton, whatsappLink, lockIcon } from './mocks.js';

/** Number of free questions; 0 means no limit. */
export const practiceLimit = () => (accountsEnabled ? Math.max(0, Math.floor(Number(config.freePracticeLimit) || 0)) : 0);

const OPEN = { unlimited: true, limit: 0, used: new Map(), reached: false };

/** Works out what a student may open. items: what they've answered, oldest first. */
export function practiceState(limit, unlocked, items) {
  if (!limit || unlocked) return OPEN;
  const used = new Map();
  for (const { item_id, item_type } of items) {
    if (used.size >= limit) break;
    if (!used.has(item_id)) used.set(item_id, item_type);
  }
  return { unlimited: false, limit, used, reached: used.size >= limit };
}

/** { unlimited, limit, used: Map(question id -> type id), reached } for this student. */
export async function myPractice() {
  const limit = practiceLimit();
  if (!limit || auth.isAdmin) return OPEN;
  if (!auth.user) return practiceState(limit, false, practisedHere());
  try {
    const data = await rest('rpc/my_practice', { method: 'POST', body: {} });
    return practiceState(limit, data?.unlocked, [...(data?.items ?? []), ...practisedHere()]);
  } catch (e) {
    // Better to let a student practise than to lock them out because of a fault.
    console.warn('Could not check the free practice limit', e);
    return OPEN;
  }
}

export const canPractise = (p, itemId) => p.unlimited || !p.reached || p.used.has(itemId);

/** The text on the WhatsApp button that asks for practice to be unlocked. */
export function practiceButtonLabel(user = auth.user) {
  return `Share your ${user?.provider === 'google' ? 'Google sign-up mail ID' : 'sign-up mail ID'} on WhatsApp to unlock free practising`;
}

export const practiceButton = (extra = '') => whatsappButton(practiceButtonLabel(), `long ${extra}`, 'practice');

/** "2 of 5 free questions used", or '' when there's no limit. */
export function practiceNote(p) {
  return p.unlimited ? '' : html`<span class="free-note" data-free-note>${p.used.size} of ${p.limit} free questions used</span>`;
}

/** Links to the questions the student has already done, which stay open. */
async function freeQuestionLinks(p) {
  const links = await Promise.all([...p.used].map(async ([id, typeId]) => {
    const type = getType(typeId);
    const index = type ? (await loadItems(typeId).catch(() => [])).findIndex((it) => it.id === id) : -1;
    return index < 0 ? null : html`<li><a href="#/practice/${typeId}/${index + 1}">${type.name}, question ${index + 1}</a></li>`;
  }));
  return links.filter(Boolean);
}

/** Shown in place of a locked question, and above the question lists once the limit is reached. */
export async function practiceLockCard(p, { title = 'You’ve used your free practice questions' } = {}) {
  if (!auth.user) {
    return html`<section class="card unlock-card practice-lock">
      <h2>${lockIcon} ${title}</h2>
      <p>Create a free account, then message us on WhatsApp and we’ll unlock the rest for free.</p>
      <div class="q-actions start"><a class="btn primary" href="#/signup">Create free account</a></div>
    </section>`;
  }
  const links = await freeQuestionLinks(p);
  const wa = Boolean(whatsappLink());
  return html`<section class="card unlock-card practice-lock">
    <h2>${lockIcon} ${title}</h2>
    <p>You’ve done your ${p.limit} free questions. ${wa
      ? html`To unlock the rest for free, send us the mail ID you signed up with${auth.user.email ? html` (<strong>${auth.user.email}</strong>)` : ''} on WhatsApp. It’s already in the message, so just press send.`
      : 'To unlock the rest for free, give your teacher or the site team the mail ID you signed up with.'}</p>
    ${wa ? html`<div class="q-actions start">${practiceButton()}</div>` : ''}
    <p class="small muted">We usually unlock practice within a day. Reload this page once we’ve replied.</p>
    ${links.length ? html`<details class="free-list"><summary>Practise your ${links.length} free question${links.length === 1 ? '' : 's'} again</summary><ul>${links}</ul></details>` : ''}
  </section>`;
}
