/* Reading the posts the site has loaded into the column, the status line, showing or hiding the reader,
 * and starting over when the site changes page. */
import { A, skip } from './sites.js';
import { saved } from './storage.js';
import { endNote, keptBtn, pill, root, scroller, sheetEl, stat } from './view.js';
import { DIAG_AFTER, addPost } from './posts.js';
import { closeMini } from './rework.js';
import { tick } from './track.js';
import { closeViewer } from './media.js';
import { feed, now } from './state.js';

// ms to wait for a long post the site is opening before reading the posts again
const OPENING_MS = 250;

export function harvest() {
  if (feed.hold) return 0;
  let added = 0;
  feed.skips = {};
  for (const node of A.posts()) {
    let p = null;
    try {
      p = A.read(node);
    } catch (e) {
      p = null;
      feed.lastErr = String((e && e.message) || e);
      skip('error');
    }
    if (p === 'later') {
      setTimeout(harvest, OPENING_MS);
      break;
    } // wait for the long post to open, so the order holds
    if (!p || feed.byKey.has(p.key)) continue;
    if (!p.text && !p.images.length && !p.video) {
      skip('nothing to show');
      continue;
    }
    p.node = node;
    addPost(p);
    added++;
  }
  if (added) {
    endNote.textContent = '';
    refresh();
  }
  return added;
}

export function refresh() {
  const has = feed.posts.length > 0;
  root.hidden = !(has && feed.showing && saved.on);
  pill.hidden = !root.hidden ? true : !has && now() - feed.started < DIAG_AFTER;
  pill.textContent = has ? 'Reader' : 'Reader: no posts found';
  const judged = feed.posts.filter((p) => p.state === 'read' || p.state === 'fast');
  const read = judged.filter((p) => p.state === 'read').length;
  const mins = Math.floor((now() - feed.started) / 60000);
  stat.textContent =
    A.name +
    ': ' +
    (judged.length
      ? `${judged.length} posts passed, ${read} long enough to read`
      : `${feed.posts.length} posts loaded`) +
    (mins >= 1 ? `, ${mins} min` : '');
  keptBtn.textContent = 'Kept' + (saved.kept.length ? ' (' + saved.kept.length + ')' : '');
}

export function setShowing(v) {
  feed.showing = v;
  refresh();
  if (v) {
    feed.lastT = now();
    scroller.focus({ preventScroll: true });
    tick();
  }
}

export function reset() {
  for (const p of feed.posts) p.el.remove();
  feed.posts = [];
  feed.byKey = new Map();
  feed.cur = -1;
  feed.at = null;
  feed.run = [];
  feed.lastAsk = -99;
  endNote.textContent = '';
  scroller.scrollTop = 0;
  sheetEl.hidden = true;
  closeViewer();
  closeMini();
  refresh();
}
