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
