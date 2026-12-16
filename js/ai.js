// AI scoring for speaking and writing practice (config.aiScoring).
//
// The ai-feedback Edge Function on Supabase asks Google Gemini, so the AI key
// never reaches the browser. It gets the question id and the student's answer
// as text: never their name, email address, mobile number or voice recording.
// Students agree once (18 or over), and the database limits how many they get.
//
// Reading, listening, Read Aloud, Repeat Sentence and Answer Short Question
// don't use it: they are already marked word by word in the browser.

import { config, accountsEnabled } from './config.js';
import { auth, rest, callFunction } from './auth.js';
import { html, mount } from './ui.js';

const AI_TYPES = new Set(['di', 'rl', 'sgd', 'rts', 'swt', 'sst', 'essay']);

export const aiOn = () => Boolean(config.aiScoring && accountsEnabled);
export const aiScored = (type) => aiOn() && AI_TYPES.has(type.id);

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
  const names = type.kind === 'speaking' ? ['content'] : type.traits.filter((t) => t.key !== 'form').map((t) => t.name.toLowerCase());
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
};

/** The finished card: each AI score, and nothing but scores. */
export function scoresView(type, scores, left, late) {
  const traits = type.traits.filter((t) => Number.isFinite(scores[t.key]));
  return html`${head}
    <ul class="ai-traits">${traits.map((t) => html`<li>${t.name} <strong>${scores[t.key]}/${t.max}</strong></li>`)}</ul>
    <p>These are now part of your score above.${late ? ' They’ll count towards your progress from your next answer.' : ''}</p>
    <p class="small muted">AI scores are practice estimates and can be wrong.${type.kind === 'speaking' ? ' The AI reads the recognised words, so it can’t score pronunciation.' : ''}${Number.isFinite(left) ? ` ${left} left today.` : ''} <button type="button" class="link-btn" data-ai="off">Turn off AI scoring</button></p>`;
}

/**
 * Scores one finished answer and shows the AI card in el. onScores(scores) is
 * called when they arrive. Resolves with the scores, or with null as soon as
 * it's clear there won't be any without the student doing something first.
 * isCurrent() is false once the student has moved on or tries again.
 */
export async function aiScoring(el, { type, item, response, isCurrent, onScores }) {
  if (!aiScored(type) || !el) return null;
  const show = (content) => { if (isCurrent()) mount(el, html`<section class="card ai-card" aria-live="polite">${content}</section>`); };
  const on = (act, fn) => el.querySelector(`[data-ai="${act}"]`)?.addEventListener('click', fn);

  if (!auth.user) {
    show(html`${head}<p><a href="#/login">Sign in</a> to have AI score your ${traitNames(type)}.</p>`);
    return null;
  }
  const answer = answerText(type, response).slice(0, 4000);
  if (!answer) {
    show(html`${head}<p class="muted">${type.kind === 'speaking' ? 'There’s no text of your answer for the AI to score. Use Chrome or Edge with your microphone on.' : 'Write an answer first, then AI will score it.'}</p>`);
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
    show(html`${head}<p class="ai-wait"><span class="ai-dots" aria-hidden="true"></span> Scoring your ${traitNames(type)}…</p>`);
    let code = 'failed';
    try {
      const { status: http, data } = await callFunction('ai-feedback', { type: type.id, item_id: item.id, answer });
      if (Number.isFinite(data?.left)) st.left = data.left;
      if (http === 200 && data?.scores) {
        if (isCurrent()) onScores(data.scores);
        show(scoresView(type, data.scores, data.left, late));
        if (isCurrent()) on('off', turnOff);
        return data.scores;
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
      <p>Let AI score your writing and longer speaking answers, for free. For this question it scores ${traitNames(type)}.</p>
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
