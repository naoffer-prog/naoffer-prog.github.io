// Templates: reusable answer structures for the speaking and writing tasks.
// Route: #/templates. All text here is original to this site.

import { html, mount } from '../ui.js';
import { getType } from '../types.js';

const TEMPLATES = [
  {
    type: 'di',
    title: 'Describe Image',
    when: 'Any chart, graph, map, process or picture. Aim for 35–40 seconds of steady speech.',
    text: `The [chart type] illustrates [topic] in [place / time].
The highest figure is [item], at about [value], while the lowest is [item], at around [value].
In addition, [another clear detail or trend].
Overall, the image shows that [one-sentence conclusion].`,
    example: 'The bar chart illustrates average monthly rainfall in a coastal town. The highest figure is July, at about 220 millimetres, while the lowest is January, at around 30. In addition, rainfall rises steadily from March to July. Overall, the image shows that most of the year’s rain falls in the middle months.',
  },
  {
    type: 'rl',
    title: 'Re-tell Lecture',
    when: 'Take notes on the topic, two or three key points and the conclusion. Speak for about 35 seconds.',
    text: `The lecture was about [topic].
The speaker first explained that [key point 1].
They also mentioned that [key point 2], and that [key point 3].
In conclusion, the speaker emphasised that [main message].`,
    example: 'The lecture was about why some cities plant trees along busy roads. The speaker first explained that trees lower street temperatures in summer. They also mentioned that leaves trap some dust, and that shaded streets encourage people to walk. In conclusion, the speaker emphasised that trees are a cheap way to make cities healthier.',
  },
  {
    type: 'sgd',
    title: 'Summarize Group Discussion',
    when: 'Note who said what. Cover each speaker’s view and where they agreed or differed.',
    text: `The discussion was about [topic].
The first speaker argued that [view 1], because [reason].
The second speaker added / disagreed that [view 2].
The third speaker suggested that [view 3].
Overall, the group agreed that [shared point], although they differed on [difference].`,
    example: 'The discussion was about whether students should have online exams. The first speaker argued that online exams are fairer for students who live far away. The second speaker disagreed, saying cheating is harder to stop. The third speaker suggested using online exams only for practice tests. Overall, the group agreed that technology helps, although they differed on how far to trust it.',
  },
  {
    type: 'rts',
    title: 'Respond to a Situation',
    when: 'Speak naturally to the person in the situation. Greet, explain, suggest a solution and close politely.',
    text: `Hi [name / title], I hope you’re well.
I’m calling / writing about [situation].
Unfortunately, [problem or reason].
Would it be possible to [request or solution]? Alternatively, I could [second option].
Thank you for understanding. Please let me know what works best for you.`,
    example: 'Hi Ms Lee, I hope you’re well. I’m calling about tomorrow’s group meeting. Unfortunately, my bus has been cancelled, so I may arrive late. Would it be possible to join by video for the first half? Alternatively, I could send my notes before we start. Thank you for understanding. Please let me know what works best for you.',
  },
  {
    type: 'swt',
    title: 'Summarize Written Text',
    when: 'One sentence, 5–75 words (aim for 25–50). Join the main idea and two supporting points with linking words.',
    text: `[Main idea of the passage], and [supporting point 1], while / although [supporting point 2], which [result or conclusion].`,
    example: 'Remote work has grown quickly in many countries, and it saves employees commuting time, although managers worry about teamwork, which is why many firms now mix office and home days.',
  },
  {
    type: 'sst',
    title: 'Summarize Spoken Text',
    when: '50–70 words in two or three sentences. Use your notes on the topic, main points and conclusion.',
    text: `The speaker discusses [topic].
First, they explain that [main point 1]. They then point out that [main point 2], and that [main point 3].
In conclusion, the speaker suggests that [final message].`,
    example: 'The speaker discusses how sleep affects memory. First, they explain that the brain sorts the day’s information during deep sleep. They then point out that students who sleep after studying remember more, and that short naps also help. In conclusion, the speaker suggests that a regular sleep routine is one of the simplest ways to learn better.',
  },
  {
    type: 'essay',
    title: 'Write Essay: agree or disagree',
    when: '200–300 words in four paragraphs. State your view clearly and keep it the same throughout.',
    text: `Introduction
It is often argued that [topic statement]. While there are reasons to think otherwise, I believe that [your opinion], for the reasons outlined below.

Body paragraph 1
The main reason is that [reason 1]. For example, [specific example]. As a result, [consequence].

Body paragraph 2
Furthermore, [reason 2]. This is particularly true when [situation], because [explanation].

Conclusion
In conclusion, although [opposing view] has some merit, I firmly believe that [your opinion restated], since [summary of reasons].`,
    example: '',
  },
  {
    type: 'essay',
    title: 'Write Essay: advantages and disadvantages',
    when: 'For prompts that ask you to discuss both sides. Give a balanced view, then your judgement.',
    text: `Introduction
[Topic] has become increasingly common in recent years. This essay will discuss its main advantages and disadvantages before giving my view.

Body paragraph 1: advantages
On the one hand, [advantage 1]. For instance, [example]. In addition, [advantage 2].

Body paragraph 2: disadvantages
On the other hand, [disadvantage 1]. This can lead to [consequence]. Moreover, [disadvantage 2].

Conclusion
To sum up, [topic] offers [main advantage] but also brings [main disadvantage]. In my view, the benefits outweigh the drawbacks if [condition].`,
    example: '',
  },
];

