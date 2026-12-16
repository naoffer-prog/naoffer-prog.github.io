// Speaking recorder: preparation countdown, tone, timed recording.
//
// While recording it
//   - keeps the audio so students can play their answer back (never uploaded),
//   - measures loudness 20 times a second to find pauses and speaking time,
//   - transcribes with the browser's speech recognition where available
//     (Chrome, Edge, Safari). That service is run by the browser maker, which
//     the privacy page explains.
// Like the real test, recording stops after 3 seconds of silence once the
// student has started speaking, or when the time is up.

import { html, mount, formatDuration } from './ui.js';

const SAMPLE_MS = 50;
const LONG_PAUSE_MS = 1000;
const STOP_SILENCE_MS = 3000;
const STALLED_MS = 3500; // this much speech with no new words means recognition has stopped
const MAX_FAILS = 4;

export const recognitionSupported = () => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

function tone(ms = 350) {
  return new Promise((resolve) => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 1000;
      gain.gain.value = 0.1;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); resolve(); }, ms);
    } catch {
      resolve();
    }
  });
}

/**
 * createRecorder(slot, { prep, answer, lang, exam, onDone })
 * onDone({ audioUrl, transcript, confidence (0-1 or null), recognition: 'ok'|'unsupported'|'failed', metrics, blocked })
 * Call start() to begin the preparation countdown.
 */
