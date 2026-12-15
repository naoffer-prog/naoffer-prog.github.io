// One renderer per question type. Each takes (el, item, ctx) and returns a
// controller:
//   response()          -> the student's answer (plain JSON, saved with the attempt)
//   score(response)     -> { score, max, ... } using scoring.js
//   reveal(result, r)   -> marks right and wrong answers in place and locks the question
//   transcript          -> (listening) text to show after submitting

import { html, raw, mount, paragraphs, shuffle, shuffleChanged, LETTERS } from './ui.js';
import { parseMarked, blanksOf, spokenText, hiwTokens } from './parse.js';
import { scoreBlanks, scoreMultiple, scoreSingle, scoreReorder, scoreDictation } from './scoring.js';
import { createAudio } from './audio.js';
import { TYPES } from './types.js';
import { speaking, writing } from './renderers-open.js';

const GOOD = '✓ Correct';
const BAD = '✗ Wrong';

function audioSlot(el, ctx, options) {
  const slot = el.querySelector('.audio-slot');
  const player = createAudio(slot, { allowReplay: !ctx.exam, ...options });
  ctx.onCleanup(player.destroy);
}

/** After a wrong gap, show the right answer next to it. */
function markGap(node, ok, expected) {
  node.classList.add(ok ? 'is-correct' : 'is-wrong');
  node.setAttribute('aria-label', ok ? 'Correct' : `Wrong. Correct answer: ${expected}`);
  const fix = document.createElement('span');
  fix.className = 'fix';
  fix.textContent = ok ? '✓' : `✗ ${expected}`;
  node.after(fix);
}

// ---------- Choice questions (radio / checkbox) ----------

function choice({ multiple, listening, beep = false }) {
  return (el, item, ctx) => {
    const name = `opt-${item.id}`;
    mount(el, html`
      ${listening ? html`<div class="audio-slot"></div>` : html`<div class="passage">${paragraphs(item.passage)}</div>`}
      ${item.question ? html`<p class="question">${item.question}</p>` : ''}
      <fieldset class="options">
        <legend class="sr-only">${multiple ? 'Choose all correct options' : 'Choose one option'}</legend>
        ${item.options.map((text, i) => html`
          <label class="option" data-i="${i}">
            <input type="${multiple ? 'checkbox' : 'radio'}" name="${name}" value="${i}">
            <span class="opt-letter">${LETTERS[i]}</span>
            <span>${text}</span>
          </label>`)}
      </fieldset>
    `);
    if (listening) audioSlot(el, ctx, { text: item.audioText, url: item.audio, accent: item.accent, beepAtEnd: beep });

    return {
      transcript: listening ? item.audioText + (beep ? ' … [beep]' : '') : null,
      response: () => [...el.querySelectorAll('input:checked')].map((x) => Number(x.value)),
      score: (r) => (multiple ? scoreMultiple(item.answer, r) : scoreSingle(item.answer, r[0] ?? null)),
      reveal(result, r) {
        const correct = new Set(multiple ? item.answer : [item.answer]);
        const chosen = new Set(r);
        el.querySelectorAll('.option').forEach((label) => {
          const i = Number(label.dataset.i);
          let cls = '';
          let flag = '';
          if (correct.has(i) && chosen.has(i)) { cls = 'is-correct'; flag = GOOD; }
          else if (!correct.has(i) && chosen.has(i)) { cls = 'is-wrong'; flag = BAD; }
          else if (correct.has(i)) { cls = 'is-missed'; flag = '✓ Correct answer'; }
          if (cls) label.classList.add(cls);
          if (flag) {
            const span = document.createElement('span');
            span.className = `opt-flag ${cls === 'is-wrong' ? 'flag-bad' : 'flag-good'}`;
            span.textContent = flag;
            label.append(span);
          }
        });
        el.querySelectorAll('input').forEach((x) => { x.disabled = true; });
      },
    };
  };
}

// ---------- Reading & Writing: Fill in the Blanks (dropdowns) ----------

