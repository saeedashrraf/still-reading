/* Still Reading? — page behaviour. Sentences about a reading session are fixed templates filled with recorded or modelled values. */
import SRCore from '../core/index.js';
import SRSample from './sample.js';

(function () {
  'use strict';
  const C = SRCore;
  const Sample = SRSample;
  const D = C.DEFAULTS;
  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clock = () => (typeof window.__srNow === 'function' ? window.__srNow() : performance.now());
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const plural = (n, one, many) => (n === 1 ? one : many);
  const fmtS = (s) => (s < 9.95 ? s.toFixed(1) : String(Math.round(s))) + ' s';
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // Bold, italics and inline code from Markdown; everything else is shown as written.
  function inlineHTML(t) {
    let h = esc(t);
    h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
    h = h.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
    return h.replace(/\*\*/g, '');
  }

  /* ---------- memory: this browser, plus the reader's own private space in the page's database when there is one ---------- */
  const KEY = 'still-reading:v1';
  const MIN_NOTES = 8; // notes needed before Claude is asked what the reader pays attention to
  let mem = {};
  try {
    mem = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (e) {
    mem = {};
  }
  let remote = null; // { state, notes, inbox, last }: document references in the reader's private subtree
  let inboxItems = []; // answers sent here from a chat with Claude
  let remoteBusy = false;
  let remoteDirty = false;
  let syncState = 'local'; // 'local' | 'account'
  let downloads = null;
  const loadStore = () => mem;
  function saveLocal() {
    try {
      localStorage.setItem(KEY, JSON.stringify(mem));
    } catch (e) {
      /* storage unavailable: the page works without it */
    }
  }
  async function pushRemote() {
    if (!remote) return;
    if (remoteBusy) {
      remoteDirty = true;
      return;
    } // one write at a time; the latest state goes out next
    remoteBusy = true;
    try {
      const copy = JSON.parse(JSON.stringify(mem));
      const notes = copy.notes || [];
      delete copy.notes;
      await remote.state.set(copy);
      await remote.notes.set({ items: notes, rev: copy.rev || 0 });
    } catch (e) {
      const code = e && e.code;
      if (code !== 'unavailable' && code !== 'resource_exhausted') {
        remote = null;
        syncState = 'local';
        onStoreChanged();
      }
    }
    remoteBusy = false;
    if (remoteDirty) {
      remoteDirty = false;
      pushRemote();
    }
  }
  function saveStore() {
    mem.rev = Date.now();
    saveLocal();
    pushRemote();
  }
  const storageLine = () =>
    syncState === 'account'
      ? 'Your notes and profile are kept with your account for this page.'
      : 'Your notes and profile are kept in this browser only.';
  function onStoreChanged() {
    if (current === 'home') {
      renderProfile();
      renderInbox();
    } else if (current === 'results' && resultData) renderNotes();
  }
  (async () => {
    try {
      if (!(window.claude && typeof window.claude.use === 'function')) return;
      const use = (name) => Promise.resolve(window.claude.use(name)).catch(() => null);
      use('downloads').then((d) => {
        downloads = d || null;
        document.documentElement.classList.toggle('has-downloads', !!downloads);
      });
      const [db, user] = await Promise.all([use('db'), use('user')]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      const state = db.doc('data/users/' + uid + '/state');
      const notes = db.doc('data/users/' + uid + '/notes');
      const [a, b] = await Promise.all([state.get(), notes.get()]);
      remote = {
        state,
        notes,
        inbox: db.doc('data/users/' + uid + '/inbox'),
        last: db.doc('data/users/' + uid + '/last'),
      };
      syncState = 'account';
      // answers sent from a chat arrive here, live while the page is open
      remote.inbox.onSnapshot(
        (snap) => {
          const d = snap && snap.exists ? snap.data() : null;
          inboxItems =
            d && Array.isArray(d.items)
              ? JSON.parse(JSON.stringify(d.items)).filter((x) => x && typeof x.text === 'string' && x.text.trim())
              : [];
          if (current === 'home') renderInbox();
        },
        () => {},
      );
      const r = a.exists ? a.data() : null;
      if (r && (r.rev || 0) > (mem.rev || 0)) {
        const items = b.exists && b.data() && Array.isArray(b.data().items) ? b.data().items : [];
        mem = JSON.parse(JSON.stringify(Object.assign({}, r, { notes: items })));
        saveLocal();
      } else if (mem.rev) pushRemote();
      onStoreChanged();
    } catch (e) {
      /* stay on this browser's storage */
    }
  })();

  /* ---------- sound: a soft click per sentence, on or off ---------- */
  let audio = null;
  let soundCount = 0;
  const soundOn = () => loadStore().sound !== false;
  function blip(freq, len, gain, when) {
    if (!soundOn()) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audio) audio = new AC();
      if (audio.state === 'suspended') audio.resume();
      const t0 = audio.currentTime + (when || 0);
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
      osc.connect(g);
      g.connect(audio.destination);
      osc.start(t0);
      osc.stop(t0 + len + 0.02);
      soundCount++;
    } catch (e) {
      /* no sound in this view: carry on silently */
    }
  }
  const SOUND = {
    next: () => blip(820, 0.07, 0.16),
    back: () => blip(560, 0.07, 0.12),
    mark: () => {
      blip(1250, 0.06, 0.12);
      blip(1660, 0.09, 0.1, 0.07);
    },
    unmark: () => blip(900, 0.05, 0.08),
    ask: () => {
      blip(660, 0.35, 0.12);
      blip(880, 0.45, 0.1, 0.12);
    },
    done: () => {
      blip(660, 0.5, 0.1);
      blip(830, 0.5, 0.09, 0.1);
      blip(990, 0.7, 0.09, 0.2);
    },
  };

  /* ---------- views ---------- */
  const VIEWS = ['home', 'paste', 'paper', 'writing', 'reader', 'results'];
  let current = 'home';
  function show(name) {
    if (name !== 'reader' && VOICE.on) listenStop();
    current = name;
    for (const v of VIEWS) $(v).hidden = v !== name;
    if (name !== 'reader') $(name).scrollTop = 0;
    if (name !== 'results') stopReplay();
    if (name === 'home') {
      renderProfile();
      renderInbox();
    }
  }

  /* ---------- the trace chart ---------- */
  const ICON = {
    hollow:
      '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    filled:
      '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="currentColor"/></svg>',
    diamond:
      '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 0.6 11.4 6 6 11.4 0.6 6Z" fill="currentColor"/></svg>',
    bracket:
      '<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M1.5 3.5V8.5H16.5V3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    gap: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="2.6" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>',
  };
  const timed = (st) => st === 'on' || st === 'off';

  function legendHTML(d) {
    const items = ['<li><span class="sw"></span>followed the text</li>'];
    if (d.runs.length) items.push('<li><span class="sw off"></span>off-rhythm (inferred)</li>');
    const kinds = new Set((d.markers || []).map((m) => m.type));
    if (kinds.has('said-on')) items.push('<li>' + ICON.hollow + 'asked: “on the text”</li>');
    if (kinds.has('said-off')) items.push('<li>' + ICON.filled + 'asked: “somewhere else”</li>');
    if (kinds.has('self')) items.push('<li>' + ICON.diamond + 'you pressed “I drifted”</li>');
    if (d.truth && d.truth.length) items.push('<li>' + ICON.bracket + 'where this reader really drifted</li>');
    if (d.state.some((s) => !timed(s) && s !== 'unread'))
      items.push('<li>' + ICON.gap + 'not timed (break, skip or code)</li>');
    return items.join('');
  }

  function renderTrace(host, d, opts) {
    opts = opts || {};
    const n = d.n;
    const hostW = Math.max(240, host.clientWidth || 320);
    const axisW = 30;
    const padR = 4;
    const step = clamp((hostW - axisW - padR) / n, 7, 20);
    const plotW = Math.ceil(step * n) + padR;
    const top = 26;
    const plotH = 132;
    const lane = 32;
    const H = top + plotH + lane;
    const mid = top + plotH / 2;
    const CLIP = 2.2;
    const unit = plotH / 2 / CLIP;
    const yOf = (v) => mid - clamp(v, -CLIP, CLIP) * unit;
    const bw = clamp(step - 2, 3, 24);
    const f = (x) => (Math.round(x * 10) / 10).toString();

    const ticks = [
      [2, '4×'],
      [1, '2×'],
      [0, '1×'],
      [-1, '½×'],
      [-2, '¼×'],
    ];
    let axis = `<svg width="${axisW}" height="${H}" viewBox="0 0 ${axisW} ${H}" aria-hidden="true">`;
    for (const [v, label] of ticks)
      axis += `<text x="${axisW - 6}" y="${f(yOf(v) + 4)}" text-anchor="end">${label}</text>`;
    axis += '</svg>';

    const p = [];
    p.push(
      `<svg width="${plotW}" height="${H}" viewBox="0 0 ${plotW} ${H}" role="img" aria-label="${esc(opts.label || 'Time per sentence compared with the usual time')}">`,
    );
    const sd = Math.min(d.sigmaDoublings, CLIP);
    p.push(`<rect class="band" x="0" y="${f(yOf(sd))}" width="${plotW}" height="${f(yOf(-sd) - yOf(sd))}"/>`);
    for (const [v] of ticks)
      p.push(`<line class="${v === 0 ? 'base' : 'grid'}" x1="0" x2="${plotW}" y1="${f(yOf(v))}" y2="${f(yOf(v))}"/>`);

    // off-rhythm stretches: a wash behind the bars and a cap above them, so the state is not carried by colour alone
    let widest = null;
    for (const r of d.runs) {
      const x = r.from * step;
      const w = (r.to - r.from + 1) * step;
      p.push(`<rect class="run-wash" x="${f(x)}" y="${top}" width="${f(w)}" height="${plotH}"/>`);
      p.push(`<line class="run-cap" x1="${f(x + 2)}" x2="${f(x + w - 2)}" y1="${top - 6}" y2="${top - 6}"/>`);
      if (!widest || w > widest.w) widest = { x, w };
    }
    if (widest) {
      const tx = clamp(widest.x, 0, Math.max(0, plotW - 62));
      p.push(`<text class="t-strong" x="${f(tx)}" y="${top - 12}">off-rhythm</text>`);
    }
    for (const [a, b] of d.truth || []) {
      const x = a * step;
      const w = (b - a + 1) * step;
      const y = top + plotH + 11;
      p.push(`<path class="truth" d="M${f(x + 2)},${y - 5} V${y} H${f(x + w - 2)} V${y - 5}"/>`);
    }

    p.push(
      `<rect class="sel" x="-99" y="${top - 1}" width="${f(step)}" height="${plotH + 2}" rx="2" visibility="hidden"/>`,
    );

    for (let i = 0; i < n; i++) {
      const x = i * step + (step - bw) / 2;
      const st = d.state[i];
      if (st === 'unread') continue;
      if (!timed(st)) {
        p.push(`<circle class="gap-dot" cx="${f(i * step + step / 2)}" cy="${f(mid)}" r="2.6"/>`);
        continue;
      }
      const v = d.dev[i];
      if (v === null || v === undefined) continue;
      const hgt = Math.max(2, Math.abs(clamp(v, -CLIP, CLIP)) * unit);
      const r = Math.min(4, bw / 2, hgt);
      const cls = st === 'off' ? 'bar off' : 'bar';
      if (v >= 0) {
        const t = mid - hgt;
        p.push(
          `<path class="${cls}" d="M${f(x)},${f(mid)} V${f(t + r)} Q${f(x)},${f(t)} ${f(x + r)},${f(t)} H${f(x + bw - r)} Q${f(x + bw)},${f(t)} ${f(x + bw)},${f(t + r)} V${f(mid)} Z"/>`,
        );
      } else {
        const b = mid + hgt;
        p.push(
          `<path class="${cls}" d="M${f(x)},${f(mid)} V${f(b - r)} Q${f(x)},${f(b)} ${f(x + r)},${f(b)} H${f(x + bw - r)} Q${f(x + bw)},${f(b)} ${f(x + bw)},${f(b - r)} V${f(mid)} Z"/>`,
        );
      }
    }

    const my = top + plotH + 12;
    for (const m of d.markers || []) {
      const cx = m.i * step + step / 2;
      if (m.type === 'self')
        p.push(
          `<path class="mk" d="M${f(cx)},${my - 5.5} L${f(cx + 5.5)},${my} L${f(cx)},${my + 5.5} L${f(cx - 5.5)},${my} Z"/>`,
        );
      else p.push(`<circle class="mk${m.type === 'said-on' ? ' hollow' : ''}" cx="${f(cx)}" cy="${my}" r="4.5"/>`);
    }
    for (let i = 0; i < n; i++) {
      if (i === 0 || (i + 1) % 10 === 0) {
        const anchor = i === 0 ? 'start' : 'middle';
        const tx = i === 0 ? 1 : i * step + step / 2;
        p.push(`<text x="${f(tx)}" y="${H - 3}" text-anchor="${anchor}">${i + 1}</text>`);
      }
    }
    for (let i = 0; i < n; i++)
      p.push(`<rect class="hit" data-i="${i}" x="${f(i * step)}" y="0" width="${f(step)}" height="${H}"/>`);
    p.push('</svg>');

    host.innerHTML = `<div class="trace"><div class="trace-axis">${axis}</div><div class="trace-scroll" tabindex="0" role="group" aria-label="Sentences. Use the left and right arrow keys to move between them.">${p.join('')}</div></div>`;
    const scroller = host.querySelector('.trace-scroll');
    const sel = host.querySelector('.sel');
    let selected = -1;
    function select(i, fromKey, silent) {
      if (i < 0 || i >= n) return;
      selected = i;
      sel.setAttribute('x', f(i * step));
      sel.setAttribute('visibility', 'visible');
      if (fromKey) {
        const left = i * step;
        if (left < scroller.scrollLeft) scroller.scrollLeft = left;
        else if (left + step > scroller.scrollLeft + scroller.clientWidth)
          scroller.scrollLeft = left + step - scroller.clientWidth;
      }
      if (opts.onSelect && !silent) opts.onSelect(i);
    }
    scroller.addEventListener('click', (e) => {
      const t = e.target.closest('.hit');
      if (t) select(Number(t.dataset.i));
    });
    scroller.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const t = e.target.closest('.hit');
      if (t && Number(t.dataset.i) !== selected) select(Number(t.dataset.i));
    });
    scroller.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        select(Math.min(n - 1, selected + 1), true);
        e.preventDefault();
      }
      if (e.key === 'ArrowLeft') {
        select(Math.max(0, selected - 1), true);
        e.preventDefault();
      }
    });
    return { select };
  }

  function mostRushed(d, run) {
    let best = run.from;
    for (let i = run.from; i <= run.to; i++)
      if (d.dev[i] !== null && d.dev[i] < (d.dev[best] === null ? Infinity : d.dev[best])) best = i;
    return best;
  }

  function sentenceDetail(d, chunks, i, who) {
    const st = d.state[i];
    const c = chunks[i];
    let h = `<p class="which">Sentence ${i + 1} of ${chunks.length}</p>`;
    h +=
      c.kind === 'block'
        ? `<blockquote><code>${esc(c.text.length > 160 ? c.text.slice(0, 158) + '…' : c.text)}</code></blockquote>`
        : `<blockquote>${inlineHTML(c.text)}</blockquote>`;
    if (st === 'away') {
      h += '<p>You left the page during this sentence, so its time is set aside. <span class="tag">recorded</span></p>';
    } else if (st === 'pause') {
      h += `<p>You stayed here for ${fmtS(d.seconds[i])}, long enough to count as a break. It is set aside. <span class="tag">recorded</span></p>`;
    } else if (st === 'skip') {
      h += '<p>You jumped past this sentence, so it has no time. <span class="tag">recorded</span></p>';
    } else if (st === 'aside') {
      h += '<p>Code and tables are not timed.</p>';
    } else if (d.seconds[i] !== null && d.seconds[i] !== undefined) {
      h += `<p>Took ${fmtS(d.seconds[i])}. <span class="tag">recorded</span></p>`;
      h += `<p>A sentence like this usually takes ${who} about ${fmtS(d.expected[i])}. <span class="tag">modelled</span></p>`;
      h +=
        st === 'off'
          ? `<p>Off-rhythm, ${Math.round(d.pOff[i] * 100)}% likely. <span class="tag off">inferred</span></p>`
          : '<p>Followed the text. <span class="tag">inferred</span></p>';
    }
    return h;
  }

  /* ---------- the example on the start page ---------- */
  let exampleData = null;
  const sampleChunks = C.segment(Sample.text);
  function buildExample() {
    const truth = [
      [12, 16],
      [27, 29],
    ];
    const sim = C.simulateTimes(sampleChunks, { wpm: 250, sigma: 0.2, offPace: 0.6, offRanges: truth, seed: 7 });
    const tr = new C.Tracker(sampleChunks);
    sim.times.forEach((t, i) => tr.record(i, t));
    const s = tr.summary();
    exampleData = Object.assign({}, s, { truth, markers: [] });
  }
  function renderExample() {
    if (!exampleData) buildExample();
    const d = exampleData;
    const trace = renderTrace($('example-trace'), d, {
      label: 'Example: a simulated reader. Bars show time per sentence against the usual time.',
      onSelect: (i) => {
        $('example-detail').innerHTML = sentenceDetail(d, sampleChunks, i, 'this reader');
      },
    });
    $('example-legend').innerHTML = legendHTML(d);
    const caught = d.truth.filter(([a, b]) => d.runs.some((r) => r.from <= b && r.to >= a)).length;
    $('example-count').textContent =
      `This reader is simulated and drifted ${d.truth.length === 2 ? 'twice' : d.truth.length + ' times'}. The timings gave away ${caught} of the ${d.truth.length} lapses.`;
    trace.select(d.runs.length ? mostRushed(d, d.runs[0]) : 0);
  }

  /* ---------- a reading session ---------- */
  let S = null;
  let chunkEls = [];
  const page = $('page');

  // source: 'sample' | 'paste' | 'ask'
  // extra: { full, before } when this text is Claude's shortened version of `full`
  function startSession(text, title, ask, source, note, extra) {
    // an answer that opens with its own title as a heading would show the title twice
    if (title) text = text.replace(/^\s*#{1,3}[ \t]*([^\n]+)\n/, (m, t) => (t.trim() === title.trim() ? '' : m));
    const parsed = C.parse(text, cutOptions());
    const chunks = parsed.chunks;
    const need = source === 'ask' || source === 'chat' || source === 'paper' || extra ? 1 : 12;
    if (extra)
      note = `Claude shortened this from ${extra.before} sentences to ${chunks.length}. A shorter version leaves things out. Help brings the full text back.`;
    if (chunks.length < need) return { error: chunks.length };
    const store = loadStore();
    const opts = {};
    if (store.pace && Number.isFinite(store.pace.mu)) {
      opts.priorMu = store.pace.mu;
      opts.priorN = 3;
      opts.warmup = 3; // it already knows roughly how fast you read
      if (Number.isFinite(store.pace.sigma)) opts.priorSigma = clamp(store.pace.sigma, D.sigmaMin, D.sigmaMax);
    }
    const seed = (C.hashString(text) ^ ((store.sessions || 0) + 1)) >>> 0;
    const tracker = new C.Tracker(chunks, opts);
    const knownPace = opts.priorMu !== undefined;
    const predMu = knownPace ? opts.priorMu : D.priorMu;
    S = {
      title,
      text,
      chunks,
      blocks: parsed.blocks,
      ask,
      source,
      note: note || '',
      full: extra ? extra.full : null,
      untimed: new Set(),
      figured: new Set(),
      tracker,
      warmup: tracker.o.warmup,
      notes: new Set(),
      predMu,
      knownPace,
      predicted: C.expectedSeconds(chunks, predMu),
      budget: source === 'ask' ? askedBudget : 0,
      cur: 0,
      maxSeen: -1,
      enter: 0,
      away: false,
      done: false,
      events: [],
      rereads: new Array(chunks.length).fill(0),
      rephrased: new Set(),
      lastAsk: -99,
      lastAskFlagged: false,
      cooldown: 6,
      nextControl: 0,
      rng: C.mulberry32(seed),
      sheet: null,
    };
    S.nextControl = S.warmup + 2 + Math.floor(S.rng() * 6);
    S.cutKey = JSON.stringify(cutOptions());
    renderText(layoutNow());
    $('noted-chip').hidden = true;
    S.onTitle = !!title && !window.__srSkipTitle; // the title is the first thing read: the first Next moves on to the first sentence
    show('reader');
    page.scrollTop = 0; // the page may still sit where the last text was left
    setCurrent(0);
    return { ok: true };
  }

  const SOURCE_NAME = {
    sample: 'Sample text',
    paste: 'Your text',
    ask: "Claude's answer",
    chat: 'From your chat',
    paper: 'Paper',
  };
  const SIZES = [0.82, 0.92, 1.04, 1.12, 1.19, 1.3, 1.42, 1.56]; // the first two were added later: 'size2' counts from the new start
  const CAPTION_RE = /^((?:Fig(?:ure)?\.?|Table|Tab\.|Algorithm|Listing)\s*\d+)\s*[.:|]\s*/i;
  let toc = []; // { text, level, first: index of the first sentence under it, el }
  // Sentence text as markup, with the gap an equation left shown as a small tag.
  const sentHTML = (t) => inlineHTML(t).replace(/\[equation\]/g, '<span class="eq">equation</span>');

  function renderText(layout) {
    let h =
      '<header class="head">' +
      `<p class="kicker">${esc(SOURCE_NAME[S.source] || 'Text')}, ${S.chunks.length} ${plural(S.chunks.length, 'sentence', 'sentences')}</p>` +
      (S.title ? `<h1>${esc(S.title)}</h1>` : '') +
      '</header>' +
      `<p class="hint">This should take ${S.knownPace ? 'you' : 'an average reader'} about ${C.fmtClock(S.predicted)}. Swipe, or tap Next, to move one sentence at a time. Tap a sentence you have reached to mark it for your notes.${S.note ? ' ' + esc(S.note) : ''}</p>`;
    toc = [];
    let abstract = false;
    let opening = true; // the next real paragraph opens the text or a section
    const majors = S.blocks.filter((x) => x.type === 'h' && (x.level || 2) < 3).length;
    let major = 0;
    let paraNo = 0;
    S.where = []; // per sentence: [paragraph number, place in the paragraph, sentences in the paragraph]
    S.wordsFrom = null;
    S.blocks.forEach((b, bi) => {
      if (b.type === 'h') {
        abstract = /^abstract$/i.test(b.text.trim());
        opening = (b.level || 2) < 3;
        const deep = (b.level || 2) >= 3;
        toc.push({ text: b.text, level: deep ? 3 : 2, first: -1, bi });
        if (!deep) major++;
        h += `<${deep ? 'h3' : 'h2'} class="sub" data-h="${toc.length - 1}"${deep ? '' : ` data-n="${major}"`}${deep || majors < 2 ? '' : ` data-pos="${major} of ${majors}"`}>${inlineHTML(b.text)}</${deep ? 'h3' : 'h2'}>`;
        return;
      }
      for (const e of toc) if (e.first < 0 && b.chunks && b.chunks.length) e.first = b.chunks[0];
      if (b.type === 'code' || b.type === 'table') {
        const c = S.chunks[b.chunks[0]];
        h += `<pre class="chunk p0" data-i="${c.i}">${esc(c.text)}</pre>`;
        return;
      }
      const cap = b.type === 'p' && b.chunks.length ? CAPTION_RE.exec(S.chunks[b.chunks[0]].text) : null;
      const plain = b.type === 'p' && !cap && !abstract;
      const huge = b.chunks.length > 80; // a wall of text: keep its layout cheap, with no dropped initial and plain line breaking
      const open = plain && opening && !huge && b.text.length >= 170 && /^["'“‘(]?\p{L}/u.test(b.text);
      if (plain) opening = false;
      paraNo++;
      h +=
        b.type === 'li'
          ? `<p class="li"><span class="marker${/\d/.test(b.marker) ? ' num' : ''}">${esc(b.marker.replace(/\.$/, ''))}</span>`
          : `<p${cap ? ' class="cap"' : abstract ? ' class="abstract"' : open ? ' class="open"' : huge ? ' class="huge"' : ''}>`;
      b.chunks.forEach((ci, k) => {
        let body = sentHTML(S.chunks[ci].text);
        if (open && k === 0) {
          // the first few words in small capitals, as a page in a magazine opens
          const m = /^((?:\S+\s+){4})(\S[\s\S]*)$/.exec(S.chunks[ci].text);
          if (m && !/[*_`\[]/.test(m[1])) body = `<span class="lead">${sentHTML(m[1])}</span>${sentHTML(m[2])}`;
        }
        if (cap && k === 0)
          body = `<span class="lab">${esc(cap[1])}</span> ` + sentHTML(S.chunks[ci].text.slice(cap[0].length));
        h += `<span class="chunk${k === 0 ? ' p0' : ''}" data-i="${ci}">${body}</span><span class="gap"> </span>`;
        S.where[ci] = [paraNo, k + 1, b.chunks.length];
      });
      h += '</p>';
    });
    $('text').innerHTML = h + '<div id="th-fill" aria-hidden="true"></div><div id="th-dot" aria-hidden="true"></div>';
    chunkEls = Array.from($('text').querySelectorAll('.chunk'));
    sweepEl = null;
    hueEl = null;
    TH.reset();
    TH.heads = Array.from($('text').querySelectorAll('.sub'), (el) => ({ el, first: toc[Number(el.dataset.h)].first })); // the first sentence under each heading
    toc = toc.filter((e) => e.first >= 0);
    $('toc-btn').hidden = toc.length < 2;
    $('toc-list').innerHTML = toc
      .map(
        (e, k) =>
          `<li><button type="button" data-toc="${k}" class="${e.level === 3 ? 'l3' : ''}"><span>${inlineHTML(e.text)}</span><span></span></button></li>`,
      )
      .join('');
    closePanels();
    applySize();
    applyLayout(layout);
    page.scrollTop = 0;
  }

  function applyLayout(layout) {
    $('text').classList.toggle('stacked', layout === 'stacked');
    $('text').classList.toggle('thread', layout === 'thread');
    $('reader').dataset.layout = layout;
    for (const b of $('settings').querySelectorAll('[data-layout]'))
      b.setAttribute('aria-pressed', String(b.dataset.layout === layout));
  }
  /* reading aids: focus (everything but where you are fades back), short lines, slightly wider spacing. Wider spacing is the only one on to begin with. */
  const aidOn = (k) => {
    const v = loadStore()[k];
    return k === 'wide' ? v !== false : v === true;
  };
  function applyAids() {
    const r = $('reader');
    for (const k of ['focus', 'short', 'wide']) r.dataset[k] = aidOn(k) ? '1' : '0';
  }

  /* colour: six themes and six accents, chosen under Aa. Pink and blue are never offered: they mean "off pace" and "marked". */
  const THEMES = [
    // name, label, page colour, ink colour, dark?
    ['paper', 'Paper', '#F4F5F7', '#15181D', false],
    ['cream', 'Cream', '#F3EDE2', '#2B241B', false],
    ['sage', 'Sage', '#E9EFEA', '#1C2A21', false],
    ['mist', 'Mist', '#EAEFF6', '#17202C', false],
    ['graphite', 'Graphite', '#121418', '#ECEEF1', true],
    ['night', 'Night', '#050506', '#DDE1E7', true],
  ];
  const ACCENTS = [
    ['ink', 'Ink', '#15181D'],
    ['sun', 'Sun', '#FFD93D'],
    ['apricot', 'Apricot', '#EE8546'],
    ['fern', 'Fern', '#2E8F5E'],
    ['mint', 'Mint', '#43CFA0'],
    ['lilac', 'Lilac', '#7B5CF0'],
  ];
  const chosenTheme = () => THEMES.find((t) => t[0] === loadStore().theme) || null;
  const devicePrefersDark = () => !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  /** The theme in use: the one chosen, or Paper or Graphite after the device's light or dark setting. */
  const themeNow = () => (chosenTheme() || [devicePrefersDark() ? 'graphite' : 'paper'])[0];
  const accentNow = () => (ACCENTS.find((a) => a[0] === loadStore().accent) || ACCENTS[0])[0];
  function buildSwatches() {
    $('theme-swatches').innerHTML = THEMES.map(
      ([k, name, bg, ink]) =>
        `<button class="swt" type="button" data-th="${k}" aria-pressed="false" style="--sw:${bg};--sw-ink:${ink}"><i aria-hidden="true">Aa</i><span>${name}</span></button>`,
    ).join('');
    $('accent-swatches').innerHTML = ACCENTS.map(
      ([k, name, c]) =>
        `<button class="swt c" type="button" data-acc="${k}" aria-pressed="false" style="--sw:${c}"><i aria-hidden="true"></i><span>${name}</span></button>`,
    ).join('');
  }
  function applyTheme() {
    const root = document.documentElement,
      t = chosenTheme();
    if (t) {
      root.dataset.theme = t[4] ? 'dark' : 'light';
      root.dataset.th = t[0];
    } else {
      delete root.dataset.theme;
      delete root.dataset.th;
    }
    root.dataset.acc = accentNow();
    for (const b of $('theme-swatches').children) b.setAttribute('aria-pressed', String(b.dataset.th === themeNow()));
    for (const b of $('accent-swatches').children)
      b.setAttribute('aria-pressed', String(b.dataset.acc === accentNow()));
  }
  function applySize() {
    const st = loadStore();
    const k = clamp(
      Number.isInteger(st.size2) ? st.size2 : (Number.isInteger(st.size) ? st.size : 2) + 2,
      0,
      SIZES.length - 1,
    );
    $('text').style.setProperty('--read-size', SIZES[k] + 'rem');
    applyAids();
    $('size-down').disabled = k === 0;
    $('size-up').disabled = k === SIZES.length - 1;
    return k;
  }
  function closePanels() {
    for (const [btn, id] of [
      ['aa', 'settings'],
      ['toc-btn', 'toc'],
    ]) {
      $(id).hidden = true;
      $(btn).setAttribute('aria-expanded', 'false');
    }
  }
  function togglePanel(btn, id) {
    const open = $(id).hidden;
    closePanels();
    if (open) {
      $(id).hidden = false;
      $(btn).setAttribute('aria-expanded', 'true');
    }
  }
  // Where you are among the headings: shown in the top bar and in Contents.
  function paintWhere(i) {
    let here = -1;
    toc.forEach((e, k) => {
      if (e.first <= i) here = k;
    });
    const onTitle = !!S.onTitle && i === 0;
    $('where-sec').textContent = isThread()
      ? timeLeft(i, onTitle)
      : onTitle
        ? `then ${S.chunks.length} ${plural(S.chunks.length, 'sentence', 'sentences')}`
        : here >= 0
          ? toc[here].text
          : '';
    $('count').textContent = onTitle
      ? 'Title'
      : isThread()
        ? `${i + 1} / ${S.chunks.length}`
        : `${i + 1} of ${S.chunks.length}`;
    for (const h of TH.heads) h.el.classList.toggle('ahead', onTitle || h.first > i);
    $('toc-list')
      .querySelectorAll('button')
      .forEach((b, k) => {
        const end = k + 1 < toc.length ? toc[k + 1].first : S.chunks.length;
        b.classList.toggle('is-here', k === here);
        b.classList.toggle('is-done', S.maxSeen >= end - 1);
        b.lastChild.textContent = S.maxSeen >= end - 1 ? 'read' : '';
      });
  }

  function scrollToCurrent() {
    const el = isThread() ? cardEl() : chunkEls[S.cur];
    if (!el) return;
    const pr = page.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    let target = page.scrollTop + (er.top - pr.top) - page.clientHeight * 0.26;
    if (isThread()) {
      // the card moves down the line, and the page only follows when the card nears the bottom (or has left the top)
      const h = page.clientHeight,
        top = er.top - pr.top;
      const bottom =
        (TH.group.length ? TH.group[TH.group.length - 1].getBoundingClientRect().bottom : er.bottom) - pr.top;
      if (top >= h * 0.1 && top <= h * 0.52 && bottom <= h * 0.86) return;
      target = page.scrollTop + top - h * 0.3;
    }
    const topPos = S.cur === 0 && (S.onTitle || !S.title) ? 0 : Math.max(0, target);
    if (typeof page.scrollTo === 'function')
      page.scrollTo({ top: topPos, behavior: reduceMotion() ? 'auto' : 'smooth' });
    else page.scrollTop = topPos;
  }

  /* the highlight: laid down a word at a time at reading pace, and in a new colour each step. Both are settings. */
  const HUES = ['255, 225, 77', '155, 232, 180', '154, 212, 255', '255, 192, 138', '214, 184, 255']; // pink and strong blue mean other things here
  let sweepEl = null,
    sweepHTML = '',
    hueAt = -1,
    hueFor = '',
    hueEl = null;
  const hlSpeed = () => {
    const x = Number(loadStore().hlSpeed);
    return x >= 0.3 && x <= 1.5 ? Math.round(x * 10) / 10 : 0.7;
  };
  function paceMs() {
    if (VOICE.on) return 60000 / (170 * rateNow());
    let wpm = 230;
    try {
      if (S.tracker && S.tracker.ready) {
        const x = S.tracker.wpm();
        if (x > 90 && x < 600) wpm = x;
      }
    } catch (e) {
      /* keep the usual pace */
    }
    return 60000 / wpm;
  }
  /* ---------- the thread layout ----------
     The text as a line of sentences. Read and coming sentences are one-line rows with a dot on the line; the sentence you
     are on opens as a card; the next is shown in full. A long sentence is several steps shown together as one card.
     All of it is classes on the same elements the page layouts use, so marking, the highlight and the voice work unchanged. */
  const TH = {
    next: null, // the row shown in full after the card
    group: [], // the rows making up the card, when the sentence is in parts
    heads: [], // { el, first } for each heading
    reset() {
      this.next = null;
      this.group = [];
      this.heads = [];
    },
  };
  const isThread = () => $('text').classList.contains('thread');
  const layoutNow = () => {
    const l = loadStore().layout;
    return ['thread', 'flowing', 'stacked'].includes(l) ? l : window.__srPlain ? 'flowing' : 'thread';
  }; // __srPlain: tests written for the page layout
  /** How a text is cut into steps. In the thread: long sentences in parts (the start), whole sentences, or a few words at a time. */
  const stepSize = () => {
    const p = loadStore().parts;
    return layoutNow() !== 'thread' || p === false ? 'whole' : p === 'fine' ? 'fine' : 'parts';
  };
  const cutOptions = () =>
    ({
      whole: { maxWords: 45 },
      parts: { maxWords: 28 },
      fine: { maxWords: fewWords(), minWords: Math.max(1, Math.min(3, fewWords() >> 1)), fine: true },
    })[stepSize()];
  const fewWords = () => {
    const n = loadStore().fewWords;
    return Number.isInteger(n) && n >= 3 && n <= 12 ? n : 6;
  }; // "A few words": at most this many in a step
  /** The first and last step of the sentence that step i is a part of, or null when the sentence is one step. */
  function partsAround(i) {
    const c = S.chunks[i];
    if (!c || !(c.parts > 1)) return null;
    let from = i,
      to = i;
    while (from > 0 && S.chunks[from - 1].sent === c.sent) from--;
    while (to < S.chunks.length - 1 && S.chunks[to + 1].sent === c.sent) to++;
    return from < to ? [from, to] : null;
  }
  function cardHeader(i, parts) {
    const c = S.chunks[i];
    if (c.kind === 'block') return 'Code or table · not timed';
    if (parts) return `Sentence ${parts[0] + 1}  ·  part ${c.part + 1} of ${c.parts}`;
    const w = S.where[i];
    return `Sentence ${i + 1}` + (w ? `  ·  ¶${w[0]}` + (w[2] > 1 ? ` · ${w[1]} of ${w[2]}` : '') : '');
  }
  /** The element the dot sits beside: the title, the first part of a long sentence, or the sentence. */
  const cardEl = () =>
    S.onTitle && S.cur === 0 ? $('text').querySelector('.head h1') : TH.group[0] || chunkEls[S.cur];
  /** Put the dot beside the card and fill the line down to it. Measured by layout offsets: the card may still be sliding in. */
  function placeDot() {
    if (!S || !isThread()) return;
    const card = cardEl();
    if (!card) return;
    let y = card.tagName === 'H1' ? 22 : 12;
    for (let n = card; n && n !== $('text'); n = n.offsetParent) y += n.offsetTop;
    y = Math.round(y);
    $('th-dot').style.top = y + 'px';
    $('th-fill').style.height = y + 7 + 'px';
  }
  /** The reading record on the line: a pink dot where the pace stopped following the text, as the model sees it now. */
  function paintRecord(i) {
    const T = S.tracker;
    if (!T || !T.ready) return;
    let seen;
    try {
      seen = T.compute();
    } catch (e) {
      return;
    }
    for (let j = Math.max(0, i - 30); j <= Math.min(i, seen.N - 1); j++) {
      // a new time can change the reading of the sentences just before it
      const ob = T.obs[j];
      if (chunkEls[j])
        chunkEls[j].classList.toggle('is-off', !!ob && ob.kind === 'read' && seen.smoothed[j] >= T.o.offAt);
    }
  }
  function paintThread(i, onTitle) {
    if (TH.next) TH.next.classList.remove('is-next');
    for (const el of TH.group) el.classList.remove('grp', 'grp-first', 'grp-last');
    TH.next = null;
    TH.group = [];
    if (!S || !isThread()) return;
    const parts = onTitle ? null : partsAround(i);
    if (parts) {
      TH.group = chunkEls.slice(parts[0], parts[1] + 1);
      for (const el of TH.group) el.classList.add('grp');
      TH.group[0].classList.add('grp-first');
      TH.group[TH.group.length - 1].classList.add('grp-last');
    }
    TH.next = (onTitle ? chunkEls[0] : chunkEls[(parts ? parts[1] : i) + 1]) || null;
    if (TH.next) TH.next.classList.add('is-next');
    if (!onTitle && chunkEls[i]) (TH.group[0] || chunkEls[i]).dataset.hd = cardHeader(i, parts);
    paintRecord(i);
    placeDot();
  }
  /** "· 4 min left", from the words still to come and your pace: measured once the tracker has it, the estimate until then. */
  function timeLeft(i, onTitle) {
    if (!S.wordsFrom) {
      S.wordsFrom = new Array(S.chunks.length + 1).fill(0);
      for (let j = S.chunks.length - 1; j >= 0; j--) S.wordsFrom[j] = S.wordsFrom[j + 1] + (S.chunks[j].words || 0);
    }
    const words = S.wordsFrom[onTitle ? 0 : Math.max(0, i)];
    if (!words) return '';
    let wpm = S.predicted > 0 ? S.wordsFrom[0] / (S.predicted / 60) : 230;
    try {
      if (S.tracker && S.tracker.ready) {
        const x = S.tracker.wpm();
        if (x > 90 && x < 600) wpm = x;
      }
    } catch (e) {
      /* keep the estimate */
    }
    return `· ${Math.max(1, Math.round(words / Math.max(60, wpm)))} min ${onTitle ? 'read' : 'left'}`;
  }
  /** A change of step size (or of layout, which also sets it) takes effect at once: the text is cut again and you stay at
   *  the same words. Sentences already passed are not timed again, so their dots are plain grey from here.
   *  While a voice is reading, or a sheet is open, it waits for the next text. Returns whether it re-cut. */
  function recutIfNeeded() {
    if (!S || S.done || S.cutKey === JSON.stringify(cutOptions())) return false;
    if (S.sheet || VOICE.on) {
      $('parts-note').hidden = false;
      return false;
    }
    const startOf = (cs, i) => {
      let w = 0;
      for (let k = 0; k < i; k++) w += cs[k].words;
      return w;
    };
    const at = startOf(S.chunks, S.cur),
      marked = [...S.notes].map((i) => startOf(S.chunks, i)),
      onTitle = !!S.onTitle && S.cur === 0;
    const parsed = C.parse(S.text, cutOptions());
    const find = (w) => {
      let sum = 0;
      for (const c of parsed.chunks) {
        sum += c.words;
        if (sum > w) return c.i;
      }
      return parsed.chunks.length - 1;
    };
    const cur = find(at);
    S.chunks = parsed.chunks;
    S.blocks = parsed.blocks;
    S.cutKey = JSON.stringify(cutOptions());
    S.tracker = new C.Tracker(S.chunks, S.tracker.o);
    S.notes = new Set(marked.map(find));
    S.rereads = new Array(S.chunks.length).fill(0);
    S.rephrased = new Set();
    S.untimed = new Set();
    S.figured = new Set();
    S.predicted = C.expectedSeconds(S.chunks, S.predMu);
    for (let k = 0; k < cur; k++) S.tracker.record(k, 0, S.chunks[k].kind === 'block' ? 'aside' : 'skip');
    S.maxSeen = cur - 1;
    S.lastAsk = cur;
    S.onTitle = onTitle;
    renderText(layoutNow());
    for (const j of S.notes) if (chunkEls[j]) chunkEls[j].classList.add('is-noted');
    setCurrent(onTitle ? 0 : cur);
    paintHl();
    $('parts-note').hidden = true;
    $('settings').hidden = false;
    $('aa').setAttribute('aria-expanded', 'true'); // renderText closes the panels; this one is in use
    return true;
  }
  /** After a setting changes how the text is drawn: repaint where you are in the layout now showing. */
  function repaintHere() {
    if (!S) return;
    const onTitle = !!S.onTitle && S.cur === 0;
    paintSweep(S.cur, onTitle);
    paintThread(S.cur, onTitle);
    paintWhere(S.cur);
    paintHl();
    scrollToCurrent();
  }

  function paintSweep(i, onTitle) {
    const st = loadStore();
    const key = S.title + '|' + i + '|' + onTitle;
    if (key !== hueFor) {
      hueFor = key;
      hueAt = (hueAt + 1) % HUES.length;
    }
    const lit = onTitle ? $('text').querySelector('.head h1') : chunkEls[i];
    if (hueEl && hueEl !== lit) hueEl.style.removeProperty('--hue');
    if (lit) lit.style.setProperty('--hue', st.colours !== false ? HUES[hueAt] : HUES[0]);
    hueEl = lit || null;
    if (sweepEl) {
      if (sweepEl.isConnected && sweepEl.querySelector('.w')) sweepEl.innerHTML = sweepHTML;
      sweepEl.classList.remove('sweep', 'voiced');
      sweepEl = null;
    }
    const el = chunkEls[i];
    $('text').classList.toggle('on-title', !!onTitle);
    // while listening the highlight follows the voice: word by word as the device reports them, or timed at the voice's pace when it does not
    const follow = VOICE.on && st.follow !== false;
    const mode = follow ? (VOICE.words ? 'voice' : 'timed') : st.sweep2 === true ? 'sweep' : '';
    if (onTitle || !el || el.tagName === 'PRE' || !mode || (mode !== 'voice' && reduceMotion())) return;
    sweepHTML = el.innerHTML;
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (tw.nextNode()) nodes.push(tw.currentNode);
    const words = [];
    for (const n of nodes) {
      const frag = document.createDocumentFragment();
      for (const p of n.nodeValue.match(/\S+\s*|\s+/g) || []) {
        if (/\S/.test(p)) {
          const sp = document.createElement('span');
          sp.className = 'w';
          sp.textContent = p;
          words.push(sp);
          frag.appendChild(sp);
        } else frag.appendChild(document.createTextNode(p));
      }
      n.parentNode.replaceChild(frag, n);
    }
    sweepEl = el;
    if (mode === 'voice') {
      el.classList.add('voiced');
      return;
    }
    const total = words.reduce((a, w) => a + w.textContent.length, 0) || 1;
    const gap = follow ? paceMs() : paceMs() / hlSpeed();
    let at = 0;
    // each word gets a slot as long as it takes to read (or say): the wipe takes the first part, the rest is a pause before the next word
    for (const w of words) {
      const slot = (gap * words.length * w.textContent.length) / total;
      w.style.animationDelay = Math.round(at) + 'ms';
      w.style.animationDuration = Math.max(60, Math.round(slot * (follow ? 0.9 : 0.6))) + 'ms';
      at += slot;
    }
    el.classList.add('sweep');
  }
  /** The voice has reached this share of the sentence: fill the words up to there. */
  function markSaid(share) {
    if (!sweepEl || !sweepEl.classList.contains('voiced')) return;
    const ws = sweepEl.querySelectorAll('.w');
    let total = 0;
    for (const w of ws) total += w.textContent.length;
    let seen = 0;
    for (const w of ws) {
      w.classList.toggle('said', seen <= share * total + 0.5);
      seen += w.textContent.length;
    }
  }
  function setCurrent(i) {
    const n = S.chunks.length;
    S.cur = i;
    S.away = document.hidden === true;
    const onTitle = !!S.onTitle && i === 0;
    if (!onTitle) S.onTitle = false;
    chunkEls.forEach((el, j) => {
      el.classList.toggle('is-current', j === i && !onTitle);
      el.classList.toggle('is-read', j !== i && j <= S.maxSeen);
    });
    const h1 = $('text').querySelector('.head h1');
    if (h1) h1.classList.toggle('is-current', onTitle);
    paintSweep(i, onTitle);
    const was = $('text').querySelector('.is-here');
    const now = onTitle
      ? null
      : chunkEls[i]
        ? chunkEls[i].tagName === 'PRE'
          ? chunkEls[i]
          : chunkEls[i].parentElement
        : null;
    if (was && was !== now) was.classList.remove('is-here');
    if (now) now.classList.add('is-here');
    paintWhere(i);
    paintThread(i, onTitle);
    scrollToCurrent();
    const done = Math.max(S.maxSeen + 1, 0);
    $('progress-fill').style.width = ((100 * done) / n).toFixed(1) + '%';
    $('progress-fill').style.setProperty('--p', ((100 * done) / n).toFixed(1) + '%');
    $('progress').setAttribute('aria-valuemax', String(n));
    $('progress').setAttribute('aria-valuenow', String(done));
    $('back').disabled = i === 0 && (onTitle || !S.title);
    $('next').textContent = i === n - 1 ? 'Finish' : 'Next';
    S.enter = clock();
  }

  // Mark or unmark a sentence for the notes.
  function toggleNote(j) {
    if (!S || S.done || S.sheet || j < 0 || j >= S.chunks.length) return;
    if (S.notes.has(j)) {
      S.notes.delete(j);
      SOUND.unmark();
    } else {
      S.notes.add(j);
      SOUND.mark();
    }
    chunkEls[j].classList.toggle('is-noted', S.notes.has(j));
    const k = S.notes.size;
    $('noted-chip').hidden = k === 0;
    $('noted-chip').textContent = `${k} ${plural(k, 'note', 'notes')}`;
  }

  function shouldAsk(i, p) {
    if (!S.ask || p === null || VOICE.on) return false; // listening is not reading: there is nothing to ask about
    if (i > S.chunks.length - 3) return false;
    const since = i - S.lastAsk;
    // A strong suspicion may follow a random question after two sentences; after its own kind it waits out the cooldown.
    if (S.tracker.flagNow()) return since >= (S.lastAskFlagged ? S.cooldown : 2);
    return since >= 6 && i >= S.nextControl;
  }

  function onNext() {
    if (!S || S.done || S.sheet) return;
    if (S.onTitle) {
      // from the title to the first sentence: nothing to time yet
      S.onTitle = false;
      if (!VOICE.on) SOUND.next();
      setCurrent(0);
      if (VOICE.on) speakFrom(0);
      return;
    }
    const i = S.cur;
    const last = S.chunks.length - 1;
    if (i > S.maxSeen) {
      const seconds = (clock() - S.enter) / 1000;
      // code blocks, and sentences where you opened Help, are not timed
      const kind =
        S.chunks[i].kind === 'block' || S.rephrased.has(i) || S.untimed.has(i) || VOICE.on
          ? 'aside'
          : S.away
            ? 'away'
            : 'read';
      S.tracker.record(i, seconds, kind);
      S.maxSeen = i;
      if (i === last) {
        SOUND.done();
        return finish();
      }
      const p = S.tracker.pOffNow();
      if (shouldAsk(i, p)) {
        scrollToCurrent();
        SOUND.ask();
        return openProbe(i, p);
      }
    } else {
      S.rereads[i]++;
      if (i === last) {
        SOUND.done();
        return finish();
      }
    }
    if (!VOICE.on) SOUND.next();
    setCurrent(i + 1);
    if (VOICE.on) speakFrom(S.cur);
  }

  function onBack() {
    if (!S || S.done || S.sheet) return;
    if (S.cur === 0 && S.title && !S.onTitle) {
      // back from the first sentence to the title
      S.onTitle = true;
      if (!VOICE.on) SOUND.back();
      setCurrent(0);
      if (VOICE.on) speakFrom(0);
      return;
    }
    if (S.cur === 0) return scrollToCurrent();
    if (!VOICE.on) SOUND.back();
    setCurrent(S.cur - 1);
    if (VOICE.on) speakFrom(S.cur);
  }

  // Tap a sentence to go there. Sentences jumped over get no time and carry no evidence.
  function jumpTo(j) {
    if (!S || S.done || S.sheet || j < 0 || j >= S.chunks.length) return;
    if (S.onTitle && j === S.cur) {
      S.onTitle = false;
      setCurrent(j);
      if (VOICE.on) speakFrom(j);
      return;
    }
    if (j === S.cur) return;
    S.onTitle = false;
    if (j > S.cur) {
      for (let k = Math.max(S.cur, S.maxSeen + 1); k < j; k++)
        S.tracker.record(k, 0, S.chunks[k].kind === 'block' ? 'aside' : 'skip');
      S.maxSeen = Math.max(S.maxSeen, j - 1);
    }
    setCurrent(j);
    if (VOICE.on) speakFrom(S.cur);
  }

  /* ---------- reading aloud ----------
   * Two voices, whichever this view offers: Claude's (not offered in the mobile apps or Safari) and the device's own.
   * The highlight follows the voice. Sentences you listen to are not timed: listening says nothing about reading pace. */
  const VOICE = { tts: null, on: false, token: 0, lined: false };
  const CLAUDE_VOICES = ['buttery', 'airy', 'glassy', 'rounded'];
  const synthOf = () => {
    const sy = window.__srSpeech || window.speechSynthesis;
    return sy &&
      typeof sy.speak === 'function' &&
      (window.__srSpeech || typeof window.SpeechSynthesisUtterance === 'function')
      ? sy
      : null;
  };
  const deviceVoices = () => {
    const sy = synthOf();
    try {
      return sy && sy.getVoices ? Array.from(sy.getVoices()) : [];
    } catch (e) {
      return [];
    }
  };
  const speakable = (t) =>
    t
      .replace(/\[equation\]/g, 'an equation')
      .replace(/[*_`#|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const rateNow = () => {
    const r = Number(loadStore().rate);
    return Number.isFinite(r) ? clamp(r, 0.7, 1.5) : 1;
  };
  // which voice: "c:<name>" for one of Claude's, "d:<name>" for one of the device's
  function voiceNow() {
    const v = String(loadStore().voice || '');
    if (v.startsWith('c:') && VOICE.tts) return v;
    if (v.startsWith('d:') && synthOf()) return v;
    return VOICE.tts ? 'c:' + CLAUDE_VOICES[0] : synthOf() ? 'd:' : '';
  }
  function paintListen() {
    const any = !!(VOICE.tts || synthOf());
    $('listen').hidden = !any;
    $('listen').setAttribute('aria-pressed', String(VOICE.on));
    $('listen-label').textContent = VOICE.on ? 'Pause' : 'Listen';
    $('voice-set').hidden = !any;
    $('voice-none').hidden = any;
    if (!any) return;
    const now = voiceNow();
    const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
    const dev = deviceVoices()
      .filter((v) => !v.lang || v.lang.toLowerCase().startsWith(lang) || v.lang.toLowerCase().startsWith('en'))
      .slice(0, 40);
    let h = '';
    if (VOICE.tts) h += CLAUDE_VOICES.map((v) => `<option value="c:${v}">Claude, ${v}</option>`).join('');
    if (synthOf())
      h +=
        '<option value="d:">This device, its usual voice</option>' +
        dev.map((v) => `<option value="d:${esc(v.name)}">${esc(v.name)}</option>`).join('');
    $('voice').innerHTML = h;
    $('voice').value = now;
    if ($('voice').selectedIndex < 0) $('voice').selectedIndex = 0;
    $('rate-now').textContent = rateNow().toFixed(1).replace(/\.0$/, '') + '×';
    $('rate-down').disabled = rateNow() <= 0.7;
    $('rate-up').disabled = rateNow() >= 1.5;
  }
  // Everything before sentence k has been heard; the highlight moves to k.
  function heardUpTo(k) {
    for (let j = S.maxSeen + 1; j < k; j++) S.tracker.record(j, 0, 'aside');
    S.maxSeen = Math.max(S.maxSeen, k - 1);
    if (k !== S.cur) setCurrent(k);
  }
  function listenEnd() {
    // the voice has read the last sentence
    const last = S.chunks.length - 1;
    heardUpTo(last);
    if (S.maxSeen < last) {
      S.tracker.record(last, 0, 'aside');
      S.maxSeen = last;
    }
    listenStop();
    finish();
  }
  function listenStop(note) {
    const was = VOICE.on;
    VOICE.on = false;
    VOICE.token++;
    try {
      if (VOICE.tts) VOICE.tts.stop();
    } catch (e) {
      /* nothing was playing */
    }
    try {
      const sy = synthOf();
      if (sy) sy.cancel();
    } catch (e) {
      /* nothing was playing */
    }
    paintListen();
    if (S && was) S.enter = clock();
    if (note && S && !S.sheet) {
      $('where-sec').textContent = note;
    }
  }
  // What is said before sentence i: the title at the very start, and a heading when a section begins there.
  function spokenBefore(i) {
    const out = [];
    if (S.onTitle && i === 0 && S.title) out.push(S.title);
    for (const e of toc) if (e.first === i && !(out.length && e.text === S.title)) out.push(e.text);
    return out.map(speakable).filter(Boolean);
  }
  function speakFrom(i) {
    if (!S || S.done) return;
    const my = ++VOICE.token;
    const n = S.chunks.length;
    const titleFirst = S.onTitle && i === 0;
    while (i < n && S.chunks[i].kind === 'block') i++; // a block of code or a table is not read out
    if (i >= n) return listenEnd();
    const lead = spokenBefore(i);
    if (!titleFirst) heardUpTo(i);
    const which = voiceNow();
    const rate = rateNow();
    if (which !== VOICE.wordsFor) {
      VOICE.wordsFor = which;
      VOICE.words = false;
    } // whether a voice reports its words is learned per voice
    if (which.startsWith('c:') && VOICE.tts) {
      VOICE.words = false;
      // Claude's voice: a paragraph at a time, one line per sentence, so the highlight can follow
      const idx = [];
      for (let k = i; k < n && S.chunks[k].para === S.chunks[i].para && S.chunks[k].kind !== 'block'; k++) idx.push(k);
      if (!VOICE.lined) {
        VOICE.lined = true;
        try {
          VOICE.tts.onLine((ev) => {
            if (VOICE.on && ev && /^\d+$/.test(String(ev.id)) && S && !S.done) {
              S.onTitle = false;
              if (Number(ev.id) === S.cur) setCurrent(S.cur);
              heardUpTo(Number(ev.id));
            }
          });
        } catch (e) {
          /* the highlight then moves a paragraph at a time */
        }
      }
      try {
        const sy = synthOf();
        if (sy) sy.cancel();
      } catch (e) {
        /* fine */
      }
      const lines = lead
        .map((t, k) => ({ text: t.slice(0, 1900), id: 'lead' + k, voice: which.slice(2) }))
        .concat(
          idx.map((k) => ({ text: speakable(S.chunks[k].text).slice(0, 1900), id: String(k), voice: which.slice(2) })),
        );
      VOICE.tts.speak(lines, { rate }).then(
        () => {
          if (my !== VOICE.token || !VOICE.on) return;
          const next = idx[idx.length - 1] + 1;
          if (next >= n) listenEnd();
          else speakFrom(next);
        },
        (err) => {
          if (my !== VOICE.token) return;
          const code = err && err.code;
          if (code === 'not_granted') {
            VOICE.tts = null;
            if (synthOf()) return speakFrom(i);
          }
          listenStop(
            code === 'rate_limited' || code === 'busy'
              ? 'The voice is busy. Try again in a moment.'
              : code === 'not_granted'
                ? 'Reading aloud was turned off for this page.'
                : '',
          );
        },
      );
      return;
    }
    const sy = synthOf();
    if (!sy) return listenStop();
    const U = window.__srUtterance || window.SpeechSynthesisUtterance;
    const name = which.slice(2);
    const v = name ? deviceVoices().find((x) => x.name === name) : null;
    const texts = lead.concat([speakable(S.chunks[i].text)]); // the title or a heading first, then the sentence
    const sayNext = (k) => {
      if (my !== VOICE.token || !VOICE.on) return;
      if (k === texts.length - 1 && titleFirst) {
        S.onTitle = false;
        setCurrent(0);
        heardUpTo(0);
      }
      const u = new U(texts[k]);
      u.rate = rate;
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
      if (k === texts.length - 1)
        u.onboundary = (ev) => {
          if (
            my !== VOICE.token ||
            !VOICE.on ||
            !S ||
            (ev && ev.name && ev.name !== 'word') ||
            loadStore().follow === false
          )
            return;
          if (!VOICE.words) {
            VOICE.words = true;
            paintSweep(S.cur, false);
          }
          markSaid((Number(ev && ev.charIndex) || 0) / Math.max(1, texts[k].length));
        };
      u.onend = () => {
        if (my !== VOICE.token || !VOICE.on) return;
        if (k + 1 < texts.length) sayNext(k + 1);
        else if (i + 1 >= n) listenEnd();
        else speakFrom(i + 1);
      };
      u.onerror = (ev) => {
        if (my === VOICE.token && ev && ev.error !== 'interrupted' && ev.error !== 'canceled')
          listenStop('The device voice stopped.');
      };
      try {
        sy.speak(u);
      } catch (e) {
        listenStop();
      }
    };
    try {
      sy.cancel();
    } catch (e) {
      /* nothing was playing */
    }
    sayNext(0);
  }
  function listenToggle() {
    if (!S || S.done || S.sheet) return;
    if (VOICE.on) return listenStop();
    if (!VOICE.tts && !synthOf()) return;
    VOICE.on = true;
    closePanels();
    paintListen();
    speakFrom(S.cur);
  }
  try {
    if (window.claude && typeof window.claude.use === 'function')
      Promise.resolve(window.claude.use('tts')).then(
        (t) => {
          VOICE.tts = t || null;
          paintListen();
        },
        () => {},
      );
  } catch (e) {
    /* no Claude voice here */
  }

  /* ---------- questions about attention ---------- */
  function openSheet(title, body, buttons) {
    if (VOICE.on) listenStop();
    $('sheet-title').textContent = title;
    $('sheet-body').textContent = body;
    $('sheet-body').hidden = !body;
    $('sheet-body').classList.remove('reading');
    $('sheet-fig').hidden = true;
    $('sheet-fig').innerHTML = '';
    $('sheet-opts').hidden = true;
    $('sheet-opts').innerHTML = '';
    $('sheet-prompt').hidden = true;
    $('sheet-prompt').innerHTML = '';
    const box = $('sheet-actions');
    box.innerHTML = '';
    box.classList.toggle('one', buttons.length === 1);
    box.classList.toggle('three', buttons.length === 3);
    box.classList.toggle('stack', buttons.length > 3);
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'btn ' + (b.primary ? 'cta' : 'ghost') + (b.big ? ' tile' : '') + (b.wide ? ' wide' : '');
      el.id = b.id;
      if (b.big) {
        // a tile: one big word, with the full sentence under it
        el.dataset.glyph = b.glyph || '';
        el.innerHTML = `<b>${esc(b.big)}</b><span>${esc(b.label)}</span>`;
      } else el.textContent = b.label;
      el.addEventListener('click', b.run);
      box.appendChild(el);
    });
    $('sheet').hidden = false;
    const first = box.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
  function closeSheet() {
    S.sheet = null;
    $('sheet').hidden = true;
    $('next').focus({ preventScroll: true });
  }

  function openProbe(i, p) {
    S.lastAsk = i;
    S.lastAskFlagged = S.tracker.flagNow();
    S.nextControl = i + 8 + Math.floor(S.rng() * 7);
    S.sheet = { type: 'probe', at: i };
    const suspected = p >= D.offAt;
    openSheet('Just now, where was your mind?', '', [
      {
        id: 'ans-on',
        label: 'On the text',
        run: () => {
          S.events.push({ type: 'probe', at: i, p, suspected, answer: 'on' });
          if (suspected) S.cooldown = Math.min(24, S.cooldown * 2); // a wrong suspicion (or deliberate skimming): ask less often
          closeSheet();
          setCurrent(i + 1);
        },
      },
      {
        id: 'ans-off',
        label: 'Somewhere else',
        run: () => {
          S.events.push({ type: 'probe', at: i, p, suspected, answer: 'off' });
          offerRewind(i, i + 1);
        },
      },
    ]);
  }

  // lastRead: the latest sentence with a recorded time. resume: where to carry on if the reader declines.
  function offerRewind(lastRead, resume) {
    const found = lastRead >= 0 && S.tracker.ready ? S.tracker.rewindTarget(lastRead) : null;
    const target = found !== null ? found : Math.max(0, resume - 3);
    const k = resume - target;
    S.sheet = { type: 'rewind' };
    if (k <= 0) {
      openSheet('Noted.', 'Start this sentence again.', [
        {
          id: 'rw-stay',
          label: 'Carry on',
          primary: true,
          run: () => {
            closeSheet();
            setCurrent(resume);
          },
        },
      ]);
      return;
    }
    const body =
      found !== null
        ? `Your pace stopped following the text about ${k} ${plural(k, 'sentence', 'sentences')} ago.`
        : `The timings show nothing unusual, so this is a guess: ${k} ${plural(k, 'sentence', 'sentences')} back.`;
    const buttons = [
      {
        id: 'rw-back',
        label: 'Take me back',
        primary: true,
        run: () => {
          S.events.push({ type: 'rewind', from: resume, to: target, found: found !== null });
          closeSheet();
          setCurrent(target);
        },
      },
      {
        id: 'rw-stay',
        label: 'Keep going',
        run: () => {
          closeSheet();
          setCurrent(resume);
        },
      },
    ];
    if (claudeOK) {
      buttons.push({
        id: 'rw-explain',
        label: 'Tell me that part another way',
        run: () => {
          const idx = [];
          for (let j = target; j < resume; j++) idx.push(j);
          S.events.push({ type: 'rephrase', at: target, n: idx.length });
          openExplain(idx, 'stretch', () => {
            closeSheet();
            setCurrent(resume);
          });
        },
      });
    }
    openSheet('Go back to where you lost it?', body, buttons);
  }

  function onDrifted() {
    if (!S || S.done || S.sheet) return;
    const lastRead = S.maxSeen;
    let noticed = false;
    if (S.tracker.ready && lastRead >= 0) {
      const f = S.tracker.compute().filtered;
      for (let j = Math.max(0, lastRead - 3); j <= lastRead; j++) if (f[j] >= D.offAt) noticed = true;
    }
    S.events.push({ type: 'self', at: S.cur, noticed, ready: S.tracker.ready });
    S.lastAsk = Math.max(S.lastAsk, lastRead);
    S.lastAskFlagged = true;
    offerRewind(lastRead, S.cur);
  }

  function onStop() {
    if (!S || S.done) return show('home');
    if (S.sheet) {
      S.sheet = null;
      $('sheet').hidden = true;
    }
    if (
      S.maxSeen >= 0 &&
      (S.source === 'ask' || S.source === 'chat' || S.source === 'paper' || S.full || S.tracker.validCount >= 8)
    )
      finish();
    else {
      S = null;
      show('home');
      renderExample();
    }
  }

  /* ---------- another wording, from Claude ---------- */
  function onHelp() {
    if (!S || S.done || S.sheet || !claudeOK) return;
    if (S.onTitle) {
      S.onTitle = false;
      setCurrent(0);
    } // Help is about the text, so step off the title first
    const i = S.cur;
    S.untimed.add(i); // time spent in this menu is not reading time
    S.sheet = { type: 'help' };
    const back = () => {
      closeSheet();
      setCurrent(i);
    };
    const para = S.chunks.filter((c) => c.para === S.chunks[i].para).map((c) => c.i);
    const many = para.length > 1;
    const b = [
      {
        id: 'simpler',
        big: 'Simpler',
        glyph: 'a',
        label: many ? 'Say this paragraph more simply' : 'Say this sentence more simply',
        run: () => openAsk(i, para, 'simpler', back),
      },
      {
        id: 'explain',
        big: 'Explain',
        glyph: '?',
        label: many ? 'Explain this paragraph' : 'Explain this sentence',
        run: () => openAsk(i, para, 'explain', back),
      },
      {
        id: 'rewrite',
        big: 'Rewrite',
        glyph: '¶',
        label: many ? 'Rewrite this paragraph clearly' : 'Rewrite this sentence clearly',
        run: () => openAsk(i, para, 'rewrite', back),
      },
      {
        id: 'fig',
        big: 'Draw',
        glyph: '◇',
        label: para.length > 1 ? 'Draw this paragraph' : 'Draw this sentence',
        run: () => openFigure(i, para, back),
      },
    ];
    if (S.full)
      b.push({
        id: 'full-text',
        big: 'Full text',
        glyph: '1',
        wide: true,
        label: 'Bring back the full text',
        run: () => {
          const f = S.full;
          $('sheet').hidden = true;
          startSession(f.text, f.title, f.ask, f.source, f.note);
        },
      });
    else
      b.push({
        id: 'shorter',
        big: 'Shorten',
        glyph: '½',
        wide: true,
        label: 'Shorten the whole text',
        run: () => openShorten(back),
      });
    b.push({ id: 'help-close', label: 'Back to the text', run: back });
    openSheet('What would help here?', '', b);
  }

  /* ---------- a figure of a sentence or a paragraph, described by Claude and drawn here ---------- */
  const figNum = (v) =>
    Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v * 10) / 10) : String(Math.round(v * 100) / 100);
  function figureHTML(f, scope) {
    const item = (x) => `<li><b>${esc(x.label)}</b>${x.note ? `<span>${esc(x.note)}</span>` : ''}</li>`;
    let h = '<figure class="fig">';
    if (f.kind === 'flow') h += `<ol class="fig-flow">${f.items.map(item).join('')}</ol>`;
    else if (f.kind === 'parts')
      h += `<div class="fig-whole">${esc(f.whole)}</div><ul class="fig-parts">${f.items.map(item).join('')}</ul>`;
    else if (f.kind === 'table')
      h += `<div class="fig-table"><table><thead><tr>${f.columns.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${f.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    else if (f.kind === 'bars') {
      const max = Math.max(...f.items.map((x) => x.value));
      h += `<div class="fig-bars">${f.items.map((x) => `<span>${esc(x.label)}</span><span class="track"><span class="bar" style="display:block;width:${((100 * x.value) / max).toFixed(1)}%"></span></span><span class="val">${esc(figNum(x.value))}${f.unit ? (/^[%°]/.test(f.unit) ? '' : ' ') + esc(f.unit) : ''}</span>`).join('')}</div>`;
    } else if (f.kind === 'diagram') h += `<div class="fig-diagram">${f.svg}</div>`;
    else
      h += `<div class="fig-compare">${f.sides.map((sd) => `<div class="fig-side"><h3>${esc(sd.title)}</h3><ul>${sd.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`).join('')}</div>`;
    return h + '</figure>';
  }

  // Pinch to zoom, drag to move, inside the box that holds a figure. Buttons do the same for a mouse or a keyboard.
  function attachZoom(box, inner) {
    const Z = { s: 1, x: 0, y: 0 };
    const pts = new Map();
    let start = null;
    let lastTap = 0;
    let multi = false; // two fingers have been down in this gesture: its end is not a tap
    const size = () => ({
      bw: box.clientWidth,
      bh: box.clientHeight,
      cw: inner.offsetWidth * Z.s,
      ch: inner.offsetHeight * Z.s,
    });
    const apply = () => {
      const { bw, bh, cw, ch } = size();
      Z.x = cw <= bw ? (bw - cw) / 2 : clamp(Z.x, bw - cw, 0);
      Z.y = ch <= bh ? 0 : clamp(Z.y, bh - ch, 0);
      inner.style.transform = `translate(${Z.x.toFixed(1)}px, ${Z.y.toFixed(1)}px) scale(${Z.s.toFixed(3)})`;
      box.dataset.scale = Z.s.toFixed(2);
      box.dataset.x = Z.x.toFixed(0);
      box.dataset.y = Z.y.toFixed(0);
    };
    const zoomAt = (s, px, py) => {
      s = clamp(s, 0.5, 8);
      Z.x = px - (px - Z.x) * (s / Z.s);
      Z.y = py - (py - Z.y) * (s / Z.s);
      Z.s = s;
      apply();
    };
    const local = (e) => {
      const r = box.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const begin = () => {
      const p = Array.from(pts.values());
      start =
        p.length === 2
          ? {
              s: Z.s,
              x: Z.x,
              y: Z.y,
              d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1,
              mx: (p[0].x + p[1].x) / 2,
              my: (p[0].y + p[1].y) / 2,
            }
          : p.length === 1
            ? { s: Z.s, x: Z.x, y: Z.y, px: p[0].x, py: p[0].y }
            : null;
    };
    box.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, local(e));
      try {
        box.setPointerCapture(e.pointerId);
      } catch (err) {
        /* fine without it */
      }
      if (pts.size > 1) multi = true;
      begin();
    });
    box.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !start) return;
      pts.set(e.pointerId, local(e));
      const p = Array.from(pts.values());
      if (p.length === 2 && start.d) {
        const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const mx = (p[0].x + p[1].x) / 2;
        const my = (p[0].y + p[1].y) / 2;
        const s = clamp(start.s * (d / start.d), 0.5, 8);
        Z.x = mx - (start.mx - start.x) * (s / start.s);
        Z.y = my - (start.my - start.y) * (s / start.s);
        Z.s = s;
        apply();
      } else if (p.length === 1 && start.px !== undefined) {
        Z.x = start.x + p[0].x - start.px;
        Z.y = start.y + p[0].y - start.py;
        apply();
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const was = pts.size;
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (was === 1 && !multi && start && start.px !== undefined && Math.hypot(p.x - start.px, p.y - start.py) < 6) {
        // a tap: two in a row put it back
        const t = Date.now();
        if (t - lastTap < 350) {
          Z.s = 1;
          Z.x = 0;
          Z.y = 0;
          apply();
          lastTap = 0;
        } else lastTap = t;
      }
      if (!pts.size) multi = false;
      begin();
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = local(e);
        zoomAt(Z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y);
      },
      { passive: false },
    );
    const fit = () => {
      box.style.height = Math.max(120, Math.min(inner.offsetHeight, Math.round(window.innerHeight * 0.44))) + 'px';
      apply();
    };
    fit();
    return {
      in: () => zoomAt(Z.s * 1.4, box.clientWidth / 2, box.clientHeight / 2),
      out: () => zoomAt(Z.s / 1.4, box.clientWidth / 2, box.clientHeight / 2),
      reset: () => {
        Z.s = 1;
        Z.x = 0;
        Z.y = 0;
        apply();
      },
      fit,
    };
  }

  // The diagram library is large, so it is fetched only when a diagram is first drawn.
  let mermaidReady = null;
  let figCount = 0;
  function loadMermaid() {
    if (!mermaidReady) {
      mermaidReady = new Promise((done, fail) => {
        if (window.mermaid) return done(window.mermaid);
        const sc = document.createElement('script');
        sc.src = new URL('mermaid.min.js', document.baseURI).href;
        sc.onload = () => (window.mermaid ? done(window.mermaid) : fail(new Error('no library')));
        sc.onerror = () => {
          mermaidReady = null;
          fail(new Error('The diagram library did not load.'));
        };
        document.head.appendChild(sc);
      });
    }
    return mermaidReady;
  }
  async function drawDiagram(code) {
    const mermaid = await loadMermaid();
    const css = getComputedStyle(document.querySelector('#sheet .sheet-card') || document.documentElement); // the sheet wears the colours the other way round
    const v = (n) => css.getPropertyValue(n).trim();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      fontFamily: v('--font-ui'),
      themeVariables: {
        primaryColor: v('--surface'),
        primaryTextColor: v('--ink'),
        primaryBorderColor: v('--ink'),
        lineColor: v('--ink'),
        secondaryColor: v('--paper'),
        tertiaryColor: v('--paper'),
        textColor: v('--ink'),
        mainBkg: v('--surface'),
        noteBkgColor: '#FFE14D',
        noteTextColor: '#15181D',
        noteBorderColor: '#15181D',
        actorBkg: v('--surface'),
        actorBorder: v('--ink'),
        actorTextColor: v('--ink'),
        signalColor: v('--ink'),
        signalTextColor: v('--ink'),
        labelBoxBkgColor: v('--paper'),
        labelTextColor: v('--ink'),
        edgeLabelBackground: v('--surface'),
        fontSize: '15px',
      },
    });
    const id = 'srfig' + ++figCount;
    try {
      await mermaid.parse(code);
      const out = await mermaid.render(id, code);
      return out.svg;
    } finally {
      for (const junk of document.querySelectorAll('#' + id + ', #d' + id))
        if (!junk.closest('#sheet-fig')) junk.remove(); // what a failed drawing leaves behind
    }
  }

  // The kinds of figure a reader can ask for. "Best fit" leaves the choice to Claude.
  // m: the word a Mermaid diagram of this kind starts with. eg: a small example of its syntax, shown to Claude.
  const FORM = {
    table:
      '{"kind":"table","title":"...","columns":["..."],"rows":[["..."]]} Two to four columns, at most eight rows, short cells.',
    bars: '{"kind":"bars","title":"...","unit":"...","items":[{"label":"...","value":0}]} Numbers for two to eight things on one scale. Values are plain numbers.',
    flow: '{"kind":"flow","title":"...","items":[{"label":"...","note":"..."}]} Two to six steps, in order, with no branches.',
    parts:
      '{"kind":"parts","title":"...","whole":"...","items":[{"label":"...","note":"..."}]} One thing and its two to six parts, kinds or examples.',
    compare:
      '{"kind":"compare","title":"...","sides":[{"title":"...","points":["..."]},{"title":"...","points":["..."]}]} Exactly two sides, one to four points each.',
  };
  const FIG_KINDS = [
    { id: 'auto', label: 'Best fit', top: true },
    {
      id: 'sequence',
      label: 'Sequence',
      top: true,
      m: 'sequenceDiagram',
      use: 'who sends or does what to whom, in order',
      eg: 'sequenceDiagram\n  Reader->>Page: tap Next\n  Page-->>Reader: next sentence',
    },
    {
      id: 'class',
      label: 'Class',
      top: true,
      m: 'classDiagram',
      use: 'kinds of things, what they hold and how they relate',
      eg: 'classDiagram\n  class Session {\n    +chunks\n    +record()\n  }\n  Session --> Tracker : uses',
    },
    {
      id: 'flowchart',
      label: 'Flowchart',
      top: true,
      m: 'flowchart TD',
      use: 'steps with branches or loops',
      eg: 'flowchart TD\n  A[Start] --> B{Enough data?}\n  B -->|yes| C[Fit the model]\n  B -->|no| A',
    },
    {
      id: 'state',
      label: 'States',
      top: true,
      m: 'stateDiagram-v2',
      use: 'states and what moves between them',
      eg: 'stateDiagram-v2\n  [*] --> Reading\n  Reading --> Drifting: attention leaves\n  Drifting --> Reading: notices',
    },
    { id: 'table', label: 'Table', top: true, use: 'several things compared on the same points, or a list of values' },
    { id: 'bars', label: 'Bar chart', top: true, use: 'numbers for a few things on one scale' },
    { id: 'flow', label: 'Steps', use: 'one thing simply leading to the next' },
    { id: 'parts', label: 'Parts', use: 'one thing and its parts, kinds or examples' },
    { id: 'compare', label: 'Two sides', use: 'two things set against each other' },
    {
      id: 'er',
      label: 'Entities',
      m: 'erDiagram',
      use: 'records and how they link',
      eg: 'erDiagram\n  READER ||--o{ NOTE : marks\n  NOTE {\n    string text\n  }',
    },
    {
      id: 'mindmap',
      label: 'Mind map',
      m: 'mindmap',
      use: 'one topic with branches',
      eg: 'mindmap\n  root((Reading))\n    Pace\n    Notes',
    },
    {
      id: 'timeline',
      label: 'Timeline',
      m: 'timeline',
      use: 'dated events in order',
      eg: 'timeline\n  title Studies\n  2011 : First lab study\n  2015 : First detector',
    },
    {
      id: 'journey',
      label: 'Journey',
      m: 'journey',
      use: 'the steps someone goes through and how each feels, scored 1 to 5',
      eg: 'journey\n  title Reading a paper\n  section Start\n    Open the page: 5: Reader\n    Find the method: 2: Reader',
    },
    {
      id: 'gantt',
      label: 'Gantt',
      m: 'gantt',
      use: 'tasks with start dates and lengths',
      eg: 'gantt\n  title Study plan\n  dateFormat YYYY-MM-DD\n  section Data\n  Collect :a1, 2024-01-01, 30d\n  Analyse :after a1, 20d',
    },
    {
      id: 'pie',
      label: 'Pie',
      m: 'pie',
      use: 'shares of one whole',
      eg: 'pie title Time on task\n  "On task" : 70\n  "Off task" : 30',
    },
    {
      id: 'line',
      label: 'Line chart',
      m: 'xychart-beta',
      use: 'a number that changes across ordered points',
      eg: 'xychart-beta\n  title "Recall by week"\n  x-axis [w1, w2, w3]\n  y-axis "Recall" 0 --> 100\n  line [91, 85, 82]',
    },
    {
      id: 'quadrant',
      label: 'Quadrant',
      m: 'quadrantChart',
      use: 'things placed on two scales, each point between 0 and 1',
      eg: 'quadrantChart\n  title Cost and accuracy\n  x-axis Cheap --> Costly\n  y-axis Rough --> Exact\n  quadrant-1 Costly and exact\n  quadrant-2 Cheap and exact\n  quadrant-3 Cheap and rough\n  quadrant-4 Costly and rough\n  Timing: [0.2, 0.5]\n  Eye tracking: [0.9, 0.9]',
    },
    {
      id: 'radar',
      label: 'Radar',
      m: 'radar-beta',
      use: 'two or three things scored on the same few measures',
      eg: 'radar-beta\n  axis a["Speed"], b["Cost"], c["Accuracy"]\n  curve x["Timing"]{4, 5, 2}\n  curve y["Eye tracking"]{3, 1, 5}',
    },
    {
      id: 'sankey',
      label: 'Sankey',
      m: 'sankey-beta',
      use: 'amounts flowing from sources to targets, one "source,target,amount" per line after a blank line',
      eg: 'sankey-beta\n\nReaders,On task,70\nReaders,Off task,30',
    },
    {
      id: 'treemap',
      label: 'Treemap',
      m: 'treemap-beta',
      use: 'a whole split into sized parts',
      eg: 'treemap-beta\n"Costs"\n    "Staff": 60\n    "Tools": 40',
    },
    {
      id: 'architecture',
      label: 'Architecture',
      m: 'architecture-beta',
      use: 'services, where they sit and what connects them',
      eg: 'architecture-beta\n  group api(cloud)[API]\n  service db(database)[Database] in api\n  service server(server)[Server] in api\n  db:L -- R:server',
    },
    {
      id: 'block',
      label: 'Blocks',
      m: 'block-beta',
      use: 'named blocks laid out in columns',
      eg: 'block-beta\n  columns 3\n  a["Page"] b["Model"] c["Store"]',
    },
    {
      id: 'c4',
      label: 'C4 context',
      m: 'C4Context',
      use: 'people and systems and who uses what',
      eg: 'C4Context\n  title Reader system\n  Person(a, "Reader")\n  System(b, "Page")\n  Rel(a, b, "uses")',
    },
    {
      id: 'git',
      label: 'Git graph',
      m: 'gitGraph',
      use: 'commits, branches and merges',
      eg: 'gitGraph\n  commit\n  branch dev\n  commit\n  checkout main\n  merge dev',
    },
    {
      id: 'requirement',
      label: 'Requirements',
      m: 'requirementDiagram',
      use: 'requirements and what satisfies them',
      eg: 'requirementDiagram\n  requirement fast {\n    id: 1\n    text: answers quickly\n    risk: low\n    verifymethod: test\n  }\n  element page {\n    type: app\n  }\n  page - satisfies -> fast',
    },
    {
      id: 'kanban',
      label: 'Kanban',
      m: 'kanban',
      use: 'items sorted into columns',
      eg: 'kanban\n  Todo\n    [Write tests]\n  Done\n    [Read the paper]',
    },
  ];

  // The whole request for a figure, as plain text. This is what the reader sees, can edit, and what is sent.
  function figurePrompt(chunks, idx, kind) {
    const from = idx[0];
    const to = idx[idx.length - 1];
    const lines = [
      'Turn the passage below into one small figure for a phone screen. Reply with one JSON object and nothing else.',
    ];
    if (kind.id === 'auto') {
      lines.push(
        'Choose the form that makes the passage easiest to understand:',
        '- {"kind":"diagram","title":"...","code":"..."} a Mermaid diagram. Start the code with the word for the kind that fits: ' +
          FIG_KINDS.filter((k) => k.m)
            .map((k) => k.m + ' (' + k.use + ')')
            .join('; ') +
          '.',
        ...['table', 'bars', 'flow', 'parts', 'compare'].map(
          (id) => '- ' + FORM[id] + ' For ' + FIG_KINDS.find((k) => k.id === id).use + '.',
        ),
        '- {"kind":"none","why":"..."} when the passage is a single plain statement that a figure would not make clearer.',
      );
    } else if (kind.m) {
      lines.push(
        'The reader asked for this kind of figure: ' + kind.label + ', for ' + kind.use + '.',
        '- {"kind":"diagram","title":"...","code":"..."} where code is a Mermaid diagram that starts with ' +
          kind.m +
          '. An example of the syntax:',
        kind.eg
          .split('\n')
          .map((l) => '    ' + l)
          .join('\n'),
        '- {"kind":"none","why":"..."} only if the passage truly cannot be shown this way. Say why in a few words.',
      );
    } else {
      lines.push(
        'The reader asked for this kind of figure: ' + kind.label + ', for ' + kind.use + '.',
        '- ' + FORM[kind.id],
        '- {"kind":"none","why":"..."} only if the passage truly cannot be shown this way. Say why in a few words.',
      );
    }
    lines.push(
      'Rules: keep it small, at most ten boxes or twelve lines of content. A label is at most six words. A title is at most eight words.',
      'In Mermaid use plain syntax only: no styling, no click lines, no HTML, no comments.',
      'Use only what the passage says, in its own terms. Do not add facts, steps, numbers or examples.',
      '',
      'What came just before, for context only:',
      chunks
        .slice(Math.max(0, from - 3), from)
        .map((c) => c.text)
        .join(' ') || '(this is the start of the text)',
      '',
      'Passage:',
      chunks
        .slice(from, to + 1)
        .map((c) => c.text)
        .join(' '),
    );
    return lines.join('\n');
  }
  async function figureSpec(prompt, signal, retry, tier) {
    const sample = await sampleFn();
    if (!sample) throw { code: 'unavailable' };
    const text = retry
      ? prompt +
        '\n\nYour last reply was a Mermaid diagram that could not be drawn (' +
        String(retry).slice(0, 200) +
        '). Send it again in correct Mermaid, or choose a simpler form.'
      : prompt;
    const res = await sample(text, { modelTier: tier || 'default', signal });
    claudeUsed = true;
    const f = C.parseFigure(res && typeof res.text === 'string' ? res.text : '');
    if (f) f.model = modelOf(res);
    return f;
  }
  // A figure ready to show. A diagram that will not draw is asked for once more, with the reason.
  async function figureReady(prompt, signal, tier) {
    let f = await figureSpec(prompt, signal, null, tier);
    for (let tries = 0; f && f.kind === 'diagram'; tries++) {
      try {
        f.svg = await drawDiagram(f.code);
        return f;
      } catch (err) {
        if (tries >= 1 || signal.aborted) throw { message: 'the diagram Claude described could not be drawn' };
        f = await figureSpec(prompt, signal, (err && err.message) || 'syntax error', tier);
      }
    }
    return f;
  }

  // Draw: choose what to draw and in which form, see the request and change it if you like, then send it.
  // It starts on the whole paragraph (the sentence, when it stands alone) and on "Best fit". Nothing is sent until you press Send.
  function openFigure(at, para, after) {
    const ctl = new AbortController();
    const F = {
      scope: para.length > 1 ? 'paragraph' : 'sentence',
      kind: 'auto',
      more: false,
      prompt: '',
      done: new Map(),
      run: 0,
      zoom: null,
    };
    S.sheet = { type: 'figure' };
    openSheet('', '', [
      {
        id: 'fig-close',
        label: 'Back to the text',
        run: () => {
          ctl.abort();
          after();
        },
      },
    ]);
    const live = () => S && S.sheet && S.sheet.type === 'figure' && !ctl.signal.aborted;
    const kindNow = () => FIG_KINDS.find((k) => k.id === F.kind);
    const idxNow = () => (F.scope === 'paragraph' ? para : [at]);
    const paintOpts = () => {
      const seg = (attr, id, label, on) =>
        `<button class="seg" type="button" data-${attr}="${id}" aria-pressed="${on}">${esc(label)}</button>`;
      let h = '';
      if (para.length > 1)
        h += `<div class="row" role="group" aria-label="What to draw">${seg('scope', 'paragraph', 'The paragraph', F.scope === 'paragraph')}${seg('scope', 'sentence', 'This sentence', F.scope === 'sentence')}</div>`;
      const shown = FIG_KINDS.filter((k) => F.more || k.top || k.id === F.kind);
      h +=
        `<div class="row${F.more ? ' wrap' : ''}" role="group" aria-label="Kind of figure">${shown.map((k) => seg('kind', k.id, k.label, F.kind === k.id)).join('')}` +
        `<button class="seg" type="button" data-more="1" aria-expanded="${F.more}">${F.more ? 'Fewer kinds' : `More kinds (${FIG_KINDS.length - FIG_KINDS.filter((k) => k.top).length})`}</button></div>`;
      h += tierRowHTML(tierFor('draw', 'default'));
      $('sheet-opts').innerHTML = h;
      $('sheet-opts').hidden = false;
    };
    const compose = (note) => {
      F.run++;
      F.zoom = null;
      $('sheet-title').textContent = 'Draw ' + (F.scope === 'paragraph' ? 'this paragraph' : 'this sentence');
      $('sheet-body').hidden = true;
      $('sheet-fig').hidden = true;
      $('sheet-fig').innerHTML = '';
      paintOpts();
      $('sheet-prompt').innerHTML =
        `<p class="msg" id="fig-msg" role="status">${esc(note || '')}</p>` +
        '<label for="fig-prompt">This is what will be sent to Claude. You can change it. The reply has to stay in the JSON forms it names, or the page cannot draw it.</label>' +
        '<textarea id="fig-prompt" spellcheck="false"></textarea>' +
        '<div class="actions"><button class="btn cta" type="button" id="fig-send">Send to Claude</button><button class="btn ghost" type="button" id="fig-reset">Reset the prompt</button></div>';
      $('fig-prompt').value = F.prompt;
      $('sheet-prompt').hidden = false;
    };
    const fresh = () => {
      F.prompt = figurePrompt(S.chunks, idxNow(), kindNow());
    };
    const showFig = (f) => {
      const k = kindNow();
      if (!f)
        return compose(
          'Claude did not send back something that could be drawn. Change the kind or the prompt and send again.',
        );
      if (f.kind === 'none')
        return compose(
          (F.kind === 'auto'
            ? 'Claude found nothing here that a figure would make clearer.'
            : 'Claude could not show this as: ' + k.label + '.') + (f.why ? ' ' + f.why : ''),
        );
      $('sheet-prompt').hidden = true;
      $('sheet-body').hidden = true;
      $('sheet-title').textContent = f.title || 'This ' + F.scope + ' as a figure';
      $('sheet-fig').innerHTML =
        `<div class="zoombox" id="fig-zoombox"><div class="zoominner" id="fig-zoominner">${figureHTML(f, F.scope)}</div></div>` +
        '<div class="zoombar"><button type="button" id="z-out" aria-label="Zoom out">−</button><button type="button" id="z-in" aria-label="Zoom in">+</button><button type="button" id="z-reset">Reset</button><button type="button" id="fig-edit">Edit the prompt</button><span>Pinch to zoom, drag to move.</span></div>' +
        `<p class="by" style="color:var(--muted);font-size:0.84rem;margin:8px 0 0">Claude's reading of this ${F.scope}, drawn here. It can leave things out.${f.model ? ' Answered by ' + esc(f.model) + '.' : ''}</p>`;
      $('sheet-fig').hidden = false;
      F.zoom = attachZoom($('fig-zoombox'), $('fig-zoominner'));
    };
    const send = () => {
      const text = $('fig-prompt').value.trim();
      if (!text) {
        $('fig-msg').textContent = 'There is nothing to send. Reset the prompt to get it back.';
        return;
      }
      F.prompt = text;
      const tier = tierFor('draw', 'default');
      const key = tier + '\n' + text;
      if (F.done.has(key)) return showFig(F.done.get(key)); // the same request, to the same class of model, was already answered in this sheet
      const mine = ++F.run;
      $('sheet-prompt').hidden = true;
      $('sheet-body').hidden = false;
      $('sheet-body').classList.remove('reading');
      $('sheet-body').textContent =
        F.kind === 'auto'
          ? 'Claude is working out the best way to show it.'
          : 'Claude is drawing it as: ' + kindNow().label + '.';
      figureReady(text, ctl.signal, tier)
        .then((f) => {
          if (!live()) return;
          if (f && f.kind !== 'none') {
            S.figured.add(at);
            S.events.push({ type: 'figure', at, n: idxNow().length, kind: f.kind === 'diagram' ? f.type : f.kind });
            F.done.set(key, f);
          }
          if (mine === F.run) showFig(f);
        })
        .catch((err) => {
          if (live() && mine === F.run) compose(claudeError(err) + ' Change the kind or the prompt and send again.');
        });
    };
    $('sheet-opts').onclick = (e) => {
      const b = e.target.closest('.seg');
      if (!b || !live()) return;
      if (b.dataset.more) {
        F.more = !F.more;
        return paintOpts();
      }
      if (b.dataset.tier) {
        setTier('draw', b.dataset.tier);
        return paintOpts();
      }
      if (b.dataset.scope) F.scope = b.dataset.scope;
      else F.kind = b.dataset.kind;
      fresh(); // a new choice writes the prompt again
      compose();
    };
    $('sheet-prompt').onclick = (e) => {
      if (!live()) return;
      if (e.target.id === 'fig-send') send();
      else if (e.target.id === 'fig-reset') {
        fresh();
        $('fig-prompt').value = F.prompt;
        $('fig-msg').textContent = '';
      }
    };
    $('sheet-fig').onclick = (e) => {
      if (!live() || !F.zoom) return;
      if (e.target.id === 'z-in') F.zoom.in();
      else if (e.target.id === 'z-out') F.zoom.out();
      else if (e.target.id === 'z-reset') F.zoom.reset();
      else if (e.target.id === 'fig-edit') compose();
    };
    fresh();
    compose();
  }

  /* ---------- the whole text at about half the length ---------- */
  async function shorten(text, onText, signal) {
    const sample = await sampleFn();
    if (!sample) throw { code: 'unavailable' };
    const prompt = [
      'Rewrite the text below at about half its length, for someone reading one sentence at a time on a phone.',
      '- Keep the main point, the order of ideas, and every number, name and instruction the reader needs.',
      '- Cut repetition, asides and extra examples first. Add nothing that is not in the text.',
      '- One idea per sentence, 8 to 25 words. Short paragraphs with a blank line between them.',
      '- Keep headings (lines that start with #) where the text has them. Keep fenced code blocks unchanged.',
      '- No preamble and no closing remark. Output only the shorter text.',
      '',
      'Text:',
      text,
    ].join('\n');
    const res = await sample(prompt, {
      modelTier: 'default',
      signal,
      onText: (ev) => {
        if (ev && typeof ev.text === 'string') onText(ev.text);
      },
    });
    claudeUsed = true;
    if (res && res.truncated) throw { message: 'the text is too long to shorten in one go' };
    return res && typeof res.text === 'string' ? res.text.trim() : '';
  }

  function openShorten(after) {
    const ctl = new AbortController();
    const old = S;
    S.sheet = { type: 'shorten' };
    const wait = 'Claude is writing a version about half as long.';
    openSheet('Shortening the whole text', wait, [
      {
        id: 'sh-cancel',
        label: 'Keep the full text',
        primary: true,
        run: () => {
          ctl.abort();
          after();
        },
      },
    ]);
    const live = () => S === old && S.sheet && S.sheet.type === 'shorten' && !ctl.signal.aborted;
    shorten(
      old.text,
      (t) => {
        if (live()) $('sheet-body').textContent = wait + ' ' + t.split(/\s+/).filter(Boolean).length + ' words so far.';
      },
      ctl.signal,
    )
      .then((t) => {
        if (!live()) return;
        const before = old.chunks.length;
        if (!t || C.segment(t).length >= before) {
          $('sheet-body').textContent = 'Claude did not come back with a shorter version. The full text is still here.';
          return;
        }
        const full = { text: old.text, title: old.title, ask: old.ask, source: old.source, note: old.note };
        const r = startSession(t, old.title, old.ask, old.source, '', { full, before });
        if (r.error !== undefined) {
          $('sheet-body').textContent = 'Claude did not come back with a shorter version. The full text is still here.';
          return;
        }
        $('sheet').hidden = true;
      })
      .catch((err) => {
        if (live()) $('sheet-body').textContent = claudeError(err);
      });
  }

  function openExplain(idx, scope, after) {
    const ctl = new AbortController();
    S.sheet = { type: 'explain' };
    openSheet(
      scope === 'explain' ? 'What this is saying' : 'Another way to say it',
      scope === 'explain' ? 'Claude is explaining it.' : 'Claude is rewording it.',
      [
        {
          id: 'ex-close',
          label: 'Back to the text',
          primary: true,
          run: () => {
            ctl.abort();
            after();
          },
        },
      ],
    );
    const live = () => S && S.sheet && S.sheet.type === 'explain' && !ctl.signal.aborted;
    const put = (t) => {
      if (live() && t) {
        $('sheet-body').classList.add('reading');
        $('sheet-body').textContent = t;
      }
    };
    rephrase(S.chunks, idx, scope, put, ctl.signal)
      .then(put)
      .catch((err) => {
        if (!live()) return;
        $('sheet-body').classList.remove('reading');
        $('sheet-body').textContent = claudeError(err);
      });
  }

  // Simpler, Explain, Rewrite: choose the paragraph or the one sentence, see the request and the model it goes to,
  // change either if you like, then send. Nothing is sent until you press Send.
  function openAsk(at, para, kind0, after) {
    const ctl = new AbortController();
    const many = para.length > 1;
    const A = {
      scope: many && loadStore().helpScope !== 'sentence' ? 'paragraph' : 'sentence',
      kind: kind0,
      prompt: '',
      run: 0,
      done: new Map(),
    };
    S.sheet = { type: 'ask' };
    openSheet('', '', [
      {
        id: 'ex-close',
        label: 'Back to the text',
        run: () => {
          ctl.abort();
          after();
        },
      },
    ]);
    const live = () => S && S.sheet && S.sheet.type === 'ask' && !ctl.signal.aborted;
    const idxNow = () => (A.scope === 'paragraph' ? para : [at]);
    const tierNow = () => tierFor(A.kind, ASK[A.kind].tier);
    const seg = (attr, id, label, on) =>
      `<button class="seg" type="button" data-${attr}="${id}" aria-pressed="${on}">${esc(label)}</button>`;
    const paintOpts = () => {
      let h = '';
      if (many)
        h += `<div class="row" role="group" aria-label="What to rework">${seg('scope', 'paragraph', 'The paragraph', A.scope === 'paragraph')}${seg('scope', 'sentence', 'This sentence', A.scope === 'sentence')}</div>`;
      h += `<div class="row" role="group" aria-label="What to do with it">${Object.keys(ASK)
        .map((k) => seg('ask', k, ASK[k].label, A.kind === k))
        .join('')}</div>`;
      h += tierRowHTML(tierNow());
      $('sheet-opts').innerHTML = h;
      $('sheet-opts').hidden = false;
    };
    const fresh = () => {
      A.prompt = helpPrompt(A.kind, S.chunks, idxNow(), A.scope);
    };
    const compose = (note) => {
      A.run++;
      $('sheet-title').textContent =
        ASK[A.kind].label + ': ' + (A.scope === 'paragraph' ? 'this paragraph' : 'this sentence');
      $('sheet-body').hidden = true;
      $('sheet-fig').hidden = true;
      $('sheet-fig').innerHTML = '';
      paintOpts();
      $('sheet-prompt').innerHTML =
        `<p class="msg" id="ask-msg" role="status">${esc(note || '')}</p>` +
        '<label for="ask-prompt">This is what will be sent to Claude. You can change it.</label>' +
        '<textarea id="ask-prompt" spellcheck="false"></textarea>' +
        '<div class="actions"><button class="btn cta" type="button" id="ask-send">Send to Claude</button><button class="btn ghost" type="button" id="ask-reset">Reset the prompt</button></div>';
      $('ask-prompt').value = A.prompt;
      $('sheet-prompt').hidden = false;
    };
    const showAnswer = (r, streaming) => {
      $('sheet-prompt').hidden = true;
      $('sheet-title').textContent = ASK[A.kind].title;
      $('sheet-body').hidden = false;
      $('sheet-body').classList.add('reading');
      $('sheet-body').textContent = r.text;
      if (streaming) return;
      $('sheet-fig').innerHTML =
        `<div class="zoombar"><button type="button" id="ask-edit">Edit the prompt</button><span id="ask-model">${r.model ? 'Answered by ' + esc(r.model) + '.' : "Sent to Claude's " + esc(TIER_WORD[r.tier]) + ' model. This view did not report its name.'}</span></div>`;
      $('sheet-fig').hidden = false;
    };
    const send = () => {
      const text = $('ask-prompt').value.trim();
      if (!text) {
        $('ask-msg').textContent = 'There is nothing to send. Reset the prompt to get it back.';
        return;
      }
      A.prompt = text;
      const tier = tierNow();
      const key = tier + '\n' + text;
      if (A.done.has(key)) return showAnswer(A.done.get(key)); // the same request, to the same class of model, was already answered here
      const mine = ++A.run;
      $('sheet-prompt').hidden = true;
      $('sheet-fig').hidden = true;
      $('sheet-title').textContent = ASK[A.kind].title;
      $('sheet-body').hidden = false;
      $('sheet-body').classList.remove('reading');
      $('sheet-body').textContent = ASK[A.kind].wait;
      S.rephrased.add(at);
      S.events.push({ type: A.kind === 'simpler' ? 'rephrase' : A.kind, at, n: idxNow().length });
      askText(
        text,
        tier,
        (t) => {
          if (live() && mine === A.run && t) showAnswer({ text: t }, true);
        },
        ctl.signal,
      )
        .then((r) => {
          if (!live()) return;
          r.tier = tier;
          if (r.text) A.done.set(key, r);
          if (mine !== A.run) return;
          if (!r.text) return compose('Claude sent back nothing. Change the prompt or the model and send again.');
          showAnswer(r);
        })
        .catch((err) => {
          if (live() && mine === A.run) compose(claudeError(err) + ' Change the prompt or the model and send again.');
        });
    };
    $('sheet-opts').onclick = (e) => {
      const b = e.target.closest('.seg');
      if (!b || !live()) return;
      if (b.dataset.tier) {
        setTier(A.kind, b.dataset.tier);
        return paintOpts();
      } // the prompt stays as you left it
      if (b.dataset.scope) {
        A.scope = b.dataset.scope;
        loadStore().helpScope = A.scope;
        saveStore();
      } else A.kind = b.dataset.ask;
      fresh(); // a new choice writes the prompt again
      compose();
    };
    $('sheet-prompt').onclick = (e) => {
      if (!live()) return;
      if (e.target.id === 'ask-send') send();
      else if (e.target.id === 'ask-reset') {
        fresh();
        $('ask-prompt').value = A.prompt;
        $('ask-msg').textContent = '';
      }
    };
    $('sheet-fig').onclick = (e) => {
      if (live() && e.target.id === 'ask-edit') compose();
    };
    fresh();
    compose();
  }

  /* ---------- swiping: any swipe moves the page by exactly one sentence ---------- */
  let drag = null;
  page.addEventListener('pointerdown', (e) => {
    if (!S || S.done || S.sheet) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      top: page.scrollTop,
      moved: false,
      touch: e.pointerType !== 'mouse',
      target: e.target,
    };
  });
  page.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.hypot(dx, dy) > 8) drag.moved = true;
    if (drag.moved && drag.touch && Math.abs(dy) > Math.abs(dx)) page.scrollTop = drag.top - dy * 0.55; // the page follows the thumb a little
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!S || S.done || S.sheet) return;
    const dy = e.clientY - d.y;
    const dx = e.clientX - d.x;
    if (cancelled) return scrollToCurrent();
    if (d.touch && d.moved) {
      if (Math.abs(dy) > Math.abs(dx) && dy <= -28) return onNext();
      if (Math.abs(dy) > Math.abs(dx) && dy >= 28) return onBack();
      return scrollToCurrent();
    }
    if (!d.moved) {
      // a tap: mark the sentence you are on or one you have read; a sentence further down is a jump
      const el = d.target && d.target.closest ? d.target.closest('.chunk') : null;
      if (!el) return;
      const j = Number(el.dataset.i);
      if (j === S.cur || j <= S.maxSeen) toggleNote(j);
      else jumpTo(j);
    }
  }
  page.addEventListener('pointerup', (e) => endDrag(e, false));
  page.addEventListener('pointercancel', (e) => endDrag(e, true));
  // Claim the drag, so the browser starts no scroll or fling of its own. A fling left running would swallow the next tap.
  page.addEventListener(
    'touchmove',
    (e) => {
      if (drag && drag.moved && e.cancelable) e.preventDefault();
    },
    { passive: false },
  );

  // Mouse wheel and trackpad: one sentence per gesture, however long the gesture runs on.
  let wheelAcc = 0;
  let wheelLock = false;
  let wheelTimer = 0;
  page.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!S || S.done || S.sheet) return;
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelAcc = 0;
        wheelLock = false;
      }, 160);
      if (wheelLock) return;
      wheelAcc += e.deltaY;
      if (wheelAcc > 30) {
        wheelLock = true;
        onNext();
      } else if (wheelAcc < -30) {
        wheelLock = true;
        onBack();
      }
    },
    { passive: false },
  );

  $('settings').addEventListener('click', (e) => {
    const swatch = e.target.closest('.swt');
    if (swatch) {
      const st = loadStore();
      if (swatch.dataset.th) st.theme = swatch.dataset.th;
      else st.accent = swatch.dataset.acc;
      saveStore(st);
      applyTheme();
      return;
    }
    const b = e.target.closest('.seg');
    if (!b || !S) return;
    if (b.id === 'sound-toggle') {
      loadStore().sound = !soundOn();
      saveStore();
      paintSound();
      SOUND.next();
      return;
    }
    const store = loadStore();
    if (b.id === 'hl-slower' || b.id === 'hl-faster') {
      store.hlSpeed = Math.round(clamp(hlSpeed() + (b.id === 'hl-faster' ? 0.1 : -0.1), 0.3, 1.5) * 10) / 10;
      saveStore(store);
      paintHl();
      paintSweep(S.cur, !!S.onTitle && S.cur === 0);
      return;
    }
    if (b.id === 'aid-focus' || b.id === 'aid-short' || b.id === 'aid-wide') {
      const k = b.id.slice(4);
      store[k] = !aidOn(k);
      saveStore(store);
      applyAids();
      paintHl();
      placeDot();
      scrollToCurrent(); // focus enlarges the card a little
      return;
    }
    if (b.id === 'words-down' || b.id === 'words-up') {
      store.fewWords = clamp(fewWords() + (b.id === 'words-up' ? 1 : -1), 3, 12);
      saveStore(store);
      paintHl();
      recutIfNeeded();
      return;
    }
    if (b.id === 'parts-split' || b.id === 'parts-whole' || b.id === 'parts-fine') {
      store.parts = b.id === 'parts-fine' ? 'fine' : b.id === 'parts-split';
      saveStore(store);
      paintHl();
      recutIfNeeded();
      return;
    }
    if (b.id === 'hl-sweep' || b.id === 'hl-colours' || b.id === 'hl-voice') {
      const k = b.id === 'hl-sweep' ? 'sweep2' : b.id === 'hl-voice' ? 'follow' : 'colours';
      store[k] = k === 'sweep2' ? store[k] !== true : store[k] === false;
      saveStore(store);
      paintHl();
      paintSweep(S.cur, !!S.onTitle && S.cur === 0);
      return;
    }
    if (b.id === 'rate-down' || b.id === 'rate-up') {
      store.rate = Math.round(clamp(rateNow() + (b.id === 'rate-up' ? 0.1 : -0.1), 0.7, 1.5) * 10) / 10;
      saveStore(store);
      paintListen();
      if (VOICE.on) speakFrom(S.cur); // say the sentence again at the new speed
      return;
    }
    if (b.id === 'size-down' || b.id === 'size-up') {
      store.size2 = clamp(applySize() + (b.id === 'size-up' ? 1 : -1), 0, SIZES.length - 1);
      saveStore(store);
      applySize();
      placeDot();
      scrollToCurrent();
      return;
    }
    store.layout = b.dataset.layout;
    saveStore(store);
    applyLayout(b.dataset.layout);
    if (!recutIfNeeded()) repaintHere();
  });
  const paintSound = () => {
    $('sound-toggle').setAttribute('aria-pressed', String(soundOn()));
    $('sound-toggle').textContent = soundOn() ? 'Sound on' : 'Sound off';
  };
  const paintHl = () => {
    const st = loadStore();
    $('parts-set').hidden = !isThread();
    $('parts-split').setAttribute('aria-pressed', String(st.parts !== false && st.parts !== 'fine'));
    $('parts-whole').setAttribute('aria-pressed', String(st.parts === false));
    $('parts-fine').setAttribute('aria-pressed', String(st.parts === 'fine'));
    $('words-set').hidden = !isThread() || st.parts !== 'fine';
    $('words-now').textContent = String(fewWords());
    $('words-down').disabled = fewWords() <= 3;
    $('words-up').disabled = fewWords() >= 12;
    $('hl-colours').hidden = isThread();
    /* in the thread the accent marks your place */ $('hl-sweep').setAttribute(
      'aria-pressed',
      String(st.sweep2 === true),
    );
    $('hl-voice').setAttribute('aria-pressed', String(st.follow !== false));
    $('hl-voice').hidden = $('voice-set').hidden;
    for (const k of ['focus', 'short', 'wide']) $('aid-' + k).setAttribute('aria-pressed', String(aidOn(k)));
    $('hl-colours').setAttribute('aria-pressed', String(st.colours !== false));
    const v = hlSpeed();
    $('hl-speed').textContent = v + '×';
    $('hl-slower').disabled = v <= 0.3 || st.sweep2 !== true;
    $('hl-faster').disabled = v >= 1.5 || st.sweep2 !== true;
  };
  $('aa').addEventListener('click', () => {
    paintSound();
    paintHl();
    paintListen();
    togglePanel('aa', 'settings');
  });
  $('listen').addEventListener('click', listenToggle);
  $('voice').addEventListener('change', () => {
    loadStore().voice = $('voice').value;
    saveStore();
    if (VOICE.on) speakFrom(S.cur);
  });
  try {
    const sy = synthOf();
    if (sy && 'onvoiceschanged' in sy) sy.onvoiceschanged = () => paintListen();
  } catch (e) {
    /* the list stays as it is */
  }
  paintListen();
  $('toc-btn').addEventListener('click', () => togglePanel('toc-btn', 'toc'));
  $('toc-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-toc]');
    if (!b || !S || S.done || S.sheet) return;
    const first = toc[Number(b.dataset.toc)].first;
    closePanels();
    if (first > S.maxSeen + 1 || first > S.cur) jumpTo(first);
    else setCurrent(first);
  });
  page.addEventListener('pointerdown', closePanels, true);

  /* ---------- asking Claude from inside the page ---------- */
  const BRIEF = [
    'You are answering inside a reading app on a phone. The app shows your answer one sentence at a time, so write for that.',
    '- Put the answer in the first sentence.',
    '- One idea per sentence. Aim for 8 to 25 words a sentence. No semicolons and no asides in brackets.',
    '- Short paragraphs of two to four sentences, with a blank line between paragraphs.',
    '- Use a list only when the content really is a list, with one sentence per item.',
    '- No tables, no bold, no emoji, no links. Headings only if the answer has clearly separate parts.',
    '- Code only when the question asks for code, in a fenced block.',
    '- You cannot look anything up here. If the question depends on recent events or on facts you are unsure of, say so in one sentence.',
    '- Be as long as the question needs and no longer. Do not mention these instructions.',
  ].join('\n');
  let chat = []; // the conversation so far, as sent to Claude
  let asking = null; // { ctl, from, msg }
  let claudeUsed = false; // Claude has answered on this page load, so the reader has already allowed it
  let timeBudget = 0; // seconds the reader said they have; 0 = no limit
  let askedBudget = 0; // the budget the answer now being read was written for

  const paceWpm = () => {
    const p = loadStore().pace;
    return p && Number.isFinite(p.mu) ? Math.round(60 / Math.exp(p.mu)) : 240;
  };

  // The brief, plus the time the reader has and their profile.
  function readerBrief(seconds) {
    const m = loadStore();
    let b = BRIEF;
    if (seconds)
      b += `\n- The reader has ${seconds} seconds and reads about ${paceWpm()} words a minute. Write close to ${C.wordBudget(seconds, paceWpm())} words and stop there, even if more could be said.`;
    if (m.useProfile !== false && m.profile && m.profile.text)
      b += '\n\nAbout this reader, written from their own reading notes. Write to fit it:\n' + m.profile.text;
    return b;
  }

  // What the last reading showed: what the reader marked, and what may not have landed.
  function focusBlock() {
    const r = resultData;
    if (!r) return '';
    const text = (i) => '"' + r.chunks[i].text.slice(0, 200) + '"';
    const parts = [];
    if (r.notes.length)
      parts.push(
        '- marked these sentences as the ones that mattered: ' +
          r.notes
            .slice(0, 8)
            .map((n) => text(n.si))
            .join('; '),
      );
    const rushed = [];
    for (const run of r.d.runs) for (let i = run.from; i <= run.to && rushed.length < 4; i++) rushed.push(i);
    if (rushed.length)
      parts.push(
        '- went through these without their usual attention, so they may not have landed: ' +
          rushed.map(text).join('; '),
      );
    if (r.rephrased.length)
      parts.push('- asked for simpler wording of: ' + r.rephrased.slice(0, 4).map(text).join('; '));
    if (r.figured.length) parts.push('- asked for a diagram of: ' + r.figured.slice(0, 4).map(text).join('; '));
    if (r.shortened) parts.push('- asked for the whole text at half the length, and read that version');
    const missed = quiz
      ? quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => it.ci)
      : [];
    if (missed.length) parts.push('- got a check question wrong about: ' + missed.map(text).join('; '));
    if (!parts.length) return '';
    const todo =
      (r.notes.length ? 'Build on what they marked. ' : '') +
      (parts.length > (r.notes.length ? 1 : 0)
        ? 'Briefly cover again what did not land, in other words, before going on. '
        : '');
    return (
      '\n\n(Reading your last answer, the reader:\n' + parts.join('\n') + '\n' + todo + 'Do not mention this note.)'
    );
  }

  function sampleFn() {
    try {
      if (window.claude && typeof window.claude.use === 'function')
        return Promise.resolve(window.claude.use('sample')).catch(() => null);
    } catch (e) {
      /* fall through */
    }
    return Promise.resolve(null);
  }

  let claudeOK = false; // true once this view is known to reach Claude
  sampleFn().then((s) => {
    claudeOK = !!s;
    document.documentElement.classList.toggle('has-claude', claudeOK);
  });

  function claudeError(err) {
    const code = err && err.code;
    if (code === 'unavailable') return 'This view cannot reach Claude.';
    if (code === 'not_granted') return 'Asking Claude was not allowed for this page.';
    if (code === 'rate_limited') return 'Claude is busy right now. Wait a minute, then try again.';
    return 'Could not get an answer' + (err && err.message ? ': ' + err.message : '.');
  }

  // Ask Claude to say sentences idx[0]..idx[last] of `chunks` another way. onText receives the text as it grows.
  // The ways a passage can be reworked. tier: which class of model the page asks for when you have not chosen one.
  const ASK = {
    simpler: { label: 'Simpler', title: 'Another way to say it', wait: 'Claude is rewording it.', tier: 'quick' },
    explain: { label: 'Explain', title: 'What this is saying', wait: 'Claude is explaining it.', tier: 'default' },
    rewrite: { label: 'Rewrite', title: 'Rewritten', wait: 'Claude is rewriting it.', tier: 'quick' },
  };
  const TIERS = [
    ['quick', 'Quick'],
    ['default', 'Standard'],
    ['complex', 'Deep'],
  ];
  const tierFor = (what, fallback) => {
    const t = (loadStore().tiers || {})[what];
    return TIERS.some((x) => x[0] === t) ? t : fallback;
  };
  const setTier = (what, t) => {
    const st = loadStore();
    st.tiers = Object.assign({}, st.tiers, { [what]: t });
    saveStore(st);
  };
  const TIER_WORD = { quick: 'fast', default: 'standard', complex: 'most capable' };
  const TIER_NEXT = { quick: 'default', default: 'complex', complex: 'quick' };
  // One plain line says where the request goes. "Change" steps through the three, for the rare time it matters.
  const tierRowHTML = (now) =>
    `<p class="opt-note" id="model-line">Goes to Claude's <b>${TIER_WORD[now]}</b> model. <button class="seg small" type="button" data-tier="${TIER_NEXT[now]}" aria-label="Change the model: now ${TIER_WORD[now]}">Change</button></p>`;
  // The name of the model that answered, when the platform reports it.
  const modelOf = (res) => {
    const m = res && res.modelApplied;
    const name = typeof m === 'string' ? m : m && typeof m === 'object' ? m.model || m.name || m.id : '';
    return typeof name === 'string' ? name.slice(0, 60) : '';
  };

  // The whole request for a reworking, as plain text: what the reader sees, can edit, and what is sent.
  // kind: 'simpler' | 'explain' | 'rewrite'. scope 'sentence' asks for the shortest answer.
  function helpPrompt(kind, chunks, idx, scope) {
    const from = idx[0];
    const to = idx[idx.length - 1];
    const before = chunks
      .slice(Math.max(0, from - 3), from)
      .map((c) => c.text)
      .join(' ');
    const passage = chunks
      .slice(from, to + 1)
      .map((c) => c.text)
      .join(' ');
    const head =
      kind === 'explain'
        ? [
            'A reader does not follow the passage below. Explain what it is saying.',
            '- Start with its point in one plain sentence.',
            '- Then explain the terms or the steps a newcomer would trip over, using what the surrounding text gives you.',
            '- One short everyday example is welcome. Do not add claims the text does not make. If the passage itself is unclear, say so.',
            scope === 'sentence'
              ? '- Two to four short sentences. Plain text only: no lists, no bold, no preamble.'
              : '- Three to six short sentences. Plain text only: no lists, no bold, no preamble.',
          ]
        : kind === 'rewrite'
          ? [
              'Rewrite the passage below so that it reads clearly. Keep it at the same level: do not simplify the ideas or the terms.',
              '- Keep every fact, number, name and technical term. Add nothing that is not in the passage.',
              '- Untangle long sentences, put the main point first, and cut words that carry nothing.',
              '- About the same length as the original, or shorter.',
              '- Plain text only: no lists, no bold, no preamble. Output only the rewritten passage.',
            ]
          : [
              'A reader lost the thread on the passage below. Say it another way so that it is easier to take in.',
              '- Plainer words and shorter sentences than the original.',
              '- Keep every fact and number. Add nothing that is not in the passage, except one everyday comparison if it truly helps.',
              scope === 'sentence'
                ? '- At most two sentences.'
                : '- At most ' + clamp(idx.length + 1, 2, 6) + ' sentences.',
              '- Plain text only: no lists, no bold, no preamble. Output only the rewording.',
            ];
    return head
      .concat([
        '',
        'What came just before, for context only:',
        before || '(this is the start of the text)',
        '',
        kind === 'explain' ? 'Passage to explain:' : kind === 'rewrite' ? 'Passage to rewrite:' : 'Passage to reword:',
        passage,
      ])
      .join('\n');
  }
  // Send a request for text. Resolves to { text, model }.
  async function askText(prompt, tier, onText, signal) {
    const sample = await sampleFn();
    if (!sample) throw { code: 'unavailable' };
    const res = await sample(prompt, {
      modelTier: tier,
      signal,
      onText: (ev) => {
        if (ev && typeof ev.text === 'string') onText(ev.text);
      },
    });
    claudeUsed = true;
    return { text: res && typeof res.text === 'string' ? res.text.trim() : '', model: modelOf(res) };
  }
  // Used where there is no prompt to show: the stretch you drifted through, reworded in one go.
  async function rephrase(chunks, idx, scope, onText, signal) {
    const kind = scope === 'explain' ? 'explain' : 'simpler';
    return (await askText(helpPrompt(kind, chunks, idx, scope), ASK[kind].tier, onText, signal)).text;
  }

  function askFailed(job, text) {
    asking = null;
    show(job.from);
    if (job.from === 'home') renderExample();
    job.msg.textContent = text;
  }

  async function askClaude(question, from, msgEl, fresh) {
    question = question.trim();
    if (!question) {
      msgEl.textContent = 'Type a question first.';
      return;
    }
    if (asking) return;
    msgEl.textContent = '';
    const history = fresh ? [] : chat;
    const budget = timeBudget;
    const content = history.length
      ? question +
        (budget
          ? `\n\n(This time the reader has ${budget} seconds: write close to ${C.wordBudget(budget, paceWpm())} words.)`
          : '') +
        focusBlock()
      : readerBrief(budget) + '\n\nQuestion: ' + question;
    const messages = history.concat([{ role: 'user', content }]);
    const job = { ctl: new AbortController(), from, msg: msgEl };
    asking = job;
    $('writing-q').textContent = question;
    $('writing-text').textContent = '';
    show('writing');
    const sample = await sampleFn();
    if (asking !== job) return; // cancelled meanwhile
    if (!sample) return askFailed(job, 'This view cannot reach Claude. Paste the text instead.');
    try {
      const res = await sample(messages, {
        cache: false,
        signal: job.ctl.signal,
        onText: (ev) => {
          if (asking === job && ev && typeof ev.text === 'string') $('writing-text').textContent = ev.text;
        },
      });
      if (asking !== job) return;
      const text = res && typeof res.text === 'string' ? res.text.trim() : '';
      if (!text) return askFailed(job, 'Claude sent back nothing. Ask again.');
      asking = null;
      claudeUsed = true;
      askedBudget = budget;
      chat = messages.concat([{ role: 'assistant', content: text }]);
      const r = startSession(
        text,
        question,
        true,
        'ask',
        res.truncated ? 'Claude ran out of room, so this answer is cut off at the end.' : '',
      );
      if (r.error !== undefined) {
        show(from);
        msgEl.textContent = 'Claude sent back nothing readable. Ask again.';
      }
    } catch (err) {
      if (asking !== job) return;
      const code = err && err.code;
      askFailed(job, claudeError(err) + (code === 'not_granted' ? ' You can still paste text.' : ''));
    }
  }

  function cancelAsk() {
    if (!asking) return show('home');
    const job = asking;
    asking = null;
    try {
      job.ctl.abort();
    } catch (e) {
      /* nothing to stop */
    }
    show(job.from);
    if (job.from === 'home') renderExample();
  }

  /* ---------- results ---------- */
  function tallyOf(events) {
    const t = { susOff: 0, susOn: 0, calmOff: 0, calmOn: 0, self: 0, selfNoticed: 0 };
    for (const e of events) {
      if (e.type === 'probe') {
        if (e.suspected) {
          if (e.answer === 'off') t.susOff++;
          else t.susOn++;
        } else if (e.answer === 'off') t.calmOff++;
        else t.calmOn++;
      } else if (e.type === 'self') {
        t.self++;
        if (e.noticed) t.selfNoticed++;
      }
    }
    return t;
  }
  const addTally = (a, b) => {
    const o = {};
    for (const k of Object.keys(b)) o[k] = (a && a[k] ? a[k] : 0) + b[k];
    return o;
  };

  let resultData = null;
  function finish() {
    S.done = true;
    if (S.source === 'paper' && paper && paperPart !== undefined) {
      if (paperPart === null) paper.data.sections.forEach((_, k) => paper.read.add(k));
      else paper.read.add(paperPart);
    }
    const sum = S.tracker.summary();
    const session = tallyOf(S.events);
    const store = loadStore();
    const stamp = Date.now();
    const sid = stamp.toString(36);
    store.sessions = (store.sessions || 0) + 1;
    store.tally = addTally(store.tally, session);
    if (sum.ready && sum.on + sum.off >= 8) store.pace = { mu: sum.mu, sigma: sum.sigma };

    // notes: the marked sentences, as written; Claude can turn them into notes afterwards
    const fallbackTitle = S.chunks[0].text.split(/\s+/).slice(0, 7).join(' ');
    const marked = Array.from(S.notes)
      .filter((i) => i < sum.n)
      .sort((a, b) => a - b);
    const notes = marked.map((i) => ({
      id: sid + '-' + i,
      t: stamp,
      title: S.title || fallbackTitle,
      si: i,
      src: S.chunks[i].text.slice(0, 400),
      note: '',
    }));
    store.notes = (store.notes || []).concat(notes).slice(-200);

    // what this session adds to the profile; predicted and actual time over the sentences that were timed
    let nw = 0;
    let ow = 0;
    let oc = 0;
    let secs = 0;
    let predicted = 0;
    const passedPool = [];
    for (let i = 0; i < sum.n; i++) {
      const c = S.chunks[i];
      const st = sum.state[i];
      if (timed(st)) {
        secs += sum.seconds[i];
        predicted += D.overhead + Math.exp(S.predMu + Math.log(c.load));
      }
      if (c.kind === 'block' || st === 'skip' || st === 'unread') continue;
      if (S.notes.has(i)) nw += c.words;
      else {
        ow += c.words;
        oc++;
        passedPool.push(i);
      }
    }
    const passed = [];
    if (marked.length) {
      const r = C.mulberry32(C.hashString(sid));
      while (passed.length < 6 && passedPool.length)
        passed.push(S.chunks[passedPool.splice(Math.floor(r() * passedPool.length), 1)[0]].text.slice(0, 220));
    }
    store.history = (store.history || [])
      .concat([
        {
          t: stamp,
          source: S.source,
          n: sum.n,
          timed: sum.on + sum.off,
          wpm: sum.ready && sum.on + sum.off >= 8 ? Math.round(sum.wpm) : null,
          off: sum.off,
          firstOff: sum.runs.length ? Math.round((1000 * sum.runs[0].from) / Math.max(1, sum.n - 1)) / 1000 : null,
          notes: marked.length,
          rephrased: S.rephrased.size,
          nw,
          ow,
          oc,
          passed,
          secs: Math.round(secs),
          predicted: Math.round(predicted),
        },
      ])
      .slice(-60);
    saveStore();

    const markers = [];
    for (const e of S.events) {
      if (e.type === 'probe' && e.at < sum.n)
        markers.push({ i: e.at, type: e.answer === 'off' ? 'said-off' : 'said-on' });
      if (e.type === 'self' && e.at < sum.n) markers.push({ i: e.at, type: 'self' });
    }
    resultData = {
      d: Object.assign({}, sum, { markers }),
      chunks: S.chunks,
      session,
      all: store.tally,
      sessions: store.sessions,
      title: S.title || fallbackTitle,
      source: S.source,
      warmup: S.warmup,
      notes,
      stamp,
      rephrased: Array.from(S.rephrased).sort((a, b) => a - b),
      figured: Array.from(S.figured).sort((a, b) => a - b),
      shortened: !!S.full,
      secs,
      predicted,
      knownPace: S.knownPace,
      budget: S.budget,
    };
    quiz = null;
    show('results');
    renderResults();
    pushLast();
    if (notes.length && claudeOK && claudeUsed) writeNotes(); // Claude has already been allowed on this page: no extra tap
    if (!reduceMotion() && sum.n >= 4) replayTimer = setTimeout(playReplay, 700);
  }

  function verdict(t) {
    const sus = t.susOff + t.susOn;
    const calm = t.calmOff + t.calmOn;
    if (sus < 5 || calm < 5)
      return 'Too few answers to mean anything yet. Around twenty of each kind starts to tell you something.';
    const diff = t.susOff / sus - t.calmOff / calm;
    if (diff >= 0.2) return 'So far its suspicions line up with your answers.';
    if (diff <= 0.05)
      return 'So far its suspicions are no better than asking at random. For you, the signal may not be there.';
    return 'So far there is a small difference, which could still be chance.';
  }

  function renderResults() {
    const { d, chunks, session, all, sessions, source, warmup } = resultData;
    const counted = d.on + d.off;
    let head;
    let sub;
    if (!d.ready) {
      head = 'Too short to say anything about your pace.';
      sub = `${counted} timed ${plural(counted, 'sentence', 'sentences')}. It needs at least ${warmup}.`;
    } else if (d.off === 0) {
      head = 'Your pace followed the text all the way through.';
      sub = `${counted} ${plural(counted, 'sentence', 'sentences')}, none off-rhythm.`;
    } else {
      head = `Your pace followed the text for ${d.on} of ${counted} sentences.`;
      sub =
        d.runs.length === 1
          ? `It stopped following in one stretch, ${d.runs[0].to - d.runs[0].from + 1} ${plural(d.runs[0].to - d.runs[0].from + 1, 'sentence', 'sentences')} long.`
          : `It stopped following in ${d.runs.length} stretches.`;
    }
    if (d.skipped)
      sub += ` ${d.skipped} ${plural(d.skipped, 'step was', 'steps were')} not timed (breaks, skips or code).`;
    if (d.n < chunks.length) sub += ` You stopped after sentence ${d.n} of ${chunks.length}.`;
    if (counted >= 3) {
      sub += ` ${resultData.knownPace ? 'Predicted for you' : 'Predicted for an average reader'}: ${C.fmtClock(resultData.predicted)}. You took ${C.fmtClock(resultData.secs)}.`;
      if (resultData.budget) sub += ` You asked for ${C.fmtClock(resultData.budget)}.`;
    }
    $('res-head').textContent = head;
    $('res-sub').textContent = sub;
    $('follow-form').hidden = source !== 'ask';
    $('chat-hint').hidden = source !== 'chat';
    $('res-paper').hidden = !(source === 'paper' && paper);
    $('follow-msg').textContent = '';

    const trace = renderTrace($('res-trace'), d, {
      label: 'Your time per sentence against your usual time for a sentence like it.',
      onSelect: (i) => {
        $('res-detail').innerHTML = sentenceDetail(d, chunks, i, 'you');
      },
    });
    resTrace = trace;
    $('res-legend').innerHTML = legendHTML(d);
    if (d.runs.length) trace.select(mostRushed(d, d.runs[0]));
    else $('res-detail').innerHTML = '<p class="which">Tap a bar to read the sentence behind it.</p>';
    renderNotes();
    renderMini();
    if (!quiz) renderQuizIntro();

    // stretches
    let h = '<h2>Worth a second look</h2>';
    if (!d.runs.length) {
      h +=
        '<p>No stretch stood out. Either you were with the text throughout, or your lapses do not show in your timing.</p>';
    } else {
      for (const r of d.runs) {
        const len = r.to - r.from + 1;
        const where = len === 1 ? `Sentence ${r.from + 1}` : `Sentences ${r.from + 1} to ${r.to + 1}`;
        const first = chunks[r.from].text;
        const snip = first.length > 90 ? first.slice(0, 88).replace(/\s+\S*$/, '') + '…' : first;
        const full = chunks
          .slice(r.from, r.to + 1)
          .map((c) => (c.kind === 'block' ? esc(c.text) : inlineHTML(c.text)))
          .join(' ');
        h +=
          `<div class="stretch"><p class="where">${where}</p><p class="snip">${esc(snip)}</p><details><summary>Read ${plural(len, 'it', 'them')} again here</summary><p class="full">${full}</p></details>` +
          `<button class="seg needs-claude" type="button" data-explain="${r.from}-${r.to}">Tell me this part another way</button><p class="explain-out" hidden></p></div>`;
      }
    }
    $('res-stretches').innerHTML = h;

    // what it suspected vs what the reader said
    const asked = session.susOff + session.susOn + session.calmOff + session.calmOn;
    let a = '<h2>What it suspected and what you said</h2>';
    if (!asked && !session.self) {
      a += '<p>It did not ask this time, and you did not press “I drifted”.</p>';
    } else {
      if (asked) {
        a += `<p>It asked ${asked} ${plural(asked, 'time', 'times')}.`;
        const sus = session.susOff + session.susOn;
        const calm = session.calmOff + session.calmOn;
        if (sus)
          a += ` When it suspected a lapse, you said “somewhere else” ${session.susOff} of ${sus} ${plural(sus, 'time', 'times')}.`;
        if (calm)
          a += ` When it suspected nothing, you said “somewhere else” ${session.calmOff} of ${calm} ${plural(calm, 'time', 'times')}.`;
        a += '</p>';
      }
      if (session.self === 1)
        a += `<p>You pressed “I drifted” once. The timings ${session.selfNoticed ? 'had already moved' : 'had not moved'} by then.</p>`;
      else if (session.self)
        a += `<p>You pressed “I drifted” ${session.self} times. The timings had already moved in ${session.selfNoticed} of them.</p>`;
    }
    const t = all || session;
    const totalAsked = t.susOff + t.susOn + t.calmOff + t.calmOn;
    if (totalAsked) {
      a +=
        `<table class="two"><caption>${sessions > 1 ? `All ${sessions} sessions in this browser` : 'This session'}</caption><thead><tr><th>It suspected</th><th class="num">You said on the text</th><th class="num">You said somewhere else</th></tr></thead><tbody>` +
        `<tr><th>a lapse</th><td class="num">${t.susOn}</td><td class="num">${t.susOff}</td></tr>` +
        `<tr><th>nothing</th><td class="num">${t.calmOn}</td><td class="num">${t.calmOff}</td></tr></tbody></table>`;
      a += `<p>${verdict(t)}</p>`;
    }
    $('res-asked').innerHTML = a;

    // pace and what the labels mean
    let pc =
      '<h2>How to read this</h2><p>Off-rhythm means your times stopped tracking the sentences: long ones rushed, short ones lingered over, several in a row.</p>';
    if (d.ready) pc += `<p>Your pace on this text was about ${Math.round(d.wpm / 5) * 5} words a minute.</p>`;
    pc +=
      '<p><span class="tag" style="margin-left:0">recorded</span> The seconds between your swipes or taps.</p>' +
      '<p><span class="tag" style="margin-left:0">modelled</span> How long each sentence should take you, from its length and your pace.</p>' +
      '<p><span class="tag off" style="margin-left:0">inferred</span> Which stretches were off-rhythm. Only you know whether you had drifted or were skimming on purpose.</p>';
    $('res-pace').innerHTML = pc;

    // every sentence
    const LABEL = {
      off: 'Off-rhythm',
      on: 'Followed',
      unread: 'Not read',
      skip: 'Skipped',
      aside: 'Not timed',
      away: 'Set aside',
      pause: 'Set aside',
    };
    let tb =
      '<thead><tr><th class="num">No.</th><th>Sentence</th><th class="num">Took</th><th class="num">Usual</th><th>Reading</th></tr></thead><tbody>';
    for (let i = 0; i < d.n; i++) {
      const st = d.state[i];
      const showTime = timed(st) || st === 'pause' || st === 'away';
      tb += `<tr><td class="num">${i + 1}</td><td>${chunks[i].kind === 'block' ? '<code>' + esc(chunks[i].text) + '</code>' : inlineHTML(chunks[i].text)}</td><td class="num">${showTime && d.seconds[i] !== null ? fmtS(d.seconds[i]) : ''}</td><td class="num">${timed(st) ? fmtS(d.expected[i]) : ''}</td><td>${LABEL[st] || ''}</td></tr>`;
    }
    $('res-table').innerHTML = tb + '</tbody>';
    $('res-all').open = false;
  }

  /* ---------- notes: what you marked, as notes you can keep ---------- */
  let notesBusy = false;

  function say(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }
  function copyText(text, msgId) {
    const fail = () => say(msgId, 'Copying is blocked here. Select the text and copy it by hand.');
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return fail();
      navigator.clipboard.writeText(text).then(() => say(msgId, 'Copied.'), fail);
    } catch (e) {
      fail();
    }
  }
  function saveFile(filename, data, msgId) {
    if (!downloads) return;
    downloads.save({ filename, data }).then(
      () => say(msgId, 'Saved.'),
      (err) => {
        if (err && err.code === 'declined') return;
        say(
          msgId,
          err && err.code === 'rate_limited'
            ? 'Another save is still open. Finish that one first.'
            : 'The file could not be saved here. Copy the notes instead.',
        );
      },
    );
  }

  function renderNotes() {
    const { notes, title, stamp } = resultData;
    const box = $('res-notes');
    if (!notes.length) {
      box.innerHTML =
        '<h2>Your notes</h2><p class="note">You marked nothing this time. While reading, tap the sentence you are on, or one you have read, to mark it.</p>';
      return;
    }
    const written = notes.every((n) => n.note);
    let h = '<h2>Your notes</h2><ul class="notes-list">';
    for (const n of notes) {
      h += `<li><p class="n">${esc(n.note || n.src)}</p><p class="src">${n.note ? `From sentence ${n.si + 1}: ${esc(n.src)}` : `Sentence ${n.si + 1}, as written`}</p></li>`;
    }
    h += `</ul><p class="msg" id="notes-msg" role="status">${notesBusy ? 'Claude is turning your marks into notes.' : ''}</p><div class="actions">`;
    if (!written)
      h += `<button class="btn cta needs-claude" id="notes-write" type="button"${notesBusy ? ' disabled' : ''}>Turn marks into notes</button>`;
    h +=
      '<button class="btn ghost" id="notes-copy" type="button">Copy notes</button><button class="btn ghost needs-downloads" id="notes-save" type="button">Save as a file</button></div>';
    h += `<p class="note">${storageLine()}</p>`;
    box.innerHTML = h;
    if ($('notes-write')) $('notes-write').addEventListener('click', writeNotes);
    $('notes-copy').addEventListener('click', () => copyText(C.notesMarkdown(title, stamp, notes), 'notes-msg'));
    $('notes-save').addEventListener('click', () =>
      saveFile(C.notesFilename(title, stamp), C.notesMarkdown(title, stamp, notes), 'notes-msg'),
    );
  }

  // One call: every marked sentence becomes a note that stands on its own.
  async function writeNotes() {
    if (notesBusy || !resultData || !resultData.notes.length) return;
    const mine = resultData;
    const { notes, chunks, title } = mine;
    notesBusy = true;
    renderNotes();
    const done = (msg) => {
      notesBusy = false;
      if (resultData === mine && current === 'results') {
        renderNotes();
        if (msg) say('notes-msg', msg);
      }
    };
    const sample = await sampleFn();
    if (!sample) return done(claudeError({ code: 'unavailable' }));
    const prompt = [
      'A reader marked the sentences below while reading. Turn each marked sentence into one note the reader can keep.',
      '- One note per marked sentence, in the same order.',
      '- Each note must make sense without the text: replace words like "it", "this" and "they" with what they refer to, using the context given.',
      '- Keep the fact, number or instruction that makes the sentence worth keeping. Add nothing that is not in the text.',
      '- At most 22 words each. Plain text.',
      '- Reply with JSON only: an array of strings, one per marked sentence.',
      '',
      'TITLE OR QUESTION: ' + (title || '(none)'),
      '',
      'MARKED SENTENCES, each with what came just before it:',
      notes
        .map(
          (n, k) =>
            `${k + 1}. before: ${
              chunks
                .slice(Math.max(0, n.si - 2), n.si)
                .map((c) => c.text)
                .join(' ') || '(start of the text)'
            }\n   marked: ${chunks[n.si].text}`,
        )
        .join('\n'),
    ].join('\n');
    try {
      const res = await sample(prompt, { modelTier: 'default' });
      claudeUsed = true;
      const m = res && typeof res.text === 'string' ? res.text.match(/\[[\s\S]*\]/) : null;
      const arr = m ? JSON.parse(m[0]) : null;
      if (!Array.isArray(arr) || arr.length !== notes.length || !arr.every((x) => typeof x === 'string' && x.trim())) {
        return done(
          'The notes came back unreadable, so your marked sentences are kept as written. Try again if you like.',
        );
      }
      const byId = new Map((loadStore().notes || []).map((n) => [n.id, n]));
      notes.forEach((n, k) => {
        n.note = arr[k].trim();
        const stored = byId.get(n.id);
        if (stored) stored.note = n.note;
      });
      saveStore();
      pushLast();
      done('');
    } catch (err) {
      done(
        err && err.code
          ? claudeError(err)
          : 'The notes came back unreadable, so your marked sentences are kept as written.',
      );
    }
  }

  /* ---------- the bridge to a chat with Claude: answers come in, the last reading goes out ---------- */
  function renderInbox() {
    const box = $('inbox');
    if (syncState !== 'account') {
      box.innerHTML = '';
      return;
    }
    let h = '<h2>From your chat</h2>';
    if (!inboxItems.length) {
      box.innerHTML =
        h +
        '<p class="note">Nothing waiting. In a chat with Claude, say “send it to the reader” and the answer appears here.</p>';
      return;
    }
    const read = loadStore().inboxRead || [];
    const mu = loadStore().pace && Number.isFinite(loadStore().pace.mu) ? loadStore().pace.mu : D.priorMu;
    inboxItems
      .slice()
      .reverse()
      .forEach((it) => {
        const secs = C.expectedSeconds(C.segment(it.text), mu);
        const when = it.t
          ? new Date(it.t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
          : '';
        h +=
          `<div class="inbox-item"><h3>${esc(it.title || 'From your chat')}</h3><p class="meta">About ${C.fmtClock(secs)} to read${when ? ', sent ' + esc(when) : ''}${read.includes(it.id) ? ', already read' : ''}</p>` +
          `<div class="actions"><button class="btn cta" type="button" data-inbox-read="${esc(it.id)}">Read</button><button class="btn ghost" type="button" data-inbox-drop="${esc(it.id)}">Remove</button></div></div>`;
      });
    box.innerHTML = h;
  }
  $('inbox').addEventListener('click', (e) => {
    const r = e.target.closest('[data-inbox-read]');
    const d = e.target.closest('[data-inbox-drop]');
    if (r) {
      const it = inboxItems.find((x) => String(x.id) === r.dataset.inboxRead);
      if (!it) return;
      const m = loadStore();
      m.inboxRead = (m.inboxRead || [])
        .filter((x) => x !== it.id)
        .concat([it.id])
        .slice(-40);
      saveStore();
      startSession(it.text, it.title || '', true, 'chat');
    } else if (d && remote) {
      inboxItems = inboxItems.filter((x) => String(x.id) !== d.dataset.inboxDrop);
      renderInbox();
      remote.inbox.set({ items: JSON.parse(JSON.stringify(inboxItems)) }).catch(() => {});
    }
  });

  // What the last reading showed, where the chat's Claude can read it.
  function pushLast() {
    if (!remote || !resultData) return;
    const r = resultData;
    const text = (i) => r.chunks[i].text.slice(0, 300);
    const rushed = [];
    for (const run of r.d.runs) for (let i = run.from; i <= run.to && rushed.length < 12; i++) rushed.push(text(i));
    const missed = quiz
      ? quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => text(it.ci))
      : [];
    remote.last
      .set({
        title: r.title,
        source: r.source,
        at: r.stamp,
        sentences: r.d.n,
        followed: r.d.on,
        offRhythm: r.d.off,
        predictedSeconds: Math.round(r.predicted),
        tookSeconds: Math.round(r.secs),
        marked: r.notes.map((n) => ({ sentence: n.src, note: n.note || '' })),
        rushed,
        reworded: r.rephrased.map(text),
        drawn: r.figured.map(text),
        shortened: r.shortened,
        missed,
      })
      .catch(() => {});
  }

  /* ---------- profile: how you read and what you mark, for you and for Claude ---------- */
  let profileBusy = false;

  function profileText() {
    const m = loadStore();
    const lines = C.measuredProfile(m.history || [], m.quiz || null);
    let t =
      'How I read, measured by Still Reading?:\n' +
      lines
        .map(
          (l) =>
            '- ' +
            l
              .replace(/^You read/, 'I read')
              .replace(/^You asked/, 'I asked')
              .replace(/your pace/g, 'my pace')
              .replace(/you mark/g, 'I mark')
              .replace(/you pass/g, 'I pass')
              .replace(/you followed/g, 'I followed'),
        )
        .join('\n');
    if (m.profile && m.profile.text)
      t += '\n\nWhat I pay attention to, written from ' + m.profile.count + ' of my reading notes:\n' + m.profile.text;
    return t + '\n';
  }

  function renderProfile() {
    const m = loadStore();
    const hist = m.history || [];
    const notes = m.notes || [];
    const box = $('profile');
    let h = '<h2>Your reading profile</h2>';
    if (!hist.length) {
      box.innerHTML =
        h +
        '<p class="note">Nothing yet. After a few texts this shows your pace, where you tend to fade and what you mark, and Claude writes to fit it.</p>';
      return;
    }
    h +=
      '<ul>' +
      C.measuredProfile(hist, m.quiz || null)
        .map((l) => `<li>${esc(l)} <span class="tag">recorded</span></li>`)
        .join('') +
      '</ul>';
    if (m.profile && m.profile.text) {
      h += `<p class="profile-text">${esc(m.profile.text)}</p><p class="note">Written by Claude from ${m.profile.count} of your notes. <span class="tag off">inferred</span></p>`;
    } else if (notes.length < MIN_NOTES) {
      h += `<p class="note">You have ${notes.length} ${plural(notes.length, 'note', 'notes')}. From ${MIN_NOTES} on, Claude can describe what you pay attention to.</p>`;
    }
    h += `<p class="msg" id="profile-msg" role="status">${profileBusy ? 'Claude is reading your notes.' : ''}</p><div class="actions">`;
    if (notes.length >= MIN_NOTES)
      h += `<button class="btn ghost needs-claude" id="profile-write" type="button"${profileBusy ? ' disabled' : ''}>${m.profile ? 'Update from my notes' : 'Describe what I pay attention to'}</button>`;
    h += '<button class="btn ghost" id="profile-copy" type="button">Copy profile</button>';
    if (notes.length)
      h +=
        '<button class="btn ghost" id="notes-all-copy" type="button">Copy all notes</button><button class="btn ghost needs-downloads" id="notes-all-save" type="button">Save all notes</button>';
    h += '</div>';
    h += `<label class="check" for="use-profile"><input type="checkbox" id="use-profile"${m.useProfile === false ? '' : ' checked'}> <span>Use this profile when I ask Claude here</span></label>`;
    h += `<p class="note">${storageLine()} Copy the profile into your Claude preferences and the normal chat can write to fit it too.</p>`;
    h += '<div id="wipe"><button class="link" id="wipe-ask" type="button">Delete my notes and profile</button></div>';
    box.innerHTML = h;
    $('wipe-ask').addEventListener('click', () => {
      $('wipe').innerHTML =
        '<p class="msg">This removes every note, your pace and your profile, here and in your account for this page. It cannot be undone.</p>' +
        '<div class="actions"><button class="btn ghost" id="wipe-yes" type="button">Delete everything</button><button class="btn ghost" id="wipe-no" type="button">Keep it</button></div>';
      $('wipe-no').addEventListener('click', renderProfile);
      $('wipe-yes').addEventListener('click', () => {
        const layout = mem.layout;
        mem = layout ? { layout } : {};
        chat = [];
        saveStore();
        renderProfile();
      });
      $('wipe-yes').focus();
    });
    if ($('profile-write')) $('profile-write').addEventListener('click', writeProfile);
    $('profile-copy').addEventListener('click', () => copyText(profileText(), 'profile-msg'));
    if ($('notes-all-copy')) {
      $('notes-all-copy').addEventListener('click', () =>
        copyText(C.allNotesMarkdown(loadStore().notes || []), 'profile-msg'),
      );
      $('notes-all-save').addEventListener('click', () =>
        saveFile(
          'reading-notes-' + C.dayStamp(Date.now()) + '.md',
          C.allNotesMarkdown(loadStore().notes || []),
          'profile-msg',
        ),
      );
    }
    $('use-profile').addEventListener('change', (e) => {
      loadStore().useProfile = e.target.checked;
      saveStore();
    });
  }

  async function writeProfile() {
    if (profileBusy) return;
    const m = loadStore();
    const notes = (m.notes || []).slice(-60);
    if (notes.length < MIN_NOTES) return;
    profileBusy = true;
    renderProfile();
    const done = (msg) => {
      profileBusy = false;
      if (current === 'home') {
        renderProfile();
        if (msg) say('profile-msg', msg);
      }
    };
    const sample = await sampleFn();
    if (!sample) return done(claudeError({ code: 'unavailable' }));
    const passed = [];
    for (const h of (m.history || []).slice(-12)) for (const p of h.passed || []) passed.push(p);
    const prompt = [
      'Below are sentences one reader chose to mark while reading (MARKED), and a sample of sentences from the same texts that they read without marking (PASSED).',
      'Write a short profile that a writer could follow to write for this reader.',
      '- First, in two or three sentences: what kind of statement this reader marks, and what kind they pass over. Say only what the examples support. If the pattern is weak, say that it is weak.',
      '- Then at most five instructions for writing to this reader, one sentence each, each starting with a verb, each on its own line starting with "- ".',
      '- Do not name a topic as a preference unless at least three marked sentences share it.',
      '- Plain text, no headings, no preamble. At most 130 words.',
      '',
      'MARKED:',
      notes.map((n) => '- ' + n.src).join('\n'),
      '',
      'PASSED:',
      passed
        .slice(-40)
        .map((p) => '- ' + p)
        .join('\n') || '(none recorded)',
    ].join('\n');
    try {
      const res = await sample(prompt, { modelTier: 'default' });
      claudeUsed = true;
      const text = res && typeof res.text === 'string' ? res.text.trim() : '';
      if (!text) return done('Claude sent back nothing. Try again.');
      loadStore().profile = { text: text.slice(0, 1500), count: notes.length, t: Date.now() };
      saveStore();
      done('');
    } catch (err) {
      done(claudeError(err));
    }
  }

  /* ---------- replay: your own reading, played back over the page ---------- */
  let resTrace = null;
  let miniEls = [];
  let replayRun = 0;
  let replayTimer = 0;
  const fmtClock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const miniClass = (st) => 'm' + (st === 'off' ? ' off' : st === 'on' ? ' on' : '');

  function renderMini() {
    const { d, chunks } = resultData;
    let h = '';
    let para = -1;
    for (let i = 0; i < d.n; i++) {
      const c = chunks[i];
      if (c.para !== para) {
        h += (para >= 0 ? '</p>' : '') + '<p>';
        para = c.para;
      }
      h += `<span class="${miniClass(d.state[i])}">${esc(c.kind === 'block' ? c.text.slice(0, 120) : c.text)}</span> `;
    }
    $('mini').innerHTML = h + (d.n ? '</p>' : '');
    miniEls = Array.from($('mini').querySelectorAll('.m'));
    $('mini').scrollTop = 0;
    const total = d.seconds.reduce((s, v, i) => s + (timed(d.state[i]) && v ? v : 0), 0);
    $('replay-clock').textContent = fmtClock(total);
    $('replay-btn').disabled = d.n < 2;
  }

  function stopReplay() {
    replayRun++;
    clearTimeout(replayTimer);
  }

  function playReplay() {
    if (!resultData || current !== 'results') return;
    stopReplay();
    const run = replayRun;
    const { d } = resultData;
    const mini = $('mini');
    const total = d.seconds.reduce((s, v, i) => s + (timed(d.state[i]) && v ? v : 0), 0);
    const speed = Math.max(1, total / 13); // seconds of reading per second of replay
    miniEls.forEach((el) => {
      el.className = 'm';
    });
    let i = 0;
    let elapsed = 0;
    const stepFn = () => {
      if (run !== replayRun) return;
      if (i > 0) miniEls[i - 1].className = miniClass(d.state[i - 1]);
      if (i >= d.n) {
        $('replay-clock').textContent = fmtClock(total);
        if (d.runs.length && resTrace) resTrace.select(mostRushed(d, d.runs[0]));
        return;
      }
      const el = miniEls[i];
      el.className = 'm now';
      mini.scrollTop = Math.max(0, el.offsetTop - mini.clientHeight / 2);
      if (resTrace) resTrace.select(i, true, true);
      $('replay-clock').textContent = `${fmtClock(elapsed)} of ${fmtClock(total)} at ${Math.round(speed)}× speed`;
      const isTimed = timed(d.state[i]) && d.seconds[i];
      const dur = isTimed ? clamp((1000 * d.seconds[i]) / speed, 60, 1500) : 45;
      if (isTimed) elapsed += d.seconds[i];
      i++;
      replayTimer = setTimeout(stepFn, dur);
    };
    stepFn();
  }

  /* ---------- did it stick: three questions, at least one from a flagged stretch when there is one ---------- */
  let quiz = null;

  function renderQuizIntro() {
    const { d, chunks } = resultData;
    const targets = C.pickQuizTargets(d.state, d.runs, chunks, d.n);
    quiz = null;
    if (targets.length < 2) {
      $('res-quiz').innerHTML = '';
      return;
    }
    const flagged = targets.filter((i) => d.state[i] === 'off').length;
    $('res-quiz').innerHTML =
      '<h2>Did it stick?</h2>' +
      `<p>${targets.length} quick questions, written by Claude from sentences you just read${flagged ? `, ${flagged} of them from a stretch flagged off-rhythm` : ''}. The flags were set before you answer.</p>` +
      '<p class="msg" id="quiz-msg" role="status"></p>' +
      '<div class="actions"><button class="btn ghost" id="quiz-start" type="button">Check what stuck</button></div>';
    $('quiz-start').addEventListener('click', () => startQuiz(targets));
  }

  async function startQuiz(targets) {
    const { d, chunks } = resultData;
    const mine = resultData;
    $('quiz-start').disabled = true;
    $('quiz-msg').textContent = 'Claude is writing the questions.';
    const fail = (t) => {
      if (resultData === mine && $('quiz-start')) {
        $('quiz-msg').textContent = t;
        $('quiz-start').disabled = false;
      }
    };
    const sample = await sampleFn();
    if (!sample) return fail(claudeError({ code: 'unavailable' }));
    const prompt = [
      `Below is a text someone has just read, followed by ${targets.length} numbered target sentences taken from it.`,
      'For each target, write one multiple-choice question that tests whether the reader took in what that sentence says.',
      '- It must be answerable from the target sentence alone, and not from general knowledge or from other parts of the text.',
      '- Ask about the content. Do not quote the sentence.',
      '- Three options: one correct, two wrong but plausible. Each under 12 words, alike in length and form.',
      '- Reply with JSON only: an array with one object per target, in order, shaped like',
      '  [{"target":1,"question":"...","options":["...","...","..."],"answer":0}] where answer is the index of the correct option.',
      '',
      'TEXT:',
      chunks
        .slice(0, d.n)
        .filter((c) => c.kind !== 'block')
        .map((c) => c.text)
        .join(' '),
      '',
      'TARGETS:',
      targets.map((ci, k) => `${k + 1}. ${chunks[ci].text}`).join('\n'),
    ].join('\n');
    let items = [];
    try {
      const res = await sample(prompt, { modelTier: 'default' });
      claudeUsed = true;
      const m = res && typeof res.text === 'string' ? res.text.match(/\[[\s\S]*\]/) : null;
      const arr = m ? JSON.parse(m[0]) : [];
      const rng = C.mulberry32(C.hashString(chunks[targets[0]].text));
      arr.forEach((q, k) => {
        if (!q || typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 3) return;
        if (!q.options.every((o) => typeof o === 'string' && o.trim()) || ![0, 1, 2].includes(q.answer)) return;
        const t = Number.isInteger(q.target) && q.target >= 1 && q.target <= targets.length ? q.target - 1 : k;
        if (t >= targets.length) return;
        const order = [0, 1, 2];
        for (let a = 2; a > 0; a--) {
          const b = Math.floor(rng() * (a + 1));
          const tmp = order[a];
          order[a] = order[b];
          order[b] = tmp;
        }
        items.push({
          ci: targets[t],
          question: q.question.trim(),
          options: order.map((o) => q.options[o].trim()),
          answer: order.indexOf(q.answer),
          given: null,
        });
      });
    } catch (err) {
      return fail(err && err.code ? claudeError(err) : 'The questions came back unreadable. Try again.');
    }
    if (resultData !== mine) return;
    if (items.length < 2) return fail('The questions came back unreadable. Try again.');
    quiz = { items, at: 0 };
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const { d, chunks } = resultData;
    const it = quiz.items[quiz.at];
    let h = `<h2>Did it stick?</h2><p class="which note">Question ${quiz.at + 1} of ${quiz.items.length}</p><p class="q">${esc(it.question)}</p><div class="opts">`;
    it.options.forEach((o, k) => {
      const cls = it.given === null ? '' : k === it.answer ? ' right' : k === it.given ? ' wrong' : '';
      const mark = it.given === null ? '' : k === it.answer ? ' (correct)' : k === it.given ? ' (your answer)' : '';
      h += `<button class="btn opt${cls}" type="button" data-k="${k}"${it.given === null ? '' : ' disabled'}>${esc(o)}${mark}</button>`;
    });
    h += '</div>';
    if (it.given !== null) {
      const off = d.state[it.ci] === 'off';
      h += `<div class="quiz-fb${off ? ' off' : ''}"><p>${it.given === it.answer ? 'Right.' : 'Not this time.'} This came from sentence ${it.ci + 1}, which ${off ? 'was flagged off-rhythm' : 'you followed'}. <span class="tag${off ? ' off' : ''}">inferred</span></p><blockquote>${inlineHTML(chunks[it.ci].text)}</blockquote></div>`;
      h += `<div class="actions"><button class="btn ghost" id="quiz-next" type="button">${quiz.at === quiz.items.length - 1 ? 'See the result' : 'Next question'}</button></div>`;
    }
    $('res-quiz').innerHTML = h;
    for (const b of $('res-quiz').querySelectorAll('.opt')) {
      b.addEventListener('click', () => {
        if (it.given === null) {
          it.given = Number(b.dataset.k);
          renderQuizQuestion();
        }
      });
    }
    if ($('quiz-next'))
      $('quiz-next').addEventListener('click', () => {
        if (quiz.at === quiz.items.length - 1) renderQuizEnd();
        else {
          quiz.at++;
          renderQuizQuestion();
        }
      });
  }

  function renderQuizEnd() {
    const { d } = resultData;
    const s = { onRight: 0, onTotal: 0, offRight: 0, offTotal: 0 };
    for (const it of quiz.items) {
      const off = d.state[it.ci] === 'off';
      s[off ? 'offTotal' : 'onTotal']++;
      if (it.given === it.answer) s[off ? 'offRight' : 'onRight']++;
    }
    const store = loadStore();
    store.quiz = addTally(store.quiz, s);
    saveStore(store);
    pushLast();
    const t = store.quiz;
    let h = '<h2>Did it stick?</h2>';
    h += `<p>Sentences you followed: ${s.onRight} of ${s.onTotal} right.${s.offTotal ? ` Sentences flagged off-rhythm: ${s.offRight} of ${s.offTotal} right.` : ''}</p>`;
    if (t.onTotal + t.offTotal > s.onTotal + s.offTotal) {
      h += `<p>All checks in this browser: followed ${t.onRight} of ${t.onTotal}${t.offTotal ? `, flagged ${t.offRight} of ${t.offTotal}` : ''}.</p>`;
    }
    let read;
    if (t.onTotal < 5 || t.offTotal < 5)
      read =
        'Too few questions yet to say whether the flags mean anything for you. It needs at least five of each kind.';
    else {
      const diff = t.onRight / t.onTotal - t.offRight / t.offTotal;
      read =
        diff >= 0.2
          ? 'So far you miss more from the stretches it flags. For you, the flags mean something.'
          : diff <= 0.05
            ? 'So far you do just as well on flagged stretches. For you, the flags may not mean much.'
            : 'So far there is a small difference, which could still be chance.';
    }
    $('res-quiz').innerHTML = h + `<p>${read}</p>`;
  }

  // "Tell me this part another way" on a stretch in the results
  $('res-stretches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-explain]');
    if (!b || !resultData) return;
    const [from, to] = b.dataset.explain.split('-').map(Number);
    const out = b.parentNode.querySelector('.explain-out');
    const idx = [];
    for (let j = from; j <= to; j++) idx.push(j);
    b.disabled = true;
    out.hidden = false;
    out.textContent = 'Claude is rewording it.';
    const put = (t) => {
      if (t) out.textContent = t;
    };
    rephrase(resultData.chunks, idx, 'stretch', put)
      .then(put)
      .catch((err) => {
        out.textContent = claudeError(err);
        b.disabled = false;
      });
  });

  /* ---------- wiring ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('.time-row .seg') : null;
    if (!b) return;
    timeBudget = Number(b.dataset.seconds) || 0;
    for (const x of document.querySelectorAll('.time-row .seg'))
      x.setAttribute('aria-pressed', String(Number(x.dataset.seconds) === timeBudget));
  });
  $('replay-btn').addEventListener('click', playReplay);
  $('help').addEventListener('click', onHelp);
  $('ask-form').addEventListener('submit', (e) => {
    e.preventDefault();
    askClaude($('ask-text').value, 'home', $('ask-msg'), true);
  });
  $('follow-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('follow-text').value;
    askClaude(q, 'results', $('follow-msg'), false).then(() => {
      if (current === 'reader') $('follow-text').value = '';
    });
  });
  $('follow-new').addEventListener('click', () => {
    chat = [];
    show('home');
    renderExample();
    $('ask-text').value = '';
    $('ask-text').focus();
  });
  $('writing-cancel').addEventListener('click', cancelAsk);
  $('start-sample').addEventListener('click', () => startSession(Sample.text, Sample.title, true, 'sample'));
  $('open-paste').addEventListener('click', () => {
    $('paste-msg').textContent = '';
    show('paste');
  });
  $('paste-back').addEventListener('click', () => {
    show('home');
    renderExample();
  });
  $('paste-start').addEventListener('click', () => {
    const text = $('paste-text').value.trim();
    if (!text) {
      $('paste-msg').textContent = 'Paste some text first.';
      return;
    }
    const r = startSession(text, '', $('ask-toggle').checked, 'paste');
    if (r.error !== undefined) {
      $('paste-msg').textContent =
        `That is ${r.error} ${plural(r.error, 'sentence', 'sentences')}. It needs at least twelve to learn your pace.`;
    }
  });
  $('next').addEventListener('click', onNext);
  $('back').addEventListener('click', onBack);
  $('drifted').addEventListener('click', onDrifted);
  $('stop').addEventListener('click', onStop);
  $('res-paste').addEventListener('click', () => {
    $('paste-msg').textContent = '';
    show('paste');
  });
  $('res-home').addEventListener('click', () => {
    show('home');
    renderExample();
  });

  /* ---------- a PDF: read on this page, turned into sections, opened in the reader ---------- */
  let pdfLib = null;
  let paper = null; // { name, pages, total, data: { title, sections, stats }, read: Set }
  let paperPart; // the section being read: an index, or null for the whole paper
  const MAX_PAGES = 150;
  async function loadPdfLib() {
    if (!pdfLib) {
      pdfLib = await import(new URL('pdf.min.mjs', document.baseURI).href);
      pdfLib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href;
    }
    return pdfLib;
  }
  async function openPdf(file) {
    const msg = $('paste-msg');
    msg.textContent = 'Opening the PDF.';
    try {
      const lib = await loadPdfLib();
      const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const n = Math.min(doc.numPages, MAX_PAGES);
      const pages = [];
      for (let i = 1; i <= n; i++) {
        msg.textContent = `Reading page ${i} of ${n}.`;
        const pg = await doc.getPage(i);
        const vp = pg.getViewport({ scale: 1 });
        const tc = await pg.getTextContent();
        pages.push({
          w: vp.width,
          h: vp.height,
          items: tc.items
            .filter((it) => it.transform && Math.abs(it.transform[1]) < 0.01 && Math.abs(it.transform[2]) < 0.01) // sideways text is a margin stamp
            .map((it) => ({
              s: it.str,
              x: it.transform[4],
              y: it.transform[5],
              h: it.height,
              w: it.width,
              eol: it.hasEOL,
            })),
        });
      }
      paper = { name: file.name.replace(/\.pdf$/i, ''), pages, total: doc.numPages, read: new Set(), data: null };
      if (!buildPaper()) {
        paper = null;
        msg.textContent = 'There is no text in this PDF. It is probably a scan, and a scan cannot be read here.';
        return;
      }
      msg.textContent = '';
      show('paper');
    } catch (err) {
      paper = null;
      msg.textContent =
        err && err.name === 'PasswordException'
          ? 'This PDF is locked with a password, so it cannot be read here.'
          : 'That file could not be read as a PDF.';
    }
  }
  function buildPaper() {
    paper.data = C.paperFromPages(paper.pages, { citations: $('paper-cites').checked });
    if (paper.data.stats.chars < 200 || !paper.data.sections.length) return false;
    renderPaper();
    return true;
  }
  function renderPaper() {
    const d = paper.data;
    const st = d.stats;
    $('paper-title').textContent = d.title || paper.name;
    const parts = [`${paper.total} ${plural(paper.total, 'page', 'pages')}.`];
    if (paper.total > MAX_PAGES) parts.push(`Only the first ${MAX_PAGES} were read.`);
    if (st.refs) parts.push('The reference list is left out.');
    if (st.dropped)
      parts.push(
        `${st.dropped} ${plural(st.dropped, 'line that looked like an equation or a table row is', 'lines that looked like equations or table rows are')} left out, and [equation] marks a gap inside a sentence.`,
      );
    if (st.notes)
      parts.push(
        `${st.notes} ${plural(st.notes, 'line', 'lines')} of small print, such as footnotes, ${plural(st.notes, 'is', 'are')} left out.`,
      );
    if (st.cites) parts.push(`${st.cites} citation ${plural(st.cites, 'mark', 'marks')} removed.`);
    parts.push(
      'Figures are not shown, only their captions. All of this is worked out from the layout, so check anything that matters against the PDF.',
    );
    $('paper-stats').textContent = parts.join(' ');
    const store = loadStore();
    const mu = store.pace && Number.isFinite(store.pace.mu) ? store.pace.mu : D.priorMu;
    let h = '';
    let total = 0;
    d.sections.forEach((sc, k) => {
      const secs = C.expectedSeconds(C.segment(sc.text), mu);
      total += secs;
      h += `<li><button type="button" data-sec="${k}" class="${sc.level === 2 ? 'sub ' : ''}${paper.read.has(k) ? 'is-done' : ''}"><span>${esc(sc.title || 'Untitled part')}</span><span>${paper.read.has(k) ? 'read, ' : ''}${C.fmtClock(secs)}</span></button></li>`;
    });
    $('paper-sections').innerHTML = h;
    $('paper-all').textContent = `Read the whole paper, about ${C.fmtClock(total)}`;
    $('paper-msg').textContent = '';
  }
  function startPaper(k) {
    const d = paper.data;
    const text = k === null ? C.paperText(d.sections) : d.sections[k].text;
    const title = k === null ? d.title || paper.name : d.sections[k].title || d.title || paper.name;
    paperPart = k;
    const r = startSession(text, title, $('ask-toggle').checked, 'paper');
    if (r.error !== undefined) $('paper-msg').textContent = 'There is nothing to read in that part.';
  }
  $('pdf-file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) openPdf(f);
  });
  $('pdf-file-home').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) {
      show('paste');
      openPdf(f);
    }
  });
  $('paper-cites').addEventListener('change', () => {
    if (paper) buildPaper();
  });
  $('paper-all').addEventListener('click', () => startPaper(null));
  $('paper-sections').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]');
    if (b) startPaper(Number(b.dataset.sec));
  });
  $('paper-back').addEventListener('click', () => {
    $('paste-msg').textContent = '';
    show('paste');
  });
  $('res-paper').addEventListener('click', () => {
    renderPaper();
    show('paper');
  });

  document.addEventListener('keydown', (e) => {
    if (current !== 'reader' || !S || S.done || S.sheet) return;
    if (e.target.closest && e.target.closest('button, a, input, textarea, summary')) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      onNext();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      onBack();
    } else if (e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      onDrifted();
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      toggleNote(S.cur);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S && !S.done) S.away = true;
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (current === 'home') renderExample();
      else if (current === 'results' && resultData) renderResults();
      else if (current === 'reader' && S && !S.done) {
        placeDot();
        scrollToCurrent();
      }
    }, 150);
  });

  renderExample();
  renderProfile();
  renderInbox();
  buildSwatches();
  applyTheme();
  window.__sr = {
    get session() {
      return S;
    },
    get result() {
      return resultData;
    },
    get chat() {
      return chat;
    },
    get store() {
      return mem;
    },
    get sync() {
      return syncState;
    },
    get sounds() {
      return soundCount;
    },
  };
})();
