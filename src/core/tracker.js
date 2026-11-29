// The tracker: is the reader following the text? The idea (Franklin, Smallwood & Schooler 2011; Mills & D'Mello
// 2015): while you read, the time spent on a chunk follows how much there is to read in it; once your mind has
// left, you keep tapping, faster and at a pace that no longer follows the text. Two hidden states per chunk, "on"
// and "off", in a hidden Markov model: each says what a chunk's time should look like, and the model weighs both
// against the time recorded. Every session records each chunk's time here and asks it when to put the probe and
// where an off-pace stretch began. Times are compared as logarithms. Its settings are in tracker-defaults.js.

import { clamp, median, normal } from './math.js';
import { DEFAULTS } from './tracker-defaults.js';

/**
 * The model for one session's chunks. Record each chunk's time as it is read; the questions (flagNow,
 * rewindTarget, summary) are answered from everything recorded so far.
 */
class Tracker {
  /**
   * @param {Array<import('./text/steps.js').Chunk>} chunks
   * @param {Partial<typeof DEFAULTS>} [opts] settings that differ from DEFAULTS (kept in .o)
   */
  constructor(chunks, opts) {
    this.o = Object.assign({}, DEFAULTS, opts);
    this.chunks = chunks;
    this.n = chunks.length;
    this.lnL = chunks.map((c) => Math.log(c.load));
    const prose = chunks.filter((c) => c.kind !== 'block');
    this.lnLmed = Math.log(median((prose.length ? prose : chunks).map((c) => c.load)));
    this.obs = new Array(this.n).fill(null); // per chunk: { t: seconds, kind } once recorded
    this.last = -1;
    this._cache = null;
  }

  /**
   * Records the first reading of chunk i. A 'read' that is far too long is stored as 'pause' (a break).
   * @param {number} i
   * @param {number} seconds
   * @param {'read' | 'away' | 'skip' | 'aside'} [kind] 'read' (the default), or why it carries no evidence:
   *   'away' (left the page), 'skip' (jumped past), 'aside' (code or table)
   * @returns {string} the kind stored
   */
  record(i, seconds, kind) {
    const o = this.o;
    let k = kind || 'read';
    if (k === 'read') {
      const exp = this._expectedQuick(i);
      if (seconds > o.pauseAbs || (exp && seconds > Math.max(12, o.pauseRel * exp))) k = 'pause';
    }
    this.obs[i] = { t: seconds, kind: k };
    if (i > this.last) this.last = i;
    this._cache = null;
    return k;
  }

  // The expected seconds on chunk i from what was recorded before it, or null before any timed chunk.
  _expectedQuick(i) {
    const s = this.compute();
    if (!s.validCount) return null;
    const mu = s.mu[Math.min(i, s.mu.length - 1)];
    return this.o.overhead + Math.exp((Number.isFinite(mu) ? mu : s.muAll) + this.lnL[i]);
  }

  /** The number of chunks timed as reading. */
  get validCount() {
    let c = 0;
    for (const ob of this.obs) if (ob && ob.kind === 'read') c++;
    return c;
  }
  /** Whether enough chunks have been timed for the model to say anything. */
  get ready() {
    return this.validCount >= this.o.warmup;
  }

