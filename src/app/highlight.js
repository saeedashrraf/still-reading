/* The highlight: the current chunk in a new colour each step, and the sweep laid down a word at a time at
 * reading pace or following the voice. The sweep wraps each word of the chunk in a span.w and puts the chunk's
 * markup back when the reader moves on. Both are settings. Used by the session, the voice and the settings panel. */
import { app } from './state.js';
import { $, reduceMotion } from './util.js';
import { loadStore } from './store.js';
import { VOICE, rateNow } from './voice.js';
import { hlSpeedFrom, saidWords, sweepTimings, voiceMsPerWord } from '../reader/highlight.js';
import { measuredWpm } from '../reader/thread.js';

// one hue per step, as RGB triples; pink and strong blue are left out because they mean other things here
const HUES = ['255, 225, 77', '155, 232, 180', '154, 212, 255', '255, 192, 138', '214, 184, 255'];
// words per minute assumed until the tracker has measured the reader's own pace
const FALLBACK_WPM = 230;
let sweepHTML = '',
  hueAt = -1,
  hueFor = '';
/**
 * The sweep's speed setting, as a share of reading pace.
 * @returns {number} from 0.3 to 1.5
 */
export const hlSpeed = () => hlSpeedFrom(loadStore().hlSpeed);
const paceMs = () => (VOICE.on ? voiceMsPerWord(rateNow()) : 60000 / measuredWpm(app.session.tracker, FALLBACK_WPM));

/**
 * Highlight chunk i (or the title) and start the sweep over it when one is on.
 * @param {number} i the current chunk
 * @param {boolean} onTitle the reader is on the title
 */
export function paintSweep(i, onTitle) {
  const store = loadStore();
  const key = app.session.title + '|' + i + '|' + onTitle;
  if (key !== hueFor) {
    hueFor = key;
    hueAt = (hueAt + 1) % HUES.length;
  }
  const lit = onTitle ? $('text').querySelector('.head h1') : app.chunkEls[i];
  if (app.hueEl && app.hueEl !== lit) app.hueEl.style.removeProperty('--hue');
  if (lit) lit.style.setProperty('--hue', store.colours !== false ? HUES[hueAt] : HUES[0]);
  app.hueEl = lit || null;
  if (app.sweepEl) {
    if (app.sweepEl.isConnected && app.sweepEl.querySelector('.w')) app.sweepEl.innerHTML = sweepHTML;
    app.sweepEl.classList.remove('sweep', 'voiced');
    app.sweepEl = null;
  }
  const chunk = app.chunkEls[i];
  $('text').classList.toggle('on-title', !!onTitle);
  // while listening the highlight follows the voice: word by word as the device reports them, or timed at the
  // voice's pace when it does not
  const follow = VOICE.on && store.follow !== false;
  const mode = follow ? (VOICE.words ? 'voice' : 'timed') : store.sweep2 === true ? 'sweep' : '';
  if (onTitle || !chunk || chunk.tagName === 'PRE' || !mode || (mode !== 'voice' && reduceMotion())) return;
  sweepHTML = chunk.innerHTML;
  const walker = document.createTreeWalker(chunk, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const words = [];
  for (const n of nodes) {
    const frag = document.createDocumentFragment();
    for (const piece of n.nodeValue.match(/\S+\s*|\s+/g) || []) {
      if (/\S/.test(piece)) {
        const span = document.createElement('span');
        span.className = 'w';
        span.textContent = piece;
        words.push(span);
        frag.appendChild(span);
      } else frag.appendChild(document.createTextNode(piece));
    }
    n.parentNode.replaceChild(frag, n);
  }
  app.sweepEl = chunk;
  if (mode === 'voice') {
    chunk.classList.add('voiced');
    return;
  }
  const total = words.reduce((a, w) => a + w.textContent.length, 0) || 1;
  const gap = follow ? paceMs() : paceMs() / hlSpeed();
  // each word gets a slot as long as it takes to read (or say): the wipe takes the first part, the rest is a
  // pause before the next word
  const slots = sweepTimings(
    words.map((w) => w.textContent.length),
    total,
    gap,
    follow,
  );
  words.forEach((w, k) => {
    w.style.animationDelay = slots[k].delay + 'ms';
    w.style.animationDuration = slots[k].duration + 'ms';
  });
  chunk.classList.add('sweep');
}
/**
 * Fill the words the voice has said so far.
 * @param {number} share how much of the chunk's text has been said, from 0 to 1
 */
export function markSaid(share) {
  if (!app.sweepEl || !app.sweepEl.classList.contains('voiced')) return;
  const ws = [...app.sweepEl.querySelectorAll('.w')];
  const lengths = ws.map((w) => w.textContent.length);
  const said = saidWords(
    lengths,
    share,
    lengths.reduce((a, n) => a + n, 0),
  );
  ws.forEach((w, k) => w.classList.toggle('said', said[k]));
}
