/* A post summarized, simplified or rewritten by Claude: the small window that shows Claude's version, pasting an
 * answer back from Claude, and swapping it into the post, where it is read like any other text. With a key the
 * request goes to api.anthropic.com from claude.js; without one, Claude opens in its own tab (ask-claude.js). */
import core from '../core/index.js';
import { saved } from './storage.js';
import { KINDS, claude, claudeError, setKey } from './claude.js';
import { el, miniEl } from './view.js';
import { SOUND } from './sound.js';
import { renderText, stepTo } from './posts.js';
import { openKey, sendToClaude } from './ask-claude.js';
import { closeSheet } from './sheets.js';
import { feed } from './state.js';

/**
 * Shows Claude's version of a post in place of its text, or the post's own text with a note above it.
 * @param {import('./state.js').Post} p @param {string | null} kind a key of KINDS, or null for the post's own text
 * @param {string} [note] a line to show above the post's own text
 */
export function showAlt(p, kind, note) {
  p.alt = kind && p.alts[kind] ? kind : null;
  p.altEl.textContent = '';
  p.altEl.className = 'alt' + (note && !p.alt ? ' err' : '');
  p.altEl.hidden = !p.alt && !note;
  if (p.alt) {
    p.altEl.appendChild(document.createTextNode(KINDS[kind].done + '. It can leave things out or get them wrong.'));
    const b = el('button', '', 'Show the original');
    b.type = 'button';
    b.dataset.id = 'orig';
    b.addEventListener('click', () => showAlt(p, null));
    p.altEl.appendChild(b);
  } else if (note) p.altEl.textContent = note;
  renderText(p);
  const pi = feed.posts.indexOf(p);
  if (feed.at && feed.at.pi === pi) stepTo(pi, 0, null);
}
/** Closes the small window. Claude's version opens there; the post underneath stays as it is unless it is put in. */
export function closeMini() {
  feed.mini = null;
  miniEl.hidden = true;
  miniEl.textContent = '';
}
/** Draws the small window for feed.mini. @param {'wait' | 'paste' | 'err' | 'done'} state what it shows
 *  @param {string} text the message, or for 'done' Claude's version, as sentences to step through */
