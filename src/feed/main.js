/* The feed reader's start-up and wiring: the buttons, the keys, watching the site's page for new posts, the regular
 * check, and the test hook window.__srFeed. The feed reader reads the posts X or Facebook has already loaded and
 * shows them as a plain reading column over the site. Nothing leaves the browser unless you ask Claude about a post
 * with your own key: then the text of that one post goes to api.anthropic.com. Nothing is built from markup, so
 * text from a post can never run as markup. The bundle runs in strict mode. */
'use strict';
import core from '../core/index.js';
import { site } from './sites.js';
import { loadSaved, save, saved } from './storage.js';
import {
  backBtn,
  buildView,
  col,
  hostEl,
  keptBtn,
  nextBtn,
  origBtn,
  pill,
  root,
  scroller,
  shadow,
  sheetEl,
  soundBtn,
  viewer,
} from './view.js';
import { SOUND, blips } from './sound.js';
import { stepBy, stepTo } from './posts.js';
import { harvest, refresh, reset, setShowing } from './harvest.js';
import { tick } from './track.js';
import { watchWords } from './translate.js';
import { closeSheet, goTo } from './sheets.js';
import { closeViewer } from './media.js';
import { openReport, report } from './report.js';
import { keptMarkdown, openKept } from './kept.js';
import { feed } from './state.js';

// ms of quiet in the site's page before reading its posts again: it changes many times while it loads
const HARVEST_DELAY_MS = 200;
// ms between checks of the address, the reader's place in the page and the time on the current post
const CHECK_MS = 500;
// ms after the site changes page before reading the new page's posts
const NEW_PAGE_MS = 600;

// Wires the reader up, then shows it once the saved settings are read.
function start() {
  let raf = 0; // a tick waiting for the next frame, so scrolling ticks at most once a frame
  scroller.addEventListener(
    'scroll',
    () => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          tick();
        });
    },
    { passive: true },
  );
  nextBtn.addEventListener('click', () => stepBy(1));
  backBtn.addEventListener('click', () => stepBy(-1));
  const paintSound = () => {
    soundBtn.textContent = saved.sound === false ? 'Sound off' : 'Sound on';
    soundBtn.setAttribute('aria-pressed', String(saved.sound !== false));
  };
  soundBtn.addEventListener('click', () => {
    saved.sound = saved.sound === false;
    save();
    paintSound();
    SOUND.next();
  });
  col.addEventListener('click', (e) => {
    const sp = e.target.closest ? e.target.closest('.s') : null;
    if (!sp || String(getSelection && getSelection()) !== '') return; // selecting text to copy is not a step
    const pe = sp.closest('.post');
    stepTo(Number(pe.dataset.i), Number(sp.dataset.si), 'next');
  });
  origBtn.addEventListener('click', () => setShowing(false));
  pill.addEventListener('click', () => {
    if (feed.posts.length) setShowing(true);
    else openReport();
  });
  keptBtn.addEventListener('click', openKept);
  root.addEventListener('keydown', (e) => {
    e.stopPropagation(); // the site's own shortcuts stay out of the way while the reader is up
    if (!viewer.hidden) {
      if (e.key === 'Escape') closeViewer();
      else if (viewer.__keys) viewer.__keys(e);
      return;
    }
    if (!sheetEl.hidden) {
      if (e.key === 'Escape') closeSheet();
      return;
    }
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.target && e.target.closest && e.target.closest('button, a')) {
      if (e.key === 'Enter' || e.key === ' ') return;
    }
    if (e.key === 'j') goTo(feed.cur + 1);
    else if (e.key === 'k') goTo(feed.cur - 1);
    else if (e.key === 'ArrowRight' || e.key === 'Enter') {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBy(-1);
    }
  });

  let harvestTimer = 0;
  const mo = new MutationObserver(() => {
    if (!harvestTimer)
      harvestTimer = setTimeout(() => {
        harvestTimer = 0;
        harvest();
      }, HARVEST_DELAY_MS);
  });

  loadSaved().then(() => {
    (document.body || document.documentElement).appendChild(hostEl);
    mo.observe(document.body || document.documentElement, { childList: true, subtree: true });
    paintSound();
    harvest();
    refresh();
    setInterval(() => {
      if (feed.hold) return;
      if (location.pathname !== feed.path) {
        feed.path = location.pathname;
        reset();
        setTimeout(harvest, NEW_PAGE_MS);
      }
      if (!hostEl.isConnected) (document.body || document.documentElement).appendChild(hostEl);
      if (!feed.posts.length) refresh();
      tick();
    }, CHECK_MS);
  });

  window.__srFeed = {
    report,
    tick,
    harvest,
    goTo,
    shadow,
    state: () => ({
      n: feed.posts.length,
      cur: feed.cur,
      at: feed.at,
      blips,
      hold: feed.hold,
      run: feed.run.length,
      asked: feed.asked,
      kept: saved.kept,
      states: feed.posts.map((p) => p.state),
      keys: feed.posts.map((p) => p.key),
      full: feed.posts.map((p) => p.images.map((m) => m.full)),
    }),
    markdown: keptMarkdown,
  };
}

// Start-up: once, and only on a site the reader knows.
if (core && site && !window.__srFeedLoaded) {
  window.__srFeedLoaded = true;
  buildView();
  watchWords();
  start();
}
