// The questions of one type, with search and filters. Route: #/practice/<type>

import { html, raw, mount } from '../ui.js';
import { getType, skillList, ZONES, zoneOf } from '../types.js';
import { loadItems } from '../content.js';
import { getAttempts, summarize } from '../store.js';
import { percent } from '../scoring.js';
import { itemTitle, difficulties, bookmarks, toggleBookmark, bookmarkIcon } from '../item-meta.js';
import { lockIcon } from '../mocks.js';
import { myPractice, canPractise, practiceNote, practiceLockCard } from '../practice-access.js';
import notFound from './not-found.js';

export function timing(type) {
  if (type.kind === 'speaking') return `${type.prep ? `${type.prep} s to prepare, ` : ''}${type.answer >= 60 ? `${type.answer / 60} min` : `${type.answer} s`} to speak`;
  if (type.kind === 'writing') return `${type.answer / 60} min to write`;
  return `aim for about ${type.aim}`;
}

// Filters are remembered per question type while the tab is open.
const filters = new Map();
const blank = () => ({ q: '', status: 'all', level: 'all', marked: false, order: 'first' });

export default async function list(main, ctx, typeId) {
  const type = getType(typeId);
  if (!type) return notFound(main);
  const [items, attempts, access] = await Promise.all([loadItems(type.id), getAttempts().catch(() => []), myPractice()]);
  const lockCard = access.reached ? await practiceLockCard(access) : '';
  if (!ctx.alive) return;
  const { byItem } = summarize(attempts);
  const tries = new Map();
  for (const a of attempts) tries.set(a.item_id, (tries.get(a.item_id) ?? 0) + 1);
  const level = difficulties(items);
  const zone = ZONES.find((z) => z.id === zoneOf(type));
  const f = filters.get(type.id) ?? blank();
  filters.set(type.id, f);
  const firstOpen = Math.max(0, items.findIndex((it) => !byItem.has(it.id)));

  mount(main, html`
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="#/practice">Practice Material</a> › ${zone?.name} Zone</nav>
      <div class="section-head">
        <div>
          <span class="badge">${zone?.name}</span>${type.isNew ? html` <span class="badge new">New in 2025</span>` : ''}
          <h1>${type.name}</h1>
        </div>
        ${items.length && !access.reached ? html`<a class="btn primary" href="#/practice/${type.id}/${firstOpen + 1}">${byItem.size ? 'Continue practising' : 'Start practising'}</a>` : ''}
      </div>
      <details class="tips about-type">
        <summary>About this question type</summary>
        <p>${type.instructions}</p>
        <p class="small"><strong>How it’s scored:</strong> ${type.scoring}</p>
        <p class="small"><strong>Counts towards:</strong> ${skillList(type)} · <strong>In the real test:</strong> ${type.inTest} questions · <strong>Time:</strong> ${timing(type)}</p>
      </details>

      ${lockCard}
      <form class="filter-bar" id="filters" role="search" aria-label="Filter questions">
        <input type="search" name="q" placeholder="Search by title" value="${f.q}" aria-label="Search by title">
        <label>Status
          <select name="status">
            ${[['all', 'All'], ['done', 'Practised'], ['todo', 'Not practised']].map(([v, l]) => html`<option value="${v}" ${f.status === v ? html`selected` : ''}>${l}</option>`)}
          </select>
        </label>
        <label>Difficulty
          <select name="level">
            ${['all', 'Easy', 'Medium', 'Hard'].map((v) => html`<option value="${v}" ${f.level === v ? html`selected` : ''}>${v === 'all' ? 'All' : v}</option>`)}
          </select>
        </label>
        <label>Order
          <select name="order">
            <option value="first" ${f.order === 'first' ? html`selected` : ''}>First to last</option>
            <option value="last" ${f.order === 'last' ? html`selected` : ''}>Last to first</option>
          </select>
        </label>
        <label class="check"><input type="checkbox" name="marked" ${f.marked ? html`checked` : ''}> Bookmarked only</label>
        <button type="button" class="btn link" data-act="clear">Clear filters</button>
      </form>
      <div id="rows"></div>
    </div>
  `);

  const form = main.querySelector('#filters');
  const box = main.querySelector('#rows');

  function draw() {
    const marked = bookmarks();
    const q = f.q.trim().toLowerCase();
    let rows = items.map((it, i) => ({ it, i }));
    rows = rows.filter(({ it, i }) => (!q || itemTitle(it, i).toLowerCase().includes(q))
      && (f.status === 'all' || (f.status === 'done') === byItem.has(it.id))
      && (f.level === 'all' || level.get(it.id) === f.level)
      && (!f.marked || marked.has(it.id)));
    if (f.order === 'last') rows.reverse();
    mount(box, html`
      <p class="small muted" aria-live="polite">Showing ${rows.length} of ${items.length} questions${access.unlimited ? '' : html` · ${practiceNote(access)}`}</p>
      ${rows.length ? html`<div class="card table-card"><div class="table-wrap"><table class="data q-table">
        <thead><tr><th class="num">#</th><th>Title</th><th>Difficulty</th><th>Your best</th><th class="center">Bookmark</th><th></th></tr></thead>
        <tbody>${rows.map(({ it, i }) => {
          const best = byItem.get(it.id);
          const lv = level.get(it.id);
          const on = marked.has(it.id);
          const open = canPractise(access, it.id);
          return html`<tr>
            <td class="num">${i + 1}</td>
            <td><a href="#/practice/${type.id}/${i + 1}">${itemTitle(it, i)}</a></td>
            <td><span class="level level-${lv.toLowerCase()}">${lv}</span></td>
            <td>${best ? html`<span class="ok-text">${percent(best.score, best.max)}%</span> <span class="small muted">· ${tries.get(it.id)}×</span>` : html`<span class="muted small">Not practised</span>`}</td>
            <td class="center"><button type="button" class="bm-btn ${on ? 'on' : ''}" data-mark="${it.id}" aria-pressed="${on}" aria-label="Bookmark ${itemTitle(it, i)}">${raw(bookmarkIcon(on))}</button></td>
            <td class="right">${open
              ? html`<a class="btn small" href="#/practice/${type.id}/${i + 1}">${best ? 'Practise again' : 'Practise'}</a>`
              : html`<a class="mi-locked" href="#/practice/${type.id}/${i + 1}" aria-label="${itemTitle(it, i)} is locked: how to unlock">${lockIcon} Locked</a>`}</td>
          </tr>`;
        })}</tbody>
      </table></div></div>` : html`<div class="card empty-list"><p>No questions match these filters.</p></div>`}
    `);
  }

  form.addEventListener('input', () => {
    f.q = form.q.value;
    f.status = form.status.value;
    f.level = form.level.value;
    f.order = form.order.value;
    f.marked = form.marked.checked;
    draw();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  form.querySelector('[data-act="clear"]').addEventListener('click', () => {
    Object.assign(f, blank());
    form.q.value = f.q;
    form.status.value = f.status;
    form.level.value = f.level;
    form.order.value = f.order;
    form.marked.checked = f.marked;
    draw();
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mark]');
    if (!b) return;
    toggleBookmark(b.dataset.mark);
    draw();
  });
  draw();
}
