/* Still Reading? — core logic. No DOM. Runs in the page and under Node tests. */
const SRCore = (function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Text: paragraphs -> sentences -> reading steps with a "load"
   * ------------------------------------------------------------------ */

  const ABBR = new Set([
    'mr',
    'mrs',
    'ms',
    'dr',
    'prof',
    'sr',
    'jr',
    'st',
    'vs',
    'etc',
    'e.g',
    'i.e',
    'cf',
    'no',
    'fig',
    'al',
    'approx',
    'ca',
    'inc',
    'ltd',
    'co',
    'u.s',
    'u.k',
    'jan',
    'feb',
    'mar',
    'apr',
    'jun',
    'jul',
    'aug',
    'sep',
    'sept',
    'oct',
    'nov',
    'dec',
    'bzw',
    'z.b',
    'd.h',
    'u.a',
    'usw',
    'nr',
    'vgl',
    'pp',
    'vol',
    'ed',
    'eds',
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
        while (i < lines.length && !lines[i].trim().startsWith(fence[1])) {
          body.push(lines[i]);
          i++;
        }
        i++;
        if (body.join('').trim()) blocks.push({ type: 'code', text: body.join('\n') });
        continue;
      }
      if (!line) {
        flush();
        i++;
        continue;
      }
      let m;
      if ((m = line.match(RE_HEAD))) {
        flush();
        blocks.push({ type: 'h', level: m[1].length, text: m[2] });
        i++;
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
        flush();
        i++;
        continue;
      }
      if (
        /^\|.*\|$/.test(line) &&
        i + 1 < lines.length &&
        /^\|?[\s:|-]+\|?$/.test(tidy(lines[i + 1])) &&
        lines[i + 1].includes('-')
      ) {
        flush();
        const rows = [];
        while (i < lines.length && tidy(lines[i]).startsWith('|')) {
          rows.push(tidy(lines[i]));
          i++;
        }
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
    // Plain text has no heading marks. A short line standing alone, with no full stop, just before a real paragraph, is one.
    for (let k = 0; k + 1 < blocks.length; k++) {
      const b = blocks[k];
      const nx = blocks[k + 1];
      if (b.type !== 'p' || nx.type !== 'p' || nx.text.length < 120) continue;
      const words = b.text.split(/\s+/).length;
      if (
        b.text.length <= 64 &&
        words >= 1 &&
        words <= 9 &&
        /^[\p{Lu}\d]/u.test(b.text) &&
        !/[.!?,;:…]["'”’)]*$/.test(b.text) &&
        !/[.!?]\s/.test(b.text)
      )
        blocks[k] = { type: 'h', level: 2, text: b.text };
    }
    return blocks;
  }

  function splitParagraphs(text) {
    return parseBlocks(text)
      .filter((b) => b.type === 'p' || b.type === 'li')
      .map((b) => b.text);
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
        if (/\d$/.test(before) && /^\s+\d/.test(par.slice(m.index + 1)) && before.length - before.lastIndexOf(' ') <= 3)
          continue; // "3. 5"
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

  /** A sentence over maxWords, cut where a clause ends. With `fine`, for short steps of a few words: it also cuts at
   *  any comma, then before a joining word ("that", "of", "with"), then at the middle, so that every piece fits. */
  const JOINING =
    /\s+(?=(?:and|or|but|nor|so|yet|that|which|who|whom|whose|when|where|while|because|although|though|if|unless|until|since|as|than|to|of|in|on|at|for|with|by|from|into|onto|about|after|before|between|through|during|without|und|oder|aber|dass|weil|wenn|mit|von|zu|auf|aus|bei|nach)\s)/gi;
  function splitFine(sentence, maxWords) {
    if (wordCount(sentence) <= maxWords) return [sentence];
    const mid = sentence.length / 2;
    const least = Math.min(3, Math.floor(maxWords / 2));
    for (const re of [
      /[;:—–]\s+/g,
      /,\s+(?=(?:and|but|or|which|because|while|although|so|und|aber|oder|weil|dass)\b)/gi,
      /,\s+/g,
      JOINING,
      /\s+/g,
    ]) {
      const cuts = [];
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(sentence)) !== null) {
        cuts.push(m.index + m[0].length);
        if (m[0].length === 0) re.lastIndex++;
      }
      cuts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      for (const cut of cuts) {
        const a = sentence.slice(0, cut).trim(),
          b = sentence.slice(cut).trim();
        if (wordCount(a) >= least && wordCount(b) >= least)
          return [...splitFine(a, maxWords), ...splitFine(b, maxWords)];
      }
    }
    return [sentence];
  }
  function splitLong(sentence, maxWords, fine) {
    if (fine) return splitFine(sentence, maxWords);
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

  /**
   * A paragraph as reading steps. Each step is { t, sid, k, n }: its text, which sentence of the paragraph it came from,
   * and that it is part k of n of that sentence (n > 1 only when a long sentence was cut at a clause).
   */
  function chunkParagraph(par, o) {
    const pieces = [];
    splitSentences(par).forEach((sentence, sid) => {
      const cut = splitLong(sentence, o.maxWords, o.fine);
      cut.forEach((t, k) => pieces.push({ t, sid, k, n: cut.length }));
    });
    const isShort = (p) => wordCount(p.t) < o.minWords;
    const fits = (a, b) => wordCount(a.t) + wordCount(b.t) <= o.maxWords;
    // A very short sentence joins a neighbour, so every step carries a usable amount of reading. It counts as part of that neighbour.
    const steps = [];
    for (const p of pieces) {
      const prev = steps[steps.length - 1];
      if (prev && isShort(prev) && fits(prev, p))
        steps[steps.length - 1] = { t: prev.t + ' ' + p.t, sid: p.sid, k: p.k, n: p.n };
      else steps.push(p);
    }
    if (steps.length > 1) {
      const last = steps[steps.length - 1],
        before = steps[steps.length - 2];
      if (isShort(last) && fits(before, last))
        steps.splice(steps.length - 2, 2, { t: before.t + ' ' + last.t, sid: before.sid, k: before.k, n: before.n });
    }
    return steps;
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
        chunks.push({
          i: chunks.length,
          para: bi,
          text: b.text,
          words: m.words,
          load: Math.max(m.load, 1),
          kind: 'block',
        });
        b.chunks.push(chunks.length - 1);
        return;
      }
      for (const step of chunkParagraph(stripLinks(b.text), o)) {
        const t = step.t;
        const m = measure(t);
        if (!m.words) continue;
        chunks.push({
          i: chunks.length,
          para: bi,
          text: t,
          words: m.words,
          load: m.load,
          kind: 'text',
          sent: bi + '.' + step.sid,
          part: step.k,
          parts: step.n,
        });
        b.chunks.push(chunks.length - 1);
      }
    });
    return { blocks: blocks.filter((b) => b.type === 'h' || b.chunks.length), chunks };
  }
  function segment(text, opts) {
    return parse(text, opts).chunks;
  }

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
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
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
    return (
      String(text || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
        .replace(/-+$/, '') || 'reading'
    );
  }
  const notesFilename = (title, ms) => 'notes-' + dayStamp(ms) + '-' + slug(title) + '.md';
  function noteLines(n) {
    const out = ['- ' + (n.note || n.src)];
    if (n.note) out.push('  > ' + n.src);
    return out;
  }
  function notesMarkdown(title, ms, notes) {
    const lines = [
      '# Notes: ' + (title || 'Reading'),
      '',
      dayStamp(ms) + ', ' + notes.length + (notes.length === 1 ? ' note' : ' notes'),
      '',
    ];
    for (const n of notes) lines.push(...noteLines(n));
    return lines.join('\n') + '\n';
  }
  function allNotesMarkdown(notes) {
    const groups = [];
    const by = new Map();
    for (const n of notes) {
      const k = String(n.id).replace(/-\d+$/, '');
      if (!by.has(k)) {
        by.set(k, { title: n.title, t: n.t, items: [] });
        groups.push(by.get(k));
      }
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
    if (fades.length >= 3)
      lines.push(
        `When your pace broke away from a text, it first did so about ${Math.round(100 * median(fades))}% of the way in (from ${fades.length} texts).`,
      );
    const nc = total('notes');
    const oc = total('oc');
    if (nc >= 5 && oc >= 5)
      lines.push(
        `The sentences you mark average ${Math.round(total('nw') / nc)} words. The ones you pass over average ${Math.round(total('ow') / oc)}.`,
      );
    else if (nc) lines.push(`${nc} ${nc === 1 ? 'sentence' : 'sentences'} marked so far.`);
    const re = total('rephrased');
    if (re) lines.push(`You asked for simpler wording ${re} ${re === 1 ? 'time' : 'times'}.`);
    if (quiz && quiz.onTotal)
      lines.push(
        `Memory checks: ${quiz.onRight} of ${quiz.onTotal} right on sentences you followed${quiz.offTotal ? `, ${quiz.offRight} of ${quiz.offTotal} on flagged ones` : ''}.`,
      );
    return lines;
  }

  /* ------------------------------------------------------------------ *
   * Memory check: which sentences to ask about
   * ------------------------------------------------------------------ */

  // Up to three: one from each off-rhythm stretch (at most two), the rest from followed sentences spread over the text.
  /* ------------------------------------------------------------------ *
   * A research paper from the text of a PDF.
   * pages: [{ w, h, items: [{ s, x, y, h, w, eol }] }] in the order the PDF stores its text
   * (x, y in points from the bottom left; h is the type size). Everything here is a rule of thumb
   * about how papers are laid out. It reports what it left out, so the reader can be told.
   * ------------------------------------------------------------------ */
  const PAPER_HEADS =
    /^(abstract|summary|introduction|related work|background|preliminaries|methods?|methodology|materials and methods|experiments?|experimental setup|evaluation|results|results and discussion|discussion|general discussion|limitations|conclusions?|future work|acknowledge?ments?|references|bibliography|works cited|literature cited|appendix(?: [a-z])?|supplementary material)$/i;
  const PAPER_REFS =
    /^(?:(?:\d{1,2}|[ivx]{1,4})\.?\s+)?(references|bibliography|works cited|literature cited|references and notes)$/i;
  const NUMBERED_HEAD = /^(\d{1,2}(?:\.\d{1,2}){0,2})\.?\s+(\p{Lu}[^.!?]{1,78})$/u;
  const CAPTION = /^(fig(?:ure)?\.?|table|tab\.|algorithm|listing)\s*\d+\s*[.:|]/i;
  const SENT_END = /[.!?:]["'”’)\]]*$/;

  // "(Smith et al., 2011; Mills and D'Mello, 2015)": every part names someone and ends in a year.
  function isCitation(inner) {
    return inner
      .split(';')
      .every((part) =>
        /^(?:(?:see|see also|e\.g\.,?|cf\.|also)\s+)*\p{Lu}[\p{L}'’.\- ]*(?:,| and| &| et al\.?)?[\p{L}'’.\-,& ]*[ ,](?:19|20)\d{2}[a-z]?(?:,\s*pp?\.\s*[\d–-]+)?$/u.test(
          part.trim(),
        ),
      );
  }
  function stripCitations(text) {
    let n = 0;
    let out = text.replace(/\s*\[(?:\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)\]/g, () => {
      n++;
      return '';
    });
    out = out.replace(/\s*\(([^()]{4,200})\)/g, (m, inner) => {
      if (isCitation(inner)) {
        n++;
        return '';
      }
      return m;
    });
    return {
      text: out
        .replace(/\s+([.,;:!?])/g, '$1')
        .replace(/[,;](?=[,;.:!?])/g, '')
        .replace(/ {2,}/g, ' '),
      n,
    };
  }

  function paperFromPages(pages, opts) {
    const o = Object.assign({ citations: true }, opts);
    // 1. lines
    const lines = [];
    let marks = 0;
    pages.forEach((pg, pi) => {
      let cur = null;
      const flush = () => {
        if (cur) {
          cur.text = cur.text.replace(/\s+/g, ' ').trim();
          if (cur.text) lines.push(cur);
        }
        cur = null;
      };
      for (const it of pg.items || []) {
        const str = String(it.s || '')
          .normalize('NFKC')
          .replace(/­/g, '');
        if (cur && Math.abs(it.y - cur.y) > Math.max(2.5, cur.size * 0.5)) flush();
        // a raised mark after a word: a footnote sign or a numbered citation
        if (
          cur &&
          str.trim() &&
          (it.h || 0) < cur.size * 0.82 &&
          it.y > cur.y + cur.size * 0.2 &&
          /^[\d∗*†‡§¶,\s–-]+$/.test(str)
        ) {
          marks++;
          if (it.eol) flush();
          continue;
        }
        if (str.trim()) {
          if (!cur)
            cur = { page: pi, text: '', size: it.h || 10, y: it.y, x: it.x, end: it.x, rel: pg.h ? it.y / pg.h : 0.5 };
          if (cur.text && !/\s$/.test(cur.text) && it.x - cur.end > cur.size * 0.18) cur.text += ' ';
          cur.text += str;
          cur.end = it.x + (it.w || 0);
        } else if (cur && str && !/\s$/.test(cur.text)) cur.text += ' ';
        if (it.eol) flush();
      }
      flush();
    });
    const stats = { pages: pages.length, refs: false, dropped: 0, notes: 0, cites: marks, chars: 0 };
    if (!lines.length) return { title: '', sections: [], stats };
    stats.chars = lines.reduce((a, l) => a + l.text.length, 0);

    // 2. the size of body type, and the usual width of a full line
    const bySize = new Map();
    for (const l of lines) {
      const k = Math.round(l.size * 2) / 2;
      bySize.set(k, (bySize.get(k) || 0) + l.text.length);
    }
    const body = Array.from(bySize.entries()).sort((a, b) => b[1] - a[1])[0][0];
    const fullWidth =
      median(lines.filter((l) => Math.abs(l.size - body) < 0.6 && l.text.length > 30).map((l) => l.end - l.x)) || 200;

    // 3. running heads, feet and page numbers: the same thing near an edge on several pages, or a bare number
    const edge = (l) => l.rel > 0.86 || l.rel < 0.13;
    const edgeKey = (l) => l.text.replace(/\d+/g, '#').toLowerCase();
    const seen = new Map();
    for (const l of lines)
      if (edge(l)) {
        const k = edgeKey(l);
        if (!seen.has(k)) seen.set(k, new Set());
        seen.get(k).add(l.page);
      }
    const pageNo = (l) => (l.rel > 0.85 || l.rel < 0.2) && /^(page\s+)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i.test(l.text);
    const repeated = (l) =>
      pageNo(l) || (edge(l) && seen.get(edgeKey(l)).size >= Math.min(3, Math.max(2, pages.length)));

    // 4. the title: the largest type on the first page
    const first = lines.filter((l) => l.page === 0 && !repeated(l));
    const maxSize = first.reduce((a, l) => Math.max(a, l.size), 0);
    const titleLines = maxSize >= body * 1.25 ? first.filter((l) => l.size >= maxSize - 0.6).slice(0, 4) : [];
    const title = titleLines.map((l) => l.text).join(' ');
    const titleSet = new Set(titleLines);

    const headingOf = (l) => {
      const t = l.text;
      const words = t.split(' ').length;
      if (CAPTION.test(t)) return null;
      const bare = t.replace(/^(?:\d{1,2}(?:\.\d{1,2}){0,2}|[IVX]{1,4})\.?\s+/, '');
      if (PAPER_HEADS.test(bare) && words <= 6) return { title: bare, level: /^\d{1,2}\.\d/.test(t) ? 2 : 1 };
      const m = NUMBERED_HEAD.exec(t);
      if (m && words <= 12 && (l.size >= body * 1.05 || l.end - l.x < fullWidth * 0.8))
        return { title: m[2].trim(), level: m[1].includes('.') ? 2 : 1 };
      if (l.size >= body * 1.12 && words <= 12 && t.length <= 90 && !SENT_END.test(t.replace(/:$/, '.')) === false)
        return null;
      if (l.size >= body * 1.12 && words <= 12 && t.length <= 90 && /\p{L}{3}/u.test(t))
        return { title: t, level: l.size >= body * 1.3 ? 1 : 2 };
      return null;
    };
    const mathy = (t) => {
      const solid = t.replace(/\s/g, '');
      const letters = (solid.match(/\p{L}/gu) || []).length;
      const toks = t.split(' ');
      const nums = toks.filter((k) => /^[-+−(]?[\d.,%±]+\)?$/.test(k)).length;
      const symbols = /[=<>±×÷∑∏∫≤≥≈≠∈→∂√^{}|\\]/.test(t);
      const word = /\p{L}{4}/u.test(t);
      return (
        (solid.length < 70 && letters / solid.length < 0.55 && (symbols || !word)) ||
        (toks.length >= 3 && nums / toks.length >= 0.5)
      );
    };

    // 5. walk the lines: sections, paragraphs, and what is left out
    const sections = [];
    let parent = '';
    let sec = { title: '', level: 1, paras: [] };
    let para = null; // { text, last }
    let cap = null; // a caption being collected: { text, last, size }
    let held = []; // captions that fell in the middle of a paragraph: they go after it
    let started = false; // false until the first heading: before it sit authors and addresses
    const endCap = () => {
      if (cap) {
        if (para) held.push(cap.text);
        else sec.paras.push(cap.text);
      }
      cap = null;
    };
    const endPara = () => {
      endCap();
      if (para && para.text.trim()) sec.paras.push(para.text.trim());
      para = null;
      for (const c of held) sec.paras.push(c);
      held = [];
    };
    const endSec = () => {
      endPara();
      if (sec.paras.length) sections.push(sec);
    };
    const join = (acc, l) => {
      if (/\p{Ll}-$/u.test(acc.text) && /^\p{Ll}/u.test(l.text))
        acc.text = acc.text.slice(0, -1) + l.text; // a word broken across lines
      else acc.text += ' ' + l.text;
      acc.last = l;
    };
    const frontMatter = lines.some((l) => l.page <= 1 && !titleSet.has(l) && headingOf(l));
    const live = lines.filter((l) => !repeated(l) && !titleSet.has(l));
    for (let i = 0; i < live.length; i++) {
      const l = live[i];
      const inline = /^abstract\s*[.:—–-]+\s*(\S.*)$/i.exec(l.text);
      if (inline && l.page === 0) {
        endSec();
        started = true;
        parent = '';
        sec = { title: 'Abstract', level: 1, paras: [] };
        para = { text: inline[1], last: l };
        continue;
      }
      const h = headingOf(l);
      if (h) {
        if (PAPER_REFS.test(l.text) || /^(references|bibliography|works cited|literature cited)$/i.test(h.title)) {
          stats.refs = true;
          break;
        }
        endSec();
        started = true;
        if (h.level === 1) parent = h.title;
        sec = {
          title: h.level === 2 && parent ? parent + ': ' + h.title : h.title,
          name: h.title,
          parent: h.level === 2 ? parent : '',
          level: h.level,
          paras: [],
        };
        continue;
      }
      if (!started && frontMatter) continue; // authors, addresses, dates
      if (CAPTION.test(l.text)) {
        endCap();
        cap = { text: l.text, last: l, size: l.size };
        continue;
      }
      if (cap) {
        const below =
          l.page === cap.last.page &&
          cap.last.y - l.y > 0 &&
          cap.last.y - l.y < l.size * 1.7 &&
          Math.abs(l.size - cap.size) < 0.4;
        if (below && (!SENT_END.test(cap.text) || Math.abs(l.x - cap.last.x) < l.size * 0.6)) {
          join(cap, l);
          continue;
        }
        endCap();
      }
      if (l.size <= body * 0.84) {
        stats.notes++;
        continue;
      } // footnotes and other small print
      const open = para && !SENT_END.test(para.text);
      if (mathy(l.text)) {
        stats.dropped++;
        if (open && !/\[equation\]$/.test(para.text)) para.text += ' [equation]';
        continue;
      } // an equation, or a row of a table
      const next = live[i + 1];
      if (!open && next && mathy(next.text) && !SENT_END.test(l.text) && l.text.split(' ').length <= 8) {
        stats.dropped++;
        continue;
      } // the header row of a table
      // does this line start a new paragraph?
      let fresh = !para;
      if (para) {
        const p = para.last;
        const ended = SENT_END.test(para.text);
        const short = p.end - p.x < fullWidth * 0.86;
        const indent = l.x - p.x;
        const sameCol = l.page === p.page && Math.abs(indent) < fullWidth * 0.5 && l.y < p.y;
        if (ended && short) fresh = true;
        else if (ended && sameCol && indent > l.size * 0.5 && indent < l.size * 4) fresh = true;
        else if (ended && sameCol && p.y - l.y > l.size * 2.1) fresh = true;
      }
      if (fresh) {
        endPara();
        para = { text: l.text, last: l };
      } else join(para, l);
    }
    endSec();

    // 6. tidy: citation marks out, empty sections out
    const out = [];
    for (const sc of sections) {
      const paras = sc.paras
        .map((t) => {
          if (!o.citations) return t;
          const r = stripCitations(t);
          stats.cites += r.n;
          return r.text;
        })
        .filter((t) => t.length > 1);
      if (paras.length)
        out.push({
          title: sc.title || (out.length ? '' : 'Opening'),
          name: sc.name || sc.title || '',
          parent: sc.parent || '',
          level: sc.level,
          text: paras.join('\n\n'),
        });
    }
    return { title, sections: out, stats };
  }
  // The sections of a paper as one text the reader can open, with their headings.
  // Sections under a shared heading keep it: "## Methods" once, then "### Participants", "### Model".
  function paperText(sections) {
    let open = '';
    return sections
      .map((sc) => {
        let head = '';
        if (sc.level === 2 && sc.parent) {
          if (sc.parent !== open) head += '## ' + sc.parent + '\n\n';
          head += '### ' + (sc.name || sc.title) + '\n\n';
          open = sc.parent;
        } else {
          if (sc.title) head = '## ' + sc.title + '\n\n';
          open = sc.level === 1 ? sc.title : open;
        }
        return head + sc.text;
      })
      .join('\n\n');
  }

  // A figure arrives from Claude as JSON. Only a known shape with enough in it is drawn; anything else is refused.
  function parseFigure(raw) {
    if (typeof raw !== 'string') return null;
    const a = raw.indexOf('{');
    const b = raw.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    let o;
    try {
      o = JSON.parse(raw.slice(a, b + 1));
    } catch (e) {
      return null;
    }
    if (!o || typeof o !== 'object') return null;
    const str = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
    const title = str(o.title, 80);
    if (o.kind === 'none') return { kind: 'none', why: str(o.why, 200) };
    if (o.kind === 'flow' || o.kind === 'parts') {
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((x) =>
          typeof x === 'string'
            ? { label: str(x, 60), note: '' }
            : x && typeof x === 'object'
              ? { label: str(x.label, 60), note: str(x.note, 110) }
              : null,
        )
        .filter((x) => x && x.label)
        .slice(0, 6);
      if (items.length < 2) return null;
      if (o.kind === 'flow') return { kind: 'flow', title, items };
      const whole = str(o.whole, 60) || title;
      return whole ? { kind: 'parts', title, whole, items } : null;
    }
    if (o.kind === 'diagram') {
      // Mermaid text. Only known kinds of diagram, and nothing that styles, links or scripts.
      const code = String(typeof o.code === 'string' ? o.code : '')
        .replace(/\r/g, '')
        .split('\n')
        .filter((ln) => !/^\s*%%/.test(ln) && !/^\s*(click|href|link|style|classDef|linkStyle)\b/i.test(ln))
        .join('\n')
        .trim()
        .slice(0, 4000);
      const head =
        /^(sequenceDiagram|classDiagram|flowchart\s+(TD|TB|BT|LR|RL)|graph\s+(TD|TB|BT|LR|RL)|stateDiagram(-v2)?|erDiagram|mindmap|timeline|journey|gantt|pie|quadrantChart|xychart-beta|gitGraph|requirementDiagram|C4(Context|Container|Component)|sankey-beta|architecture-beta|block-beta|kanban|radar-beta|treemap-beta)(?![\w-])/.exec(
          code,
        );
      if (
        !head ||
        code.split('\n').length < 2 ||
        /<\s*(script|img|iframe|a\b|svg|foreignObject)|javascript:|\bon(click|load|error|mouse\w+|focus)\s*=/i.test(
          code,
        )
      )
        return null;
      return { kind: 'diagram', title, code, type: head[1].split(/\s|-/)[0] };
    }
    if (o.kind === 'table') {
      const columns = (Array.isArray(o.columns) ? o.columns : [])
        .map((c) => str(String(c), 40))
        .filter(Boolean)
        .slice(0, 5);
      const rows = (Array.isArray(o.rows) ? o.rows : [])
        .filter((r) => Array.isArray(r))
        .map((r) => columns.map((_, k) => str(r[k] === undefined || r[k] === null ? '' : String(r[k]), 90)))
        .filter((r) => r.some(Boolean))
        .slice(0, 8);
      return columns.length >= 2 && rows.length >= 1 ? { kind: 'table', title, columns, rows } : null;
    }
    if (o.kind === 'bars') {
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((x) =>
          x && typeof x === 'object'
            ? { label: str(x.label, 40), value: typeof x.value === 'number' ? x.value : Number.NaN }
            : null,
        )
        .filter((x) => x && x.label && Number.isFinite(x.value) && x.value >= 0)
        .slice(0, 8);
      return items.length >= 2 && items.some((x) => x.value > 0)
        ? { kind: 'bars', title, unit: str(o.unit, 16), items }
        : null;
    }
    if (o.kind === 'compare') {
      const sides = (Array.isArray(o.sides) ? o.sides : [])
        .map((x) =>
          x && typeof x === 'object'
            ? {
                title: str(x.title, 40),
                points: (Array.isArray(x.points) ? x.points : [])
                  .map((p) => str(p, 90))
                  .filter(Boolean)
                  .slice(0, 4),
              }
            : null,
        )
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
    for (const i of pool.slice().sort(dense)) {
      if (pick.length >= 3) break;
      if (!pick.includes(i)) pick.push(i);
    }
    return pick.sort((a, b) => a - b);
  }

  return {
    splitParagraphs,
    splitSentences,
    splitLong,
    tokenize,
    measure,
    segment,
    parse,
    parseBlocks,
    parseFigure,
    paperFromPages,
    paperText,
    stripCitations,
    median,
    mulberry32,
    hashString,
    Tracker,
    DEFAULTS,
    simulateTimes,
    expectedSeconds,
    wordBudget,
    fmtClock,
    dayStamp,
    slug,
    notesFilename,
    notesMarkdown,
    allNotesMarkdown,
    measuredProfile,
    pickQuizTargets,
  };
})();

// Each part of the API by name, and the whole of it as one object for callers that write C.parse(...).
export const {
  splitParagraphs,
  splitSentences,
  splitLong,
  tokenize,
  measure,
  segment,
  parse,
  parseBlocks,
  parseFigure,
  paperFromPages,
  paperText,
  stripCitations,
  median,
  mulberry32,
  hashString,
  Tracker,
  DEFAULTS,
  simulateTimes,
  expectedSeconds,
  wordBudget,
  fmtClock,
  dayStamp,
  slug,
  notesFilename,
  notesMarkdown,
  allNotesMarkdown,
  measuredProfile,
  pickQuizTargets,
} = SRCore;
export default SRCore;
