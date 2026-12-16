// Mock tests: numbered full and section tests, one question of each type in
// real-test order, under test conditions (audio plays once, no going back,
// timed answers), with a score report at the end. Tests can be locked until
// an admin unlocks them for the student (see mocks.js).

import { html, mount, formatDuration } from '../ui.js';
import { TYPES, sectionName } from '../types.js';
import { renderers } from '../renderers.js';
import { recordAttempt, holdAttempt } from '../store.js';
import { skillEstimates, percent, withAiScores } from '../scoring.js';
import { aiScored, aiScoring } from '../ai.js';
import { auth, friendlyError } from '../auth.js';
import { skillPanel } from './dashboard.js';
import {
  MOCK_KINDS, mockCounts, mockPlan, mockId, myMockAccess, canTake, whatsappButton, unlockSteps,
  saveMockResult, holdMockResult, getMockResults, parseMockId, mockTitle, mocksComingSoon, lockIcon,
} from '../mocks.js';

/** Shown instead of the mock test pages while accounts are off. */
function comingSoon(main, title) {
  mount(main, html`<div class="wrap">
    <h1>${title}</h1>
    <section class="card unlock-card coming-soon">
      <h2>${lockIcon} Mock tests are coming soon</h2>
      <p>Full and section mock tests, timed like the real test with a score report at the end, are on their way. Every practice question and template is free to use now.</p>
      <div class="q-actions start"><a class="btn primary" href="#/practice">Practise questions</a>${whatsappButton('Ask us on WhatsApp', '', 'help')}</div>
    </section>
  </div>`);
}

// Remembered between visits in this tab.
let lastKind = 'full';
let resultsKind = 'all';

const SKILL_COLS = [['overall', 'Overall'], ['speaking', 'Speaking'], ['writing', 'Writing'], ['reading', 'Reading'], ['listening', 'Listening']];

/** Test results: every finished mock test, newest first. Route: #/mock/results */
export async function mockResults(main, ctx) {
  if (mocksComingSoon()) { comingSoon(main, 'Test results'); return; }
  let rows = [];
  let error = null;
  try { rows = await getMockResults(); } catch (e) { error = e; }
  if (!ctx.alive) return;

  function show() {
    const shown = rows.filter((r) => resultsKind === 'all' || parseMockId(r.mock_id)?.kind.id === resultsKind);
    const fulls = rows.filter((r) => parseMockId(r.mock_id)?.kind.id === 'full' && r.scores?.overall).slice(0, 3);
    const avg = fulls.length ? Math.round(fulls.reduce((s, r) => s + r.scores.overall, 0) / fulls.length) : null;
    mount(main, html`<div class="wrap">
      <h1>Test results</h1>
      <p class="instructions">Every mock test you’ve finished, newest first.</p>
      ${error ? html`<div class="notice error"><p>Couldn’t load your results: ${friendlyError(error)}</p></div>` : ''}
      <div class="stats">
        <div class="stat"><div class="stat-label">Mock tests finished</div><div class="stat-value">${rows.length}</div></div>
        <div class="stat"><div class="stat-label">Estimated score</div><div class="stat-value">${avg ?? '—'}</div><div class="stat-note">${avg ? `average of your last ${fulls.length} full mock test${fulls.length === 1 ? '' : 's'}` : 'finish a full mock test to see this'}</div></div>
      </div>
      <div class="chips" role="group" aria-label="Show results for">
        ${[['all', 'All'], ...MOCK_KINDS.map((k) => [k.id, k.name])].map(([id, label]) => html`<button type="button" class="chip-btn ${resultsKind === id ? 'active' : ''}" data-kind="${id}" aria-pressed="${resultsKind === id}">${label}</button>`)}
      </div>
      ${shown.length ? html`<section class="card"><div class="table-wrap"><table class="data">
        <thead><tr><th>Date</th><th>Test</th><th class="num">Answered</th>${SKILL_COLS.map(([, l]) => html`<th class="num">${l}</th>`)}<th class="num">Time</th></tr></thead>
        <tbody>${shown.map((r) => html`<tr>
          <td class="nowrap">${new Date(r.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
          <td>${mockTitle(r.mock_id)}</td>
          <td class="num">${r.answered}/${r.total}</td>
          ${SKILL_COLS.map(([k]) => html`<td class="num">${r.scores?.[k] ?? '—'}</td>`)}
          <td class="num">${r.duration_ms ? formatDuration(r.duration_ms) : '—'}</td>
        </tr>`)}</tbody>
      </table></div>
      <p class="small muted">Scores are practice estimates on the 10–90 scale. “—” means the test didn’t include enough questions for that skill.</p></section>`
        : html`<div class="card empty-list"><p>No ${resultsKind === 'all' ? '' : `${MOCK_KINDS.find((k) => k.id === resultsKind)?.name} `}mock test results yet.</p><a class="btn primary" href="#/mock">Take a mock test</a></div>`}
    </div>`);
    main.querySelector('.chips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (b) { resultsKind = b.dataset.kind; show(); }
    });
  }
  show();
}

