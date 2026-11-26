// The tracker: a two-state hidden Markov model (reading / off the text) over the time spent on each step.
// The reader session records each step's time here and asks it when to check in and where a lapse began.
// DEFAULTS are also used by simulate.js and time.js.

import { clamp, median, normal } from './math.js';

/* ------------------------------------------------------------------ *
 * The tracker
 *
 * Idea (Franklin, Smallwood & Schooler 2011; Mills & D'Mello 2015):
 * when you are reading, the time you spend on a sentence follows how
 * much there is to read in it. When your mind has left, you keep
 * tapping, faster and at a pace that no longer follows the text.
 *
 * Two hidden states per step, "on" and "off", joined in a 2-state
 * hidden Markov model. Each state says what a step's time should
 * look like; the model weighs both against the time recorded.
 * ------------------------------------------------------------------ */

const DEFAULTS = {
  overhead: 0.35, // seconds per step spent tapping and finding the next sentence
  minRead: 0.15,
  priorMu: Math.log(60 / 240), // log seconds per standard word at 240 words a minute
  priorSigma: 0.28,
  priorN: 1, // weight of the prior pace, in steps
  priorSigmaN: 4,
  sigmaMin: 0.16,
  sigmaMax: 0.45,
  warmup: 6, // steps before it trusts its own picture of your pace
  window: 41, // steps used for the local pace (handles slow drift in speed)
  pOnOff: 0.06, // chance per step of leaving the text
  pOffOn: 0.25, // chance per step of coming back
  pOff0: 0.03,
  metronome: 0.6, // off-state tapping time, as a share of your time on a middling sentence
  sigmaMet: 0.4,
  wMet: 0.7,
  wStall: 0.15,
  wFlick: 0.15,
  stallShift: 1.0,
  stallSigma: 0.8,
  flickCenter: Math.log(0.3),
  flickSigma: 0.6,
  onOutlier: 0.06,
  onOutlierShift: 0.2,
  onOutlierSigma: 0.9,
  flagAt: 0.5, // filtered probability from which it may ask, if the sentence before was suspect too
  offAt: 0.5, // probability from which a step counts as off-rhythm
  onsetAt: 0.3, // looking back for where a lapse began, weaker evidence is enough
  rewindMargin: 1, // and go one sentence further back: the first sentence of a lapse rarely shows
  pauseAbs: 45, // a step this long (s) is treated as a break, not as reading
  pauseRel: 6,
};

class Tracker {
  constructor(chunks, opts) {
    this.o = Object.assign({}, DEFAULTS, opts);
    this.chunks = chunks;
    this.n = chunks.length;
    this.lnL = chunks.map((c) => Math.log(c.load));
    const prose = chunks.filter((c) => c.kind !== 'block');
    this.lnLmed = Math.log(median((prose.length ? prose : chunks).map((c) => c.load)));
    this.obs = new Array(this.n).fill(null); // {t, kind}
    this.last = -1;
    this._cache = null;
  }

  /** Record the first reading of step i. kind: 'read', or a reason it carries no evidence:
   *  'away' (left the page), 'skip' (jumped past), 'aside' (code or table). Returns the stored kind. */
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

  _expectedQuick(i) {
    const s = this.compute();
    if (!s.validCount) return null;
    const mu = s.mu[Math.min(i, s.mu.length - 1)];
    return this.o.overhead + Math.exp((Number.isFinite(mu) ? mu : s.muAll) + this.lnL[i]);
  }

  get validCount() {
    let c = 0;
    for (const ob of this.obs) if (ob && ob.kind === 'read') c++;
    return c;
  }
  get ready() {
    return this.validCount >= this.o.warmup;
  }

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

    // Emissions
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

  wpm() {
    return 60 / Math.exp(this.compute().muAll);
  }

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
