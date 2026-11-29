/* The reading session: starting one on a text, moving to the next or previous chunk, jumping, marking, the
 * timing of each chunk, and cutting the text again when the chunk size changes. The session lives in
 * app.session (its shape is the ReadingSession typedef in state.js).
 * Used by the start page, the reader's buttons and keys, swiping, Help, the voice and the PDF reader. */
import { app } from './state.js';
import { $, core, DEFAULTS, clamp, clock, plural } from './util.js';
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
import { samePlaces } from '../reader/session.js';

// chunks a pasted text needs before the tracker can learn a pace from it
const MIN_PASTED_CHUNKS = 12;
// when the reader's pace is stored, it counts as this many chunks already seen, and timing is trusted after this
// many chunks (instead of the core's longer warm-up)
const KNOWN_PACE_WEIGHT = 3;
const KNOWN_PACE_WARMUP = 3;
// chunks a suspicion waits after the question an earlier suspicion raised; probes.js doubles it after a wrong one
const FIRST_COOLDOWN = 6;
// the first question at a random moment comes this many chunks after the warm-up, plus 0 to CONTROL_SPREAD - 1 more
const CONTROL_AFTER_WARMUP = 2;
const CONTROL_SPREAD = 6;

/**
 * Start reading a text: cut it into chunks, set up the tracker (with the reader's stored pace, if any), draw it
 * and show the reader.
 * @param {string} text the text, in Markdown
 * @param {string} title its title, or ''
 * @param {boolean} ask whether to ask questions about attention
 * @param {'sample'|'paste'|'ask'|'chat'|'paper'} source where it came from
 * @param {string} [note] a line shown under the title
 * @param {{ full: object, before: number }} [extra] when this text is Claude's shortened version: `full` is the
 *   full text's { text, title, ask, source, note } and `before` its number of chunks
 * @returns {{ ok: true } | { error: number }} error: the number of chunks, when there are too few to read
 */