export function createRecorder(slot, { prep = 0, answer = 40, lang = 'en-US', exam = false, onDone }) {
  const box = document.createElement('div');
  box.className = 'audio-box recorder';
  slot.append(box);

  let state = 'idle';
  let destroyed = false;
  let stream = null;
  let audioCtx = null;
  let mediaRecorder = null;
  let chunks = [];
  let recog = null;
  let sampler = null;
  let ticker = null;
  let committed = [];
  let sessionText = '';
  let sessionSure = []; // [confidence, words] for each finished phrase, where the browser gives it
  let sure = [];
  let useTrack = true;
  let heardAny = false;
  let fails = 0; // errors in a row
  let unheardMs = 0; // speech since the last recognised words
  let restart = null;
  let recognition = recognitionSupported() ? 'ok' : 'unsupported';

  // Loudness tracking
  let samples = [];
  let threshold = 0.015;
  let recordStart = 0;

  function view(status, { progress = null, level = false, buttons = [] } = {}) {
    if (destroyed) return;
    mount(box, html`
      <span class="audio-status" aria-live="polite">${status}</span>
      ${progress !== null ? html`<div class="rec-progress" aria-hidden="true"><div class="meter-fill" data-pct="${progress}"></div></div>` : ''}
      ${level ? html`<div class="rec-level" title="Microphone level" aria-hidden="true"><div class="meter-fill" data-level></div></div>` : ''}
      ${buttons.map((b) => html`<button type="button" class="btn small ${b.primary ? 'primary' : ''}" data-act="${b.act}">${b.label}</button>`)}
    `);
  }

  box.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'skip-prep' && state === 'prep') beginRecording();
    if (act === 'finish' && state === 'recording') finish();
    if (act === 'retry-mic') start();
  });

  async function openMic() {
    if (stream) return true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      return true;
    } catch (e) {
      console.warn('Microphone unavailable', e);
      return false;
    }
  }

  async function start() {
    if (destroyed) return;
    state = 'prep';
    const micOk = navigator.mediaDevices?.getUserMedia ? await openMic() : false;
    if (destroyed) return;
    if (!micOk) {
      state = 'blocked';
      view('Microphone not available. Allow microphone access for this site, then try again.', { buttons: [{ act: 'retry-mic', label: 'Try again' }] });
      onDone?.({ blocked: true, recognition, transcript: '', metrics: null });
      return;
    }
    if (prep <= 0) return beginRecording();
    let left = prep;
    const show = () => view(`Recording starts in ${left} s`, {
      progress: Math.round(((prep - left) / prep) * 100),
      buttons: exam ? [] : [{ act: 'skip-prep', label: 'Start now' }],
    });
    show();
    ticker = setInterval(() => {
      left -= 1;
      if (left <= 0) { clearInterval(ticker); beginRecording(); } else show();
    }, 1000);
  }

  async function beginRecording() {
    clearInterval(ticker);
    if (destroyed || state === 'recording' || state === 'done') return;
    state = 'starting';
    view('Get ready…');
    await tone();
    if (destroyed) return;
    state = 'recording';
    recordStart = performance.now();
    samples = [];

    // Keep the audio for playback.
    chunks = [];
    try {
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      mediaRecorder.start();
    } catch (e) {
      console.warn('MediaRecorder unavailable', e);
      mediaRecorder = null;
    }

    // Loudness sampling for pauses and timing.
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      sampler = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        const t = performance.now() - recordStart;
        samples.push({ t, rms });
        if (samples.length === 6) {
          const floor = Math.min(...samples.map((s) => s.rms));
          threshold = Math.max(0.012, floor * 3);
        }
        const levelEl = box.querySelector('[data-level]');
        if (levelEl) levelEl.style.width = `${Math.min(100, Math.round(rms * 600))}%`;
        checkRecognition(samples.at(-1));
        checkAutoStop(t);
      }, SAMPLE_MS);
    } catch (e) {
      console.warn('Audio analysis unavailable', e);
    }

    startRecognition();

    let left = answer;
    const show = () => view(`Recording… ${formatDuration(left * 1000)} left`, {
      progress: Math.round(((answer - left) / answer) * 100),
      level: true,
      buttons: [{ act: 'finish', label: 'Finish', primary: true }],
    });
    show();
    ticker = setInterval(() => {
      left -= 1;
      if (left <= 0) finish(); else show();
    }, 1000);
  }

  function voiced(s) { return s.rms > threshold; }

  function checkAutoStop(t) {
    if (t < 1000) return;
    const firstVoice = samples.find(voiced);
    if (!firstVoice) {
      if (exam && t > STOP_SILENCE_MS) finish(); // the real test closes the microphone if you don't start within 3 s
      return;
    }
    const last = [...samples].reverse().find(voiced);
    if (last && t - last.t >= STOP_SILENCE_MS) finish();
  }

  // Speech recognition can drop out partway through an answer (a network blip, or
  // the browser closing it). So it listens to the same microphone track we record,
  // and starts again after an error, or when there is speech but no new words.
  function startRecognition() {
    if (!recognitionSupported()) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const r = new SR();
    recog = r;
    unheardMs = 0;
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      if (recog !== r) return;
      fails = 0;
      unheardMs = 0;
      heardAny = true;
      sessionText = [...e.results].map((x) => x[0].transcript.trim()).join(' ').trim();
      sessionSure = [...e.results].filter((x) => x.isFinal && x[0].confidence > 0)
        .map((x) => [x[0].confidence, x[0].transcript.trim().split(/\s+/).length]);
    };
    r.onerror = (e) => {
      if (recog !== r || ['no-speech', 'aborted'].includes(e.error)) return;
      console.warn('Speech recognition error', e.error);
      fails += 1;
      if (['not-allowed', 'service-not-allowed'].includes(e.error) || fails > MAX_FAILS) recognition = 'failed';
      else if (!heardAny) useTrack = !useTrack;
    };
    r.onend = () => { if (recog === r) nextSession(); };
    try {
      const track = stream?.getAudioTracks()[0];
      if (useTrack && track) r.start(track); // older browsers ignore the track and open the microphone
      else r.start();
    } catch (e) {
      console.warn('Speech recognition failed to start', e);
      fails += 1;
      useTrack = !useTrack;
      if (fails > MAX_FAILS) recognition = 'failed';
      nextSession();
    }
  }

  /** Keeps the words heard so far and, while still recording, listens again. */
  function nextSession() {
    recog = null;
    if (sessionText) committed.push(sessionText);
    sessionText = '';
    sure.push(...sessionSure);
    sessionSure = [];
    clearTimeout(restart);
    if (state === 'recording' && recognition === 'ok') {
      restart = setTimeout(() => { if (state === 'recording') startRecognition(); }, 100 + 300 * fails);
    }
  }

  /** Called for each loudness sample: restarts recognition if it has gone quiet on us. */
  function checkRecognition(sample) {
    if (!voiced(sample)) return;
    unheardMs += SAMPLE_MS;
    if (!recog || unheardMs < STALLED_MS) return;
    const old = recog;
    if (!heardAny) useTrack = !useTrack;
    nextSession();
    try { old.abort(); } catch { /* already ended */ }
  }

  function stopRecognition() {
    return new Promise((resolve) => {
      clearTimeout(restart);
      if (!recog) return resolve();
      const done = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(done, 1500); // wait briefly for the last words
      recog.addEventListener('end', done, { once: true });
      try { recog.stop(); } catch { done(); }
    });
  }

  function stopMedia() {
    return new Promise((resolve) => {
      if (!mediaRecorder || mediaRecorder.state === 'inactive') return resolve(null);
      mediaRecorder.onstop = () => resolve(new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' }));
      mediaRecorder.stop();
    });
  }

  function metrics() {
    const v = samples.filter(voiced);
    if (!v.length) return { speechMs: 0, voicedMs: 0, unheardMs: 0, longPauses: 0, startDelayMs: null, totalMs: samples.at(-1)?.t ?? 0 };
    const first = v[0].t;
    const last = v.at(-1).t;
    let longPauses = 0;
    let silentSince = null;
    for (const s of samples) {
      if (s.t < first || s.t > last) continue;
      if (voiced(s)) {
        if (silentSince !== null && s.t - silentSince >= LONG_PAUSE_MS) longPauses += 1;
        silentSince = null;
      } else if (silentSince === null) {
        silentSince = s.t;
      }
    }
    return { speechMs: Math.round(last - first + SAMPLE_MS), voicedMs: v.length * SAMPLE_MS, unheardMs, longPauses, startDelayMs: Math.round(first), totalMs: Math.round(samples.at(-1).t) };
  }

  async function finish() {
    if (state !== 'recording') return;
    state = 'stopping';
    clearInterval(ticker);
    clearInterval(sampler);
    view('Processing your answer…');
    const [blob] = await Promise.all([stopMedia(), stopRecognition()]);
    const m = metrics();
    releaseMic();
    if (destroyed) return;
    state = 'done';
    const transcript = [...committed, sessionText].filter(Boolean).join(' ').trim();
    const heard = [...sure, ...sessionSure];
    const heardWords = heard.reduce((n, [, w]) => n + w, 0);
    const confidence = heardWords ? Math.min(1, Math.round((heard.reduce((n, [c, w]) => n + c * w, 0) / heardWords) * 100) / 100) : null;
    const audioUrl = blob ? URL.createObjectURL(blob) : null;
    view(m.speechMs ? 'Recording complete' : 'No speech detected');
    onDone?.({ audioUrl, transcript, confidence, recognition, metrics: m, blocked: false });
  }

  function releaseMic() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    if (audioCtx && audioCtx.state !== 'closed') audioCtx.close();
    audioCtx = null;
  }

  view('Recording starts after the audio and any preparation time.');

  return {
    start,
    finish,
    get state() { return state; },
    destroy() {
      destroyed = true;
      clearInterval(ticker);
      clearInterval(sampler);
      clearTimeout(restart);
      try { recog?.abort(); } catch { /* ignore */ }
      try { if (mediaRecorder?.state === 'recording') mediaRecorder.stop(); } catch { /* ignore */ }
      releaseMic();
    },
  };
}