function rwFib(el, item) {
  const parts = parseMarked(item.text);
  const answers = blanksOf(item.text).map((b) => b[0]);
  let n = 0;
  mount(el, html`<div class="passage"><p>${parts.map((p) => {
    if (!p.blank) return p.text;
    const i = n++;
    return html`<select class="blank-select" data-b="${i}" aria-label="Gap ${i + 1}">
      <option value="">&nbsp;</option>
      ${shuffle(p.blank).map((o) => html`<option value="${o}">${o}</option>`)}
    </select>`;
  })}</p></div>`);

  const selects = () => [...el.querySelectorAll('select')];
  return {
    response: () => selects().map((s) => s.value),
    score: (r) => scoreBlanks(answers, r),
    reveal(result) {
      selects().forEach((s, i) => { markGap(s, result.detail[i].correct, answers[i]); s.disabled = true; });
    },
  };
}

// ---------- Reading: Fill in the Blanks (drag and drop) ----------

function rFib(el, item) {
  const parts = parseMarked(item.text);
  const answers = blanksOf(item.text).map((b) => b[0]);
  const bank = shuffle([...answers, ...(item.distractors ?? [])]).map((word, key) => ({ word, key }));
  const filled = answers.map(() => null); // bank key per gap
  let selected = null;
  let locked = false;

  function draw() {
    let n = 0;
    const used = new Set(filled.filter((k) => k !== null));
    mount(el, html`
      <div class="passage"><p>${parts.map((p) => {
        if (!p.blank) return p.text;
        const i = n++;
        const key = filled[i];
        const word = key === null ? '' : bank[key].word;
        return html`<button type="button" class="drop${key !== null ? ' filled' : ''}${selected !== null && key === null ? ' ready' : ''}"
          data-b="${i}" aria-label="${word ? `Gap ${i + 1}: ${word}. Activate to remove.` : `Gap ${i + 1}, empty`}">${word || ' '}</button>`;
      })}</p></div>
      <div class="bank" aria-label="Word box">
        ${bank.filter((b) => !used.has(b.key)).map((b) => html`
          <button type="button" class="chip${selected === b.key ? ' selected' : ''}" draggable="true" data-k="${b.key}"
            aria-pressed="${selected === b.key}">${b.word}</button>`)}
      </div>
    `);
  }

  function place(gap, key) {
    if (locked) return;
    const already = filled.indexOf(key);
    if (already !== -1) filled[already] = null;
    filled[gap] = key;
    selected = null;
    draw();
  }

  el.addEventListener('click', (e) => {
    if (locked) return;
    const chip = e.target.closest('.chip');
    const drop = e.target.closest('.drop');
    if (chip) {
      const k = Number(chip.dataset.k);
      selected = selected === k ? null : k;
      draw();
      el.querySelector(`.chip[data-k="${k}"]`)?.focus();
    } else if (drop) {
      const gap = Number(drop.dataset.b);
      if (selected !== null) place(gap, selected);
      else if (filled[gap] !== null) { filled[gap] = null; draw(); }
      el.querySelector(`.drop[data-b="${gap}"]`)?.focus();
    }
  });
  el.addEventListener('dragstart', (e) => {
    const chip = e.target.closest('.chip');
    if (chip && !locked) e.dataTransfer.setData('text/plain', chip.dataset.k);
  });
  el.addEventListener('dragover', (e) => {
    const drop = e.target.closest('.drop');
    if (drop && !locked) { e.preventDefault(); drop.classList.add('over'); }
  });
  el.addEventListener('dragleave', (e) => e.target.closest('.drop')?.classList.remove('over'));
  el.addEventListener('drop', (e) => {
    const drop = e.target.closest('.drop');
    if (!drop || locked) return;
    e.preventDefault();
    const k = Number(e.dataTransfer.getData('text/plain'));
    if (!Number.isNaN(k)) place(Number(drop.dataset.b), k);
  });

  draw();
  return {
    response: () => filled.map((k) => (k === null ? '' : bank[k].word)),
    score: (r) => scoreBlanks(answers, r),
    reveal(result) {
      locked = true;
      selected = null;
      draw();
      el.querySelectorAll('.drop').forEach((d, i) => { markGap(d, result.detail[i].correct, answers[i]); d.disabled = true; });
      el.querySelectorAll('.chip').forEach((c) => { c.disabled = true; c.draggable = false; });
    },
  };
}

