import { html, mount } from '../ui.js';

export default function notFound(main) {
  mount(main, html`
    <div class="wrap narrow card">
      <h1>Page not found</h1>
      <p>That page doesn’t exist, or the question has moved.</p>
      <a class="btn primary" href="#/">Back to practice</a>
    </div>
  `);
}