export function paintMini(state, text) {
  const { p, kind } = feed.mini;
  miniEl.textContent = '';
  const head = el('div', 'head');
  const x = el('button', '', 'Close');
  x.type = 'button';
  x.dataset.id = 'mini-close';
  x.addEventListener('click', closeMini);
  head.append(el('b', '', state === 'done' ? KINDS[kind].done : 'Claude'), x);
  const tabs = el('div', 'tabs');
  for (const k of Object.keys(KINDS)) {
    const b = el('button', '', KINDS[k].label);
    b.type = 'button';
    b.dataset.id = 'tab-' + k;
    b.setAttribute('aria-pressed', String(k === kind));
    b.addEventListener('click', () => runClaude(p, k));
    tabs.appendChild(b);
  }
  const body = el('div', 'body' + (state === 'wait' || state === 'paste' ? ' wait' : state === 'err' ? ' err' : ''));
  feed.mini.steps = [];
  feed.mini.si = -1;
  if (state === 'done') {
    for (const par of text
      .split(/\n+/)
      .map((t) => t.trim())
      .filter(Boolean)) {
      const pe = el('p');
      pe.style.margin = '0 0 .5em';
      for (const sent of core.splitSentences(par)) {
        const sp = el('span', 's', sent);
        const k = feed.mini.steps.length;
        sp.addEventListener('click', () => miniStep(k, 'next'));
        feed.mini.steps.push(sp);
        pe.append(sp, document.createTextNode(' '));
      }
      body.appendChild(pe);
    }
  } else if (state === 'paste') buildPaste(body, p, kind);
  else body.textContent = text;
  miniEl.append(head, tabs, body);
  if (state === 'done') {
    const foot = el('div', 'foot');
    const put = el('button', '', 'Put it in the post');
    put.type = 'button';
    put.dataset.id = 'mini-put';
    put.addEventListener('click', () => {
      const q = feed.mini;
      closeMini();
      showAlt(q.p, q.kind);
    });
    foot.append(
      el('span', '', 'From ' + (p.author || 'this post') + '. It can leave things out or get them wrong.'),
      put,
    );
    miniEl.appendChild(foot);
  }
  miniEl.hidden = false;
}
// What you copied from Claude, as plain sentences: headings, bullets and bold marks are dropped.
const MAX_ANSWER_CHARS = 8000; // far more than a summary or rewrite of one post needs
const cleanAnswer = (raw) =>
  String(raw || '')
    .replace(/\r/g, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .trim()
    .slice(0, MAX_ANSWER_CHARS);
// The way back from Claude without any script touching Claude: you copy the answer there, and paste it here with
// one tap, or into a box when the browser will not let the page read the clipboard.
function buildPaste(body, p, kind) {
  const msg = el(
    'p',
    '',
    "Waiting for Claude's answer. In Claude, press send. When the answer is there, tap Copy under it and come back here.",
  );
  msg.style.margin = '0 0 10px';
  const btn = el('button', 'btn cta', "Paste Claude's answer");
  btn.type = 'button';
  btn.dataset.id = 'mini-paste';
  const ta = el('textarea');
  ta.hidden = true;
  ta.rows = 4;
  ta.placeholder = "Paste Claude's answer here";
  ta.setAttribute('aria-label', "Claude's answer");
  const use = el('button', 'btn', 'Use this text');
  use.type = 'button';
  use.hidden = true;
  use.dataset.id = 'mini-use';
  const take = (raw) => {
    const t = cleanAnswer(raw);
    if (!t) {
      msg.textContent = 'There is nothing to paste yet. In Claude, tap Copy under the answer first.';
      return;
    }
    if (t.includes('<post author=') || t.replace(/\s+/g, ' ').startsWith(KINDS[kind].ask.slice(0, 40))) {
      msg.textContent =
        "That is still the request, not Claude's answer. In Claude, tap Copy under the answer, then come back.";
      return;
    }
    p.alts[kind] = t;
    showAlt(p, null);
    if (feed.mini && feed.mini.p === p && feed.mini.kind === kind) paintMini('done', t);
  };
  const manual = (why) => {
    msg.textContent = why;
    ta.hidden = false;
    use.hidden = false;
    ta.focus({ preventScroll: true });
  };
  btn.addEventListener('click', () => {
    let pr = null;
    try {
      pr = navigator.clipboard && navigator.clipboard.readText ? navigator.clipboard.readText() : null;
    } catch (e) {
      pr = null;
    }
    if (!pr) return manual('This browser does not let the reader read the clipboard. Paste the answer into the box.');
    pr.then(take, () => manual('The browser did not allow reading the clipboard. Paste the answer into the box.'));
  });
  use.addEventListener('click', () => take(ta.value));
  body.append(msg, btn, ta, use);
}
/** Makes sentence k of the small window current. @param {number} k @param {string} [sound] a SOUND name */
export function miniStep(k, sound) {
  if (!feed.mini || !feed.mini.steps.length) return;
  feed.mini.si = Math.max(0, Math.min(feed.mini.steps.length - 1, k));
  feed.mini.steps.forEach((e, j) => {
    e.classList.toggle('cur', j === feed.mini.si);
    e.classList.toggle('done', j < feed.mini.si);
  });
  feed.mini.steps[feed.mini.si].scrollIntoView({ block: 'nearest' });
  if (sound) SOUND[sound]();
}
/** Gets Claude's version of a post: with the reader's key (asked for when there is none), or by opening Claude.
 *  An answer already had is shown again. @param {import('./state.js').Post} p @param {string} kind a key of KINDS */
export function runClaude(p, kind) {
  if (saved.claudeMode !== 'key') {
    if (!p.alts[kind]) return sendToClaude(p, kind);
    closeSheet(); // an answer you already brought back: show it again
    feed.mini = { p, kind, steps: [], si: -1 };
    return paintMini('done', p.alts[kind]);
  }
  closeSheet();
  feed.mini = { p, kind, steps: [], si: -1 };
  if (p.alts[kind]) return paintMini('done', p.alts[kind]);
  paintMini('wait', 'Claude is writing…');
  const mine = feed.mini;
  claude(kind, p).then(
    (out) => {
      p.alts[kind] = out;
      if (feed.mini === mine) paintMini('done', out);
    },
    (e) => {
      if (e && e.code === 'nokey') {
        closeMini();
        return openKey(() => runClaude(p, kind));
      }
      if (e && e.code === 'key') setKey(''); // Anthropic refused the key: forget it
      if (feed.mini === mine)
        paintMini(
          'err',
          claudeError(e) + (e && e.code === 'key' ? ' Choose an option again to enter another key.' : ''),
        );
    },
  );
}
