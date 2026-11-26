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
import { state } from './state.js';
import { col, root } from './view.js';

/* ---------- the thread layout ----------
   All of it is classes on the same elements the page layouts use, so marking, the highlight and the voice work
   unchanged. */
const BLOCK_HEADER = 'Code · not timed'; // the Claude version says 'Code or table · not timed'
export const isThread = () => root.dataset.layout === 'thread';
/** The element the dot sits beside: the title, the first part of a long sentence, or the sentence. */
export const cardEl = () => (state.S.cur < 0 ? state.S.h1 : state.S.th.group[0] || state.S.chunks[state.S.cur].el);
/** Put the dot beside the card and fill the line down to it. Measured by layout offsets: the card may still be
 *  sliding in. */
function placeDot() {
  if (!state.S || !isThread()) return;
  const card = cardEl();
  const offsets = [];
  for (let n = card; n && n !== col; n = n.offsetParent) offsets.push(n.offsetTop);
  const at = dotPlace(offsets, card === state.S.h1);
  state.S.th.dot.style.top = at.top + 'px';
  state.S.th.fill.style.height = at.fill + 'px';
}
/** The reading record on the line: a pink dot where the pace stopped following the text, as the model sees it now. */
function paintRecord() {
  const marks = offPaceMarks(state.S.tracker, state.S.cur);
  if (!marks) return;
  try {
    for (const [j, off] of marks) state.S.chunks[j].el.classList.toggle('is-off', off);
  } catch (e) {
    /* no record yet */
  }
}
export function paintThread() {
  const th = state.S.th;
  if (th.next) th.next.classList.remove('is-next');
  for (const e of th.group) e.classList.remove('grp', 'grp-first', 'grp-last');
  th.next = null;
  th.group = [];
  if (!isThread()) return;
  const i = state.S.cur,
    parts = i < 0 ? null : partsAround(state.S.chunks, i);
  if (parts) {
    th.group = state.S.chunks.slice(parts[0], parts[1] + 1).map((c) => c.el);
    for (const e of th.group) e.classList.add('grp');
    th.group[0].classList.add('grp-first');
    th.group[th.group.length - 1].classList.add('grp-last');
  }
  const after = state.S.chunks[(parts ? parts[1] : i) + 1];
  if (after) {
    th.next = after.el;
    th.next.classList.add('is-next');
  }
  if (i >= 0)
    (th.group[0] || state.S.chunks[i].el).dataset.hd = cardHeader(
      state.S.chunks[i],
      i,
      parts,
      state.S.chunks[i].where,
      BLOCK_HEADER,
    );
  for (const h of state.S.heads) h.el.classList.toggle('ahead', h.at > i);
  paintRecord();
  placeDot();
}
/** "· 4 min left", from the words still to come and your pace: measured once the tracker has it, 230 words a minute
 *  until then. */
export function timeLeft() {
  if (!state.S.wordsFrom) state.S.wordsFrom = wordsFromEach(state.S.chunks);
  return timeLeftText(state.S.wordsFrom[Math.max(0, state.S.cur)], measuredWpm(state.S.tracker, 230), state.S.cur < 0);
}
