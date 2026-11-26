/* Finding the article in the page: the page as a list of text blocks and pictures in the order they are laid out,
 * the smallest box that holds most of the long paragraphs, its title, headings and paragraphs, and whether it is
 * long enough to offer the reader for. Nothing on the page is changed. */
import { frameSrc, isMedia } from './media.js';
import { hostEl } from './view.js';

const clean = (s) =>
  String(s || '')
    .replace(/[ ​﻿]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const words = (s) => (s.match(/\S+/g) || []).length;
/* ---------- finding the article in the page ---------- */
const JUNK =
  /(^|[\s_-])(comment|comments|share|sharing|social|related|promo|newsletter|subscribe|subscription|advert|ad|ads|cookie|consent|footer|sidebar|breadcrumb|byline-tools|paywall|popup|modal|recirc|outbrain|taboola|tags|toolbar|most-read|trending)([\s_-]|$)/i;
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
  let l = 0;
  for (const a of e.querySelectorAll('a')) l += clean(a.textContent).length;
  return text.length ? l / text.length : 0;
};
const FURNITURE =
  /^(advertisement|skip advertisement|supported by|share full article|share this article|continue reading.*|sign up.*|subscribe.*|listen to this article.*|listen · .*|read \d+ comments?|\d+ min(ute)? read|credit\W.*|image|video|related|more on .{0,40}|see more on.*|site index|site information navigation)$/i;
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
export function extract() {
  if (!document.body) return null;
  const all = leaves(document.body).filter((l) => !junkEl(l.el));
  const long = all.filter((l) => !l.img && l.text.length >= 80 && linkShare(l.el, l.text) <= 0.6);
  if (!long.length) return null;
  // the article is the smallest box that still holds most of the long paragraphs
  const sum = new Map();
  let total = 0;
  for (const l of long) {
    total += l.text.length;
    for (let n = l.el.parentElement; n; n = n.parentElement) sum.set(n, (sum.get(n) || 0) + l.text.length);
  }
  let root = document.body;
  for (;;) {
    let next = null;
    for (const c of root.children) if ((sum.get(c) || 0) >= total * 0.7) next = c;
    if (!next) break;
    root = next;
  }
  const sizes = long
    .filter((l) => root.contains(l.el))
    .map((l) => l.size)
    .sort((x, y) => x - y);
  const base = sizes[sizes.length >> 1] || 16;
  const inRoot = all.filter((l) => root.contains(l.el));
  const firstLong = inRoot.findIndex((l) => !l.img && l.text.length >= 80);
  const blocks = [];
  const seen = new Set();
  let title = '';
  for (const h of [root.querySelector('h1'), ...document.querySelectorAll('article h1, main h1, h1')]) {
    const t = h ? clean(h.textContent) : '';
    if (t.length >= 8 && t.length <= 250 && !NOT_A_TITLE.test(t)) {
      title = t;
      break;
    }
  }
  if (!title) {
    // no usable heading tag: the headline is the largest short line standing at or above the start of the text
    const third = long.filter((l) => root.contains(l.el))[2] || long[long.length - 1];
    const stop = all.indexOf(third);
    let best = null;
    for (let k = 0; k <= stop; k++) {
      const l = all[k];
      if (
        l.img ||
        l.text.length < 12 ||
        l.text.length > 220 ||
        l.size < base * 1.25 ||
        FURNITURE.test(l.text) ||
        linkShare(l.el, l.text) > 0.8
      )
        continue;
      if (!best || l.size > best.size) best = l;
    }
    if (best) title = best.text;
  }
  inRoot.forEach((l, k) => {
    if (l.img && l.el.tagName !== 'IMG') {
      // a video: the file itself when the page names one, the player's frame, or a way back to it on the page
      const e = l.el;
      if (k < firstLong - 6) return;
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
        (e.clientWidth && e.clientWidth < 160) ||
        (e.muted && e.autoplay && e.loop && !e.controls && !e.poster && e.clientWidth < 240)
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
    if (l.img) {
      const e = l.el;
      const src = e.currentSrc || e.getAttribute('src') || e.getAttribute('data-src') || '';
      let url;
      try {
        url = new URL(src, location.href).href;
      } catch (x) {
        return;
      }
      const w = e.naturalWidth || Number(e.getAttribute('width')) || e.clientWidth;
      if (!/^https?:/.test(url) || (w && w < 200) || seen.has(url) || k < firstLong - 6) return;
      seen.add(url);
      const fig = e.closest('figure');
      const cap = fig && fig.querySelector('figcaption');
      blocks.push({ type: 'img', src: url, alt: clean(e.alt), text: clean(cap ? cap.textContent : '') });
      return;
    }
    const t = l.text;
    if (!t || seen.has(t) || FURNITURE.test(t) || t === title) return;
    const tag = l.el.tagName;
    const head =
      /^H[1-6]$/.test(tag) ||
      (t.length <= 140 && l.size >= base * 1.12 && (l.bold || l.size >= base * 1.3) && !/[.!?…]$/.test(t));
    if (head) {
      if (tag === 'H1' || t === title) return;
      if (k < firstLong) return; // what stands above the text: the headline at most
      if (t.length > 140) return;
      seen.add(t);
      blocks.push({ type: 'h', level: tag === 'H2' || l.size >= base * 1.3 ? 2 : 3, text: t });
      return;
    }
    if (!l.pre) {
      if (t.length < 25 && !/[.!?…"”]$/.test(t)) return;
      if (k < firstLong && t.length < 80) return;
      if (l.size < base * 0.8) return; // small print: captions, credits, sign-up boxes, the writer's note
      if (linkShare(l.el, t) > 0.6) return;
    }
    seen.add(t);
    blocks.push({ type: l.quote ? 'quote' : l.li ? 'li' : l.pre ? 'pre' : 'p', level: 0, text: t });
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
export const longEnough = (a) => !!a && a.paras >= 4 && a.words >= 220;
