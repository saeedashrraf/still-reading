/* Sound: the same short clicks as the article reader, made with the Web Audio API (src/reader/sound.js), and one of
 * the feed reader's own for a new post. blips counts them for the tests. */
import { saved } from './storage.js';
import { commonSounds, makeBlip } from '../reader/sound.js';

/** Tones asked for while sound is on, heard or not (the Claude version counts those started). */
export let blips = 0;
const blip = makeBlip({
  isOn: () => saved.sound !== false,
  onTry: () => {
    blips++;
  },
});
/** The clicks by name: next, back, mark and ask (shared), and post. */
export const SOUND = {
  ...commonSounds(blip),
  post: () => {
    blip(820, 0.07, 0.16);
    blip(1090, 0.08, 0.1, 0.06);
  }, // a second, higher click when you cross into a new post
};
