// AI scoring for speaking and writing, in practice and mock tests (config.aiScoring).
//
// The ai-feedback Edge Function on Supabase asks Google Gemini, so the AI key
// never reaches the browser. It gets the question id and the student's answer
// as text: never their name, email address, mobile number or voice recording.
// Pronunciation is estimated from which words speech recognition understood and
// how sure it was. Students agree once (18 or over), and the database limits how
// many requests they get; a whole mock test is one request.
//
// Reading, listening and Answer Short Question don't use it: they are already
// marked exactly in the browser, and so is the content of Read Aloud and
// Repeat Sentence.

import { config, accountsEnabled } from './config.js';
import { auth, rest, callFunction } from './auth.js';
import { html, mount } from './ui.js';

const SPOKEN = ['content', 'pronunciation'];
const AI_TRAITS = { ra: ['pronunciation'], rs: ['pronunciation'], di: SPOKEN, rl: SPOKEN, sgd: SPOKEN, rts: SPOKEN };
const MAX_ANSWERS = 12; // in one request; the same limit is in the function

/** The traits AI scores for a question type. */
export const aiTraits = (type) => type.traits?.filter((t) => (type.kind === 'writing' ? t.key !== 'form' : AI_TRAITS[type.id]?.includes(t.key))) ?? [];

export const aiOn = () => Boolean(config.aiScoring && accountsEnabled);
export const aiScored = (type) => aiOn() && aiTraits(type).length > 0;

/** The student's answer as plain text for the AI, or '' if there is nothing to score. */
export function answerText(type, r) {
  return String((type.kind === 'speaking' ? r?.transcript : r) ?? '').trim();
}

let statusFor = null; // { user, data } so the status is asked for once per visit

async function status() {
  if (statusFor?.user !== auth.user.id) statusFor = { user: auth.user.id, data: await rest('rpc/ai_status', { method: 'POST', body: {} }) };
  return statusFor.data;
}

const PROBLEMS = {
  daily: 'You’ve used today’s AI scores. You’ll get more tomorrow.',
  site_daily: 'All of today’s free AI scores have been used. Please try again tomorrow.',
  site_busy: 'Lots of students are using AI scoring right now. Please try again in a minute.',
  region: 'AI scoring isn’t available in your country yet.',
  signed_out: 'Please sign in again to get AI scores.',
};
const RETRY = new Set(['site_busy', 'failed']);

