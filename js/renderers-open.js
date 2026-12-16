// Speaking and writing questions. Same controller shape as renderers.js, plus:
//   finish()  -> async; stops a recording or timer in progress before scoring
// Scores here are practice estimates. Traits that need AI marking (pronunciation,
// grammar, vocabulary, spelling, structure) are listed without a score. ai.js gets
// AI scores for them, and rescore() shows the new numbers.

import { html, mount, paragraphs, formatDuration } from './ui.js';
import { createAudio } from './audio.js';
import { createRecorder } from './recorder.js';
import { renderChart } from './chart.js';
import { spokenText } from './parse.js';
import { aiScored } from './ai.js';
import {
  heardTooLittle,
  words, readAloudContent, repeatContent, shortAnswerContent, keyPointCoverage, contentFromCoverage,
  fluencyEstimate, writingForm, writingChecks, totalTraits,
} from './scoring.js';

const AI_LATER = 'Not measured on this site, so it isn’t counted';

export function traitTable(traits) {
  return html`<div class="table-wrap"><table class="data traits">
    <thead><tr><th>Trait</th><th class="num">Score</th><th>Notes</th></tr></thead>
    <tbody>${traits.map((t) => html`<tr>
      <td>${t.name}</td>
      <td class="num">${t.score === null ? '—' : `${t.score}/${t.max}`}</td>
      <td class="small muted">${t.note ?? ''}</td>
    </tr>`)}</tbody>
  </table></div>`;
}

const zeroNote = (why) => html`<div class="notice error zero-note"><p>${why}</p></div>`;

/** Shows new scores without touching the rest, such as a recording being played. */
function swapTraits(root, result) {
  const old = root.querySelector('table.traits')?.closest('.table-wrap');
  if (!old) return;
  const box = document.createElement('div');
  mount(box, traitTable(result.traits));
  old.replaceWith(box.firstElementChild);
}

function keyPointList(keyPoints, coverage) {
  if (!keyPoints?.length) return '';
  return html`<p class="question">Key points</p><ul class="kp-list">${keyPoints.map((kp, i) => {
    const hit = coverage ? coverage.covered[i] : null;
    return html`<li class="${hit === true ? 'kp-hit' : hit === false ? 'kp-miss' : ''}">${hit === true ? '✓ ' : hit === false ? '✗ ' : ''}${kp.text}</li>`;
  })}</ul>`;
}

// ---------- Speaking ----------

// An item may set "audio" to a real recording (e.g. "/audio/rl-001.mp3");
// otherwise the browser reads the text aloud.
function speakingAudio(type, item) {
  if (type.id === 'sgd') return { parts: item.dialogue, url: item.audio };
  if (type.id === 'rts') return { text: item.situation, accent: item.accent, url: item.audio };
  return { text: item.audioText ?? item.text, accent: item.accent, url: item.audio };
}

