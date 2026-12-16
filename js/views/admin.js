// Admin panel. Routes: #/admin (all students) and #/admin/student/<id> (one student).
// The database only answers these requests for people listed in public.admins,
// so hiding the page is a convenience, not the protection.

import { html, raw, mount, meter, formatDate, setFlash } from '../ui.js';
import { accountsEnabled, config } from '../config.js';
import { auth, rest, loadProfile, friendlyError } from '../auth.js';
import { formatPhone, phoneField, readPhone } from '../phone.js';
import { SECTIONS, TYPES, getType } from '../types.js';
import { summarize, streak } from '../store.js';
import { percent, skillEstimates } from '../scoring.js';
import { skillPanel } from './dashboard.js';
import { MOCK_KINDS, mockCounts, mockId, mockTitle, mocksLocked, whatsappChat } from '../mocks.js';
import { practiceLimit } from '../practice-access.js';

/** A random password that's easy to read out: no 0/O, 1/l/I. */
export function suggestPassword(length = 10) {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

/** The "Practice access" card on a student's page. */
function practiceAccessCard(s) {
  const limit = practiceLimit();
  if (!limit || s.is_admin) return '';
  const used = Math.min(Number(s.practice_used ?? 0), limit);
  const open = Boolean(s.practice_open);
  return html`<section class="card section" id="practice-card" aria-labelledby="prac-h">
    <div class="section-head"><h2 id="prac-h">Practice access</h2>
      <span class="badge ${open ? 'ok' : 'warn'}" id="practice-badge">${open ? 'Unlocked' : used >= limit ? 'Locked: free questions used' : `${used} of ${limit} free questions used`}</span></div>
    <p class="small muted">${open
      ? 'This student can do every practice question. If you lock it again, they keep their free questions.'
      : `Without this, a student can do ${limit} different practice questions. Unlock it when they send you their mail ID on WhatsApp.`}</p>
    <button type="button" class="btn ${open ? '' : 'primary'}" data-act="practice" data-allow="${open ? '0' : '1'}">${open ? 'Lock practice again' : 'Unlock all practice'}</button>
  </section>`;
}

/** The "Mock test access" card on a student's page. */
function mockAccessCard(s, counts) {
  const unlocked = new Set(s.mocks ?? []);
  const total = MOCK_KINDS.reduce((n, k) => n + counts[k.id], 0);
  let body;
  if (s.is_admin) body = html`<p class="muted">Admins can take every mock test.</p>`;
  else if (!mocksLocked()) body = html`<p class="muted">Mock tests aren’t locked on this site, so every student can take all of them. To lock them, set <code>lockMockTests: true</code> in <code>js/config.js</code>.</p>`;
  else {
    body = html`
      <p class="small muted">Tick the tests this student may take, then save. They appear on the student’s Mock Tests page straight away.</p>
      <form id="mock-form">
        ${MOCK_KINDS.map((k) => html`<fieldset class="mock-row">
          <legend>${k.name}</legend>
          <div class="num-chips">${Array.from({ length: counts[k.id] }, (_, i) => {
            const id = mockId(k.id, i + 1);
            return html`<label class="num-chip" title="${k.short} ${i + 1}"><input type="checkbox" name="mock" value="${id}" ${unlocked.has(id) ? html`checked` : ''}><span>${i + 1}</span></label>`;
          })}</div>
          <span class="row-actions"><button type="button" class="btn link" data-next="${k.id}" aria-label="Tick the next 5 ${k.short} tests">Next 5</button><button type="button" class="btn link" data-all="${k.id}" aria-label="Tick all ${k.short} tests">All</button><button type="button" class="btn link" data-none="${k.id}" aria-label="Untick all ${k.short} tests">None</button></span>
        </fieldset>`)}
        <div class="q-actions">
          <span class="row-actions"><button type="button" class="btn" data-act="unlock-all">Tick every test</button><button type="button" class="btn" data-act="lock-all">Untick all</button></span>
          <button type="submit" class="btn primary">Save mock test access</button>
        </div>
      </form>`;
  }
  return html`<section class="card section mock-access" aria-labelledby="mocks-h">
    <div class="section-head"><h2 id="mocks-h">Mock test access</h2>
      ${s.is_admin || !mocksLocked() ? '' : html`<span class="badge ${unlocked.size ? 'ok' : 'warn'}" id="mock-count">${unlocked.size ? `${unlocked.size} of ${total} unlocked` : 'Locked: waiting for access'}</span>`}</div>
    ${body}
  </section>`;
}

function mockResultsCard(results) {
  if (!results?.length) return '';
  return html`<section class="card section" aria-labelledby="mres-h">
    <h2 id="mres-h">Mock test results</h2>
    <div class="table-wrap"><table class="data">
      <thead><tr><th>Date</th><th>Test</th><th class="num">Answered</th><th class="num">Overall</th><th class="num">Speaking</th><th class="num">Writing</th><th class="num">Reading</th><th class="num">Listening</th></tr></thead>
      <tbody>${results.map((r) => html`<tr>
        <td class="nowrap">${formatDate(r.created_at)}</td><td>${mockTitle(r.mock_id)}</td><td class="num">${r.answered}/${r.total}</td>
        ${['overall', 'speaking', 'writing', 'reading', 'listening'].map((k) => html`<td class="num">${r.scores?.[k] ?? '—'}</td>`)}
      </tr>`)}</tbody>
    </table></div>
  </section>`;
}

const PAGE = 50;
const SEGMENTS = [
  ['all', 'All students'],
  ['practice', 'Waiting for practice'],
  ['waiting', 'Waiting for mock access'],
  ['new', 'New this week'],
  ['inactive', 'Never practised'],
  ['no_phone', 'No phone'],
  ['admins', 'Admins'],
];
// Remembered while moving between the list and a student, so "Back" keeps your place.
const listState = { search: '', segment: 'all', page: 0 };

const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheets treating it as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(rows) {
  const head = ['Name', 'Email', 'Phone', 'Signs in with', 'Joined', 'Last sign-in', 'Answers', 'Last answer', 'Practice', 'Free questions used', 'Mock tests unlocked'];
  const lines = [head, ...rows.map((r) => [
    r.full_name, r.email, r.phone, r.provider, r.created_at, r.last_sign_in_at, r.answers, r.last_answer, r.is_admin || r.practice_open ? 'unlocked' : 'limited', r.practice_used, r.is_admin ? 'all' : r.mocks,
  ])].map((row) => row.map(csvCell).join(','));
  const blob = new Blob([`﻿${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `students-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Sign-ups chart: one series, bars by day, hover for exact numbers ----------

function niceMax(v) {
  if (v <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * step).find((m) => m >= v);
}

function signupChart(days) {
  const W = 720; const H = 210;
  const m = { l: 34, r: 8, t: 10, b: 26 };
  const pw = W - m.l - m.r; const ph = H - m.t - m.b;
  const top = niceMax(Math.max(...days.map((d) => d.signups), 0));
  const band = pw / days.length;
  const bw = Math.max(3, Math.min(band - 2, band * 0.66));
  const base = m.t + ph;
  const y = (v) => m.t + ph - (v / top) * ph;
  const label = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const bar = (i, v) => {
    if (!v) return '';
    const x = m.l + i * band + (band - bw) / 2;
    const yy = y(v);
    const r = Math.min(4, bw / 2, base - yy);
    return `<path class="ch-bar" data-i="${i}" d="M${x.toFixed(1)},${base} V${(yy + r).toFixed(1)} Q${x.toFixed(1)},${yy.toFixed(1)} ${(x + r).toFixed(1)},${yy.toFixed(1)} H${(x + bw - r).toFixed(1)} Q${(x + bw).toFixed(1)},${yy.toFixed(1)} ${(x + bw).toFixed(1)},${(yy + r).toFixed(1)} V${base} Z"/>`;
  };
  const ticks = [0, top / 2, top].map((v) => `<line class="ch-grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ch-tick" x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const xLabels = days.map((d, i) => ((days.length - 1 - i) % 7 === 0
    ? `<text class="ch-tick" x="${m.l + i * band + band / 2}" y="${H - 8}" text-anchor="middle">${label(d.day)}</text>` : '')).join('');
  const hits = days.map((d, i) => `<rect class="ch-hit" data-i="${i}" x="${m.l + i * band}" y="${m.t}" width="${band}" height="${ph}"/>`).join('');
  const total = days.reduce((s, d) => s + d.signups, 0);
  const busiest = days.reduce((a, d) => (d.signups > a.signups ? d : a), days[0]);
  const summary = `Sign-ups per day for the last ${days.length} days: ${total} in total${busiest?.signups ? `, most on ${label(busiest.day)} with ${busiest.signups}` : ''}.`;
  return {
    total,
    markup: html`<div class="chart-wrap">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${summary}">${raw(`${ticks}<line class="ch-base" x1="${m.l}" x2="${W - m.r}" y1="${base}" y2="${base}"/>${days.map((d, i) => bar(i, d.signups)).join('')}${xLabels}${hits}`)}</svg>
      <div class="ch-tip" hidden></div>
    </div>
    <details class="small"><summary>Show as a table</summary>
      <div class="table-scroll"><table class="data"><thead><tr><th>Day (UTC)</th><th class="num">Sign-ups</th></tr></thead>
      <tbody>${[...days].reverse().map((d) => html`<tr><td>${label(d.day)}</td><td class="num">${d.signups}</td></tr>`)}</tbody></table></div>
    </details>`,
    wire(root) {
      const wrap = root.querySelector('.chart-wrap');
      const tip = wrap.querySelector('.ch-tip');
      const svg = wrap.querySelector('svg');
      let active = null;
      const show = (i, evt) => {
        const d = days[i];
        if (active) active.classList.remove('hover');
        active = svg.querySelector(`.ch-bar[data-i="${i}"]`);
        if (active) active.classList.add('hover');
        tip.textContent = `${label(d.day)}: ${d.signups} sign-up${d.signups === 1 ? '' : 's'}`;
        tip.hidden = false;
        const box = wrap.getBoundingClientRect();
        const x = Math.min(Math.max(evt.clientX - box.left, 60), box.width - 60);
        tip.style.left = `${x}px`;
        tip.style.top = `${Math.max(evt.clientY - box.top - 44, 0)}px`;
      };
      svg.addEventListener('pointermove', (e) => { const i = e.target.dataset?.i; if (i !== undefined) show(Number(i), e); });
      svg.addEventListener('pointerleave', () => { tip.hidden = true; if (active) active.classList.remove('hover'); active = null; });
    },
  };
}

// ---------- Shared checks ----------

async function guard(main, ctx) {
  if (!accountsEnabled) {
    mount(main, html`<div class="wrap narrow card"><h1>Admin</h1><p>Accounts aren’t switched on yet. See README.md, “Turn on accounts”.</p></div>`);
    return false;
  }
  if (!auth.user) { location.hash = '#/admin/login'; return false; }
  if (!auth.session?.profile) {
    try { await loadProfile(); } catch (e) { console.warn(e); }
    if (!ctx.alive) return false;
  }
  if (!auth.isAdmin) {
    mount(main, html`<div class="wrap narrow card"><h1>Admins only</h1>
      <p>The account you’re signed in with isn’t an admin. If you have an admin account, log out and sign in with that one.</p>
      <a class="btn" href="#/">Back to practice</a></div>`);
    return false;
  }
  return true;
}

const errorBox = (e) => html`<div class="notice error" role="alert"><p>${friendlyError(e)}</p></div>`;

// ---------- All students ----------

export default async function admin(main, ctx, studentId) {
  if (!(await guard(main, ctx))) return;
  if (studentId) { await student(main, ctx, studentId); return; }

  mount(main, html`<div class="wrap">
    <div class="page-head">
      <div><p class="eyebrow">Admin panel</p><h1>Students</h1></div>
      <div class="q-actions"><button type="button" class="btn" data-act="export" title="Downloads every student in the list below, using the current search and filter">Download this list (CSV)</button></div>
    </div>
    <div class="stats" id="admin-stats" aria-live="polite"><p class="muted">Loading…</p></div>
    <section class="card" aria-labelledby="signups-h">
      <div class="section-head"><h2 id="signups-h">Sign-ups, last 30 days</h2><span class="small muted" id="signups-total"></span></div>
      <div id="signups"><p class="muted small">Loading…</p></div>
    </section>
    <section class="card" aria-labelledby="list-h">
      <h2 id="list-h" class="sr-only">Student list</h2>
      <div class="chips" role="group" aria-label="Show">
        ${SEGMENTS.filter(([id]) => (id !== 'waiting' || mocksLocked()) && (id !== 'practice' || practiceLimit())).map(([id, label]) => html`<button type="button" class="chip-btn ${listState.segment === id ? 'active' : ''}" data-segment="${id}" aria-pressed="${listState.segment === id}">${label}</button>`)}
      </div>
      <form id="admin-search" class="search-row" role="search">
        <label for="q" class="sr-only">Search students</label>
        <input id="q" name="q" type="search" placeholder="Search by name, email or phone" autocomplete="off" value="${listState.search}">
        <button class="btn" type="submit">Search</button>
      </form>
      <div id="admin-list" aria-live="polite"></div>
      <div id="admin-status" aria-live="polite"></div>
    </section>
    <p class="small muted">Open a student to see their scores and answers, correct their details or delete their account. Students can also delete their own accounts.</p>
  </div>`);

  const statsBox = main.querySelector('#admin-stats');
  const listBox = main.querySelector('#admin-list');
  const status = main.querySelector('#admin-status');
  let rows = [];
  let total = 0;

  async function loadStats() {
    try {
      const s = await rest('rpc/admin_stats', { method: 'POST', body: { practice_limit: practiceLimit() || 5 } });
      if (!ctx.alive) return;
      const tile = (label, value, note = '') => html`<div class="stat"><div class="stat-label">${label}</div><div class="stat-value">${Number(value).toLocaleString()}</div>${note ? html`<div class="stat-note">${note}</div>` : ''}</div>`;
      mount(statsBox, html`
        ${tile('Students', s.students)}
        ${tile('New this week', s.new_7d)}
        ${tile('Practised this week', s.active_7d, `${Number(s.answers_7d).toLocaleString()} answer${Number(s.answers_7d) === 1 ? '' : 's'}`)}
        ${practiceLimit() ? tile('Waiting for practice', s.waiting_practice ?? 0, 'used their free questions') : ''}
        ${mocksLocked() ? tile('Waiting for mock access', s.waiting_access ?? 0, 'no mock tests unlocked yet') : tile('Missing a phone number', s.phone_missing)}`);
    } catch (e) {
      mount(statsBox, '');
      mount(status, errorBox(e));
    }
  }

  async function loadChart() {
    const box = main.querySelector('#signups');
    try {
      const days = await rest('rpc/admin_signups', { method: 'POST', body: { days: 30 } });
      if (!ctx.alive) return;
      const chart = signupChart(days.map((d) => ({ day: String(d.day).slice(0, 10), signups: Number(d.signups) })));
      main.querySelector('#signups-total').textContent = `${chart.total} in total`;
      mount(box, chart.markup);
      chart.wire(box);
    } catch (e) {
      mount(box, errorBox(e));
    }
  }

  const fetchPage = (page, size = PAGE) => rest('rpc/admin_students', {
    method: 'POST', body: { search: listState.search, page_size: size, page_number: page, segment: listState.segment, practice_limit: practiceLimit() || 5 },
  });

  function renderList() {
    const { page } = listState;
    if (!rows.length) {
      const msg = listState.search ? 'No students match that search.'
        : listState.segment === 'all' ? 'No students yet. Share the site link to get your first sign-ups.' : 'No students in this group.';
      mount(listBox, html`<p class="muted empty-list">${msg}</p>`);
      return;
    }
    const first = page * PAGE + 1;
    const last = first + rows.length - 1;
    mount(listBox, html`
      <p class="small muted">${total === 1 ? '1 student' : `${first}–${last} of ${total.toLocaleString()} students`}</p>
      <div class="table-scroll">
        <table class="admin-table">
          <thead><tr><th scope="col">Student</th><th scope="col">Phone</th><th scope="col">Signs in with</th><th scope="col">Joined</th><th scope="col">Last active</th><th scope="col" class="num">Answers</th>${practiceLimit() ? html`<th scope="col">Practice</th>` : ''}<th scope="col">Mock tests</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
          <tbody>${rows.map((r) => html`<tr>
            <td><a class="who" href="#/admin/student/${r.id}">${r.full_name || 'No name yet'}</a>${r.is_admin ? html` <span class="badge">Admin</span>` : ''}<div class="small muted">${r.email}</div></td>
            <td>${r.phone ? html`<span class="nowrap">${formatPhone(r.phone)}</span>` : html`<span class="muted">None</span>`}</td>
            <td>${r.provider === 'google' ? 'Google' : 'Email'}</td>
            <td class="nowrap">${shortDate(r.created_at)}</td>
            <td class="nowrap">${r.last_answer || r.last_sign_in_at ? formatDate(r.last_answer || r.last_sign_in_at) : html`<span class="muted">Never</span>`}</td>
            <td class="num">${r.answers}</td>
            ${practiceLimit() ? html`<td class="nowrap">${r.is_admin ? html`<span class="muted small">All</span>` : r.practice_open ? html`<span class="badge ok">Unlocked</span>` : Number(r.practice_used) >= practiceLimit() ? html`<span class="badge warn">Locked</span>` : html`<span class="small">${r.practice_used ?? 0} of ${practiceLimit()} used</span>`}</td>` : ''}
            <td class="nowrap">${r.is_admin || !mocksLocked() ? html`<span class="muted small">All</span>` : Number(r.mocks) ? html`<span class="badge ok">${r.mocks} unlocked</span>` : html`<span class="badge warn">Locked</span>`}</td>
            <td class="nowrap"><a class="btn small" href="#/admin/student/${r.id}">${!r.is_admin && ((mocksLocked() && !Number(r.mocks)) || (practiceLimit() && !r.practice_open && Number(r.practice_used) >= practiceLimit())) ? 'Unlock' : 'Open'}</a></td>
          </tr>`)}</tbody>
        </table>
      </div>
      ${total > PAGE ? html`<div class="pager">
        <button type="button" class="btn small" data-page="${page - 1}" ${page === 0 ? html`disabled` : ''}>Previous</button>
        <span class="small muted">Page ${page + 1} of ${Math.ceil(total / PAGE)}</span>
        <button type="button" class="btn small" data-page="${page + 1}" ${last >= total ? html`disabled` : ''}>Next</button>
      </div>` : ''}`);
  }

  async function loadList(page = listState.page) {
    mount(status, '');
    try {
      const result = await fetchPage(page);
      if (!ctx.alive) return;
      rows = result ?? [];
      total = Number(rows[0]?.total_count ?? 0);
      listState.page = page;
      if (!rows.length && page > 0) { await loadList(0); return; }
      renderList();
    } catch (e) {
      mount(status, errorBox(e));
    }
  }

  main.querySelector('#admin-search').addEventListener('submit', (e) => {
    e.preventDefault();
    listState.search = e.target.q.value.trim();
    loadList(0);
  });

  main.querySelector('.chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-segment]');
    if (!btn) return;
    listState.segment = btn.dataset.segment;
    main.querySelectorAll('.chip-btn').forEach((b) => {
      const on = b === btn;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    loadList(0);
  });

  listBox.addEventListener('click', (e) => {
    const pageBtn = e.target.closest('[data-page]');
    if (pageBtn) loadList(Number(pageBtn.dataset.page));
  });

  main.querySelector('[data-act="export"]').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try {
      const all = [];
      for (let page = 0; page < 500; page += 1) {
        const part = await fetchPage(page, 200);
        all.push(...(part ?? []));
        if (!part?.length || all.length >= Number(part[0]?.total_count ?? 0)) break;
      }
      downloadCsv(all);
    } catch (err) {
      mount(status, errorBox(err));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Download this list (CSV)';
    }
  });

  await Promise.all([loadStats(), loadChart(), loadList()]);
}

// ---------- One student ----------

async function student(main, ctx, id) {
  let s;
  let counts;
  try {
    [s, counts] = await Promise.all([rest('rpc/admin_student', { method: 'POST', body: { target: id } }), mockCounts()]);
  } catch (e) {
    mount(main, html`<div class="wrap">${errorBox(e)}<a href="#/admin">Back to students</a></div>`);
    return;
  }
  if (!ctx.alive) return;
  if (!s) {
    mount(main, html`<div class="wrap narrow card"><h1>Student not found</h1><p>This account may have been deleted.</p><a class="btn" href="#/admin">Back to students</a></div>`);
    return;
  }

  const attempts = (s.attempts ?? []).map((a) => ({ ...a, score: Number(a.score), max_score: Number(a.max_score) }));
  const { byType, byItem } = summarize(attempts);
  const est = skillEstimates(attempts, TYPES);
  const totalScore = attempts.reduce((x, a) => x + a.score, 0);
  const totalMax = attempts.reduce((x, a) => x + a.max_score, 0);
  const days = streak(attempts);
  const lastActive = attempts[0]?.created_at || s.last_sign_in_at;
  const isSelf = s.id === auth.user.id;

  mount(main, html`<div class="wrap">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="#/admin">Admin panel</a> › Student</nav>
    <div class="page-head">
      <div><h1>${s.full_name || 'No name yet'}${s.is_admin ? html` <span class="badge">Admin</span>` : ''}</h1><p class="muted">${s.email}</p></div>
      <div class="q-actions">
        <button type="button" class="btn" data-act="edit">Edit details</button>
        ${s.is_admin ? '' : html`<button type="button" class="btn" data-act="password">Set new password</button>`}
        ${s.is_admin || isSelf ? '' : html`<button type="button" class="btn danger" data-act="delete">Delete account</button>`}
      </div>
    </div>
    <div id="student-status" aria-live="polite"></div>
    ${s.is_admin ? '' : html`<section class="card" id="pw-card" aria-labelledby="pw-h" hidden>
      <h2 id="pw-h">Set a new password</h2>
      <p class="small muted">For a student who has forgotten their password. They are signed out everywhere and can sign in with the new one straight away. Send it to them, and suggest they change it on their My Profile page.</p>
      <form id="pw-form" class="pw-form" novalidate>
        <div class="field">
          <label for="newPw">New password</label>
          <div class="pw-row">
            <input id="newPw" name="newPw" type="text" autocomplete="off" spellcheck="false" autocapitalize="off" maxlength="72" aria-describedby="newPw-hint">
            <button type="button" class="btn" data-act="suggest">Suggest one</button>
          </div>
          <p class="hint" id="newPw-hint">At least 8 characters. It’s shown so you can send it to the student.</p>
        </div>
        <div class="q-actions"><button type="button" class="btn" data-act="pw-cancel">Cancel</button><button type="submit" class="btn primary">Set password</button></div>
      </form>
      <div id="pw-status" aria-live="polite"></div>
    </section>`}
    ${s.practice_open ? '' : practiceAccessCard(s)}
    ${mocksLocked() && !s.is_admin && !(s.mocks ?? []).length ? mockAccessCard(s, counts) : ''}

    <div class="two-col">
      <section class="card" aria-labelledby="details-h">
        <h2 id="details-h">Details</h2>
        <dl class="details" id="details">
          <div><dt>Name</dt><dd>${s.full_name || html`<span class="muted">Not added</span>`}</dd></div>
          <div><dt>Email</dt><dd>${s.email}</dd></div>
          <div><dt>Mobile</dt><dd>${s.phone ? formatPhone(s.phone) : html`<span class="muted">Not added</span>`}</dd></div>
          <div><dt>Signs in with</dt><dd>${s.provider === 'google' ? 'Google' : 'Email and password'}</dd></div>
          <div><dt>Joined</dt><dd>${shortDate(s.created_at)}</dd></div>
          <div><dt>Last sign-in</dt><dd>${s.last_sign_in_at ? formatDate(s.last_sign_in_at) : html`<span class="muted">Never</span>`}</dd></div>
        </dl>
        <form id="edit-form" novalidate hidden>
          <div class="field">
            <label for="editName">Full name</label>
            <input id="editName" name="editName" maxlength="100" value="${s.full_name ?? ''}">
          </div>
          ${phoneField({ id: 'editPhone', value: s.phone ?? '', hint: 'Leave the number empty to remove it.' })}
          <div class="q-actions"><button type="button" class="btn" data-act="cancel">Cancel</button><button type="submit" class="btn primary">Save</button></div>
        </form>
      </section>
      <section class="card" aria-labelledby="activity-h">
        <h2 id="activity-h">Activity</h2>
        <dl class="details">
          <div><dt>Answers</dt><dd>${attempts.length.toLocaleString()}${attempts.length === 1000 ? '+' : ''} <span class="muted small">(${byItem.size} different questions)</span></dd></div>
          <div><dt>Average score</dt><dd>${attempts.length ? `${percent(totalScore, totalMax)}%` : '—'}</dd></div>
          <div><dt>Question types tried</dt><dd>${byType.size} of ${TYPES.length}</dd></div>
          <div><dt>Practice streak</dt><dd>${days} day${days === 1 ? '' : 's'}</dd></div>
          <div><dt>Last active</dt><dd>${lastActive ? formatDate(lastActive) : html`<span class="muted">Never</span>`}</dd></div>
        </dl>
      </section>
    </div>
    ${s.practice_open ? practiceAccessCard(s) : ''}
    ${mocksLocked() && !s.is_admin && !(s.mocks ?? []).length ? '' : mockAccessCard(s, counts)}
    ${mockResultsCard(s.mock_results)}

    ${attempts.length ? html`
      <div class="section">${skillPanel(est, { title: 'Estimated scores', whose: 'this student’s' })}</div>
      <div class="two-col">
        <section class="card" aria-labelledby="types-h">
          <h2 id="types-h">By question type</h2>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>Question type</th><th class="num">Answers</th><th>Average score</th></tr></thead>
            <tbody>${SECTIONS.map((sec) => html`
              <tr class="group-row"><th colspan="3">${sec.name}</th></tr>
              ${TYPES.filter((t) => t.section === sec.id).map((t) => {
                const x = byType.get(t.id);
                const avg = x ? percent(x.score, x.max) : null;
                return html`<tr><td>${t.name}</td><td class="num">${x ? x.attempts : '—'}</td>
                  <td class="bar-cell">${x ? html`<div class="bar-row">${meter(avg, { label: `${avg}%` })}<span class="bar-val">${avg}%</span></div>` : html`<span class="muted small">Not tried</span>`}</td></tr>`;
              })}`)}
            </tbody>
          </table></div>
        </section>
        <section class="card" aria-labelledby="recent-h">
          <h2 id="recent-h">Latest answers</h2>
          <div class="table-wrap"><table class="data">
            <thead><tr><th>When</th><th>Question</th><th class="num">Score</th></tr></thead>
            <tbody>${attempts.slice(0, 25).map((a) => html`<tr>
              <td class="nowrap small">${formatDate(a.created_at)}</td>
              <td>${getType(a.item_type)?.name ?? a.item_type}<div class="small muted">${a.item_id}</div></td>
              <td class="num">${a.score}/${a.max_score}</td>
            </tr>`)}</tbody>
          </table></div>
        </section>
      </div>` : html`<div class="card section"><p class="muted">This student hasn’t answered any questions yet.</p></div>`}
  </div>`);

  const status = main.querySelector('#student-status');
  const form = main.querySelector('#edit-form');
  const details = main.querySelector('#details');

  main.querySelector('[data-act="edit"]').addEventListener('click', () => {
    form.hidden = false;
    details.hidden = true;
    form.editName.focus();
  });
  form.querySelector('[data-act="cancel"]').addEventListener('click', () => {
    form.hidden = true;
    details.hidden = false;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.editName.value.trim().replace(/\s+/g, ' ');
    let phone = null;
    if (form.editPhone.value.trim()) {
      const p = readPhone(form, 'editPhone');
      if (p.error) { mount(status, html`<div class="notice error" role="alert"><p>${p.error}</p></div>`); form.editPhone.focus(); return; }
      phone = p.phone;
    }
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      await rest('rpc/admin_update_student', { method: 'POST', body: { target: s.id, new_name: name, new_phone: phone } });
      await student(main, ctx, id);
      const box = main.querySelector('#student-status');
      if (box) mount(box, html`<div class="notice ok" role="status"><p>Details saved.</p></div>`);
    } catch (err) {
      btn.disabled = false;
      mount(status, errorBox(err));
    }
  });

  const pwCard = main.querySelector('#pw-card');
  if (pwCard) {
    const pwForm = pwCard.querySelector('#pw-form');
    const pwStatus = pwCard.querySelector('#pw-status');
    main.querySelector('[data-act="password"]').addEventListener('click', () => {
      pwCard.hidden = false;
      pwForm.hidden = false;
      mount(pwStatus, '');
      pwCard.scrollIntoView({ block: 'nearest' });
      pwForm.newPw.focus();
    });
    pwForm.querySelector('[data-act="pw-cancel"]').addEventListener('click', () => {
      pwForm.reset();
      pwCard.hidden = true;
    });
    pwForm.querySelector('[data-act="suggest"]').addEventListener('click', () => {
      pwForm.newPw.value = suggestPassword();
      pwForm.newPw.focus();
    });
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = pwForm.newPw.value;
      if (pw.length < 8) {
        mount(pwStatus, html`<div class="notice error" role="alert"><p>Please use at least 8 characters.</p></div>`);
        pwForm.newPw.focus();
        return;
      }
      const btn = pwForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await rest('rpc/admin_set_password', { method: 'POST', body: { target: s.id, new_password: pw } });
        const first = (s.full_name || '').split(' ')[0];
        const site = `${location.origin}${location.pathname}`;
        const message = `Hi${first ? ` ${first}` : ''}! Your new ${config.siteName} password is: ${pw}\nSign in at ${site} with your email (${s.email}). You can change the password on your My Profile page.`;
        pwForm.reset();
        pwForm.hidden = true;
        mount(pwStatus, html`<div class="notice ok" role="status">
          <p>New password set for ${s.full_name || s.email}: <strong class="pw-shown">${pw}</strong></p>
          <p class="small">They’ve been signed out everywhere. Send them the password:</p>
          <div class="q-actions start">
            <button type="button" class="btn" data-act="copy-msg">Copy message</button>
            ${whatsappChat(s.phone, `Open WhatsApp chat with ${first || 'them'}`)}
          </div>
        </div>`);
        pwStatus.querySelector('[data-act="copy-msg"]').addEventListener('click', async (ev) => {
          const b = ev.currentTarget;
          try { await navigator.clipboard.writeText(message); b.textContent = 'Copied ✓'; } catch { b.textContent = 'Couldn’t copy: select the password above'; }
        });
      } catch (err) {
        mount(pwStatus, errorBox(err));
      } finally {
        btn.disabled = false;
      }
    });
  }

  main.querySelector('[data-act="practice"]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const allowed = btn.dataset.allow === '1';
    btn.disabled = true;
    try {
      await rest('rpc/admin_set_practice_access', { method: 'POST', body: { target: s.id, allowed } });
      await student(main, ctx, id);
      const box = main.querySelector('#student-status');
      if (box) {
        mount(box, html`<div class="notice ok" role="status"><p>${allowed
          ? `Practice unlocked. ${s.full_name || s.email} can now do every practice question.`
          : `Practice locked. ${s.full_name || s.email} can only do their free questions.`}</p></div>`);
        box.scrollIntoView({ block: 'nearest' });
      }
    } catch (err) {
      btn.disabled = false;
      mount(status, errorBox(err));
    }
  });

  const mockForm = main.querySelector('#mock-form');
  if (mockForm) {
    const boxes = (kindId) => [...mockForm.querySelectorAll('input[name="mock"]')].filter((b) => !kindId || b.value.startsWith(`${kindId}-`) && /^\d+$/.test(b.value.slice(kindId.length + 1)));
    mockForm.addEventListener('click', (e) => {
      const all = e.target.closest('[data-all]');
      const none = e.target.closest('[data-none]');
      const next = e.target.closest('[data-next]');
      if (next) boxes(next.dataset.next).filter((b) => !b.checked).slice(0, 5).forEach((b) => { b.checked = true; });
      if (all) boxes(all.dataset.all).forEach((b) => { b.checked = true; });
      if (none) boxes(none.dataset.none).forEach((b) => { b.checked = false; });
      if (e.target.closest('[data-act="unlock-all"]')) boxes().forEach((b) => { b.checked = true; });
      if (e.target.closest('[data-act="lock-all"]')) boxes().forEach((b) => { b.checked = false; });
    });
    mockForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ids = boxes().filter((b) => b.checked).map((b) => b.value);
      const btn = mockForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        await rest('rpc/admin_set_mock_access', { method: 'POST', body: { target: s.id, mock_ids: ids } });
        const total = boxes().length;
        const badge = main.querySelector('#mock-count');
        if (badge) {
          badge.textContent = ids.length ? `${ids.length} of ${total} unlocked` : 'Locked: waiting for access';
          badge.className = `badge ${ids.length ? 'ok' : 'warn'}`;
        }
        mount(status, html`<div class="notice ok" role="status"><p>Mock test access saved. ${ids.length ? `${s.full_name || s.email} can now take ${ids.length} mock test${ids.length === 1 ? '' : 's'}.` : 'All mock tests are locked for this student.'}</p></div>`);
        status.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      } catch (err) {
        mount(status, errorBox(err));
      } finally {
        btn.disabled = false;
      }
    });
  }

  main.querySelector('[data-act="delete"]')?.addEventListener('click', async (e) => {
    if (!confirm(`Delete ${s.full_name || s.email} (${s.email}) and all their practice history? This can’t be undone.`)) return;
    e.currentTarget.disabled = true;
    try {
      await rest('rpc/admin_delete_student', { method: 'POST', body: { target: s.id } });
      setFlash(`Deleted ${s.email} and their practice history.`, 'ok');
      location.hash = '#/admin';
    } catch (err) {
      e.target.disabled = false;
      mount(status, errorBox(err));
    }
  });
}
