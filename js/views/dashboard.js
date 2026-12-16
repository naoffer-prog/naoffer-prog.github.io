import { html, mount, meter, formatDate } from '../ui.js';
import { SECTIONS, TYPES, SKILLS, SKILL_NAMES, ZONES, getType, zoneOf } from '../types.js';
import { getAttempts, summarize, streak } from '../store.js';
import { percent, skillEstimates } from '../scoring.js';
import { auth } from '../auth.js';
import { accountsEnabled } from '../config.js';
import { loadCounts } from '../content.js';
import { getMockResults, mocksLocked, mocksComingSoon, myMockAccess, whatsappButton, unlockSteps } from '../mocks.js';
import { myPractice, practiceLockCard } from '../practice-access.js';
import { ZONE_ICONS } from './material.js';

export function skillPanel(est, { title = 'Estimated scores', whose = 'your' } = {}) {
  const hero = est.overall.estimate;
  return html`
    <section class="card skills-card" aria-labelledby="skills-h">
      <div class="skills-grid">
        <div class="hero-figure">
          <div class="stat-label" id="skills-h">${title}: overall</div>
          <div class="hero-value ${hero ? '' : 'empty'}">${hero ?? 'Not yet'}</div>
          <div class="stat-note">${hero ? 'out of 90' : 'Answer at least 3 questions in every skill to see this.'}</div>
        </div>
        <div class="skill-tiles">
          ${SKILLS.map((s) => {
            const v = est[s].estimate;
            const pct = v ? Math.round(((v - 10) / 80) * 100) : 0;
            return html`<div class="skill-tile" title="${SKILL_NAMES[s]}: ${v ?? 'not enough answers yet'} (from ${est[s].answers} answers)">
              <div class="skill-row"><span>${SKILL_NAMES[s]}</span><strong>${v ?? '—'}</strong></div>
              ${meter(pct, { label: `${SKILL_NAMES[s]} ${v ?? 'no estimate yet'} out of 90` })}
              <div class="stat-note">${est[s].answers} answer${est[s].answers === 1 ? '' : 's'}</div>
            </div>`;
          })}
        </div>
      </div>
      <p class="small muted">A practice estimate on PTE’s 10–90 scale, based on ${whose} average score in the question types that count towards each skill. Pearson doesn’t publish how marks convert to 10–90, so treat this as a guide, not a prediction.</p>
    </section>`;
}

