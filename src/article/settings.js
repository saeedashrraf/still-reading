/* The saved settings: the settings object (named voice, as it began with the voice settings), the move of old
 * saved settings to the current form, reading and saving them in the extension's or userscript manager's storage,
 * applying them to the page, and the step size they set (whole sentences, long ones in parts, or a few words). */
import { GMX, ext } from './claude-client.js';
import { recut } from './session.js';
import { state } from './state.js';
import { accentNow, themeNow } from './themes.js';
import { isThread } from './thread.js';
import { paint, root, scrollToCur } from './view.js';

/** How an article is cut into steps. In the thread: long sentences in parts (the start), whole sentences, or a few
 *  words at a time. */
const stepSize = () => (!isThread() || voice.parts === false ? 'whole' : voice.parts === 'fine' ? 'fine' : 'parts');
export const cutOptions = () =>
  ({
    whole: { maxWords: 45 },
    parts: { maxWords: 28 },
    fine: { maxWords: fewWords(), minWords: Math.max(1, Math.min(3, fewWords() >> 1)), fine: true },
  })[stepSize()];
// "A few words": at most this many in a step
export const fewWords = () =>
  Number.isInteger(voice.words) && voice.words >= 3 && voice.words <= 12 ? voice.words : 6;
const VKEY = 'still-reading-article:settings';
export const SIZES = [13, 14.6, 16.6, 17.9, 19, 20.8, 22.7, 25]; // the same eight steps as the Claude version
export const voice = {
  name: '',
  rate: 1,
  size: 4,
  layout: window.__srPlain ? 'flowing' : 'thread' /* __srPlain: tests written for the page layout */,
  sound: true,
  sweep: false,
  colours: true,
  hlSpeed: 0.7,
  follow: true,
  focus: false,
  short: false,
  wide: true,
  theme: '',
  accent: '',
  parts: true,
  v: 3,
};
// settings saved before the two smaller sizes and the still highlight became the start: move them over once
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
export const afterSettings = () => {
  if (state.S) {
    if (state.S.cutKey !== JSON.stringify(cutOptions())) recut();
    state.S.paintKey = '';
    paint();
    scrollToCur();
  }
};
export const saveVoice = () => {
  try {
    if (ext) ext.set({ [VKEY]: voice });
    else if (GMX && GMX.setValue) GMX.setValue(VKEY, JSON.stringify(voice));
  } catch (e) {
    /* this visit only */
  }
};
