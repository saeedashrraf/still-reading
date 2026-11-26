/* The reader's page: the text drawn as headings, paragraphs and sentences, where you are among the headings
 * (top bar and Contents), and scrolling the sentence you are on into view.
 * Used by the session, the settings panel, the thread layout and swiping. */
import { app } from './state.js';
import { $, C, esc, inlineHTML, plural, reduceMotion } from './util.js';
import { jumpTo, setCurrent } from './session.js';
import { applyLayout, applySize } from './settings.js';
import { paintSweep } from './highlight.js';
import { TH, cardEl, isThread, paintThread, timeLeft } from './thread.js';
import { scrollTarget } from '../reader/thread.js';
import { closePanels, paintHl, togglePanel } from './settings-panel.js';

export const page = $('page');

const SOURCE_NAME = {
  sample: 'Sample text',
  paste: 'Your text',
  ask: "Claude's answer",
  chat: 'From your chat',
  paper: 'Paper',
};
const CAPTION_RE = /^((?:Fig(?:ure)?\.?|Table|Tab\.|Algorithm|Listing)\s*\d+)\s*[.:|]\s*/i;
// Sentence text as markup, with the gap an equation left shown as a small tag.
const sentHTML = (t) => inlineHTML(t).replace(/\[equation\]/g, '<span class="eq">equation</span>');

