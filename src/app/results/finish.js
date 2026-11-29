/* The end of a session: tallies of the answers, what is kept (pace, notes, history) and the result shown.
 * Used by the session, the voice and stopping. */
import { app } from '../state.js';
import { core, DEFAULTS, reduceMotion } from '../util.js';
import { loadStore, saveStore } from '../store.js';
import { show } from '../views.js';
import { timed } from './trace-chart.js';
import { renderResults } from './results.js';
import { writeNotes } from '../notes.js';
import { pushLast } from '../chat-bridge.js';
import { playReplay } from './replay.js';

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
export const addTally = (a, b) => {
  const o = {};
  for (const k of Object.keys(b)) o[k] = (a && a[k] ? a[k] : 0) + b[k];
  return o;
};
export function finish() {
  app.session.done = true;
  if (app.session.source === 'paper' && app.paper && app.paperPart !== undefined) {
    if (app.paperPart === null) app.paper.data.sections.forEach((_, k) => app.paper.read.add(k));
    else app.paper.read.add(app.paperPart);
  }
  const sum = app.session.tracker.summary();
  const session = tallyOf(app.session.events);
  const store = loadStore();
  const stamp = Date.now();
  const sid = stamp.toString(36);
  store.sessions = (store.sessions || 0) + 1;
  store.tally = addTally(store.tally, session);
  if (sum.ready && sum.on + sum.off >= 8) store.pace = { mu: sum.mu, sigma: sum.sigma };

  // notes: the marked sentences, as written; Claude can turn them into notes afterwards
  const fallbackTitle = app.session.chunks[0].text.split(/\s+/).slice(0, 7).join(' ');
  const marked = Array.from(app.session.notes)
    .filter((i) => i < sum.n)
    .sort((a, b) => a - b);
  const notes = marked.map((i) => ({
    id: sid + '-' + i,
    t: stamp,
    title: app.session.title || fallbackTitle,
    si: i,
    src: app.session.chunks[i].text.slice(0, 400),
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
    const c = app.session.chunks[i];
    const st = sum.state[i];
    if (timed(st)) {
      secs += sum.seconds[i];
      predicted += DEFAULTS.overhead + Math.exp(app.session.predMu + Math.log(c.load));
    }
    if (c.kind === 'block' || st === 'skip' || st === 'unread') continue;
    if (app.session.notes.has(i)) nw += c.words;
    else {
      ow += c.words;
      oc++;
      passedPool.push(i);
    }
  }
  const passed = [];
  if (marked.length) {
    const r = core.mulberry32(core.hashString(sid));
    while (passed.length < 6 && passedPool.length)
      passed.push(app.session.chunks[passedPool.splice(Math.floor(r() * passedPool.length), 1)[0]].text.slice(0, 220));
  }
  store.history = (store.history || [])
    .concat([
      {
        t: stamp,
        source: app.session.source,
        n: sum.n,
        timed: sum.on + sum.off,
        wpm: sum.ready && sum.on + sum.off >= 8 ? Math.round(sum.wpm) : null,
        off: sum.off,
        firstOff: sum.runs.length ? Math.round((1000 * sum.runs[0].from) / Math.max(1, sum.n - 1)) / 1000 : null,
        notes: marked.length,
        rephrased: app.session.rephrased.size,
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
  for (const e of app.session.events) {
    if (e.type === 'probe' && e.at < sum.n)
      markers.push({ i: e.at, type: e.answer === 'off' ? 'said-off' : 'said-on' });
    if (e.type === 'self' && e.at < sum.n) markers.push({ i: e.at, type: 'self' });
  }
  app.resultData = {
    d: Object.assign({}, sum, { markers }),
    chunks: app.session.chunks,
    session,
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
  if (notes.length && app.claudeOK && app.claudeUsed) writeNotes(); // Claude has already been allowed on this page: no extra tap
  if (!reduceMotion() && sum.n >= 4) app.replayTimer = setTimeout(playReplay, 700);
}
