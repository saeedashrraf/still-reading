/* Views: which of the page's screens (start, paste, paper, writing, reader, results) is showing.
 * show() is used by every part that moves between screens. */
import { app } from './state.js';
import { $ } from './util.js';
import { VOICE, listenStop } from './voice.js';
import { renderInbox } from './chat-bridge.js';
import { renderProfile } from './profile.js';
import { stopReplay } from './results/replay.js';

const VIEWS = ['home', 'paste', 'paper', 'writing', 'reader', 'results'];
/**
 * Show one screen and hide the others. Leaving the reader stops the voice, leaving the results stops the replay,
 * and the start page is drawn afresh.
 * @param {'home'|'paste'|'paper'|'writing'|'reader'|'results'} name the screen's element id
 */
export function show(name) {
  if (name !== 'reader' && VOICE.on) listenStop();
  app.current = name;
  for (const v of VIEWS) $(v).hidden = v !== name;
  if (name !== 'reader') $(name).scrollTop = 0;
  if (name !== 'results') stopReplay();
  if (name === 'home') {
    renderProfile();
    renderInbox();
  }
}