  /**
   * Everything the model believes, recomputed after each record and kept until the next. Per chunk up to the
   * latest: y (log reading time), x (y less the log load), mu (local pace), filtered and smoothed (probability of
   * "off" knowing only the past, and with hindsight), expected (seconds), dev (doublings away from expected),
   * eOn and eOff (how well the time fits each state). Also N (chunks so far), muAll, sigma and validCount.
   */
  compute() {
    if (this._cache) return this._cache;
    const o = this.o;
    const N = this.last + 1;
    const y = new Array(N).fill(null);
    const x = new Array(N).fill(null);
    const valid = [];
    for (let i = 0; i < N; i++) {
      const ob = this.obs[i];
      if (ob && ob.kind === 'read') {
        y[i] = Math.log(Math.max(ob.t - o.overhead, o.minRead));
        x[i] = y[i] - this.lnL[i];
        valid.push(i);
      }
    }
    const xs = valid.map((i) => x[i]);
    const k = xs.length;
    const med = k ? median(xs) : o.priorMu;
    const muAll = (o.priorN * o.priorMu + k * med) / (o.priorN + k);
    let sigma = o.priorSigma;
    if (k >= 3) {
      const mad = 1.4826 * median(xs.map((v) => Math.abs(v - med)));
      sigma = Math.sqrt((o.priorSigmaN * o.priorSigma ** 2 + k * mad ** 2) / (o.priorSigmaN + k));
    }
    sigma = clamp(sigma, o.sigmaMin, o.sigmaMax);

    // Local pace: a rolling median, so that speeding up or tiring over a long text is not read as drift.
    const half = (o.window - 1) >> 1;
    const mu = new Array(N);
    for (let i = 0; i < N; i++) {
      if (k <= o.window) {
        mu[i] = muAll;
        continue;
      }
      const w = [];
      for (const j of valid) if (j >= i - half && j <= i + half) w.push(x[j]);
      mu[i] = w.length >= 9 ? (o.priorN * o.priorMu + w.length * median(w)) / (o.priorN + w.length) : muAll;
    }

    // How well each recorded time fits "on" and "off" (the emission densities).
    const eOn = new Array(N);
    const eOff = new Array(N);
    for (let i = 0; i < N; i++) {
      if (y[i] === null) {
        eOn[i] = 1;
        eOff[i] = 1;
        continue;
      } // nothing usable recorded: no evidence either way
      const on = mu[i] + this.lnL[i];
      const met = mu[i] + this.lnLmed + Math.log(o.metronome);
      eOn[i] =
        (1 - o.onOutlier) * normal(y[i], on, sigma) +
        o.onOutlier * normal(y[i], on + o.onOutlierShift, o.onOutlierSigma);
      eOff[i] =
        o.wMet * normal(y[i], met, o.sigmaMet) +
        o.wStall * normal(y[i], on + o.stallShift, o.stallSigma) +
        o.wFlick * normal(y[i], o.flickCenter, o.flickSigma);
      eOn[i] = Math.max(eOn[i], 1e-12);
      eOff[i] = Math.max(eOff[i], 1e-12);
    }

    // Forward pass: what it believes at each step, knowing only what came before.
    const fOn = new Array(N);
    const fOff = new Array(N);
    for (let i = 0; i < N; i++) {
      const pOn = i === 0 ? 1 - o.pOff0 : fOn[i - 1] * (1 - o.pOnOff) + fOff[i - 1] * o.pOffOn;
      const pOff = i === 0 ? o.pOff0 : fOn[i - 1] * o.pOnOff + fOff[i - 1] * (1 - o.pOffOn);
      const a = pOn * eOn[i];
      const b = pOff * eOff[i];
      const z = a + b;
      fOn[i] = a / z;
      fOff[i] = b / z;
    }
    // Backward pass: the same question with hindsight.
    const smoothed = new Array(N);
    let bOn = 1;
    let bOff = 1;
    for (let i = N - 1; i >= 0; i--) {
      const a = fOn[i] * bOn;
      const b = fOff[i] * bOff;
      smoothed[i] = b / (a + b);
      if (i > 0) {
        const nOn = (1 - o.pOnOff) * eOn[i] * bOn + o.pOnOff * eOff[i] * bOff;
        const nOff = o.pOffOn * eOn[i] * bOn + (1 - o.pOffOn) * eOff[i] * bOff;
        const z = nOn + nOff;
        bOn = nOn / z;
        bOff = nOff / z;
      }
    }

    const expected = new Array(N);
    const dev = new Array(N);
    for (let i = 0; i < N; i++) {
      expected[i] = o.overhead + Math.exp(mu[i] + this.lnL[i]);
      dev[i] = y[i] === null ? null : (y[i] - (mu[i] + this.lnL[i])) / Math.LN2; // in doublings
    }
    this._cache = { N, y, x, mu, muAll, sigma, filtered: fOff, smoothed, expected, dev, validCount: k, eOn, eOff };
    return this._cache;
  }

