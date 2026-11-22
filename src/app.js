/* Still Reading? — page behaviour. Sentences about a reading session are fixed templates filled with recorded or modelled values. */
(function () {
  'use strict';
  const C = window.SRCore;
  const Sample = window.SRSample;
  const D = C.DEFAULTS;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
  try { mem = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { mem = {}; }
  let remote = null;        // { state, notes }: document references in the reader's private subtree
  let remoteBusy = false;
  let remoteDirty = false;
  let syncState = 'local';  // 'local' | 'account'
  let downloads = null;
  const loadStore = () => mem;
  function saveLocal() {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage unavailable: the page works without it */ }
  }
  async function pushRemote() {
    if (!remote) return;
    if (remoteBusy) { remoteDirty = true; return; } // one write at a time; the latest state goes out next
    remoteBusy = true;
    try {
      const copy = JSON.parse(JSON.stringify(mem));
      const notes = copy.notes || [];
      delete copy.notes;
      await remote.state.set(copy);
      await remote.notes.set({ items: notes, rev: copy.rev || 0 });
    } catch (e) {
      const code = e && e.code;
      if (code !== 'unavailable' && code !== 'resource_exhausted') { remote = null; syncState = 'local'; onStoreChanged(); }
    }
    remoteBusy = false;
    if (remoteDirty) { remoteDirty = false; pushRemote(); }
  }
  function saveStore() {
    mem.rev = Date.now();
    saveLocal();
    pushRemote();
  }
  const storageLine = () => (syncState === 'account' ? 'Your notes and profile are kept with your account for this page.' : 'Your notes and profile are kept in this browser only.');
  function onStoreChanged() {
    if (current === 'home') renderProfile();
    else if (current === 'results' && resultData) renderNotes();
  }
  (async () => {
    try {
      if (!(window.claude && typeof window.claude.use === 'function')) return;
      const use = (name) => Promise.resolve(window.claude.use(name)).catch(() => null);
      use('downloads').then((d) => { downloads = d || null; document.documentElement.classList.toggle('has-downloads', !!downloads); });
      const [db, user] = await Promise.all([use('db'), use('user')]);
      if (!db || !user) return;
      const uid = await user.id();
      if (!uid) return;
      const state = db.doc('data/users/' + uid + '/state');
      const notes = db.doc('data/users/' + uid + '/notes');
      const [a, b] = await Promise.all([state.get(), notes.get()]);
      remote = { state, notes };
      syncState = 'account';
      const r = a.exists ? a.data() : null;
      if (r && (r.rev || 0) > (mem.rev || 0)) {
        const items = b.exists && b.data() && Array.isArray(b.data().items) ? b.data().items : [];
        mem = JSON.parse(JSON.stringify(Object.assign({}, r, { notes: items })));
        saveLocal();
      } else if (mem.rev) pushRemote();
      onStoreChanged();
    } catch (e) { /* stay on this browser's storage */ }
  })();

  /* ---------- views ---------- */
  const VIEWS = ['home', 'paste', 'writing', 'reader', 'results'];
  let current = 'home';
  function show(name) {
    current = name;
    for (const v of VIEWS) $(v).hidden = v !== name;
    if (name !== 'reader') $(name).scrollTop = 0;
    if (name !== 'results') stopReplay();
    if (name === 'home') renderProfile();
  }

  /* ---------- the trace chart ---------- */
  const ICON = {
    hollow: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    filled: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="currentColor"/></svg>',
    diamond: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 0.6 11.4 6 6 11.4 0.6 6Z" fill="currentColor"/></svg>',
    bracket: '<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true"><path d="M1.5 3.5V8.5H16.5V3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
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
    if (d.state.some((s) => !timed(s) && s !== 'unread')) items.push('<li>' + ICON.gap + 'not timed (break, skip or code)</li>');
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

    const ticks = [[2, '4×'], [1, '2×'], [0, '1×'], [-1, '½×'], [-2, '¼×']];
    let axis = `<svg width="${axisW}" height="${H}" viewBox="0 0 ${axisW} ${H}" aria-hidden="true">`;
    for (const [v, label] of ticks) axis += `<text x="${axisW - 6}" y="${f(yOf(v) + 4)}" text-anchor="end">${label}</text>`;
    axis += '</svg>';

    const p = [];
    p.push(`<svg width="${plotW}" height="${H}" viewBox="0 0 ${plotW} ${H}" role="img" aria-label="${esc(opts.label || 'Time per sentence compared with the usual time')}">`);
    const sd = Math.min(d.sigmaDoublings, CLIP);
    p.push(`<rect class="band" x="0" y="${f(yOf(sd))}" width="${plotW}" height="${f(yOf(-sd) - yOf(sd))}"/>`);
    for (const [v] of ticks) p.push(`<line class="${v === 0 ? 'base' : 'grid'}" x1="0" x2="${plotW}" y1="${f(yOf(v))}" y2="${f(yOf(v))}"/>`);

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

    p.push(`<rect class="sel" x="-99" y="${top - 1}" width="${f(step)}" height="${plotH + 2}" rx="2" visibility="hidden"/>`);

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
        p.push(`<path class="${cls}" d="M${f(x)},${f(mid)} V${f(t + r)} Q${f(x)},${f(t)} ${f(x + r)},${f(t)} H${f(x + bw - r)} Q${f(x + bw)},${f(t)} ${f(x + bw)},${f(t + r)} V${f(mid)} Z"/>`);
      } else {
        const b = mid + hgt;
        p.push(`<path class="${cls}" d="M${f(x)},${f(mid)} V${f(b - r)} Q${f(x)},${f(b)} ${f(x + r)},${f(b)} H${f(x + bw - r)} Q${f(x + bw)},${f(b)} ${f(x + bw)},${f(b - r)} V${f(mid)} Z"/>`);
      }
    }

    const my = top + plotH + 12;
    for (const m of d.markers || []) {
      const cx = m.i * step + step / 2;
      if (m.type === 'self') p.push(`<path class="mk" d="M${f(cx)},${my - 5.5} L${f(cx + 5.5)},${my} L${f(cx)},${my + 5.5} L${f(cx - 5.5)},${my} Z"/>`);
      else p.push(`<circle class="mk${m.type === 'said-on' ? ' hollow' : ''}" cx="${f(cx)}" cy="${my}" r="4.5"/>`);
    }
    for (let i = 0; i < n; i++) {
      if (i === 0 || (i + 1) % 10 === 0) {
        const anchor = i === 0 ? 'start' : 'middle';
        const tx = i === 0 ? 1 : i * step + step / 2;
        p.push(`<text x="${f(tx)}" y="${H - 3}" text-anchor="${anchor}">${i + 1}</text>`);
      }
    }
    for (let i = 0; i < n; i++) p.push(`<rect class="hit" data-i="${i}" x="${f(i * step)}" y="0" width="${f(step)}" height="${H}"/>`);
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
        else if (left + step > scroller.scrollLeft + scroller.clientWidth) scroller.scrollLeft = left + step - scroller.clientWidth;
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
      if (e.key === 'ArrowRight') { select(Math.min(n - 1, selected + 1), true); e.preventDefault(); }
      if (e.key === 'ArrowLeft') { select(Math.max(0, selected - 1), true); e.preventDefault(); }
    });
    return { select };
  }

  function mostRushed(d, run) {
    let best = run.from;
    for (let i = run.from; i <= run.to; i++) if (d.dev[i] !== null && d.dev[i] < (d.dev[best] === null ? Infinity : d.dev[best])) best = i;
    return best;
  }

  function sentenceDetail(d, chunks, i, who) {
    const st = d.state[i];
    const c = chunks[i];
    let h = `<p class="which">Sentence ${i + 1} of ${chunks.length}</p>`;
    h += c.kind === 'block' ? `<blockquote><code>${esc(c.text.length > 160 ? c.text.slice(0, 158) + '…' : c.text)}</code></blockquote>` : `<blockquote>${inlineHTML(c.text)}</blockquote>`;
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
      h += st === 'off'
        ? `<p>Off-rhythm, ${Math.round(d.pOff[i] * 100)}% likely. <span class="tag off">inferred</span></p>`
        : '<p>Followed the text. <span class="tag">inferred</span></p>';
    }
    return h;
  }

  /* ---------- the example on the start page ---------- */
  let exampleData = null;
  const sampleChunks = C.segment(Sample.text);
  function buildExample() {
    const truth = [[12, 16], [27, 29]];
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
      onSelect: (i) => { $('example-detail').innerHTML = sentenceDetail(d, sampleChunks, i, 'this reader'); },
    });
    $('example-legend').innerHTML = legendHTML(d);
    const caught = d.truth.filter(([a, b]) => d.runs.some((r) => r.from <= b && r.to >= a)).length;
    $('example-count').textContent = `This reader is simulated and drifted ${d.truth.length === 2 ? 'twice' : d.truth.length + ' times'}. The timings gave away ${caught} of the ${d.truth.length} lapses.`;
    trace.select(d.runs.length ? mostRushed(d, d.runs[0]) : 0);
  }

  /* ---------- a reading session ---------- */
  let S = null;
  let chunkEls = [];
  const page = $('page');

  // source: 'sample' | 'paste' | 'ask'
  function startSession(text, title, ask, source, note) {
    const parsed = C.parse(text);
    const chunks = parsed.chunks;
    const need = source === 'ask' ? 1 : 12;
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
      title, chunks, blocks: parsed.blocks, ask, source, note: note || '',
      tracker, warmup: tracker.o.warmup, notes: new Set(),
      predMu, knownPace, predicted: C.expectedSeconds(chunks, predMu), budget: source === 'ask' ? askedBudget : 0,
      cur: 0, maxSeen: -1, enter: 0, away: false, done: false,
      events: [], rereads: new Array(chunks.length).fill(0), rephrased: new Set(),
      lastAsk: -99, lastAskFlagged: false, cooldown: 6, nextControl: 0, rng: C.mulberry32(seed), sheet: null,
    };
    S.nextControl = S.warmup + 2 + Math.floor(S.rng() * 6);
    renderText(store.layout === 'flowing' ? 'flowing' : 'stacked');
    $('noted-chip').hidden = true;
    show('reader');
    setCurrent(0);
    return { ok: true };
  }

  function renderText(layout) {
    let h = S.title ? `<h1>${esc(S.title)}</h1>` : '';
    h += `<p class="hint">This should take ${S.knownPace ? 'you' : 'an average reader'} about ${C.fmtClock(S.predicted)}. Swipe up for the next sentence and down to go back, or use the buttons. Tap the sentence you are on, or one you have read, to mark it for your notes.${S.note ? ' ' + esc(S.note) : ''}</p>`;
    h += '<div class="layout-row"><span id="layout-label">Layout</span>'
      + '<button class="seg" type="button" data-layout="stacked" aria-describedby="layout-label">One sentence per line</button>'
      + '<button class="seg" type="button" data-layout="flowing" aria-describedby="layout-label">Paragraphs</button></div>';
    for (const b of S.blocks) {
      if (b.type === 'h') { h += `<h2 class="sub">${inlineHTML(b.text)}</h2>`; continue; }
      if (b.type === 'code' || b.type === 'table') {
        const c = S.chunks[b.chunks[0]];
        h += `<pre class="chunk" data-i="${c.i}">${esc(c.text)}</pre>`;
        continue;
      }
      h += b.type === 'li' ? `<p class="li"><span class="marker">${esc(b.marker)}</span>` : '<p>';
      for (const ci of b.chunks) h += `<span class="chunk" data-i="${ci}">${inlineHTML(S.chunks[ci].text)}</span><span class="gap"> </span>`;
      h += '</p>';
    }
    $('text').innerHTML = h;
    chunkEls = Array.from($('text').querySelectorAll('.chunk'));
    applyLayout(layout);
    page.scrollTop = 0;
  }

  function applyLayout(layout) {
    $('text').classList.toggle('stacked', layout === 'stacked');
    for (const b of $('text').querySelectorAll('.seg')) b.setAttribute('aria-pressed', String(b.dataset.layout === layout));
  }

  function scrollToCurrent() {
    const el = chunkEls[S.cur];
    if (!el) return;
    const pr = page.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const target = page.scrollTop + (er.top - pr.top) - page.clientHeight * 0.26;
    const topPos = S.cur === 0 ? 0 : Math.max(0, target);
    if (typeof page.scrollTo === 'function') page.scrollTo({ top: topPos, behavior: reduceMotion() ? 'auto' : 'smooth' });
    else page.scrollTop = topPos;
  }

  function setCurrent(i) {
    const n = S.chunks.length;
    S.cur = i;
    S.away = document.hidden === true;
    chunkEls.forEach((el, j) => {
      el.classList.toggle('is-current', j === i);
      el.classList.toggle('is-read', j !== i && j <= S.maxSeen);
    });
    scrollToCurrent();
    const done = Math.max(S.maxSeen + 1, 0);
    $('progress-fill').style.width = ((100 * done) / n).toFixed(1) + '%';
    $('progress').setAttribute('aria-valuemax', String(n));
    $('progress').setAttribute('aria-valuenow', String(done));
    $('count').textContent = `${i + 1} of ${n}`;
    $('back').disabled = i === 0;
    $('next').textContent = i === n - 1 ? 'Finish' : 'Next';
    S.enter = clock();
  }

  // Mark or unmark a sentence for the notes.
  function toggleNote(j) {
    if (!S || S.done || S.sheet || j < 0 || j >= S.chunks.length) return;
    if (S.notes.has(j)) S.notes.delete(j); else S.notes.add(j);
    chunkEls[j].classList.toggle('is-noted', S.notes.has(j));
    const k = S.notes.size;
    $('noted-chip').hidden = k === 0;
    $('noted-chip').textContent = `${k} ${plural(k, 'note', 'notes')}`;
  }

  function shouldAsk(i, p) {
    if (!S.ask || p === null) return false;
    if (i > S.chunks.length - 3) return false;
    const since = i - S.lastAsk;
    // A strong suspicion may follow a random question after two sentences; after its own kind it waits out the cooldown.
    if (S.tracker.flagNow()) return since >= (S.lastAskFlagged ? S.cooldown : 2);
    return since >= 6 && i >= S.nextControl;
  }

  function onNext() {
    if (!S || S.done || S.sheet) return;
    const i = S.cur;
    const last = S.chunks.length - 1;
    if (i > S.maxSeen) {
      const seconds = (clock() - S.enter) / 1000;
      // code blocks, and sentences you asked to have reworded, are not timed
      const kind = S.chunks[i].kind === 'block' || S.rephrased.has(i) ? 'aside' : S.away ? 'away' : 'read';
      S.tracker.record(i, seconds, kind);
      S.maxSeen = i;
      if (i === last) return finish();
      const p = S.tracker.pOffNow();
      if (shouldAsk(i, p)) { scrollToCurrent(); return openProbe(i, p); }
    } else {
      S.rereads[i]++;
      if (i === last) return finish();
    }
    setCurrent(i + 1);
  }

  function onBack() {
    if (!S || S.done || S.sheet) return;
    if (S.cur === 0) return scrollToCurrent();
    setCurrent(S.cur - 1);
  }

  // Tap a sentence to go there. Sentences jumped over get no time and carry no evidence.
  function jumpTo(j) {
    if (!S || S.done || S.sheet || j === S.cur || j < 0 || j >= S.chunks.length) return;
    if (j > S.cur) {
      for (let k = Math.max(S.cur, S.maxSeen + 1); k < j; k++) S.tracker.record(k, 0, S.chunks[k].kind === 'block' ? 'aside' : 'skip');
      S.maxSeen = Math.max(S.maxSeen, j - 1);
    }
    setCurrent(j);
  }

  /* ---------- questions about attention ---------- */
  function openSheet(title, body, buttons) {
    $('sheet-title').textContent = title;
    $('sheet-body').textContent = body;
    $('sheet-body').hidden = !body;
    $('sheet-body').classList.remove('reading');
    const box = $('sheet-actions');
    box.innerHTML = '';
    box.classList.toggle('one', buttons.length === 1);
    box.classList.toggle('three', buttons.length === 3);
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'btn ' + (b.primary ? 'cta' : 'ghost');
      el.id = b.id;
      el.textContent = b.label;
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
      { id: 'ans-on', label: 'On the text', run: () => {
        S.events.push({ type: 'probe', at: i, p, suspected, answer: 'on' });
        if (suspected) S.cooldown = Math.min(24, S.cooldown * 2); // a wrong suspicion (or deliberate skimming): ask less often
        closeSheet(); setCurrent(i + 1);
      } },
      { id: 'ans-off', label: 'Somewhere else', run: () => { S.events.push({ type: 'probe', at: i, p, suspected, answer: 'off' }); offerRewind(i, i + 1); } },
    ]);
  }

  // lastRead: the latest sentence with a recorded time. resume: where to carry on if the reader declines.
  function offerRewind(lastRead, resume) {
    const found = lastRead >= 0 && S.tracker.ready ? S.tracker.rewindTarget(lastRead) : null;
    const target = found !== null ? found : Math.max(0, resume - 3);
    const k = resume - target;
    S.sheet = { type: 'rewind' };
    if (k <= 0) {
      openSheet('Noted.', 'Start this sentence again.', [{ id: 'rw-stay', label: 'Carry on', primary: true, run: () => { closeSheet(); setCurrent(resume); } }]);
      return;
    }
    const body = found !== null
      ? `Your pace stopped following the text about ${k} ${plural(k, 'sentence', 'sentences')} ago.`
      : `The timings show nothing unusual, so this is a guess: ${k} ${plural(k, 'sentence', 'sentences')} back.`;
    const buttons = [
      { id: 'rw-back', label: 'Take me back', primary: true, run: () => { S.events.push({ type: 'rewind', from: resume, to: target, found: found !== null }); closeSheet(); setCurrent(target); } },
      { id: 'rw-stay', label: 'Keep going', run: () => { closeSheet(); setCurrent(resume); } },
    ];
    if (claudeOK) {
      buttons.push({ id: 'rw-explain', label: 'Tell me that part another way', run: () => {
        const idx = [];
        for (let j = target; j < resume; j++) idx.push(j);
        S.events.push({ type: 'rephrase', at: target, n: idx.length });
        openExplain(idx, 'stretch', () => { closeSheet(); setCurrent(resume); });
      } });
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
    if (S.sheet) { S.sheet = null; $('sheet').hidden = true; }
    if (S.maxSeen >= 0 && (S.source === 'ask' || S.tracker.validCount >= 8)) finish(); else { S = null; show('home'); renderExample(); }
  }

  /* ---------- another wording, from Claude ---------- */
  function onSimpler() {
    if (!S || S.done || S.sheet || !claudeOK) return;
    const i = S.cur;
    S.rephrased.add(i);
    S.events.push({ type: 'rephrase', at: i, n: 1 });
    openExplain([i], 'sentence', () => { closeSheet(); setCurrent(i); });
  }

  function openExplain(idx, scope, after) {
    const ctl = new AbortController();
    S.sheet = { type: 'explain' };
    openSheet('Another way to say it', 'Claude is rewording it.', [
      { id: 'ex-close', label: 'Back to the text', primary: true, run: () => { ctl.abort(); after(); } },
    ]);
    const live = () => S && S.sheet && S.sheet.type === 'explain' && !ctl.signal.aborted;
    const put = (t) => { if (live() && t) { $('sheet-body').classList.add('reading'); $('sheet-body').textContent = t; } };
    rephrase(S.chunks, idx, scope, put, ctl.signal).then(put).catch((err) => {
      if (!live()) return;
      $('sheet-body').classList.remove('reading');
      $('sheet-body').textContent = claudeError(err);
    });
  }

  /* ---------- swiping: any swipe moves the page by exactly one sentence ---------- */
  let drag = null;
  page.addEventListener('pointerdown', (e) => {
    if (!S || S.done || S.sheet) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, top: page.scrollTop, moved: false, touch: e.pointerType !== 'mouse', target: e.target };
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
      if (j === S.cur || j <= S.maxSeen) toggleNote(j); else jumpTo(j);
    }
  }
  page.addEventListener('pointerup', (e) => endDrag(e, false));
  page.addEventListener('pointercancel', (e) => endDrag(e, true));
  // Claim the drag, so the browser starts no scroll or fling of its own. A fling left running would swallow the next tap.
  page.addEventListener('touchmove', (e) => { if (drag && drag.moved && e.cancelable) e.preventDefault(); }, { passive: false });

  // Mouse wheel and trackpad: one sentence per gesture, however long the gesture runs on.
  let wheelAcc = 0;
  let wheelLock = false;
  let wheelTimer = 0;
  page.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!S || S.done || S.sheet) return;
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { wheelAcc = 0; wheelLock = false; }, 160);
    if (wheelLock) return;
    wheelAcc += e.deltaY;
    if (wheelAcc > 30) { wheelLock = true; onNext(); } else if (wheelAcc < -30) { wheelLock = true; onBack(); }
  }, { passive: false });

  $('text').addEventListener('click', (e) => {
    const b = e.target.closest('.seg');
    if (!b || !S) return;
    const store = loadStore();
    store.layout = b.dataset.layout;
    saveStore(store);
    applyLayout(b.dataset.layout);
    scrollToCurrent();
  });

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
  let chat = [];     // the conversation so far, as sent to Claude
  let asking = null; // { ctl, from, msg }
  let claudeUsed = false; // Claude has answered on this page load, so the reader has already allowed it
  let timeBudget = 0;     // seconds the reader said they have; 0 = no limit
  let askedBudget = 0;    // the budget the answer now being read was written for

  const paceWpm = () => { const p = loadStore().pace; return p && Number.isFinite(p.mu) ? Math.round(60 / Math.exp(p.mu)) : 240; };

  // The brief, plus the time the reader has and their profile.
  function readerBrief(seconds) {
    const m = loadStore();
    let b = BRIEF;
    if (seconds) b += `\n- The reader has ${seconds} seconds and reads about ${paceWpm()} words a minute. Write close to ${C.wordBudget(seconds, paceWpm())} words and stop there, even if more could be said.`;
    if (m.useProfile !== false && m.profile && m.profile.text) b += '\n\nAbout this reader, written from their own reading notes. Write to fit it:\n' + m.profile.text;
    return b;
  }

  // What the last reading showed: what the reader marked, and what may not have landed.
  function focusBlock() {
    const r = resultData;
    if (!r) return '';
    const text = (i) => '"' + r.chunks[i].text.slice(0, 200) + '"';
    const parts = [];
    if (r.notes.length) parts.push('- marked these sentences as the ones that mattered: ' + r.notes.slice(0, 8).map((n) => text(n.si)).join('; '));
    const rushed = [];
    for (const run of r.d.runs) for (let i = run.from; i <= run.to && rushed.length < 4; i++) rushed.push(i);
    if (rushed.length) parts.push('- went through these without their usual attention, so they may not have landed: ' + rushed.map(text).join('; '));
    if (r.rephrased.length) parts.push('- asked for simpler wording of: ' + r.rephrased.slice(0, 4).map(text).join('; '));
    const missed = quiz ? quiz.items.filter((it) => it.given !== null && it.given !== it.answer).map((it) => it.ci) : [];
    if (missed.length) parts.push('- got a check question wrong about: ' + missed.map(text).join('; '));
    if (!parts.length) return '';
    const todo = (r.notes.length ? 'Build on what they marked. ' : '') + (parts.length > (r.notes.length ? 1 : 0) ? 'Briefly cover again what did not land, in other words, before going on. ' : '');
    return '\n\n(Reading your last answer, the reader:\n' + parts.join('\n') + '\n' + todo + 'Do not mention this note.)';
  }

  function sampleFn() {
    try {
      if (window.claude && typeof window.claude.use === 'function') return Promise.resolve(window.claude.use('sample')).catch(() => null);
    } catch (e) { /* fall through */ }
    return Promise.resolve(null);
  }

  let claudeOK = false; // true once this view is known to reach Claude
  sampleFn().then((s) => { claudeOK = !!s; document.documentElement.classList.toggle('has-claude', claudeOK); });

  function claudeError(err) {
    const code = err && err.code;
    if (code === 'unavailable') return 'This view cannot reach Claude.';
    if (code === 'not_granted') return 'Asking Claude was not allowed for this page.';
    if (code === 'rate_limited') return 'Claude is busy right now. Wait a minute, then try again.';
    return 'Could not get an answer' + (err && err.message ? ': ' + err.message : '.');
  }

  // Ask Claude to say sentences idx[0]..idx[last] of `chunks` another way. onText receives the text as it grows.
  async function rephrase(chunks, idx, scope, onText, signal) {
    const sample = await sampleFn();
    if (!sample) throw { code: 'unavailable' };
    const from = idx[0];
    const to = idx[idx.length - 1];
    const before = chunks.slice(Math.max(0, from - 3), from).map((c) => c.text).join(' ');
    const passage = chunks.slice(from, to + 1).map((c) => c.text).join(' ');
    const prompt = [
      'A reader lost the thread on the passage below. Say it another way so that it is easier to take in.',
      '- Plainer words and shorter sentences than the original.',
      '- Keep every fact and number. Add nothing that is not in the passage, except one everyday comparison if it truly helps.',
      scope === 'sentence' ? '- At most two sentences.' : '- At most ' + clamp(idx.length + 1, 2, 6) + ' sentences.',
      '- Plain text only: no lists, no bold, no preamble. Output only the rewording.',
      '',
      'What came just before, for context only:',
      before || '(this is the start of the text)',
      '',
      'Passage to reword:',
      passage,
    ].join('\n');
    const res = await sample(prompt, { modelTier: 'quick', signal, onText: (ev) => { if (ev && typeof ev.text === 'string') onText(ev.text); } });
    claudeUsed = true;
    return res && typeof res.text === 'string' ? res.text.trim() : '';
  }

  function askFailed(job, text) {
    asking = null;
    show(job.from);
    if (job.from === 'home') renderExample();
    job.msg.textContent = text;
  }

  async function askClaude(question, from, msgEl, fresh) {
    question = question.trim();
    if (!question) { msgEl.textContent = 'Type a question first.'; return; }
    if (asking) return;
    msgEl.textContent = '';
    const history = fresh ? [] : chat;
    const budget = timeBudget;
    const content = history.length
      ? question + (budget ? `\n\n(This time the reader has ${budget} seconds: write close to ${C.wordBudget(budget, paceWpm())} words.)` : '') + focusBlock()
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
        onText: (ev) => { if (asking === job && ev && typeof ev.text === 'string') $('writing-text').textContent = ev.text; },
      });
      if (asking !== job) return;
      const text = res && typeof res.text === 'string' ? res.text.trim() : '';
      if (!text) return askFailed(job, 'Claude sent back nothing. Ask again.');
      asking = null;
      claudeUsed = true;
      askedBudget = budget;
      chat = messages.concat([{ role: 'assistant', content: text }]);
      const r = startSession(text, question, true, 'ask', res.truncated ? 'Claude ran out of room, so this answer is cut off at the end.' : '');
      if (r.error !== undefined) { show(from); msgEl.textContent = 'Claude sent back nothing readable. Ask again.'; }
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
    try { job.ctl.abort(); } catch (e) { /* nothing to stop */ }
    show(job.from);
    if (job.from === 'home') renderExample();
  }

  /* ---------- results ---------- */
  function tallyOf(events) {
    const t = { susOff: 0, susOn: 0, calmOff: 0, calmOn: 0, self: 0, selfNoticed: 0 };
    for (const e of events) {
      if (e.type === 'probe') {
        if (e.suspected) { if (e.answer === 'off') t.susOff++; else t.susOn++; } else if (e.answer === 'off') t.calmOff++; else t.calmOn++;
      } else if (e.type === 'self') { t.self++; if (e.noticed) t.selfNoticed++; }
    }
    return t;
  }
  const addTally = (a, b) => { const o = {}; for (const k of Object.keys(b)) o[k] = (a && a[k] ? a[k] : 0) + b[k]; return o; };

  let resultData = null;
  function finish() {
    S.done = true;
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
    const marked = Array.from(S.notes).filter((i) => i < sum.n).sort((a, b) => a - b);
    const notes = marked.map((i) => ({ id: sid + '-' + i, t: stamp, title: S.title || fallbackTitle, si: i, src: S.chunks[i].text.slice(0, 400), note: '' }));
    store.notes = (store.notes || []).concat(notes).slice(-200);

    // what this session adds to the profile; predicted and actual time over the sentences that were timed
    let nw = 0; let ow = 0; let oc = 0; let secs = 0; let predicted = 0;
    const passedPool = [];
    for (let i = 0; i < sum.n; i++) {
      const c = S.chunks[i];
      const st = sum.state[i];
      if (timed(st)) { secs += sum.seconds[i]; predicted += D.overhead + Math.exp(S.predMu + Math.log(c.load)); }
      if (c.kind === 'block' || st === 'skip' || st === 'unread') continue;
      if (S.notes.has(i)) nw += c.words; else { ow += c.words; oc++; passedPool.push(i); }
    }
    const passed = [];
    if (marked.length) {
      const r = C.mulberry32(C.hashString(sid));
      while (passed.length < 6 && passedPool.length) passed.push(S.chunks[passedPool.splice(Math.floor(r() * passedPool.length), 1)[0]].text.slice(0, 220));
    }
    store.history = (store.history || []).concat([{
      t: stamp, source: S.source, n: sum.n, timed: sum.on + sum.off,
      wpm: sum.ready && sum.on + sum.off >= 8 ? Math.round(sum.wpm) : null,
      off: sum.off, firstOff: sum.runs.length ? Math.round((1000 * sum.runs[0].from) / Math.max(1, sum.n - 1)) / 1000 : null,
      notes: marked.length, rephrased: S.rephrased.size, nw, ow, oc, passed, secs: Math.round(secs), predicted: Math.round(predicted),
    }]).slice(-60);
    saveStore();

    const markers = [];
    for (const e of S.events) {
      if (e.type === 'probe' && e.at < sum.n) markers.push({ i: e.at, type: e.answer === 'off' ? 'said-off' : 'said-on' });
      if (e.type === 'self' && e.at < sum.n) markers.push({ i: e.at, type: 'self' });
    }
    resultData = {
      d: Object.assign({}, sum, { markers }), chunks: S.chunks, session, all: store.tally, sessions: store.sessions,
      title: S.title || fallbackTitle, source: S.source, warmup: S.warmup, notes, stamp,
      rephrased: Array.from(S.rephrased).sort((a, b) => a - b), secs, predicted, knownPace: S.knownPace, budget: S.budget,
    };
    quiz = null;
    show('results');
    renderResults();
    if (notes.length && claudeOK && claudeUsed) writeNotes(); // Claude has already been allowed on this page: no extra tap
    if (!reduceMotion() && sum.n >= 4) replayTimer = setTimeout(playReplay, 700);
  }

  function verdict(t) {
    const sus = t.susOff + t.susOn;
    const calm = t.calmOff + t.calmOn;
    if (sus < 5 || calm < 5) return 'Too few answers to mean anything yet. Around twenty of each kind starts to tell you something.';
    const diff = t.susOff / sus - t.calmOff / calm;
    if (diff >= 0.2) return 'So far its suspicions line up with your answers.';
    if (diff <= 0.05) return 'So far its suspicions are no better than asking at random. For you, the signal may not be there.';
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
      sub = d.runs.length === 1
        ? `It stopped following in one stretch, ${d.runs[0].to - d.runs[0].from + 1} ${plural(d.runs[0].to - d.runs[0].from + 1, 'sentence', 'sentences')} long.`
        : `It stopped following in ${d.runs.length} stretches.`;
    }
    if (d.skipped) sub += ` ${d.skipped} ${plural(d.skipped, 'step was', 'steps were')} not timed (breaks, skips or code).`;
    if (d.n < chunks.length) sub += ` You stopped after sentence ${d.n} of ${chunks.length}.`;
    if (counted >= 3) {
      sub += ` ${resultData.knownPace ? 'Predicted for you' : 'Predicted for an average reader'}: ${C.fmtClock(resultData.predicted)}. You took ${C.fmtClock(resultData.secs)}.`;
      if (resultData.budget) sub += ` You asked for ${C.fmtClock(resultData.budget)}.`;
    }
    $('res-head').textContent = head;
    $('res-sub').textContent = sub;
    $('follow-form').hidden = source !== 'ask';
    $('follow-msg').textContent = '';

    const trace = renderTrace($('res-trace'), d, {
      label: 'Your time per sentence against your usual time for a sentence like it.',
      onSelect: (i) => { $('res-detail').innerHTML = sentenceDetail(d, chunks, i, 'you'); },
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
      h += '<p>No stretch stood out. Either you were with the text throughout, or your lapses do not show in your timing.</p>';
    } else {
      for (const r of d.runs) {
        const len = r.to - r.from + 1;
        const where = len === 1 ? `Sentence ${r.from + 1}` : `Sentences ${r.from + 1} to ${r.to + 1}`;
        const first = chunks[r.from].text;
        const snip = first.length > 90 ? first.slice(0, 88).replace(/\s+\S*$/, '') + '…' : first;
        const full = chunks.slice(r.from, r.to + 1).map((c) => (c.kind === 'block' ? esc(c.text) : inlineHTML(c.text))).join(' ');
        h += `<div class="stretch"><p class="where">${where}</p><p class="snip">${esc(snip)}</p><details><summary>Read ${plural(len, 'it', 'them')} again here</summary><p class="full">${full}</p></details>`
          + `<button class="seg needs-claude" type="button" data-explain="${r.from}-${r.to}">Tell me this part another way</button><p class="explain-out" hidden></p></div>`;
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
        if (sus) a += ` When it suspected a lapse, you said “somewhere else” ${session.susOff} of ${sus} ${plural(sus, 'time', 'times')}.`;
        if (calm) a += ` When it suspected nothing, you said “somewhere else” ${session.calmOff} of ${calm} ${plural(calm, 'time', 'times')}.`;
        a += '</p>';
      }
      if (session.self === 1) a += `<p>You pressed “I drifted” once. The timings ${session.selfNoticed ? 'had already moved' : 'had not moved'} by then.</p>`;
      else if (session.self) a += `<p>You pressed “I drifted” ${session.self} times. The timings had already moved in ${session.selfNoticed} of them.</p>`;
    }
    const t = all || session;
    const totalAsked = t.susOff + t.susOn + t.calmOff + t.calmOn;
    if (totalAsked) {
      a += `<table class="two"><caption>${sessions > 1 ? `All ${sessions} sessions in this browser` : 'This session'}</caption><thead><tr><th>It suspected</th><th class="num">You said on the text</th><th class="num">You said somewhere else</th></tr></thead><tbody>`
        + `<tr><th>a lapse</th><td class="num">${t.susOn}</td><td class="num">${t.susOff}</td></tr>`
        + `<tr><th>nothing</th><td class="num">${t.calmOn}</td><td class="num">${t.calmOff}</td></tr></tbody></table>`;
      a += `<p>${verdict(t)}</p>`;
    }
    $('res-asked').innerHTML = a;

    // pace and what the labels mean
    let pc = '<h2>How to read this</h2><p>Off-rhythm means your times stopped tracking the sentences: long ones rushed, short ones lingered over, several in a row.</p>';
    if (d.ready) pc += `<p>Your pace on this text was about ${Math.round(d.wpm / 5) * 5} words a minute.</p>`;
    pc += '<p><span class="tag" style="margin-left:0">recorded</span> The seconds between your swipes or taps.</p>'
      + '<p><span class="tag" style="margin-left:0">modelled</span> How long each sentence should take you, from its length and your pace.</p>'
      + '<p><span class="tag off" style="margin-left:0">inferred</span> Which stretches were off-rhythm. Only you know whether you had drifted or were skimming on purpose.</p>';
    $('res-pace').innerHTML = pc;

    // every sentence
    const LABEL = { off: 'Off-rhythm', on: 'Followed', unread: 'Not read', skip: 'Skipped', aside: 'Not timed', away: 'Set aside', pause: 'Set aside' };
    let tb = '<thead><tr><th class="num">No.</th><th>Sentence</th><th class="num">Took</th><th class="num">Usual</th><th>Reading</th></tr></thead><tbody>';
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

  function say(id, text) { const el = $(id); if (el) el.textContent = text; }
  function copyText(text, msgId) {
    const fail = () => say(msgId, 'Copying is blocked here. Select the text and copy it by hand.');
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) return fail();
      navigator.clipboard.writeText(text).then(() => say(msgId, 'Copied.'), fail);
    } catch (e) { fail(); }
  }
  function saveFile(filename, data, msgId) {
    if (!downloads) return;
    downloads.save({ filename, data }).then(() => say(msgId, 'Saved.'), (err) => {
      if (err && err.code === 'declined') return;
      say(msgId, err && err.code === 'rate_limited' ? 'Another save is still open. Finish that one first.' : 'The file could not be saved here. Copy the notes instead.');
    });
  }

  function renderNotes() {
    const { notes, title, stamp } = resultData;
    const box = $('res-notes');
    if (!notes.length) {
      box.innerHTML = '<h2>Your notes</h2><p class="note">You marked nothing this time. While reading, tap the sentence you are on, or one you have read, to mark it.</p>';
      return;
    }
    const written = notes.every((n) => n.note);
    let h = '<h2>Your notes</h2><ul class="notes-list">';
    for (const n of notes) {
      h += `<li><p class="n">${esc(n.note || n.src)}</p><p class="src">${n.note ? `From sentence ${n.si + 1}: ${esc(n.src)}` : `Sentence ${n.si + 1}, as written`}</p></li>`;
    }
    h += `</ul><p class="msg" id="notes-msg" role="status">${notesBusy ? 'Claude is turning your marks into notes.' : ''}</p><div class="actions">`;
    if (!written) h += `<button class="btn cta needs-claude" id="notes-write" type="button"${notesBusy ? ' disabled' : ''}>Turn marks into notes</button>`;
    h += '<button class="btn ghost" id="notes-copy" type="button">Copy notes</button><button class="btn ghost needs-downloads" id="notes-save" type="button">Save as a file</button></div>';
    h += `<p class="note">${storageLine()}</p>`;
    box.innerHTML = h;
    if ($('notes-write')) $('notes-write').addEventListener('click', writeNotes);
    $('notes-copy').addEventListener('click', () => copyText(C.notesMarkdown(title, stamp, notes), 'notes-msg'));
    $('notes-save').addEventListener('click', () => saveFile(C.notesFilename(title, stamp), C.notesMarkdown(title, stamp, notes), 'notes-msg'));
  }

  // One call: every marked sentence becomes a note that stands on its own.
  async function writeNotes() {
    if (notesBusy || !resultData || !resultData.notes.length) return;
    const mine = resultData;
    const { notes, chunks, title } = mine;
    notesBusy = true;
    renderNotes();
    const done = (msg) => { notesBusy = false; if (resultData === mine && current === 'results') { renderNotes(); if (msg) say('notes-msg', msg); } };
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
      notes.map((n, k) => `${k + 1}. before: ${chunks.slice(Math.max(0, n.si - 2), n.si).map((c) => c.text).join(' ') || '(start of the text)'}\n   marked: ${chunks[n.si].text}`).join('\n'),
    ].join('\n');
    try {
      const res = await sample(prompt, { modelTier: 'default' });
      claudeUsed = true;
      const m = res && typeof res.text === 'string' ? res.text.match(/\[[\s\S]*\]/) : null;
      const arr = m ? JSON.parse(m[0]) : null;
      if (!Array.isArray(arr) || arr.length !== notes.length || !arr.every((x) => typeof x === 'string' && x.trim())) {
        return done('The notes came back unreadable, so your marked sentences are kept as written. Try again if you like.');
      }
      const byId = new Map((loadStore().notes || []).map((n) => [n.id, n]));
      notes.forEach((n, k) => { n.note = arr[k].trim(); const stored = byId.get(n.id); if (stored) stored.note = n.note; });
      saveStore();
      done('');
    } catch (err) {
      done(err && err.code ? claudeError(err) : 'The notes came back unreadable, so your marked sentences are kept as written.');
    }
  }

  /* ---------- profile: how you read and what you mark, for you and for Claude ---------- */
  let profileBusy = false;

  function profileText() {
    const m = loadStore();
    const lines = C.measuredProfile(m.history || [], m.quiz || null);
    let t = 'How I read, measured by Still Reading?:\n' + lines.map((l) => '- ' + l.replace(/^You read/, 'I read').replace(/^You asked/, 'I asked').replace(/your pace/g, 'my pace').replace(/you mark/g, 'I mark').replace(/you pass/g, 'I pass').replace(/you followed/g, 'I followed')).join('\n');
    if (m.profile && m.profile.text) t += '\n\nWhat I pay attention to, written from ' + m.profile.count + ' of my reading notes:\n' + m.profile.text;
    return t + '\n';
  }

  function renderProfile() {
    const m = loadStore();
    const hist = m.history || [];
    const notes = m.notes || [];
    const box = $('profile');
    let h = '<h2>Your reading profile</h2>';
    if (!hist.length) {
      box.innerHTML = h + '<p class="note">Nothing yet. After a few texts this shows your pace, where you tend to fade and what you mark, and Claude writes to fit it.</p>';
      return;
    }
    h += '<ul>' + C.measuredProfile(hist, m.quiz || null).map((l) => `<li>${esc(l)} <span class="tag">recorded</span></li>`).join('') + '</ul>';
    if (m.profile && m.profile.text) {
      h += `<p class="profile-text">${esc(m.profile.text)}</p><p class="note">Written by Claude from ${m.profile.count} of your notes. <span class="tag off">inferred</span></p>`;
    } else if (notes.length < MIN_NOTES) {
      h += `<p class="note">You have ${notes.length} ${plural(notes.length, 'note', 'notes')}. From ${MIN_NOTES} on, Claude can describe what you pay attention to.</p>`;
    }
    h += `<p class="msg" id="profile-msg" role="status">${profileBusy ? 'Claude is reading your notes.' : ''}</p><div class="actions">`;
    if (notes.length >= MIN_NOTES) h += `<button class="btn ghost needs-claude" id="profile-write" type="button"${profileBusy ? ' disabled' : ''}>${m.profile ? 'Update from my notes' : 'Describe what I pay attention to'}</button>`;
    h += '<button class="btn ghost" id="profile-copy" type="button">Copy profile</button>';
    if (notes.length) h += '<button class="btn ghost" id="notes-all-copy" type="button">Copy all notes</button><button class="btn ghost needs-downloads" id="notes-all-save" type="button">Save all notes</button>';
    h += '</div>';
    h += `<label class="check" for="use-profile"><input type="checkbox" id="use-profile"${m.useProfile === false ? '' : ' checked'}> <span>Use this profile when I ask Claude here</span></label>`;
    h += `<p class="note">${storageLine()} Copy the profile into your Claude preferences and the normal chat can write to fit it too.</p>`;
    h += '<div id="wipe"><button class="link" id="wipe-ask" type="button">Delete my notes and profile</button></div>';
    box.innerHTML = h;
    $('wipe-ask').addEventListener('click', () => {
      $('wipe').innerHTML = '<p class="msg">This removes every note, your pace and your profile, here and in your account for this page. It cannot be undone.</p>'
        + '<div class="actions"><button class="btn ghost" id="wipe-yes" type="button">Delete everything</button><button class="btn ghost" id="wipe-no" type="button">Keep it</button></div>';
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
      $('notes-all-copy').addEventListener('click', () => copyText(C.allNotesMarkdown(loadStore().notes || []), 'profile-msg'));
      $('notes-all-save').addEventListener('click', () => saveFile('reading-notes-' + C.dayStamp(Date.now()) + '.md', C.allNotesMarkdown(loadStore().notes || []), 'profile-msg'));
    }
    $('use-profile').addEventListener('change', (e) => { loadStore().useProfile = e.target.checked; saveStore(); });
  }

  async function writeProfile() {
    if (profileBusy) return;
    const m = loadStore();
    const notes = (m.notes || []).slice(-60);
    if (notes.length < MIN_NOTES) return;
    profileBusy = true;
    renderProfile();
    const done = (msg) => { profileBusy = false; if (current === 'home') { renderProfile(); if (msg) say('profile-msg', msg); } };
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
      passed.slice(-40).map((p) => '- ' + p).join('\n') || '(none recorded)',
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
      if (c.para !== para) { h += (para >= 0 ? '</p>' : '') + '<p>'; para = c.para; }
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
    miniEls.forEach((el) => { el.className = 'm'; });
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
    if (targets.length < 2) { $('res-quiz').innerHTML = ''; return; }
    const flagged = targets.filter((i) => d.state[i] === 'off').length;
    $('res-quiz').innerHTML = '<h2>Did it stick?</h2>'
      + `<p>${targets.length} quick questions, written by Claude from sentences you just read${flagged ? `, ${flagged} of them from a stretch flagged off-rhythm` : ''}. The flags were set before you answer.</p>`
      + '<p class="msg" id="quiz-msg" role="status"></p>'
      + '<div class="actions"><button class="btn ghost" id="quiz-start" type="button">Check what stuck</button></div>';
    $('quiz-start').addEventListener('click', () => startQuiz(targets));
  }

  async function startQuiz(targets) {
    const { d, chunks } = resultData;
    const mine = resultData;
    $('quiz-start').disabled = true;
    $('quiz-msg').textContent = 'Claude is writing the questions.';
    const fail = (t) => { if (resultData === mine && $('quiz-start')) { $('quiz-msg').textContent = t; $('quiz-start').disabled = false; } };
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
      chunks.slice(0, d.n).filter((c) => c.kind !== 'block').map((c) => c.text).join(' '),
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
        for (let a = 2; a > 0; a--) { const b = Math.floor(rng() * (a + 1)); const tmp = order[a]; order[a] = order[b]; order[b] = tmp; }
        items.push({ ci: targets[t], question: q.question.trim(), options: order.map((o) => q.options[o].trim()), answer: order.indexOf(q.answer), given: null });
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
      b.addEventListener('click', () => { if (it.given === null) { it.given = Number(b.dataset.k); renderQuizQuestion(); } });
    }
    if ($('quiz-next')) $('quiz-next').addEventListener('click', () => { if (quiz.at === quiz.items.length - 1) renderQuizEnd(); else { quiz.at++; renderQuizQuestion(); } });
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
    const t = store.quiz;
    let h = '<h2>Did it stick?</h2>';
    h += `<p>Sentences you followed: ${s.onRight} of ${s.onTotal} right.${s.offTotal ? ` Sentences flagged off-rhythm: ${s.offRight} of ${s.offTotal} right.` : ''}</p>`;
    if (t.onTotal + t.offTotal > s.onTotal + s.offTotal) {
      h += `<p>All checks in this browser: followed ${t.onRight} of ${t.onTotal}${t.offTotal ? `, flagged ${t.offRight} of ${t.offTotal}` : ''}.</p>`;
    }
    let read;
    if (t.onTotal < 5 || t.offTotal < 5) read = 'Too few questions yet to say whether the flags mean anything for you. It needs at least five of each kind.';
    else {
      const diff = t.onRight / t.onTotal - t.offRight / t.offTotal;
      read = diff >= 0.2 ? 'So far you miss more from the stretches it flags. For you, the flags mean something.'
        : diff <= 0.05 ? 'So far you do just as well on flagged stretches. For you, the flags may not mean much.'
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
    const put = (t) => { if (t) out.textContent = t; };
    rephrase(resultData.chunks, idx, 'stretch', put).then(put).catch((err) => { out.textContent = claudeError(err); b.disabled = false; });
  });

  /* ---------- wiring ---------- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest ? e.target.closest('.time-row .seg') : null;
    if (!b) return;
    timeBudget = Number(b.dataset.seconds) || 0;
    for (const x of document.querySelectorAll('.time-row .seg')) x.setAttribute('aria-pressed', String(Number(x.dataset.seconds) === timeBudget));
  });
  $('replay-btn').addEventListener('click', playReplay);
  $('simpler').addEventListener('click', onSimpler);
  $('ask-form').addEventListener('submit', (e) => { e.preventDefault(); askClaude($('ask-text').value, 'home', $('ask-msg'), true); });
  $('follow-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('follow-text').value;
    askClaude(q, 'results', $('follow-msg'), false).then(() => { if (current === 'reader') $('follow-text').value = ''; });
  });
  $('follow-new').addEventListener('click', () => { chat = []; show('home'); renderExample(); $('ask-text').value = ''; $('ask-text').focus(); });
  $('writing-cancel').addEventListener('click', cancelAsk);
  $('start-sample').addEventListener('click', () => startSession(Sample.text, Sample.title, true, 'sample'));
  $('open-paste').addEventListener('click', () => { $('paste-msg').textContent = ''; show('paste'); });
  $('paste-back').addEventListener('click', () => { show('home'); renderExample(); });
  $('paste-start').addEventListener('click', () => {
    const text = $('paste-text').value.trim();
    if (!text) { $('paste-msg').textContent = 'Paste some text first.'; return; }
    const r = startSession(text, '', $('ask-toggle').checked, 'paste');
    if (r.error !== undefined) {
      $('paste-msg').textContent = `That is ${r.error} ${plural(r.error, 'sentence', 'sentences')}. It needs at least twelve to learn your pace.`;
    }
  });
  $('next').addEventListener('click', onNext);
  $('back').addEventListener('click', onBack);
  $('drifted').addEventListener('click', onDrifted);
  $('stop').addEventListener('click', onStop);
  $('res-paste').addEventListener('click', () => { $('paste-msg').textContent = ''; show('paste'); });
  $('res-home').addEventListener('click', () => { show('home'); renderExample(); });

  document.addEventListener('keydown', (e) => {
    if (current !== 'reader' || !S || S.done || S.sheet) return;
    if (e.target.closest && e.target.closest('button, a, input, textarea, summary')) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); onNext(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); onBack(); }
    else if (e.key === 'd' || e.key === 'D') { e.preventDefault(); onDrifted(); }
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); toggleNote(S.cur); }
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
      else if (current === 'reader' && S && !S.done) scrollToCurrent();
    }, 150);
  });

  renderExample();
  renderProfile();
  window.__sr = { get session() { return S; }, get result() { return resultData; }, get chat() { return chat; }, get store() { return mem; }, get sync() { return syncState; } };
})();
