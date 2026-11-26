/* The click at each step: a short tone made in the browser, off under Aa. Every step is counted (state.clicks)
 * whether or not it is heard. */
import { state } from './state.js';

/* ---------- sound ---------- */
let audio = null;
export function click(freq) {
  state.clicks++;
  if (!state.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(),
      g = audio.createGain(),
      t = audio.currentTime;
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g);
    g.connect(audio.destination);
    o.start(t);
    o.stop(t + 0.06);
  } catch (e) {
    /* no sound on this device */
  }
}
