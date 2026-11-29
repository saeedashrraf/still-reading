/* Simulated readers. They assume the lab finding holds (lapses are faster and ignore the text).
 * This measures the code against its own assumptions; it is not evidence about real people. */
'use strict';
const core = require('./core.js');
const Sample = require('./sample.js');

/**
 * The area under the ROC curve: the chance that a chunk read off pace scores higher than one followed.
 * @param {number[]} scores
 * @param {boolean[]} labels true for off pace
 * @returns {number} NaN when either kind is missing
 */
function auc(scores, labels) {
  const pos = [],
    neg = [];
  scores.forEach((s, i) => (labels[i] ? pos : neg).push(s));
  if (!pos.length || !neg.length) return NaN;
  let wins = 0;
  for (const p of pos) for (const q of neg) wins += p > q ? 1 : p === q ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}
// Which of n chunks a simulated reader reads off pace: a two-state chain, never before chunk `warm`.
function markovOff(n, rng, pOnOff, pOffOn, warm) {
  const off = new Array(n).fill(false);
  let s = false;
  for (let i = 0; i < n; i++) {
    if (i < warm) continue;
    s = s ? rng() >= pOffOn : rng() < pOnOff;
    off[i] = s;
  }
  return off;
}
// n made-up chunks: 'uniform' all of a similar load, anything else loads from 8 to 40 standard words.
function syntheticText(kind, n, rng) {
  const chunks = [];
  for (let i = 0; i < n; i++) {
    const load = kind === 'uniform' ? 18 + 3 * (rng() - 0.5) : Math.exp(Math.log(8) + rng() * Math.log(5));
    chunks.push({ i, para: 0, text: '', words: Math.round(load), load });
  }
  return chunks;
}
/**
 * Runs many simulated readers through a text and measures the tracker against what they did.
 * @param {string} label the row's name
 * @param {object} cfg textKind ('sample', 'uniform' or 'varied'), wpm, sigma, offPace, drift (whether readers go
 *   off pace at all), readers, n (chunks of a made-up text), overhead
 * @param {object} [trackerOpts] tracker settings that differ from DEFAULTS
 * @returns {object} one row of the printed table
 */
function runScenario(label, cfg, trackerOpts) {
  const { textKind, wpm, sigma, offPace, drift = true, readers = 300, n = 60, overhead = core.DEFAULTS.overhead } = cfg;
  const o = Object.assign({}, core.DEFAULTS, trackerOpts);
  const allF = [],
    allS = [],
    allL = [];
  let episodes = 0,
    caught = 0,
    delaySum = 0,
    flagsOnTask = 0,
    onSteps = 0,
    asked = 0,
    askedRight = 0;
  let rw = 0,
    rwCovers = 0,
    rwOver = 0;
  for (let r = 0; r < readers; r++) {
    const rng = core.mulberry32(1000 + r * 7919);
    const chunks = textKind === 'sample' ? core.segment(Sample.text) : syntheticText(textKind, n, rng);
    const off = drift ? markovOff(chunks.length, rng, 0.05, 0.22, 6) : new Array(chunks.length).fill(false);
    const { times } = core.simulateTimes(chunks, { wpm, sigma, offPace, off, overhead, seed: 5000 + r });
    const tr = new core.Tracker(chunks, trackerOpts);
    const filt = [];
    const flag = [];
    let lastAsk = -99;
    times.forEach((t, i) => {
      tr.record(i, t);
      const p = tr.pOffNow();
      filt.push(p === null ? 0 : p);
      flag.push(tr.flagNow());
      if (flag[i] && i - lastAsk >= 6) {
        lastAsk = i;
        asked++;
        if (off[i] || off[i - 1]) {
          askedRight++;
          let start = off[i] ? i : i - 1;
          while (start > 0 && off[start - 1]) start--;
          const target = tr.rewindTarget(i);
          if (target !== null) {
            rw++;
            if (target <= start) rwCovers++;
            rwOver += Math.max(0, start - target);
          }
        }
      }
    });
    const s = tr.summary();
    for (let i = 6; i < chunks.length; i++) {
      allF.push(filt[i]);
      allS.push(s.pOff[i]);
      allL.push(off[i]);
    }
    let a = -1;
    for (let i = 0; i <= chunks.length; i++) {
      const isOff = i < chunks.length && off[i];
      if (isOff && a < 0) a = i;
      if (!isOff && a >= 0) {
        if (i - a >= 3) {
          episodes++;
          let hit = -1;
          for (let j = a; j <= Math.min(i, chunks.length - 1); j++)
            if (flag[j]) {
              hit = j;
              break;
            }
          if (hit >= 0) {
            caught++;
            delaySum += hit - a + 1;
          }
        }
        a = -1;
      }
    }
    for (let i = 6; i < chunks.length; i++)
      if (!off[i] && !off[i - 1]) {
        onSteps++;
        if (flag[i]) flagsOnTask++;
      }
  }
  return {
    scenario: label,
    'AUC live': auc(allF, allL).toFixed(2),
    'AUC hindsight': auc(allS, allL).toFixed(2),
    'lapses of 3+ caught': episodes ? Math.round((100 * caught) / episodes) + '%' : '—',
    'steps to catch': caught ? (delaySum / caught).toFixed(1) : '—',
    'questions right': asked ? Math.round((100 * askedRight) / asked) + '%' : '—',
    'false flags /100': ((100 * flagsOnTask) / onSteps).toFixed(2),
    'rewind covers lapse': rw ? Math.round((100 * rwCovers) / rw) + '%' : '—',
    'extra re-read': rw ? (rwOver / rw).toFixed(1) : '—',
  };
}
module.exports = { runScenario, auc };
