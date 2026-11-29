/* The click at each step: a short tone made in the browser with the Web Audio API, turned off under Aa. Every
 * click is counted in state.clicks whether or not it is heard, so the tests can check the steps. */
import { state } from './state.js';

// The click's shape, in seconds and gain: a quick rise to a soft peak, gone within a twentieth of a second, so it
// marks the step without drawing the ear. Exponential ramps cannot start or end at 0, hence the near-silent floor.
const SILENT = 0.0001;
const PEAK = 0.12;
const RISE_S = 0.004;
const FADE_S = 0.05;
const STOP_S = 0.06;

let audio = null; // made at the first click: browsers allow sound only after the reader has done something
/** Counts a click and plays it when sound is on. @param {number} freq the pitch in Hz, one per kind of move */
export function click(freq) {
  state.clicks++;
  if (!state.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const tone = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime;
    tone.type = 'triangle';
    tone.frequency.value = freq;
    gain.gain.setValueAtTime(SILENT, t);
    gain.gain.exponentialRampToValueAtTime(PEAK, t + RISE_S);
    gain.gain.exponentialRampToValueAtTime(SILENT, t + FADE_S);
    tone.connect(gain);
    gain.connect(audio.destination);
    tone.start(t);
    tone.stop(t + STOP_S);
  } catch (e) {
    /* no sound on this device */
  }
}
