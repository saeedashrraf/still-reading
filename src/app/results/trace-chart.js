/* The trace chart: time per chunk against the usual time, as bars on a log scale (up is slower), with off-pace
 * stretches, probe markers and a legend, and the detail of one chunk. Drawn as SVG strings.
 * `d` throughout is the tracker's summary (the Summary typedef in finish.js).
 * Used by the start page example and the results. */
import { clamp, esc, fmtS, inlineHTML } from '../util.js';

// the chart's width in px: the host's, but at least MIN_WIDTH, and DEFAULT_WIDTH while the host is not laid out
const MIN_WIDTH = 240;
const DEFAULT_WIDTH = 320;
// px per chunk, and the bar's width within it, at least and at most: long texts scroll sideways instead
const STEP_MIN = 7;
const STEP_MAX = 20;
const BAR_MIN = 3;
const BAR_MAX = 24;
// px the "off-rhythm" label needs, so it is never cut off at the right edge
const LABEL_WIDTH = 62;
// chunk numbers are written under every NUMBER_EVERY-th chunk (and the first)
const NUMBER_EVERY = 10;
// characters of a code block or table quoted in the detail before it is cut with "…"
const BLOCK_CHARS = 160;

// the legend's small pictures, the same shapes the chart draws
const ICON = {
  hollow:
    '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  filled:
    '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="currentColor"/></svg>',
  diamond:
    '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 0.6 11.4 6 6 11.4 0.6 6Z" fill="currentColor"/></svg>',
  bracket:
    '<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M1.5 3.5V8.5H16.5V3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gap: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="2.6" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
};
/**
 * Whether a chunk in this state was timed.
 * @param {string} st a state from the summary
 * @returns {boolean}
 */
export const timed = (st) => st === 'on' || st === 'off';

/**
 * The legend's items, only for what the chart shows.
 * @param {object} d the summary, with markers and, for the example, truth (where the simulated reader drifted)
 * @returns {string} HTML list items
 */
export function legendHTML(d) {
  const items = ['<li><span class="sw"></span>followed the text</li>'];
  if (d.runs.length) items.push('<li><span class="sw off"></span>off-rhythm (inferred)</li>');
  const kinds = new Set((d.markers || []).map((m) => m.type));
  if (kinds.has('said-on')) items.push('<li>' + ICON.hollow + 'asked: “on the text”</li>');
  if (kinds.has('said-off')) items.push('<li>' + ICON.filled + 'asked: “somewhere else”</li>');
  if (kinds.has('self')) items.push('<li>' + ICON.diamond + 'you pressed “I drifted”</li>');
  if (d.truth && d.truth.length) items.push('<li>' + ICON.bracket + 'where this reader really drifted</li>');
  if (d.state.some((s) => !timed(s) && s !== 'unread'))
    items.push('<li>' + ICON.gap + 'not timed (break, skip or code)</li>');
  return items.join('');
}

/**
 * Draw the trace chart in an element. A tap, a mouse over a bar or the arrow keys select a chunk.
 * @param {HTMLElement} host
 * @param {object} d the summary
 * @param {{ label?: string, onSelect?: (i: number) => void }} [opts] the chart's accessible label, and what to do
 *   when the reader selects a chunk
 * @returns {{ select: (i: number, fromKey?: boolean, silent?: boolean) => void }} select a chunk; fromKey
 *   scrolls it into view, silent does not call onSelect
 */