  /** Filtered probability of "off" at the latest step, or null while still learning the pace. */
  pOffNow() {
    if (!this.ready || this.last < 0) return null;
    return this.compute().filtered[this.last];
  }

  /** Whether to ask now. One odd sentence never asks: the model must be fairly sure at the latest timed
   *  sentence, and the timed sentence before it must also fit autopilot better than reading. */
  flagNow() {
    if (!this.ready || this.last < 1) return false;
    const j = this.last;
    if (!this.obs[j] || this.obs[j].kind !== 'read') return false;
    const s = this.compute();
    if (s.filtered[j] < this.o.flagAt) return false;
    let k = j - 1;
    while (k >= 0 && !(this.obs[k] && this.obs[k].kind === 'read')) k--;
    return k >= 0 && s.eOff[k] > s.eOn[k];
  }

  /** Where the current off-rhythm stretch began, looking back from step i. Null if there is none. */
  rewindTarget(i) {
    const s = this.compute();
    const o = this.o;
    let j = Math.min(i, s.N - 1);
    if (j < 0) return null;
    if (s.smoothed[j] < o.offAt) {
      // allow the stretch to have ended one step ago
      if (j >= 1 && s.smoothed[j - 1] >= o.offAt) j -= 1;
      else return null;
    }
    let start = j;
    while (start > 0 && s.smoothed[start - 1] >= o.onsetAt && j - start < 12) start--;
    return Math.max(0, start - o.rewindMargin);
  }

  /** The reader's measured pace, in words a minute. */
  wpm() {
    return 60 / Math.exp(this.compute().muAll);
  }

  /**
   * The reading as a whole, for the results: each chunk's state ('on', 'off', 'unread', or the kind that set it
   * aside), the off-pace stretches (runs), counts, and the per-chunk numbers of compute().
   * @returns {object}
   */
  summary() {
    const s = this.compute();
    const o = this.o;
    const state = new Array(s.N);
    for (let i = 0; i < s.N; i++) {
      const ob = this.obs[i];
      if (!ob) state[i] = 'unread';
      else if (ob.kind !== 'read')
        state[i] = ob.kind; // 'away' | 'pause' | 'skip' | 'aside'
      else state[i] = s.smoothed[i] >= o.offAt ? 'off' : 'on';
    }
    // Stretches: runs of off-rhythm steps. A lone step counts only if the model is fairly sure.
    const runs = [];
    let a = -1;
    for (let i = 0; i <= s.N; i++) {
      const inRun = i < s.N && s.smoothed[i] >= o.offAt && this.obs[i];
      if (inRun && a < 0) a = i;
      if (!inRun && a >= 0) {
        const b = i - 1;
        let peak = 0;
        for (let j = a; j <= b; j++) peak = Math.max(peak, s.smoothed[j]);
        if (b - a + 1 >= 2 || peak >= 0.8) runs.push({ from: a, to: b, peak });
        else for (let j = a; j <= b; j++) if (state[j] === 'off') state[j] = 'on';
        a = -1;
      }
    }
    let off = 0;
    let on = 0;
    let skipped = 0;
    for (const st of state) {
      if (st === 'off') off++;
      else if (st === 'on') on++;
      else if (st !== 'unread') skipped++;
    }
    return {
      n: s.N,
      state,
      runs,
      off,
      on,
      skipped,
      seconds: this.obs.slice(0, s.N).map((ob) => (ob ? ob.t : null)),
      expected: s.expected,
      dev: s.dev,
      pOff: s.smoothed,
      filtered: s.filtered,
      sigmaDoublings: s.sigma / Math.LN2,
      wpm: this.wpm(),
      mu: s.muAll,
      sigma: s.sigma,
      ready: this.ready,
    };
  }
}

export { DEFAULTS, Tracker };
