/* Reading settings: layout (thread, flowing, stacked), how the text is cut into steps, text size and the
 * reading aids (focus, short lines, wide spacing), and applying them to the page.
 * Used by the session, the reader view and the settings panel. */
import { $, clamp } from './util.js';
import { loadStore } from './store.js';
import { cutOptionsFor, fewWordsFrom } from '../reader/settings.js';

export const SIZES = [0.82, 0.92, 1.04, 1.12, 1.19, 1.3, 1.42, 1.56];
// The stored 'size2' is an index into SIZES. A store may instead hold 'size', which counts from SIZES[SIZE_SHIFT];
// SIZE_DEFAULT is the 'size' used when neither is stored.
const SIZE_SHIFT = 2;
const SIZE_DEFAULT = 2;

export function applyLayout(layout) {
  $('text').classList.toggle('stacked', layout === 'stacked');
  $('text').classList.toggle('thread', layout === 'thread');
  $('reader').dataset.layout = layout;
  for (const b of $('settings').querySelectorAll('[data-layout]'))
    b.setAttribute('aria-pressed', String(b.dataset.layout === layout));
}
/* reading aids: focus (everything but where you are fades back), short lines, slightly wider spacing. Wider spacing is the only one on to begin with. */
export const aidOn = (k) => {
  const v = loadStore()[k];
  return k === 'wide' ? v !== false : v === true;
};
export function applyAids() {
  const reader = $('reader');
  for (const k of ['focus', 'short', 'wide']) reader.dataset[k] = aidOn(k) ? '1' : '0';
}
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
export const layoutNow = () => {
  const l = loadStore().layout;
  return ['thread', 'flowing', 'stacked'].includes(l) ? l : window.__srPlain ? 'flowing' : 'thread';
}; // __srPlain: tests written for the page layout
/** How a text is cut into steps. In the thread: long sentences in parts (the start), whole sentences, or a few words at a time. */
export const cutOptions = () => {
  const store = loadStore();
  return cutOptionsFor(layoutNow() === 'thread', store.parts, store.fewWords);
};
export const fewWords = () => fewWordsFrom(loadStore().fewWords); // "A few words": at most this many in a step