export function renderTrace(host, d, opts) {
  opts = opts || {};
  const n = d.n;
  const hostW = Math.max(MIN_WIDTH, host.clientWidth || DEFAULT_WIDTH);
  const axisW = 30;
  const padR = 4;
  const step = clamp((hostW - axisW - padR) / n, STEP_MIN, STEP_MAX);
  const plotW = Math.ceil(step * n) + padR;
  const top = 26;
  const plotH = 132;
  const lane = 32;
  const H = top + plotH + lane;
  const mid = top + plotH / 2;
  const CLIP = 2.2;
  const unit = plotH / 2 / CLIP;
  const yOf = (v) => mid - clamp(v, -CLIP, CLIP) * unit;
  const bw = clamp(step - 2, BAR_MIN, BAR_MAX);
  const f = (x) => (Math.round(x * 10) / 10).toString(); // a coordinate as written in the SVG

  const ticks = [
    [2, '4×'],
    [1, '2×'],
    [0, '1×'],
    [-1, '½×'],
    [-2, '¼×'],
  ];
  let axis = `<svg width="${axisW}" height="${H}" viewBox="0 0 ${axisW} ${H}" aria-hidden="true">`;
  for (const [v, label] of ticks)
    axis += `<text x="${axisW - 6}" y="${f(yOf(v) + 4)}" text-anchor="end">${label}</text>`;
  axis += '</svg>';

  const svg = [];
  svg.push(
    `<svg width="${plotW}" height="${H}" viewBox="0 0 ${plotW} ${H}" role="img" aria-label="${esc(opts.label || 'Time per sentence compared with the usual time')}">`,
  );
  const sd = Math.min(d.sigmaDoublings, CLIP);
  svg.push(`<rect class="band" x="0" y="${f(yOf(sd))}" width="${plotW}" height="${f(yOf(-sd) - yOf(sd))}"/>`);
  for (const [v] of ticks)
    svg.push(`<line class="${v === 0 ? 'base' : 'grid'}" x1="0" x2="${plotW}" y1="${f(yOf(v))}" y2="${f(yOf(v))}"/>`);

  // off-rhythm stretches: a wash behind the bars and a cap above them, so the state is not carried by colour alone
  let widest = null;
  for (const run of d.runs) {
    const x = run.from * step;
    const w = (run.to - run.from + 1) * step;
    svg.push(`<rect class="run-wash" x="${f(x)}" y="${top}" width="${f(w)}" height="${plotH}"/>`);
    svg.push(`<line class="run-cap" x1="${f(x + 2)}" x2="${f(x + w - 2)}" y1="${top - 6}" y2="${top - 6}"/>`);
    if (!widest || w > widest.w) widest = { x, w };
  }
  if (widest) {
    const tx = clamp(widest.x, 0, Math.max(0, plotW - LABEL_WIDTH));
    svg.push(`<text class="t-strong" x="${f(tx)}" y="${top - 12}">off-rhythm</text>`);
  }
  for (const [a, b] of d.truth || []) {
    const x = a * step;
    const w = (b - a + 1) * step;
    const y = top + plotH + 11;
    svg.push(`<path class="truth" d="M${f(x + 2)},${y - 5} V${y} H${f(x + w - 2)} V${y - 5}"/>`);
  }

  svg.push(
    `<rect class="sel" x="-99" y="${top - 1}" width="${f(step)}" height="${plotH + 2}" rx="2" visibility="hidden"/>`,
  );

  for (let i = 0; i < n; i++) {
    const x = i * step + (step - bw) / 2;
    const state = d.state[i];
    if (state === 'unread') continue;
    if (!timed(state)) {
      svg.push(`<circle class="gap-dot" cx="${f(i * step + step / 2)}" cy="${f(mid)}" r="2.6"/>`);
      continue;
    }
    const v = d.dev[i];
    if (v === null || v === undefined) continue;
    const hgt = Math.max(2, Math.abs(clamp(v, -CLIP, CLIP)) * unit);
    const r = Math.min(4, bw / 2, hgt); // corner radius
    const cls = state === 'off' ? 'bar off' : 'bar';
    if (v >= 0) {
      const end = mid - hgt;
      svg.push(
        `<path class="${cls}" d="M${f(x)},${f(mid)} V${f(end + r)} Q${f(x)},${f(end)} ${f(x + r)},${f(end)} H${f(x + bw - r)} Q${f(x + bw)},${f(end)} ${f(x + bw)},${f(end + r)} V${f(mid)} Z"/>`,
      );
    } else {
      const end = mid + hgt;
      svg.push(
        `<path class="${cls}" d="M${f(x)},${f(mid)} V${f(end - r)} Q${f(x)},${f(end)} ${f(x + r)},${f(end)} H${f(x + bw - r)} Q${f(x + bw)},${f(end)} ${f(x + bw)},${f(end - r)} V${f(mid)} Z"/>`,
      );
    }
  }

  const my = top + plotH + 12;
  for (const m of d.markers || []) {
    const cx = m.i * step + step / 2;
    if (m.type === 'self')
      svg.push(
        `<path class="mk" d="M${f(cx)},${my - 5.5} L${f(cx + 5.5)},${my} L${f(cx)},${my + 5.5} L${f(cx - 5.5)},${my} Z"/>`,
      );
    else svg.push(`<circle class="mk${m.type === 'said-on' ? ' hollow' : ''}" cx="${f(cx)}" cy="${my}" r="4.5"/>`);
  }
  for (let i = 0; i < n; i++) {
    if (i === 0 || (i + 1) % NUMBER_EVERY === 0) {
      const anchor = i === 0 ? 'start' : 'middle';
      const tx = i === 0 ? 1 : i * step + step / 2;
      svg.push(`<text x="${f(tx)}" y="${H - 3}" text-anchor="${anchor}">${i + 1}</text>`);
    }
  }
  for (let i = 0; i < n; i++)
    svg.push(`<rect class="hit" data-i="${i}" x="${f(i * step)}" y="0" width="${f(step)}" height="${H}"/>`);
  svg.push('</svg>');

  host.innerHTML = `<div class="trace"><div class="trace-axis">${axis}</div><div class="trace-scroll" tabindex="0" role="group" aria-label="Sentences. Use the left and right arrow keys to move between them.">${svg.join('')}</div></div>`;
  const scroller = host.querySelector('.trace-scroll');
  const sel = host.querySelector('.sel');
  let selected = -1;
  function select(i, fromKey, silent) {
    if (i < 0 || i >= n) return;
    selected = i;
    sel.setAttribute('x', f(i * step));
    sel.setAttribute('visibility', 'visible');
    if (fromKey) {
      const left = i * step;
      if (left < scroller.scrollLeft) scroller.scrollLeft = left;
      else if (left + step > scroller.scrollLeft + scroller.clientWidth)
        scroller.scrollLeft = left + step - scroller.clientWidth;
    }
    if (opts.onSelect && !silent) opts.onSelect(i);
  }
  scroller.addEventListener('click', (e) => {
    const hit = e.target.closest('.hit');
    if (hit) select(Number(hit.dataset.i));
  });
  scroller.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const hit = e.target.closest('.hit');
    if (hit && Number(hit.dataset.i) !== selected) select(Number(hit.dataset.i));
  });
  scroller.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      select(Math.min(n - 1, selected + 1), true);
      e.preventDefault();
    }
    if (e.key === 'ArrowLeft') {
      select(Math.max(0, selected - 1), true);
      e.preventDefault();
    }
  });
  return { select };
}

