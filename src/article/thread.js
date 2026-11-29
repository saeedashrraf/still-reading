/* The thread layout: the article as a line of chunks. Read and coming chunks are one-line rows with a dot on the
 * line; the current one opens as a card under a small header; the next is shown in full. All of it is classes on
 * the same elements the page layouts use, so marking, the highlight and the voice work the same in every layout.
 * Also the reading record (pink dots where the reader was off pace) and the time left. */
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

// the card's header over a code block (the Claude version says 'Code or table · not timed')
const BLOCK_HEADER = 'Code · not timed';
/** Whether the thread layout is the one in use. @returns {boolean} */
export const isThread = () => root.dataset.layout === 'thread';
/** The element the dot sits beside: the title, the first part of a long sentence, or the chunk.
 *  @returns {HTMLElement} */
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
/** The reading record on the line: a pink dot where the reader was off pace, as the tracker sees it now. */
function paintRecord() {
  const marks = offPaceMarks(state.session.tracker, state.session.cur);
  if (!marks) return;
  try {
    for (const [j, off] of marks) state.session.chunks[j].el.classList.toggle('is-off', off);
  } catch (e) {
    /* the tracker has no record yet */
  }
}
/** Shows the current place in the thread layout: the card (with all parts of a long sentence), the next chunk,
 *  the card's header, the sections still ahead, the record and the dot. In the other layouts it only clears them. */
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
/** The time left, such as "· 4 min left", from the words still to come and the reader's pace: measured once the
 *  tracker has it, ASSUMED_WPM until then. @returns {string} */
export function timeLeft() {
  if (!state.session.wordsFrom) state.session.wordsFrom = wordsFromEach(state.session.chunks);
  return timeLeftText(
    state.session.wordsFrom[Math.max(0, state.session.cur)],
    measuredWpm(state.session.tracker, ASSUMED_WPM),
    state.session.cur < 0,
  );
}
