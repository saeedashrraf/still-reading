/* Moving through a session: setting the current chunk, timing the one you leave, a step forward or back, a jump to
 * a tapped chunk or a heading, and cutting the article again when the step size changes. The session object itself
 * is state.session, made by build() in view.js. Every chunk is given to the tracker once only: timed when read,
 * 'skip' when jumped over, heard or left during listening. */
import { samePlaces } from '../reader/session.js';
import { togglePanel } from './settings-panel.js';
import { ask, finish } from './sheets.js';
import { click } from './sound.js';
import { now, state } from './state.js';
import { build, paint, panel, scrollToCur, sheetEl } from './view.js';
import { listenStop } from './voice.js';

// Hz of the click for each kind of move, so the ear can tell them apart
const TONE_NEXT = 880;
const TONE_BACK = 660;
const TONE_JUMP = 760;
const TONE_FINISH = 520;
// chunks to read after one probe before the next may be asked, so the question does not nag
const PROBE_GAP = 8;

/** Makes chunk i current, starts its clock, shows it and scrolls to it. @param {number} i a chunk, or -1 for the title */
export function setCur(i) {
  state.session.cur = i;
  state.session.t0 = now();
  state.session.away = false;
  paint();
  scrollToCur();
}
// Gives the tracker the time on the current chunk, once. kind: how it was left, when not simply read.
function record(kind) {
  const i = state.session.cur;
  if (i < 0 || state.session.timed.has(i)) return;
  state.session.timed.add(i);
  const chunk = state.session.chunks[i];
  state.session.tracker.record(
    i,
    (now() - state.session.t0) / 1000,
    kind || (state.session.away ? 'away' : chunk.kind === 'block' ? 'aside' : 'read'),
  );
}
/** One step: forward times the chunk you leave, may finish the article or ask the probe; back is not timed.
 *  @param {number} direction 1 forward, -1 back */
export function step(direction) {
  if (!state.session || !sheetEl.hidden) return;
  if (!panel.hidden) togglePanel(false);
  if (state.speaking) listenStop();
  if (direction > 0) {
    const first = !state.session.timed.has(state.session.cur);
    record();
    if (state.session.cur >= state.session.chunks.length - 1) {
      click(TONE_FINISH);
      return finish();
    }
    click(TONE_NEXT);
    setCur(state.session.cur + 1);
    if (
      first &&
      state.session.tracker.ready &&
      state.session.tracker.flagNow() &&
      state.session.cur - state.session.lastAsk > PROBE_GAP
    )
      ask();
  } else if (state.session.cur >= 0) {
    click(TONE_BACK);
    setCur(state.session.cur - 1);
  }
}
/** Goes to a tapped chunk. Chunks jumped over are given to the tracker as skipped. @param {number} i the chunk */
export function jump(i) {
  if (!state.session || !sheetEl.hidden || i === state.session.cur) return;
  if (state.speaking) listenStop();
  if (i > state.session.cur) {
    record();
    for (let k = state.session.cur + 1; k < i; k++)
      if (!state.session.timed.has(k)) {
        state.session.timed.add(k);
        state.session.tracker.record(k, 0, 'skip');
      }
  }
  click(TONE_JUMP);
  setCur(i);
}
/** Goes to a chunk from the contents, which has stopped the voice and closed its sheet itself.
 *  @param {number} i the chunk, or -1 for the title */
export function jumpTo(i) {
  if (i === state.session.cur) return;
  if (i > state.session.cur) {
    record();
    for (let k = Math.max(0, state.session.cur + 1); k < i; k++)
      if (!state.session.timed.has(k)) {
        state.session.timed.add(k);
        state.session.tracker.record(k, 0, 'skip');
      }
  }
  click(TONE_JUMP);
  setCur(i);
}
/** Makes a change of step size (or of layout, which also sets it) take effect at once: the article is cut again
 *  and the reader stays at the same words. Chunks already passed are not timed again, so their dots are plain grey
 *  from here. */
export function recut() {
  const old = state.session;
  if (state.speaking) listenStop();
  state.session = build(state.art);
  const placed = samePlaces(old.chunks, state.session.chunks, old.cur, old.marks);
  for (const k of ['began', 'asked', 'drifted', 'answered', 'sent', 'voiceWords', 'hue'])
    if (old[k] !== undefined) state.session[k] = old[k];
  for (const i of placed.marks) state.session.marks.add(i);
  state.session.cur = placed.cur;
  state.session.lastAsk = state.session.cur;
  state.session.t0 = now();
  for (let k = 0; k < state.session.cur; k++) {
    state.session.timed.add(k);
    state.session.tracker.record(k, 0, 'skip');
  }
}