// ---------- Re-order Paragraphs ----------

function reorder(el, item) {
  const ids = item.paragraphs.map((_, i) => i); // correct order is 0..n-1
  let order = shuffleChanged(ids);
  const label = new Map(order.map((id, pos) => [id, LETTERS[pos]])); // letters follow the shuffled start
  let locked = false;
  let dragFrom = null;

  function draw() {
    mount(el, html`<ol class="ro-list">${order.map((id, pos) => html`
      <li class="ro-item" draggable="${!locked}" data-pos="${pos}">
        <span class="ro-key" aria-hidden="true">${label.get(id)}</span>
        <span class="ro-text">${item.paragraphs[id]}</span>
        ${locked ? '' : html`<span class="ro-btns">
          <button type="button" class="icon-btn" data-move="-1" aria-label="Move ${label.get(id)} up" ${pos === 0 ? raw('disabled') : ''}>▲</button>
          <button type="button" class="icon-btn" data-move="1" aria-label="Move ${label.get(id)} down" ${pos === order.length - 1 ? raw('disabled') : ''}>▼</button>
        </span>`}
      </li>`)}</ol>`);
  }

  function move(from, to) {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    order = next;
    draw();
  }

  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-move]');
    if (!btn || locked) return;
    const from = Number(btn.closest('.ro-item').dataset.pos);
    const to = from + Number(btn.dataset.move);
    move(from, to);
    el.querySelector(`.ro-item[data-pos="${to}"] [data-move="${btn.dataset.move}"]`)?.focus();
  });
  el.addEventListener('dragstart', (e) => {
    const li = e.target.closest('.ro-item');
    if (!li || locked) return;
    dragFrom = Number(li.dataset.pos);
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragFrom));
  });
  el.addEventListener('dragover', (e) => {
    const li = e.target.closest('.ro-item');
    if (!li || dragFrom === null) return;
    e.preventDefault();
    el.querySelectorAll('.drop-target').forEach((x) => x.classList.remove('drop-target'));
    li.classList.add('drop-target');
  });
  el.addEventListener('drop', (e) => {
    const li = e.target.closest('.ro-item');
    if (!li || dragFrom === null) return;
    e.preventDefault();
    const to = Number(li.dataset.pos);
    const from = dragFrom;
    dragFrom = null;
    move(from, to);
  });
  el.addEventListener('dragend', () => {
    dragFrom = null;
    el.querySelectorAll('.dragging, .drop-target').forEach((x) => x.classList.remove('dragging', 'drop-target'));
  });

  draw();
  return {
    response: () => [...order],
    score: (r) => scoreReorder(ids, r),
    reveal(result) {
      locked = true;
      draw();
      const pairs = result.pairs.map((ok, i) => html`<span class="word-chip ${ok ? 'ok' : 'no'}">${label.get(order[i])} → ${label.get(order[i + 1])} ${ok ? '✓' : '✗'}</span>`);
      const box = document.createElement('div');
      mount(box, html`
        <p class="question">Your pairs</p>
        <div class="pair-row">${pairs}</div>
        <p class="question">Correct order: ${ids.map((id) => label.get(id)).join(' → ')}</p>
        <ol class="ro-list">${ids.map((id) => html`<li class="ro-item"><span class="ro-key">${label.get(id)}</span><span class="ro-text">${item.paragraphs[id]}</span></li>`)}</ol>
      `);
      el.append(box);
    },
  };
}

// ---------- Listening: Fill in the Blanks (typed) ----------