export function renderText(layout) {
  let h =
    '<header class="head">' +
    `<p class="kicker">${esc(SOURCE_NAME[app.S.source] || 'Text')}, ${app.S.chunks.length} ${plural(app.S.chunks.length, 'sentence', 'sentences')}</p>` +
    (app.S.title ? `<h1>${esc(app.S.title)}</h1>` : '') +
    '</header>' +
    `<p class="hint">This should take ${app.S.knownPace ? 'you' : 'an average reader'} about ${C.fmtClock(app.S.predicted)}. Swipe, or tap Next, to move one sentence at a time. Tap a sentence you have reached to mark it for your notes.${app.S.note ? ' ' + esc(app.S.note) : ''}</p>`;
  app.toc = [];
  let abstract = false;
  let opening = true; // the next real paragraph opens the text or a section
  const majors = app.S.blocks.filter((x) => x.type === 'h' && (x.level || 2) < 3).length;
  let major = 0;
  let paraNo = 0;
  app.S.where = []; // per sentence: [paragraph number, place in the paragraph, sentences in the paragraph]
  app.S.wordsFrom = null;
  app.S.blocks.forEach((b, bi) => {
    if (b.type === 'h') {
      abstract = /^abstract$/i.test(b.text.trim());
      opening = (b.level || 2) < 3;
      const deep = (b.level || 2) >= 3;
      app.toc.push({ text: b.text, level: deep ? 3 : 2, first: -1, bi });
      if (!deep) major++;
      h += `<${deep ? 'h3' : 'h2'} class="sub" data-h="${app.toc.length - 1}"${deep ? '' : ` data-n="${major}"`}${deep || majors < 2 ? '' : ` data-pos="${major} of ${majors}"`}>${inlineHTML(b.text)}</${deep ? 'h3' : 'h2'}>`;
      return;
    }
    for (const e of app.toc) if (e.first < 0 && b.chunks && b.chunks.length) e.first = b.chunks[0];
    if (b.type === 'code' || b.type === 'table') {
      const c = app.S.chunks[b.chunks[0]];
      h += `<pre class="chunk p0" data-i="${c.i}">${esc(c.text)}</pre>`;
      return;
    }
    const cap = b.type === 'p' && b.chunks.length ? CAPTION_RE.exec(app.S.chunks[b.chunks[0]].text) : null;
    const plain = b.type === 'p' && !cap && !abstract;
    const huge = b.chunks.length > 80; // a wall of text: keep its layout cheap, with no dropped initial and plain line breaking
    const open = plain && opening && !huge && b.text.length >= 170 && /^["'“‘(]?\p{L}/u.test(b.text);
    if (plain) opening = false;
    paraNo++;
    h +=
      b.type === 'li'
        ? `<p class="li"><span class="marker${/\d/.test(b.marker) ? ' num' : ''}">${esc(b.marker.replace(/\.$/, ''))}</span>`
        : `<p${cap ? ' class="cap"' : abstract ? ' class="abstract"' : open ? ' class="open"' : huge ? ' class="huge"' : ''}>`;
    b.chunks.forEach((ci, k) => {
      let body = sentHTML(app.S.chunks[ci].text);
      if (open && k === 0) {
        // the first few words in small capitals, as a page in a magazine opens
        const m = /^((?:\S+\s+){4})(\S[\s\S]*)$/.exec(app.S.chunks[ci].text);
        if (m && !/[*_`\[]/.test(m[1])) body = `<span class="lead">${sentHTML(m[1])}</span>${sentHTML(m[2])}`;
      }
      if (cap && k === 0)
        body = `<span class="lab">${esc(cap[1])}</span> ` + sentHTML(app.S.chunks[ci].text.slice(cap[0].length));
      h += `<span class="chunk${k === 0 ? ' p0' : ''}" data-i="${ci}">${body}</span><span class="gap"> </span>`;
      app.S.where[ci] = [paraNo, k + 1, b.chunks.length];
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
// Where you are among the headings: shown in the top bar and in Contents.
export function paintWhere(i) {
  let here = -1;
  app.toc.forEach((e, k) => {
    if (e.first <= i) here = k;
  });
  const onTitle = !!app.S.onTitle && i === 0;
  $('where-sec').textContent = isThread()
    ? timeLeft(i, onTitle)
    : onTitle
      ? `then ${app.S.chunks.length} ${plural(app.S.chunks.length, 'sentence', 'sentences')}`
      : here >= 0
        ? app.toc[here].text
        : '';
  $('count').textContent = onTitle
    ? 'Title'
    : isThread()
      ? `${i + 1} / ${app.S.chunks.length}`
      : `${i + 1} of ${app.S.chunks.length}`;
  for (const h of TH.heads) h.el.classList.toggle('ahead', onTitle || h.first > i);
  $('toc-list')
    .querySelectorAll('button')
    .forEach((b, k) => {
      const end = k + 1 < app.toc.length ? app.toc[k + 1].first : app.S.chunks.length;
      b.classList.toggle('is-here', k === here);
      b.classList.toggle('is-done', app.S.maxSeen >= end - 1);
      b.lastChild.textContent = app.S.maxSeen >= end - 1 ? 'read' : '';
    });
}

export function scrollToCurrent() {
  const el = isThread() ? cardEl() : app.chunkEls[app.S.cur];
  if (!el) return;
  const pr = page.getBoundingClientRect();
  const er = el.getBoundingClientRect();
  const thread = isThread();
  // in the thread the card moves down the line, and the page only follows when the card nears the bottom (or has
  // left the top)
  const target = scrollTarget({
    thread,
    scrollTop: page.scrollTop,
    top: er.top - pr.top,
    bottom: thread
      ? (TH.group.length ? TH.group[TH.group.length - 1].getBoundingClientRect().bottom : er.bottom) - pr.top
      : 0,
    height: page.clientHeight,
    lead: 0.26, // outside the thread the sentence goes a quarter down (the article reader: 0.28)
  });
  if (target === null) return;
  const topPos = app.S.cur === 0 && (app.S.onTitle || !app.S.title) ? 0 : Math.max(0, target);
  if (typeof page.scrollTo === 'function') page.scrollTo({ top: topPos, behavior: reduceMotion() ? 'auto' : 'smooth' });
  else page.scrollTop = topPos;
}
/** After a setting changes how the text is drawn: repaint where you are in the layout now showing. */
export function repaintHere() {
  if (!app.S) return;
  const onTitle = !!app.S.onTitle && app.S.cur === 0;
  paintSweep(app.S.cur, onTitle);
  paintThread(app.S.cur, onTitle);
  paintWhere(app.S.cur);
  paintHl();
  scrollToCurrent();
}

export function initContents() {
  $('toc-btn').addEventListener('click', () => togglePanel('toc-btn', 'toc'));
  $('toc-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-toc]');
    if (!b || !app.S || app.S.done || app.S.sheet) return;
    const first = app.toc[Number(b.dataset.toc)].first;
    closePanels();
    if (first > app.S.maxSeen + 1 || first > app.S.cur) jumpTo(first);
    else setCurrent(first);
  });
  page.addEventListener('pointerdown', closePanels, true);
}
