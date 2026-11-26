/* Sound: a soft click per sentence, and small chimes for marks, questions and the end, on or off.
 * Used by the session, the settings panel and the test hook (the number of sounds played). */
import { app } from './state.js';
import { loadStore } from './store.js';
import { commonSounds, makeBlip } from '../reader/sound.js';

/* ---------- sound: a soft click per sentence, on or off ---------- */
export const soundOn = () => loadStore().sound !== false;
// counted only once a tone has been started (the feed reader counts every one asked for)
const blip = makeBlip({ isOn: soundOn, onPlayed: () => app.soundCount++ });
export const SOUND = {
  ...commonSounds(blip),
  unmark: () => blip(900, 0.05, 0.08),
  done: () => {
    blip(660, 0.5, 0.1);
    blip(830, 0.5, 0.09, 0.1);
    blip(990, 0.7, 0.09, 0.2);
  },
};