export function startSession(text, title, ask, source, note, extra) {
  // an answer that opens with its own title as a heading would show the title twice
  if (title) text = text.replace(/^\s*#{1,3}[ \t]*([^\n]+)\n/, (m, t) => (t.trim() === title.trim() ? '' : m));
  const parsed = core.parse(text, cutOptions());
  const chunks = parsed.chunks;
  const need = source === 'ask' || source === 'chat' || source === 'paper' || extra ? 1 : MIN_PASTED_CHUNKS;
  if (extra)
    note = `Claude shortened this from ${extra.before} sentences to ${chunks.length}. A shorter version leaves things out. Help brings the full text back.`;
  if (chunks.length < need) return { error: chunks.length };
  const store = loadStore();
  const opts = {};
  if (store.pace && Number.isFinite(store.pace.mu)) {
    opts.priorMu = store.pace.mu;
    opts.priorN = KNOWN_PACE_WEIGHT;
    opts.warmup = KNOWN_PACE_WARMUP; // it already knows roughly how fast you read
    if (Number.isFinite(store.pace.sigma))
      opts.priorSigma = clamp(store.pace.sigma, DEFAULTS.sigmaMin, DEFAULTS.sigmaMax);
  }
  const seed = (core.hashString(text) ^ ((store.sessions || 0) + 1)) >>> 0;
  const tracker = new core.Tracker(chunks, opts);
  const knownPace = opts.priorMu !== undefined;
  const predMu = knownPace ? opts.priorMu : DEFAULTS.priorMu;
  app.session = {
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
    predicted: core.expectedSeconds(chunks, predMu),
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
    cooldown: FIRST_COOLDOWN,
    nextControl: 0,
    rng: core.mulberry32(seed),
    sheet: null,
  };
  app.session.nextControl = app.session.warmup + CONTROL_AFTER_WARMUP + Math.floor(app.session.rng() * CONTROL_SPREAD);
  app.session.cutKey = JSON.stringify(cutOptions());
  renderText(layoutNow());
  $('noted-chip').hidden = true;
  // the title is the first thing read: the first Next moves on to the first sentence
  app.session.onTitle = !!title && !window.__srSkipTitle;
  show('reader');
  page.scrollTop = 0; // the page may still sit where the last text was left
  setCurrent(0);
  return { ok: true };
}
/**
 * Make a change of chunk size (or of layout, which also sets it) take effect at once: the text is cut again and
 * the reader stays at the same words. Chunks already passed are not timed again, so their dots are plain grey
 * from here. While a voice is reading, or a sheet is open, the change waits for the next text.
 * @returns {boolean} whether the text was cut again
 */
export function recutIfNeeded() {
  if (!app.session || app.session.done || app.session.cutKey === JSON.stringify(cutOptions())) return false;
  if (app.session.sheet || VOICE.on) {
    $('parts-note').hidden = false;
    return false;
  }
  const onTitle = !!app.session.onTitle && app.session.cur === 0;
  const parsed = core.parse(app.session.text, cutOptions());
  const { cur, marks } = samePlaces(app.session.chunks, parsed.chunks, app.session.cur, app.session.notes);
  app.session.chunks = parsed.chunks;
  app.session.blocks = parsed.blocks;
  app.session.cutKey = JSON.stringify(cutOptions());
  app.session.tracker = new core.Tracker(app.session.chunks, app.session.tracker.o);
  app.session.notes = new Set(marks);
  app.session.rereads = new Array(app.session.chunks.length).fill(0);
  app.session.rephrased = new Set();
  app.session.untimed = new Set();
  app.session.figured = new Set();
  app.session.predicted = core.expectedSeconds(app.session.chunks, app.session.predMu);
  for (let k = 0; k < cur; k++)
    app.session.tracker.record(k, 0, app.session.chunks[k].kind === 'block' ? 'aside' : 'skip');
  app.session.maxSeen = cur - 1;
  app.session.lastAsk = cur;
  app.session.onTitle = onTitle;
  renderText(layoutNow());
  for (const j of app.session.notes) if (app.chunkEls[j]) app.chunkEls[j].classList.add('is-noted');
  setCurrent(onTitle ? 0 : cur);
  paintHl();
  $('parts-note').hidden = true;
  $('settings').hidden = false;
  $('aa').setAttribute('aria-expanded', 'true'); // renderText closes the panels; this one is in use
  return true;
}
/**
 * Move the reader to chunk i: mark it as current, repaint the highlight, the thread and the progress bar, scroll
 * it into view and start timing it.
 * @param {number} i the chunk's number (0 also stands for the title while app.session.onTitle is set)
 */
export function setCurrent(i) {
  const n = app.session.chunks.length;
  app.session.cur = i;
  app.session.away = document.hidden === true;
  const onTitle = !!app.session.onTitle && i === 0;
  if (!onTitle) app.session.onTitle = false;
  app.chunkEls.forEach((chunk, j) => {
    chunk.classList.toggle('is-current', j === i && !onTitle);
    chunk.classList.toggle('is-read', j !== i && j <= app.session.maxSeen);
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
  const done = Math.max(app.session.maxSeen + 1, 0);
  $('progress-fill').style.width = ((100 * done) / n).toFixed(1) + '%';
  $('progress-fill').style.setProperty('--p', ((100 * done) / n).toFixed(1) + '%');
  $('progress').setAttribute('aria-valuemax', String(n));
  $('progress').setAttribute('aria-valuenow', String(done));
  $('back').disabled = i === 0 && (onTitle || !app.session.title);
  $('next').textContent = i === n - 1 ? 'Finish' : 'Next';
  app.session.enter = clock();
}

/**
 * Mark a chunk for the notes, or unmark it.
 * @param {number} j the chunk's number
 */
export function toggleNote(j) {
  if (!app.session || app.session.done || app.session.sheet || j < 0 || j >= app.session.chunks.length) return;
  if (app.session.notes.has(j)) {
    app.session.notes.delete(j);
    SOUND.unmark();
  } else {
    app.session.notes.add(j);
    SOUND.mark();
  }
  app.chunkEls[j].classList.toggle('is-noted', app.session.notes.has(j));
  const k = app.session.notes.size;
  $('noted-chip').hidden = k === 0;
  $('noted-chip').textContent = `${k} ${plural(k, 'note', 'notes')}`;
}

/** Next: time the chunk just read, then ask a question, finish, or move on, whichever is due. */
export function onNext() {
  if (!app.session || app.session.done || app.session.sheet) return;
  if (app.session.onTitle) {
    // from the title to the first sentence: nothing to time yet
    app.session.onTitle = false;
    if (!VOICE.on) SOUND.next();
    setCurrent(0);
    if (VOICE.on) speakFrom(0);
    return;
  }
  const i = app.session.cur;
  const last = app.session.chunks.length - 1;
  if (i > app.session.maxSeen) {
    const seconds = (clock() - app.session.enter) / 1000;
    // code blocks, and sentences where you opened Help, are not timed
    const kind =
      app.session.chunks[i].kind === 'block' || app.session.rephrased.has(i) || app.session.untimed.has(i) || VOICE.on
        ? 'aside'
        : app.session.away
          ? 'away'
          : 'read';
    app.session.tracker.record(i, seconds, kind);
    app.session.maxSeen = i;
    if (i === last) {
      SOUND.done();
      return finish();
    }
    const p = app.session.tracker.pOffNow();
    if (shouldAsk(i, p)) {
      scrollToCurrent();
      SOUND.ask();
      return openProbe(i, p);
    }
  } else {
    app.session.rereads[i]++;
    if (i === last) {
      SOUND.done();
      return finish();
    }
  }
  if (!VOICE.on) SOUND.next();
  setCurrent(i + 1);
  if (VOICE.on) speakFrom(app.session.cur);
}

/** Back: to the chunk before, or from the first chunk to the title. */
export function onBack() {
  if (!app.session || app.session.done || app.session.sheet) return;
  if (app.session.cur === 0 && app.session.title && !app.session.onTitle) {
    // back from the first sentence to the title
    app.session.onTitle = true;
    if (!VOICE.on) SOUND.back();
    setCurrent(0);
    if (VOICE.on) speakFrom(0);
    return;
  }
  if (app.session.cur === 0) return scrollToCurrent();
  if (!VOICE.on) SOUND.back();
  setCurrent(app.session.cur - 1);
  if (VOICE.on) speakFrom(app.session.cur);
}

/**
 * Go to a chunk the reader tapped. Chunks jumped over get no time and carry no evidence about attention.
 * @param {number} j the chunk's number
 */
export function jumpTo(j) {
  if (!app.session || app.session.done || app.session.sheet || j < 0 || j >= app.session.chunks.length) return;
  if (app.session.onTitle && j === app.session.cur) {
    app.session.onTitle = false;
    setCurrent(j);
    if (VOICE.on) speakFrom(j);
    return;
  }
  if (j === app.session.cur) return;
  app.session.onTitle = false;
  if (j > app.session.cur) {
    for (let k = Math.max(app.session.cur, app.session.maxSeen + 1); k < j; k++)
      app.session.tracker.record(k, 0, app.session.chunks[k].kind === 'block' ? 'aside' : 'skip');
    app.session.maxSeen = Math.max(app.session.maxSeen, j - 1);
  }
  setCurrent(j);
  if (VOICE.on) speakFrom(app.session.cur);
}
