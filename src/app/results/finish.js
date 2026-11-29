/* The end of a session: tallies of the answers, what is kept in memory (pace, notes, history) and the result
 * shown. The history entries and notes kept here are what the profile is measured from, so their field names
 * are a storage format: do not rename them. Used by the session, the voice and stopping. */
import { app } from '../state.js';
import { core, DEFAULTS, reduceMotion } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { show } from '../views.js';
import { timed } from './trace-chart.js';
import { renderResults } from './results.js';
import { writeNotes } from '../notes.js';
import { pushLast } from '../chat-bridge.js';
import { playReplay } from './replay.js';

// timed chunks a session needs before its pace is kept as the reader's
const MIN_TIMED_FOR_PACE = 8;
// words of the first chunk that stand in for a missing title
const TITLE_WORDS = 7;
// characters of a marked chunk kept with its note, and the most notes kept in all
const NOTE_SOURCE_CHARS = 400;
const MAX_NOTES = 200;
// chunks read without marking kept per session for the profile (picked at random), and characters of each
const PASSED_SAMPLE = 6;
const PASSED_CHARS = 220;
// sessions kept in the history
const MAX_HISTORY = 60;
// the replay starts by itself this many ms after the results show, for texts of at least REPLAY_MIN_CHUNKS
const REPLAY_DELAY_MS = 700;
const REPLAY_MIN_CHUNKS = 4;

/**
 * The tracker's summary of a session, as the results and the trace chart read it (in app.resultData.d).
 * @typedef {object} Summary
 * @property {number} n chunks read (the rest were not reached)
 * @property {string[]} state per chunk: 'on', 'off', 'unread', 'skip', 'aside', 'away' or 'pause'
 * @property {Array<{ from: number, to: number }>} runs the off-pace stretches, first to last chunk
 * @property {Array<number|null>} seconds per chunk: the time taken
 * @property {number[]} expected per chunk: the time the reader's pace predicts
 * @property {Array<number|null>} dev per chunk: how far off the prediction it was, in doublings
 * @property {number[]} pOff per chunk: the probability it was read off pace
 * @property {number} on chunks that followed the text
 * @property {number} off chunks read off pace
 * @property {boolean} ready whether there were enough timed chunks to judge
 */

/**
 * The finished session as the results show it (app.resultData).
 * @typedef {object} ResultData
 * @property {Summary} d the tracker's summary, with the probe markers
 * @property {object[]} chunks the session's chunks
 * @property {object} session this session's tally of answers; all: the tally of every session in this browser
 * @property {object[]} notes the marked chunks, as kept in memory
 * @property {number[]} rephrased the chunks Help reworded; figured: the chunks it drew
 * @property {number} secs seconds taken over the timed chunks; predicted: the seconds predicted for them
 */

// count the answers: to probes on suspicion (sus) or at random (calm), and "I drifted" (self)
function tallyOf(events) {
  const tally = { susOff: 0, susOn: 0, calmOff: 0, calmOn: 0, self: 0, selfNoticed: 0 };
  for (const e of events) {
    if (e.type === 'probe') {
      if (e.suspected) {
        if (e.answer === 'off') tally.susOff++;
        else tally.susOn++;
      } else if (e.answer === 'off') tally.calmOff++;
      else tally.calmOn++;
    } else if (e.type === 'self') {
      tally.self++;
      if (e.noticed) tally.selfNoticed++;
    }
  }
  return tally;
}
/**
 * Two tallies added key by key.
 * @param {object|undefined} a the running tally, or nothing yet
 * @param {object} b the tally to add; its keys are the result's keys
 * @returns {object}
 */
