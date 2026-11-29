/* The soft click: a short sine tone made with the Web Audio API, and the tones every reader plays for a step
 * forward, a step back, a mark and the probe. It uses the browser's audio, never the DOM, and does not know which
 * program it is in: each program says whether sound is on and how it counts the sounds (for its tests).
 * Used by the Claude version (src/app/sound.js) and the feed reader (src/feed/sound.js); the article reader's
 * click is a different tone (a triangle wave with its own envelope) and stays its own. */

// The tone's envelope: from near silence up to its gain in ATTACK seconds, then down to near silence by its end;
// the oscillator runs TAIL seconds longer so the fade is never cut off. An exponential ramp cannot start or end
// at 0, hence SILENT.
const SILENT = 0.0001;
const ATTACK = 0.004;
const TAIL = 0.02;

/**
 * A function that plays one tone: blip(freq, len, gain, when) plays `freq` Hz for `len` seconds at `gain`,
 * `when` seconds from now. Silent, without error, when the browser has no audio.
 * @param {{ isOn: () => boolean, onTry?: () => void, onPlayed?: () => void }} o
 *   isOn: whether sound is on (checked first, nothing happens when off);
 *   onTry: called for each tone asked for while sound is on, before any audio is made;
 *   onPlayed: called after a tone has been started
 * @returns {(freq: number, len: number, gain: number, when?: number) => void}
 */
export function makeBlip({ isOn, onTry, onPlayed }) {
  let audio = null;
  return function blip(freq, len, gain, when) {
    if (!isOn()) return;
    if (onTry) onTry();
    try {
      const AudioContextType = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextType) return;
      if (!audio) audio = new AudioContextType();
      if (audio.state === 'suspended') audio.resume();
      const start = audio.currentTime + (when || 0);
      const osc = audio.createOscillator();
      const volume = audio.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      volume.gain.setValueAtTime(SILENT, start);
      volume.gain.exponentialRampToValueAtTime(gain, start + ATTACK);
      volume.gain.exponentialRampToValueAtTime(SILENT, start + len);
      osc.connect(volume);
      volume.connect(audio.destination);
      osc.start(start);
      osc.stop(start + len + TAIL);
      if (onPlayed) onPlayed();
    } catch (e) {
      /* no sound here: carry on silently */
    }
  };
}

/**
 * The tones both readers share, played with `blip` (from makeBlip): a higher click forward than back, a rising
 * pair for a mark, and a longer, softer pair for the probe.
 * @param {(freq: number, len: number, gain: number, when?: number) => void} blip
 * @returns {{ next: () => void, back: () => void, mark: () => void, ask: () => void }}
 */
export const commonSounds = (blip) => ({
  next: () => blip(820, 0.07, 0.16),
  back: () => blip(560, 0.07, 0.12),
  mark: () => {
    blip(1250, 0.06, 0.12);
    blip(1660, 0.09, 0.1, 0.07);
  },
  ask: () => {
    blip(660, 0.35, 0.12);
    blip(880, 0.45, 0.1, 0.12);
  },
});
