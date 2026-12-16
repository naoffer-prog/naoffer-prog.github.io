// AI suggestions under each practice result (config.aiSuggestions).
//
// The ai-feedback Edge Function on Supabase asks Google Gemini, so the AI key
// never reaches the browser. It gets the question id and the student's answer
// as text: never their name, email address, mobile number or voice recording.
// Students agree once (18 or over), and the database limits how many they get.

import { config, accountsEnabled } from './config.js';
import { auth, rest, callFunction } from './auth.js';
import { html, mount, LETTERS } from './ui.js';
import { hiwTokens } from './parse.js';

export const aiOn = () => Boolean(config.aiSuggestions && accountsEnabled);

/** The student's answer as plain text for the AI, or '' if there is nothing to look at. */
export function answerText(type, item, r) {
  if (type.kind === 'speaking') return String(r?.transcript ?? '').trim();
  if (type.kind === 'writing' || type.id === 'wfd') return String(r ?? '').trim();
  const list = Array.isArray(r) ? r : [];
  if (type.id === 'ro') return list.map((i, n) => `${n + 1}. ${item.paragraphs[i]}`).join('\n');
  if (type.id === 'hiw') {
    const tokens = hiwTokens(item.text);
    return list.length ? `Words clicked: ${list.map((i) => tokens[i]?.text).join(', ')}` : '';
  }
  if (item.options) return list.map((i) => `${LETTERS[i]}. ${item.options[i]}`).join('\n');
  return list.some((w) => String(w).trim()) ? list.map((w, i) => `Gap ${i + 1}: ${String(w).trim() || '(left empty)'}`).join('\n') : '';
}

let statusFor = null; // { user, data } so the status is asked for once per visit

async function status() {
  if (statusFor?.user !== auth.user.id) statusFor = { user: auth.user.id, data: await rest('rpc/ai_status', { method: 'POST', body: {} }) };
  return statusFor.data;
}

const PROBLEMS = {
  daily: 'You’ve used today’s AI suggestions. You’ll get more tomorrow.',
  site_daily: 'All of today’s free AI suggestions have been used. Please try again tomorrow.',
  site_busy: 'Lots of students are using AI suggestions right now. Please try again in a minute.',
  region: 'AI suggestions aren’t available in your country yet.',
  signed_out: 'Please sign in again to get AI suggestions.',
};
const RETRY = new Set(['site_busy', 'failed']);
const TRAIT_NAMES = { structure: 'Structure', grammar: 'Grammar', range: 'Linguistic range', vocabulary: 'Vocabulary', spelling: 'Spelling' };

const head = html`<h2 class="ai-title"><span class="ai-mark" aria-hidden="true">AI</span> Suggestions</h2>`;

export function feedbackView(f, left, type) {
  return html`${head}
    <p>${f.summary}</p>
    ${f.traits?.length ? html`<ul class="ai-traits">${f.traits.map((t) => html`<li>${TRAIT_NAMES[t.key] ?? t.key} <strong>${t.score}/${t.max}</strong></li>`)}</ul>` : ''}
    ${f.strengths?.length ? html`<h3>What went well</h3><ul class="checks">${f.strengths.map((s) => html`<li>${s}</li>`)}</ul>` : ''}
    ${f.fixes?.length ? html`<h3>What to fix</h3><ol class="ai-fixes">${f.fixes.map((x) => html`<li><span>${x.issue}</span><span class="ai-fix">${x.fix}</span></li>`)}</ol>` : ''}
    ${f.better ? html`<h3>A better version of your answer</h3><p class="ai-better">${f.better}</p>` : ''}
    ${f.tip ? html`<p><strong>Tip:</strong> ${f.tip}</p>` : ''}
    <p class="small muted">Written by AI, so it can be wrong.${type.kind === 'speaking' ? ' It reads the recognised words, so it can’t judge your pronunciation.' : ''}${Number.isFinite(left) ? ` ${left} left today.` : ''} <button type="button" class="link-btn" data-ai="off">Turn off AI suggestions</button></p>`;
}

