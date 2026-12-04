/* The page the reader draws: its elements inside a shadow root (made once by makePage(), only on pages where the
 * reader runs), the article built into them (build(), which also makes the session object), paint(), which shows
 * where you are, and scrolling the current chunk into view. The shadow root keeps the site's styles out of the
 * reader and the reader's out of the site. */
import core from '../core/index.js';
import { scrollTarget } from '../reader/thread.js';
import { openHelp } from './help.js';
import { HUES, paintWords } from './highlight.js';
import { close, open } from './main.js';
import { imageFigure, videoFigure } from './media.js';
import { jump, step } from './session.js';
import { cutOptions, voice } from './settings.js';
import { togglePanel } from './settings-panel.js';
import { drifted, openToc } from './sheets.js';
import { now, state } from './state.js';
import { CSS } from './styles.js';
import { cardEl, isThread, paintThread, timeLeft } from './thread.js';
import { openTranslate, translating } from './translate.js';
import { canSpeak, listenToggle } from './voice.js';

// Outside the thread the current sentence is scrolled to this share of the screen from the top, a little over a
// quarter, so the lines just read stay in view above it (the Claude version uses 0.26).
const SENTENCE_LEAD = 0.28;

/** Makes an element. Text goes in as text, never as markup. @param {string} tag @param {string} [cls] class names
 *  @param {string} [text] @returns {HTMLElement} */
export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
/** Makes a button. @param {string} cls class names @param {string} text @param {() => void} run on a click
 *  @returns {HTMLButtonElement} */
export const btn = (cls, text, run) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
};
/** Lays the article out in the column, cut into chunks with the current settings, and makes a session for it.
 *  @param {import('./extract.js').Article} a @returns {import('./state.js').Session} */
