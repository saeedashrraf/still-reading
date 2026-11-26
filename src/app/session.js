/* A reading session: starting one on a text, moving to the next or previous sentence, jumping, marking, the
 * timing of each sentence, and cutting the text again when the step size changes.
 * Used by the start page, the reader's buttons and keys, swiping, Help, the voice and the PDF reader. */
import { app } from './state.js';
import { $, C, D, clamp, clock, plural } from './util.js';
import { loadStore } from './store.js';
import { SOUND } from './sound.js';
import { show } from './views.js';
import { page, paintWhere, renderText, scrollToCurrent } from './reader-view.js';
import { cutOptions, layoutNow } from './settings.js';
import { paintSweep } from './highlight.js';
import { paintThread } from './thread.js';
import { VOICE, speakFrom } from './voice.js';
import { openProbe, shouldAsk } from './probes.js';
import { paintHl } from './settings-panel.js';
import { finish } from './results/finish.js';

/* ---------- a reading session ---------- */

// source: 'sample' | 'paste' | 'ask'
// extra: { full, before } when this text is Claude's shortened version of `full`
export function startSession(text, title, ask, source, note, extra) {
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
  app.S = {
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
    budget: source === 'ask' ? app.askedBudget : 0,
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
  app.S.nextControl = app.S.warmup + 2 + Math.floor(app.S.rng() * 6);
  app.S.cutKey = JSON.stringify(cutOptions());
  renderText(layoutNow());
  $('noted-chip').hidden = true;
  app.S.onTitle = !!title && !window.__srSkipTitle; // the title is the first thing read: the first Next moves on to the first sentence
  show('reader');
  page.scrollTop = 0; // the page may still sit where the last text was left
  setCurrent(0);
  return { ok: true };
}
/** A change of step size (or of layout, which also sets it) takes effect at once: the text is cut again and you stay at
 *  the same words. Sentences already passed are not timed again, so their dots are plain grey from here.
 *  While a voice is reading, or a sheet is open, it waits for the next text. Returns whether it re-cut. */
export function recutIfNeeded() {
  if (!app.S || app.S.done || app.S.cutKey === JSON.stringify(cutOptions())) return false;
  if (app.S.sheet || VOICE.on) {
    $('parts-note').hidden = false;
    return false;
  }
  const startOf = (cs, i) => {
    let w = 0;
    for (let k = 0; k < i; k++) w += cs[k].words;
    return w;
  };
  const at = startOf(app.S.chunks, app.S.cur),
    marked = [...app.S.notes].map((i) => startOf(app.S.chunks, i)),
    onTitle = !!app.S.onTitle && app.S.cur === 0;
  const parsed = C.parse(app.S.text, cutOptions());
  const find = (w) => {
    let sum = 0;
    for (const c of parsed.chunks) {
      sum += c.words;
      if (sum > w) return c.i;
    }
    return parsed.chunks.length - 1;
  };
  const cur = find(at);
  app.S.chunks = parsed.chunks;
  app.S.blocks = parsed.blocks;
  app.S.cutKey = JSON.stringify(cutOptions());
  app.S.tracker = new C.Tracker(app.S.chunks, app.S.tracker.o);
  app.S.notes = new Set(marked.map(find));
  app.S.rereads = new Array(app.S.chunks.length).fill(0);
  app.S.rephrased = new Set();
  app.S.untimed = new Set();
  app.S.figured = new Set();
  app.S.predicted = C.expectedSeconds(app.S.chunks, app.S.predMu);
  for (let k = 0; k < cur; k++) app.S.tracker.record(k, 0, app.S.chunks[k].kind === 'block' ? 'aside' : 'skip');
  app.S.maxSeen = cur - 1;
  app.S.lastAsk = cur;
  app.S.onTitle = onTitle;
  renderText(layoutNow());
  for (const j of app.S.notes) if (app.chunkEls[j]) app.chunkEls[j].classList.add('is-noted');
  setCurrent(onTitle ? 0 : cur);
  paintHl();
  $('parts-note').hidden = true;
  $('settings').hidden = false;
  $('aa').setAttribute('aria-expanded', 'true'); // renderText closes the panels; this one is in use
  return true;
}
export function setCurrent(i) {
  const n = app.S.chunks.length;
  app.S.cur = i;
  app.S.away = document.hidden === true;
  const onTitle = !!app.S.onTitle && i === 0;
  if (!onTitle) app.S.onTitle = false;
  app.chunkEls.forEach((el, j) => {
    el.classList.toggle('is-current', j === i && !onTitle);
    el.classList.toggle('is-read', j !== i && j <= app.S.maxSeen);
  });
  const h1 = $('text').querySelector('.head h1');
  if (h1) h1.classList.toggle('is-current', onTitle);
  paintSweep(i, onTitle);
  const was = $('text').querySelector('.is-here');
  const now = onTitle
    ? null
    : app.chunkEls[i]
      ? app.chunkEls[i].tagName === 'PRE'
        ? app.chunkEls[i]
        : app.chunkEls[i].parentElement
      : null;
  if (was && was !== now) was.classList.remove('is-here');
  if (now) now.classList.add('is-here');
  paintWhere(i);
  paintThread(i, onTitle);
  scrollToCurrent();
  const done = Math.max(app.S.maxSeen + 1, 0);
  $('progress-fill').style.width = ((100 * done) / n).toFixed(1) + '%';
  $('progress-fill').style.setProperty('--p', ((100 * done) / n).toFixed(1) + '%');
  $('progress').setAttribute('aria-valuemax', String(n));
  $('progress').setAttribute('aria-valuenow', String(done));
  $('back').disabled = i === 0 && (onTitle || !app.S.title);
  $('next').textContent = i === n - 1 ? 'Finish' : 'Next';
  app.S.enter = clock();
}

// Mark or unmark a sentence for the notes.
export function toggleNote(j) {
  if (!app.S || app.S.done || app.S.sheet || j < 0 || j >= app.S.chunks.length) return;
  if (app.S.notes.has(j)) {
    app.S.notes.delete(j);
    SOUND.unmark();
  } else {
    app.S.notes.add(j);
    SOUND.mark();
  }
  app.chunkEls[j].classList.toggle('is-noted', app.S.notes.has(j));
  const k = app.S.notes.size;
  $('noted-chip').hidden = k === 0;
  $('noted-chip').textContent = `${k} ${plural(k, 'note', 'notes')}`;
}

export function onNext() {
  if (!app.S || app.S.done || app.S.sheet) return;
  if (app.S.onTitle) {
    // from the title to the first sentence: nothing to time yet
    app.S.onTitle = false;
    if (!VOICE.on) SOUND.next();
    setCurrent(0);
    if (VOICE.on) speakFrom(0);
    return;
  }
  const i = app.S.cur;
  const last = app.S.chunks.length - 1;
  if (i > app.S.maxSeen) {
    const seconds = (clock() - app.S.enter) / 1000;
    // code blocks, and sentences where you opened Help, are not timed
    const kind =
      app.S.chunks[i].kind === 'block' || app.S.rephrased.has(i) || app.S.untimed.has(i) || VOICE.on
        ? 'aside'
        : app.S.away
          ? 'away'
          : 'read';
    app.S.tracker.record(i, seconds, kind);
    app.S.maxSeen = i;
    if (i === last) {
      SOUND.done();
      return finish();
    }
    const p = app.S.tracker.pOffNow();
    if (shouldAsk(i, p)) {
      scrollToCurrent();
      SOUND.ask();
      return openProbe(i, p);
    }
  } else {
    app.S.rereads[i]++;
    if (i === last) {
      SOUND.done();
      return finish();
    }
  }
  if (!VOICE.on) SOUND.next();
  setCurrent(i + 1);
  if (VOICE.on) speakFrom(app.S.cur);
}

export function onBack() {
  if (!app.S || app.S.done || app.S.sheet) return;
  if (app.S.cur === 0 && app.S.title && !app.S.onTitle) {
    // back from the first sentence to the title
    app.S.onTitle = true;
    if (!VOICE.on) SOUND.back();
    setCurrent(0);
    if (VOICE.on) speakFrom(0);
    return;
  }
  if (app.S.cur === 0) return scrollToCurrent();
  if (!VOICE.on) SOUND.back();
  setCurrent(app.S.cur - 1);
  if (VOICE.on) speakFrom(app.S.cur);
}

// Tap a sentence to go there. Sentences jumped over get no time and carry no evidence.
export function jumpTo(j) {
  if (!app.S || app.S.done || app.S.sheet || j < 0 || j >= app.S.chunks.length) return;
  if (app.S.onTitle && j === app.S.cur) {
    app.S.onTitle = false;
    setCurrent(j);
    if (VOICE.on) speakFrom(j);
    return;
  }
  if (j === app.S.cur) return;
  app.S.onTitle = false;
  if (j > app.S.cur) {
    for (let k = Math.max(app.S.cur, app.S.maxSeen + 1); k < j; k++)
      app.S.tracker.record(k, 0, app.S.chunks[k].kind === 'block' ? 'aside' : 'skip');
    app.S.maxSeen = Math.max(app.S.maxSeen, j - 1);
  }
  setCurrent(j);
  if (VOICE.on) speakFrom(app.S.cur);
}
