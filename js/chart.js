// Draws Describe Image charts from data, so the question bank needs no image files.
// kinds: bar (1–3 series), line (1–3 series), pie (up to 6 slices), table.
// Colours come from CSS (--cat-1…--cat-6), assigned in fixed order.

import { html } from './ui.js';

const W = 640;
const H = 380;

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

const fmt = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}K` : Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1));

// Short units ("%", "mm") sit next to the top number; longer ones get their own label above the axis.
const longUnit = (unit) => (unit && unit.length > 3 ? unit : '');

function legend(series, y, unit) {
  if (series.length < 2) return '';
  let x = Math.max(56, longUnit(unit).length * 7 + 32);
  return series.map((s, i) => {
    const out = html`<g transform="translate(${x},${y})"><rect class="cat-${i + 1}" width="12" height="12" rx="3"></rect><text class="ch-label" x="18" y="10">${s.name}</text></g>`;
    x += 34 + s.name.length * 7.5;
    return out;
  });
}

function axes(max, unit, top, bottom, left, right) {
  const ticks = 5;
  return Array.from({ length: ticks + 1 }, (_, i) => {
    const v = (max / ticks) * i;
    const y = bottom - ((bottom - top) * i) / ticks;
    return html`<line class="${i === 0 ? 'ch-base' : 'ch-grid'}" x1="${left}" x2="${right}" y1="${y}" y2="${y}"></line>
      <text class="ch-tick" x="${left - 8}" y="${y + 4}" text-anchor="end">${fmt(v)}${i === ticks && unit && !longUnit(unit) ? ` ${unit}` : ''}</text>
      ${i === ticks && longUnit(unit) ? html`<text class="ch-tick" x="12" y="${top - 14}">${unit}</text>` : ''}`;
  });
}

function bar(c) {
  const [left, right, top, bottom] = [64, W - 16, 64, H - 48];
  const max = c.yMax ?? niceMax(Math.max(...c.series.flatMap((s) => s.values)));
  const band = (right - left) / c.categories.length;
  const barW = Math.min(24, (band * 0.7) / c.series.length);
  const gap = 2;
  const groupW = c.series.length * barW + (c.series.length - 1) * gap;
  const marks = c.categories.map((cat, ci) => {
    const x0 = left + ci * band + (band - groupW) / 2;
    return html`${c.series.map((s, si) => {
      const v = s.values[ci];
      const h = ((bottom - top) * v) / max;
      const x = x0 + si * (barW + gap);
      const y = bottom - h;
      const r = Math.min(4, h, barW / 2);
      // rounded data end, square at the baseline
      const d = `M${x},${bottom} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${bottom} Z`;
      return html`<path class="cat-${si + 1}" d="${d}"><title>${cat}${c.series.length > 1 ? `, ${s.name}` : ''}: ${fmt(v)}${c.unit ? ` ${c.unit}` : ''}</title></path>`;
    })}<text class="ch-tick" x="${left + ci * band + band / 2}" y="${bottom + 20}" text-anchor="middle">${cat}</text>`;
  });
  return html`${axes(max, c.unit, top, bottom, left, right)}${marks}${legend(c.series, 40, c.unit)}`;
}

function line(c) {
  const longest = c.series.length > 1 ? Math.max(...c.series.map((s) => s.name.length)) : 0;
  const [left, right, top, bottom] = [64, W - Math.max(90, longest * 7.5 + 18), 64, H - 48];
  const max = c.yMax ?? niceMax(Math.max(...c.series.flatMap((s) => s.values)));
  const step = (right - left) / Math.max(1, c.categories.length - 1);
  const px = (i) => left + i * step;
  const py = (v) => bottom - ((bottom - top) * v) / max;
  const lines = c.series.map((s, si) => {
    const pts = s.values.map((v, i) => `${px(i)},${py(v)}`).join(' ');
    const lastI = s.values.length - 1;
    return html`<polyline class="ch-line stroke-${si + 1}" points="${pts}"></polyline>
      ${s.values.map((v, i) => html`<circle class="ch-dot cat-${si + 1}" cx="${px(i)}" cy="${py(v)}" r="${i === lastI ? 5 : 3.5}"><title>${c.categories[i]}${c.series.length > 1 ? `, ${s.name}` : ''}: ${fmt(v)}${c.unit ? ` ${c.unit}` : ''}</title></circle>`)}
      ${c.series.length > 1 ? html`<text class="ch-label" x="${px(lastI) + 10}" y="${py(s.values[lastI]) + 4}">${s.name}</text>` : ''}`;
  });
  const cats = c.categories.map((cat, i) => html`<text class="ch-tick" x="${px(i)}" y="${bottom + 20}" text-anchor="middle">${cat}</text>`);
  return html`${axes(max, c.unit, top, bottom, left, right)}${lines}${cats}${legend(c.series, 40, c.unit)}`;
}

function pie(c) {
  const total = c.slices.reduce((s, x) => s + x.value, 0);
  const [cx, cy, r] = [220, 215, 130];
  let a = -Math.PI / 2;
  const arcs = c.slices.map((s, i) => {
    const frac = s.value / total;
    const a2 = a + frac * Math.PI * 2;
    const large = a2 - a > Math.PI ? 1 : 0;
    const d = `M${cx},${cy} L${cx + r * Math.cos(a)},${cy + r * Math.sin(a)} A${r},${r} 0 ${large} 1 ${cx + r * Math.cos(a2)},${cy + r * Math.sin(a2)} Z`;
    const mid = (a + a2) / 2;
    const pct = Math.round(frac * 100);
    a = a2;
    return html`<path class="cat-${i + 1} ch-slice" d="${d}"><title>${s.label}: ${pct}%</title></path>
      ${pct >= 7 ? html`<text class="ch-in ${i === 3 ? 'dark' : ''}" x="${cx + r * 0.62 * Math.cos(mid)}" y="${cy + r * 0.62 * Math.sin(mid) + 5}" text-anchor="middle">${pct}%</text>` : ''}`;
  });
  const keys = c.slices.map((s, i) => html`<g transform="translate(400,${120 + i * 30})"><rect class="cat-${i + 1}" width="14" height="14" rx="3"></rect>
    <text class="ch-label" x="22" y="12">${s.label} (${Math.round((s.value / total) * 100)}%)</text></g>`);
  return html`${arcs}${keys}`;
}

/** SVG markup for a chart spec, or an HTML table for kind "table". */
export function renderChart(c) {
  const note = c.note ? html`<figcaption class="ch-note">${c.note}</figcaption>` : '';
  if (c.kind === 'table') {
    return html`<figure class="chart ch-table"><p class="ch-title-html">${c.title}</p><table class="data">
      <thead><tr>${c.columns.map((h) => html`<th>${h}</th>`)}</tr></thead>
      <tbody>${c.rows.map((row) => html`<tr>${row.map((cell, i) => html`<td class="${i ? 'num' : ''}">${cell}</td>`)}</tr>`)}</tbody>
    </table>${note}</figure>`;
  }
  const body = c.kind === 'line' ? line(c) : c.kind === 'pie' ? pie(c) : bar(c);
  return html`<figure class="chart">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.title}">
      <text class="ch-title" x="${W / 2}" y="24" text-anchor="middle">${c.title}</text>
      ${body}
    </svg>
    ${dataTable(c)}${note}
  </figure>`;
}

/** Hidden data table so screen-reader users get the same information. */
function dataTable(c) {
  if (c.kind === 'pie') {
    return html`<table class="sr-only"><caption>${c.title}</caption><tbody>${c.slices.map((s) => html`<tr><th>${s.label}</th><td>${s.value}</td></tr>`)}</tbody></table>`;
  }
  return html`<table class="sr-only"><caption>${c.title}${c.unit ? ` (${c.unit})` : ''}</caption>
    <thead><tr><th></th>${c.series.map((s) => html`<th>${s.name}</th>`)}</tr></thead>
    <tbody>${c.categories.map((cat, i) => html`<tr><th>${cat}</th>${c.series.map((s) => html`<td>${s.values[i]}</td>`)}</tr>`)}</tbody></table>`;
}
