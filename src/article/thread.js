/* The thread layout: the article as a line of sentences. Read and coming sentences are one-line rows with a dot
 * on the line; the one you are on opens as a card under a small header; the next is shown in full. All of it is
 * classes on the same elements the page layouts use. Also the reading record (pink dots) and the time left. */
import { state } from './state.js';
import { col, root } from './view.js';

/* ---------- the thread layout ----------
   All of it is classes on the same elements the page layouts use, so marking, the highlight and the voice work
   unchanged. */
export const isThread = () => root.dataset.layout === 'thread';
/** The first and last step of the sentence that step i is a part of, or null when the sentence is one step. */
function partsAround(i) {
  const c = state.S.chunks[i];
  if (!c || !(c.parts > 1)) return null;
  let from = i,
    to = i;
  while (from > 0 && state.S.chunks[from - 1].sent === c.sent) from--;
  while (to < state.S.chunks.length - 1 && state.S.chunks[to + 1].sent === c.sent) to++;
  return from < to ? [from, to] : null;
}
function cardHeader(i, parts) {
  const c = state.S.chunks[i];
  if (c.kind !== 'text') return 'Code · not timed';
  if (parts) return 'Sentence ' + (parts[0] + 1) + '  ·  part ' + (c.part + 1) + ' of ' + c.parts;
  const w = c.where;
  return 'Sentence ' + (i + 1) + '  ·  ¶' + w[0] + (w[2] > 1 ? ' · ' + w[1] + ' of ' + w[2] : '');
}
/** The element the dot sits beside: the title, the first part of a long sentence, or the sentence. */
export const cardEl = () => (state.S.cur < 0 ? state.S.h1 : state.S.th.group[0] || state.S.chunks[state.S.cur].el);
/** Put the dot beside the card and fill the line down to it. Measured by layout offsets: the card may still be
 *  sliding in. */
function placeDot() {
  if (!state.S || !isThread()) return;
  const card = cardEl();
  let y = card === state.S.h1 ? 22 : 12;
  for (let n = card; n && n !== col; n = n.offsetParent) y += n.offsetTop;
  y = Math.round(y);
  state.S.th.dot.style.top = y + 'px';
  state.S.th.fill.style.height = y + 7 + 'px';
}
/** The reading record on the line: a pink dot where the pace stopped following the text, as the model sees it now. */
function paintRecord() {
  try {
    const T = state.S.tracker;
    if (!T.ready) return;
    const seen = T.compute();
    for (let j = Math.max(0, state.S.cur - 30); j <= Math.min(state.S.cur, seen.N - 1); j++) {
      const ob = T.obs[j];
      state.S.chunks[j].el.classList.toggle('is-off', !!ob && ob.kind === 'read' && seen.smoothed[j] >= T.o.offAt);
    }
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
    parts = i < 0 ? null : partsAround(i);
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
  if (i >= 0) (th.group[0] || state.S.chunks[i].el).dataset.hd = cardHeader(i, parts);
  for (const h of state.S.heads) h.el.classList.toggle('ahead', h.at > i);
  paintRecord();
  placeDot();
}
/** "· 4 min left", from the words still to come and your pace: measured once the tracker has it, 230 words a minute
 *  until then. */
export function timeLeft() {
  if (!state.S.wordsFrom) {
    state.S.wordsFrom = new Array(state.S.chunks.length + 1).fill(0);
    for (let j = state.S.chunks.length - 1; j >= 0; j--)
      state.S.wordsFrom[j] = state.S.wordsFrom[j + 1] + (state.S.chunks[j].words || 0);
  }
  const words = state.S.wordsFrom[Math.max(0, state.S.cur)];
  if (!words) return '';
  let wpm = 230;
  try {
    if (state.S.tracker.ready) {
      const x = state.S.tracker.wpm();
      if (x > 90 && x < 600) wpm = x;
    }
  } catch (e) {
    /* keep the usual pace */
  }
  return '· ' + Math.max(1, Math.round(words / wpm)) + (state.S.cur < 0 ? ' min read' : ' min left');
}
