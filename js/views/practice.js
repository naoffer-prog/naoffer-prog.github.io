import { html, raw, mount, formatDuration } from '../ui.js';
import { getType, skillList, ZONES, zoneOf } from '../types.js';
import { loadItems } from '../content.js';
import { renderers } from '../renderers.js';
import { recordAttempt, holdAttempt, getAttempts } from '../store.js';
import { itemTitle, difficulties, bookmarks, toggleBookmark, bookmarkIcon } from '../item-meta.js';
import { percent, withAiScores } from '../scoring.js';
import { auth } from '../auth.js';
import { accountsEnabled } from '../config.js';
import { myPractice, canPractise, practiceNote, practiceLockCard, practiceButton } from '../practice-access.js';
import { aiScored, aiScoring } from '../ai.js';
import notFound from './not-found.js';

const EXAM_KEY = 'op.testConditions';

export default async function practice(main, ctx, typeId, number) {
  const type = getType(typeId);
  if (!type || !renderers[type.id]) return notFound(main);
  const [items, attempts, allowed] = await Promise.all([loadItems(type.id), getAttempts().catch(() => []), myPractice()]);
  if (!ctx.alive) return;
  let access = allowed;
  const index = Number(number) - 1;
  const item = items[index];
  if (!item) return notFound(main);
  const zone = ZONES.find((z) => z.id === zoneOf(type));

  if (!canPractise(access, item.id)) {
    const card = await practiceLockCard(access);
    if (!ctx.alive) return;
    mount(main, html`<div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a href="#/practice">Practice Material</a> › <a href="#/practice/${type.id}">${type.name}</a> › Question ${index + 1} of ${items.length}
      </nav>
      <span class="badge">${zone?.name}</span>
      <h1>${type.name}</h1>
      ${card}
      <div class="q-actions start"><a class="btn" href="#/practice/${type.id}">All ${type.name} questions</a></div>
    </div>`);
    return;
  }

  const level = difficulties(items).get(item.id);
  let tries = attempts.filter((a) => a.item_id === item.id).length;

  const prev = index > 0 ? `#/practice/${type.id}/${index}` : null;
  const next = index < items.length - 1 ? `#/practice/${type.id}/${index + 2}` : `#/practice/${type.id}`;
  const open = type.kind !== 'objective'; // speaking & writing run their own timers

  // Each try gets its own cleanup list so "Try again" stops the old audio and microphone.
  let tryCleanups = [];
  let timer = null;
  let tryNumber = 0; // so AI scores for an earlier try don't appear on a new one
  ctx.onCleanup(() => { tryCleanups.forEach((f) => f()); clearInterval(timer); });

  function start() {
    tryNumber += 1;
    tryCleanups.forEach((f) => f());
    tryCleanups = [];
    clearInterval(timer);
    const exam = localStorage.getItem(EXAM_KEY) === '1';

    mount(main, html`
      <div class="wrap">
        <nav class="crumbs" aria-label="Breadcrumb">
          <a href="#/practice">Practice Material</a> › <a href="#/practice/${type.id}">${type.name}</a> › Question ${index + 1} of ${items.length}
        </nav>
        <div class="q-head">
          <div>
            <span class="badge">${zone?.name}</span>
            ${type.isNew ? html`<span class="badge new">New in 2025</span>` : ''}
            <h1>${type.name}</h1>
            <p class="small muted q-meta">Counts towards: ${skillList(type)}${type.human ? ' · Content also marked by a human in the real test' : ''}</p>
          </div>
          <div class="q-tools">
            <label class="switch" title="Audio plays once and the microphone closes after 3 seconds of silence, as in the real test">
              <input type="checkbox" data-act="exam" ${exam ? html`checked` : ''}> Test conditions
            </label>
            ${open ? '' : html`<div class="timer" title="Time on this question. Suggested: ${type.aim}."><span class="sr-only">Time taken</span><span data-clock>0:00</span></div>`}
          </div>
        </div>
        <div class="item-bar">
          <div class="item-bar-left">
            <strong class="item-name">${itemTitle(item, index)}</strong>
            <span class="level level-${level.toLowerCase()}">${level}</span>
            <button type="button" class="bm-btn ${bookmarks().has(item.id) ? 'on' : ''}" data-act="mark" aria-pressed="${bookmarks().has(item.id)}" title="Bookmark this question">${raw(bookmarkIcon(bookmarks().has(item.id)))}<span>${bookmarks().has(item.id) ? 'Bookmarked' : 'Bookmark'}</span></button>
            <span class="small muted" data-tries>${tries ? `Attempted ${tries}×` : 'Not attempted yet'}</span>
            ${practiceNote(access)}
          </div>
          <label class="jump">Question
            <select data-act="jump" aria-label="Go to question">
              ${items.map((it, i) => html`<option value="${i + 1}" ${i === index ? html`selected` : ''}>${i + 1}</option>`)}
            </select>
            <span class="muted">/ ${items.length}</span>
          </label>
        </div>
        <p class="instructions">${type.instructions}</p>
        <details class="tips"><summary>Tips &amp; how it’s scored</summary>
          <ul>${type.tips.map((t) => html`<li>${t}</li>`)}</ul>
          <p class="small"><strong>Scoring:</strong> ${type.scoring}</p>
        </details>
        <div class="card q-body" id="question"></div>
        <div class="q-actions">
          ${prev ? html`<a class="btn" href="${prev}">← Previous</a>` : html`<span></span>`}
          <div class="middle">
            <button type="button" class="btn primary" data-act="submit">Check answer</button>
          </div>
          <a class="btn" href="${next}">${index < items.length - 1 ? 'Next →' : 'All questions'}</a>
        </div>
        <div id="result" aria-live="polite"></div>
      </div>
    `);

    main.querySelector('[data-act="exam"]').addEventListener('change', (e) => {
      localStorage.setItem(EXAM_KEY, e.target.checked ? '1' : '0');
      start();
    });
    main.querySelector('[data-act="jump"]').addEventListener('change', (e) => {
      location.hash = `#/practice/${type.id}/${e.target.value}`;
    });
    main.querySelector('[data-act="mark"]').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const on = toggleBookmark(item.id);
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
      mount(btn, html`${raw(bookmarkIcon(on))}<span>${on ? 'Bookmarked' : 'Bookmark'}</span>`);
    });

    const startedAt = Date.now();
    const clock = main.querySelector('[data-clock]');
    if (clock) timer = setInterval(() => { clock.textContent = formatDuration(Date.now() - startedAt); }, 1000);

    const submitBtn = main.querySelector('[data-act="submit"]');
    let state = 'open';
    let controller = null;

    async function submit() {
      if (state === 'done') { start(); return; }
      if (state !== 'open') return;
      state = 'checking';
      submitBtn.disabled = true;
      submitBtn.textContent = 'Checking…';
      clearInterval(timer);
      const markFirst = controller.finish ? await controller.finish() : false;
      if (!ctx.alive) return;
      if (markFirst === true) {
        state = 'open';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Check answer';
        return;
      }
      tryCleanups.forEach((f) => f()); // stop audio and release the microphone
      tryCleanups = [];
      const response = controller.response();
      const result = controller.score(response);
      controller.reveal(result, response);
      state = 'done';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Try again';
      showResult(result, controller);
      tries += 1;
      const triesEl = main.querySelector('[data-tries]');
      if (triesEl) triesEl.textContent = `Attempted ${tries}×`;
      main.querySelector('#result').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      const scoreOf = (r) => ({
        score: r.score,
        max_score: r.max || 1,
        response: type.kind === 'speaking'
          ? { transcript: response.transcript, traits: r.traits.map((t) => [t.key, t.score]) }
          : type.kind === 'writing' ? { words: response.trim().split(/\s+/).filter(Boolean).length, traits: r.traits.map((t) => [t.key, t.score]) }
            : response,
      });
      const attempt = { item_id: item.id, item_type: type.id, duration_ms: Date.now() - startedAt, ...scoreOf(result) };
      // Some answers score 0 whatever the AI thinks (wrong length, say), so don't use one up on them.
      if (!aiScored(type) || result.skipAi || !auth.user) {
        const saving = recordAttempt(attempt);
        if (!result.skipAi) aiScoring(main.querySelector('#ai-scoring'), { answers: [{ type, item, response }], isCurrent: () => ctx.alive });
        await Promise.all([saving, countFree()]);
        return;
      }
      const finish = holdAttempt(attempt);
      const thisTry = tryNumber;
      const scoring = aiScoring(main.querySelector('#ai-scoring'), {
        answers: [{ type, item, response }],
        isCurrent: () => ctx.alive && tryNumber === thisTry,
        onScores: ([scores]) => {
          const scored = withAiScores(result, scores);
          controller.rescore(scored, response);
          mount(main.querySelector('#score-head'), scoreHead(scored, true));
        },
      }).catch((e) => { console.warn('AI scoring failed', e); return null; })
        .then((list) => finish(list?.[0] ? scoreOf(withAiScores(result, list[0])) : {}));
      await Promise.all([countFree(), scoring]);
    }

    const qctx = { exam, onCleanup: (fn) => tryCleanups.push(fn), autoSubmit: () => submit(), restart: start };
    controller = renderers[type.id](main.querySelector('#question'), item, qctx);
    submitBtn.addEventListener('click', submit);
  }

  /** Counts this question towards the free ones, and says so when they run out. */
  async function countFree() {
    if (access.unlimited || access.used.has(item.id)) return;
    access = await myPractice();
    if (!ctx.alive || access.unlimited) return;
    const note = main.querySelector('[data-free-note]');
    if (note) note.textContent = `${access.used.size} of ${access.limit} free questions used`;
    const box = main.querySelector('#free-left');
    if (!box || !access.reached) return;
    mount(box, html`<div class="card unlock-card practice-lock">
      <h2>That was your last free question</h2>
      <p>${auth.user
        ? 'You can repeat your free questions any time. To unlock the rest for free, send us your mail ID on WhatsApp. It’s already in the message.'
        : 'Create a free account, then message us on WhatsApp and we’ll unlock the rest for free.'}</p>
      <div class="q-actions start">${auth.user ? practiceButton() : html`<a class="btn primary" href="#/signup">Create free account</a>`}</div>
    </div>`);
  }

  function scoreHead(result, byAi) {
    const pct = percent(result.score, result.max);
    const verdict = result.max === 0 ? 'Not scored'
      : result.score === result.max ? 'Full marks' : result.score === 0 ? 'No marks this time' : 'Partly right';
    const estimate = type.kind !== 'objective';
    const note = !estimate ? type.scoring
      : byAi ? 'Scored by AI and by what we can measure in your browser.'
        : `Scored on the traits we can measure in your browser.${aiScored(type) ? '' : ' Traits marked “—” aren’t counted.'}`;
    return html`
        <div class="result-head">
          <span class="result-score">${result.score}/${result.max}</span>
          <span class="result-label">${verdict} · ${pct}%${estimate ? ' · practice estimate' : ''}</span>
        </div>
        <p class="small muted">${note}</p>`;
  }

  function showResult(result, controller) {
    const guestNote = !auth.user && accountsEnabled
      ? html`<p class="small muted">Saved in this browser. <a href="#/login">Create a free account</a> to keep your progress on any device.</p>`
      : '';
    mount(main.querySelector('#result'), html`
      <div class="card result">
        <div id="score-head">${scoreHead(result, false)}</div>
        ${item.explanation ? html`<p><strong>Why:</strong> ${item.explanation}</p>` : ''}
        ${controller.transcript ? html`<details><summary>Show transcript</summary><p class="transcript">${controller.transcript}</p></details>` : ''}
        ${guestNote}
      </div>
      <div id="ai-scoring"></div>
      <div id="free-left"></div>
    `);
  }

  start();
}