function lFib(el, item, ctx) {
  const parts = parseMarked(item.text);
  const answers = blanksOf(item.text).map((b) => b[0]);
  let n = 0;
  mount(el, html`
    <div class="audio-slot"></div>
    <div class="passage"><p>${parts.map((p) => {
      if (!p.blank) return p.text;
      const i = n++;
      return html`<input class="blank-input" type="text" data-b="${i}" aria-label="Gap ${i + 1}"
        autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">`;
    })}</p></div>
  `);
  audioSlot(el, ctx, { text: spokenText(item.text), url: item.audio, accent: item.accent });
  const inputs = () => [...el.querySelectorAll('.blank-input')];
  return {
    transcript: spokenText(item.text),
    response: () => inputs().map((x) => x.value),
    score: (r) => scoreBlanks(answers, r),
    reveal(result) {
      inputs().forEach((x, i) => { markGap(x, result.detail[i].correct, answers[i]); x.readOnly = true; });
    },
  };
}

// ---------- Highlight Incorrect Words ----------

function hiw(el, item, ctx) {
  const tokens = hiwTokens(item.text);
  const wrong = tokens.map((t, i) => (t.wrong ? i : -1)).filter((i) => i >= 0);
  const picked = new Set();
  let locked = false;
  mount(el, html`
    <div class="audio-slot"></div>
    <p class="passage hiw-text">${tokens.map((t, i) => html`${t.space}<button type="button" class="word" data-t="${i}" aria-pressed="false">${t.text}</button>`)}</p>
  `);
  audioSlot(el, ctx, { text: spokenText(item.text), url: item.audio, accent: item.accent });
  el.addEventListener('click', (e) => {
    const w = e.target.closest('.word');
    if (!w || locked) return;
    const i = Number(w.dataset.t);
    if (picked.has(i)) picked.delete(i); else picked.add(i);
    w.classList.toggle('is-selected', picked.has(i));
    w.setAttribute('aria-pressed', String(picked.has(i)));
  });
  return {
    transcript: spokenText(item.text),
    response: () => [...picked].sort((a, b) => a - b),
    score: (r) => scoreMultiple(wrong, r),
    reveal() {
      locked = true;
      const wrongSet = new Set(wrong);
      el.querySelectorAll('.word').forEach((w) => {
        const i = Number(w.dataset.t);
        w.classList.remove('is-selected');
        w.disabled = true;
        if (wrongSet.has(i)) {
          w.classList.add(picked.has(i) ? 'w-hit' : 'w-missed');
          const fix = document.createElement('span');
          fix.className = 'fix';
          fix.textContent = `${picked.has(i) ? '✓' : '✗ missed'} (said: ${tokens[i].spoken})`;
          w.after(fix);
        } else if (picked.has(i)) {
          w.classList.add('w-false');
          w.setAttribute('aria-label', `${tokens[i].text}: wrongly selected`);
        }
      });
    },
  };
}

// ---------- Write from Dictation ----------

function wfd(el, item, ctx) {
  mount(el, html`
    <div class="audio-slot"></div>
    <label class="sr-only" for="wfd-${item.id}">Type the sentence</label>
    <textarea class="dictation" id="wfd-${item.id}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"
      placeholder="Type the sentence you hear"></textarea>
  `);
  audioSlot(el, ctx, { text: item.sentence, url: item.audio, accent: item.accent });
  const box = el.querySelector('textarea');
  return {
    transcript: item.sentence,
    response: () => box.value,
    score: (r) => scoreDictation(item.sentence, r),
    reveal(result) {
      box.readOnly = true;
      const out = document.createElement('div');
      mount(out, html`<p class="question">Word by word</p><p>${result.detail.map((d) => html`<span class="word-chip ${d.correct ? 'ok' : 'no'}">${d.correct ? '✓' : '✗'} ${d.word}</span>`)}</p>`);
      el.append(out);
    },
  };
}

// Speaking and writing types are built from their definitions in types.js.
const openRenderers = Object.fromEntries(TYPES
  .filter((t) => t.kind === 'speaking' || t.kind === 'writing')
  .map((t) => [t.id, t.kind === 'speaking' ? speaking(t) : writing(t)]));

export const renderers = {
  ...openRenderers,
  'rw-fib': rwFib,
  'r-mcm': choice({ multiple: true, listening: false }),
  ro: reorder,
  'r-fib': rFib,
  'r-mcs': choice({ multiple: false, listening: false }),
  'l-fib': lFib,
  'l-mcm': choice({ multiple: true, listening: true }),
  hcs: choice({ multiple: false, listening: true }),
  'l-mcs': choice({ multiple: false, listening: true }),
  smw: choice({ multiple: false, listening: true, beep: true }),
  hiw,
  wfd,
};
