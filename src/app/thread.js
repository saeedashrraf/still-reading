/* The thread layout: the text as a line of sentences with a dot where you are, long sentences shown as one
 * card in parts, the reading record on the line and the time left.
 * Used by the session, the reader view, the highlight and the settings panel. */
import { app } from './state.js';
import { $ } from './util.js';

/* ---------- the thread layout ----------
   The text as a line of sentences. Read and coming sentences are one-line rows with a dot on the line; the sentence you
   are on opens as a card; the next is shown in full. A long sentence is several steps shown together as one card.
   All of it is classes on the same elements the page layouts use, so marking, the highlight and the voice work unchanged. */
export const TH = {
  next: null, // the row shown in full after the card
  group: [], // the rows making up the card, when the sentence is in parts
  heads: [], // { el, first } for each heading
  reset() {
    this.next = null;
    this.group = [];
    this.heads = [];
  },
};
export const isThread = () => $('text').classList.contains('thread');
/** The first and last step of the sentence that step i is a part of, or null when the sentence is one step. */
function partsAround(i) {
  const c = app.S.chunks[i];
  if (!c || !(c.parts > 1)) return null;
  let from = i,
    to = i;
  while (from > 0 && app.S.chunks[from - 1].sent === c.sent) from--;
  while (to < app.S.chunks.length - 1 && app.S.chunks[to + 1].sent === c.sent) to++;
  return from < to ? [from, to] : null;
}
function cardHeader(i, parts) {
  const c = app.S.chunks[i];
  if (c.kind === 'block') return 'Code or table · not timed';
  if (parts) return `Sentence ${parts[0] + 1}  ·  part ${c.part + 1} of ${c.parts}`;
  const w = app.S.where[i];
  return `Sentence ${i + 1}` + (w ? `  ·  ¶${w[0]}` + (w[2] > 1 ? ` · ${w[1]} of ${w[2]}` : '') : '');
}
/** The element the dot sits beside: the title, the first part of a long sentence, or the sentence. */
export const cardEl = () =>
  app.S.onTitle && app.S.cur === 0 ? $('text').querySelector('.head h1') : TH.group[0] || app.chunkEls[app.S.cur];
/** Put the dot beside the card and fill the line down to it. Measured by layout offsets: the card may still be sliding in. */
export function placeDot() {
  if (!app.S || !isThread()) return;
  const card = cardEl();
  if (!card) return;
  let y = card.tagName === 'H1' ? 22 : 12;
  for (let n = card; n && n !== $('text'); n = n.offsetParent) y += n.offsetTop;
  y = Math.round(y);
  $('th-dot').style.top = y + 'px';
  $('th-fill').style.height = y + 7 + 'px';
}
/** The reading record on the line: a pink dot where the pace stopped following the text, as the model sees it now. */
function paintRecord(i) {
  const T = app.S.tracker;
  if (!T || !T.ready) return;
  let seen;
  try {
    seen = T.compute();
  } catch (e) {
    return;
  }
  for (let j = Math.max(0, i - 30); j <= Math.min(i, seen.N - 1); j++) {
    // a new time can change the reading of the sentences just before it
    const ob = T.obs[j];
    if (app.chunkEls[j])
      app.chunkEls[j].classList.toggle('is-off', !!ob && ob.kind === 'read' && seen.smoothed[j] >= T.o.offAt);
  }
}
export function paintThread(i, onTitle) {
  if (TH.next) TH.next.classList.remove('is-next');
  for (const el of TH.group) el.classList.remove('grp', 'grp-first', 'grp-last');
  TH.next = null;
  TH.group = [];
  if (!app.S || !isThread()) return;
  const parts = onTitle ? null : partsAround(i);
  if (parts) {
    TH.group = app.chunkEls.slice(parts[0], parts[1] + 1);
    for (const el of TH.group) el.classList.add('grp');
    TH.group[0].classList.add('grp-first');
    TH.group[TH.group.length - 1].classList.add('grp-last');
  }
  TH.next = (onTitle ? app.chunkEls[0] : app.chunkEls[(parts ? parts[1] : i) + 1]) || null;
  if (TH.next) TH.next.classList.add('is-next');
  if (!onTitle && app.chunkEls[i]) (TH.group[0] || app.chunkEls[i]).dataset.hd = cardHeader(i, parts);
  paintRecord(i);
  placeDot();
}
/** "· 4 min left", from the words still to come and your pace: measured once the tracker has it, the estimate until then. */
export function timeLeft(i, onTitle) {
  if (!app.S.wordsFrom) {
    app.S.wordsFrom = new Array(app.S.chunks.length + 1).fill(0);
    for (let j = app.S.chunks.length - 1; j >= 0; j--)
      app.S.wordsFrom[j] = app.S.wordsFrom[j + 1] + (app.S.chunks[j].words || 0);
  }
  const words = app.S.wordsFrom[onTitle ? 0 : Math.max(0, i)];
  if (!words) return '';
  let wpm = app.S.predicted > 0 ? app.S.wordsFrom[0] / (app.S.predicted / 60) : 230;
  try {
    if (app.S.tracker && app.S.tracker.ready) {
      const x = app.S.tracker.wpm();
      if (x > 90 && x < 600) wpm = x;
    }
  } catch (e) {
    /* keep the estimate */
  }
  return `· ${Math.max(1, Math.round(words / Math.max(60, wpm)))} min ${onTitle ? 'read' : 'left'}`;
}