const EXAM_DATE_KEY = 'op.examDate';
const TARGET_KEY = 'op.targetScore';
const readLocal = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const writeLocal = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* ignore */ } };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** Top of the dashboard: greeting, exam plan, zone progress and key numbers. */
function overview({ attempts, counts, mocksTaken, fullAvg, locked }) {
  const { byType } = summarize(attempts);
  const first = (auth.profile?.full_name || auth.user?.name || '').split(/\s+/)[0];
  const examDate = readLocal(EXAM_DATE_KEY);
  const target = readLocal(TARGET_KEY);
  const daysLeft = examDate ? Math.ceil((new Date(`${examDate}T00:00:00`) - new Date(new Date().toDateString())) / 86400000) : null;
  const nextType = TYPES.find((t) => !byType.has(t.id)) ?? TYPES[0];
  const zoneCard = (z) => {
    const types = TYPES.filter((t) => zoneOf(t) === z.id);
    const total = types.reduce((s, t) => s + (counts[t.id] ?? 0), 0);
    const done = types.reduce((s, t) => s + Math.min(byType.get(t.id)?.items.size ?? 0, counts[t.id] ?? 0), 0);
    return html`<a class="zone-card sec-${types[0].section}" href="#/practice">
      <span class="sec-icon">${ZONE_ICONS[z.id]}</span>
      <span class="zc-name">${z.name}</span>
      <span class="zc-count"><strong>${done}</strong> / ${total}</span>
      <span class="small muted">questions practised</span>
      ${meter(total ? Math.round((done / total) * 100) : 0, { thin: true, label: `${done} of ${total} ${z.name} questions practised` })}
    </a>`;
  };

  return html`
    <section class="card welcome-card">
      <div>
        <h1>${greeting()}${first ? `, ${first}` : ''}</h1>
        <p class="muted">Let’s make every day count.</p>
        <div class="hero-actions">
          <a class="btn primary" href="#/practice/${nextType.id}">Start today’s practice</a>
          ${mocksComingSoon() ? '' : html`<a class="btn" href="#/mock">Take a mock test</a>`}
        </div>
      </div>
      <form class="plan-form" id="plan-form" aria-label="Your exam plan">
        <label>Exam date <input type="date" name="examDate" value="${examDate}"></label>
        <label>Target score
          <select name="target">
            <option value="">Not set</option>
            ${[36, 42, 50, 58, 65, 73, 79, 85, 90].map((v) => html`<option value="${v}" ${String(v) === target ? html`selected` : ''}>${v}</option>`)}
          </select>
        </label>
      </form>
    </section>
    ${locked}
    <div class="zone-cards">${ZONES.map(zoneCard)}</div>
    <div class="stats">
      <div class="stat"><div class="stat-label">Exam countdown</div><div class="stat-value">${daysLeft === null ? '—' : daysLeft < 0 ? 'Done' : daysLeft}</div><div class="stat-note">${daysLeft === null ? 'set your exam date above' : daysLeft < 0 ? 'your exam date has passed' : `day${daysLeft === 1 ? '' : 's'} to go`}</div></div>
      <div class="stat"><div class="stat-label">Mock tests taken</div><div class="stat-value">${mocksTaken}</div><div class="stat-note">${mocksComingSoon() ? 'mock tests coming soon' : html`<a href="#/mock/results">See results</a>`}</div></div>
      <div class="stat"><div class="stat-label">Questions practised</div><div class="stat-value">${attempts.length.toLocaleString()}</div><div class="stat-note"><a href="#/daily">Daily feedback</a></div></div>
      <div class="stat"><div class="stat-label">Target vs estimate</div><div class="stat-value">${target || '—'}${fullAvg ? html` <span class="stat-sub">/ ${fullAvg}</span>` : ''}</div><div class="stat-note">${fullAvg ? 'estimate from your last full mock tests' : mocksComingSoon() ? 'estimate from full mock tests, coming soon' : 'finish a full mock test for an estimate'}</div></div>
    </div>
    <section class="card mic-card">
      <div><h2>Microphone setup</h2><p class="small muted">Check your microphone works before speaking questions and mock tests.</p></div>
      <a class="btn" href="#/mic">Test microphone</a>
    </section>`;
}