/**
 * The chunk of a stretch read furthest ahead of its prediction.
 * @param {object} d the summary
 * @param {{ from: number, to: number }} run the stretch
 * @returns {number}
 */
export function mostRushed(d, run) {
  let best = run.from;
  for (let i = run.from; i <= run.to; i++)
    if (d.dev[i] !== null && d.dev[i] < (d.dev[best] === null ? Infinity : d.dev[best])) best = i;
  return best;
}

/**
 * The detail of one chunk under the chart: its text, its time and what the model makes of it.
 * @param {object} d the summary
 * @param {object[]} chunks the chunks
 * @param {number} i the chunk
 * @param {string} who whose usual time it is: 'you', or 'this reader' for the example
 * @returns {string} HTML
 */
export function sentenceDetail(d, chunks, i, who) {
  const state = d.state[i];
  const c = chunks[i];
  let h = `<p class="which">Sentence ${i + 1} of ${chunks.length}</p>`;
  h +=
    c.kind === 'block'
      ? `<blockquote><code>${esc(c.text.length > BLOCK_CHARS ? c.text.slice(0, BLOCK_CHARS - 2) + '…' : c.text)}</code></blockquote>`
      : `<blockquote>${inlineHTML(c.text)}</blockquote>`;
  if (state === 'away') {
    h += '<p>You left the page during this sentence, so its time is set aside. <span class="tag">recorded</span></p>';
  } else if (state === 'pause') {
    h += `<p>You stayed here for ${fmtS(d.seconds[i])}, long enough to count as a break. It is set aside. <span class="tag">recorded</span></p>`;
  } else if (state === 'skip') {
    h += '<p>You jumped past this sentence, so it has no time. <span class="tag">recorded</span></p>';
  } else if (state === 'aside') {
    h += '<p>Code and tables are not timed.</p>';
  } else if (d.seconds[i] !== null && d.seconds[i] !== undefined) {
    h += `<p>Took ${fmtS(d.seconds[i])}. <span class="tag">recorded</span></p>`;
    h += `<p>A sentence like this usually takes ${who} about ${fmtS(d.expected[i])}. <span class="tag">modelled</span></p>`;
    h +=
      state === 'off'
        ? `<p>Off-rhythm, ${Math.round(d.pOff[i] * 100)}% likely. <span class="tag off">inferred</span></p>`
        : '<p>Followed the text. <span class="tag">inferred</span></p>';
  }
  return h;
}
