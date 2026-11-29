/* Sound: a soft click per chunk, and small chimes for marks, questions and the end, on or off.
 * Used by the session, the settings panel and the test hook (window.__sr.sounds counts the sounds played). */
import { app } from './state.js';
import { loadStore } from './store.js';
import { commonSounds, makeBlip } from '../reader/sound.js';

/**
 * Whether sound is on (it is unless the reader turned it off).
 * @returns {boolean}
 */
export const soundOn = () => loadStore().sound !== false;
// counted only once a tone has been started (the feed reader counts every one asked for)
const blip = makeBlip({ isOn: soundOn, onPlayed: () => app.soundCount++ });
/** The sounds, each a function that plays it when sound is on: next, back, mark, unmark, ask and done. */
export const SOUND = {
  ...commonSounds(blip),
  unmark: () => blip(900, 0.05, 0.08),
  done: () => {
    blip(660, 0.5, 0.1);
    blip(830, 0.5, 0.09, 0.1);
    blip(990, 0.7, 0.09, 0.2);
  },
};
