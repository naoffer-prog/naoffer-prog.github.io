// Need Help: common questions and how to contact the site team. Route: #/help

import { html, mount } from '../ui.js';
import { config, accountsEnabled } from '../config.js';
import { whatsappButton, mocksLocked, mocksComingSoon } from '../mocks.js';
import { aiOn } from '../ai.js';
import { practiceLimit, practiceButtonLabel } from '../practice-access.js';

export default function help(main) {
  const limit = practiceLimit();
  const faqs = [
    limit && ['How do I unlock more practice questions?', html`You can do any ${limit} different questions straight away, and repeat them as often as you like. To unlock the rest for free, send us the mail ID you signed up with on WhatsApp: use the “${practiceButtonLabel()}” button on the <a href="#/practice">Practice Material</a> page. We usually unlock it within a day.`],
    mocksLocked() && ['How do I unlock mock tests?', html`Message us on WhatsApp from the <a href="#/mock">Mock Tests</a> page (or the button below). The message already has your name and email in it. We unlock your tests, usually within a day, and they appear on the Mock Tests page.`],
    ['Is it really free?', mocksComingSoon()
      ? 'Yes. Every practice question and template is free, and the mock tests will be too when they arrive. There are no paid plans.'
      : limit || mocksLocked() ? 'Yes. There are no paid plans. Message us on WhatsApp and we unlock the questions and mock tests for you, at no cost.'
        : 'Yes. Every practice question, template and mock test is free. There are no paid plans.'],
    ['How are my answers scored?', html`Reading and listening answers are marked instantly with PTE’s rules, including partial credit and minus marks where the real test uses them. Speaking and writing get a practice estimate from what can be measured in the browser: content, length, form and fluency.${aiOn() ? ' If you turn on AI scoring, AI also scores your speaking and writing, in practice and mock tests. Pronunciation is an estimate of how clearly speech recognition understood your words; the AI doesn’t hear your voice.' : ''} Each question type’s page explains its scoring.`],
    ['How does the 10–90 estimate work?', 'It turns your average score in the question types that feed each skill into a number on the 10–90 scale. Pearson doesn’t publish its own conversion, so use it as a guide to your progress, not a prediction of your test result.'],
    ['My microphone isn’t working', html`Open <a href="#/mic">Microphone Check</a>. Allow the microphone when your browser asks. If you said no by mistake, click the padlock or settings icon in the address bar and allow the microphone for this site. Chrome or Edge on a computer works best for speaking questions.`],
    ['Speaking answers say my words weren’t recognised', 'Speak clearly at a normal pace, close to the microphone, in a quiet room. Speech recognition needs an internet connection and works best in Chrome or Edge.'],
    accountsEnabled && ['I forgot my password', !config.emailSignIn
      ? 'You sign in with Google, so there’s no password. Use “Continue with Google” with the same Google account.'
      : config.passwordReset !== 'email'
        ? html`Open <a href="#/forgot">Forgot password</a> on the sign-in page and message us with the email you signed up with. We set a new password and send it to you, usually within a day. After signing in, you can change it on <a href="#/account">My Profile</a>.`
        : html`Use <a href="#/forgot">Forgot password</a> on the sign-in page. We email you a link to choose a new one. If you signed up with Google, just use “Continue with Google”.`],
    accountsEnabled && ['How do I change my name or phone number?', html`Go to <a href="#/account">My Profile</a> and choose “Edit name or number”.`],
    accountsEnabled && ['How do I delete my account?', html`Go to <a href="#/account">My Profile</a> and use “Delete my account and data”. It removes your account and all your practice history straight away.`],
    ['Are these real exam questions?', 'No. All questions are original and written for practice. They follow the format and difficulty of the real test.'],
  ].filter(Boolean);

  const wa = whatsappButton('Chat with us on WhatsApp', '', 'help');
  mount(main, html`<div class="wrap">
    <h1>Need Help</h1>
    <div class="two-col">
      <section class="card" aria-labelledby="faq-h">
        <h2 id="faq-h">Common questions</h2>
        ${faqs.map(([q, a]) => html`<details class="faq"><summary>${q}</summary><p>${a}</p></details>`)}
      </section>
      <section class="card" aria-labelledby="contact-h">
        <h2 id="contact-h">Contact us</h2>
        <p>Can’t find your answer? Get in touch and tell us what you were doing when the problem happened.</p>
        ${wa ? html`<p>${wa}</p>` : ''}
        ${config.contactEmail ? html`<p>Email: <a href="mailto:${config.contactEmail}">${config.contactEmail}</a></p>` : ''}
        ${!wa && !config.contactEmail ? html`<p class="muted small">Contact details haven’t been added yet.</p>` : ''}
      </section>
    </div>
  </div>`);
}
