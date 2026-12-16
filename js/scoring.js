// Scoring for the objective question types, following PTE's published
// partial-credit rules. Pure functions: no DOM, no storage.
//
//   Fill in the blanks (all kinds) ... 1 point per correct blank
//   Multiple choice, multiple answers  +1 per correct option, -1 per wrong one, never below 0
//   Highlight incorrect words ........ +1 per correct word, -1 per wrong word, never below 0
//   Re-order paragraphs .............. 1 point per correctly ordered adjacent pair
//   Single-answer types .............. 1 or 0
//   Write from dictation ............. 1 point per correct word (spelling counts, order doesn't)

/** Lower-case, straighten apostrophes, trim punctuation at the edges, collapse spaces. */
export function normalizeWord(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** Words of a sentence, normalized, empty ones dropped. */
export function words(text) {
  return String(text ?? '').split(/\s+/).map(normalizeWord).filter(Boolean);
}

/** answers: correct string per blank. responses: what the student put in each blank. */
export function scoreBlanks(answers, responses) {
  const detail = answers.map((expected, i) => {
    const given = responses?.[i] ?? '';
    const ok = normalizeWord(expected) !== '' && normalizeWord(given) === normalizeWord(expected);
    return { expected, given, correct: ok };
  });
  return { score: detail.filter((d) => d.correct).length, max: answers.length, detail };
}

/** correct and selected are arrays of option indexes (or word indexes for Highlight Incorrect Words). */
export function scoreMultiple(correct, selected) {
  const want = new Set(correct);
  let hits = 0;
  let wrong = 0;
  for (const choice of new Set(selected ?? [])) {
    if (want.has(choice)) hits += 1;
    else wrong += 1;
  }
  return { score: Math.max(0, hits - wrong), max: want.size, hits, wrong };
}

export function scoreSingle(correct, selected) {
  const ok = selected !== null && selected !== undefined && selected === correct;
  return { score: ok ? 1 : 0, max: 1, correct: ok };
}

/** correctOrder and response are arrays of paragraph ids. */
export function scoreReorder(correctOrder, response) {
  const pairs = new Set();
  for (let i = 0; i < correctOrder.length - 1; i += 1) pairs.add(`${correctOrder[i]}>${correctOrder[i + 1]}`);
  const pairResults = [];
  for (let i = 0; i < (response?.length ?? 0) - 1; i += 1) {
    pairResults.push(pairs.has(`${response[i]}>${response[i + 1]}`));
  }
  return {
    score: pairResults.filter(Boolean).length,
    max: Math.max(0, correctOrder.length - 1),
    pairs: pairResults,
  };
}

/** Each word of the sentence counts once; extra or misspelt typed words score nothing. */
export function scoreDictation(sentence, typed) {
  const available = new Map();
  for (const w of words(typed)) available.set(w, (available.get(w) ?? 0) + 1);
  const detail = words(sentence).map((word) => {
    const left = available.get(word) ?? 0;
    if (left > 0) {
      available.set(word, left - 1);
      return { word, correct: true };
    }
    return { word, correct: false };
  });
  return { score: detail.filter((d) => d.correct).length, max: detail.length, detail };
}

export function totalTraits(traits) {
  const scored = traits.filter((t) => t.score !== null);
  return { score: scored.reduce((s, t) => s + t.score, 0), max: scored.reduce((s, t) => s + t.max, 0) };
}

/**
 * Puts AI scores ({ content: 2, grammar: 1, ... }) into a speaking or writing
 * result and works out the new total. As in the real test, an answer whose
 * content scores 0 scores 0 for everything.
 */
export function withAiScores(result, scores) {
  const has = (key) => Number.isFinite(scores?.[key]);
  const zero = has('content') && scores.content <= 0;
  const traits = result.traits.map((t) => {
    if (has(t.key)) return { ...t, score: zero ? 0 : Math.max(0, Math.min(t.max, Math.round(scores[t.key]))), note: t.key === 'pronunciation' ? 'AI estimate: how clearly your words were understood' : 'Scored by AI' };
    if (zero) return t.score === null && !(t.key in (result.measured ?? {})) ? t : { ...t, score: 0, note: 'No credit when content scores 0' };
    const own = result.measured?.[t.key]; // form and fluency, before any "content scored 0" rule
    return own ? { ...t, ...own } : t;
  });
  return { ...result, ...totalTraits(traits), traits, zeroReason: zero ? 'Content scored 0, so the response scores 0.' : '' };
}

export function percent(score, max) {
  return max > 0 ? Math.round((score / max) * 100) : 0;
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// ---------- Speaking ----------

/** Longest common subsequence of two word lists: how many words match in order. */
export function alignWords(reference, spoken) {
  const a = words(reference);
  const b = words(spoken);
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  const matched = dp[a.length][b.length];
  return { matched, total: a.length, spoken: b.length, missed: a.length - matched, extra: b.length - matched };
}

/** Read Aloud content: words read correctly; extra words count against you. */
export function readAloudContent(reference, transcript, max = 5) {
  const al = alignWords(reference, transcript);
  if (!al.total || !al.matched) return { score: 0, max, ...al };
  const ratio = (al.matched - 0.5 * al.extra) / al.total;
  return { score: Math.round(clamp(ratio, 0, 1) * max), max, ...al };
}

/** Repeat Sentence content: 3 all words in order, 2 at least half, 1 less than half, 0 almost nothing. */
export function repeatContent(reference, transcript) {
  const al = alignWords(reference, transcript);
  const ratio = al.total ? al.matched / al.total : 0;
  const score = ratio === 1 ? 3 : ratio >= 0.5 ? 2 : ratio >= 0.15 ? 1 : 0;
  return { score, max: 3, ...al };
}

/** Answer Short Question: 1 if any accepted answer appears in what was said. */
export function shortAnswerContent(accepted, transcript) {
  const said = ` ${words(transcript).join(' ')} `;
  const ok = (accepted ?? []).some((a) => {
    const w = words(a).join(' ');
    return w && said.includes(` ${w} `);
  });
  return { score: ok ? 1 : 0, max: 1 };
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Key-point coverage for open answers. Each key point is { text, match: ["a|b", "c"] }:
 * covered when every group has at least one alternative in the answer. Alternatives
 * match from the start of a word, so "increas" matches increase, increased, increasing.
 */
export function keyPointCoverage(keyPoints, text) {
  const hay = ` ${words(text).join(' ')} `;
  const covered = (keyPoints ?? []).map((kp) => (kp.match ?? []).every((group) =>
    group.split('|').some((alt) => {
      const w = words(alt).join(' ');
      return w && new RegExp(` ${escapeRe(w)}`).test(hay);
    })));
  const n = covered.filter(Boolean).length;
  return { covered, count: n, total: covered.length, ratio: covered.length ? n / covered.length : 0 };
}

export function contentFromCoverage(ratio, max) {
  return Math.round(clamp(ratio, 0, 1) * max);
}

/**
 * True when speech recognition clearly missed most of an answer, so the words it
 * did catch would give an unfair score. Even slow speech is over one word a second.
 * m: { voicedMs, unheardMs }, from the recorder
 */
export function heardTooLittle(m, transcript, recognition = 'ok') {
  if (!m || !transcript) return false;
  if (m.voicedMs >= 6000 && words(transcript).length < (m.voicedMs / 1000) * 0.7) return true;
  return recognition === 'failed' && m.unheardMs >= 5000; // it stopped for good partway through
}

const FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'er', 'erm', 'ah', 'hmm']);

/**
 * Oral fluency estimate (0–5) from timing measured while recording.
 * m: { speechMs, longPauses, startDelayMs, wordCount|null, transcript|null }
 */
export function fluencyEstimate(m) {
  if (!m || m.speechMs < 1500) return { score: 0, max: 5, notes: ['Very little speech was detected.'] };
  let score = 5;
  const notes = [];
  if (m.longPauses > 0) {
    score -= Math.min(3, m.longPauses);
    notes.push(`${m.longPauses} long pause${m.longPauses === 1 ? '' : 's'} (1 second or more).`);
  }
  if (m.wordCount) {
    const wpm = Math.round(m.wordCount / (m.speechMs / 60000));
    if (wpm < 70) { score -= 2; notes.push(`Slow pace: about ${wpm} words a minute.`); }
    else if (wpm < 100) { score -= 1; notes.push(`A little slow: about ${wpm} words a minute.`); }
    else if (wpm > 190) { score -= 1; notes.push(`Very fast: about ${wpm} words a minute.`); }
    else notes.push(`Good pace: about ${wpm} words a minute.`);
  }
  if (m.startDelayMs > 3000) { score -= 1; notes.push('Late start: you began more than 3 seconds after the tone.'); }
  const fillers = words(m.transcript ?? '').filter((w) => FILLERS.has(w)).length;
  if (fillers) { score -= Math.min(1.5, fillers * 0.5); notes.push(`${fillers} hesitation sound${fillers === 1 ? '' : 's'} (um, er).`); }
  return { score: clamp(Math.round(score), 0, 5), max: 5, notes };
}

// ---------- Writing ----------

export function countWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Number of sentences, counting a final sentence with no full stop. */
export function countSentences(text) {
  const t = String(text ?? '').trim();
  if (!t) return 0;
  const breaks = t.match(/[.!?]+["')\]]*(?=\s+\S)/g)?.length ?? 0;
  return breaks + 1;
}

/**
 * Form score with PTE's word-count rules. zeroAll means the whole response scores 0.
 *   swt:   1 = one sentence of 5–75 words, else 0 (and 0 overall)
 *   essay: 2 = 200–300; 1 = 120–199 or 301–380; else 0 overall
 *   sst:   2 = 50–70;   1 = 40–49 or 71–100;   else 0 overall
 */
export function writingForm(typeId, text) {
  const n = countWords(text);
  const t = String(text ?? '').trim();
  const letters = t.replace(/[^\p{L}]/gu, '');
  const allCaps = letters.length > 10 && letters === letters.toUpperCase();
  const noPunct = n > 15 && !/[.!?,;:]/.test(t);
  const bullets = /^\s*([-*•]|\d+[.)])\s+/m.test(t);
  const bad = allCaps ? 'written in capital letters only' : noPunct ? 'has no punctuation' : bullets ? 'uses bullet points' : '';

  if (typeId === 'swt') {
    if (n < 5 || n > 75) return { form: 0, max: 1, zeroAll: true, words: n, reason: `${n} words: a summary must be 5–75 words.` };
    if (countSentences(t) !== 1) return { form: 0, max: 1, zeroAll: true, words: n, reason: 'Your summary must be exactly one sentence.' };
    if (!/[.!?]["')]?$/.test(t)) return { form: 0, max: 1, zeroAll: true, words: n, reason: 'Finish your sentence with a full stop.' };
    if (bad) return { form: 0, max: 1, zeroAll: true, words: n, reason: `Your answer ${bad}.` };
    return { form: 1, max: 1, zeroAll: false, words: n, reason: `One sentence of ${n} words.` };
  }
  const [lo, hi, lo1, hi1] = typeId === 'essay' ? [200, 300, 120, 380] : [50, 70, 40, 100];
  if (bad) return { form: 0, max: 2, zeroAll: true, words: n, reason: `Your answer ${bad}.` };
  if (n >= lo && n <= hi) return { form: 2, max: 2, zeroAll: false, words: n, reason: `${n} words: within ${lo}–${hi}.` };
  if (n >= lo1 && n <= hi1) return { form: 1, max: 2, zeroAll: false, words: n, reason: `${n} words: outside ${lo}–${hi}, so Form is reduced.` };
  return { form: 0, max: 2, zeroAll: true, words: n, reason: `${n} words: under ${lo1} or over ${hi1} scores 0 overall.` };
}

const LINKERS = ['however', 'therefore', 'moreover', 'furthermore', 'in addition', 'as a result', 'although', 'whereas', 'while',
  'because', 'consequently', 'on the other hand', 'for example', 'for instance', 'in conclusion', 'overall', 'firstly', 'secondly', 'finally', 'nevertheless'];
const UK_US_PAIRS = [['colour', 'color'], ['favour', 'favor'], ['behaviour', 'behavior'], ['centre', 'center'], ['organise', 'organize'],
  ['realise', 'realize'], ['recognise', 'recognize'], ['analyse', 'analyze'], ['programme', 'program'], ['travelling', 'traveling'], ['labour', 'labor'], ['defence', 'defense']];

/** Quick checks shown as feedback. Each: { ok, text }. Not part of the score. */
export function writingChecks(typeId, text) {
  const t = String(text ?? '').trim();
  const checks = [];
  if (!t) return checks;
  const ws = words(t);
  checks.push({ ok: /^["'(]?\p{Lu}/u.test(t), text: 'Starts with a capital letter' });
  checks.push({ ok: /[.!?]["')]?$/.test(t), text: 'Ends with a full stop' });
  const lower = t.toLowerCase();
  const linkers = LINKERS.filter((l) => new RegExp(`\\b${l}\\b`).test(lower));
  if (typeId !== 'swt') {
    checks.push({ ok: linkers.length >= (typeId === 'essay' ? 3 : 1), text: `Linking words used: ${linkers.length ? linkers.join(', ') : 'none'}` });
  }
  if (typeId === 'essay') {
    const paras = t.split(/\n\s*\n/).filter((p) => p.trim()).length;
    checks.push({ ok: paras >= 3, text: `${paras} paragraph${paras === 1 ? '' : 's'} (aim for 4: introduction, two body paragraphs, conclusion)` });
  }
  const sentences = countSentences(t);
  const avg = Math.round(ws.length / Math.max(1, sentences));
  if (typeId !== 'swt') checks.push({ ok: avg <= 30, text: `Average sentence length: ${avg} words` });
  const variety = ws.length ? new Set(ws).size / ws.length : 0;
  if (ws.length >= 40) checks.push({ ok: variety >= 0.45, text: `Vocabulary variety: ${Math.round(variety * 100)}% different words` });
  const ukHits = UK_US_PAIRS.filter(([uk]) => lower.includes(uk)).length;
  const usHits = UK_US_PAIRS.filter(([, us]) => new RegExp(`\\b${us}\\b`).test(lower)).length;
  if (ukHits && usHits) checks.push({ ok: false, text: 'Mixed UK and US spelling. Pick one convention and use it throughout.' });
  return checks;
}

// ---------- Skill estimates on the 10–90 scale ----------

/**
 * Practice estimate per skill. Each answer counts towards every skill its
 * question type feeds (as on Pearson's score report). Pearson doesn't publish
 * how raw marks convert to 10–90, so this is a straight-line estimate:
 * 10 + 80 × average score.
 */
export function skillEstimates(attempts, types, minAnswers = 3) {
  const byId = new Map(types.map((t) => [t.id, t]));
  const acc = {};
  for (const a of attempts) {
    const type = byId.get(a.item_type);
    if (!type || !a.max_score) continue;
    for (const skill of type.skills) {
      acc[skill] ??= { sum: 0, n: 0 };
      acc[skill].sum += a.score / a.max_score;
      acc[skill].n += 1;
    }
  }
  const out = {};
  for (const skill of ['speaking', 'writing', 'reading', 'listening']) {
    const s = acc[skill];
    out[skill] = s && s.n >= minAnswers
      ? { estimate: Math.round(10 + 80 * (s.sum / s.n)), answers: s.n }
      : { estimate: null, answers: s?.n ?? 0 };
  }
  const known = Object.values(out).filter((s) => s.estimate !== null);
  out.overall = known.length === 4
    ? { estimate: Math.round(known.reduce((x, s) => x + s.estimate, 0) / 4), answers: attempts.length }
    : { estimate: null, answers: attempts.length };
  return out;
}