const head = html`<h2 class="ai-title"><span class="ai-mark" aria-hidden="true">AI</span> Scoring</h2>`;
const traitNames = (type) => {
  const names = aiTraits(type).map((t) => t.name.toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
};

const PRONUNCIATION_NOTE = 'Pronunciation shows how clearly speech recognition understood you. The AI doesn’t hear your voice.';
const offButton = (left) => html`${Number.isFinite(left) ? ` ${left} left today.` : ''} <button type="button" class="link-btn" data-ai="off">Turn off AI scoring</button>`;

/** The finished card: each AI score, and nothing but scores. */
export function scoresView(type, scores, left, late) {
  const traits = aiTraits(type).filter((t) => Number.isFinite(scores[t.key]));
  return html`${head}
    <ul class="ai-traits">${traits.map((t) => html`<li>${t.name} <strong>${scores[t.key]}/${t.max}</strong></li>`)}</ul>
    <p>These are now part of your score above.${late ? ' They’ll count towards your progress from your next answer.' : ''}</p>
    <p class="small muted">AI scores are practice estimates and can be wrong.${type.kind === 'speaking' ? ` ${PRONUNCIATION_NOTE}` : ''}${offButton(left)}</p>`;
}

/** The finished card under a mock test report. */
export function mockScoresView(count, left) {
  return html`${head}
    <p>AI scored ${count} speaking and writing answer${count === 1 ? '' : 's'}. The scores are now in this report.</p>
    <p class="small muted">AI scores are practice estimates and can be wrong. ${PRONUNCIATION_NOTE}${offButton(left)}</p>`;
}

/**
 * Scores finished answers ([{ type, item, response }]) and shows the AI card in
 * el. onScores(list) is called when they arrive, in the same order, with null
 * for answers that had no text. Resolves with that list, or with null as soon
 * as it's clear there won't be one without the student doing something first.
 * isCurrent() is false once the student has moved on or tries again.
 * mock: true for the answers of a whole mock test.
 */
export async function aiScoring(el, { answers, mock = false, isCurrent, onScores }) {
  if (!el || !answers.length || !answers.every((a) => aiScored(a.type))) return null;
  const { type } = answers[0];
  const what = mock ? 'speaking and writing answers' : traitNames(type);
  const show = (content) => { if (isCurrent()) mount(el, html`<section class="card ai-card" aria-live="polite">${content}</section>`); };
  const on = (act, fn) => el.querySelector(`[data-ai="${act}"]`)?.addEventListener('click', fn);

  if (!auth.user) {
    show(html`${head}<p><a href="#/login">Sign in</a> to have AI score your ${what}.</p>`);
    return null;
  }
  const texts = answers.map((a) => answerText(a.type, a.response).slice(0, 4000));
  const body = answers.map((a, i) => ({
    type: a.type.id, item_id: a.item.id, answer: texts[i], ...(a.response?.confidence ? { confidence: a.response.confidence } : {}),
  })).filter((a) => a.answer);
  if (!body.length) {
    show(html`${head}<p class="muted">${mock || type.kind === 'speaking' ? 'There are no recognised words for the AI to score. Use Chrome or Edge with your microphone on.' : 'Write an answer first, then AI will score it.'}</p>`);
    return null;
  }

  let st;
  try { st = await status(); } catch (e) { console.warn('AI scoring is unavailable', e); return null; }

  async function turnOff() {
    try {
      await rest('rpc/ai_agree', { method: 'POST', body: { agree: false } });
      st.agreed = false;
      askToAgree();
    } catch { /* the card stays, so they can try again */ }
  }

  async function ask(late) {
    show(html`${head}<p class="ai-wait"><span class="ai-dots" aria-hidden="true"></span> Scoring your ${what}…</p>`);
    let code = 'failed';
    try {
      const { status: http, data } = await callFunction('ai-feedback', mock ? { answers: body.slice(0, MAX_ANSWERS) } : body[0]);
      if (Number.isFinite(data?.left)) st.left = data.left;
      const got = mock ? data?.results : data?.scores && [data.scores];
      if (http === 200 && got) {
        let n = 0;
        const list = texts.map((t) => (t ? got[n++] ?? null : null));
        if (isCurrent()) onScores(list);
        show(mock ? mockScoresView(got.length, data.left) : scoresView(type, data.scores, data.left, late));
        if (isCurrent()) on('off', turnOff);
        return list;
      }
      code = data?.error ?? 'failed';
    } catch (e) { console.warn('AI scoring failed', e); }
    if (code === 'agree') { st.agreed = false; askToAgree(); return null; }
    show(html`${head}<p>${PROBLEMS[code] ?? 'We couldn’t get AI scores this time. Your practice estimate is saved.'}</p>
      ${RETRY.has(code) || !PROBLEMS[code] ? html`<button type="button" class="btn" data-ai="ask">Try again</button>` : ''}`);
    if (isCurrent()) on('ask', () => ask(true));
    return null;
  }

  function askToAgree() {
    if (!isCurrent()) return;
    show(html`${head}
      <p>Let AI score your speaking and writing, for free. ${mock ? 'It will add its scores to this report.' : `For this question it scores ${what}.`}</p>
      <p class="small">Your answer’s text goes to Google Gemini. We don’t send your name, email, mobile number or voice. Google may use the text to improve its products, and people may read it, so don’t put personal details in your answers. <a href="#/privacy">Privacy</a></p>
      <label class="ai-agree"><input type="checkbox" data-ai-tick> <span>I’m 18 or over, I don’t live in the EEA, the UK or Switzerland, and I agree to this.</span></label>
      <button type="button" class="btn primary" data-ai="agree" disabled>Turn on AI scoring</button>
      <p class="small ai-problem" data-ai-error></p>`);
    const tick = el.querySelector('[data-ai-tick]');
    const btn = el.querySelector('[data-ai="agree"]');
    tick.addEventListener('change', () => { btn.disabled = !tick.checked; });
    on('agree', async () => {
      btn.disabled = true;
      try {
        await rest('rpc/ai_agree', { method: 'POST', body: { agree: true } });
        st.agreed = true;
        ask(true);
      } catch {
        btn.disabled = false;
        el.querySelector('[data-ai-error]').textContent = 'That didn’t work. Please try again.';
      }
    });
  }

  if (!st.region_ok) { show(html`${head}<p class="muted">${PROBLEMS.region}</p>`); return null; }
  if (!st.agreed) { askToAgree(); return null; }
  return ask(false);
}