export default async function dashboard(main, ctx) {
  let attempts = [];
  let loadError = null;
  let accessSet = 'all';
  const [counts, results, practice] = await Promise.all([
    loadCounts(),
    getMockResults().catch(() => []),
    myPractice(),
    getAttempts().then((a) => { attempts = a; }).catch((e) => { loadError = e.message; }),
    mocksLocked() ? myMockAccess().then((a) => { accessSet = a; }).catch(() => {}) : null,
  ]);
  const practiceLock = practice.reached ? await practiceLockCard(practice) : '';
  if (!ctx.alive) return;
  const fulls = results.filter((r) => r.mock_id?.startsWith('full-') && r.scores?.overall).slice(0, 3);
  const fullAvg = fulls.length ? Math.round(fulls.reduce((s, r) => s + r.scores.overall, 0) / fulls.length) : null;
  const locked = accessSet !== 'all' && accessSet.size === 0 && auth.user
    ? html`<section class="card unlock-card"><h2>Unlock your mock tests</h2><p>Our team unlocks mock tests for each student.</p>${unlockSteps()}<div class="q-actions start">${whatsappButton()}</div></section>`
    : '';
  const top = overview({ attempts, counts, mocksTaken: results.length, fullAvg, locked: html`${practiceLock}${locked}` });

  const wirePlan = () => {
    const form = main.querySelector('#plan-form');
    form?.addEventListener('change', () => {
      writeLocal(EXAM_DATE_KEY, form.examDate.value);
      writeLocal(TARGET_KEY, form.target.value);
      dashboard(main, ctx);
    });
    form?.addEventListener('submit', (e) => e.preventDefault());
  };

  const guestNote = !auth.user && accountsEnabled
    ? html`<div class="notice info"><p>Your progress is saved in this browser only. <a href="#/login">Create a free account</a> to keep it on any device.</p></div>`
    : '';

  if (loadError) {
    mount(main, html`<div class="wrap">${top}<div class="notice error"><p>Couldn’t load your progress: ${loadError}</p></div></div>`);
    wirePlan();
    return;
  }

  if (!attempts.length) {
    mount(main, html`<div class="wrap">
      ${guestNote}
      ${top}
      <div class="card">
        <h2>No answers yet</h2>
        <p>Answer a few questions and your scores, skill estimates and weak spots will appear here.</p>
        <a class="btn primary" href="#/practice">Open Practice Material</a>
      </div>
    </div>`);
    wirePlan();
    return;
  }

  const { byType, byItem } = summarize(attempts);
  const totalScore = attempts.reduce((s, a) => s + a.score, 0);
  const totalMax = attempts.reduce((s, a) => s + a.max_score, 0);
  const est = skillEstimates(attempts, TYPES);
  const days = streak(attempts);

  const rows = TYPES.map((t) => {
    const s = byType.get(t.id);
    return { t, s, avg: s ? percent(s.score, s.max) : null };
  });
  const tried = rows.filter((r) => r.s);
  const weakest = [...tried].sort((a, b) => a.avg - b.avg).slice(0, 3);
  const untried = rows.filter((r) => !r.s).slice(0, 3);

  mount(main, html`
    <div class="wrap">
      ${guestNote}
      ${top}
      <h2 class="page-sub">My progress</h2>
      <div class="stats">
        <div class="stat"><div class="stat-label">Different questions</div><div class="stat-value">${byItem.size}</div><div class="stat-note">from ${attempts.length.toLocaleString()} answers</div></div>
        <div class="stat"><div class="stat-label">Average score</div><div class="stat-value">${percent(totalScore, totalMax)}%</div><div class="stat-note">across all answers</div></div>
        <div class="stat"><div class="stat-label">Practice streak</div><div class="stat-value">${days} day${days === 1 ? '' : 's'}</div><div class="stat-note">${days ? 'Keep it going tomorrow' : 'Practise today to start one'}</div></div>
        <div class="stat"><div class="stat-label">Question types tried</div><div class="stat-value">${tried.length}/${TYPES.length}</div><div class="stat-note">${TYPES.length - tried.length} still to try</div></div>
      </div>

      ${skillPanel(est)}

      <div class="two-col">
        <section class="card" aria-labelledby="by-type">
          <h2 id="by-type">By question type</h2>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Question type</th><th class="num">Answers</th><th>Average score</th><th class="num">Best</th></tr></thead>
            <tbody>
              ${SECTIONS.map((sec) => html`
                <tr class="group-row"><th colspan="4">${sec.name}</th></tr>
                ${rows.filter((r) => r.t.section === sec.id).map((r) => html`<tr>
                  <td><a href="#/practice/${r.t.id}">${r.t.name}</a></td>
                  <td class="num">${r.s ? r.s.attempts : '—'}</td>
                  <td class="bar-cell">${r.s ? html`<div class="bar-row" title="${r.t.name}: average ${r.avg}% over ${r.s.attempts} answers">${meter(r.avg, { label: `${r.avg}%` })}<span class="bar-val">${r.avg}%</span></div>` : html`<span class="muted small">Not tried</span>`}</td>
                  <td class="num">${r.s ? `${bestFor(r.t.id, attempts)}%` : '—'}</td>
                </tr>`)}`)}
            </tbody>
          </table></div>
        </section>

        <div>
          <section class="card" aria-labelledby="focus">
            <h2 id="focus">Practise next</h2>
            <ul class="focus-list">
              ${weakest.map((r) => html`<li><a href="#/practice/${r.t.id}">${r.t.name}</a><br><span class="small muted">Lowest average so far: ${r.avg}%</span></li>`)}
              ${untried.map((r) => html`<li><a href="#/practice/${r.t.id}">${r.t.name}</a><br><span class="small muted">Not tried yet</span></li>`)}
            </ul>
          </section>
          <section class="card" aria-labelledby="recent">
            <h2 id="recent">Recent answers</h2>
            <ul class="recent-list">
              ${attempts.slice(0, 8).map((a) => html`<li>
                <span>${getType(a.item_type)?.name ?? a.item_type}</span>
                <span class="small muted">${a.score}/${a.max_score} · ${formatDate(a.created_at)}</span>
              </li>`)}
            </ul>
          </section>
        </div>
      </div>
    </div>
  `);
  wirePlan();
}

function bestFor(typeId, attempts) {
  let best = 0;
  for (const a of attempts) if (a.item_type === typeId && a.max_score) best = Math.max(best, percent(a.score, a.max_score));
  return best;
}
