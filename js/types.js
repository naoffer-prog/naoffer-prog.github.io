// All 22 PTE Academic question types (format updated 7 August 2025), in test order.
//
// Sources: Pearson's PTE Academic test-format pages and "Updates to PTE Academic"
// (2025) for skills, timings, word limits and scoring methods. Trait maximums
// (traits: ...) are taken from published summaries of Pearson's Score Guide;
// Pearson's July 2025 Score Guide is the authority, so check them against it
// and edit here if they differ. Instructions and tips are our own wording.
//
// kind:   how the question is answered (picks the renderer)
// skills: which of the four score-report skills the question counts towards
// prep / answer: seconds, as in the real test
// human:  content is double-marked by AI and a human expert since August 2025

export const SECTIONS = [
  { id: 'speaking-writing', name: 'Speaking & Writing', time: '76–84 min' },
  { id: 'reading', name: 'Reading', time: '23–30 min' },
  { id: 'listening', name: 'Listening', time: '31–39 min' },
];

export const SKILLS = ['speaking', 'writing', 'reading', 'listening'];
export const SKILL_NAMES = { speaking: 'Speaking', writing: 'Writing', reading: 'Reading', listening: 'Listening' };

const FLUENCY = { key: 'fluency', name: 'Oral fluency', max: 5 };
const PRONUNCIATION = { key: 'pronunciation', name: 'Pronunciation', max: 5 };

