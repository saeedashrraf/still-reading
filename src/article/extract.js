/* Finding the article in the page: the page as a list of text blocks and pictures in the order they are laid out,
 * the smallest box that holds most of the long paragraphs, its title, headings and paragraphs, and whether it is
 * long enough to offer the reader for. Nothing on the page is changed. It goes by layout and size more than by tag
 * names, so most of what can go wrong is in the thresholds below. */
import { frameSrc, isMedia } from './media.js';
import { hostEl } from './view.js';
// text with every kind of space made one plain space
const clean = (s) =>
  String(s || '')
    .replace(/[ ​﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
// Lengths in characters, font sizes as a share of the article's usual size (base), shares of a block's text.
// The article tests cover these; run them after changing one.
const LONG_PARAGRAPH = 80; // characters: a block this long is likely part of the article
const MAX_LINK_SHARE = 0.6; // more of a block's text in links than this: a list of links, not prose
const ARTICLE_SHARE = 0.7; // the article's box holds at least this share of the long paragraphs' text
const TITLE_MIN = 8; // characters in a heading tag that can be the title
const TITLE_MAX = 250;
const HEADLINE_MIN = 12; // characters in a large line that can stand in for a missing title
const HEADLINE_MAX = 220;
const HEADLINE_SIZE = 1.25; // at least this much larger than the text
const HEADLINE_LINK_SHARE = 0.8;
const MEDIA_LEAD = 6; // pictures and videos up to this many blocks above the text still belong to it
const MIN_VIDEO_PX = 160; // a narrower video is a decoration, not one to watch
const MIN_LOOP_PX = 240; // a silent looping video narrower than this is decoration
const MIN_IMAGE_PX = 200; // narrower pictures are icons, avatars and logos
const HEADING_MAX = 140; // characters: longer lines are not headings
const HEADING_SIZE = 1.12; // larger than the text by this much, and bold, makes a heading
const MAJOR_HEADING_SIZE = 1.3; // this much larger makes a heading without bold, and a section (h2) at that
const SHORT_LINE = 25; // characters: shorter lines without an ending stop are labels, not sentences
const SMALL_PRINT = 0.8; // smaller text: captions, credits, sign-up boxes, the writer's note
const MIN_PARAGRAPHS = 4; // an article is offered for reading with at least this many paragraphs
const MIN_WORDS = 220; // and this many words: about a minute's reading
const words = (s) => (s.match(/\S+/g) || []).length;
// class names and ids of the parts of a page around an article
const JUNK =
  /(^|[\s_-])(comment|comments|share|sharing|social|related|promo|newsletter|subscribe|subscription|advert|ad|ads|cookie|consent|footer|sidebar|breadcrumb|byline-tools|paywall|popup|modal|recirc|outbrain|taboola|tags|toolbar|most-read|trending)([\s_-]|$)/i;
// whether an element is in navigation, a form, a caption, hidden, or a part named like JUNK
const junkEl = (e) => {
  for (let n = e; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
    const t = n.tagName;
    if (t === 'NAV' || t === 'ASIDE' || t === 'FOOTER' || t === 'FORM' || t === 'BUTTON' || t === 'FIGCAPTION')
      return true;
    if (n.getAttribute('aria-hidden') === 'true' || n.hidden) return true;
    if (JUNK.test((typeof n.className === 'string' ? n.className : '') + ' ' + n.id)) return true;
  }
  return false;
};
const linkShare = (e, text) => {
  let linked = 0;
  for (const a of e.querySelectorAll('a')) linked += clean(a.textContent).length;
  return text.length ? linked / text.length : 0;
};
// whole lines that are the site's furniture, not the article's text
const FURNITURE =
  /^(advertisement|skip advertisement|supported by|share full article|share this article|continue reading.*|sign up.*|subscribe.*|listen to this article.*|listen · .*|read \d+ comments?|\d+ min(ute)? read|credit\W.*|image|video|related|more on .{0,40}|see more on.*|site index|site information navigation)$/i;
// elements that hold no text to read
const SKIP = {
  SCRIPT: 1,
  STYLE: 1,
  NOSCRIPT: 1,
  TEMPLATE: 1,
  SVG: 1,
  svg: 1,
  SELECT: 1,
  TEXTAREA: 1,
  INPUT: 1,
  AUDIO: 1,
  CANVAS: 1,
};
const hasText = (e) => /\S/.test(e.textContent);
/** The page as a list of text blocks and pictures, in order. It goes by how things are laid out, not by tag names,
 *  because some pages (archive copies among them) are built from plain boxes with no paragraph tags at all. */
function leaves(scope) {
  const out = [];
  const visit = (e, quote) => {
    if (SKIP[e.tagName] || e === hostEl) return;
    if (isMedia(e)) {
      out.push({ el: e, img: true });
      return;
    }
    if (e.tagName === 'IFRAME') return;
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const q = quote || e.tagName === 'BLOCKQUOTE';
    const kids = [];
    let blockText = false;
    const gather = (n) => {
      // block children, looking through inline wrappers
      for (const c of n.children) {
        if (SKIP[c.tagName] || (c.tagName === 'IFRAME' && !isMedia(c))) continue;
        const d = getComputedStyle(c).display;
        if (d === 'none') continue;
        if (isMedia(c)) {
          kids.push(c);
          continue;
        }
        if (d.startsWith('inline') || d === 'contents') {
          if (c.querySelector('div, p, li, img, video, iframe, h1, h2, h3, h4, blockquote, pre, section, figure'))
            gather(c);
          continue;
        }
        kids.push(c);
        if (hasText(c)) blockText = true;
      }
    };
    gather(e);
    if (!blockText && hasText(e) && e.tagName !== 'BODY') {
      for (const k of kids) if (isMedia(k)) out.push({ el: k, img: true });
      out.push({
        el: e,
        text: clean(e.tagName === 'PRE' ? e.innerText || e.textContent : e.textContent),
        size: parseFloat(cs.fontSize) || 16,
        bold: (parseInt(cs.fontWeight, 10) || 400) >= 600,
        li: cs.display === 'list-item' || e.tagName === 'LI',
        quote: q,
        pre: e.tagName === 'PRE',
      });
      return;
    }
    for (const k of kids) visit(k, q);
  };
  visit(scope, false);
  return out;
}
const metaOf = (sel) => {
  const m = document.querySelector(sel);
  return m ? clean(m.getAttribute('content')) : '';
};
// a notice left by a blocked resource or a wall, standing in a heading
const NOT_A_TITLE =
  /(\bis blocked|access denied|page not found|enable javascript|are you a robot|just a moment\W*|error \d{3})$/i;
/**
 * @typedef {object} Article
 * @property {string} title
 * @property {string} by the author, from the page's meta tags, or ''
 * @property {string} site the site's name, or its host
 * @property {object[]} blocks in order, typed: text ('p', 'quote', 'li', 'pre', 'h'), 'img', 'video' or 'frame'
 * @property {number} paras how many paragraphs, quotes and list items there are
 * @property {number} words how many words they hold
 */
/** Finds the article in the page as it is now. @returns {Article | null} null when there is no long text */
export function extract() {
  if (!document.body) return null;
  const all = leaves(document.body).filter((leaf) => !junkEl(leaf.el));
  const long = all.filter(
    (leaf) => !leaf.img && leaf.text.length >= LONG_PARAGRAPH && linkShare(leaf.el, leaf.text) <= MAX_LINK_SHARE,
  );
  if (!long.length) return null;
  // the article is the smallest box that still holds most of the long paragraphs
  const sum = new Map();
  let total = 0;
  for (const leaf of long) {
    total += leaf.text.length;
    for (let n = leaf.el.parentElement; n; n = n.parentElement) sum.set(n, (sum.get(n) || 0) + leaf.text.length);
  }
  let root = document.body;
  for (;;) {
    let next = null;
    for (const c of root.children) if ((sum.get(c) || 0) >= total * ARTICLE_SHARE) next = c;
    if (!next) break;
    root = next;
  }
  const sizes = long
    .filter((leaf) => root.contains(leaf.el))
    .map((leaf) => leaf.size)
    .sort((x, y) => x - y);
  const base = sizes[sizes.length >> 1] || 16;
  const inRoot = all.filter((leaf) => root.contains(leaf.el));
  const firstLong = inRoot.findIndex((leaf) => !leaf.img && leaf.text.length >= LONG_PARAGRAPH);
  const blocks = [];
  const seen = new Set();
  let title = '';
  for (const h of [root.querySelector('h1'), ...document.querySelectorAll('article h1, main h1, h1')]) {
    const t = h ? clean(h.textContent) : '';
    if (t.length >= TITLE_MIN && t.length <= TITLE_MAX && !NOT_A_TITLE.test(t)) {
      title = t;
      break;
    }
  }
  if (!title) {
    // no usable heading tag: the headline is the largest short line standing at or above the start of the text
    const third = long.filter((leaf) => root.contains(leaf.el))[2] || long[long.length - 1];
    const stop = all.indexOf(third);
    let best = null;
    for (let k = 0; k <= stop; k++) {
      const leaf = all[k];
      if (
        leaf.img ||
        leaf.text.length < HEADLINE_MIN ||
        leaf.text.length > HEADLINE_MAX ||
        leaf.size < base * HEADLINE_SIZE ||
        FURNITURE.test(leaf.text) ||
        linkShare(leaf.el, leaf.text) > HEADLINE_LINK_SHARE
      )
        continue;
      if (!best || leaf.size > best.size) best = leaf;
    }
    if (best) title = best.text;
  }
  inRoot.forEach((leaf, k) => {
    if (leaf.img && leaf.el.tagName !== 'IMG') {
      // a video: the file itself when the page names one, the player's frame, or a way back to it on the page
      const e = leaf.el;
      if (k < firstLong - MEDIA_LEAD) return;
      const fig = e.closest('figure');
      const cap = fig && fig.querySelector('figcaption');
      const text = clean(cap ? cap.textContent : '');
      const abs = (u) => {
        if (!u) return '';
        try {
          const h = new URL(u, location.href).href;
          return /^https?:/.test(h) ? h : '';
        } catch (x) {
          return '';
        }
      };
      if (e.tagName === 'IFRAME') {
        const src = frameSrc(e);
        if (seen.has(src)) return;
        seen.add(src);
        blocks.push({ type: 'frame', src, text, title: clean(e.title) });
        return;
      }
      if (
        (e.clientWidth && e.clientWidth < MIN_VIDEO_PX) ||
        (e.muted && e.autoplay && e.loop && !e.controls && !e.poster && e.clientWidth < MIN_LOOP_PX)
      )
        return; // a decoration, not a video to watch
      const first = e.querySelector('source[src]');
      const src = abs(e.currentSrc || e.getAttribute('src') || (first ? first.getAttribute('src') : '') || '');
      const key = src || 'video:' + blocks.length;
      if (seen.has(key)) return;
      seen.add(key);
      blocks.push({ type: 'video', src, poster: e.poster ? abs(e.poster) : '', text, from: e });
      return;
    }
    if (leaf.img) {
      const e = leaf.el;
      const src = e.currentSrc || e.getAttribute('src') || e.getAttribute('data-src') || '';
      let url;
      try {
        url = new URL(src, location.href).href;
      } catch (x) {
        return;
      }
      const w = e.naturalWidth || Number(e.getAttribute('width')) || e.clientWidth;
      if (!/^https?:/.test(url) || (w && w < MIN_IMAGE_PX) || seen.has(url) || k < firstLong - MEDIA_LEAD) return;
      seen.add(url);
      const fig = e.closest('figure');
      const cap = fig && fig.querySelector('figcaption');
      blocks.push({ type: 'img', src: url, alt: clean(e.alt), text: clean(cap ? cap.textContent : '') });
      return;
    }
    const t = leaf.text;
    if (!t || seen.has(t) || FURNITURE.test(t) || t === title) return;
    const tag = leaf.el.tagName;
    const head =
      /^H[1-6]$/.test(tag) ||
      (t.length <= HEADING_MAX &&
        leaf.size >= base * HEADING_SIZE &&
        (leaf.bold || leaf.size >= base * MAJOR_HEADING_SIZE) &&
        !/[.!?…]$/.test(t));
    if (head) {
      if (tag === 'H1' || t === title) return;
      if (k < firstLong) return; // what stands above the text: the headline at most
      if (t.length > HEADING_MAX) return;
      seen.add(t);
      blocks.push({ type: 'h', level: tag === 'H2' || leaf.size >= base * MAJOR_HEADING_SIZE ? 2 : 3, text: t });
      return;
    }
    if (!leaf.pre) {
      if (t.length < SHORT_LINE && !/[.!?…"”]$/.test(t)) return;
      if (k < firstLong && t.length < LONG_PARAGRAPH) return;
      if (leaf.size < base * SMALL_PRINT) return;
      if (linkShare(leaf.el, t) > MAX_LINK_SHARE) return;
    }
    seen.add(t);
    blocks.push({ type: leaf.quote ? 'quote' : leaf.li ? 'li' : leaf.pre ? 'pre' : 'p', level: 0, text: t });
  });
  while (blocks.length && blocks[blocks.length - 1].type === 'h') blocks.pop();
  title =
    title ||
    metaOf('meta[property="og:title"]') ||
    clean(document.title).replace(/\s+[|\u2013\u2014-]\s+[^|\u2013\u2014-]{2,40}$/, '') ||
    location.hostname.replace(/^www\./, '');
  const paras = blocks.filter((b) => b.type === 'p' || b.type === 'quote' || b.type === 'li');
  const total2 = paras.reduce((n, b) => n + words(b.text), 0);
  return {
    title,
    by: metaOf('meta[name="author"]'),
    site: metaOf('meta[property="og:site_name"]') || location.hostname.replace(/^www\./, ''),
    blocks,
    paras: paras.length,
    words: total2,
  };
}
/** Whether an article is long enough to offer the reader for. @param {Article | null} a @returns {boolean} */
export const longEnough = (a) => !!a && a.paras >= MIN_PARAGRAPHS && a.words >= MIN_WORDS;
