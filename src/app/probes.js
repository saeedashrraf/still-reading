/* The probe and what follows it: when to ask, the sheet questions open in, "Just now, where was your mind?",
 * going back to where the reader lost the text, "I drifted" and stopping. Some questions are asked at random
 * moments, not on suspicion: they are the control the results compare against.
 * openSheet and closeSheet are also used by Help. Used by the session, main.js (buttons and keys) and Help. */
import { app } from './state.js';
import { $, DEFAULTS, esc, plural } from './util.js';
import { show } from './views.js';
import { renderExample } from './home.js';
import { setCurrent } from './session.js';
import { VOICE, listenStop } from './voice.js';
import { openExplain } from './help/rephrase.js';
import { finish } from './results/finish.js';

// no question in the last chunks of a text: the results come soon enough
const QUIET_AT_END = 3;
// chunks a suspicion waits after a question asked at a random moment
const AFTER_CONTROL = 2;
// chunks between questions at random moments: at least CONTROL_MIN_GAP since any question, and the next one is
// planned CONTROL_GAP plus 0 to CONTROL_SPREAD - 1 chunks after a question
const CONTROL_MIN_GAP = 6;
const CONTROL_GAP = 8;
const CONTROL_SPREAD = 7;
// the most chunks the cooldown grows to after wrong suspicions
const MAX_COOLDOWN = 24;
// chunks back the rewind goes when the timings point nowhere
const GUESS_BACK = 3;
// chunks looked at before "I drifted" to see whether the tracker had noticed too
const NOTICE_WINDOW = 3;
// timed chunks needed before stopping shows results for a pasted or sample text
const MIN_TIMED_FOR_RESULTS = 8;

/**
 * Whether to ask the probe after chunk i: on a suspicion the tracker raised, or at a random moment as a control.
 * @param {number} i the chunk just timed
 * @param {number|null} p the tracker's probability that the reader is off pace now, or null before it knows
 * @returns {boolean}
 */
export function shouldAsk(i, p) {
  // listening is not reading: there is nothing to ask about
  if (!app.session.ask || p === null || VOICE.on) return false;
  if (i > app.session.chunks.length - QUIET_AT_END) return false;
  const since = i - app.session.lastAsk;
  // a suspicion may follow a question at a random moment after AFTER_CONTROL chunks; after a question it raised
  // itself it waits out the cooldown
  if (app.session.tracker.flagNow())
    return since >= (app.session.lastAskFlagged ? app.session.cooldown : AFTER_CONTROL);
  return since >= CONTROL_MIN_GAP && i >= app.session.nextControl;
}

/**
 * @typedef {object} SheetButton
 * @property {string} id the button's id
 * @property {string} label its words (under the big word, for a tile)
 * @property {() => void} run what a click does
 * @property {boolean} [primary] drawn as the main choice
 * @property {string} [big] makes it a tile: one big word, with the label under it
 * @property {string} [glyph] the tile's picture, as named in the styles
 * @property {boolean} [wide] takes the whole row
 */

/**
 * Open the sheet over the text with a title, a line of text and buttons. Stops the voice.
 * @param {string} title
 * @param {string} body the line under the title, or '' for none
 * @param {SheetButton[]} buttons
 */
export function openSheet(title, body, buttons) {
  if (VOICE.on) listenStop();
  $('sheet-title').textContent = title;
  $('sheet-body').textContent = body;
  $('sheet-body').hidden = !body;
  $('sheet-body').classList.remove('reading');
  $('sheet-fig').hidden = true;
  $('sheet-fig').innerHTML = '';
  $('sheet-opts').hidden = true;
  $('sheet-opts').innerHTML = '';
  $('sheet-prompt').hidden = true;
  $('sheet-prompt').innerHTML = '';
  const box = $('sheet-actions');
  box.innerHTML = '';
  box.classList.toggle('one', buttons.length === 1);
  box.classList.toggle('three', buttons.length === 3);
  box.classList.toggle('stack', buttons.length > 3);
  buttons.forEach((b) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn ' + (b.primary ? 'cta' : 'ghost') + (b.big ? ' tile' : '') + (b.wide ? ' wide' : '');
    button.id = b.id;
    if (b.big) {
      // a tile: one big word, with the full sentence under it
      button.dataset.glyph = b.glyph || '';
      button.innerHTML = `<b>${esc(b.big)}</b><span>${esc(b.label)}</span>`;
    } else button.textContent = b.label;
    button.addEventListener('click', b.run);
    box.appendChild(button);
  });
  $('sheet').hidden = false;
  const first = box.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}
/** Close the sheet and give the focus back to Next. */
export function closeSheet() {
  app.session.sheet = null;
  $('sheet').hidden = true;
  $('next').focus({ preventScroll: true });
}

