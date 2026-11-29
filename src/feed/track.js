/* Which post you are on and for how long, and whether a post you moved past went by too fast to read. Time is
 * counted only while the reader is up, the tab is in view and no sheet is open. */
import { root, scroller, sheetEl } from './view.js';
import { SOUND } from './sound.js';
import { FAST, RUN, onScreen, stepsOf } from './posts.js';
import { refresh } from './harvest.js';
import { ask } from './sheets.js';
import { pump } from './more.js';
import { feed, now } from './state.js';

// the post that crosses this share of the column's height from the top is the one you are on
const READING_LINE = 0.38;
// posts with fewer words (a picture, a few words) are not judged: time on them says nothing
const MIN_WORDS = 6;
// load more posts when fewer than this many screens of the column are left below
const SCREENS_LEFT = 2;

/** Adds the time since the last tick to the current post, moves the current post to the reading line, judges the
 *  posts passed, and loads more near the end. Called on scroll, after each step, and twice a second. */
export function tick() {
  const time = now();
  if (root.hidden || !feed.posts.length) {
    feed.lastT = time;
    return;
  }
  if (feed.cur >= 0 && !document.hidden && sheetEl.hidden)
    feed.posts[feed.cur].dwell += Math.max(0, time - feed.lastT) / 1000;
  feed.lastT = time;
  const line = scroller.scrollTop + scroller.clientHeight * READING_LINE;
  let onPost = Math.max(feed.cur, 0);
  while (onPost + 1 < feed.posts.length && feed.posts[onPost + 1].el.offsetTop <= line) onPost++;
  while (onPost > 0 && feed.posts[onPost].el.offsetTop > line) onPost--;
  if (
    feed.at &&
    feed.posts[feed.at.pi] &&
    stepsOf(feed.posts[feed.at.pi])[feed.at.si] &&
    onScreen(stepsOf(feed.posts[feed.at.pi])[feed.at.si])
  )
    onPost = feed.at.pi; // the sentence you are on decides, while it is in view
  if (onPost !== feed.cur) {
    const from = feed.cur;
    if (feed.cur >= 0) feed.posts[feed.cur].el.classList.remove('is-current');
    feed.cur = onPost;
    feed.posts[onPost].el.classList.add('is-current');
    if (from >= 0 && onPost > from) for (let k = from; k < onPost; k++) settle(k);
    refresh();
  }
  if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < scroller.clientHeight * SCREENS_LEFT) pump();
}

// Judges post k, passed for the first time: was it on screen long enough to have been read? Asks "Still reading?"
// after RUN in a row that were not.
function settle(k) {
  const p = feed.posts[k];
  if (p.state) return;
  p.el.classList.add('is-read');
  if (p.words < MIN_WORDS) {
    p.state = 'short';
    return;
  }
  p.state = p.dwell < FAST * p.expected ? 'fast' : 'read';
  if (p.state === 'read') {
    feed.run = [];
    return;
  }
  feed.run.push(k);
  if (feed.run.length >= RUN && k - feed.lastAsk >= feed.cooldown && sheetEl.hidden) {
    SOUND.ask();
    ask(k);
  }
}
