/* The reader's page: the text drawn as headings, paragraphs and chunks, where the reader is among the headings
 * (top bar and Contents), and scrolling the current chunk into view. Every chunk is a .chunk element with its
 * number in data-i; app.chunkEls holds them in order, and the highlight, thread and voice all work on those.
 * Used by the session, the settings panel, the thread layout and swiping. */
import { app } from './state.js';
import { $, core, esc, inlineHTML, plural, reduceMotion } from './util.js';
import { jumpTo, setCurrent } from './session.js';
import { applyLayout, applySize } from './settings.js';
import { paintSweep } from './highlight.js';
import { TH, cardEl, isThread, paintThread, timeLeft } from './thread.js';
import { scrollTarget } from '../reader/thread.js';
import { closePanels, paintHl, togglePanel } from './settings-panel.js';

/** The scrolling element the text sits in. */
export const page = $('page');

const SOURCE_NAME = {
  sample: 'Sample text',
  paste: 'Your text',
  ask: "Claude's answer",
  chat: 'From your chat',
  paper: 'Paper',
};
const CAPTION_RE = /^((?:Fig(?:ure)?\.?|Table|Tab\.|Algorithm|Listing)\s*\d+)\s*[.:|]\s*/i;
// chunks in one paragraph past which it is drawn plainly, to keep a wall of text cheap to lay out
const HUGE_PARAGRAPH = 80;
// characters a paragraph needs before it opens with small capitals: a short one would look odd
const OPENING_MIN_CHARS = 170;
// outside the thread the current chunk is scrolled to this share of the page's height from the top
// (the article reader uses 0.28)
const SCROLL_LEAD = 0.26;
// chunk text as markup, with the gap an equation left shown as a small tag
const sentHTML = (t) => inlineHTML(t).replace(/\[equation\]/g, '<span class="eq">equation</span>');

/**
 * Draw the session's text: the title, the headings, the paragraphs as chunks, and the Contents list.
 * Closes the panels and scrolls to the top.
 * @param {'thread'|'flowing'|'stacked'} layout
 */
