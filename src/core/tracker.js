// The tracker: is the reader following the text? The idea (Franklin, Smallwood & Schooler 2011; Mills & D'Mello
// 2015): while you read, the time spent on a chunk follows how much there is to read in it; once your mind has
// left, you keep tapping, faster and at a pace that no longer follows the text. Two hidden states per chunk, "on"
// and "off", in a hidden Markov model: each says what a chunk's time should look like, and the model weighs both
// against the time recorded. Every session records each chunk's time here and asks it when to put the probe and
// where an off-pace stretch began. Times are compared as logarithms. Its settings are in tracker-defaults.js.

import { clamp, median, normal } from './math.js';
import { DEFAULTS } from './tracker-defaults.js';

// A chunk is a pause only if it also took more than this many seconds: on a very short chunk, a few times the
// expected time can still be reading.
const PAUSE_MIN_SECONDS = 12;
// Timed chunks needed before the spread is measured rather than assumed.
const MIN_FOR_SPREAD = 3;
// Turns a median absolute deviation into a standard deviation, for normally spread times.
const MAD_TO_SIGMA = 1.4826;
// Timed chunks within the window needed before the local pace replaces the pace over the whole text.
const MIN_LOCAL = 9;
// The least an emission density may be, so that one wild time cannot make either state impossible.
const DENSITY_FLOOR = 1e-12;
// The furthest back, in chunks, a rewind looks for where a stretch began.
const MAX_REWIND = 12;
// A stretch of a single chunk counts only from this probability of "off" on.
const LONE_RUN_SURE = 0.8;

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
    const settings = this.o;
    let stored = kind || 'read';
    if (stored === 'read') {
      const expected = this._expectedQuick(i);
      const tooLong = expected && seconds > Math.max(PAUSE_MIN_SECONDS, settings.pauseRel * expected);
      if (seconds > settings.pauseAbs || tooLong) stored = 'pause';
    }
    this.obs[i] = { t: seconds, kind: stored };
    if (i > this.last) this.last = i;
    this._cache = null;
    return stored;
  }

  // The expected seconds on chunk i from what was recorded before it, or null before any timed chunk.
  _expectedQuick(i) {
    const model = this.compute();
    if (!model.validCount) return null;
    const mu = model.mu[Math.min(i, model.mu.length - 1)];
    return this.o.overhead + Math.exp((Number.isFinite(mu) ? mu : model.muAll) + this.lnL[i]);
  }

  /** The number of chunks timed as reading. */
  get validCount() {
    let count = 0;
    for (const seen of this.obs) if (seen && seen.kind === 'read') count++;
    return count;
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
    const settings = this.o;
    const N = this.last + 1;
    const y = new Array(N).fill(null);
    const x = new Array(N).fill(null);
    const valid = [];
    for (let i = 0; i < N; i++) {
      const seen = this.obs[i];
      if (seen && seen.kind === 'read') {
        y[i] = Math.log(Math.max(seen.t - settings.overhead, settings.minRead));
        x[i] = y[i] - this.lnL[i];
        valid.push(i);
      }
    }
    const xs = valid.map((i) => x[i]);
    const timed = xs.length;
    // A pace measured over `count` chunks, weighed against the pace assumed before any was measured.
    const weigh = (measured, count) =>
      (settings.priorN * settings.priorMu + count * measured) / (settings.priorN + count);
    // the pace and spread over the whole text
    const middle = timed ? median(xs) : settings.priorMu;
    const muAll = weigh(middle, timed);
    let sigma = settings.priorSigma;
    if (timed >= MIN_FOR_SPREAD) {
      const spread = MAD_TO_SIGMA * median(xs.map((v) => Math.abs(v - middle)));
      const weighed = settings.priorSigmaN * settings.priorSigma ** 2 + timed * spread ** 2;
      sigma = Math.sqrt(weighed / (settings.priorSigmaN + timed));
    }
    sigma = clamp(sigma, settings.sigmaMin, settings.sigmaMax);

    // Local pace: a rolling median, so that speeding up or tiring over a long text is not read as drift.
    const half = (settings.window - 1) >> 1;
    const mu = new Array(N);
    for (let i = 0; i < N; i++) {
      if (timed <= settings.window) {
        mu[i] = muAll;
        continue;
      }
      const near = [];
      for (const j of valid) if (j >= i - half && j <= i + half) near.push(x[j]);
      mu[i] = near.length >= MIN_LOCAL ? weigh(median(near), near.length) : muAll;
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
      const met = mu[i] + this.lnLmed + Math.log(settings.metronome);
      eOn[i] =
        (1 - settings.onOutlier) * normal(y[i], on, sigma) +
        settings.onOutlier * normal(y[i], on + settings.onOutlierShift, settings.onOutlierSigma);
      eOff[i] =
        settings.wMet * normal(y[i], met, settings.sigmaMet) +
        settings.wStall * normal(y[i], on + settings.stallShift, settings.stallSigma) +
        settings.wFlick * normal(y[i], settings.flickCenter, settings.flickSigma);
      eOn[i] = Math.max(eOn[i], DENSITY_FLOOR);
      eOff[i] = Math.max(eOff[i], DENSITY_FLOOR);
    }

    // Forward pass: what it believes at each chunk, knowing only what came before.
    const fOn = new Array(N);
    const fOff = new Array(N);
    for (let i = 0; i < N; i++) {
      const pOn = i === 0 ? 1 - settings.pOff0 : fOn[i - 1] * (1 - settings.pOnOff) + fOff[i - 1] * settings.pOffOn;
      const pOff = i === 0 ? settings.pOff0 : fOn[i - 1] * settings.pOnOff + fOff[i - 1] * (1 - settings.pOffOn);
      const onWeight = pOn * eOn[i];
      const offWeight = pOff * eOff[i];
      const total = onWeight + offWeight;
      fOn[i] = onWeight / total;
      fOff[i] = offWeight / total;
    }
    // Backward pass: the same question with hindsight.
    const smoothed = new Array(N);
    let bOn = 1;
    let bOff = 1;
    for (let i = N - 1; i >= 0; i--) {
      const onWeight = fOn[i] * bOn;
      const offWeight = fOff[i] * bOff;
      smoothed[i] = offWeight / (onWeight + offWeight);
      if (i > 0) {
        const nOn = (1 - settings.pOnOff) * eOn[i] * bOn + settings.pOnOff * eOff[i] * bOff;
        const nOff = settings.pOffOn * eOn[i] * bOn + (1 - settings.pOffOn) * eOff[i] * bOff;
        const total = nOn + nOff;
        bOn = nOn / total;
        bOff = nOff / total;
      }
    }

    const expected = new Array(N);
    const dev = new Array(N);
    for (let i = 0; i < N; i++) {
      expected[i] = settings.overhead + Math.exp(mu[i] + this.lnL[i]);
      dev[i] = y[i] === null ? null : (y[i] - (mu[i] + this.lnL[i])) / Math.LN2; // in doublings
    }
    this._cache = { N, y, x, mu, muAll, sigma, filtered: fOff, smoothed, expected, dev, validCount: timed, eOn, eOff };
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
    const latest = this.last;
    if (!this.obs[latest] || this.obs[latest].kind !== 'read') return false;
    const model = this.compute();
    if (model.filtered[latest] < this.o.flagAt) return false;
    let before = latest - 1;
    while (before >= 0 && !(this.obs[before] && this.obs[before].kind === 'read')) before--;
    return before >= 0 && model.eOff[before] > model.eOn[before];
  }

  /** Where the current off-rhythm stretch began, looking back from step i. Null if there is none. */
  rewindTarget(i) {
    const model = this.compute();
    const settings = this.o;
    let end = Math.min(i, model.N - 1);
    if (end < 0) return null;
    if (model.smoothed[end] < settings.offAt) {
      // allow the stretch to have ended one chunk ago
      if (end >= 1 && model.smoothed[end - 1] >= settings.offAt) end -= 1;
      else return null;
    }
    let start = end;
    while (start > 0 && model.smoothed[start - 1] >= settings.onsetAt && end - start < MAX_REWIND) start--;
    return Math.max(0, start - settings.rewindMargin);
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
    const model = this.compute();
    const settings = this.o;
    const state = new Array(model.N);
    for (let i = 0; i < model.N; i++) {
      const seen = this.obs[i];
      if (!seen) state[i] = 'unread';
      else if (seen.kind !== 'read')
        state[i] = seen.kind; // 'away' | 'pause' | 'skip' | 'aside'
      else state[i] = model.smoothed[i] >= settings.offAt ? 'off' : 'on';
    }
    // Stretches: runs of off-pace chunks. A lone chunk counts only if the model is fairly sure.
    const runs = [];
    let from = -1;
    for (let i = 0; i <= model.N; i++) {
      const inRun = i < model.N && model.smoothed[i] >= settings.offAt && this.obs[i];
      if (inRun && from < 0) from = i;
      if (!inRun && from >= 0) {
        const to = i - 1;
        let peak = 0;
        for (let j = from; j <= to; j++) peak = Math.max(peak, model.smoothed[j]);
        if (to - from + 1 >= 2 || peak >= LONE_RUN_SURE) runs.push({ from, to, peak });
        else for (let j = from; j <= to; j++) if (state[j] === 'off') state[j] = 'on';
        from = -1;
      }
    }
    let off = 0;
    let on = 0;
    let skipped = 0;
    for (const chunkState of state) {
      if (chunkState === 'off') off++;
      else if (chunkState === 'on') on++;
      else if (chunkState !== 'unread') skipped++;
    }
    return {
      n: model.N,
      state,
      runs,
      off,
      on,
      skipped,
      seconds: this.obs.slice(0, model.N).map((seen) => (seen ? seen.t : null)),
      expected: model.expected,
      dev: model.dev,
      pOff: model.smoothed,
      filtered: model.filtered,
      sigmaDoublings: model.sigma / Math.LN2,
      wpm: this.wpm(),
      mu: model.muAll,
      sigma: model.sigma,
      ready: this.ready,
    };
  }
}

export { DEFAULTS, Tracker };
