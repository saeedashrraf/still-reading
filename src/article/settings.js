/* The reader's settings, chosen under Aa: the settings object (named voice, though it holds every setting, not only
 * the voice's), bringing settings saved in an earlier form up to date, reading and saving them in the extension's or
 * the userscript manager's storage, applying them to the page, and the step size they set (whole sentences, long
 * ones in parts, or a few words). */
import { cutOptionsFor, fewWordsFrom } from '../reader/settings.js';
import { GMX, ext } from './claude-client.js';
import { recut } from './session.js';
import { state } from './state.js';
import { accentNow, themeNow } from './themes.js';
import { isThread } from './thread.js';
import { paint, root, scrollToCur } from './view.js';

/** How the article is cut into chunks. In the thread: long sentences in parts (the default), whole sentences, or a
 *  few words at a time; in the page layouts, whole sentences. @returns {object} options for core.parse() */
export const cutOptions = () => cutOptionsFor(isThread(), voice.parts, voice.words);
/** For "A few words": at most this many in a chunk. @returns {number} */
export const fewWords = () => fewWordsFrom(voice.words);
const VKEY = 'still-reading-article:settings'; // the storage key of the saved settings
/** Text sizes in px, the same eight steps as the Claude version; voice.size is an index into them. */
export const SIZES = [13, 14.6, 16.6, 17.9, 19, 20.8, 22.7, 25];
/** Every setting, with its default; changed under Aa (settings-panel.js) and saved as a whole. */
export const voice = {
  name: '', // the voice's name; '' for the best one on this device
  rate: 1, // the voice's rate
  size: 4, // index into SIZES
  layout: window.__srPlain ? 'flowing' : 'thread' /* __srPlain: tests written for the page layout */,
  sound: true, // the click at each step
  sweep: false, // the word-by-word highlight
  colours: true, // a new highlight colour for each chunk (page layouts only)
  hlSpeed: 0.7, // the sweep's speed, as a share of reading pace
  follow: true, // while listening, the highlight follows the voice
  focus: false, // fade all but where you are
  short: false, // short lines
  wide: true, // wider spacing
  theme: '', // a theme's name; '' follows the device's light or dark setting
  accent: '', // an accent's name; '' for the first (Ink)
  parts: true, // the step size: true long sentences in parts, false whole sentences, 'fine' a few words
  v: 3, // the form these settings are saved in, for takeSaved()
};
// Takes saved settings, bringing an earlier form up to date once: in form 1 the sizes are counted without the two
// smallest and the sweep was on by default; form 2 is moved to the thread layout (unless one sentence per line was
// chosen) with focus off.
const takeSaved = (o) => {
  if (!o || typeof o !== 'object') return;
  if (!(o.v >= 2)) {
    o.size = (Number.isInteger(o.size) ? o.size : 2) + 2;
    o.sweep = false;
    o.v = 2;
  }
  if (!(o.v >= 3)) {
    if (o.layout !== 'stacked' && !window.__srPlain) o.layout = 'thread';
    o.focus = false;
    o.v = 3;
  }
  Object.assign(voice, o);
};
/** Shows the settings on the page: theme, accent, aids, text size, layout, and whether steps click. */
export const applySettings = () => {
  voice.size = Math.max(0, Math.min(SIZES.length - 1, Number.isInteger(voice.size) ? voice.size : 4));
  root.dataset.th = themeNow()[0];
  root.dataset.dark = themeNow()[4] ? '1' : '0';
  root.dataset.acc = accentNow();
  root.dataset.focus = voice.focus !== false ? '1' : '0';
  root.dataset.short = voice.short === true ? '1' : '0';
  root.dataset.wide = voice.wide !== false ? '1' : '0';
  root.style.setProperty('--size', SIZES[voice.size] + 'px');
  root.dataset.layout = ['thread', 'flowing', 'stacked'].includes(voice.layout) ? voice.layout : 'thread';
  state.sound = voice.sound !== false;
};
/** The saved settings, read once at start-up from the extension's or the userscript manager's storage. */
export function loadSettings() {
  try {
    if (ext)
      ext.get(VKEY, (r) => {
        if (r && r[VKEY]) takeSaved(r[VKEY]);
        applySettings();
      });
    else if (GMX && GMX.getValue)
      Promise.resolve(GMX.getValue(VKEY, '')).then(
        (v) => {
          try {
            if (v) takeSaved(JSON.parse(v));
          } catch (e) {
            /* keep the defaults */
          }
          applySettings();
        },
        () => {},
      );
  } catch (e) {
    /* keep the defaults */
  }
}
/** After a change: cuts the article again if the step size changed, and paints the current place afresh. */
export const afterSettings = () => {
  if (state.session) {
    if (state.session.cutKey !== JSON.stringify(cutOptions())) recut();
    state.session.paintKey = '';
    paint();
    scrollToCur();
  }
};
/** Saves the settings in the extension's or the userscript manager's storage. */
export const saveVoice = () => {
  try {
    if (ext) ext.set({ [VKEY]: voice });
    else if (GMX && GMX.setValue) GMX.setValue(VKEY, JSON.stringify(voice));
  } catch (e) {
    /* this visit only */
  }
};