export default async function mock(main, ctx) {
  if (mocksComingSoon()) { comingSoon(main, 'Mock tests'); return; }
  mount(main, html`<div class="wrap"><h1>Mock tests</h1><p class="muted">Loading your mock tests…</p></div>`);
  let accessError = null;
  const [counts, access, past] = await Promise.all([
    mockCounts(),
    myMockAccess().catch((e) => { accessError = e; return new Set(); }),
    getMockResults().catch(() => []),
  ]);
  if (!ctx.alive) return;
  const lastResult = new Map();
  for (const r of past) if (!lastResult.has(r.mock_id)) lastResult.set(r.mock_id, r);
  showList();

  function unlockedCount(kindId) {
    if (access === 'all') return counts[kindId];
    let n = 0;
    for (let i = 1; i <= counts[kindId]; i += 1) if (access.has(mockId(kindId, i))) n += 1;
    return n;
  }

  function banner() {
    if (accessError) {
      return html`<div class="notice error"><p>Couldn’t check which mock tests are unlocked for you: ${friendlyError(accessError)} Please reload the page.</p></div>`;
    }
    if (access === 'all') return '';
    const total = MOCK_KINDS.reduce((sum, k) => sum + unlockedCount(k.id), 0);
    if (!auth.user) {
      return html`<section class="card unlock-card">
        <h2>${lockIcon} Create a free account to unlock mock tests</h2>
        <p>For mock tests, create an account, then message us and we’ll unlock them for you.</p>
        <a class="btn primary" href="#/signup">Create free account</a>
      </section>`;
    }
    if (total === 0) {
      return html`<section class="card unlock-card">
        <h2>${lockIcon} Your mock tests are locked</h2>
        <p>Our team unlocks mock tests for each student. Here’s how to get yours:</p>
        ${unlockSteps()}
        <div class="q-actions start">${whatsappButton()}<a class="btn" href="#/practice">Practise questions meanwhile</a></div>
      </section>`;
    }
    return html`<div class="notice info unlock-note"><p>You have <strong>${total}</strong> mock test${total === 1 ? '' : 's'} unlocked. Need more?</p>${whatsappButton('Ask on WhatsApp', 'small')}</div>`;
  }

  function showList() {
    const kind = MOCK_KINDS.find((k) => k.id === lastKind) ?? MOCK_KINDS[0];
    const n = counts[kind.id];
    // The tests this student can take come first, so they aren't lost among the locked ones.
    const all = Array.from({ length: n }, (_, i) => i + 1);
    const isOpen = (num) => canTake(access, mockId(kind.id, num));
    const numbers = [...all.filter(isOpen), ...all.filter((num) => !isOpen(num))];
    mount(main, html`
      <div class="wrap">
        <h1>Mock tests</h1>
        <p class="instructions">Take a full mock test or one section at a time, under test conditions, with a score report at the end.</p>
        ${banner()}
        <div class="chips mock-kinds" role="group" aria-label="Kind of mock test">
          ${MOCK_KINDS.map((k) => html`<button type="button" class="chip-btn ${k.id === kind.id ? 'active' : ''}" data-kind="${k.id}" aria-pressed="${k.id === kind.id}">
            ${k.name}${access === 'all' ? '' : html` <span class="chip-count">${unlockedCount(k.id)}/${counts[k.id]}</span>`}</button>`)}
        </div>
        <p class="small muted">${kind.note}</p>
        ${n ? html`<ul class="mock-list">
          ${numbers.map((num) => {
            const id = mockId(kind.id, num);
            const open = canTake(access, id);
            const last = lastResult.get(id);
            return html`<li class="mock-item ${open ? '' : 'locked'}">
              <span class="mi-num">${num}</span>
              <span class="mi-text"><span class="mi-title">${kind.short} ${num}</span>
                <span class="small muted">${last ? `Taken ${new Date(last.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}${last.scores?.overall ? ` · overall ${last.scores.overall}` : ''}` : (open ? 'Not taken yet' : 'Locked')}</span></span>
              ${open
                ? html`<button type="button" class="btn ${last ? '' : 'primary'} small" data-start="${num}">${last ? 'Take again' : 'Take test'}</button>`
                : html`<span class="mi-locked">${lockIcon} Locked</span>`}
            </li>`;
          })}
        </ul>` : html`<p class="muted">No tests here yet: every question type in this section needs at least one question.</p>`}
        <details class="card conditions">
          <summary>Test conditions</summary>
          <ul>
            <li>Audio plays once. There is no replay.</li>
            <li>Speaking: preparation time, then a tone. The microphone closes after 3 seconds of silence, or if you don’t start within 3 seconds.</li>
            <li>Writing has a countdown. When time is up, your answer is locked.</li>
            <li>You can’t go back to an earlier question.</li>
          </ul>
          <p class="small muted">Use a quiet room and headphones with a microphone. Chrome or Edge on a computer works best.</p>
        </details>
      </div>
    `);
    main.querySelector('.mock-kinds').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-kind]');
      if (!btn) return;
      lastKind = btn.dataset.kind;
      showList();
    });
    main.querySelector('.mock-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-start]');
      if (btn && canTake(access, mockId(kind.id, Number(btn.dataset.start)))) run(kind, Number(btn.dataset.start));
    });
  }

  async function run(kind, number) {
    const title = `${kind.short} ${number}`;
    const plan = await mockPlan(kind, number);
    if (!ctx.alive) return;
    const results = [];
    const startedAt = Date.now();
    let step = 0;
    let cleanups = [];
    let clock = null;
    ctx.onCleanup(() => { cleanups.forEach((f) => f()); clearInterval(clock); });

    function showStep() {
      cleanups.forEach((f) => f());
      cleanups = [];
      const { type, item } = plan[step];
      mount(main, html`
        <div class="wrap">
          <div class="mock-bar">
            <span><strong>${title}</strong>${kind.id === 'full' ? ` · ${sectionName(type.section)}` : ''}</span>
            <span>Question ${step + 1} of ${plan.length}</span>
            <span class="timer"><span class="sr-only">Time elapsed</span><span data-clock>${formatDuration(Date.now() - startedAt)}</span></span>
          </div>
          <div class="meter thin mock-progress"><div class="meter-fill" data-pct="${Math.round((step / plan.length) * 100)}"></div></div>
          <h1 class="mock-title">${type.name}</h1>
          <p class="instructions">${type.instructions}</p>
          <div class="card q-body" id="question"></div>
          <div class="q-actions">
            <button type="button" class="btn danger" data-act="quit">End test</button>
            <button type="button" class="btn primary" data-act="next">${step === plan.length - 1 ? 'Finish test' : 'Next →'}</button>
          </div>
        </div>
      `);
      const clockEl = main.querySelector('[data-clock]');
      clearInterval(clock);
      clock = setInterval(() => { clockEl.textContent = formatDuration(Date.now() - startedAt); }, 1000);

      const qctx = { exam: true, onCleanup: (fn) => cleanups.push(fn) };
      const controller = renderers[type.id](main.querySelector('#question'), item, qctx);
      const nextBtn = main.querySelector('[data-act="next"]');
      let busy = false;
      nextBtn.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        nextBtn.disabled = true;
        const label = nextBtn.textContent;
        nextBtn.textContent = 'Saving…';
        const markFirst = controller.finish ? await controller.finish() : false;
        if (!ctx.alive) return;
        if (markFirst === true) {
          busy = false;
          nextBtn.disabled = false;
          nextBtn.textContent = label;
          return;
        }
        const response = controller.response();
        const result = controller.score(response);
        const entry = { type, item, result, response };
        results.push(entry);
        const attempt = { item_id: item.id, item_type: type.id, duration_ms: null, mock: true, ...scoreOf(entry) };
        // Speaking and writing wait for the AI, which scores them together at the end.
        if (auth.user && aiScored(type) && !result.skipAi) entry.finish = holdAttempt(attempt);
        else recordAttempt(attempt);
        step += 1;
        if (step < plan.length) showStep(); else report();
      });
      main.querySelector('[data-act="quit"]').addEventListener('click', () => {
        if (confirm('End the test now? Questions you’ve answered so far will still be scored.')) report();
      });
    }

    function scoreOf({ type, result, response }) {
      return {
        score: result.score,
        max_score: result.max || 1,
        response: type.kind === 'objective' ? response : { mock: true, traits: result.traits?.map((t) => [t.key, t.score]) },
      };
    }

    const estimates = () => skillEstimates(results.map((r) => ({ item_type: r.type.id, score: r.result.score, max_score: r.result.max || 1 })), TYPES, 1);
    const scoresRow = () => {
      const est = estimates();
      return { scores: Object.fromEntries(['overall', 'speaking', 'writing', 'reading', 'listening'].map((s) => [s, est[s].estimate ?? null])) };
    };

    /** Saves the test now if nothing is waiting for AI, or else once the AI has scored it or the student leaves. */
    function saveTest(took) {
      const row = { mock_id: mockId(kind.id, number), answered: results.length, total: plan.length, duration_ms: took, ...scoresRow() };
      const note = () => lastResult.set(row.mock_id, { ...row, ...scoresRow(), created_at: new Date().toISOString() });
      note();
      const waiting = results.filter((r) => r.finish);
      if (!waiting.length) { saveMockResult(row); return null; }
      const finishRow = holdMockResult(row);
      let saved = false;
      const save = () => {
        if (saved) return;
        saved = true;
        waiting.forEach((r) => r.finish(scoreOf(r)));
        finishRow(scoresRow());
        note();
      };
      ctx.onCleanup(save);
      return { waiting, save };
    }

    let reported = false;
    function report() {
      cleanups.forEach((f) => f());
      cleanups = [];
      clearInterval(clock);
      if (reported) return;
      reported = true;
      const took = Date.now() - startedAt;
      const ai = results.length ? saveTest(took) : null;
      mount(main, html`
        <div class="wrap">
          <h1>Your mock test report</h1>
          <p class="instructions">${title} · ${results.length} of ${plan.length} questions answered · ${formatDuration(took)}</p>
          <div id="ai-scoring"></div>
          <div id="mock-estimate"></div>
          <section class="card">
            <h2>Question by question</h2>
            <div class="table-wrap"><table class="data">
              <thead><tr><th>Question type</th><th class="num">Score</th><th class="num">%</th><th></th></tr></thead>
              <tbody id="mock-rows"></tbody>
            </table></div>
          </section>
          <div class="q-actions">
            <a class="btn" href="#/mock/results">All my test results</a>
            <button type="button" class="btn primary" data-act="again">Back to mock tests</button>
          </div>
        </div>
      `);
      const showScores = () => {
        mount(main.querySelector('#mock-estimate'), skillPanel(estimates(), { title: 'Mock test estimate' }));
        mount(main.querySelector('#mock-rows'), html`${results.map((r) => html`<tr>
          <td>${r.type.name}${r.byAi ? html` <span class="ai-mark" title="Scored with AI">AI</span>` : ''}</td>
          <td class="num">${r.result.score}/${r.result.max}</td>
          <td class="num">${percent(r.result.score, r.result.max)}%</td>
          <td><a class="small" href="#/practice/${r.type.id}">Practise</a></td>
        </tr>`)}`);
      };
      showScores();
      main.querySelector('[data-act="again"]').addEventListener('click', () => { ai?.save(); showList(); });
      window.scrollTo(0, 0);
      if (!ai) return;
      const card = main.querySelector('#ai-scoring');
      aiScoring(card, {
        answers: ai.waiting,
        mock: true,
        isCurrent: () => ctx.alive && card.isConnected,
        onScores: (list) => {
          ai.waiting.forEach((r, i) => {
            if (!list[i]) return;
            r.result = withAiScores(r.result, list[i]);
            r.byAi = true;
          });
          showScores();
          ai.save();
        },
      }).catch((e) => console.warn('AI scoring failed', e));
    }

    if (!plan.length) {
      mount(main, html`<div class="wrap"><div class="notice error"><p>Couldn’t load the questions. Please reload and try again.</p></div></div>`);
      return;
    }
    showStep();
  }
}
