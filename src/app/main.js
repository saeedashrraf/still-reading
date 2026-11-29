/* Still Reading?, the Claude version: start-up. It starts each part in the order the page always has (memory,
 * voices, swiping, the Aa panel, Claude, the chat bridge, results, PDFs), wires the page's buttons and keys, draws
 * the start page and sets the test hook window.__sr. The build bundles the page from this file.
 * Every sentence the page says about a session is a fixed template filled with recorded or modelled values. */
'use strict';
import { app } from './state.js';
import { $, Sample, plural } from './util.js';
import { initStore } from './store.js';
import { show } from './views.js';
import { renderExample } from './home.js';
import { onBack, onNext, startSession, toggleNote } from './session.js';
import { initContents, scrollToCurrent } from './reader-view.js';
import { applyTheme, buildSwatches } from './themes.js';
import { placeDot } from './thread.js';
import { initVoice, initVoiceControls } from './voice.js';
import { onDrifted, onStop } from './probes.js';
import { onHelp } from './help/menu.js';
import { askClaude, cancelAsk, initAskClaude } from './help/ask-claude.js';
import { initSwipe } from './swipe.js';
import { initSettingsPanel } from './settings-panel.js';
import { initResults, renderResults } from './results/results.js';
import { initChatBridge, renderInbox } from './chat-bridge.js';
import { renderProfile } from './profile.js';
import { playReplay } from './results/replay.js';
import { initPdf } from './pdf.js';

initStore();
initVoice();
initSwipe();
initSettingsPanel();
initVoiceControls();
initContents();
initAskClaude();
initChatBridge();
initResults();

// the "I have ..." choices beside each question to Claude: how long the answer may take to read
document.addEventListener('click', (e) => {
  const b = e.target.closest ? e.target.closest('.time-row .seg') : null;
  if (!b) return;
  app.timeBudget = Number(b.dataset.seconds) || 0;
  for (const x of document.querySelectorAll('.time-row .seg'))
    x.setAttribute('aria-pressed', String(Number(x.dataset.seconds) === app.timeBudget));
});
$('replay-btn').addEventListener('click', playReplay);
$('help').addEventListener('click', onHelp);
$('ask-form').addEventListener('submit', (e) => {
  e.preventDefault();
  askClaude($('ask-text').value, 'home', $('ask-msg'), true);
});
$('follow-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('follow-text').value;
  askClaude(q, 'results', $('follow-msg'), false).then(() => {
    if (app.current === 'reader') $('follow-text').value = '';
  });
});
$('follow-new').addEventListener('click', () => {
  app.chat = [];
  show('home');
  renderExample();
  $('ask-text').value = '';
  $('ask-text').focus();
});
$('writing-cancel').addEventListener('click', cancelAsk);
$('start-sample').addEventListener('click', () => startSession(Sample.text, Sample.title, true, 'sample'));
$('open-paste').addEventListener('click', () => {
  $('paste-msg').textContent = '';
  show('paste');
});
$('paste-back').addEventListener('click', () => {
  show('home');
  renderExample();
});
$('paste-start').addEventListener('click', () => {
  const text = $('paste-text').value.trim();
  if (!text) {
    $('paste-msg').textContent = 'Paste some text first.';
    return;
  }
  const started = startSession(text, '', $('ask-toggle').checked, 'paste');
  if (started.error !== undefined) {
    $('paste-msg').textContent =
      `That is ${started.error} ${plural(started.error, 'sentence', 'sentences')}. It needs at least twelve to learn your pace.`;
  }
});
$('next').addEventListener('click', onNext);
$('back').addEventListener('click', onBack);
$('drifted').addEventListener('click', onDrifted);
$('stop').addEventListener('click', onStop);
$('res-paste').addEventListener('click', () => {
  $('paste-msg').textContent = '';
  show('paste');
});
$('res-home').addEventListener('click', () => {
  show('home');
  renderExample();
});
initPdf();

document.addEventListener('keydown', (e) => {
  if (app.current !== 'reader' || !app.session || app.session.done || app.session.sheet) return;
  if (e.target.closest && e.target.closest('button, a, input, textarea, summary')) return;
  if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || e.key === 'ArrowDown') {
    e.preventDefault();
    onNext();
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
    e.preventDefault();
    onBack();
  } else if (e.key === 'd' || e.key === 'D') {
    e.preventDefault();
    onDrifted();
  } else if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    toggleNote(app.session.cur);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.session && !app.session.done) app.session.away = true;
});

// ms the window must stay one size before the page is redrawn for it
const RESIZE_SETTLE_MS = 150;
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (app.current === 'home') renderExample();
    else if (app.current === 'results' && app.resultData) renderResults();
    else if (app.current === 'reader' && app.session && !app.session.done) {
      placeDot();
      scrollToCurrent();
    }
  }, RESIZE_SETTLE_MS);
});

renderExample();
renderProfile();
renderInbox();
buildSwatches();
applyTheme();
// read by the browser tests
window.__sr = {
  get session() {
    return app.session;
  },
  get result() {
    return app.resultData;
  },
  get chat() {
    return app.chat;
  },
  get store() {
    return app.mem;
  },
  get sync() {
    return app.syncState;
  },
  get sounds() {
    return app.soundCount;
  },
};
