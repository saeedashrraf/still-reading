/* Which post you are on and for how long, and whether a post you moved past went by too fast to read. */
import { root, scroller, sheetEl } from './view.js';
import { SOUND } from './sound.js';
import { FAST, RUN, onScreen, stepsOf } from './posts.js';
import { refresh } from './harvest.js';
import { ask } from './sheets.js';
import { pump } from './more.js';
import { feed, now } from './state.js';

/* ---------- which post you are on, and for how long ---------- */
export function tick() {
  const t = now();
  if (root.hidden || !feed.posts.length) {
    feed.lastT = t;
    return;
  }
  if (feed.cur >= 0 && !document.hidden && sheetEl.hidden)
    feed.posts[feed.cur].dwell += Math.max(0, t - feed.lastT) / 1000;
  feed.lastT = t;
  const line = scroller.scrollTop + scroller.clientHeight * 0.38;
  let c = Math.max(feed.cur, 0);
  while (c + 1 < feed.posts.length && feed.posts[c + 1].el.offsetTop <= line) c++;
  while (c > 0 && feed.posts[c].el.offsetTop > line) c--;
  if (
    feed.at &&
    feed.posts[feed.at.pi] &&
    stepsOf(feed.posts[feed.at.pi])[feed.at.si] &&
    onScreen(stepsOf(feed.posts[feed.at.pi])[feed.at.si])
  )
    c = feed.at.pi; // the sentence you are on decides, while it is in view
  if (c !== feed.cur) {
    const from = feed.cur;
    if (feed.cur >= 0) feed.posts[feed.cur].el.classList.remove('is-current');
    feed.cur = c;
    feed.posts[c].el.classList.add('is-current');
    if (from >= 0 && c > from) for (let k = from; k < c; k++) settle(k);
    refresh();
  }
  if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < scroller.clientHeight * 2) pump();
}

// A post you have moved past for the first time: was it on screen long enough to have been read?
function settle(k) {
  const p = feed.posts[k];
  if (p.state) return;
  p.el.classList.add('is-read');
  if (p.words < 6) {
    p.state = 'short';
    return;
  } // a picture or a few words: time on it says nothing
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