const TIPS = [
  ['Read Aloud', 'Read in phrases, pausing at commas and full stops. Keep a steady pace rather than rushing.'],
  ['Repeat Sentence', 'Listen for the sentence’s rhythm and repeat it in meaningful chunks. Keep speaking even if you miss a word.'],
  ['Answer Short Question', 'Answer with one word or a short phrase. You don’t need a full sentence.'],
  ['Write from Dictation', 'Write what you hear, then check spelling, plurals and capital letters before moving on.'],
];

export default function templates(main) {
  mount(main, html`<div class="wrap">
    <h1>Templates</h1>
    <p class="instructions">Ready-made structures for the open-answer tasks. Learn the shape, then fill it with the details from each question. Don’t memorise whole answers: examiners and scoring systems look for content that matches the question.</p>
    <nav class="chips" aria-label="Jump to a template">
      ${TEMPLATES.map((t, i) => html`<a class="chip-btn" href="#/templates" data-jump="tpl-${i}">${t.title}</a>`)}
    </nav>
    ${TEMPLATES.map((t, i) => html`<section class="card template" id="tpl-${i}" aria-labelledby="tpl-h-${i}">
      <div class="section-head">
        <h2 id="tpl-h-${i}">${t.title}</h2>
        <a class="btn small" href="#/practice/${t.type}">Practise ${getType(t.type)?.name ?? ''}</a>
      </div>
      <p class="small muted">${t.when}</p>
      <pre class="template-text">${t.text}</pre>
      <div class="q-actions start"><button type="button" class="btn small" data-copy="${i}">Copy template</button></div>
      ${t.example ? html`<details><summary>See an example</summary><p class="template-example">${t.example}</p></details>` : ''}
    </section>`)}
    <section class="card">
      <h2>Quick tips for the other tasks</h2>
      <dl class="details">${TIPS.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>
    </section>
  </div>`);

  // Listen on the page's own wrapper: <main> stays the same element across pages.
  main.querySelector('.wrap').addEventListener('click', async (e) => {
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      e.preventDefault();
      main.querySelector(`#${jump.dataset.jump}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const copy = e.target.closest('[data-copy]');
    if (!copy) return;
    try {
      await navigator.clipboard.writeText(TEMPLATES[Number(copy.dataset.copy)].text);
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Select the text to copy it';
    }
    setTimeout(() => { if (copy.isConnected) copy.textContent = 'Copy template'; }, 2000);
  });
}
