// The article reader's start-up and wiring: whether to run on this page, the Read button, opening and closing,
// the keys, and the test hook window.__srArticle. The reader lays out a long article from the page already open,
// one chunk lit at a time, and asks the probe when the pace goes off. Nothing is sent anywhere unless the reader
// asks Claude: "Open in Claude" puts the passage in a claude.ai link, "Answer here" sends it to api.anthropic.com
// with the reader's own key. The bundle runs in strict mode.
'use strict';
import core from '../core/index.js';
import { extract, longEnough } from './extract.js';
import { jump, step } from './session.js';
import { applySettings, loadSettings, voice } from './settings.js';
import { togglePanel } from './settings-panel.js';
import { closeSheet } from './sheets.js';
import { ASSUMED_WPM, state } from './state.js';
import { watchWords } from './translate.js';
import { build, el, hostEl, launch, makePage, page, paint, panel, root, shadow, sheetEl } from './view.js';
import { listenStop, listenToggle, watchVoices } from './voice.js';

// ms after start-up to look for the article once more: some pages fill in their text a moment after loading
const SECOND_LOOK_MS = 1500;
// ms between checks of the address: some sites change it without loading a new page
const ADDRESS_CHECK_MS = 1000;
// the Read button grows by at most this factor on a desk-width page shown small on a phone
const MAX_BUTTON_SCALE = 4;
// px: the narrowest screen the button size is worked out against
const MIN_SCREEN_PX = 320;
// below this factor the page is close enough to the screen's width that the button is left as it is
const SCALE_FROM = 1.05;

let held = null; // what hold() changed on the page, so that release() can put it back
// Puts the page behind away, so the reader gets a phone-width screen even on a page laid out for a desk.
function hold() {
  const vp = document.querySelector('meta[name="viewport"]');
  held = {
    overflow: document.documentElement.style.overflow,
    display: document.body.style.display,
    x: window.scrollX,
    y: window.scrollY,
    vp,
    content: vp ? vp.getAttribute('content') : null,
    made: null,
  };
  document.documentElement.style.overflow = 'hidden';
  document.body.style.display = 'none';
  if (vp) vp.setAttribute('content', 'width=device-width, initial-scale=1');
  else {
    held.made = el('meta');
    held.made.name = 'viewport';
    held.made.content = 'width=device-width, initial-scale=1';
    (document.head || document.documentElement).appendChild(held.made);
  }
}
// Gives the page back as it was, scrolled where it was.
function release() {
  if (!held) return;
  document.documentElement.style.overflow = held.overflow;
  document.body.style.display = held.display;
  if (held.vp) held.vp.setAttribute('content', held.content || '');
  else if (held.made) {
    held.made.content = 'width=980';
    held.made.remove();
  }
  window.scrollTo(held.x, held.y);
  held = null;
}
/** Opens the reader on the article in the page. @returns {boolean} false when there is no article long enough */
export function open() {
  state.art = extract();
  if (!longEnough(state.art)) return false;
  applySettings(); // the layout decides how long a sentence may be
  state.session = build(state.art);
  hold();
  applySettings();
  togglePanel(false);
  root.hidden = false;
  launch.hidden = true;
  paint();
  page.scrollTop = 0;
  page.focus({ preventScroll: true });
  return true;
}
/** Closes the reader, drops any answer still coming from Claude, and gives the page back. */
export function close() {
  if (root.hidden) return;
  if (state.speaking) listenStop();
  state.askJob++;
  root.hidden = true;
  sheetEl.hidden = true;
  state.session = null;
  release();
  offer();
}
let lastUrl = ''; // the address offer() last looked at
// Shows the Read button, with the minutes the article takes, when the page holds an article long enough.
function offer() {
  if (!root.hidden) return;
  const a = extract();
  const ok = longEnough(a);
  launch.hidden = !ok;
  if (ok) {
    launch.textContent = 'Read';
    launch.appendChild(el('small', '', Math.max(1, Math.round(a.words / ASSUMED_WPM)) + ' min'));
    // a desk-width page on a phone is shown small: grow the button to match
    const k = Math.max(
      1,
      Math.min(
        MAX_BUTTON_SCALE,
        window.innerWidth / Math.max(MIN_SCREEN_PX, Math.min(screen.width, window.innerWidth)),
      ),
    );
    launch.style.transform = k > SCALE_FROM ? 'scale(' + k.toFixed(2) + ')' : '';
    launch.style.transformOrigin = '100% 100%';
  }
}
// Puts the reader back if the site removed it, and looks again when the address changes.
function mount() {
  if (!hostEl.isConnected) document.documentElement.appendChild(hostEl);
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    offer();
  }
}
// Runs once per page: not in frames, not twice, not on the feed sites or on Claude.
function start() {
  if (window.top !== window.self || window.__srArticle) return;
  if (!core) return;
  if (/(^|\.)(x\.com|twitter\.com|facebook\.com|claude\.ai)$/.test(location.hostname)) return;

  makePage();
  watchWords();
  loadSettings();
  watchVoices();
  root.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'TEXTAREA') {
      if (e.key === 'Escape') closeSheet();
      return;
    }
    if (e.target && e.target.tagName === 'SELECT') return;
    if (e.key === 'Escape') {
      if (!panel.hidden) togglePanel(false);
      else if (!sheetEl.hidden) closeSheet();
      else close();
      e.preventDefault();
    } else if (!sheetEl.hidden) return;
    else if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'j') {
      step(1);
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'k') {
      step(-1);
      e.preventDefault();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (state.session && document.hidden) state.session.away = true;
  });
  mount();
  setTimeout(offer, SECOND_LOOK_MS);
  setInterval(mount, ADDRESS_CHECK_MS);
  window.__srArticle = {
    shadow,
    open,
    close,
    offer,
    extract,
    step,
    jump,
    listenToggle,
    voice: () => voice,
    state: () =>
      state.session
        ? {
            open: !root.hidden,
            cur: state.session.cur,
            n: state.session.chunks.length,
            paras: state.session.paras.length,
            asked: state.session.asked,
            sheet: !sheetEl.hidden,
            done: state.session.done,
            clicks: state.clicks,
            sound: state.sound,
            hue: state.session.hue,
            layout: root.dataset.layout,
            theme: root.dataset.th,
            accent: root.dataset.acc,
            grp: state.session.th.group.length,
            settings: Object.assign({}, voice),
            sent: state.session.sent || 0,
            title: state.session.a.title,
            speaking: state.speaking,
            marks: state.session.marks.size,
            heads: state.session.heads.length,
            drifted: state.session.drifted,
            answered: state.session.answered || 0,
          }
        : { open: false, offered: !launch.hidden, clicks: state.clicks },
  };
}
start();