export const addTally = (a, b) => {
  const total = {};
  for (const k of Object.keys(b)) total[k] = (a && a[k] ? a[k] : 0) + b[k];
  return total;
};
/** Finish the session: keep what it showed, show the results, and start the replay. */
export function finish() {
  app.session.done = true;
  if (app.session.source === 'paper' && app.paper && app.paperPart !== undefined) {
    if (app.paperPart === null) app.paper.data.sections.forEach((_, k) => app.paper.read.add(k));
    else app.paper.read.add(app.paperPart);
  }
  const sum = app.session.tracker.summary();
  const sessionTally = tallyOf(app.session.events);
  const store = loadStore();
  const stamp = Date.now();
  const sid = stamp.toString(36);
  store.sessions = (store.sessions || 0) + 1;
  store.tally = addTally(store.tally, sessionTally);
  const paceKnown = sum.ready && sum.on + sum.off >= MIN_TIMED_FOR_PACE;
  if (paceKnown) store.pace = { mu: sum.mu, sigma: sum.sigma };

  // notes: the marked sentences, as written; Claude can turn them into notes afterwards
  const fallbackTitle = app.session.chunks[0].text.split(/\s+/).slice(0, TITLE_WORDS).join(' ');
  const marked = Array.from(app.session.notes)
    .filter((i) => i < sum.n)
    .sort((a, b) => a - b);
  const notes = marked.map((i) => ({
    id: sid + '-' + i,
    t: stamp,
    title: app.session.title || fallbackTitle,
    si: i,
    src: app.session.chunks[i].text.slice(0, NOTE_SOURCE_CHARS),
    note: '',
  }));
  store.notes = (store.notes || []).concat(notes).slice(-MAX_NOTES);

  // what this session adds to the profile; predicted and actual time over the sentences that were timed
  let markedWords = 0;
  let passedWords = 0;
  let passedCount = 0;
  let secs = 0;
  let predicted = 0;
  const passedPool = [];
  for (let i = 0; i < sum.n; i++) {
    const chunk = app.session.chunks[i];
    const state = sum.state[i];
    if (timed(state)) {
      secs += sum.seconds[i];
      predicted += DEFAULTS.overhead + Math.exp(app.session.predMu + Math.log(chunk.load));
    }
    if (chunk.kind === 'block' || state === 'skip' || state === 'unread') continue;
    if (app.session.notes.has(i)) markedWords += chunk.words;
    else {
      passedWords += chunk.words;
      passedCount++;
      passedPool.push(i);
    }
  }
  const passed = [];
  if (marked.length) {
    const rng = core.mulberry32(core.hashString(sid));
    while (passed.length < PASSED_SAMPLE && passedPool.length) {
      const pick = passedPool.splice(Math.floor(rng() * passedPool.length), 1)[0];
      passed.push(app.session.chunks[pick].text.slice(0, PASSED_CHARS));
    }
  }
  store.history = (store.history || [])
    .concat([
      {
        t: stamp,
        source: app.session.source,
        n: sum.n,
        timed: sum.on + sum.off,
        wpm: paceKnown ? Math.round(sum.wpm) : null,
        off: sum.off,
        firstOff: sum.runs.length ? Math.round((1000 * sum.runs[0].from) / Math.max(1, sum.n - 1)) / 1000 : null,
        notes: marked.length,
        rephrased: app.session.rephrased.size,
        nw: markedWords,
        ow: passedWords,
        oc: passedCount,
        passed,
        secs: Math.round(secs),
        predicted: Math.round(predicted),
      },
    ])
    .slice(-MAX_HISTORY);
  saveStore();

  const markers = [];
  for (const e of app.session.events) {
    if (e.type === 'probe' && e.at < sum.n)
      markers.push({ i: e.at, type: e.answer === 'off' ? 'said-off' : 'said-on' });
    if (e.type === 'self' && e.at < sum.n) markers.push({ i: e.at, type: 'self' });
  }
  app.resultData = {
    d: Object.assign({}, sum, { markers }),
    chunks: app.session.chunks,
    session: sessionTally,
    all: store.tally,
    sessions: store.sessions,
    title: app.session.title || fallbackTitle,
    source: app.session.source,
    warmup: app.session.warmup,
    notes,
    stamp,
    rephrased: Array.from(app.session.rephrased).sort((a, b) => a - b),
    figured: Array.from(app.session.figured).sort((a, b) => a - b),
    shortened: !!app.session.full,
    secs,
    predicted,
    knownPace: app.session.knownPace,
    budget: app.session.budget,
  };
  app.quiz = null;
  show('results');
  renderResults();
  pushLast();
  // Claude has already been allowed on this page: no extra tap
  if (notes.length && app.claudeOK && app.claudeUsed) writeNotes();
  if (!reduceMotion() && sum.n >= REPLAY_MIN_CHUNKS) app.replayTimer = setTimeout(playReplay, REPLAY_DELAY_MS);
}
