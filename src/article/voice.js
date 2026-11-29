/* Reading aloud, in the device's own voice: the voices offered (the page's language first, the better grades
 * first), the one chosen, a sample, and speaking chunk after chunk. Chunks heard are given to the tracker as
 * skipped, not timed: listening says nothing about reading pace. The tests stand in for the speech engine
 * (window.__srSpeech, window.__srUtterance). */
import { spokenShare } from '../reader/voice.js';
import { voiceFill } from './highlight.js';
import { setCur } from './session.js';
import { voice } from './settings.js';
import { paintPanel } from './settings-panel.js';
import { now, state } from './state.js';
import { paint, panel, sheetEl } from './view.js';

const synth = () => window.__srSpeech || window.speechSynthesis || null;
const Utter = () => window.__srUtterance || window.SpeechSynthesisUtterance || null;
/** Whether this browser can read aloud. */
export const canSpeak = !!(synth() && Utter());
// words of the current sentence read out as a sample of a newly chosen voice
const SAMPLE_WORDS = 14;
let voiceJob = 0; // raised to silence the events of an utterance that was stopped or replaced
const pageLang = () => (document.documentElement.lang || navigator.language || 'en').toLowerCase();
// Phones ship several grades of voice. The names give them away: the natural-sounding ones say so, and the ones
// fetched over the network are usually better.
/** A voice's grade, guessed from its name: 3 or more is a natural one. @param {SpeechSynthesisVoice} v
 *  @returns {number} */
export const quality = (v) => {
  const n = String(v.name || '');
  return (
    (/natural|neural|enhanced|premium|wavenet|studio|online|siri/i.test(n) ? 3 : 0) +
    (/google|microsoft|samsung/i.test(n) ? 1 : 0) +
    (v.localService === false ? 1 : 0) -
    (/compact|espeak|robot|pico/i.test(n) ? 3 : 0)
  );
};
/** The best voice for the page's language, when it is a good one; else null (the device's default is used). */
export const bestVoice = () => {
  const v = voices();
  const want = pageLang().slice(0, 2);
  const b = v[0];
  return b && (b.lang || '').toLowerCase().startsWith(want) && quality(b) > 0 ? b : null;
};
/** The device's voices: the page's language first, then by grade, then by name. @returns {SpeechSynthesisVoice[]} */
export function voices() {
  let v = [];
  try {
    v = Array.from(synth().getVoices() || []);
  } catch (e) {
    v = [];
  }
  const want = pageLang().slice(0, 2);
  const rank = (x) => ((x.lang || '').toLowerCase().startsWith(want) ? 0 : 1);
  return v.sort((a, b) => rank(a) - rank(b) || quality(b) - quality(a) || String(a.name).localeCompare(String(b.name)));
}
// sets the chosen voice (or the best one) and the rate on an utterance
const dress = (u) => {
  const v = voice.name ? voices().find((x) => x.name === voice.name) : bestVoice();
  if (v) {
    u.voice = v;
    if (v.lang) u.lang = v.lang;
  }
  u.rate = voice.rate || 1;
};
/** Says the start of the current chunk in the chosen voice, so the reader can hear it. */
export const sample = () => {
  try {
    synth().cancel();
    const U = Utter();
    const u = new U(
      state.session.cur < 0
        ? state.session.a.title
        : state.session.chunks[state.session.cur].text.split(/\s+/).slice(0, SAMPLE_WORDS).join(' '),
    );
    dress(u);
    synth().speak(u);
  } catch (e) {
    /* no voice here */
  }
};
/** The voice list fills in late on some devices: the open Aa panel is drawn again when it does. */
export function watchVoices() {
  try {
    const sy = synth();
    if (sy && sy.addEventListener)
      sy.addEventListener('voiceschanged', () => {
        if (state.session && !panel.hidden) paintPanel();
      });
  } catch (e) {
    /* the list stays as it is */
  }
}
// Reads chunk i aloud, making it current, and goes on to the next when it ends.
function speakFrom(i) {
  if (!state.speaking || !state.session) return;
  if (i >= state.session.chunks.length) {
    listenStop();
    return;
  }
  if (i !== state.session.cur) {
    if (state.session.cur >= 0 && !state.session.timed.has(state.session.cur)) {
      state.session.timed.add(state.session.cur);
      state.session.tracker.record(state.session.cur, 0, 'skip');
    }
    setCur(i);
  } // heard, not timed
  const U = Utter();
  const u = new U(i < 0 ? state.session.a.title : state.session.chunks[i].text);
  const lang = document.documentElement.lang;
  if (lang) u.lang = lang;
  dress(u);
  const job = ++voiceJob;
  if (i >= 0)
    u.onboundary = (ev) => {
      if (!state.speaking || job !== voiceJob || !state.session || voice.follow === false) return;
      const share = spokenShare(ev, state.session.chunks[i].text.length); // null: not a word boundary
      if (share === null) return;
      if (!state.session.voiceWords) {
        state.session.voiceWords = true;
        paint();
      } // this voice reports its words: follow them instead of a timer
      voiceFill(i, share);
    };
  u.onend = () => {
    if (state.speaking && job === voiceJob) speakFrom(i + 1);
  };
  u.onerror = () => {
    if (job === voiceJob) listenStop();
  };
  try {
    synth().speak(u);
  } catch (e) {
    listenStop();
  }
}
/** Stops reading aloud. The chunk being heard is given to the tracker as skipped, and its clock starts afresh. */
export function listenStop() {
  state.speaking = false;
  voiceJob++;
  try {
    synth().cancel();
  } catch (e) {
    /* nothing to stop */
  }
  if (state.session) {
    state.session.t0 = now();
    if (state.session.cur >= 0 && !state.session.timed.has(state.session.cur)) {
      state.session.timed.add(state.session.cur);
      state.session.tracker.record(state.session.cur, 0, 'skip');
    }
    paint();
  }
}
/** Starts reading aloud from the current chunk, or stops. */
export function listenToggle() {
  if (!state.session || !canSpeak || !sheetEl.hidden) return;
  if (state.speaking) return listenStop();
  state.speaking = true;
  state.session.paintKey = '';
  paint();
  speakFrom(state.session.cur);
}
