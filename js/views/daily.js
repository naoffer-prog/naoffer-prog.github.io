// Daily Feedback: what you practised on a chosen day, with a short note on
// each question type. Route: #/daily

import { html, mount, meter, formatDuration } from '../ui.js';
import { TYPES, ZONES, zoneOf } from '../types.js';
import { getAttempts } from '../store.js';
import { percent } from '../scoring.js';

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let chosen = dayKey(new Date());

function note(type, avg) {
  if (avg >= 80) return 'Strong. Keep this type in your weekly mix so it stays sharp.';
  if (avg >= 50) return `Good progress. Next step: ${type.tips[0]}`;
  return `Needs more work. Try this: ${type.tips[0]}`;
}

export default async function daily(main, ctx) {
  let attempts = [];
  let error = null;
  try { attempts = await getAttempts(); } catch (e) { error = e.message; }
  if (!ctx.alive) return;
  const days = new Set(attempts.map((a) => dayKey(new Date(a.created_at))));

  function show() {
    const today = dayKey(new Date());
    const mine = attempts.filter((a) => dayKey(new Date(a.created_at)) === chosen);
    const byType = new Map();
    for (const a of mine) {
      const t = byType.get(a.item_type) ?? { n: 0, score: 0, max: 0 };
      t.n += 1; t.score += a.score; t.max += a.max_score;
      byType.set(a.item_type, t);
    }
    const score = mine.reduce((s, a) => s + a.score, 0);
    const max = mine.reduce((s, a) => s + a.max_score, 0);
    const time = mine.reduce((s, a) => s + (a.duration_ms || 0), 0);
    const label = new Date(`${chosen}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const recent = [...days].sort().reverse().slice(0, 7);

    mount(main, html`<div class="wrap">
      <h1>Daily Feedback</h1>
      ${error ? html`<div class="notice error"><p>Couldn’t load your answers: ${error}</p></div>` : ''}
      <form class="filter-bar" id="day-form" aria-label="Choose a day">
        <button type="button" class="btn small" data-step="-1" aria-label="Previous day">‹</button>
        <label>Day <input type="date" name="day" value="${chosen}" max="${today}"></label>
        <button type="button" class="btn small" data-step="1" aria-label="Next day" ${chosen >= today ? html`disabled` : ''}>›</button>
        ${chosen !== today ? html`<button type="button" class="btn link" data-today>Today</button>` : ''}
      </form>
      ${recent.length ? html`<p class="small muted">Days you practised recently: ${recent.map((d, i) => html`${i ? ', ' : ''}<button type="button" class="btn link inline" data-day="${d}">${new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</button>`)}</p>` : ''}

      <h2>${label}</h2>
      <div class="stats">
        <div class="stat"><div class="stat-label">Questions attempted</div><div class="stat-value">${mine.length}</div></div>
        <div class="stat"><div class="stat-label">Average score</div><div class="stat-value">${mine.length ? `${percent(score, max)}%` : '—'}</div></div>
        <div class="stat"><div class="stat-label">Time on questions</div><div class="stat-value">${time ? formatDuration(time) : '—'}</div></div>
        <div class="stat"><div class="stat-label">Question types</div><div class="stat-value">${byType.size}</div></div>
      </div>

      ${mine.length ? html`<section class="card">
        <h2>Feedback by question type</h2>
        <div class="table-wrap"><table class="data">
          <thead><tr><th>Question type</th><th class="num">Answers</th><th>Average</th><th>Feedback</th></tr></thead>
          <tbody>${ZONES.flatMap((z) => TYPES.filter((t) => zoneOf(t) === z.id && byType.has(t.id)).map((t) => {
            const s = byType.get(t.id);
            const avg = percent(s.score, s.max);
            return html`<tr>
              <td><a href="#/practice/${t.id}">${t.name}</a><br><span class="small muted">${z.name}</span></td>
              <td class="num">${s.n}</td>
              <td class="bar-cell"><div class="bar-row">${meter(avg, { label: `${avg}%` })}<span class="bar-val">${avg}%</span></div></td>
              <td class="small">${note(t, avg)}</td>
            </tr>`;
          }))}</tbody>
        </table></div>
      </section>` : html`<div class="card empty-list">
        <p>${chosen === today ? 'You haven’t practised today yet.' : 'No practice on this day.'}</p>
        <a class="btn primary" href="#/practice">Start practising</a>
      </div>`}
    </div>`);

    const form = main.querySelector('#day-form');
    form.day.addEventListener('change', () => { if (form.day.value) { chosen = form.day.value; show(); } });
    form.addEventListener('submit', (e) => e.preventDefault());
    main.querySelector('.wrap').addEventListener('click', (e) => {
      const step = e.target.closest('[data-step]');
      const pick = e.target.closest('[data-day]');
      if (step) {
        const d = new Date(`${chosen}T12:00:00`);
        d.setDate(d.getDate() + Number(step.dataset.step));
        chosen = dayKey(d) > today ? today : dayKey(d);
        show();
      } else if (pick) {
        chosen = pick.dataset.day;
        show();
      } else if (e.target.closest('[data-today]')) {
        chosen = today;
        show();
      }
    });
  }
  show();
}
