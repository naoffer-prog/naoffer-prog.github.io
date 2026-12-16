import { html, mount } from '../ui.js';
import { config } from '../config.js';
import { aiOn } from '../ai.js';

// Plain-language policy. Have it reviewed for the countries you serve before launch.
export default function privacy(main) {
  const contact = config.contactEmail
    ? html`<a href="mailto:${config.contactEmail}">${config.contactEmail}</a>`
    : 'the contact address on this site';
  mount(main, html`<div class="wrap prose">
    <h1>Privacy &amp; terms</h1>
    <p class="muted">${config.siteName} is a free practice site for the PTE Academic test. This page explains, in plain language, what we store and the rules for using the site.</p>

    <h2>What we store</h2>
    <ul>
      <li><strong>Without an account:</strong> your answers and scores are saved only in your own browser. We don’t receive them.</li>
      <li><strong>With an account:</strong> your name, email address and mobile number, how you sign in (Google or email), when you joined and last signed in, and, for each answer, the question, your score, the time taken and a short record of your answer (for speaking, the text the speech recogniser heard). This lets you see your progress on any device.</li>
      <li><strong>Google sign-in:</strong> if you continue with Google, we receive your name and email address from Google. We don’t get your Google password or access to anything else in your Google account.</li>
      <li><strong>Your mobile number</strong> is used only so the site team can contact you about your account. We don’t send text messages or marketing.</li>
      <li><strong>Practice and mock tests:</strong> whether practice is unlocked for you, which mock tests are unlocked for you, and the scores of the mock tests you finish.</li>
      ${config.whatsappNumber ? html`<li><strong>WhatsApp:</strong> if you message us on WhatsApp to unlock practice questions or mock tests, the message (with your name and email) goes to the site team through WhatsApp, which is run by Meta under its own privacy policy. We only use it to find your account and reply.</li>` : ''}
      <li><strong>Voice recordings:</strong> your recordings stay in your browser so you can play them back. We never upload or keep them.</li>
    </ul>

    <h2>Who can see your information</h2>
    <p>Only you, and the people who run ${config.siteName}. Site administrators can see students’ names, email addresses, mobile numbers and practice results, so they can support students and manage accounts. Accounts and data are stored with our database provider, Supabase.</p>

    <h2>Speech recognition</h2>
    <p>To estimate speaking scores, the site uses your browser’s built-in speech recognition. In some browsers, such as Chrome and Edge, this sends your audio to the browser maker’s speech service (Google or Microsoft) to turn it into text. If you’d rather not, use a browser without speech recognition and mark your answers yourself, or skip the speaking questions.</p>

    ${aiOn() ? html`<h2>AI scoring</h2>
    <p>AI scoring is optional and off until you turn it on. When it’s on, the text of your writing and speaking answers in practice and mock tests, and the question, are sent to Google Gemini, an AI service run by Google. For speaking, that’s the recognised words and how sure speech recognition was of them, not your voice. We don’t send your name, email address or mobile number. We use Google’s free service, so Google may use this text to improve its products, and people may read it. Please don’t put personal details in your answers. We store your scores with your practice history, that you agreed, and when you used AI scoring, to keep within the daily limits. You must be 18 or over, and not live in the European Economic Area, the UK or Switzerland. You can turn AI scoring off at any time, using the link under any AI score.</p>` : ''}

    <h2>What we don’t do</h2>
    <ul>
      <li>We don’t sell your data or use advertising trackers.</li>
      <li>We don’t charge for practice.</li>
    </ul>

    <h2>Your choices</h2>
    <p>You can change your name and mobile number, and delete your account and all your practice history, at any time from the My Profile page. To clear guest progress, clear this site’s data in your browser. For any question about your data, contact ${contact}.</p>

    <h2>Terms of use</h2>
    <ul>
      <li>${config.siteName} is independent. It is not affiliated with, endorsed by or connected to Pearson. PTE and PTE Academic are trademarks of Pearson.</li>
      <li>All practice questions are original. They are not real test questions.</li>
      <li>Scores are practice estimates to guide your study. They are not official results and don’t predict your test score.</li>
      <li>Please don’t misuse the site: no automated sign-ups, scraping or attempts to break it.</li>
    </ul>
  </div>`);
}
