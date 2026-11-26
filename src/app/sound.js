/* Sound: a soft click per sentence, and small chimes for marks, questions and the end, on or off.
 * Used by the session, the settings panel and the test hook (the number of sounds played). */
import { app } from './state.js';
import { loadStore } from './store.js';

/* ---------- sound: a soft click per sentence, on or off ---------- */
let audio = null;
export const soundOn = () => loadStore().sound !== false;
function blip(freq, len, gain, when) {
  if (!soundOn()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audio) audio = new AC();
    if (audio.state === 'suspended') audio.resume();
    const t0 = audio.currentTime + (when || 0);
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    osc.connect(g);
    g.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + len + 0.02);
    app.soundCount++;
  } catch (e) {
    /* no sound in this view: carry on silently */
  }
}
export const SOUND = {
  next: () => blip(820, 0.07, 0.16),
  back: () => blip(560, 0.07, 0.12),
  mark: () => {
    blip(1250, 0.06, 0.12);
    blip(1660, 0.09, 0.1, 0.07);
  },
  unmark: () => blip(900, 0.05, 0.08),
  ask: () => {
    blip(660, 0.35, 0.12);
    blip(880, 0.45, 0.1, 0.12);
  },
  done: () => {
    blip(660, 0.5, 0.1);
    blip(830, 0.5, 0.09, 0.1);
    blip(990, 0.7, 0.09, 0.2);
  },
};
