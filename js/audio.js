// Listening audio. Plays item.audio (a recorded file) when the question has
// one; otherwise reads the text with the browser's built-in voices, which costs
// nothing. Replace with recorded or pre-generated audio as the bank grows.

import { html, mount } from './ui.js';

const PREP_SECONDS = 3;

function hasSpeech() {
  return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

function needsGesture() {
  // Browsers block audio until the visitor has interacted with the page.
  return navigator.userActivation ? !navigator.userActivation.hasBeenActive : false;
}

function loadVoices() {
  return new Promise((resolve) => {
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const timer = setTimeout(() => resolve(speechSynthesis.getVoices()), 1500);
    speechSynthesis.addEventListener('voiceschanged', () => {
      clearTimeout(timer);
      resolve(speechSynthesis.getVoices());
    }, { once: true });
  });
}

/** Best English voice for an accent; `skip` voices are avoided so speakers sound different. */
function pickVoice(voices, accent, skip = []) {
  const want = (accent || 'en-GB').toLowerCase();
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang));
  const score = (v) => {
    const lang = v.lang.replace('_', '-').toLowerCase();
    return (lang === want ? 10 : 0) + (/natural|neural|online|google/i.test(v.name) ? 3 : 0)
      + (lang === 'en-us' || lang === 'en-gb' ? 1 : 0) - (skip.includes(v) ? 20 : 0);
  };
  return english.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function sentences(text) {
  // Chrome cuts off long utterances, so speak one sentence at a time.
  return String(text).match(/[^.!?;]+[.!?;]+["')\]]*\s*|[^.!?;]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
}

function beep(ms = 700) {
  return new Promise((resolve) => {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.value = 0.12;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); resolve(); }, ms);
    } catch {
      resolve();
    }
  });
}

/**
 * Renders an audio panel into slot and starts playback after a short countdown.
 *   parts:       [{ text, accent, speaker }] for several speakers (otherwise text + accent)
 *   allowReplay: false in exam mode (audio plays once, as in the real test)
 *   onEnded:     called once, after the first full play (or if audio is unavailable)
 * Returns { destroy } so the page can stop audio when the student leaves.
 */
export function createAudio(slot, {
  text, url, accent, parts, beepAtEnd = false, allowReplay = true, onEnded,
  transcript = parts ? parts.map((p) => `${p.speaker ? `${p.speaker}: ` : ''}${p.text}`).join('\n') : text,
}) {
  let endedOnce = false;
  const ended = () => { if (!endedOnce) { endedOnce = true; onEnded?.(); } };
  const box = document.createElement('div');
  box.className = 'audio-box';
  slot.append(box);

  let destroyed = false;
  let timer = null;
  let audioEl = null;
  let run = 0; // increments on every play so stale callbacks stop

  function view(status, { bar = '', play = null, showTranscript = false } = {}) {
    if (destroyed) return;
    mount(box, html`
      <span class="audio-status" aria-live="polite">${status}</span>
      <div class="audio-bar ${bar}" aria-hidden="true"></div>
      ${play ? html`<button type="button" class="btn small" data-act="play">${play}</button>` : ''}
      ${showTranscript ? html`<button type="button" class="btn small" data-act="transcript">Show transcript</button>` : ''}
    `);
  }

  box.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'play') countdown(0);
    if (act === 'transcript') {
      if (!box.querySelector('.transcript')) {
        const t = document.createElement('div');
        t.className = 'transcript';
        t.textContent = transcript + (beepAtEnd ? ' … [beep]' : '');
        box.append(t);
      }
    }
  });

  function stopAll() {
    run += 1;
    clearInterval(timer);
    if (hasSpeech()) speechSynthesis.cancel();
    if (audioEl) { audioEl.pause(); audioEl = null; }
  }

  function countdown(seconds) {
    stopAll();
    let left = seconds;
    if (left <= 0) return play();
    view(`Starting in ${left} s`, {});
    timer = setInterval(() => {
      left -= 1;
      if (left <= 0) { clearInterval(timer); play(); } else view(`Starting in ${left} s`, {});
    }, 1000);
  }

  async function play() {
    const myRun = ++run;
    const alive = () => !destroyed && myRun === run;
    view('Playing…', { bar: 'playing' });
    try {
      if (url) await playFile(alive);
      else await speak(alive);
      if (!alive()) return;
      if (beepAtEnd) await beep();
      if (!alive()) return;
      view('Finished', { bar: 'done', play: allowReplay ? 'Replay' : null });
      ended();
    } catch (err) {
      if (!alive()) return;
      console.warn('Audio failed:', err);
      view('Audio isn’t available in this browser.', { play: 'Try again', showTranscript: true });
      ended();
    }
  }

  function playFile(alive) {
    return new Promise((resolve, reject) => {
      audioEl = new Audio(url);
      audioEl.addEventListener('ended', resolve, { once: true });
      audioEl.addEventListener('error', () => reject(new Error('Could not load audio file')), { once: true });
      audioEl.play().catch(reject);
      if (!alive()) audioEl.pause();
    });
  }

  async function speak(alive) {
    if (!hasSpeech()) throw new Error('Speech synthesis not supported');
    const voices = await loadVoices();
    const segments = parts ?? [{ text, accent }];
    const bySpeaker = new Map();
    const queue = [];
    for (const seg of segments) {
      const key = seg.speaker ?? '';
      if (!bySpeaker.has(key)) bySpeaker.set(key, pickVoice(voices, seg.accent ?? accent, [...bySpeaker.values()]));
      for (const chunk of sentences(seg.text)) queue.push({ chunk, voice: bySpeaker.get(key), accent: seg.accent ?? accent });
    }
    for (const { chunk, voice, accent: acc } of queue) {
      if (!alive()) return;
      await new Promise((resolve, reject) => {
        const u = new SpeechSynthesisUtterance(chunk);
        if (voice) { u.voice = voice; u.lang = voice.lang; } else { u.lang = acc || 'en-GB'; }
        u.rate = 0.95;
        let started = false;
        const watchdog = setTimeout(() => { if (!started) { speechSynthesis.cancel(); reject(new Error('Speech did not start')); } }, 4000);
        u.onstart = () => { started = true; };
        u.onend = () => { clearTimeout(watchdog); resolve(); };
        u.onerror = (e) => {
          clearTimeout(watchdog);
          if (e.error === 'interrupted' || e.error === 'canceled') resolve();
          else reject(new Error(e.error || 'Speech error'));
        };
        speechSynthesis.speak(u);
      });
    }
  }

  if (!url && !hasSpeech()) {
    view('Audio isn’t available in this browser.', { showTranscript: true });
    setTimeout(ended, 0);
  } else if (needsGesture()) {
    view('Ready', { play: 'Play audio' });
  } else {
    countdown(PREP_SECONDS);
  }

  return {
    destroy() {
      destroyed = true;
      stopAll();
    },
  };
}
