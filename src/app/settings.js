/* Reading settings: layout (thread, flowing, stacked), how the text is cut into chunks, text size and the
 * reading aids (focus, short lines, wide spacing), and applying them to the page.
 * Used by the session, the reader view and the settings panel; the Aa panel (settings-panel.js) changes them. */
import { $, clamp } from './util.js';
import { loadStore } from './store.js';
import { cutOptionsFor, fewWordsFrom } from '../reader/settings.js';

/** The text sizes offered, in rem, smallest first. */
export const SIZES = [0.82, 0.92, 1.04, 1.12, 1.19, 1.3, 1.42, 1.56];
// The stored 'size2' is an index into SIZES. A store may instead hold 'size', which counts from SIZES[SIZE_SHIFT];
// SIZE_DEFAULT is the 'size' used when neither is stored.
const SIZE_SHIFT = 2;
const SIZE_DEFAULT = 2;

/**
 * Show the text in a layout and mark its button in the Aa panel as pressed.
 * @param {'thread'|'flowing'|'stacked'} layout
 */
export function applyLayout(layout) {
  $('text').classList.toggle('stacked', layout === 'stacked');
  $('text').classList.toggle('thread', layout === 'thread');
  $('reader').dataset.layout = layout;
  for (const b of $('settings').querySelectorAll('[data-layout]'))
    b.setAttribute('aria-pressed', String(b.dataset.layout === layout));
}
/**
 * Whether a reading aid is on. Wide spacing is on unless turned off; the others are off unless turned on.
 * @param {'focus'|'short'|'wide'} k focus (everything but where you are fades back), short lines, or slightly
 *   wider spacing
 * @returns {boolean}
 */
export const aidOn = (k) => {
  const v = loadStore()[k];
  return k === 'wide' ? v !== false : v === true;
};
/** Put the reading aids on the reader as data attributes, which the styles act on. */
export function applyAids() {
  const reader = $('reader');
  for (const k of ['focus', 'short', 'wide']) reader.dataset[k] = aidOn(k) ? '1' : '0';
}
/**
 * Set the text size from the stored setting, apply the aids, and enable or disable the size buttons.
 * @returns {number} the size in use, as an index into SIZES
 */
export function applySize() {
  const store = loadStore();
  const k = clamp(
    Number.isInteger(store.size2)
      ? store.size2
      : (Number.isInteger(store.size) ? store.size : SIZE_DEFAULT) + SIZE_SHIFT,
    0,
    SIZES.length - 1,
  );
  $('text').style.setProperty('--read-size', SIZES[k] + 'rem');
  applyAids();
  $('size-down').disabled = k === 0;
  $('size-up').disabled = k === SIZES.length - 1;
  return k;
}
/**
 * The layout chosen, or the thread when none is. Tests written for the flowing layout set window.__srPlain.
 * @returns {'thread'|'flowing'|'stacked'}
 */
export const layoutNow = () => {
  const l = loadStore().layout;
  return ['thread', 'flowing', 'stacked'].includes(l) ? l : window.__srPlain ? 'flowing' : 'thread';
};
/**
 * How a text is cut into chunks: in the thread, long sentences in parts (the default), whole sentences, or a few
 * words at a time; outside it, whole sentences.
 * @returns {object} the options core.parse takes
 */
export const cutOptions = () => {
  const store = loadStore();
  return cutOptionsFor(layoutNow() === 'thread', store.parts, store.fewWords);
};
/**
 * For "A few words": the most words in one chunk.
 * @returns {number}
 */
export const fewWords = () => fewWordsFrom(loadStore().fewWords);