export function speaking(type) {
  return (el, item, ctx) => {
    const exam = Boolean(ctx.exam);
    mount(el, html`
      ${type.audio ? html`<div class="audio-slot"></div>` : ''}
      ${type.id === 'ra' ? html`<div class="passage ra-text"><p>${item.text}</p></div>` : ''}
      ${type.id === 'di' ? renderChart(item.chart) : ''}
      ${type.id === 'rts' ? html`<div class="passage situation"><p>${item.situation}</p></div>` : ''}
      <div class="rec-slot"></div>
      <div class="self-slot"></div>
      <div class="after-slot"></div>
    `);

    let outcome = null;
    let selfNeeded = false;
    let resolveDone;
    const done = new Promise((r) => { resolveDone = r; });

    const recorder = createRecorder(el.querySelector('.rec-slot'), {
      prep: type.prep,
      answer: type.answer,
      lang: item.accent === 'en-GB' || item.accent === 'en-AU' ? item.accent : 'en-US',
      exam,
      onDone: (o) => {
        // Don't score a full answer on the few words recognition caught before it dropped out.
        const partial = heardTooLittle(o.metrics, o.transcript, o.recognition) ? o.transcript : '';
        if (partial) o = { ...o, transcript: '', confidence: null, partial };
        outcome = o;
        const heard = Boolean(o.transcript);
        const spoke = (o.metrics?.speechMs ?? 0) > 2000;
        if (o.blocked || partial || (!heard && (o.recognition !== 'ok' || spoke))) {
          selfNeeded = true;
          showSelfCheck(o);
          resolveDone();
          return;
        }
        resolveDone();
        if (!exam) ctx.autoSubmit?.();
      },
    });
    ctx.onCleanup(recorder.destroy);

    if (type.audio) {
      const player = createAudio(el.querySelector('.audio-slot'), {
        ...speakingAudio(type, item),
        allowReplay: false,
        onEnded: () => recorder.start(),
      });
      ctx.onCleanup(player.destroy);
    } else {
      recorder.start();
    }

    function showSelfCheck(o) {
      const canRepeat = Boolean(ctx.restart) && !o.blocked && o.recognition !== 'unsupported';
      const why = o.blocked
        ? 'We couldn’t use your microphone, so say your answer aloud and mark it yourself.'
        : o.recognition === 'unsupported' ? 'Speech recognition isn’t available in this browser, so listen to your recording and mark the content yourself.'
        : `${o.partial ? `Speech recognition missed most of your answer. It only caught “${o.partial}”, so we haven’t scored it.` : 'Speech recognition didn’t catch any words, so we haven’t scored this.'} ${canRepeat ? 'Record it again, or listen' : 'Listen'} to your recording and mark the content yourself.`;
      let body;
      if (type.id === 'ra' || type.id === 'rs') {
        body = html`<fieldset class="options"><legend class="question">How many words did you say correctly?</legend>
          ${[['1', 'All of them, in order'], ['0.75', 'Most of them (more than half)'], ['0.4', 'About half or fewer'], ['0.1', 'Very few']].map(([v, l]) => html`
            <label class="option"><input type="radio" name="self-${item.id}" value="${v}"><span>${l}</span></label>`)}
        </fieldset>`;
      } else if (type.id === 'asq') {
        body = html`<fieldset class="options"><legend class="question">Did your answer match: “${item.answers[0]}”?</legend>
          <label class="option"><input type="radio" name="self-${item.id}" value="1"><span>Yes</span></label>
          <label class="option"><input type="radio" name="self-${item.id}" value="0"><span>No</span></label>
        </fieldset>`;
      } else {
        body = html`<fieldset class="options"><legend class="question">Tick each key point you covered</legend>
          ${item.keyPoints.map((kp, i) => html`<label class="option"><input type="checkbox" value="${i}"><span>${kp.text}</span></label>`)}
        </fieldset>`;
      }
      mount(el.querySelector('.self-slot'), html`
        <div class="notice info"><p>${why}</p></div>
        ${o.audioUrl ? html`<audio controls src="${o.audioUrl}" class="playback"></audio>` : ''}
        ${canRepeat ? html`<p><button type="button" class="btn" data-act="again">Record again</button></p>` : ''}
        ${body}
        <p class="small muted">Then press <strong>${exam ? 'Next' : 'Check answer'}</strong>.</p>
      `);
      el.querySelector('[data-act="again"]')?.addEventListener('click', () => ctx.restart());
    }

    function readSelf() {
      if (!selfNeeded) return null;
      const box = el.querySelector('.self-slot');
      if (type.id === 'ra' || type.id === 'rs' || type.id === 'asq') {
        const v = box.querySelector('input:checked')?.value;
        return v === undefined ? null : Number(v);
      }
      return [...box.querySelectorAll('input:checked')].map((x) => Number(x.value));
    }

    return {
      transcript: type.audio ? (type.id === 'sgd' ? item.dialogue.map((p) => `${p.speaker}: ${p.text}`).join('\n') : spokenText(speakingAudio(type, item).text)) : null,
      /** Resolves to true when the student now has to mark their own answer before it can be scored. */
      async finish() {
        const asked = selfNeeded;
        if (recorder.state === 'starting') await new Promise((r) => { setTimeout(r, 500); });
        if (recorder.state === 'recording') await recorder.finish();
        else if (!outcome && recorder.state !== 'stopping') {
          // Submitted before recording began: no answer.
          recorder.destroy();
          outcome = { transcript: '', recognition: 'ok', metrics: null, skipped: true };
          resolveDone();
        }
        await done;
        return selfNeeded && !asked;
      },
      response: () => ({
        transcript: outcome?.transcript ?? '',
        confidence: outcome?.confidence ?? null,
        recognition: outcome?.recognition ?? null,
        metrics: outcome?.metrics ?? null,
        blocked: Boolean(outcome?.blocked),
        self: readSelf(),
      }),
      score(r) {
        const contentMax = type.traits[0].max;
        let content = 0;
        let contentNote = 'Estimate';
        let coverage = null;
        if (r.transcript) {
          if (type.id === 'ra') content = readAloudContent(item.text, r.transcript, contentMax).score;
          else if (type.id === 'rs') content = repeatContent(item.audioText, r.transcript).score;
          else if (type.id === 'asq') content = shortAnswerContent(item.answers, r.transcript).score;
          else {
            coverage = keyPointCoverage(item.keyPoints, r.transcript);
            content = contentFromCoverage(coverage.ratio, contentMax);
            contentNote = `Estimate: ${coverage.count} of ${coverage.total} key points heard`;
          }
        } else if (r.self !== null && r.self !== undefined) {
          contentNote = 'Your own marking';
          if (type.id === 'ra') content = Math.round(r.self * contentMax);
          else if (type.id === 'rs') content = r.self >= 1 ? 3 : r.self >= 0.75 ? 2 : r.self >= 0.4 ? 1 : 0;
          else if (type.id === 'asq') content = r.self;
          else {
            const ticked = new Set(r.self);
            coverage = { covered: item.keyPoints.map((_, i) => ticked.has(i)), count: ticked.size, total: item.keyPoints.length };
            content = contentFromCoverage(ticked.size / item.keyPoints.length, contentMax);
          }
        } else {
          contentNote = r.metrics?.speechMs ? 'No words recognised' : 'No answer recorded';
        }
        const traits = [{ key: 'content', name: 'Content', score: content, max: contentMax, note: contentNote }];
        let fluencyNotes = [];
        const measured = {};
        // Read Aloud and Repeat Sentence: no words right scores 0, so there's nothing for the AI to add.
        const skipAi = ['ra', 'rs'].includes(type.id) && Boolean(r.transcript) && content === 0;
        if (type.id !== 'asq') {
          let fluency = null;
          let note = 'Not measured (no recording)';
          if (r.metrics && !r.blocked) {
            const f = fluencyEstimate({ ...r.metrics, wordCount: r.transcript ? words(r.transcript).length : null, transcript: r.transcript });
            fluency = f.score;
            fluencyNotes = f.notes;
            note = 'Estimate from pace and pauses';
          }
          if (fluency !== null) measured.fluency = { score: fluency, note };
          if (content === 0 && fluency !== null) { fluency = 0; note = 'No credit when content scores 0'; }
          traits.push({ key: 'fluency', name: 'Oral fluency', score: fluency, max: 5, note });
          traits.push({ key: 'pronunciation', name: 'Pronunciation', score: null, max: 5, note: !aiScored(type) ? AI_LATER : skipAi ? 'Not scored: the response scores 0' : r.transcript ? 'Needs AI scoring (see below)' : 'Needs recognised words to score' });
        }
        return { ...totalTraits(traits), traits, coverage, fluencyNotes, measured, skipAi };
      },
      reveal(result, r) {
        el.querySelectorAll('.self-slot input').forEach((x) => { x.disabled = true; });
        const showPlayback = outcome?.audioUrl && !selfNeeded;
        mount(el.querySelector('.after-slot'), html`
          ${showPlayback ? html`<p class="question">Your recording</p><audio controls src="${outcome.audioUrl}" class="playback"></audio>` : ''}
          ${r.transcript ? html`<p class="question">What the speech recogniser heard</p><p class="heard">${r.transcript}</p>` : ''}
          ${traitTable(result.traits)}
          ${result.fluencyNotes?.length ? html`<ul class="small muted notes">${result.fluencyNotes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
          ${type.id === 'asq' ? html`<p><strong>Accepted answers:</strong> ${item.answers.join(', ')}</p>` : ''}
          ${type.id === 'rs' ? html`<p><strong>Sentence:</strong> ${item.audioText}</p>` : ''}
          ${keyPointList(item.keyPoints, result.coverage)}
          ${item.model ? html`<details><summary>Sample answer</summary><p class="transcript">${item.model}</p></details>` : ''}
        `);
      },
      rescore(result) { swapTraits(el, result); },
    };
  };
}

// ---------- Writing ----------

export function writing(type) {
  return (el, item, ctx) => {
    const exam = Boolean(ctx.exam);
    const [lo, hi] = type.words;
    mount(el, html`
      ${type.audio ? html`<div class="audio-slot"></div>` : ''}
      ${type.id === 'swt' ? html`<div class="passage">${paragraphs(item.passage)}</div>` : ''}
      ${type.id === 'essay' ? html`<div class="prompt"><p>${item.prompt}</p></div>` : ''}
      <div class="write-head">
        <span class="word-count" aria-live="polite">Words: 0 <span class="muted">(${lo}–${hi})</span></span>
        <span class="write-timer" title="Time left">${formatDuration(type.answer * 1000)}</span>
      </div>
      <label class="sr-only" for="w-${item.id}">Your answer</label>
      <textarea class="writing ${type.id}" id="w-${item.id}" spellcheck="false" autocomplete="off" autocorrect="off"
        placeholder="${type.id === 'swt' ? 'Write one sentence…' : 'Start writing…'}"></textarea>
    `);
    const box = el.querySelector('textarea');
    const counter = el.querySelector('.word-count');
    const clock = el.querySelector('.write-timer');

    box.addEventListener('input', () => {
      const n = words(box.value).length;
      const ok = n >= lo && n <= hi;
      counter.classList.toggle('ok', ok);
      mount(counter, html`Words: ${n} <span class="muted">(${lo}–${hi})</span>${ok ? ' ✓' : ''}`);
    });

    // As in the real test, the writing time for Summarize Spoken Text starts
    // once the recording has finished.
    let left = type.answer;
    let timer = null;
    const startTimer = () => {
      if (timer) return;
      timer = setInterval(() => {
        left -= 1;
        clock.textContent = formatDuration(left * 1000);
        if (left <= 60) clock.classList.add('low');
        if (left <= 0) {
          clearInterval(timer);
          box.readOnly = true;
          clock.textContent = 'Time’s up';
          if (!exam) ctx.autoSubmit?.();
        }
      }, 1000);
    };
    ctx.onCleanup(() => clearInterval(timer));

    if (type.audio) {
      clock.title = 'Time left. Starts when the recording ends.';
      const player = createAudio(el.querySelector('.audio-slot'), {
        text: item.audioText, url: item.audio, accent: item.accent, allowReplay: !exam, onEnded: startTimer,
      });
      ctx.onCleanup(player.destroy);
    } else {
      startTimer();
    }

    const after = document.createElement('div');
    return {
      transcript: type.audio ? item.audioText : null,
      async finish() { clearInterval(timer); box.readOnly = true; },
      response: () => box.value,
      score(text) {
        const form = writingForm(type.id, text);
        const coverage = keyPointCoverage(item.keyPoints, text);
        const contentMax = type.traits.find((t) => t.key === 'content').max;
        let content = contentFromCoverage(coverage.ratio, contentMax);
        const zero = form.zeroAll || content === 0;
        const why = form.zeroAll ? form.reason : content === 0 ? 'Content scored 0, so the response scores 0.' : '';
        if (zero) content = 0;
        const traits = type.traits.map((t) => {
          if (t.key === 'content') return { ...t, score: content, note: `Estimate: ${coverage.count} of ${coverage.total} key points` };
          if (t.key === 'form') return { ...t, score: zero ? 0 : form.form, note: form.reason };
          return { ...t, score: null, note: zero ? 'Not scored: the response scores 0' : aiScored(type) ? 'Needs AI scoring (see below)' : AI_LATER };
        });
        return { ...totalTraits(traits), traits, coverage, zeroReason: why, skipAi: form.zeroAll, measured: { form: { score: form.form, note: form.reason } }, checks: writingChecks(type.id, text) };
      },
      reveal(result) {
        box.readOnly = true;
        mount(after, html`
          ${result.zeroReason ? zeroNote(result.zeroReason) : ''}
          ${traitTable(result.traits)}
          ${result.checks.length ? html`<p class="question">Writing checks</p><ul class="checks">${result.checks.map((c) => html`<li class="${c.ok ? 'kp-hit' : 'kp-miss'}">${c.ok ? '✓' : '!'} ${c.text}</li>`)}</ul>` : ''}
          ${keyPointList(item.keyPoints, result.coverage)}
          ${item.model ? html`<details><summary>Sample answer</summary><p class="transcript">${item.model}</p></details>` : ''}
        `);
        el.append(after);
      },
      rescore(result) {
        swapTraits(after, result);
        const notice = after.querySelector('.zero-note');
        if (!result.zeroReason) notice?.remove();
        else if (!notice) {
          const box = document.createElement('div');
          mount(box, zeroNote(result.zeroReason));
          after.prepend(box.firstElementChild);
        }
      },
    };
  };
}
