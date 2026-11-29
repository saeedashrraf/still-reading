/* Questions about attention: the sheet they open in, when to ask, "where was your mind?", going back to where
 * you lost it, "I drifted" and stopping. openSheet and closeSheet are also used by the Help sheets.
 * Used by the session, main.js (buttons and keys) and the Help modules. */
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
// chunks a strong suspicion waits after a question at a random moment
const AFTER_CONTROL = 2;
// chunks between questions at random moments; the next one comes CONTROL_GAP to CONTROL_GAP + CONTROL_SPREAD later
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

export function shouldAsk(i, p) {
  if (!app.session.ask || p === null || VOICE.on) return false; // listening is not reading: there is nothing to ask about
  if (i > app.session.chunks.length - QUIET_AT_END) return false;
  const since = i - app.session.lastAsk;
  // A strong suspicion may follow a random question after two sentences; after its own kind it waits out the cooldown.
  if (app.session.tracker.flagNow())
    return since >= (app.session.lastAskFlagged ? app.session.cooldown : AFTER_CONTROL);
  return since >= CONTROL_MIN_GAP && i >= app.session.nextControl;
}

/* ---------- questions about attention ---------- */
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
export function closeSheet() {
  app.session.sheet = null;
  $('sheet').hidden = true;
  $('next').focus({ preventScroll: true });
}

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

// lastRead: the latest sentence with a recorded time. resume: where to carry on if the reader declines.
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
