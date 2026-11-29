/* The thread layout: the text as a line down the left with one dot per chunk. Read and coming chunks are
 * one-line rows; the current one opens as the card, and the next is shown in full. A long sentence in parts is
 * several chunks shown together as one card. Also the reading record on the line and the time left.
 * All of it is classes on the same .chunk elements the other layouts use, so marking, the highlight and the voice
 * work unchanged. Used by the session, the reader view, the highlight and the settings panel. */
import { app } from './state.js';
import { $ } from './util.js';
import {
  cardHeader,
  dotPlace,
  measuredWpm,
  offPaceMarks,
  partsAround,
  timeLeftText,
  wordsFromEach,
} from '../reader/thread.js';

const BLOCK_HEADER = 'Code or table · not timed'; // the article reader says 'Code · not timed'
// words per minute assumed for the time left when the text has no prediction to go by
const FALLBACK_WPM = 230;

/** What the thread has painted, so the next paint can undo it. */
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
/**
 * Whether the thread layout is showing.
 * @returns {boolean}
 */
export const isThread = () => $('text').classList.contains('thread');
/**
 * The element the dot sits beside: the title, the first part of a long sentence, or the chunk.
 * @returns {HTMLElement|null}
 */
export const cardEl = () =>
  app.session.onTitle && app.session.cur === 0
    ? $('text').querySelector('.head h1')
    : TH.group[0] || app.chunkEls[app.session.cur];
/** Put the dot beside the card and fill the line down to it. */
export function placeDot() {
  if (!app.session || !isThread()) return;
  const card = cardEl();
  if (!card) return;
  const offsets = [];
  // layout offsets, not the box on screen: the card may still be sliding in
  for (let n = card; n && n !== $('text'); n = n.offsetParent) offsets.push(n.offsetTop);
  const at = dotPlace(offsets, card.tagName === 'H1');
  $('th-dot').style.top = at.top + 'px';
  $('th-fill').style.height = at.fill + 'px';
}
// The reading record on the line: a pink dot where the pace stopped following the text, as the tracker sees it now.
function paintRecord(i) {
  const marks = offPaceMarks(app.session.tracker, i);
  if (!marks) return;
  for (const [j, off] of marks) if (app.chunkEls[j]) app.chunkEls[j].classList.toggle('is-off', off);
}
/**
 * Paint the thread for chunk i: the card (all parts of a sentence in parts), the next row, the card's header,
 * the reading record and the dot. Does nothing outside the thread except undo the last paint.
 * @param {number} i the current chunk
 * @param {boolean} onTitle the reader is on the title
 */
export function paintThread(i, onTitle) {
  if (TH.next) TH.next.classList.remove('is-next');
  for (const row of TH.group) row.classList.remove('grp', 'grp-first', 'grp-last');
  TH.next = null;
  TH.group = [];
  if (!app.session || !isThread()) return;
  const parts = onTitle ? null : partsAround(app.session.chunks, i);
  if (parts) {
    TH.group = app.chunkEls.slice(parts[0], parts[1] + 1);
    for (const row of TH.group) row.classList.add('grp');

    TH.group[0].classList.add('grp-first');
    TH.group[TH.group.length - 1].classList.add('grp-last');
  }
  TH.next = (onTitle ? app.chunkEls[0] : app.chunkEls[(parts ? parts[1] : i) + 1]) || null;
  if (TH.next) TH.next.classList.add('is-next');
  if (!onTitle && app.chunkEls[i])
    (TH.group[0] || app.chunkEls[i]).dataset.hd = cardHeader(
      app.session.chunks[i],
      i,
      parts,
      app.session.where[i],
      BLOCK_HEADER,
    );
  paintRecord(i);
  placeDot();
}
/**
 * The time left, such as "· 4 min left", from the words still to come and the reader's pace: measured once the
 * tracker has it, the prediction until then.
 * @param {number} i the current chunk
 * @param {boolean} onTitle the reader is on the title
 * @returns {string} '' when nothing is left
 */
export function timeLeft(i, onTitle) {
  if (!app.session.wordsFrom) app.session.wordsFrom = wordsFromEach(app.session.chunks);
  const words = app.session.wordsFrom[onTitle ? 0 : Math.max(0, i)];
  if (!words) return '';
  const estimate = app.session.predicted > 0 ? app.session.wordsFrom[0] / (app.session.predicted / 60) : FALLBACK_WPM;
  return timeLeftText(words, measuredWpm(app.session.tracker, estimate), onTitle);
}