export function build(a) {
  col.textContent = '';
  const chunks = [],
    paras = [],
    heads = [];
  const nSec = a.blocks.filter((b) => b.type === 'h' && b.level <= 2).length;
  const band = el('div', 'band');
  const h1 = el('h1');
  h1.appendChild(el('span', '', a.title));
  band.append(el('div', 'site', a.site), h1);
  if (a.by) band.appendChild(el('div', 'by', a.by));
  col.appendChild(band);
  for (const b of a.blocks) {
    if (b.type === 'h') {
      const major = b.level <= 2;
      const h = el(major ? 'h2' : 'h3', major ? 'sec' : '');
      if (major) {
        const n = heads.filter((x) => x.level <= 2).length + 1;
        h.dataset.n = String(n);
        h.appendChild(el('small', '', 'Part ' + n + ' of ' + nSec));
      }
      h.appendChild(document.createTextNode(b.text));
      heads.push({ text: b.text, level: b.level, at: chunks.length, el: h });
      col.appendChild(h);
      continue;
    }
    if (b.type === 'video' || b.type === 'frame') {
      col.appendChild(videoFigure(b));
      continue;
    }
    if (b.type === 'img') {
      col.appendChild(imageFigure(b));
      continue;
    }
    const p = el('div', 'para ' + b.type);
    const pi = paras.length;
    const mine = [];
    if (b.type === 'pre') {
      const m = core.measure(b.text);
      const sp = el('span', 'chunk p0', b.text);
      chunks.push({
        i: chunks.length,
        para: pi,
        text: b.text,
        words: m.words,
        load: Math.max(m.load, 1),
        kind: 'block',
        el: sp,
        where: [pi + 1, 1, 1],
      });
      mine.push(chunks.length - 1);
      p.appendChild(sp);
    } else {
      // a leading list number stays; leading markup signs (#, >, |, `, -, *) do not
      const steps = core.parse(
        b.text.replace(/^[#>|`\-*\d.\s]+(?=\S)/, (m) => (/^[#>|`\-*]/.test(m) ? '' : m)),
        cutOptions(),
      ).chunks;
      steps.forEach((c, k) => {
        const sp = el('span', k ? 'chunk' : 'chunk p0', c.text); // p0: the first sentence of its paragraph
        chunks.push({
          i: chunks.length,
          para: pi,
          text: c.text,
          words: c.words,
          load: c.load,
          kind: 'text',
          el: sp,
          sent: pi + '.' + c.sent,
          part: c.part,
          parts: c.parts,
          where: [pi + 1, k + 1, steps.length],
        });
        mine.push(chunks.length - 1);
        p.append(sp, document.createTextNode(' '));
      });
    }
    if (!mine.length) continue;
    if (!paras.length && b.type === 'p') p.classList.add('first');
    paras.push({ el: p, chunks: mine, text: b.text });
    col.appendChild(p);
  }
  const end = el(
    'p',
    'end',
    'End of the article. Laid out by Still Reading? from the page you opened; check the original if something looks missing.',
  );
  const fill = el('div', 'th-fill'),
    dot = el('div', 'th-dot'); // the thread's line as read so far, and the dot where you are
  fill.setAttribute('aria-hidden', 'true');
  dot.setAttribute('aria-hidden', 'true');
  col.append(end, fill, dot);
  chunks.forEach((c) => c.el.addEventListener('click', () => jump(c.i)));
  return {
    a,
    h1,
    chunks,
    paras,
    heads: heads.filter((h) => h.at < chunks.length),
    cutKey: JSON.stringify(cutOptions()),
    th: { fill, dot, next: null, group: [] },
    wordsFrom: null,
    painted: -2,
    paintKey: '',
    voiceWords: false,
    hue: -1,
    marks: new Set(),
    drifted: 0,
    tracker: new core.Tracker(chunks),
    cur: -1,
    t0: now(),
    began: now(),
    asked: 0,
    lastAsk: -99,
    timed: new Set(),
    away: false,
    done: false,
  };
}
/** Shows where the reader is: the current, read and marked chunks, the highlight, the tabs, the place and the line. */
export function paint() {
  state.session.h1.classList.toggle('is-current', state.session.cur < 0);
  paintWords();
  root.style.setProperty('--hl', voice.colours !== false ? HUES[state.session.hue] : HUES[0]);
  state.session.chunks.forEach((c) => {
    c.el.classList.toggle('is-current', c.i === state.session.cur);
    c.el.classList.toggle('is-read', c.i < state.session.cur);
    c.el.classList.toggle('is-marked', state.session.marks.has(c.i));
  });
  tocTab.hidden = !state.session.heads.length;
  listenTab.hidden = !canSpeak;
  translateTab.classList.toggle('on', translating());
  listenTab.textContent = state.speaking ? 'Pause' : 'Listen';
  const pi = state.session.cur < 0 ? -1 : state.session.chunks[state.session.cur].para;
  state.session.paras.forEach((p, i) => p.el.classList.toggle('is-lit', i === pi));
  const onTitle = state.session.cur < 0,
    n = state.session.chunks.length;
  place.textContent = isThread()
    ? (onTitle ? 'Title ' : state.session.cur + 1 + ' / ' + n + ' ') + timeLeft()
    : onTitle
      ? 'Title · ' + n + ' sentences'
      : state.session.cur + 1 + ' of ' + n;
  paintThread();
  thread.style.height =
    (state.session.cur < 0 ? 0 : ((state.session.cur + 1) / state.session.chunks.length) * 100) + '%';
  backBtn.disabled = state.session.cur < 0;
  nextBtn.textContent = state.session.cur >= state.session.chunks.length - 1 ? 'Finish' : 'Next';
}
/** Scrolls the current chunk (or the title) into view, smoothly unless the device asks for less motion. */
export function scrollToCur() {
  if (!state.session) return;
  if (state.session.cur < 0) {
    page.scrollTop = 0;
    return;
  }
  const box = (isThread() ? cardEl() : state.session.chunks[state.session.cur].el).getBoundingClientRect(),
    pageBox = page.getBoundingClientRect();
  const thread = isThread(),
    group = state.session.th.group;
  // in the thread the card moves down the line, and the page only follows when the card nears the bottom (or has
  // left the top)
  const top = scrollTarget({
    thread,
    scrollTop: page.scrollTop,
    top: box.top - pageBox.top,
    bottom: thread
      ? (group.length ? group[group.length - 1].getBoundingClientRect().bottom : box.bottom) - pageBox.top
      : 0,
    height: page.clientHeight,
    lead: SENTENCE_LEAD,
  });
  if (top === null) return;
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (page.scrollTo && !calm) page.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  else page.scrollTop = Math.max(0, top);
}
// The reader's elements, made by makePage(): hostEl holds the shadow root; root is the reader itself; page scrolls
// and holds col, the article's column; place shows where you are; thread is the page layouts' progress line (not the
// thread layout); the rest are the tabs, panel, sheet and buttons.
export let hostEl,
  shadow,
  launch,
  root,
  page,
  col,
  thread,
  place,
  sheetEl,
  aaTab,
  panel,
  tocTab,
  listenTab,
  translateTab,
  backBtn,
  nextBtn;
/** Makes the reader's elements, once, on a page the reader is offered on. */
export function makePage() {
  hostEl = el('div');
  hostEl.id = 'still-reading-article';
  shadow = hostEl.attachShadow({ mode: 'open' });
  try {
    const sh = new CSSStyleSheet();
    sh.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sh];
  } catch (e) {
    const st = el('style');
    st.textContent = CSS;
    shadow.appendChild(st);
  }
  launch = btn('launch', 'Read', () => open());
  launch.hidden = true;
  root = el('div', 'root');
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Still Reading? article reader');
  page = el('div', 'page');
  page.tabIndex = 0;
  col = el('div', 'col');
  page.appendChild(col);
  page.addEventListener('pointerdown', () => {
    if (!panel.hidden) togglePanel(false);
  });
  thread = el('div', 'thread');
  place = el('div', 'place');
  place.setAttribute('role', 'status');
  sheetEl = el('div', 'sheet');
  sheetEl.hidden = true;
  aaTab = btn('tab', 'Aa', () => togglePanel());
  aaTab.setAttribute('aria-label', 'Text size, layout and sound');
  aaTab.setAttribute('aria-expanded', 'false');
  panel = el('div', 'panel');
  panel.hidden = true;
  const tabsTop = el('div', 'tabs top');
  tocTab = btn('tab', 'Contents', () => openToc());
  tabsTop.append(
    btn('tab ink', 'Close', () => close()),
    tocTab,
    aaTab,
  );
  const tabsMid = el('div', 'tabs mid');
  listenTab = btn('tab ink', 'Listen', () => listenToggle());
  translateTab = btn('tab ink', 'Translate', () => openTranslate());
  tabsMid.append(
    listenTab,
    btn('tab pink', 'I drifted', () => drifted()),
    btn('tab ink', 'Help', () => openHelp()),
    translateTab,
  );
  const nav = el('div', 'nav');
  backBtn = btn('nb', 'Back', () => step(-1));
  nextBtn = btn('nb cta', 'Next', () => step(1));
  nav.append(backBtn, nextBtn);
  root.append(page, thread, tabsTop, tabsMid, place, nav, panel, sheetEl);
  shadow.append(launch, root);
}