/**
 * Ask the probe, and plan the next question at a random moment.
 * @param {number} i the chunk just timed
 * @param {number} p the tracker's probability that the reader is off pace now
 */
export function openProbe(i, p) {
  app.session.lastAsk = i;
  app.session.lastAskFlagged = app.session.tracker.flagNow();
  app.session.nextControl = i + CONTROL_GAP + Math.floor(app.session.rng() * CONTROL_SPREAD);
  app.session.sheet = { type: 'probe', at: i };
  const suspected = p >= DEFAULTS.offAt;
  openSheet('Just now, where was your mind?', '', [
    {
      id: 'ans-on',
      label: 'On the text',
      run: () => {
        app.session.events.push({ type: 'probe', at: i, p, suspected, answer: 'on' });
        // a wrong suspicion (or deliberate skimming): ask less often
        if (suspected) app.session.cooldown = Math.min(MAX_COOLDOWN, app.session.cooldown * 2);
        closeSheet();
        setCurrent(i + 1);
      },
    },
    {
      id: 'ans-off',
      label: 'Somewhere else',
      run: () => {
        app.session.events.push({ type: 'probe', at: i, p, suspected, answer: 'off' });
        offerRewind(i, i + 1);
      },
    },
  ]);
}

// Offer to go back to where the pace stopped following the text. lastRead: the latest chunk with a recorded
// time. resume: where to carry on if the reader declines.
function offerRewind(lastRead, resume) {
  const found = lastRead >= 0 && app.session.tracker.ready ? app.session.tracker.rewindTarget(lastRead) : null;
  const target = found !== null ? found : Math.max(0, resume - GUESS_BACK);
  const k = resume - target;
  app.session.sheet = { type: 'rewind' };
  if (k <= 0) {
    openSheet('Noted.', 'Start this sentence again.', [
      {
        id: 'rw-stay',
        label: 'Carry on',
        primary: true,
        run: () => {
          closeSheet();
          setCurrent(resume);
        },
      },
    ]);
    return;
  }
  const body =
    found !== null
      ? `Your pace stopped following the text about ${k} ${plural(k, 'sentence', 'sentences')} ago.`
      : `The timings show nothing unusual, so this is a guess: ${k} ${plural(k, 'sentence', 'sentences')} back.`;
  const buttons = [
    {
      id: 'rw-back',
      label: 'Take me back',
      primary: true,
      run: () => {
        app.session.events.push({ type: 'rewind', from: resume, to: target, found: found !== null });
        closeSheet();
        setCurrent(target);
      },
    },
    {
      id: 'rw-stay',
      label: 'Keep going',
      run: () => {
        closeSheet();
        setCurrent(resume);
      },
    },
  ];
  if (app.claudeOK) {
    buttons.push({
      id: 'rw-explain',
      label: 'Tell me that part another way',
      run: () => {
        const idx = [];
        for (let j = target; j < resume; j++) idx.push(j);
        app.session.events.push({ type: 'rephrase', at: target, n: idx.length });
        openExplain(idx, 'stretch', () => {
          closeSheet();
          setCurrent(resume);
        });
      },
    });
  }
  openSheet('Go back to where you lost it?', body, buttons);
}

/** "I drifted": note whether the tracker had noticed too, then offer to go back. */
export function onDrifted() {
  if (!app.session || app.session.done || app.session.sheet) return;
  const lastRead = app.session.maxSeen;
  let noticed = false;
  if (app.session.tracker.ready && lastRead >= 0) {
    const filtered = app.session.tracker.compute().filtered;
    for (let j = Math.max(0, lastRead - NOTICE_WINDOW); j <= lastRead; j++)
      if (filtered[j] >= DEFAULTS.offAt) noticed = true;
  }
  app.session.events.push({ type: 'self', at: app.session.cur, noticed, ready: app.session.tracker.ready });
  app.session.lastAsk = Math.max(app.session.lastAsk, lastRead);
  app.session.lastAskFlagged = true;
  offerRewind(lastRead, app.session.cur);
}

/** Stop reading: show the results when there is enough to show, else go back to the start page. */
export function onStop() {
  if (!app.session || app.session.done) return show('home');
  if (app.session.sheet) {
    app.session.sheet = null;
    $('sheet').hidden = true;
  }
  if (
    app.session.maxSeen >= 0 &&
    (app.session.source === 'ask' ||
      app.session.source === 'chat' ||
      app.session.source === 'paper' ||
      app.session.full ||
      app.session.tracker.validCount >= MIN_TIMED_FOR_RESULTS)
  )
    finish();
  else {
    app.session = null;
    show('home');
    renderExample();
  }
}
