// Open /tests/ in a browser. Checks the scoring rules and validates every
// question file, so new content can't silently break the site.

import {
  normalizeWord, scoreBlanks, scoreMultiple, scoreSingle, scoreReorder, scoreDictation,
  alignWords, readAloudContent, repeatContent, shortAnswerContent, keyPointCoverage, contentFromCoverage,
  fluencyEstimate, heardTooLittle, countWords, countSentences, writingForm, writingChecks, skillEstimates,
} from '../js/scoring.js';
import { parseMarked, blanksOf, spokenText, hiwTokens } from '../js/parse.js';
import { TYPES, zoneOf } from '../js/types.js';
import { renderers } from '../js/renderers.js';
import { toE164, splitE164, guessCountry, formatPhone } from '../js/phone.js';
import { friendlyError } from '../js/auth.js';
import { config } from '../js/config.js';
import { MOCK_KINDS, parseMockId, mockTitle, mockId, kindTypes, whatsappLink } from '../js/mocks.js';
import { difficulties, itemTitle } from '../js/item-meta.js';
import { practiceState, canPractise, practiceButtonLabel } from '../js/practice-access.js';

const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, ok: true }); } catch (e) { results.push({ name, ok: false, msg: e.message }); }
}
function eq(actual, expected, label = '') {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label} expected ${b}, got ${a}`);
}
function ok(cond, label) { if (!cond) throw new Error(label); }

// ---------- Accounts: phone numbers and messages ----------
test('phone numbers become +E.164', () => {
  eq(toE164('IN', '98765 43210'), { phone: '+919876543210' });
  eq(toE164('IN', '+91 98765-43210'), { phone: '+919876543210' }, 'own + prefix');
  eq(toE164('IN', '0091 98765 43210'), { phone: '+919876543210' }, '00 prefix');
  eq(toE164('IN', '919876543210'), { phone: '+919876543210' }, 'country code typed without +');
  eq(toE164('AU', '0412 345 678'), { phone: '+61412345678' }, 'trunk 0 dropped');
  eq(toE164('NZ', '021 123 4567'), { phone: '+64211234567' }, 'country with no length check');
  ok(toE164('IN', '98765 4321').error, '9 digits for India is an error');
  ok(toE164('IN', '').error, 'empty is an error');
  ok(toE164('IN', 'call me').error, 'letters are an error');
  ok(toE164('IN', '+12').error, 'too short international number');
});
test('phone numbers split back for editing and display', () => {
  eq(splitE164('+919876543210', 'IN'), { iso: 'IN', local: '9876543210' });
  eq(splitE164('+9779812345678', 'IN'), { iso: 'NP', local: '9812345678' }, 'longest code wins');
  eq(splitE164('+61412345678', 'AU'), { iso: 'AU', local: '412345678' });
  eq(splitE164('', 'AU'), { iso: 'AU', local: '' });
  eq(formatPhone('+919876543210'), '+91 98765 43210');
});

// ---------- Mock tests, WhatsApp and question lists ----------
test('mock test ids and titles', () => {
  eq(parseMockId('full-3')?.n, 3);
  eq(parseMockId('reading-12')?.kind.id, 'reading');
  eq(parseMockId('exam-1'), null, 'unknown kind');
  eq(parseMockId('full-'), null, 'no number');
  eq(parseMockId('full-1; drop'), null, 'junk');
  eq(mockTitle('listening-2'), 'Listening Mock 2');
  eq(mockTitle('full-10'), 'Full Mock 10');
  eq(mockId('speaking', 4), 'speaking-4');
});
test('mock kinds cover every question type exactly once (full covers all)', () => {
  const full = kindTypes(MOCK_KINDS.find((k) => k.id === 'full'));
  eq(full.length, TYPES.length, 'full mock has every type');
  const parts = MOCK_KINDS.filter((k) => k.id !== 'full').flatMap((k) => kindTypes(k).map((t) => t.id));
  eq(parts.length, TYPES.length, 'sections add up to all types');
  eq(new Set(parts).size, TYPES.length, 'no type in two sections');
});
test('zones: SST counts as listening, SWT and essay as writing', () => {
  const z = (id) => zoneOf(TYPES.find((t) => t.id === id));
  eq([z('ra'), z('swt'), z('essay'), z('sst'), z('wfd'), z('ro')], ['speaking', 'writing', 'writing', 'listening', 'listening', 'reading']);
});
test('WhatsApp link has the number and a filled-in message', () => {
  const saved = config.whatsappNumber;
  try {
    config.whatsappNumber = '+91 98765-43210';
    const link = whatsappLink({ email: 'student@example.test' }, { full_name: 'Asha Rao' });
    ok(link.startsWith('https://wa.me/919876543210?text='), 'number digits only');
    const text = decodeURIComponent(link.split('text=')[1]);
    ok(/unlock my mock tests/.test(text) && /Name: Asha Rao/.test(text) && /Email: student@example\.test/.test(text), 'message');
    const help = decodeURIComponent(whatsappLink(null, null, 'help').split('text=')[1]);
    ok(/have a question/.test(help) && !/unlock/.test(help) && !/Email:/.test(help), 'help message, guest');
    const reset = decodeURIComponent(whatsappLink({ email: 'a@b.test' }, null, 'reset').split('text=')[1]);
    ok(/forgotten my .* password/.test(reset) && /Email: a@b\.test/.test(reset) && !/unlock/.test(reset), 'reset message has the email');
    const practice = decodeURIComponent(whatsappLink({ email: 'a@b.test', provider: 'google' }, { full_name: 'Asha Rao' }, 'practice').split('text=')[1]);
    ok(/unlock free practising/.test(practice) && /Google sign-up mail ID: a@b\.test/.test(practice) && /Name: Asha Rao/.test(practice), 'practice message, Google');
    const practiceEmail = decodeURIComponent(whatsappLink({ email: 'a@b.test', provider: 'email' }, null, 'practice').split('text=')[1]);
    ok(/Sign-up mail ID: a@b\.test/.test(practiceEmail) && !/Google/.test(practiceEmail), 'practice message, email');
    config.whatsappNumber = '';
    eq(whatsappLink({ email: 'a@b.c' }, null), null, 'no number, no link');
  } finally {
    config.whatsappNumber = saved;
  }
});
test('free practice: 5 different questions, then locked until unlocked', () => {
  const did = (...ids) => ids.map((id) => ({ item_id: id, item_type: id.split('-')[0] }));
  const none = practiceState(5, false, []);
  ok(!none.unlimited && !none.reached && canPractise(none, 'ra-001'), 'new student can start');
  const four = practiceState(5, false, did('ra-001', 'ra-001', 'ra-001', 'rs-002', 'wfd-001', 'ro-004'));
  eq(four.used.size, 4, 'repeats count once');
  ok(canPractise(four, 'asq-001'), 'a fifth question is open');
  const five = practiceState(5, false, did('ra-001', 'rs-002', 'wfd-001', 'ro-004', 'asq-001', 'hcs-009'));
  ok(five.reached && five.used.size === 5, 'limit reached');
  ok(canPractise(five, 'ra-001') && canPractise(five, 'asq-001'), 'free questions stay open');
  ok(!canPractise(five, 'hcs-009') && !canPractise(five, 'di-001'), 'everything else is locked');
  ok(canPractise(practiceState(5, true, did('a-1', 'b-1', 'c-1', 'd-1', 'e-1', 'f-1')), 'di-001'), 'unlocked by an admin');
  ok(practiceState(0, false, did('a-1')).unlimited, '0 means no limit');
  ok(/Google sign-up mail ID/.test(practiceButtonLabel({ provider: 'google' })) && !/Google/.test(practiceButtonLabel({ provider: 'email' })), 'button names the right mail ID');
});
test('difficulty splits a type into thirds, with an override', () => {
  const items = ['a', 'bb', 'ccc', 'dddd', 'eeeee', 'ffffff'].map((text, i) => ({ id: `x-${i}`, text }));
  const d = difficulties(items);
  eq([...d.values()], ['Easy', 'Easy', 'Medium', 'Medium', 'Hard', 'Hard']);
  items[0].difficulty = 'hard';
  eq(difficulties(items).get('x-0'), 'Hard');
});
test('question titles never reveal the text', () => {
  eq(itemTitle({ id: 'wfd-001', sentence: 'secret' }, 0), 'Question 1');
  eq(itemTitle({ id: 'ra-001', title: 'City parks' }, 4), 'City parks');
});
test('country guess ignores the en-US browser default', () => {
  eq(guessCountry(['en-AU', 'en'], 'IN'), 'AU');
  eq(guessCountry(['en-US', 'en'], 'IN'), 'IN');
  eq(guessCountry(['ne-NP'], 'IN'), 'NP');
  eq(guessCountry([], 'XX'), 'IN', 'unknown default falls back to India');
});
test('Supabase errors get plain-English messages', () => {
  const msg = (message, code = '', status = 400) => friendlyError(Object.assign(new Error(message), { code, status }));
  ok(/email already exists/.test(msg('User already registered', 'user_already_exists')), 'email taken');
  ok(/don’t match/.test(msg('Invalid login credentials', 'invalid_credentials')), 'bad password');
  ok(/expired or was already used/.test(msg('Email link is invalid or has expired', 'otp_expired')), 'old link');
  ok(/Too many attempts/.test(msg('For security purposes, you can only request this after 52 seconds.', 'over_email_send_rate_limit', 429)), 'rate limit');
  ok(/couldn’t send the email/.test(msg('Error sending recovery email', 'unexpected_failure', 500)), 'email not sent');
  ok(/confirm your email/.test(msg('Email not confirmed', 'email_not_confirmed')), 'unconfirmed');
  ok(/at least 8/.test(msg('Password should be at least 6 characters.', 'weak_password', 422)), 'weak password');
  eq(msg('Something unusual'), 'Something unusual', 'unknown errors pass through');
});

// ---------- Objective scoring ----------
test('normalizeWord trims punctuation and case', () => {
  eq(normalizeWord('  Hello, '), 'hello');
  eq(normalizeWord('Don’t'), "don't");
  eq(normalizeWord('long-term.'), 'long-term');
});
test('blanks: 1 point each, case-insensitive', () => {
  eq(scoreBlanks(['a', 'Bee', 'c'], ['A', 'bee', 'x']).score, 2);
  eq(scoreBlanks(['a', 'b'], []).score, 0);
});
test('multiple answers: +1 right, −1 wrong, floor 0', () => {
  eq(scoreMultiple([0, 2, 4], [0, 2]).score, 2);
  eq(scoreMultiple([0, 2, 4], [0, 1]).score, 0);
  eq(scoreMultiple([0, 2], [0, 1, 3]).score, 0);
  eq(scoreMultiple([0, 2], [0, 2, 3]).score, 1);
  eq(scoreMultiple([0, 2], [0, 1, 2, 3]).score, 0, 'select-all guessing');
  eq(scoreMultiple([1, 2], []).max, 2);
});
test('single answer: 1 or 0', () => {
  eq(scoreSingle(2, 2).score, 1);
  eq(scoreSingle(2, 1).score, 0);
  eq(scoreSingle(0, null).score, 0);
});
test('re-order: 1 per correct adjacent pair', () => {
  eq(scoreReorder([0, 1, 2, 3, 4], [0, 1, 2, 3, 4]).score, 4);
  eq(scoreReorder([0, 1, 2, 3], [1, 2, 3, 0]).score, 2);
  eq(scoreReorder([0, 1, 2, 3], [3, 2, 1, 0]).score, 0);
  eq(scoreReorder([0, 1, 2, 3, 4], [0, 1, 3, 4, 2]).score, 2);
});
test('dictation: each correct word once, order-free, spelling counts', () => {
  const s = 'The lecture has been moved to the main hall.';
  eq(scoreDictation(s, 'the lecture has been moved to the main hall').score, 9);
  eq(scoreDictation(s, 'lecture moved main hall the').score, 5);
  eq(scoreDictation(s, 'the lectur has been moved').score, 4);
  eq(scoreDictation(s, '').score, 0);
});

// ---------- Speaking ----------
test('alignWords counts in-order matches', () => {
  const r = alignWords('the cat sat on the mat', 'the cat sat on a mat');
  eq([r.matched, r.missed, r.extra], [5, 1, 1]);
});
test('read aloud content', () => {
  const t = 'One two three four five six seven eight nine ten';
  eq(readAloudContent(t, t).score, 5);
  eq(readAloudContent(t, '').score, 0);
  ok(readAloudContent(t, 'one two three four five').score < 5, 'half read scores less');
});
test('repeat sentence content 3/2/1/0', () => {
  const s = 'Please make sure you return your library books before the end of the month.';
  eq(repeatContent(s, s).score, 3);
  eq(repeatContent(s, 'please make sure you return your library books before the end').score, 2);
  eq(repeatContent(s, 'please return your books').score, 1);
  eq(repeatContent(s, 'hello').score, 0);
});
test('short answer', () => {
  eq(shortAnswerContent(['boarding pass'], 'a boarding pass').score, 1);
  eq(shortAnswerContent(['heart'], 'the lungs').score, 0);
  eq(shortAnswerContent(['decade'], 'It is called a decade.').score, 1);
});
test('key point coverage with prefixes and groups', () => {
  const kps = [{ text: 'a', match: ['increas|rose'] }, { text: 'b', match: ['bus', 'third|34'] }, { text: 'c', match: ['train'] }];
  const c = keyPointCoverage(kps, 'Use increased a lot. The bus is used by a third.');
  eq(c.covered, [true, true, false]);
  eq(contentFromCoverage(c.ratio, 5), 3);
});
test('too few words recognised', () => {
  const four = 'volunteering offers benefits that';
  eq(heardTooLittle({ voicedMs: 18000, unheardMs: 0 }, four), true); // a full answer, cut off
  eq(heardTooLittle({ voicedMs: 3000, unheardMs: 0 }, four), false); // a short answer
  eq(heardTooLittle({ voicedMs: 18000, unheardMs: 0 }, 'word '.repeat(20)), false); // slow speech
  eq(heardTooLittle({ voicedMs: 30000, unheardMs: 12000 }, 'word '.repeat(40), 'failed'), true);
  eq(heardTooLittle({ voicedMs: 30000, unheardMs: 12000 }, 'word '.repeat(40), 'ok'), false);
  eq(heardTooLittle({ voicedMs: 18000, unheardMs: 18000 }, ''), false); // nothing heard is handled separately
  eq(heardTooLittle(null, four), false);
});
test('fluency estimate', () => {
  eq(fluencyEstimate({ speechMs: 30000, longPauses: 0, startDelayMs: 500, wordCount: 70, transcript: '' }).score, 5);
  eq(fluencyEstimate({ speechMs: 30000, longPauses: 2, startDelayMs: 500, wordCount: 70, transcript: '' }).score, 3);
  eq(fluencyEstimate({ speechMs: 30000, longPauses: 0, startDelayMs: 4000, wordCount: 30, transcript: 'um er' }).score, 1);
  eq(fluencyEstimate({ speechMs: 500, longPauses: 0 }).score, 0);
});

// ---------- Writing ----------
test('word and sentence counts', () => {
  eq(countWords(' One, two —  three. '), 3);
  eq(countSentences('One sentence here.'), 1);
  eq(countSentences('One. Two! Three?'), 3);
  eq(countSentences('No final stop'), 1);
});
test('SWT form: one sentence, 5–75 words', () => {
  eq(writingForm('swt', 'Urban farming has benefits but faces obstacles.').form, 1);
  eq(writingForm('swt', 'Too short.').zeroAll, true);
  eq(writingForm('swt', 'First sentence is here. Second sentence is here.').form, 0);
  eq(writingForm('swt', Array(80).fill('word').join(' ') + '.').zeroAll, true);
  eq(writingForm('swt', 'This summary has no full stop at the end').form, 0);
});
test('Essay form: 200–300 = 2, 120–199 / 301–380 = 1, else 0 overall', () => {
  const essay = (n) => `${Array(n).fill('word').join(' ')}.`;
  eq(writingForm('essay', essay(250)).form, 2);
  eq(writingForm('essay', essay(150)).form, 1);
  eq(writingForm('essay', essay(350)).form, 1);
  eq(writingForm('essay', essay(100)).zeroAll, true);
  eq(writingForm('essay', essay(400)).zeroAll, true);
});
test('SST form: 50–70 = 2, 40–49 / 71–100 = 1, else 0 overall', () => {
  const t = (n) => `${Array(n).fill('word').join(' ')}.`;
  eq(writingForm('sst', t(60)).form, 2);
  eq(writingForm('sst', t(45)).form, 1);
  eq(writingForm('sst', t(90)).form, 1);
  eq(writingForm('sst', t(30)).zeroAll, true);
});
test('writing form rejects all caps', () => {
  eq(writingForm('sst', `${Array(60).fill('WORD').join(' ')}.`).zeroAll, true);
});
test('writing checks flag mixed UK/US spelling', () => {
  ok(writingChecks('essay', 'The colour and the color differ.').some((c) => !c.ok && /Mixed/.test(c.text)), 'mixed spelling flagged');
});

// ---------- Skill estimates ----------
test('skill estimates: 10 + 80 × average, by skills fed', () => {
  const types = [{ id: 'a', skills: ['reading'] }, { id: 'b', skills: ['reading', 'writing'] }];
  const est = skillEstimates([
    { item_type: 'a', score: 1, max_score: 1 },
    { item_type: 'b', score: 0, max_score: 2 },
  ], types, 1);
  eq(est.reading.estimate, 50);
  eq(est.writing.estimate, 10);
  eq(est.speaking.estimate, null);
  eq(est.overall.estimate, null);
});

// ---------- Parsing ----------
test('parseMarked and spokenText', () => {
  eq(blanksOf('A {b|c} d {e}.'), [['b', 'c'], ['e']]);
  eq(spokenText('It is {claimed|said}, {often}.'), 'It is said, often.');
  eq(parseMarked('{x}').length, 1);
});
test('hiwTokens keeps punctuation with marked words', () => {
  const t = hiwTokens('It is often {claimed|said}. In reality {x|y} works');
  eq(t.map((x) => x.text), ['It', 'is', 'often', 'claimed.', 'In', 'reality', 'x', 'works']);
  eq(t.filter((x) => x.wrong).map((x) => x.spoken), ['said', 'y']);
  eq(t.map((x) => x.space), ['', ' ', ' ', ' ', ' ', ' ', ' ', ' ']);
});

// ---------- Content validation ----------
function validateItem(type, it, seen) {
  ok(typeof it.id === 'string' && it.id.startsWith(`${type.id}-`), `id "${it.id}" should start with "${type.id}-"`);
  ok(!seen.has(it.id), `duplicate id ${it.id}`);
  seen.add(it.id);
  const kps = () => {
    ok(Array.isArray(it.keyPoints) && it.keyPoints.length >= 3, `${it.id}: needs at least 3 keyPoints`);
    it.keyPoints.forEach((k) => ok(k.text && Array.isArray(k.match) && k.match.length, `${it.id}: bad key point`));
  };
  const options = (multi) => {
    ok(Array.isArray(it.options) && it.options.length >= 3, `${it.id}: needs 3+ options`);
    if (multi) {
      ok(Array.isArray(it.answer) && it.answer.length >= 1 && it.answer.length < it.options.length, `${it.id}: bad answer list`);
      it.answer.forEach((a) => ok(Number.isInteger(a) && a >= 0 && a < it.options.length, `${it.id}: answer out of range`));
    } else {
      ok(Number.isInteger(it.answer) && it.answer >= 0 && it.answer < it.options.length, `${it.id}: answer out of range`);
    }
  };
  switch (type.id) {
    case 'rw-fib':
      ok(blanksOf(it.text).length >= 3, `${it.id}: needs 3+ gaps`);
      blanksOf(it.text).forEach((b) => ok(b.length >= 3 && new Set(b).size === b.length, `${it.id}: each gap needs 3+ distinct options`));
      break;
    case 'r-fib':
      ok(blanksOf(it.text).length >= 3, `${it.id}: needs 3+ gaps`);
      ok(Array.isArray(it.distractors) && it.distractors.length >= 1, `${it.id}: needs distractors`);
      it.distractors.forEach((d) => ok(!blanksOf(it.text).some((b) => b[0] === d), `${it.id}: distractor "${d}" is also an answer`));
      break;
    case 'l-fib':
      ok(blanksOf(it.text).length >= 3, `${it.id}: needs 3+ gaps`);
      break;
    case 'hiw':
      ok(blanksOf(it.text).length >= 2, `${it.id}: needs 2+ changed words`);
      blanksOf(it.text).forEach((b) => ok(b.length === 2 && b[0].toLowerCase() !== b[1].toLowerCase(), `${it.id}: {shown|spoken} must differ`));
      break;
    case 'ro':
      ok(Array.isArray(it.paragraphs) && it.paragraphs.length >= 3, `${it.id}: needs 3+ paragraphs`);
      break;
    case 'r-mcm': case 'r-mcs':
      ok(it.passage && it.question, `${it.id}: needs passage and question`);
      options(type.id === 'r-mcm');
      break;
    case 'l-mcm': case 'l-mcs':
      ok(it.audioText && it.question, `${it.id}: needs audioText and question`);
      options(type.id === 'l-mcm');
      break;
    case 'hcs': case 'smw':
      ok(it.audioText, `${it.id}: needs audioText`);
      options(false);
      break;
    case 'wfd':
      ok(countWords(it.sentence) >= 5, `${it.id}: sentence too short`);
      break;
    case 'ra':
      ok(countWords(it.text) <= 60, `${it.id}: Read Aloud text must be 60 words or fewer (has ${countWords(it.text)})`);
      break;
    case 'rs':
      ok(countWords(it.audioText) >= 5 && countWords(it.audioText) <= 20, `${it.id}: sentence length`);
      break;
    case 'asq':
      ok(it.audioText && it.answers?.length, `${it.id}: needs audioText and answers`);
      break;
    case 'di':
      ok(it.chart && ['bar', 'line', 'pie', 'table'].includes(it.chart.kind), `${it.id}: bad chart kind`);
      if (it.chart.kind === 'bar' || it.chart.kind === 'line') {
        it.chart.series.forEach((s) => ok(s.values.length === it.chart.categories.length, `${it.id}: series length`));
        ok(it.chart.series.length <= 3, `${it.id}: max 3 series`);
      }
      if (it.chart.kind === 'pie') ok(it.chart.slices.length <= 6, `${it.id}: max 6 slices`);
      kps();
      break;
    case 'rl': case 'sst':
      ok(countWords(it.audioText) >= 80, `${it.id}: lecture too short`);
      kps();
      break;
    case 'sgd':
      ok(Array.isArray(it.dialogue) && new Set(it.dialogue.map((d) => d.speaker)).size >= 2, `${it.id}: needs 2+ speakers`);
      kps();
      break;
    case 'rts':
      ok(countWords(it.situation) <= 60, `${it.id}: situation must be 60 words or fewer`);
      kps();
      break;
    case 'swt':
      ok(countWords(it.passage) <= 300, `${it.id}: passage must be 300 words or fewer (has ${countWords(it.passage)})`);
      kps();
      if (it.model) eq(writingForm('swt', it.model).form, 1, `${it.id} model answer form`);
      break;
    case 'essay':
      ok(it.prompt, `${it.id}: needs prompt`);
      kps();
      break;
    default:
      throw new Error(`no validator for ${type.id}`);
  }
  if (type.id === 'sst' && it.model) eq(writingForm('sst', it.model).form, 2, `${it.id} model answer form`);
}

test('every type has a renderer', () => {
  TYPES.forEach((t) => ok(typeof renderers[t.id] === 'function', `missing renderer for ${t.id}`));
  eq(TYPES.length, 22, 'number of question types');
});

const files = await Promise.all(TYPES.map(async (t) => {
  const res = await fetch(`../content/${t.id}.json`);
  return { type: t, data: res.ok ? await res.json() : null };
}));
for (const { type, data } of files) {
  test(`content/${type.id}.json is valid`, () => {
    ok(data, 'file missing or not valid JSON');
    eq(data.type, type.id, 'type field');
    ok(data.items.length >= 2, 'needs at least 2 questions');
    const seen = new Set();
    data.items.forEach((it) => validateItem(type, it, seen));
  });
}
test('there are questions for 50 mock tests of each kind', () => {
  const size = new Map(files.map(({ type, data }) => [type.id, data?.items.length ?? 0]));
  for (const kind of MOCK_KINDS) {
    const n = Math.min(...kindTypes(kind).map((t) => size.get(t.id)));
    ok(n >= 50, `only ${n} ${kind.name} tests`);
  }
});
const savedCounts = await fetch('../content/counts.json').then((r) => (r.ok ? r.json() : null));
test('content/counts.json matches the question files', () => {
  ok(savedCounts, 'file missing: run python dev/update_counts.py');
  for (const { type, data } of files) eq(savedCounts[type.id], data?.items.length, `${type.id}: run python dev/update_counts.py`);
});
test('no title or question text is used twice in a type', () => {
  for (const { type, data } of files) {
    for (const key of ['title', 'audioText', 'sentence', 'text', 'passage', 'prompt', 'situation']) {
      const seen = new Set();
      for (const it of data?.items ?? []) {
        if (!it[key]) continue;
        const v = it[key].toLowerCase().trim();
        ok(!seen.has(v), `${it.id}: ${key} is the same as another ${type.id} question`);
        seen.add(v);
      }
    }
  }
});
test('key points of sample answers are covered', () => {
  for (const { type, data } of files) {
    for (const it of data?.items ?? []) {
      if (!it.keyPoints || !it.model || /^Sample plan/.test(it.model)) continue;
      const c = keyPointCoverage(it.keyPoints, it.model);
      ok(c.ratio >= 0.75, `${it.id} (${type.id}): sample answer only covers ${c.count}/${c.total} key points`);
    }
  }
});

// ---------- AI scoring ----------
const { answerText, scoresView, aiTraits } = await import('../js/ai.js');
const { withAiScores } = await import('../js/scoring.js');
const typeOf = (id) => TYPES.find((t) => t.id === id);
test('the AI gets the answer as plain text', () => {
  eq(answerText(typeOf('di'), { transcript: ' hello there ' }), 'hello there');
  eq(answerText(typeOf('di'), { transcript: '' }), '');
  eq(answerText(typeOf('swt'), ' One sentence. '), 'One sentence.');
});
const traitsOf = (id, own) => typeOf(id).traits.map((t) => ({ ...t, score: own[t.key] ?? null, note: '' }));
test('AI scores join the total', () => {
  const r = withAiScores({ traits: traitsOf('swt', { content: 1, form: 1 }), measured: { form: { score: 1, note: 'ok' } } }, { content: 2, grammar: 1, vocabulary: 2 });
  eq([r.score, r.max], [6, 7]);
  eq(r.traits.map((t) => t.score), [2, 1, 1, 2]);
});
test('AI content 0 makes the whole answer 0', () => {
  const r = withAiScores({ traits: traitsOf('swt', { content: 2, form: 1 }), measured: { form: { score: 1, note: 'ok' } } }, { content: 0, grammar: 2, vocabulary: 2 });
  eq([r.score, r.max], [0, 7]);
  ok(r.zeroReason);
});
test('AI can give back marks the key-word check missed', () => {
  const r = withAiScores({ traits: traitsOf('swt', { content: 0, form: 0 }), measured: { form: { score: 1, note: 'ok' } }, zeroReason: 'x' }, { content: 1, grammar: 2, vocabulary: 2 });
  eq([r.score, r.max, r.zeroReason], [6, 7, '']);
});
test('AI scores pronunciation, and keeps the fluency estimate', () => {
  const r = withAiScores({ traits: traitsOf('rl', { content: 0, fluency: 0 }), measured: { fluency: { score: 4, note: 'pace' } } }, { content: 3, pronunciation: 5 });
  eq(r.traits.map((t) => t.score), [3, 4, 5]);
  eq([r.score, r.max], [12, 15]);
});
test('AI scores outside the scale are limited', () => {
  const r = withAiScores({ traits: traitsOf('swt', { content: 1, form: 1 }), measured: {} }, { content: 99, grammar: -3, vocabulary: 1.6 });
  eq(r.traits.map((t) => t.score), [2, 1, 0, 2]);
});
test('Read Aloud keeps its own content score', () => {
  const r = withAiScores({ traits: traitsOf('ra', { content: 4, fluency: 3 }), measured: { fluency: { score: 3, note: 'pace' } } }, { pronunciation: 4 });
  eq(r.traits.map((t) => t.score), [4, 3, 4]);
});
test('AI scores every speaking and writing trait it should', () => {
  const list = Object.fromEntries(TYPES.filter((t) => aiTraits(t).length).map((t) => [t.id, aiTraits(t).map((x) => x.key).join(' ')]));
  eq(Object.keys(list).sort(), ['di', 'essay', 'ra', 'rl', 'rs', 'rts', 'sgd', 'sst', 'swt']);
  eq([list.ra, list.di, list.swt], ['pronunciation', 'content pronunciation', 'content grammar vocabulary']);
});
test('the AI card shows scores only', () => {
  const out = String(scoresView(typeOf('swt'), { content: 2, grammar: 1, vocabulary: 2, summary: '<img src=x>' }, 7));
  ok(out.includes('Grammar') && out.includes('1/2') && !out.includes('img') && !/suggest|What to fix|better version/i.test(out), out);
});

// ---------- Report ----------
const failed = results.filter((r) => !r.ok);
const summary = document.getElementById('summary');
summary.textContent = failed.length ? `${failed.length} of ${results.length} tests failed` : `All ${results.length} tests passed`;
summary.className = `notice ${failed.length ? 'error' : 'ok'}`;
document.title = failed.length ? 'FAIL' : 'PASS';
document.getElementById('results').innerHTML = results
  .map((r) => `<li>${r.ok ? '✓' : '✗'} ${r.name.replace(/</g, '&lt;')}${r.ok ? '' : ` — <strong>${r.msg.replace(/</g, '&lt;')}</strong>`}</li>`)
  .join('');
window.__testResults = results;
