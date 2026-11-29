/* Replay: the reader's own reading played back over a small copy of the page, at a speed that fits it in a few
 * seconds, with the trace chart following along. Used by the results, the views and the replay button. */
import { app } from '../state.js';
import { $, clamp, esc } from '../util.js';
import { mostRushed, timed } from './trace-chart.js';

// seconds a replay takes at most: longer readings are played faster
const REPLAY_SECONDS = 13;
// ms each timed chunk is shown for at least and at most, and each untimed one
const STEP_MIN_MS = 60;
const STEP_MAX_MS = 1500;
const UNTIMED_STEP_MS = 45;
// characters of a code block or table shown in the small copy of the page
const BLOCK_CHARS = 120;

let miniEls = [];
let replayRun = 0;
const fmtClock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const miniClass = (st) => 'm' + (st === 'off' ? ' off' : st === 'on' ? ' on' : '');

/** Draw the small copy of the page the replay plays over, and its clock. */
export function renderMini() {
  const { d, chunks } = app.resultData;
  let h = '';
  let para = -1;
  for (let i = 0; i < d.n; i++) {
    const c = chunks[i];
    if (c.para !== para) {
      h += (para >= 0 ? '</p>' : '') + '<p>';
      para = c.para;
    }
    h += `<span class="${miniClass(d.state[i])}">${esc(c.kind === 'block' ? c.text.slice(0, BLOCK_CHARS) : c.text)}</span> `;
  }
  $('mini').innerHTML = h + (d.n ? '</p>' : '');
  miniEls = Array.from($('mini').querySelectorAll('.m'));
  $('mini').scrollTop = 0;
  const total = d.seconds.reduce((s, v, i) => s + (timed(d.state[i]) && v ? v : 0), 0);
  $('replay-clock').textContent = fmtClock(total);
  $('replay-btn').disabled = d.n < 2;
}

/** Stop a replay that is playing, or one about to start. */
export function stopReplay() {
  replayRun++;
  clearTimeout(app.replayTimer);
}

/** Play the reading back from the start, one chunk after another at the reader's own relative pace. */
export function playReplay() {
  if (!app.resultData || app.current !== 'results') return;
  stopReplay();
  const run = replayRun;
  const { d } = app.resultData;
  const mini = $('mini');
  const total = d.seconds.reduce((s, v, i) => s + (timed(d.state[i]) && v ? v : 0), 0);
  const speed = Math.max(1, total / REPLAY_SECONDS); // seconds of reading per second of replay
  miniEls.forEach((span) => {
    span.className = 'm';
  });
  let i = 0;
  let elapsed = 0;
  const stepFn = () => {
    if (run !== replayRun) return;
    if (i > 0) miniEls[i - 1].className = miniClass(d.state[i - 1]);
    if (i >= d.n) {
      $('replay-clock').textContent = fmtClock(total);
      if (d.runs.length && app.resTrace) app.resTrace.select(mostRushed(d, d.runs[0]));
      return;
    }
    const span = miniEls[i];
    span.className = 'm now';
    mini.scrollTop = Math.max(0, span.offsetTop - mini.clientHeight / 2);
    if (app.resTrace) app.resTrace.select(i, true, true);
    $('replay-clock').textContent = `${fmtClock(elapsed)} of ${fmtClock(total)} at ${Math.round(speed)}× speed`;
    const isTimed = timed(d.state[i]) && d.seconds[i];
    const wait = isTimed ? clamp((1000 * d.seconds[i]) / speed, STEP_MIN_MS, STEP_MAX_MS) : UNTIMED_STEP_MS;
    if (isTimed) elapsed += d.seconds[i];
    i++;
    app.replayTimer = setTimeout(stepFn, wait);
  };
  stepFn();
}