/**
 * Shows the AI card in el for one finished answer. Once the student has agreed
 * it runs by itself, except after full marks, when they can ask for it.
 * isCurrent() is false once the student has moved on or tries again.
 */
export async function aiSuggestions(el, { type, item, response, fullMarks, isCurrent }) {
  if (!aiOn() || !el) return;
  const show = (content) => { if (isCurrent()) mount(el, html`<section class="card ai-card" aria-live="polite">${content}</section>`); };
  const on = (act, fn) => el.querySelector(`[data-ai="${act}"]`)?.addEventListener('click', fn);

  if (!auth.user) {
    show(html`${head}<p><a href="#/login">Sign in</a> to get AI suggestions on your answers.</p>`);
    return;
  }
  const answer = answerText(type, item, response).slice(0, 4000);
  if (!answer) {
    show(html`${head}<p class="muted">${type.kind === 'speaking' ? 'There’s no text of your answer for the AI to read. Use Chrome or Edge with your microphone on.' : 'Answer the question first, then you’ll get AI suggestions here.'}</p>`);
    return;
  }

  let st;
  try { st = await status(); } catch (e) { console.warn('AI suggestions are unavailable', e); return; }
  if (!isCurrent()) return;

  async function turnOff() {
    try {
      await rest('rpc/ai_agree', { method: 'POST', body: { agree: false } });
      st.agreed = false;
      askToAgree();
    } catch { /* the card stays, so they can try again */ }
  }

  async function ask() {
    show(html`${head}<p class="ai-wait"><span class="ai-dots" aria-hidden="true"></span> Reading your answer…</p>`);
    let code = 'failed';
    try {
      const { status: http, data } = await callFunction('ai-feedback', { type: type.id, item_id: item.id, answer });
      if (Number.isFinite(data?.left)) st.left = data.left;
      if (http === 200 && data?.feedback) {
        show(feedbackView(data.feedback, data.left, type));
        on('off', turnOff);
        return;
      }
      code = data?.error ?? 'failed';
    } catch (e) { console.warn('AI suggestions failed', e); }
    if (code === 'agree') { st.agreed = false; askToAgree(); return; }
    show(html`${head}<p>${PROBLEMS[code] ?? 'We couldn’t get AI suggestions this time. Your score is saved.'}</p>
      ${RETRY.has(code) || !PROBLEMS[code] ? html`<button type="button" class="btn" data-ai="ask">Try again</button>` : ''}`);
    on('ask', ask);
  }

  function askToAgree() {
    show(html`${head}
      <p>Get free suggestions from AI after each practice question: what went well, what to fix and, for speaking and writing, a better version of your answer.</p>
      <p class="small">Your answer’s text goes to Google Gemini. We don’t send your name, email, mobile number or voice. Google may use the text to improve its products, and people may read it, so don’t put personal details in your answers. <a href="#/privacy">Privacy</a></p>
      <label class="ai-agree"><input type="checkbox" data-ai-tick> <span>I’m 18 or over, I don’t live in the EEA, the UK or Switzerland, and I agree to this.</span></label>
      <button type="button" class="btn primary" data-ai="agree" disabled>Turn on AI suggestions</button>
      <p class="small ai-problem" data-ai-error></p>`);
    const tick = el.querySelector('[data-ai-tick]');
    const btn = el.querySelector('[data-ai="agree"]');
    tick?.addEventListener('change', () => { btn.disabled = !tick.checked; });
    on('agree', async () => {
      btn.disabled = true;
      try {
        await rest('rpc/ai_agree', { method: 'POST', body: { agree: true } });
        st.agreed = true;
        ask();
      } catch {
        btn.disabled = false;
        el.querySelector('[data-ai-error]').textContent = 'That didn’t work. Please try again.';
      }
    });
  }

  if (!st.region_ok) show(html`${head}<p class="muted">${PROBLEMS.region}</p>`);
  else if (!st.agreed) askToAgree();
  else if (fullMarks) {
    show(html`${head}<p>Full marks! You can still ask the AI to explain this question.</p><button type="button" class="btn" data-ai="ask">Get AI suggestions</button>`);
    on('ask', ask);
  } else await ask();
}
