/* The highlight: the sentence you are on in a new colour each step, and the sweep laid down a word at a time
 * at reading pace or following the voice. Used by the session, the voice and the settings panel. */
import { app } from './state.js';
import { $, reduceMotion } from './util.js';
import { loadStore } from './store.js';
import { VOICE, rateNow } from './voice.js';
import { hlSpeedFrom, saidWords, sweepTimings, voiceMsPerWord } from '../reader/highlight.js';
import { measuredWpm } from '../reader/thread.js';

/* the highlight: laid down a word at a time at reading pace, and in a new colour each step. Both are settings. */
const HUES = ['255, 225, 77', '155, 232, 180', '154, 212, 255', '255, 192, 138', '214, 184, 255']; // pink and strong blue mean other things here
let sweepHTML = '',
  hueAt = -1,
  hueFor = '';
export const hlSpeed = () => hlSpeedFrom(loadStore().hlSpeed);
const paceMs = () => (VOICE.on ? voiceMsPerWord(rateNow()) : 60000 / measuredWpm(app.session.tracker, 230));

export function paintSweep(i, onTitle) {
  const st = loadStore();
  const key = app.session.title + '|' + i + '|' + onTitle;
  if (key !== hueFor) {
    hueFor = key;
    hueAt = (hueAt + 1) % HUES.length;
  }
  const lit = onTitle ? $('text').querySelector('.head h1') : app.chunkEls[i];
  if (app.hueEl && app.hueEl !== lit) app.hueEl.style.removeProperty('--hue');
  if (lit) lit.style.setProperty('--hue', st.colours !== false ? HUES[hueAt] : HUES[0]);
  app.hueEl = lit || null;
  if (app.sweepEl) {
    if (app.sweepEl.isConnected && app.sweepEl.querySelector('.w')) app.sweepEl.innerHTML = sweepHTML;
    app.sweepEl.classList.remove('sweep', 'voiced');
    app.sweepEl = null;
  }
  const el = app.chunkEls[i];
  $('text').classList.toggle('on-title', !!onTitle);
  // while listening the highlight follows the voice: word by word as the device reports them, or timed at the voice's pace when it does not
  const follow = VOICE.on && st.follow !== false;
  const mode = follow ? (VOICE.words ? 'voice' : 'timed') : st.sweep2 === true ? 'sweep' : '';
  if (onTitle || !el || el.tagName === 'PRE' || !mode || (mode !== 'voice' && reduceMotion())) return;
  sweepHTML = el.innerHTML;
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (tw.nextNode()) nodes.push(tw.currentNode);
  const words = [];
  for (const n of nodes) {
    const frag = document.createDocumentFragment();
    for (const p of n.nodeValue.match(/\S+\s*|\s+/g) || []) {
      if (/\S/.test(p)) {
        const sp = document.createElement('span');
        sp.className = 'w';
        sp.textContent = p;
        words.push(sp);
        frag.appendChild(sp);
      } else frag.appendChild(document.createTextNode(p));
    }
    n.parentNode.replaceChild(frag, n);
  }
  app.sweepEl = el;
  if (mode === 'voice') {
    el.classList.add('voiced');
    return;
  }
  const total = words.reduce((a, w) => a + w.textContent.length, 0) || 1;
  const gap = follow ? paceMs() : paceMs() / hlSpeed();
  // each word gets a slot as long as it takes to read (or say): the wipe takes the first part, the rest is a pause before the next word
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
  el.classList.add('sweep');
}
/** The voice has reached this share of the sentence: fill the words up to there. */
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
