/* Posts: one article per post in the reading column, its text split into sentences, and Next and Back moving one
 * sentence at a time. The sentence is the feed reader's chunk. A post's expected reading time assumes a pace; this
 * page does not learn yours. */
import core from '../core/index.js';
import { A } from './sites.js';
import { saved } from './storage.js';
import { openTranslate, paintTranslation } from './translate.js';
import { col, el, endNote, scroller, sheetEl, viewer } from './view.js';
import { SOUND } from './sound.js';
import { miniStep } from './rework.js';
import { openClaude } from './ask-claude.js';
import { expandPost } from './expand.js';
import { tick } from './track.js';
import { openPhotos, openVideo } from './media.js';
import { toggleKeep } from './kept.js';
import { feed } from './state.js';

/** The core's assumed pace: log seconds per standard word, at 240 words a minute. */
export const MU = core.DEFAULTS.priorMu;
/** Seconds to scroll to a post and find its start, added to its reading time. */
export const OVERHEAD = 1.0;
/** On screen for under this share of its reading time, a post went by too fast to have been read. */
export const FAST = 0.3;
/** This many posts in a row too fast to read before "Still reading?" is asked. */
export const RUN = 6;
/** ms with no posts found before the button offers a report of what the page shows (tests set it shorter). */
export const DIAG_AFTER = window.__srDiagDelay || 6000;
// the sentence you step to is scrolled to this share of the column's height from the top
const STEP_LEAD = 0.36;

/** Adds a post to the end of the column, with its text, media, full-text line and buttons, and times it from now.
 *  @param {import('./state.js').Post} p as a site adapter read it */
export function addPost(p) {
  const m = core.measure(p.text);
  p.words = m.words;
  p.expected = OVERHEAD + Math.exp(MU) * m.load;
  p.dwell = 0;
  p.state = null;
  const a = el('article', 'post');
  a.dataset.i = String(feed.posts.length);
  if (p.context) a.appendChild(el('p', 'ctx', p.context));
  const who = el('p', 'who');
  who.appendChild(el('b', '', p.author || 'Unknown'));
  let when = '';
  if (p.time) {
    const d = new Date(p.time);
    if (!isNaN(d)) when = d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  who.appendChild(
    document.createTextNode(
      [p.handle && p.handle !== p.author ? ' ' + p.handle : '', when ? ' · ' + when : ''].join(''),
    ),
  );
  a.appendChild(who);
  p.altEl = el('p', 'alt');
  p.altEl.hidden = true;
  p.alts = {};
  p.alt = null;
  p.textEl = el('div', 'textbox');
  a.append(p.altEl, p.textEl);
  renderText(p);
  if (p.quote) a.appendChild(el('blockquote', 'quote', p.quote));
  if (p.video) {
    const med = el('div', 'media');
    if (p.video.gif && p.video.src) {
      // a GIF is a short silent file: it plays here, on tap
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Play or pause GIF');
      const v = el('video');
      v.src = p.video.src;
      v.loop = true;
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      if (p.video.poster) v.poster = p.video.poster;
      b.append(v, el('span', 'tag', 'GIF'));
      b.addEventListener('click', () => {
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      });
      med.appendChild(b);
    } else {
      const b = el('button', 'vid');
      b.type = 'button';
      b.setAttribute('aria-label', 'Play video');
      if (p.video.poster) {
        const im = el('img');
        im.loading = 'lazy';
        im.alt = '';
        im.src = p.video.poster;
        b.appendChild(im);
      }
      b.addEventListener('click', () => openVideo(p));
      med.appendChild(b);
    }
    a.appendChild(med);
  }
  if (p.images.length) {
    const med = el('div', 'media' + (p.images.length > 1 ? ' many' : ''));
    p.images.forEach((m, k) => {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Enlarge photo ' + (k + 1) + ' of ' + p.images.length);
      const im = el('img');
      im.loading = 'lazy';
      im.alt = '';
      im.src = m.src;
      b.appendChild(im);
      b.addEventListener('click', () => openPhotos(p, k));
      med.appendChild(b);
    });
    a.appendChild(med);
  }
  if (p.more) {
    const line = el('p', 'more');
    const b = el('button', '', 'Show the full post');
    b.type = 'button';
    b.dataset.id = 'full';
    line.append(b, document.createTextNode(' This post is longer than what is shown.'));
    b.addEventListener('click', () => expandPost(p, line, b));
    a.appendChild(line);
  }
  const acts = el('div', 'acts');
  const keep = el('button', '', 'Keep');
  keep.type = 'button';
  const isKept = saved.kept.some((k) => k.key === p.key);
  keep.setAttribute('aria-pressed', String(isKept));
  if (isKept) {
    keep.textContent = 'Kept';
    a.classList.add('is-kept');
  }
  keep.addEventListener('click', () => toggleKeep(p, keep));
  acts.appendChild(keep);
  if (p.text) {
    const cb = el('button', '', 'Claude');
    cb.type = 'button';
    cb.dataset.id = 'claude';
    cb.addEventListener('click', () => openClaude(p));
    acts.appendChild(cb);
    const tb = el('button', '', 'Translate');
    tb.type = 'button';
    tb.dataset.id = 'translate';
    tb.addEventListener('click', () => openTranslate(p));
    acts.appendChild(tb);
  }
  if (p.url) {
    const l = el('a', '', 'Open on ' + A.name);
    l.href = p.url;
    l.target = '_blank';
    l.rel = 'noopener';
    acts.appendChild(l);
  }
  a.appendChild(acts);
  p.el = a;
  feed.posts.push(p);
  feed.byKey.set(p.key, p);
  col.insertBefore(a, endNote);
}

/** Draws a post's text (or Claude's version in its place) as sentences to step through. Line breaks are kept.
 *  @param {import('./state.js').Post} p */
export function renderText(p) {
  p.textEl.textContent = '';
  p.steps = [];
  for (const par of (p.alt ? p.alts[p.alt] : p.text)
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)) {
    const pe = el('p', 'text');
    pe.style.marginBottom = '0.5em';
    for (const sent of core.splitSentences(par)) {
      const sp = el('span', 's', sent);
      sp.dataset.si = String(p.steps.length);
      p.steps.push(sp);
      pe.append(sp, document.createTextNode(' '));
    }
    p.textEl.appendChild(pe);
  }
}
/** What Next lands on in a post: its sentences, or its picture (or the post) when it has no text.
 *  @param {import('./state.js').Post} p @returns {HTMLElement[]} */
