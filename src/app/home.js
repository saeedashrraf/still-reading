/* The example on the start page: a simulated reader's trace drawn with the trace chart.
 * Used by main.js at start-up and by every way back to the start page. */
import { $, core, Sample } from './util.js';
import { legendHTML, mostRushed, renderTrace, sentenceDetail } from './results/trace-chart.js';

/* ---------- the example on the start page ---------- */
let exampleData = null;
const sampleChunks = core.segment(Sample.text);
function buildExample() {
  const truth = [
    [12, 16],
    [27, 29],
  ];
  const sim = core.simulateTimes(sampleChunks, { wpm: 250, sigma: 0.2, offPace: 0.6, offRanges: truth, seed: 7 });
  const tr = new core.Tracker(sampleChunks);
  sim.times.forEach((t, i) => tr.record(i, t));
  const s = tr.summary();
  exampleData = Object.assign({}, s, { truth, markers: [] });
}
export function renderExample() {
  if (!exampleData) buildExample();
  const d = exampleData;
  const trace = renderTrace($('example-trace'), d, {
    label: 'Example: a simulated reader. Bars show time per sentence against the usual time.',
    onSelect: (i) => {
      $('example-detail').innerHTML = sentenceDetail(d, sampleChunks, i, 'this reader');
    },
  });
  $('example-legend').innerHTML = legendHTML(d);
  const caught = d.truth.filter(([a, b]) => d.runs.some((r) => r.from <= b && r.to >= a)).length;
  $('example-count').textContent =
    `This reader is simulated and drifted ${d.truth.length === 2 ? 'twice' : d.truth.length + ' times'}. The timings gave away ${caught} of the ${d.truth.length} lapses.`;
  trace.select(d.runs.length ? mostRushed(d, d.runs[0]) : 0);
}
