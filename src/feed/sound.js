/* Sound: the same short clicks as the reader, made with the Web Audio API.
 * blips counts them for the tests. */
import { saved } from './storage.js';

/* ---------- sound: the same short clicks as the reader ---------- */
let audio = null;
export let blips = 0;
function blip(freq, len, gain, when) {
  if (saved.sound === false) return;
  blips++;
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
  } catch (e) {
    /* no sound here: carry on silently */
  }
}
export const SOUND = {
  next: () => blip(820, 0.07, 0.16),
  post: () => {
    blip(820, 0.07, 0.16);
    blip(1090, 0.08, 0.1, 0.06);
  }, // a second, higher click when you cross into a new post
  back: () => blip(560, 0.07, 0.12),
  mark: () => {
    blip(1250, 0.06, 0.12);
    blip(1660, 0.09, 0.1, 0.07);
  },
  ask: () => {
    blip(660, 0.35, 0.12);
    blip(880, 0.45, 0.1, 0.12);
  },
};