export function stepsOf(p) {
  if (p.steps.length) return p.steps;
  const m = p.el.querySelector('.media');
  return m ? [m] : [p.el];
}

/**
 * Makes sentence si of post pi the current one and scrolls it to its place.
 * @param {number} pi the post @param {number} si the sentence, kept within the post
 * @param {string | null} sound 'next' (a higher click on a new post), another SOUND name, or null for none
 * @returns {boolean} false when there is no such post
 */
export function stepTo(pi, si, sound) {
  if (pi < 0 || pi >= feed.posts.length) return false;
  const steps = stepsOf(feed.posts[pi]);
  si = Math.max(0, Math.min(steps.length - 1, si));
  if (feed.at && feed.posts[feed.at.pi]) for (const e of stepsOf(feed.posts[feed.at.pi])) e.classList.remove('cur');
  const newPost = !feed.at || feed.at.pi !== pi;
  feed.at = { pi, si };
  steps.forEach((e, k) => {
    e.classList.toggle('cur', k === si);
    e.classList.toggle('done', k < si);
  });
  paintTranslation();
  const box = steps[si].getBoundingClientRect();
  const columnBox = scroller.getBoundingClientRect();
  scroller.scrollTop += box.top - columnBox.top - scroller.clientHeight * STEP_LEAD;
  if (sound === 'next') (newPost ? SOUND.post : SOUND.next)();
  else if (sound) SOUND[sound]();
  tick();
  return true;
}
/** Whether any of an element is in the column's view. @param {Element} e @returns {boolean} */
export function onScreen(e) {
  const r = e.getBoundingClientRect();
  const sr = scroller.getBoundingClientRect();
  return r.bottom > sr.top && r.top < sr.bottom;
}
/** Next and Back: one sentence on or back. Scrolled away from your sentence, they pick up at the post in view;
 *  while Claude's window is open, they move through it. @param {number} direction 1 next, -1 back */
export function stepBy(direction) {
  if (!feed.posts.length || !sheetEl.hidden || !viewer.hidden) return;
  if (feed.mini && feed.mini.steps.length) return miniStep(feed.mini.si + direction, direction > 0 ? 'next' : 'back');
  if (
    !feed.at ||
    !feed.posts[feed.at.pi] ||
    !onScreen(stepsOf(feed.posts[feed.at.pi])[feed.at.si] || feed.posts[feed.at.pi].el)
  )
    return stepTo(Math.max(feed.cur, 0), 0, direction > 0 ? 'next' : 'back');
  const n = stepsOf(feed.posts[feed.at.pi]).length;
  if (direction > 0) {
    if (feed.at.si + 1 < n) stepTo(feed.at.pi, feed.at.si + 1, 'next');
    else if (feed.at.pi + 1 < feed.posts.length) stepTo(feed.at.pi + 1, 0, 'next');
  } else if (feed.at.si > 0) stepTo(feed.at.pi, feed.at.si - 1, 'back');
  else if (feed.at.pi > 0) stepTo(feed.at.pi - 1, stepsOf(feed.posts[feed.at.pi - 1]).length - 1, 'back');
}
