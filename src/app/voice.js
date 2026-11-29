/* Reading aloud, with Claude's voice (not offered in the mobile apps or Safari) or the device's own: the Listen
 * button, the voice and speed choices, and speaking from a chunk on while the highlight follows. Chunks listened
 * to are not timed: listening says nothing about reading pace.
 * Used by the session, the views, the probe and the settings panel; its inits are called by main.js. */
import { app } from './state.js';
import { $, clamp, clock, esc } from './util.js';
import { loadStore, saveStore } from './store.js';
import { setCurrent } from './session.js';
import { markSaid, paintSweep } from './highlight.js';
import { closePanels } from './settings-panel.js';
import { finish } from './results/finish.js';
import { spokenShare } from '../reader/voice.js';

/** The voice's state: Claude's voice if offered (tts), whether it is reading (on), and a token that changes
 *  whenever reading stops or starts again, so callbacks from an earlier start do nothing. */
export const VOICE = { tts: null, on: false, token: 0, lined: false };
const CLAUDE_VOICES = ['buttery', 'airy', 'glassy', 'rounded'];
/** The slowest and fastest voice speeds offered, as a rate (1 is the voice's usual speed). */
export const RATE_MIN = 0.7;
export const RATE_MAX = 1.5;
// characters sent to Claude's voice in one line; longer text is cut there
const MAX_LINE_CHARS = 1900;
// device voices offered in the list; some devices have hundreds
const MAX_DEVICE_VOICES = 40;
const synthOf = () => {
  const synth = window.__srSpeech || window.speechSynthesis;
  return synth &&
    typeof synth.speak === 'function' &&
    (window.__srSpeech || typeof window.SpeechSynthesisUtterance === 'function')
    ? synth
    : null;
};
const deviceVoices = () => {
  const synth = synthOf();
  try {
    return synth && synth.getVoices ? Array.from(synth.getVoices()) : [];
  } catch (e) {
    return [];
  }
};
const speakable = (t) =>
  t
    .replace(/\[equation\]/g, 'an equation')
    .replace(/[*_`#|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** @returns {number} the voice speed chosen, as a rate */
export const rateNow = () => {
  const rate = Number(loadStore().rate);
  return Number.isFinite(rate) ? clamp(rate, RATE_MIN, RATE_MAX) : 1;
};
// which voice: "c:<name>" for one of Claude's, "d:<name>" for one of the device's
function voiceNow() {
  const v = String(loadStore().voice || '');
  if (v.startsWith('c:') && VOICE.tts) return v;
  if (v.startsWith('d:') && synthOf()) return v;
  return VOICE.tts ? 'c:' + CLAUDE_VOICES[0] : synthOf() ? 'd:' : '';
}
/** Show or hide the Listen button and the voice choices for what this view offers, and fill in the voices. */
export function paintListen() {
  const any = !!(VOICE.tts || synthOf());
  $('listen').hidden = !any;
  $('listen').setAttribute('aria-pressed', String(VOICE.on));
  $('listen-label').textContent = VOICE.on ? 'Pause' : 'Listen';
  $('voice-set').hidden = !any;
  $('voice-none').hidden = any;
  if (!any) return;
  const now = voiceNow();
  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
  const dev = deviceVoices()
    .filter((v) => !v.lang || v.lang.toLowerCase().startsWith(lang) || v.lang.toLowerCase().startsWith('en'))
    .slice(0, MAX_DEVICE_VOICES);
  let h = '';
  if (VOICE.tts) h += CLAUDE_VOICES.map((v) => `<option value="c:${v}">Claude, ${v}</option>`).join('');
  if (synthOf())
    h +=
      '<option value="d:">This device, its usual voice</option>' +
      dev.map((v) => `<option value="d:${esc(v.name)}">${esc(v.name)}</option>`).join('');
  $('voice').innerHTML = h;
  $('voice').value = now;
  if ($('voice').selectedIndex < 0) $('voice').selectedIndex = 0;
  $('rate-now').textContent = rateNow().toFixed(1).replace(/\.0$/, '') + '×';
  $('rate-down').disabled = rateNow() <= RATE_MIN;
  $('rate-up').disabled = rateNow() >= RATE_MAX;
}
// Everything before chunk k has been heard; the highlight moves to k.
function heardUpTo(k) {
  for (let j = app.session.maxSeen + 1; j < k; j++) app.session.tracker.record(j, 0, 'aside');
  app.session.maxSeen = Math.max(app.session.maxSeen, k - 1);
  if (k !== app.session.cur) setCurrent(k);
}
function listenEnd() {
  // the voice has read the last chunk
  const last = app.session.chunks.length - 1;
  heardUpTo(last);
  if (app.session.maxSeen < last) {
    app.session.tracker.record(last, 0, 'aside');
    app.session.maxSeen = last;
  }
  listenStop();
  finish();
}
/**
 * Stop reading aloud. Timing starts again from now.
 * @param {string} [note] a message for the top bar, such as why the voice stopped
 */
export function listenStop(note) {
  const was = VOICE.on;
  VOICE.on = false;
  VOICE.token++;
  try {
    if (VOICE.tts) VOICE.tts.stop();
  } catch (e) {} // nothing was playing
  try {
    const synth = synthOf();
    if (synth) synth.cancel();
  } catch (e) {} // nothing was playing
  paintListen();
  if (app.session && was) app.session.enter = clock();
  if (note && app.session && !app.session.sheet) {
    $('where-sec').textContent = note;
  }
}
// What is said before chunk i: the title at the very start, and a heading when a section begins there.
function spokenBefore(i) {
  const out = [];
  if (app.session.onTitle && i === 0 && app.session.title) out.push(app.session.title);
  for (const e of app.toc) if (e.first === i && !(out.length && e.text === app.session.title)) out.push(e.text);
  return out.map(speakable).filter(Boolean);
}
/**
 * Read aloud from chunk i on: Claude's voice a paragraph at a time, the device's voice a chunk at a time.
 * @param {number} i the chunk to start at; code and tables are skipped
 */
export function speakFrom(i) {
  if (!app.session || app.session.done) return;
  const my = ++VOICE.token;
  const n = app.session.chunks.length;
  const titleFirst = app.session.onTitle && i === 0;
  while (i < n && app.session.chunks[i].kind === 'block') i++; // a block of code or a table is not read out
  if (i >= n) return listenEnd();
  const lead = spokenBefore(i);
  if (!titleFirst) heardUpTo(i);
  const which = voiceNow();
  const rate = rateNow();
  if (which !== VOICE.wordsFor) {
    VOICE.wordsFor = which;
    VOICE.words = false;
  } // whether a voice reports its words is learned per voice
  if (which.startsWith('c:') && VOICE.tts) {
    VOICE.words = false;
    // Claude's voice: a paragraph at a time, one line per chunk, so the highlight can follow
    const idx = [];
    const chunks = app.session.chunks;
    for (let k = i; k < n && chunks[k].para === chunks[i].para && chunks[k].kind !== 'block'; k++) idx.push(k);
    if (!VOICE.lined) {
      VOICE.lined = true;
      try {
        VOICE.tts.onLine((ev) => {
          if (VOICE.on && ev && /^\d+$/.test(String(ev.id)) && app.session && !app.session.done) {
            app.session.onTitle = false;
            if (Number(ev.id) === app.session.cur) setCurrent(app.session.cur);
            heardUpTo(Number(ev.id));
          }
        });
      } catch (e) {} // the highlight then moves a paragraph at a time
    }
    try {
      const synth = synthOf();
      if (synth) synth.cancel();
    } catch (e) {} // the device voice was not speaking
    const lines = lead
      .map((t, k) => ({ text: t.slice(0, MAX_LINE_CHARS), id: 'lead' + k, voice: which.slice(2) }))
      .concat(
        idx.map((k) => ({
          text: speakable(app.session.chunks[k].text).slice(0, MAX_LINE_CHARS),
          id: String(k),
          voice: which.slice(2),
        })),
      );
    VOICE.tts.speak(lines, { rate }).then(
      () => {
        if (my !== VOICE.token || !VOICE.on) return;
        const next = idx[idx.length - 1] + 1;
        if (next >= n) listenEnd();
        else speakFrom(next);
      },
      (err) => {
        if (my !== VOICE.token) return;
        const code = err && err.code;
        if (code === 'not_granted') {
          VOICE.tts = null;
          if (synthOf()) return speakFrom(i);
        }
        listenStop(
          code === 'rate_limited' || code === 'busy'
            ? 'The voice is busy. Try again in a moment.'
            : code === 'not_granted'
              ? 'Reading aloud was turned off for this page.'
              : '',
        );
      },
    );
    return;
  }
  const synth = synthOf();
  if (!synth) return listenStop();
  const Utterance = window.__srUtterance || window.SpeechSynthesisUtterance;
  const name = which.slice(2);
  const voice = name ? deviceVoices().find((x) => x.name === name) : null;
  const texts = lead.concat([speakable(app.session.chunks[i].text)]); // the title or a heading first, then the sentence
  const sayNext = (k) => {
    if (my !== VOICE.token || !VOICE.on) return;
    if (k === texts.length - 1 && titleFirst) {
      app.session.onTitle = false;
      setCurrent(0);
      heardUpTo(0);
    }
    const u = new Utterance(texts[k]);
    u.rate = rate;
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    if (k === texts.length - 1)
      u.onboundary = (ev) => {
        const share = spokenShare(ev, texts[k].length); // null: not a word boundary
        if (my !== VOICE.token || !VOICE.on || !app.session || share === null || loadStore().follow === false) return;
        if (!VOICE.words) {
          VOICE.words = true;
          paintSweep(app.session.cur, false);
        }
        markSaid(share);
      };
    u.onend = () => {
      if (my !== VOICE.token || !VOICE.on) return;
      if (k + 1 < texts.length) sayNext(k + 1);
      else if (i + 1 >= n) listenEnd();
      else speakFrom(i + 1);
    };
    u.onerror = (ev) => {
      if (my === VOICE.token && ev && ev.error !== 'interrupted' && ev.error !== 'canceled')
        listenStop('The device voice stopped.');
    };
    try {
      synth.speak(u);
    } catch (e) {
      listenStop();
    }
  };
  try {
    synth.cancel();
  } catch (e) {} // nothing was playing
  sayNext(0);
}
function listenToggle() {
  if (!app.session || app.session.done || app.session.sheet) return;
  if (VOICE.on) return listenStop();
  if (!VOICE.tts && !synthOf()) return;
  VOICE.on = true;
  closePanels();
  paintListen();
  speakFrom(app.session.cur);
}

/** Ask the page for Claude's voice; the Listen button shows once it is known what this view offers. */
export function initVoice() {
  try {
    if (window.claude && typeof window.claude.use === 'function')
      Promise.resolve(window.claude.use('tts')).then(
        (t) => {
          VOICE.tts = t || null;
          paintListen();
        },
        () => {},
      );
  } catch (e) {} // no Claude voice here
}

/** Make the Listen button and the voice choice work. */
export function initVoiceControls() {
  $('listen').addEventListener('click', listenToggle);
  $('voice').addEventListener('change', () => {
    loadStore().voice = $('voice').value;
    saveStore();
    if (VOICE.on) speakFrom(app.session.cur);
  });
  try {
    const synth = synthOf();
    if (synth && 'onvoiceschanged' in synth) synth.onvoiceschanged = () => paintListen();
  } catch (e) {} // the list stays as it is
  paintListen();
}
