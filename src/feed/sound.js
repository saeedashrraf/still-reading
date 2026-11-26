/* Sound: the same short clicks as the reader, made with the Web Audio API.
 * blips counts them for the tests. */
import { saved } from './storage.js';
import { commonSounds, makeBlip } from '../reader/sound.js';

/* ---------- sound: the same short clicks as the reader ---------- */
export let blips = 0;
// every tone asked for while sound is on is counted, heard or not (the Claude version counts those started)
const blip = makeBlip({
  isOn: () => saved.sound !== false,
  onTry: () => {
    blips++;
  },
});
export const SOUND = {
  ...commonSounds(blip),
  post: () => {
    blip(820, 0.07, 0.16);
    blip(1090, 0.08, 0.1, 0.06);
  }, // a second, higher click when you cross into a new post
};
