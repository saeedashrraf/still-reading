/* A reading: moving the current sentence (setCur), timing the one you leave (record), a step forward or back, a
 * jump to a tapped sentence or a heading, and cutting the article again when the step size changes. The session
 * object itself is state.S, made by build() in view.js. */
import { togglePanel } from './settings-panel.js';
import { ask, finish } from './sheets.js';
import { click } from './sound.js';
import { now, state } from './state.js';
import { build, paint, panel, scrollToCur, sheetEl } from './view.js';
import { listenStop } from './voice.js';

export function setCur(i) {
  state.S.cur = i;
  state.S.t0 = now();
  state.S.away = false;
  paint();
  scrollToCur();
}
function record(kind) {
  const i = state.S.cur;
  if (i < 0 || state.S.timed.has(i)) return;
  state.S.timed.add(i);
  const c = state.S.chunks[i];
  state.S.tracker.record(
    i,
    (now() - state.S.t0) / 1000,
    kind || (state.S.away ? 'away' : c.kind === 'block' ? 'aside' : 'read'),
  );
}
export function step(d) {
  if (!state.S || !sheetEl.hidden) return;
  if (!panel.hidden) togglePanel(false);
  if (state.speaking) listenStop();
  if (d > 0) {
    const first = !state.S.timed.has(state.S.cur);
    record();
    if (state.S.cur >= state.S.chunks.length - 1) {
      click(520);
      return finish();
    }
    click(880);
    setCur(state.S.cur + 1);
    if (first && state.S.tracker.ready && state.S.tracker.flagNow() && state.S.cur - state.S.lastAsk > 8) ask();
  } else if (state.S.cur >= 0) {
    click(660);
    setCur(state.S.cur - 1);
  }
}
export function jump(i) {
  if (!state.S || !sheetEl.hidden || i === state.S.cur) return;
  if (state.speaking) listenStop();
  if (i > state.S.cur) {
    record();
    for (let k = state.S.cur + 1; k < i; k++)
      if (!state.S.timed.has(k)) {
        state.S.timed.add(k);
        state.S.tracker.record(k, 0, 'skip');
      }
  }
  click(760);
  setCur(i);
}
export function jumpTo(i) {
  if (i === state.S.cur) return;
  if (i > state.S.cur) {
    record();
    for (let k = Math.max(0, state.S.cur + 1); k < i; k++)
      if (!state.S.timed.has(k)) {
        state.S.timed.add(k);
        state.S.tracker.record(k, 0, 'skip');
      }
  }
  click(760);
  setCur(i);
}
/** A change of step size (or of layout, which also sets it) takes effect at once: the article is cut again and you stay
 *  at the same words. Sentences already passed are not timed again, so their dots are plain grey from here. */
export function recut() {
  const old = state.S,
    startOf = (cs, i) => {
      let w = 0;
      for (let k = 0; k < i; k++) w += cs[k].words;
      return w;
    };
  const at = old.cur < 0 ? -1 : startOf(old.chunks, old.cur);
  const marked = [...old.marks].map((i) => startOf(old.chunks, i));
  if (state.speaking) listenStop();
  state.S = build(state.art);
  const find = (w) => {
    let sum = 0;
    for (const c of state.S.chunks) {
      sum += c.words;
      if (sum > w) return c.i;
    }
    return state.S.chunks.length - 1;
  };
  for (const k of ['began', 'asked', 'drifted', 'answered', 'sent', 'voiceWords', 'hue'])
    if (old[k] !== undefined) state.S[k] = old[k];
  for (const w of marked) state.S.marks.add(find(w));
  state.S.cur = at < 0 ? -1 : find(at);
  state.S.lastAsk = state.S.cur;
  state.S.t0 = now();
  for (let k = 0; k < state.S.cur; k++) {
    state.S.timed.add(k);
    state.S.tracker.record(k, 0, 'skip');
  }
}