export const TYPES = [
  // ---------- Part 1: Speaking & Writing ----------
  {
    id: 'ra', section: 'speaking-writing', kind: 'speaking', name: 'Read Aloud', inTest: '6–7',
    skills: ['speaking', 'reading'], prep: 35, answer: 40,
    traits: [{ key: 'content', name: 'Content', max: 5 }, FLUENCY, PRONUNCIATION],
    instructions: 'Read the text aloud as naturally and clearly as you can. Recording starts after the countdown.',
    scoring: 'Content counts the words you read correctly; skipped, added or changed words lower it. Fluency and pronunciation are scored on 0–5 scales.',
    tips: ['Use the preparation time to read the text silently and spot difficult words.', 'Keep a steady pace. Don’t go back to correct yourself.', 'Pause briefly at commas and full stops, not in the middle of phrases.'],
  },
  {
    id: 'rs', section: 'speaking-writing', kind: 'speaking', name: 'Repeat Sentence', inTest: '10–12',
    skills: ['listening', 'speaking'], prep: 0, answer: 15, audio: true,
    traits: [{ key: 'content', name: 'Content', max: 3 }, FLUENCY, PRONUNCIATION],
    instructions: 'Listen to the sentence, then repeat it exactly as you heard it. The recording starts when the audio ends.',
    scoring: 'Content 3 = every word in order; 2 = at least half; 1 = less than half; 0 = almost nothing. No credit for no or irrelevant response.',
    tips: ['Listen for meaning, then repeat it in chunks.', 'Copy the speaker’s rhythm and intonation.', 'If you miss a word, keep going. Stopping hurts fluency more.'],
  },
  {
    id: 'di', section: 'speaking-writing', kind: 'speaking', name: 'Describe Image', inTest: '5–6',
    skills: ['speaking'], prep: 25, answer: 40, human: true,
    traits: [{ key: 'content', name: 'Content', max: 5 }, FLUENCY, PRONUNCIATION],
    instructions: 'Look at the image and describe it in detail. You have 25 seconds to prepare and 40 seconds to speak.',
    scoring: 'Content covers the main features, relationships, trends and conclusions. Use your own words: memorised templates get no content credit.',
    tips: ['Start with what the image shows (title, type, units).', 'Mention the highest, lowest and any clear trend or comparison.', 'Finish with one sentence on what it means overall.'],
  },
  {
    id: 'rl', section: 'speaking-writing', kind: 'speaking', name: 'Re-tell Lecture', inTest: '2–3',
    skills: ['listening', 'speaking'], prep: 10, answer: 40, audio: true, human: true,
    traits: [{ key: 'content', name: 'Content', max: 5 }, FLUENCY, PRONUNCIATION],
    instructions: 'Listen to the lecture and take notes. Then re-tell it in your own words.',
    scoring: 'Content covers the main point, key details and how they relate. Use your own words.',
    tips: ['Note the topic, 3–4 key points and any conclusion.', 'Use linking words: first, however, as a result.', 'Aim to speak for most of the 40 seconds without long pauses.'],
  },
  {
    id: 'asq', section: 'speaking-writing', kind: 'speaking', name: 'Answer Short Question', inTest: '5–6',
    skills: ['listening'], prep: 0, answer: 10, audio: true,
    traits: [{ key: 'content', name: 'Content', max: 1 }],
    instructions: 'Listen to the question and answer with one or a few words. Start within 3 seconds.',
    scoring: '1 point for a correct answer, 0 for an incorrect one. A one-word answer scores the same as a sentence.',
    tips: ['Answer straight away. Silence of 3 seconds ends the recording.', 'One word is enough.'],
  },
  {
    id: 'sgd', section: 'speaking-writing', kind: 'speaking', name: 'Summarize Group Discussion', inTest: '2–3', isNew: true,
    skills: ['listening', 'speaking'], prep: 10, answer: 120, audio: true, human: true,
    traits: [{ key: 'content', name: 'Content', max: 5 }, FLUENCY, PRONUNCIATION],
    instructions: 'Listen to the discussion between several speakers. Then summarise the main points, including each speaker’s view. You have 2 minutes to speak.',
    scoring: 'Content covers the topic, each speaker’s main point and how their views compare. New in August 2025.',
    tips: ['Note each speaker’s position in a few words.', 'Say where they agree and disagree.', 'Finish with the outcome or conclusion, if there is one.'],
  },
  {
    id: 'rts', section: 'speaking-writing', kind: 'speaking', name: 'Respond to a Situation', inTest: '2–3', isNew: true,
    skills: ['speaking'], prep: 10, answer: 40, audio: true, human: true,
    traits: [{ key: 'content', name: 'Content', max: 5 }, FLUENCY, PRONUNCIATION],
    instructions: 'Read and listen to the situation. Then respond as if you were speaking to the person in it.',
    scoring: 'Content checks that you deal with every part of the situation, in a suitable tone. New in August 2025.',
    tips: ['Speak to the person directly (“Hi Sam, …”).', 'Cover every part of the task: explain, apologise, suggest, ask.', 'Match the tone to the situation: polite and clear.'],
  },
  {
    id: 'swt', section: 'speaking-writing', kind: 'writing', name: 'Summarize Written Text', inTest: '2',
    skills: ['reading', 'writing'], answer: 600, human: true, words: [5, 75],
    traits: [{ key: 'content', name: 'Content', max: 2 }, { key: 'form', name: 'Form', max: 1 }, { key: 'grammar', name: 'Grammar', max: 2 }, { key: 'vocabulary', name: 'Vocabulary', max: 2 }],
    instructions: 'Summarise the passage in ONE sentence of 5 to 75 words. You have 10 minutes.',
    scoring: 'Form 1 = one complete sentence of 5–75 words. Fewer than 5 or more than 75 words, or a summary that misses the topic, scores 0 overall.',
    tips: ['Find the main idea plus two or three supporting points.', 'Join them with linking words, such as “while”, “because” or “which”.', 'End with exactly one full stop.'],
  },
  {
    id: 'essay', section: 'speaking-writing', kind: 'writing', name: 'Write Essay', inTest: '1',
    skills: ['writing'], answer: 1200, human: true, words: [200, 300],
    traits: [
      { key: 'content', name: 'Content', max: 3 }, { key: 'form', name: 'Form', max: 2 },
      { key: 'structure', name: 'Development, structure & coherence', max: 2 }, { key: 'grammar', name: 'Grammar', max: 2 },
      { key: 'range', name: 'General linguistic range', max: 2 }, { key: 'vocabulary', name: 'Vocabulary range', max: 2 },
      { key: 'spelling', name: 'Spelling', max: 2 },
    ],
    instructions: 'Write an essay of 200 to 300 words on the topic. You have 20 minutes.',
    scoring: 'Form 2 = 200–300 words; 1 = 120–199 or 301–380; under 120 or over 380 scores 0 overall. Use one spelling convention (UK or US) throughout.',
    tips: ['Plan for 2 minutes: your position and two main reasons.', 'Use four paragraphs: introduction, two body paragraphs and a conclusion.', 'Leave 2 minutes to check spelling and grammar.'],
  },

  // ---------- Part 2: Reading ----------
  {
    id: 'rw-fib', section: 'reading', kind: 'objective', name: 'Reading & Writing: Fill in the Blanks', inTest: '5–6',
    skills: ['reading', 'writing'], aim: '2 min',
    instructions: 'Read the passage. For each gap, open the list and choose the word that fits best.',
    scoring: '1 point for each correct gap.',
    tips: ['Check grammar first: does the gap need a noun, verb, adjective or adverb?', 'Then check collocation: which word naturally goes with its neighbours?'],
  },
  {
    id: 'r-mcm', section: 'reading', kind: 'objective', name: 'Multiple Choice, Multiple Answers', inTest: '2–3',
    skills: ['reading'], aim: '2 min',
    instructions: 'Read the passage and answer the question. More than one option is correct.',
    scoring: '+1 for each correct option, −1 for each wrong option, never below 0.',
    tips: ['Wrong options cost points, so only choose options you are sure of.', 'Usually 2–3 options are correct.'],
  },
  {
    id: 'ro', section: 'reading', kind: 'objective', name: 'Re-order Paragraphs', inTest: '2–3',
    skills: ['reading'], aim: '2–3 min',
    instructions: 'Put the sentences in the right order. Drag them, or use the arrow buttons.',
    scoring: '1 point for each pair of neighbouring sentences in the correct order.',
    tips: ['Find the opening sentence: it introduces the topic and doesn’t refer back.', 'Pronouns (this, they, such) and linkers (however, as a result) point to what came before.'],
  },
  {
    id: 'r-fib', section: 'reading', kind: 'objective', name: 'Reading: Fill in the Blanks', inTest: '4–5',
    skills: ['reading'], aim: '1.5 min',
    instructions: 'Drag words from the box into the gaps, or tap a word and then tap a gap. Some words are not needed.',
    scoring: '1 point for each correct gap.',
    tips: ['Read the whole passage before filling any gaps.', 'There are extra words. Watch for near-misses like affect and effect.'],
  },
  {
    id: 'r-mcs', section: 'reading', kind: 'objective', name: 'Multiple Choice, Single Answer', inTest: '2–3',
    skills: ['reading'], aim: '1.5 min',
    instructions: 'Read the passage and choose the one best answer.',
    scoring: '1 point for the correct answer.',
    tips: ['Read the question first, then scan the passage for the answer.', 'Rule out options that are too extreme or that the passage never mentions.'],
  },

  // ---------- Part 3: Listening ----------
  {
    id: 'sst', section: 'listening', kind: 'writing', name: 'Summarize Spoken Text', inTest: '1',
    skills: ['listening', 'writing'], answer: 600, audio: true, human: true, words: [50, 70],
    traits: [{ key: 'content', name: 'Content', max: 2 }, { key: 'form', name: 'Form', max: 2 }, { key: 'grammar', name: 'Grammar', max: 2 }, { key: 'vocabulary', name: 'Vocabulary', max: 2 }, { key: 'spelling', name: 'Spelling', max: 2 }],
    instructions: 'Listen to the lecture, then write a summary of 50 to 70 words. You have 10 minutes.',
    scoring: 'Form 2 = 50–70 words; 1 = 40–49 or 71–100; under 40 or over 100, or missing the topic, scores 0 overall.',
    tips: ['Note the topic and 3–4 key points while listening.', 'Write 2–3 sentences in your own words.', 'Check the word counter before you submit.'],
  },
  {
    id: 'l-mcm', section: 'listening', kind: 'objective', name: 'Multiple Choice, Multiple Answers', inTest: '2–3',
    skills: ['listening'], aim: '1 min after audio',
    instructions: 'Listen and answer the question. More than one option is correct.',
    scoring: '+1 for each correct option, −1 for each wrong option, never below 0.',
    tips: ['Read the question and options before the audio starts.', 'Only choose options you heard clearly. Wrong picks cost points.'],
  },
  {
    id: 'l-fib', section: 'listening', kind: 'objective', name: 'Fill in the Blanks', inTest: '2–3',
    skills: ['listening', 'writing'], aim: 'while listening',
    instructions: 'Listen and type the missing word in each gap.',
    scoring: '1 point for each correctly spelt word.',
    tips: ['Type the first few letters as you hear each word, then complete it after.', 'Check that each word fits the grammar of the sentence.'],
  },
  {
    id: 'hcs', section: 'listening', kind: 'objective', name: 'Highlight Correct Summary', inTest: '2–3',
    skills: ['listening', 'reading'], aim: '1 min after audio',
    instructions: 'Listen, then choose the paragraph that best summarises what you heard.',
    scoring: '1 point for the correct summary.',
    tips: ['Note the main idea, not small details.', 'Rule out summaries that add facts or reverse the speaker’s point.'],
  },
  {
    id: 'l-mcs', section: 'listening', kind: 'objective', name: 'Multiple Choice, Single Answer', inTest: '2–3',
    skills: ['listening'], aim: '1 min after audio',
    instructions: 'Listen and choose the one best answer.',
    scoring: '1 point for the correct answer.',
    tips: ['Listen for the speaker’s conclusion; questions often target it.'],
  },
  {
    id: 'smw', section: 'listening', kind: 'objective', name: 'Select Missing Word', inTest: '1–2',
    skills: ['listening'], aim: '30 s after audio',
    instructions: 'The recording ends with a beep in place of the last word or words. Choose the option that completes it.',
    scoring: '1 point for the correct answer.',
    tips: ['Follow the argument; the missing words usually complete its logic.'],
  },
  {
    id: 'hiw', section: 'listening', kind: 'objective', name: 'Highlight Incorrect Words', inTest: '2–3',
    skills: ['listening', 'reading'], aim: 'while listening',
    instructions: 'Follow the transcript as you listen. Click each word that is different from what the speaker says.',
    scoring: '+1 for each correct word, −1 for each wrong word, never below 0.',
    tips: ['Keep your eyes one word ahead of the speaker.', 'Click as soon as you hear a difference; don’t wait until the end.'],
  },
  {
    id: 'wfd', section: 'listening', kind: 'objective', name: 'Write from Dictation', inTest: '3–4',
    skills: ['listening', 'writing'], aim: '1 min after audio',
    instructions: 'Listen to the sentence and type it exactly as you hear it.',
    scoring: '1 point for each correctly spelt word from the sentence.',
    tips: ['Write the key words first, then fill in the small words.', 'Check plurals, verb endings and spelling.'],
  },
];

export const COMING_SOON = [
  { name: 'AI marking for speaking', note: 'Content and pronunciation', live: true },
  { name: 'AI marking for writing', note: 'Grammar, vocabulary, spelling and structure', live: true }, // live: hidden while config.aiScoring is on
];

export function getType(id) {
  return TYPES.find((t) => t.id === id) ?? null;
}

// Practice zones, as students browse them: speaking and writing are separate
// here even though the real test runs them as one section.
export const ZONES = [
  { id: 'speaking', name: 'Speaking', accent: 'sw' },
  { id: 'writing', name: 'Writing', accent: 'sw' },
  { id: 'reading', name: 'Reading', accent: 'rd' },
  { id: 'listening', name: 'Listening', accent: 'ls' },
];

export function zoneOf(type) {
  if (type.section !== 'speaking-writing') return type.section;
  return type.kind === 'speaking' ? 'speaking' : 'writing';
}

export function sectionName(id) {
  return SECTIONS.find((s) => s.id === id)?.name ?? id;
}

export function skillList(type) {
  return type.skills.map((s) => SKILL_NAMES[s]).join(', ');
}
