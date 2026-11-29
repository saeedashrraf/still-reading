// A simulated reader's time on each chunk, for the example on the start page and for the tests' simulated readers.
// It assumes the lab finding the tracker rests on (off the text, the pace is faster and ignores the text);
// it says nothing about real people.

import { median, mulberry32 } from './math.js';
import { DEFAULTS } from './tracker.js';

/**
 * Seconds a simulated reader spends on each chunk. On the text, the time follows the chunk's load with some noise;
 * off it, the reader taps at a steady share of the time a middling chunk takes, whatever the chunk holds.
 * @param {Array<import('./text/steps.js').Chunk>} chunks
 * @param {object} [opts]
 * @param {number} [opts.wpm] the reader's pace on the text, in words a minute (250)
 * @param {number} [opts.sigma] noise on the text, as the standard deviation of log time (0.22)
 * @param {number} [opts.offPace] time off the text as a share of the time on a middling chunk (0.6)
 * @param {number} [opts.offSigma] noise off the text (0.3)
 * @param {number} [opts.overhead] seconds per chunk spent tapping (the tracker's default)
 * @param {number} [opts.seed] seed of the random numbers (1)
 * @param {boolean[]} [opts.off] for each chunk, whether the reader is off the text
 * @param {Array<[number, number]>} [opts.offRanges] stretches [from, to] (both included) off the text
 * @returns {{ times: number[], off: boolean[] }} seconds per chunk, and which chunks were read off the text
 */
function simulateTimes(chunks, opts) {
  const o = Object.assign(
    { wpm: 250, sigma: 0.22, offPace: 0.6, offSigma: 0.3, overhead: DEFAULTS.overhead, seed: 1 },
    opts,
  );
  const rng = mulberry32(o.seed);
  // a standard normal number (Box-Muller)
  const gauss = () => {
    let u = 0;
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  };
  const mu = Math.log(60 / o.wpm);
  const lnLmed = Math.log(median(chunks.map((c) => c.load)));
  const off = o.off ? Array.from(o.off) : new Array(chunks.length).fill(false);
  for (const [a, b] of o.offRanges || []) for (let i = a; i <= b && i < off.length; i++) off[i] = true;
  const times = chunks.map((c, i) => {
    const read = off[i]
      ? Math.exp(mu + lnLmed + Math.log(o.offPace) + o.offSigma * gauss())
      : Math.exp(mu + Math.log(c.load) + o.sigma * gauss());
    return o.overhead + read;
  });
  return { times, off };
}

export { simulateTimes };
