/* The thread layout: the article as a line of sentences. Read and coming sentences are one-line rows with a dot
 * on the line; the one you are on opens as a card under a small header; the next is shown in full. All of it is
 * classes on the same elements the page layouts use. Also the reading record (pink dots) and the time left. */
import {
  cardHeader,
  dotPlace,
  measuredWpm,
  offPaceMarks,
  partsAround,
  timeLeftText,
  wordsFromEach,
} from '../reader/thread.js';
import { ASSUMED_WPM, state } from './state.js';
import { col, root } from './view.js';

/* ---------- the thread layout ----------
   All of it is classes on the same elements the page layouts use, so marking, the highlight and the voice work
   unchanged. */
const BLOCK_HEADER = 'Code · not timed'; // the Claude version says 'Code or table · not timed'
export const isThread = () => root.dataset.layout === 'thread';
/** The element the dot sits beside: the title, the first part of a long sentence, or the sentence. */
export const cardEl = () =>
  state.session.cur < 0 ? state.session.h1 : state.session.th.group[0] || state.session.chunks[state.session.cur].el;
/** Put the dot beside the card and fill the line down to it. Measured by layout offsets: the card may still be
 *  sliding in. */
function placeDot() {
  if (!state.session || !isThread()) return;
  const card = cardEl();
  const offsets = [];
  for (let n = card; n && n !== col; n = n.offsetParent) offsets.push(n.offsetTop);
  const at = dotPlace(offsets, card === state.session.h1);
  state.session.th.dot.style.top = at.top + 'px';
  state.session.th.fill.style.height = at.fill + 'px';
}
/** The reading record on the line: a pink dot where the pace stopped following the text, as the model sees it now. */
function paintRecord() {
  const marks = offPaceMarks(state.session.tracker, state.session.cur);
  if (!marks) return;
  try {
    for (const [j, off] of marks) state.session.chunks[j].el.classList.toggle('is-off', off);
  } catch (e) {
    /* no record yet */
  }
}
export function paintThread() {
  const th = state.session.th;
  if (th.next) th.next.classList.remove('is-next');
  for (const e of th.group) e.classList.remove('grp', 'grp-first', 'grp-last');
  th.next = null;
  th.group = [];
  if (!isThread()) return;
  const i = state.session.cur,
    parts = i < 0 ? null : partsAround(state.session.chunks, i);
  if (parts) {
    th.group = state.session.chunks.slice(parts[0], parts[1] + 1).map((c) => c.el);
    for (const e of th.group) e.classList.add('grp');
    th.group[0].classList.add('grp-first');
    th.group[th.group.length - 1].classList.add('grp-last');
  }
  const after = state.session.chunks[(parts ? parts[1] : i) + 1];
  if (after) {
    th.next = after.el;
    th.next.classList.add('is-next');
  }
  if (i >= 0)
    (th.group[0] || state.session.chunks[i].el).dataset.hd = cardHeader(
      state.session.chunks[i],
      i,
      parts,
      state.session.chunks[i].where,
      BLOCK_HEADER,
    );
  for (const h of state.session.heads) h.el.classList.toggle('ahead', h.at > i);
  paintRecord();
  placeDot();
}
/** "· 4 min left", from the words still to come and your pace: measured once the tracker has it, 230 words a minute
 *  until then. */
export function timeLeft() {
  if (!state.session.wordsFrom) state.session.wordsFrom = wordsFromEach(state.session.chunks);
  return timeLeftText(
    state.session.wordsFrom[Math.max(0, state.session.cur)],
    measuredWpm(state.session.tracker, ASSUMED_WPM),
    state.session.cur < 0,
  );
}
