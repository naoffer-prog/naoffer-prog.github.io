// Microphone Check: allow the microphone, watch the level, record 5 seconds
// and play it back. Nothing is uploaded. Route: #/mic

import { html, mount } from '../ui.js';
import { recognitionSupported } from '../recorder.js';

export default function mic(main, ctx) {
  let stream = null;
  let audioCtx = null;
  let frame = null;
  let audioUrl = null;
  const stopAll = () => {
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((t) => t.stop());
    audioCtx?.close().catch(() => {});
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    stream = null; audioCtx = null;
  };
  ctx.onCleanup(stopAll);

  const speech = recognitionSupported();
  mount(main, html`<div class="wrap narrow-wide">
    <h1>Microphone Check</h1>
    <p class="instructions">Check your microphone before speaking questions and mock tests. Use headphones with a microphone in a quiet room.</p>
    <ol class="mic-steps">
      <li class="card">
        <h2>1. Allow your microphone</h2>
        <p class="small muted">Your browser will ask for permission. Choose “Allow”.</p>
        <button type="button" class="btn primary" data-act="allow">Allow microphone</button>
        <div id="mic-status" aria-live="polite"></div>
      </li>
      <li class="card">
        <h2>2. Speak and watch the level</h2>
        <p class="small muted">Say a sentence at your normal volume. The bar should move well into the middle.</p>
        <div class="level-meter" role="img" aria-label="Microphone level"><div class="level-fill" id="level"></div></div>
      </li>
      <li class="card">
        <h2>3. Record and play back</h2>
        <p class="small muted">Record 5 seconds, then listen. You should hear yourself clearly, without echo or crackle.</p>
        <button type="button" class="btn" data-act="record" disabled>Record 5 seconds</button>
        <div id="playback"></div>
      </li>
      <li class="card">
        <h2>4. Speech-to-text</h2>
        ${speech
          ? html`<p class="ok-text">✓ Your browser can turn speech into text, so speaking answers get a content score.</p>`
          : html`<p class="notice warn">This browser can’t turn speech into text. You can still record answers and mark them yourself. For automatic speaking scores, use Chrome or Edge on a computer.</p>`}
      </li>
    </ol>
  </div>`);

  const status = main.querySelector('#mic-status');
  const level = main.querySelector('#level');
  const recordBtn = main.querySelector('[data-act="record"]');
  const say = (kind, text) => mount(status, html`<p class="notice ${kind}">${text}</p>`);

  main.querySelector('[data-act="allow"]').addEventListener('click', async (e) => {
    const allowBtn = e.currentTarget; // currentTarget is gone once we await
    allowBtn.disabled = true;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' });
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (!ctx.alive) return;
      allowBtn.disabled = false;
      say('error', err?.name === 'NotSupportedError'
        ? 'This browser can’t use a microphone here. Use Chrome or Edge, and open the site over https.'
        : err?.name === 'NotAllowedError'
        ? 'The microphone is blocked. Click the padlock or settings icon in the address bar, allow the microphone for this site, then try again.'
        : 'No microphone was found. Plug one in or check your device settings, then try again.');
      return;
    }
    if (!ctx.alive) { stopAll(); return; }
    say('ok', '✓ Microphone allowed. Now speak and watch the level.');
    recordBtn.disabled = false;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    audioCtx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += ((v - 128) / 128) ** 2;
      const pct = Math.min(100, Math.round(Math.sqrt(sum / data.length) * 400));
      level.style.width = `${pct}%`;
      level.classList.toggle('loud', pct > 85);
      frame = requestAnimationFrame(tick);
    };
    tick();
  });

  recordBtn.addEventListener('click', () => {
    if (!stream || !window.MediaRecorder) return;
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => {
      if (!ctx.alive) return;
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      audioUrl = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
      mount(main.querySelector('#playback'), html`<audio controls src="${audioUrl}"></audio>`);
      recordBtn.disabled = false;
      recordBtn.textContent = 'Record again';
    };
    rec.start();
    recordBtn.disabled = true;
    let left = 5;
    recordBtn.textContent = `Recording… ${left}`;
    const t = setInterval(() => {
      left -= 1;
      if (left > 0 && ctx.alive) { recordBtn.textContent = `Recording… ${left}`; return; }
      clearInterval(t);
      if (rec.state === 'recording') rec.stop();
    }, 1000);
    ctx.onCleanup(() => clearInterval(t));
  });
}
