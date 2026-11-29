/* A reading: moving the current sentence (setCur), timing the one you leave (record), a step forward or back, a
 * jump to a tapped sentence or a heading, and cutting the article again when the step size changes. The session
 * object itself is state.session, made by build() in view.js. */
import { samePlaces } from '../reader/session.js';
import { togglePanel } from './settings-panel.js';
import { ask, finish } from './sheets.js';
import { click } from './sound.js';
import { now, state } from './state.js';
import { build, paint, panel, scrollToCur, sheetEl } from './view.js';
import { listenStop } from './voice.js';

export function setCur(i) {
  state.session.cur = i;
  state.session.t0 = now();
  state.session.away = false;
  paint();
  scrollToCur();
}
function record(kind) {
  const i = state.session.cur;
  if (i < 0 || state.session.timed.has(i)) return;
  state.session.timed.add(i);
  const c = state.session.chunks[i];
  state.session.tracker.record(
    i,
    (now() - state.session.t0) / 1000,
    kind || (state.session.away ? 'away' : c.kind === 'block' ? 'aside' : 'read'),
  );
}
export function step(d) {
  if (!state.session || !sheetEl.hidden) return;
  if (!panel.hidden) togglePanel(false);
  if (state.speaking) listenStop();
  if (d > 0) {
    const first = !state.session.timed.has(state.session.cur);
    record();
    if (state.session.cur >= state.session.chunks.length - 1) {
      click(520);
      return finish();
    }
    click(880);
    setCur(state.session.cur + 1);
    if (
      first &&
      state.session.tracker.ready &&
      state.session.tracker.flagNow() &&
      state.session.cur - state.session.lastAsk > 8
    )
      ask();
  } else if (state.session.cur >= 0) {
    click(660);
    setCur(state.session.cur - 1);
  }
}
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
  click(760);
  setCur(i);
}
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
  click(760);
  setCur(i);
}
/** A change of step size (or of layout, which also sets it) takes effect at once: the article is cut again and you stay
 *  at the same words. Sentences already passed are not timed again, so their dots are plain grey from here. */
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