export function renderText(layout) {
  let h =
    '<header class="head">' +
    `<p class="kicker">${esc(SOURCE_NAME[app.session.source] || 'Text')}, ${app.session.chunks.length} ${plural(app.session.chunks.length, 'sentence', 'sentences')}</p>` +
    (app.session.title ? `<h1>${esc(app.session.title)}</h1>` : '') +
    '</header>' +
    `<p class="hint">This should take ${app.session.knownPace ? 'you' : 'an average reader'} about ${core.fmtClock(app.session.predicted)}. Swipe, or tap Next, to move one sentence at a time. Tap a sentence you have reached to mark it for your notes.${app.session.note ? ' ' + esc(app.session.note) : ''}</p>`;
  app.toc = [];
  let abstract = false;
  let opening = true; // the next real paragraph opens the text or a section
  const majors = app.session.blocks.filter((x) => x.type === 'h' && (x.level || 2) < 3).length;
  let major = 0;
  let paraNo = 0;
  app.session.where = []; // per chunk: [paragraph number, place in the paragraph, chunks in the paragraph]
  app.session.wordsFrom = null;
  app.session.blocks.forEach((b, bi) => {
    if (b.type === 'h') {
      abstract = /^abstract$/i.test(b.text.trim());
      opening = (b.level || 2) < 3;
      const deep = (b.level || 2) >= 3;
      app.toc.push({ text: b.text, level: deep ? 3 : 2, first: -1, bi });
      if (!deep) major++;
      const tag = deep ? 'h3' : 'h2';
      const number = deep ? '' : ` data-n="${major}"`;
      const position = deep || majors < 2 ? '' : ` data-pos="${major} of ${majors}"`;
      h += `<${tag} class="sub" data-h="${app.toc.length - 1}"${number}${position}>${inlineHTML(b.text)}</${tag}>`;
      return;
    }
    for (const e of app.toc) if (e.first < 0 && b.chunks && b.chunks.length) e.first = b.chunks[0];
    if (b.type === 'code' || b.type === 'table') {
      const c = app.session.chunks[b.chunks[0]];
      h += `<pre class="chunk p0" data-i="${c.i}">${esc(c.text)}</pre>`;
      return;
    }
    const cap = b.type === 'p' && b.chunks.length ? CAPTION_RE.exec(app.session.chunks[b.chunks[0]].text) : null;
    const plain = b.type === 'p' && !cap && !abstract;
    // a wall of text: no dropped initial and plain line breaking
    const huge = b.chunks.length > HUGE_PARAGRAPH;
    const open = plain && opening && !huge && b.text.length >= OPENING_MIN_CHARS && /^["'“‘(]?\p{L}/u.test(b.text);
    if (plain) opening = false;
    paraNo++;
    h +=
      b.type === 'li'
        ? `<p class="li"><span class="marker${/\d/.test(b.marker) ? ' num' : ''}">${esc(b.marker.replace(/\.$/, ''))}</span>`
        : `<p${cap ? ' class="cap"' : abstract ? ' class="abstract"' : open ? ' class="open"' : huge ? ' class="huge"' : ''}>`;
    b.chunks.forEach((ci, k) => {
      let body = sentHTML(app.session.chunks[ci].text);
      if (open && k === 0) {
        // the first few words in small capitals, as a page in a magazine opens
        const m = /^((?:\S+\s+){4})(\S[\s\S]*)$/.exec(app.session.chunks[ci].text);
        if (m && !/[*_`\[]/.test(m[1])) body = `<span class="lead">${sentHTML(m[1])}</span>${sentHTML(m[2])}`;
      }
      if (cap && k === 0)
        body = `<span class="lab">${esc(cap[1])}</span> ` + sentHTML(app.session.chunks[ci].text.slice(cap[0].length));
      h += `<span class="chunk${k === 0 ? ' p0' : ''}" data-i="${ci}">${body}</span><span class="gap"> </span>`;
      app.session.where[ci] = [paraNo, k + 1, b.chunks.length];
    });
    h += '</p>';
  });
  $('text').innerHTML = h + '<div id="th-fill" aria-hidden="true"></div><div id="th-dot" aria-hidden="true"></div>';
  app.chunkEls = Array.from($('text').querySelectorAll('.chunk'));
  app.sweepEl = null;
  app.hueEl = null;
  TH.reset();
  TH.heads = Array.from($('text').querySelectorAll('.sub'), (el) => ({
    el,
    first: app.toc[Number(el.dataset.h)].first,
  })); // the first sentence under each heading
  app.toc = app.toc.filter((e) => e.first >= 0);
  $('toc-btn').hidden = app.toc.length < 2;
  $('toc-list').innerHTML = app.toc
    .map(
      (e, k) =>
        `<li><button type="button" data-toc="${k}" class="${e.level === 3 ? 'l3' : ''}"><span>${inlineHTML(e.text)}</span><span></span></button></li>`,
    )
    .join('');
  closePanels();
  applySize();
  applyLayout(layout);
  page.scrollTop = 0;
}
/**
 * Show where the reader is among the headings, in the top bar and in Contents (in the thread the top bar shows
 * the time left instead).
 * @param {number} i the current chunk
 */
export function paintWhere(i) {
  let here = -1;
  app.toc.forEach((e, k) => {
    if (e.first <= i) here = k;
  });
  const onTitle = !!app.session.onTitle && i === 0;
  $('where-sec').textContent = isThread()
    ? timeLeft(i, onTitle)
    : onTitle
      ? `then ${app.session.chunks.length} ${plural(app.session.chunks.length, 'sentence', 'sentences')}`
      : here >= 0
        ? app.toc[here].text
        : '';
  $('count').textContent = onTitle
    ? 'Title'
    : isThread()
      ? `${i + 1} / ${app.session.chunks.length}`
      : `${i + 1} of ${app.session.chunks.length}`;
  for (const h of TH.heads) h.el.classList.toggle('ahead', onTitle || h.first > i);
  $('toc-list')
    .querySelectorAll('button')
    .forEach((b, k) => {
      const end = k + 1 < app.toc.length ? app.toc[k + 1].first : app.session.chunks.length;
      b.classList.toggle('is-here', k === here);
      b.classList.toggle('is-done', app.session.maxSeen >= end - 1);
      b.lastChild.textContent = app.session.maxSeen >= end - 1 ? 'read' : '';
    });
}

/** Scroll the current chunk (in the thread, the card) into view, unless it already is where it should be. */
export function scrollToCurrent() {
  const current = isThread() ? cardEl() : app.chunkEls[app.session.cur];
  if (!current) return;
  const pageBox = page.getBoundingClientRect();
  const box = current.getBoundingClientRect();
  const thread = isThread();
  // in the thread the card moves down the line, and the page only follows when the card nears the bottom (or has
  // left the top)
  const target = scrollTarget({
    thread,
    scrollTop: page.scrollTop,
    top: box.top - pageBox.top,
    bottom: thread
      ? (TH.group.length ? TH.group[TH.group.length - 1].getBoundingClientRect().bottom : box.bottom) - pageBox.top
      : 0,
    height: page.clientHeight,
    lead: SCROLL_LEAD,
  });
  if (target === null) return;
  const topPos = app.session.cur === 0 && (app.session.onTitle || !app.session.title) ? 0 : Math.max(0, target);
  if (typeof page.scrollTo === 'function') page.scrollTo({ top: topPos, behavior: reduceMotion() ? 'auto' : 'smooth' });
  else page.scrollTop = topPos;
}
/** Repaint where the reader is, after a setting has changed how the text is drawn. */
export function repaintHere() {
  if (!app.session) return;
  const onTitle = !!app.session.onTitle && app.session.cur === 0;
  paintSweep(app.session.cur, onTitle);
  paintThread(app.session.cur, onTitle);
  paintWhere(app.session.cur);
  paintHl();
  scrollToCurrent();
}

/** Make the Contents button and list work; a tap on the text closes the panels. */
export function initContents() {
  $('toc-btn').addEventListener('click', () => togglePanel('toc-btn', 'toc'));
  $('toc-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-toc]');
    if (!b || !app.session || app.session.done || app.session.sheet) return;
    const first = app.toc[Number(b.dataset.toc)].first;
    closePanels();
    if (first > app.session.maxSeen + 1 || first > app.session.cur) jumpTo(first);
    else setCurrent(first);
  });
  page.addEventListener('pointerdown', closePanels, true);
}
