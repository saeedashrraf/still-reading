/* The example on the start page: a simulated reader's trace drawn with the trace chart.
 * Used by main.js at start-up and by every way back to the start page. */
import { $, core, Sample } from './util.js';
import { legendHTML, mostRushed, renderTrace, sentenceDetail } from './results/trace-chart.js';

let exampleData = null;
const sampleChunks = core.segment(Sample.text);
// the simulated reader: the chunks where its mind was elsewhere, and how it reads (a fixed seed, so the example
// is the same on every visit)
const DRIFTS = [
  [12, 16],
  [27, 29],
];
const SIMULATED_READER = { wpm: 250, sigma: 0.2, offPace: 0.6, offRanges: DRIFTS, seed: 7 };
function buildExample() {
  const truth = DRIFTS;
  const sim = core.simulateTimes(sampleChunks, SIMULATED_READER);
  const tracker = new core.Tracker(sampleChunks);
  sim.times.forEach((t, i) => tracker.record(i, t));
  const summary = tracker.summary();
  exampleData = Object.assign({}, summary, { truth, markers: [] });
}
/** Draw the example trace, its legend and the count of lapses it caught on the start page. */
export function renderExample() {
  if (!exampleData) buildExample();
  const example = exampleData;
  const trace = renderTrace($('example-trace'), example, {
    label: 'Example: a simulated reader. Bars show time per sentence against the usual time.',
    onSelect: (i) => {
      $('example-detail').innerHTML = sentenceDetail(example, sampleChunks, i, 'this reader');
    },
  });
  $('example-legend').innerHTML = legendHTML(example);
  const caught = example.truth.filter(([a, b]) => example.runs.some((r) => r.from <= b && r.to >= a)).length;
  $('example-count').textContent =
    `This reader is simulated and drifted ${example.truth.length === 2 ? 'twice' : example.truth.length + ' times'}. The timings gave away ${caught} of the ${example.truth.length} lapses.`;
  trace.select(example.runs.length ? mostRushed(example, example.runs[0]) : 0);
}
