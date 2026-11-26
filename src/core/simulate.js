// A simulated reader's step times, for the example on the start page and for tests.

import { median, mulberry32 } from './math.js';
import { DEFAULTS } from './tracker.js';

/* ------------------------------------------------------------------ *
 * A simulated reader, for the example on the start page and for tests.
 * It assumes the lab finding holds; it says nothing about real people.
 * ------------------------------------------------------------------ */

function simulateTimes(chunks, opts) {
  const o = Object.assign(
    { wpm: 250, sigma: 0.22, offPace: 0.6, offSigma: 0.3, overhead: DEFAULTS.overhead, seed: 1 },
    opts,
  );
  const rng = mulberry32(o.seed);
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
