// ==UserScript==
// @name         Still Reading? for articles
// @namespace    still-reading
// @version      0.9.0
// @description  Offers a Read button on article pages, and lays the article out one sentence at a time. Asks when the pace stops following the text.
// @match        http://*/*
// @match        https://*/*
// @exclude      https://x.com/*
// @exclude      https://twitter.com/*
// @exclude      https://mobile.twitter.com/*
// @exclude      https://*.facebook.com/*
// @exclude      https://claude.ai/*
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

/* Still Reading? — core logic. No DOM. Runs in the page and under Node tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SRCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Text: paragraphs -> sentences -> reading steps with a "load"
   * ------------------------------------------------------------------ */

  const ABBR = new Set([
    'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'cf', 'no', 'fig', 'al',
    'approx', 'ca', 'inc', 'ltd', 'co', 'u.s', 'u.k', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug',
    'sep', 'sept', 'oct', 'nov', 'dec', 'bzw', 'z.b', 'd.h', 'u.a', 'usw', 'nr', 'vgl', 'pp', 'vol', 'ed', 'eds',
  ]);

  const tidy = (l) => l.replace(/[ \t ]+/g, ' ').trim();

  // A run of consecutive lines is either hard-wrapped prose or several one-line paragraphs.
  function joinLines(b) {
    if (b.length === 1) return [b[0]];
    const body = b.slice(0, -1);
    const wrapped = body.filter((l) => l.length >= 40 && l.length <= 100 && !/[.!?:"”’')\]]$/.test(l)).length;
    return wrapped >= body.length * 0.5 ? [b.join(' ')] : b.slice();
  }

  const RE_ITEM = /^([-*•+]|\d{1,3}[.)])\s+(.*)$/;
  const RE_HEAD = /^(#{1,6})\s+(.*?)\s*#*$/;
  const RE_FENCE = /^\s*(```|~~~)/;

  /** Plain text or Markdown -> blocks: p (paragraph), h (heading), li (list item), code, table. */
  function parseBlocks(text) {
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let para = [];
    const flush = () => {
      if (!para.length) return;
      for (const p of joinLines(para)) blocks.push({ type: 'p', text: p });
      para = [];
    };
    let i = 0;
    while (i < lines.length) {
      const raw = lines[i];
      const line = tidy(raw);
      const fence = raw.match(RE_FENCE);
      if (fence) {
        flush();
        const body = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) { body.push(lines[i]); i++; }
        i++;
        if (body.join('').trim()) blocks.push({ type: 'code', text: body.join('\n') });
        continue;
      }
      if (!line) { flush(); i++; continue; }
      let m;
      if ((m = line.match(RE_HEAD))) { flush(); blocks.push({ type: 'h', level: m[1].length, text: m[2] }); i++; continue; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { flush(); i++; continue; }
      if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\|?[\s:|-]+\|?$/.test(tidy(lines[i + 1])) && lines[i + 1].includes('-')) {
        flush();
        const rows = [];
        while (i < lines.length && tidy(lines[i]).startsWith('|')) { rows.push(tidy(lines[i])); i++; }
        blocks.push({ type: 'table', text: rows.join('\n') });
        continue;
      }
      if ((m = line.match(RE_ITEM))) {
        flush();
        let t = m[2];
        const marker = /^\d/.test(m[1]) ? m[1].replace(')', '.') : '•';
        i++;
        while (i < lines.length) {
          const nx = tidy(lines[i]);
          if (!nx || RE_ITEM.test(nx) || RE_HEAD.test(nx) || RE_FENCE.test(lines[i])) break;
          t += ' ' + nx;
          i++;
        }
        blocks.push({ type: 'li', marker, text: t });
        continue;
      }
      para.push(line.replace(/^>\s?/, ''));
      i++;
    }
    flush();
    return blocks;
  }

  function splitParagraphs(text) {
    return parseBlocks(text).filter((b) => b.type === 'p' || b.type === 'li').map((b) => b.text);
  }

  // [label](url) -> label. Emphasis marks stay; the page draws them and they are ignored when counting words.
  const stripLinks = (s) => s.replace(/!?\[([^\]]*)\]\((?:[^()\s]+)(?:\s+"[^"]*")?\)/g, '$1');

  function splitSentences(par) {
    const out = [];
    const re = /([.!?…]+)(["'”’»)\]*_`]*)\s+(?=["'“‘«(\[*_`]*[\p{Lu}\p{N}])/gu;
    let start = 0;
    let m;
    while ((m = re.exec(par)) !== null) {
      const before = par.slice(start, m.index);
      if (m[1] === '.') {
        const last = (before.match(/([\p{L}.]+)$/u) || ['', ''])[1].toLowerCase();
        if (ABBR.has(last) || /^\p{L}$/u.test(last)) continue; // "Dr." / "J." do not end a sentence
        if (/\d$/.test(before) && /^\s+\d/.test(par.slice(m.index + 1)) && before.length - before.lastIndexOf(' ') <= 3) continue; // "3. 5"
      }
      const end = m.index + m[0].length;
      out.push(par.slice(start, end).trim());
      start = end;
    }
    const rest = par.slice(start).trim();
    if (rest) out.push(rest);
    return out;
  }

  function tokenize(text) {
    return text.match(/[\p{L}\p{N}]+(?:[’'\-.,][\p{L}\p{N}]+)*/gu) || [];
  }

  // Cost of one word in "standard words": an average 4.7-letter word costs about 1.
  function wordCost(tok) {
    if (/\p{N}/u.test(tok)) return 1.5;
    const n = tok.replace(/[^\p{L}]/gu, '').length;
    return 0.5 + 0.1 * n + (n > 8 ? 0.05 * (n - 8) : 0);
  }

  function measure(text) {
    const toks = tokenize(text);
    let s = 0;
    for (const t of toks) s += wordCost(t);
    const pauses = (text.match(/[,;:()—–]/g) || []).length;
    return { words: toks.length, load: s + 0.2 * pauses + 0.5 };
  }

  const wordCount = (s) => tokenize(s).length;

  function splitLong(sentence, maxWords) {
    if (wordCount(sentence) <= maxWords) return [sentence];
    const cands = [];
    const strong = /[;:—–]\s+/g;
    let m;
    while ((m = strong.exec(sentence)) !== null) cands.push(m.index + m[0].length);
    if (!cands.length) {
      const weak = /,\s+(?=(?:and|but|or|which|because|while|although|so|und|aber|oder|weil|dass)\b)/gi;
      while ((m = weak.exec(sentence)) !== null) cands.push(m.index + m[0].length);
    }
    if (!cands.length) return [sentence];
    const mid = sentence.length / 2;
    cands.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    const cut = cands[0];
    const a = sentence.slice(0, cut).trim();
    const b = sentence.slice(cut).trim();
    if (wordCount(a) < 6 || wordCount(b) < 6) return [sentence];
    return [...splitLong(a, maxWords), ...splitLong(b, maxWords)];
  }

  function chunkParagraph(par, o) {
    let parts = [];
    for (const s of splitSentences(par)) parts.push(...splitLong(s, o.maxWords));
    // Merge very short sentences into a neighbour so every step carries a usable amount of reading.
    const merged = [];
    for (let i = 0; i < parts.length; i++) {
      const s = parts[i];
      const prev = merged[merged.length - 1];
      if (prev !== undefined && wordCount(prev) < o.minWords && wordCount(prev) + wordCount(s) <= o.maxWords) {
        merged[merged.length - 1] = prev + ' ' + s;
      } else merged.push(s);
    }
    if (merged.length > 1) {
      const last = merged[merged.length - 1];
      const before = merged[merged.length - 2];
      if (wordCount(last) < o.minWords && wordCount(before) + wordCount(last) <= o.maxWords) {
        merged.splice(merged.length - 2, 2, before + ' ' + last);
      }
    }
    return merged;
  }

  /** Text -> { blocks, chunks }. A chunk is one reading step: a sentence, or a whole code block or table. */
  function parse(text, opts) {
    const o = Object.assign({ minWords: 6, maxWords: 45 }, opts);
    const blocks = parseBlocks(text);
    const chunks = [];
    blocks.forEach((b, bi) => {
      b.chunks = [];
      if (b.type === 'h') return;
      if (b.type === 'code' || b.type === 'table') {
        const m = measure(b.text);
        chunks.push({ i: chunks.length, para: bi, text: b.text, words: m.words, load: Math.max(m.load, 1), kind: 'block' });
        b.chunks.push(chunks.length - 1);
        return;
      }
      for (const t of chunkParagraph(stripLinks(b.text), o)) {
        const m = measure(t);
        if (!m.words) continue;
        chunks.push({ i: chunks.length, para: bi, text: t, words: m.words, load: m.load, kind: 'text' });
        b.chunks.push(chunks.length - 1);
      }
    });
    return { blocks: blocks.filter((b) => b.type === 'h' || b.chunks.length), chunks };
  }
  function segment(text, opts) { return parse(text, opts).chunks; }

  /* ------------------------------------------------------------------ *
   * Small numeric helpers
   * ------------------------------------------------------------------ */

  function median(a) {
    if (!a.length) return NaN;
    const s = Array.from(a).sort((x, y) => x - y);
    const h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const SQRT2PI = Math.sqrt(2 * Math.PI);
  const normal = (y, m, s) => Math.exp(-0.5 * ((y - m) / s) ** 2) / (s * SQRT2PI);

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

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
    overhead: 0.35,          // seconds per step spent tapping and finding the next sentence
    minRead: 0.15,
    priorMu: Math.log(60 / 240), // log seconds per standard word at 240 words a minute
    priorSigma: 0.28,
    priorN: 1,               // weight of the prior pace, in steps
    priorSigmaN: 4,
    sigmaMin: 0.16,
    sigmaMax: 0.45,
    warmup: 6,               // steps before it trusts its own picture of your pace
    window: 41,              // steps used for the local pace (handles slow drift in speed)
    pOnOff: 0.06,            // chance per step of leaving the text
    pOffOn: 0.25,            // chance per step of coming back
    pOff0: 0.03,
    metronome: 0.6,          // off-state tapping time, as a share of your time on a middling sentence
    sigmaMet: 0.4,
    wMet: 0.7, wStall: 0.15, wFlick: 0.15,
    stallShift: 1.0, stallSigma: 0.8,
    flickCenter: Math.log(0.3), flickSigma: 0.6,
    onOutlier: 0.06, onOutlierShift: 0.2, onOutlierSigma: 0.9,
    flagAt: 0.5,             // filtered probability from which it may ask, if the sentence before was suspect too
    offAt: 0.5,              // probability from which a step counts as off-rhythm
    onsetAt: 0.3,            // looking back for where a lapse began, weaker evidence is enough
    rewindMargin: 1,         // and go one sentence further back: the first sentence of a lapse rarely shows
    pauseAbs: 45,            // a step this long (s) is treated as a break, not as reading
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
    get ready() { return this.validCount >= this.o.warmup; }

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
        if (k <= o.window) { mu[i] = muAll; continue; }
        const w = [];
        for (const j of valid) if (j >= i - half && j <= i + half) w.push(x[j]);
        mu[i] = w.length >= 9 ? (o.priorN * o.priorMu + w.length * median(w)) / (o.priorN + w.length) : muAll;
      }

      // Emissions
      const eOn = new Array(N);
      const eOff = new Array(N);
      for (let i = 0; i < N; i++) {
        if (y[i] === null) { eOn[i] = 1; eOff[i] = 1; continue; } // nothing usable recorded: no evidence either way
        const on = mu[i] + this.lnL[i];
        const met = mu[i] + this.lnLmed + Math.log(o.metronome);
        eOn[i] = (1 - o.onOutlier) * normal(y[i], on, sigma)
          + o.onOutlier * normal(y[i], on + o.onOutlierShift, o.onOutlierSigma);
        eOff[i] = o.wMet * normal(y[i], met, o.sigmaMet)
          + o.wStall * normal(y[i], on + o.stallShift, o.stallSigma)
          + o.wFlick * normal(y[i], o.flickCenter, o.flickSigma);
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
        if (j >= 1 && s.smoothed[j - 1] >= o.offAt) j -= 1; else return null;
      }
      let start = j;
      while (start > 0 && s.smoothed[start - 1] >= o.onsetAt && j - start < 12) start--;
      return Math.max(0, start - o.rewindMargin);
    }

    wpm() { return 60 / Math.exp(this.compute().muAll); }

    summary() {
      const s = this.compute();
      const o = this.o;
      const state = new Array(s.N);
      for (let i = 0; i < s.N; i++) {
        const ob = this.obs[i];
        if (!ob) state[i] = 'unread';
        else if (ob.kind !== 'read') state[i] = ob.kind; // 'away' | 'pause' | 'skip' | 'aside'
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
      for (const st of state) { if (st === 'off') off++; else if (st === 'on') on++; else if (st !== 'unread') skipped++; }
      return {
        n: s.N, state, runs, off, on, skipped,
        seconds: this.obs.slice(0, s.N).map((ob) => (ob ? ob.t : null)),
        expected: s.expected, dev: s.dev, pOff: s.smoothed, filtered: s.filtered,
        sigmaDoublings: s.sigma / Math.LN2, wpm: this.wpm(), mu: s.muAll, sigma: s.sigma,
        ready: this.ready,
      };
    }
  }

  /* ------------------------------------------------------------------ *
   * A simulated reader, for the example on the start page and for tests.
   * It assumes the lab finding holds; it says nothing about real people.
   * ------------------------------------------------------------------ */

  function simulateTimes(chunks, opts) {
    const o = Object.assign({ wpm: 250, sigma: 0.22, offPace: 0.6, offSigma: 0.3, overhead: DEFAULTS.overhead, seed: 1 }, opts);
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

  /* ------------------------------------------------------------------ *
   * Time: how long a text should take one reader, and how many words fit a time
   * ------------------------------------------------------------------ */

  function expectedSeconds(chunks, mu, overhead) {
    const oh = overhead === undefined ? DEFAULTS.overhead : overhead;
    let s = 0;
    for (const c of chunks) s += c.kind === 'block' ? oh + 3 : oh + Math.exp(mu + Math.log(c.load));
    return s;
  }
  // Words that fit `seconds` at `wpm`, leaving room for the pause between sentences.
  function wordBudget(seconds, wpm) {
    return Math.max(40, Math.round(((seconds / 60) * wpm * 0.9) / 10) * 10);
  }
  const fmtClock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');

  /* ------------------------------------------------------------------ *
   * Notes: marked sentences as a Markdown file
   * ------------------------------------------------------------------ */

  const pad2 = (n) => String(n).padStart(2, '0');
  function dayStamp(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function slug(text) {
    return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || 'reading';
  }
  const notesFilename = (title, ms) => 'notes-' + dayStamp(ms) + '-' + slug(title) + '.md';
  function noteLines(n) {
    const out = ['- ' + (n.note || n.src)];
    if (n.note) out.push('  > ' + n.src);
    return out;
  }
  function notesMarkdown(title, ms, notes) {
    const lines = ['# Notes: ' + (title || 'Reading'), '', dayStamp(ms) + ', ' + notes.length + (notes.length === 1 ? ' note' : ' notes'), ''];
    for (const n of notes) lines.push(...noteLines(n));
    return lines.join('\n') + '\n';
  }
  function allNotesMarkdown(notes) {
    const groups = [];
    const by = new Map();
    for (const n of notes) {
      const k = String(n.id).replace(/-\d+$/, '');
      if (!by.has(k)) { by.set(k, { title: n.title, t: n.t, items: [] }); groups.push(by.get(k)); }
      by.get(k).items.push(n);
    }
    const lines = ['# All reading notes'];
    for (const g of groups) {
      lines.push('', '## ' + (g.title || 'Reading') + ' (' + dayStamp(g.t) + ')', '');
      for (const n of g.items) lines.push(...noteLines(n));
    }
    return lines.join('\n') + '\n';
  }

  /* ------------------------------------------------------------------ *
   * Profile: what was recorded about one reader, as fixed sentences
   * ------------------------------------------------------------------ */

  function measuredProfile(history, quiz) {
    const lines = [];
    const n = history.length;
    if (!n) return lines;
    const total = (k) => history.reduce((a, h) => a + (h[k] || 0), 0);
    lines.push(`${n} ${n === 1 ? 'text' : 'texts'} read here, ${total('timed')} timed sentences.`);
    const paces = history.map((h) => h.wpm).filter((v) => Number.isFinite(v) && v > 0);
    if (paces.length) lines.push(`You read at about ${Math.round(median(paces) / 5) * 5} words a minute.`);
    const fades = history.map((h) => h.firstOff).filter((v) => v !== null && v !== undefined);
    if (fades.length >= 3) lines.push(`When your pace broke away from a text, it first did so about ${Math.round(100 * median(fades))}% of the way in (from ${fades.length} texts).`);
    const nc = total('notes');
    const oc = total('oc');
    if (nc >= 5 && oc >= 5) lines.push(`The sentences you mark average ${Math.round(total('nw') / nc)} words. The ones you pass over average ${Math.round(total('ow') / oc)}.`);
    else if (nc) lines.push(`${nc} ${nc === 1 ? 'sentence' : 'sentences'} marked so far.`);
    const re = total('rephrased');
    if (re) lines.push(`You asked for simpler wording ${re} ${re === 1 ? 'time' : 'times'}.`);
    if (quiz && quiz.onTotal) lines.push(`Memory checks: ${quiz.onRight} of ${quiz.onTotal} right on sentences you followed${quiz.offTotal ? `, ${quiz.offRight} of ${quiz.offTotal} on flagged ones` : ''}.`);
    return lines;
  }

  /* ------------------------------------------------------------------ *
   * Memory check: which sentences to ask about
   * ------------------------------------------------------------------ */

  // Up to three: one from each off-rhythm stretch (at most two), the rest from followed sentences spread over the text.
  // A figure arrives from Claude as JSON. Only a known shape with enough in it is drawn; anything else is refused.
  function parseFigure(raw) {
    if (typeof raw !== 'string') return null;
    const a = raw.indexOf('{');
    const b = raw.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    let o;
    try { o = JSON.parse(raw.slice(a, b + 1)); } catch (e) { return null; }
    if (!o || typeof o !== 'object') return null;
    const str = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
    const title = str(o.title, 80);
    if (o.kind === 'none') return { kind: 'none', why: str(o.why, 200) };
    if (o.kind === 'flow' || o.kind === 'parts') {
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((x) => (typeof x === 'string' ? { label: str(x, 60), note: '' } : x && typeof x === 'object' ? { label: str(x.label, 60), note: str(x.note, 110) } : null))
        .filter((x) => x && x.label).slice(0, 6);
      if (items.length < 2) return null;
      if (o.kind === 'flow') return { kind: 'flow', title, items };
      const whole = str(o.whole, 60) || title;
      return whole ? { kind: 'parts', title, whole, items } : null;
    }
    if (o.kind === 'compare') {
      const sides = (Array.isArray(o.sides) ? o.sides : [])
        .map((x) => (x && typeof x === 'object' ? { title: str(x.title, 40), points: (Array.isArray(x.points) ? x.points : []).map((p) => str(p, 90)).filter(Boolean).slice(0, 4) } : null))
        .filter((x) => x && x.title && x.points.length);
      return sides.length === 2 ? { kind: 'compare', title, sides } : null;
    }
    return null;
  }

  function pickQuizTargets(state, runs, chunks, n) {
    const isTimed = (st) => st === 'on' || st === 'off';
    const ok = (i) => chunks[i].kind !== 'block' && chunks[i].words >= 8 && isTimed(state[i]);
    const offs = [];
    const ons = [];
    for (let i = 0; i < n; i++) if (ok(i)) (state[i] === 'off' ? offs : ons).push(i);
    const dense = (a, b) => chunks[b].load - chunks[a].load;
    const pick = [];
    for (const r of runs) {
      const c = offs.filter((i) => i >= r.from && i <= r.to).sort(dense)[0];
      if (c !== undefined && pick.length < 2) pick.push(c);
    }
    const need = 3 - pick.length;
    const far = ons.filter((i) => !runs.some((r) => i >= r.from - 1 && i <= r.to + 1));
    const pool = far.length >= need ? far : ons;
    for (let k = 0; k < need; k++) {
      const lo = Math.floor((k * n) / need);
      const hi = Math.floor(((k + 1) * n) / need);
      const c = pool.filter((i) => i >= lo && i < hi && !pick.includes(i)).sort(dense)[0];
      if (c !== undefined) pick.push(c);
    }
    for (const i of pool.slice().sort(dense)) { if (pick.length >= 3) break; if (!pick.includes(i)) pick.push(i); }
    return pick.sort((a, b) => a - b);
  }

  return {
    splitParagraphs, splitSentences, tokenize, measure, segment, parse, parseBlocks, parseFigure,
    median, mulberry32, hashString, Tracker, DEFAULTS, simulateTimes,
    expectedSeconds, wordBudget, fmtClock, dayStamp, slug, notesFilename, notesMarkdown, allNotesMarkdown,
    measuredProfile, pickQuizTargets,
  };
});

// Still Reading? for articles. On a page that holds a long article it offers a "Read" button; tapping it lays the
// article out as the reader: one sentence lit at a time, a click a step, and a question when the pace stops
// following the text. The article is read from the page already open in this browser. Nothing is sent anywhere,
// except when the reader chooses "Open in Claude", which opens claude.ai in a new tab with the passage in the link.
(function () {
  'use strict';
  if (window.top !== window.self || window.__srArticle) return;
  const C = (typeof SRCore !== 'undefined' && SRCore) || window.SRCore;
  if (!C) return;
  if (/(^|\.)(x\.com|twitter\.com|facebook\.com|claude\.ai)$/.test(location.hostname)) return;

  const now = () => (window.__srNow ? window.__srNow() : performance.now());
  const clean = (s) => String(s || '').replace(/[ ​﻿]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = (s) => (s.match(/\S+/g) || []).length;

  /* ---------- finding the article in the page ---------- */
  const JUNK = /(^|[\s_-])(comment|comments|share|sharing|social|related|promo|newsletter|subscribe|subscription|advert|ad|ads|cookie|consent|footer|sidebar|breadcrumb|byline-tools|paywall|popup|modal|recirc|outbrain|taboola|tags|toolbar|most-read|trending)([\s_-]|$)/i;
  const junkEl = (e) => {
    for (let n = e; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      const t = n.tagName;
      if (t === 'NAV' || t === 'ASIDE' || t === 'FOOTER' || t === 'FORM' || t === 'BUTTON' || t === 'FIGCAPTION' && n !== e) return true;
      if (n.getAttribute('aria-hidden') === 'true' || n.hidden) return true;
      if (JUNK.test((typeof n.className === 'string' ? n.className : '') + ' ' + n.id)) return true;
    }
    return false;
  };
  const linkShare = (e, text) => { let l = 0; for (const a of e.querySelectorAll('a')) l += clean(a.textContent).length; return text.length ? l / text.length : 0; };
  function findRoot() {
    const score = new Map();
    for (const p of document.querySelectorAll('p')) {
      const t = clean(p.textContent);
      if (t.length < 80 || junkEl(p)) continue;
      let n = p.parentElement, w = t.length;
      for (let up = 0; n && n !== document.documentElement && up < 3; up++, n = n.parentElement, w /= 2) score.set(n, (score.get(n) || 0) + w);
    }
    let best = null, top = 0;
    for (const [n, s] of score) if (s > top) { top = s; best = n; }
    return best;
  }
  const metaOf = (sel) => { const m = document.querySelector(sel); return m ? clean(m.getAttribute('content')) : ''; };
  function extract() {
    const root = findRoot();
    if (!root) return null;
    const blocks = [];
    const seen = new Set();
    const h1 = root.querySelector('h1') || document.querySelector('article h1, main h1, h1');
    const title = clean(h1 ? h1.textContent : '') || metaOf('meta[property="og:title"]') || clean(document.title);
    for (const e of root.querySelectorAll('h2, h3, h4, p, li, blockquote, pre, img')) {
      if (junkEl(e)) continue;
      if (e.tagName === 'IMG') {
        const src = e.currentSrc || e.getAttribute('src') || e.getAttribute('data-src') || '';
        const w = e.naturalWidth || Number(e.getAttribute('width')) || e.clientWidth;
        if (!/^https?:/.test(new URL(src, location.href).href) || (w && w < 200) || seen.has(src)) continue;
        seen.add(src);
        const fig = e.closest('figure'); const cap = fig && fig.querySelector('figcaption');
        blocks.push({ type: 'img', src: new URL(src, location.href).href, alt: clean(e.alt), text: clean(cap ? cap.textContent : '') });
        continue;
      }
      if ((e.tagName === 'P' || e.tagName === 'LI') && e.closest('blockquote')) continue;      // the quote carries it
      if (e.tagName === 'LI' && e.querySelector('p')) continue;
      if (e.tagName === 'BLOCKQUOTE' && e.querySelector('blockquote')) continue;
      const t = clean(e.tagName === 'PRE' ? e.innerText || e.textContent : e.textContent);
      if (!t || seen.has(t)) continue;
      const head = /^H\d$/.test(e.tagName);
      if (!head && e.tagName !== 'PRE') {
        if (t.length < 25 && !/[.!?…"”]$/.test(t)) continue;
        if (linkShare(e, t) > 0.6) continue;
      }
      if (head && t.length > 140) continue;
      seen.add(t);
      blocks.push({ type: head ? 'h' : e.tagName === 'BLOCKQUOTE' ? 'quote' : e.tagName === 'LI' ? 'li' : e.tagName === 'PRE' ? 'pre' : 'p', level: head ? Number(e.tagName[1]) : 0, text: t });
    }
    while (blocks.length && blocks[blocks.length - 1].type === 'h') blocks.pop();
    const paras = blocks.filter((b) => b.type === 'p' || b.type === 'quote' || b.type === 'li');
    const total = paras.reduce((n, b) => n + words(b.text), 0);
    return { title, by: metaOf('meta[name="author"]'), site: metaOf('meta[property="og:site_name"]') || location.hostname.replace(/^www\./, ''), blocks, paras: paras.length, words: total };
  }
  const longEnough = (a) => !!a && a.paras >= 4 && a.words >= 220;

  /* ---------- the page it draws ---------- */
  const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
.launch{position:fixed;right:14px;bottom:18px;z-index:2147483646;font:600 15px/1 system-ui,sans-serif;color:#15181D;background:#FFE14D;border:2px solid #15181D;border-radius:999px;padding:12px 18px;box-shadow:0 4px 0 #15181D;cursor:pointer}
.launch small{font-weight:500;opacity:.75;margin-left:6px}
.root{position:fixed;inset:0;z-index:2147483647;background:#F5F6F7;color:#15181D;font-family:Georgia,"Iowan Old Style","Times New Roman",serif;--size:19px}
.root[data-size="0"]{--size:17px}.root[data-size="2"]{--size:22px}
.page{position:absolute;inset:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;outline:none}
.col{max-width:680px;margin:0 auto;padding:0 0 55vh}
.band{background:#15181D;color:#F5F6F7;padding:54px 56px 26px 22px}
.band .site{font:600 12px/1 system-ui,sans-serif;color:#FFE14D}
.band h1{font-size:calc(var(--size)*1.55);line-height:1.15;font-weight:700;margin:12px 0 10px}
.band .by{font:500 13px/1.3 system-ui,sans-serif;color:#C9CDD3}
.band h1.is-current{box-shadow:inset 0 -.5em 0 rgba(255,225,77,.45)}
h2{font-size:calc(var(--size)*1.15);line-height:1.2;margin:34px 22px 6px;padding-top:14px;border-top:3px solid #15181D}
h3,h4{font-size:var(--size);line-height:1.25;margin:26px 22px 4px}
.para{position:relative;font-size:var(--size);line-height:1.62;padding:10px 56px 10px 22px;color:#6B7280;transition:color .2s}
.para.is-lit{color:#15181D;background:#fff;box-shadow:inset 4px 0 0 #FFE14D}
.para.quote{font-style:italic;padding-left:36px}.para.li{padding-left:40px}.para.li::before{content:"";position:absolute;left:24px;top:calc(10px + .62em);width:7px;height:7px;background:#FFE14D;border:1px solid #15181D}
.para.pre{font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap;color:#15181D}
.chunk{cursor:pointer;border-radius:3px;-webkit-tap-highlight-color:transparent}
.chunk.is-current{background:#FFE14D;color:#15181D;box-shadow:0 0 0 2px #FFE14D}
.chunk.is-read{color:#3A404A}
figure{margin:14px 0}figure img{display:block;width:100%;height:auto;background:#E3E6EA}figure figcaption{font:13px/1.4 system-ui,sans-serif;color:#6B7280;padding:6px 22px 0}
.end{font:14px/1.5 system-ui,sans-serif;color:#6B7280;padding:26px 22px}
.tabs{position:absolute;right:0;display:flex;flex-direction:column;gap:6px;z-index:3}
.tabs.top{top:10px}.tabs.mid{bottom:84px}
.tab{writing-mode:vertical-rl;font:600 12px/1 system-ui,sans-serif;padding:12px 7px;border:2px solid #15181D;border-right:0;border-radius:10px 0 0 10px;background:#F5F6F7;color:#15181D;cursor:pointer}
.tab.ink{background:#15181D;color:#F5F6F7}
.nav{position:absolute;right:12px;bottom:14px;display:flex;gap:8px;z-index:3}
.nb{font:600 14px/1 system-ui,sans-serif;padding:11px 16px;border-radius:999px;border:2px solid #15181D;background:#F5F6F7;color:#15181D;cursor:pointer}
.nb.cta{background:#FFE14D}
.place{position:absolute;left:12px;bottom:18px;font:600 12px/1 system-ui,sans-serif;background:#F5F6F7;border:1px solid #C9CDD3;border-radius:999px;padding:7px 10px;z-index:3}
.thread{position:absolute;left:0;top:0;width:4px;background:#FFE14D;z-index:3}
.sheet{position:absolute;inset:0;z-index:5;background:rgba(21,24,29,.45);display:flex;align-items:flex-end;justify-content:center}
.card{width:100%;max-width:680px;max-height:86%;overflow:auto;background:#15181D;color:#F5F6F7;border-radius:22px 22px 0 0;padding:24px 18px 18px;font-family:system-ui,sans-serif}
.card::before{content:"";display:block;width:44px;height:6px;border-radius:3px;background:#FFE14D;margin-bottom:14px}
.card h2{all:unset;display:block;font:italic 600 24px/1.2 Georgia,serif;margin-bottom:8px}
.card p{font-size:14px;line-height:1.45;color:#C9CDD3;margin-bottom:12px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}
.tile{text-align:left;border:1px solid #3A404A;border-radius:12px;background:#1E2229;color:#F5F6F7;padding:12px;cursor:pointer;font:italic 600 19px/1.1 Georgia,serif}
.tile small{display:block;font:500 12px/1.3 system-ui,sans-serif;color:#C9CDD3;margin-top:5px}
.tile.wide{grid-column:1/3}
.chips{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
.chip{font:600 13px/1 system-ui,sans-serif;padding:9px 12px;border-radius:999px;border:1px solid #3A404A;background:transparent;color:#F5F6F7;cursor:pointer}
.chip[aria-pressed="true"]{background:#FFE14D;color:#15181D;border-color:#FFE14D}
textarea{width:100%;height:150px;font:12px/1.45 ui-monospace,monospace;background:#1E2229;color:#F5F6F7;border:1px solid #3A404A;border-radius:10px;padding:10px;margin-bottom:10px;resize:vertical}
.acts{display:flex;flex-direction:column;gap:8px}
.btn{font:600 15px/1 system-ui,sans-serif;padding:14px;border-radius:999px;border:2px solid #F5F6F7;background:transparent;color:#F5F6F7;cursor:pointer;text-align:center;text-decoration:none;display:block}
.btn.cta{background:#FFE14D;color:#15181D;border-color:#FFE14D}
button:focus-visible,a:focus-visible,.page:focus-visible{outline:3px solid #1F4FD8;outline-offset:2px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const btn = (cls, text, run) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', run); return b; };
  const hostEl = el('div');
  hostEl.id = 'still-reading-article';
  const shadow = hostEl.attachShadow({ mode: 'open' });
  try { const sh = new CSSStyleSheet(); sh.replaceSync(CSS); shadow.adoptedStyleSheets = [sh]; } catch (e) { const st = el('style'); st.textContent = CSS; shadow.appendChild(st); }
  const launch = btn('launch', 'Read', () => open());
  launch.hidden = true;
  const root = el('div', 'root');
  root.hidden = true;
  root.dataset.size = '1';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Still Reading? article reader');
  const page = el('div', 'page');
  page.tabIndex = 0;
  const col = el('div', 'col');
  page.appendChild(col);
  const thread = el('div', 'thread');
  const place = el('div', 'place');
  place.setAttribute('role', 'status');
  const sheetEl = el('div', 'sheet');
  sheetEl.hidden = true;
  const soundTab = btn('tab', 'Sound on', () => { sound = !sound; soundTab.textContent = sound ? 'Sound on' : 'Sound off'; soundTab.setAttribute('aria-pressed', String(sound)); });
  soundTab.setAttribute('aria-pressed', 'true');
  const tabsTop = el('div', 'tabs top');
  tabsTop.append(btn('tab ink', 'Close', () => close()), btn('tab', 'Aa', () => { root.dataset.size = String((Number(root.dataset.size) + 1) % 3); scrollToCur(); }), soundTab);
  const tabsMid = el('div', 'tabs mid');
  tabsMid.append(btn('tab ink', 'Help', () => openHelp()));
  const nav = el('div', 'nav');
  const backBtn = btn('nb', 'Back', () => step(-1));
  const nextBtn = btn('nb cta', 'Next', () => step(1));
  nav.append(backBtn, nextBtn);
  root.append(page, thread, tabsTop, tabsMid, place, nav, sheetEl);
  shadow.append(launch, root);

  /* ---------- sound ---------- */
  let audio = null, sound = true, clicks = 0;
  function click(freq) {
    clicks++;
    if (!sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.06);
    } catch (e) { /* no sound on this device */ }
  }

  /* ---------- a session ---------- */
  let art = null, S = null, prevOverflow = '';
  function build(a) {
    col.textContent = '';
    const chunks = [], paras = [];
    const band = el('div', 'band');
    const h1 = el('h1', '', a.title);
    band.append(el('div', 'site', a.site), h1);
    if (a.by) band.appendChild(el('div', 'by', a.by));
    col.appendChild(band);
    for (const b of a.blocks) {
      if (b.type === 'h') { col.appendChild(el(b.level <= 2 ? 'h2' : 'h3', '', b.text)); continue; }
      if (b.type === 'img') {
        const f = el('figure'); const im = el('img'); im.src = b.src; im.alt = b.alt; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer-when-downgrade';
        f.appendChild(im); if (b.text) f.appendChild(el('figcaption', '', b.text)); col.appendChild(f); continue;
      }
      const p = el('div', 'para ' + b.type);
      const pi = paras.length; const mine = [];
      if (b.type === 'pre') {
        const m = C.measure(b.text); const sp = el('span', 'chunk', b.text);
        chunks.push({ i: chunks.length, para: pi, text: b.text, words: m.words, load: Math.max(m.load, 1), kind: 'block', el: sp }); mine.push(chunks.length - 1); p.appendChild(sp);
      } else {
        for (const c of C.parse(b.text.replace(/^[#>|`\-*\d.\s]+(?=\S)/, (m) => (/^[#>|`\-*]/.test(m) ? '' : m))).chunks) {
          const sp = el('span', 'chunk', c.text);
          chunks.push({ i: chunks.length, para: pi, text: c.text, words: c.words, load: c.load, kind: 'text', el: sp }); mine.push(chunks.length - 1);
          p.append(sp, document.createTextNode(' '));
        }
      }
      if (!mine.length) continue;
      paras.push({ el: p, chunks: mine, text: b.text });
      col.appendChild(p);
    }
    const end = el('p', 'end', 'End of the article. Laid out by Still Reading? from the page you opened; check the original if something looks missing.');
    col.appendChild(end);
    chunks.forEach((c) => c.el.addEventListener('click', () => jump(c.i)));
    return { a, h1, chunks, paras, tracker: new C.Tracker(chunks), cur: -1, t0: now(), began: now(), asked: 0, lastAsk: -99, timed: new Set(), away: false, done: false };
  }
  function paint() {
    S.h1.classList.toggle('is-current', S.cur < 0);
    S.chunks.forEach((c) => { c.el.classList.toggle('is-current', c.i === S.cur); c.el.classList.toggle('is-read', c.i < S.cur); });
    const pi = S.cur < 0 ? -1 : S.chunks[S.cur].para;
    S.paras.forEach((p, i) => p.el.classList.toggle('is-lit', i === pi));
    place.textContent = S.cur < 0 ? 'Title · ' + S.chunks.length + ' sentences' : (S.cur + 1) + ' of ' + S.chunks.length;
    thread.style.height = (S.cur < 0 ? 0 : ((S.cur + 1) / S.chunks.length) * 100) + '%';
    backBtn.disabled = S.cur < 0;
    nextBtn.textContent = S.cur >= S.chunks.length - 1 ? 'Finish' : 'Next';
  }
  function scrollToCur() {
    if (!S) return;
    if (S.cur < 0) { page.scrollTop = 0; return; }
    const r = S.chunks[S.cur].el.getBoundingClientRect(), pr = page.getBoundingClientRect();
    const top = page.scrollTop + (r.top - pr.top) - page.clientHeight * 0.28;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (page.scrollTo && !calm) page.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); else page.scrollTop = Math.max(0, top);
  }
  function setCur(i) { S.cur = i; S.t0 = now(); S.away = false; paint(); scrollToCur(); }
  function record(kind) {
    const i = S.cur;
    if (i < 0 || S.timed.has(i)) return;
    S.timed.add(i);
    const c = S.chunks[i];
    S.tracker.record(i, (now() - S.t0) / 1000, kind || (S.away ? 'away' : c.kind === 'block' ? 'aside' : 'read'));
  }
  function step(d) {
    if (!S || !sheetEl.hidden) return;
    if (d > 0) {
      const first = !S.timed.has(S.cur);
      record();
      if (S.cur >= S.chunks.length - 1) { click(520); return finish(); }
      click(880);
      setCur(S.cur + 1);
      if (first && S.tracker.ready && S.tracker.flagNow() && S.cur - S.lastAsk > 8) ask();
    } else if (S.cur >= 0) { click(660); setCur(S.cur - 1); }
  }
  function jump(i) {
    if (!S || !sheetEl.hidden || i === S.cur) return;
    if (i > S.cur) { record(); for (let k = S.cur + 1; k < i; k++) if (!S.timed.has(k)) { S.timed.add(k); S.tracker.record(k, 0, 'skip'); } }
    click(760); setCur(i);
  }

  /* ---------- sheets ---------- */
  function openSheet(title, body, parts) {
    const card = el('div', 'card');
    card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', title);
    card.appendChild(el('h2', '', title));
    if (body) card.appendChild(el('p', '', body));
    for (const p of parts) card.appendChild(p);
    sheetEl.textContent = ''; sheetEl.appendChild(card); sheetEl.hidden = false;
    const f = card.querySelector('button, a'); if (f) f.focus({ preventScroll: true });
  }
  function closeSheet() { sheetEl.hidden = true; sheetEl.textContent = ''; if (S) S.t0 = now(); page.focus({ preventScroll: true }); }
  const acts = (...b) => { const d = el('div', 'acts'); d.append(...b); return d; };
  function ask() {
    S.asked++; S.lastAsk = S.cur;
    const resume = S.cur;
    openSheet('Just now, where was your mind?', '', [acts(
      (() => { const b = btn('btn cta', 'On the text', () => closeSheet()); b.id = 'ans-on'; return b; })(),
      (() => { const b = btn('btn', 'Somewhere else', () => {
        const t = S.tracker.rewindTarget(resume - 1); const target = t === null ? Math.max(0, resume - 3) : t;
        openSheet('Go back to where you lost it?', 'Your pace stopped following the text about ' + (resume - target) + ' sentences ago.', [acts(
          (() => { const x = btn('btn cta', 'Take me back', () => { closeSheet(); setCur(target); }); x.id = 'rw-back'; return x; })(),
          (() => { const x = btn('btn', 'Keep going', () => closeSheet()); x.id = 'rw-stay'; return x; })())]);
      }); b.id = 'ans-off'; return b; })())]);
  }
  const ASK = {
    simpler: ['Simpler', 'Say it more simply', 'Say the passage below more simply, for a reader who is not a specialist. Keep every fact, number and name. About the same length or shorter. Plain text only.'],
    explain: ['Explain', 'What is it saying, and why', 'Explain the passage below: what it is saying and why it matters, in a short paragraph. Keep to what the passage says. Plain text only.'],
    rewrite: ['Rewrite', 'Clearer, same level', 'Rewrite the passage below so that it reads clearly. Keep every fact, number and name. Put the main point first and untangle long sentences. Plain text only.'],
    draw: ['Draw', 'A diagram, table or chart', 'Draw the passage below as one small figure that makes it easier to understand: a diagram, a table or a chart, whichever fits best. Make it as an artifact. Use only what the passage says.'],
    shorter: ['Shorten the article', 'The whole thing, in brief', 'Shorten the article below to about a quarter of its length. Keep the main claims, the numbers and who said what. Plain paragraphs, no lists.'],
  };
  const MAXQ = 6000;
  function promptFor(kind, scope) {
    let text;
    if (kind === 'shorter') text = S.paras.map((p) => p.text).join('\n\n');
    else if (S.cur < 0) text = S.a.title;
    else text = scope === 'sentence' ? S.chunks[S.cur].text : S.paras[S.chunks[S.cur].para].text;
    const head = ASK[kind][2] + '\n\nFrom: ' + S.a.title + ' (' + S.a.site + ')\n\n';
    const room = MAXQ - head.length;
    return { prompt: head + (text.length > room ? text.slice(0, room) : text), cut: text.length > room };
  }
  function openHelp() {
    if (!S) return;
    const tiles = el('div', 'tiles');
    for (const k of Object.keys(ASK)) {
      const t = btn('tile' + (k === 'shorter' ? ' wide' : ''), ASK[k][0], () => openAsk(k, 'paragraph'));
      t.id = 'help-' + k; t.appendChild(el('small', '', ASK[k][1])); tiles.appendChild(t);
    }
    openSheet('What would help here?', 'Claude opens in a new tab with the passage already typed in. You read the answer there, signed in as you.', [tiles, acts(btn('btn', 'Back to the text', closeSheet))]);
  }
  function openAsk(kind, scope) {
    const q = promptFor(kind, scope);
    const parts = [];
    if (kind !== 'shorter') {
      const chips = el('div', 'chips');
      for (const s of ['paragraph', 'sentence']) { const c = btn('chip', s === 'paragraph' ? 'The paragraph' : 'This sentence', () => openAsk(kind, s)); c.setAttribute('aria-pressed', String(s === scope)); c.dataset.scope = s; chips.appendChild(c); }
      parts.push(chips);
    }
    const ta = el('textarea'); ta.id = 'ask-prompt'; ta.value = q.prompt; ta.spellcheck = false; ta.setAttribute('aria-label', 'What will be sent to Claude');
    const go = el('a', 'btn cta', 'Open in Claude'); go.id = 'ask-send'; go.target = '_blank'; go.rel = 'noopener';
    const link = () => { go.href = 'https://claude.ai/new?q=' + encodeURIComponent(ta.value.slice(0, MAXQ)); };
    link(); ta.addEventListener('input', link);
    go.addEventListener('click', () => { S.sent = (S.sent || 0) + 1; });
    parts.push(ta, acts(go, btn('btn', 'Back to the text', closeSheet)));
    openSheet(ASK[kind][0] + (kind === 'shorter' ? '' : ': ' + (scope === 'sentence' ? 'this sentence' : 'this paragraph')),
      'This is what goes to Claude. You can change it first.' + (q.cut ? ' Only the first part fits in a link, so the text is cut short.' : ''), parts);
  }
  function finish() {
    S.done = true;
    const s = S.tracker.summary ? S.tracker.summary() : null;
    const st = s && s.state ? s.state : [];
    const on = st.filter((x) => x === 'on').length, off = st.filter((x) => x === 'off').length;
    const secs = Math.round((now() - S.began) / 1000);
    const line = on + off ? 'Your pace followed the text for ' + on + ' of ' + (on + off) + ' timed sentences.' : 'Too few sentences were timed to say how the read went.';
    openSheet('You reached the end.', line + ' ' + S.chunks.length + ' sentences in ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + '. The page asked ' + S.asked + (S.asked === 1 ? ' time.' : ' times.') + ' This is a guess from timing alone.',
      [acts(btn('btn cta', 'Back to the article page', () => close()), btn('btn', 'Stay in the reader', closeSheet))]);
  }

  /* ---------- opening and closing ---------- */
  function open() {
    art = extract();
    if (!longEnough(art)) return false;
    S = build(art);
    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    root.hidden = false; launch.hidden = true;
    paint(); page.scrollTop = 0; page.focus({ preventScroll: true });
    return true;
  }
  function close() {
    if (root.hidden) return;
    root.hidden = true; sheetEl.hidden = true; S = null;
    document.documentElement.style.overflow = prevOverflow;
    offer();
  }
  root.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'TEXTAREA') { if (e.key === 'Escape') closeSheet(); return; }
    if (e.key === 'Escape') { if (!sheetEl.hidden) closeSheet(); else close(); e.preventDefault(); }
    else if (!sheetEl.hidden) return;
    else if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'j') { step(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'k') { step(-1); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => { if (S && document.hidden) S.away = true; });
  let lastUrl = '';
  function offer() {
    if (!root.hidden) return;
    const a = extract();
    const ok = longEnough(a);
    launch.hidden = !ok;
    if (ok) { launch.textContent = 'Read'; launch.appendChild(el('small', '', Math.max(1, Math.round(a.words / 230)) + ' min')); }
  }
  function mount() {
    if (!hostEl.isConnected) (document.body || document.documentElement).appendChild(hostEl);
    if (location.href !== lastUrl) { lastUrl = location.href; offer(); }
  }
  mount();
  setTimeout(offer, 1500);                              // pages that fill in their text a moment after loading
  setInterval(mount, 1000);                             // sites that change the address without loading a new page
  window.__srArticle = {
    shadow, open, close, offer, extract,
    step, jump,
    state: () => (S ? { open: !root.hidden, cur: S.cur, n: S.chunks.length, paras: S.paras.length, asked: S.asked, sheet: !sheetEl.hidden, done: S.done, clicks, sound, sent: S.sent || 0, title: S.a.title } : { open: false, offered: !launch.hidden, clicks }),
  };
})();
