/* Reading settings: layout (thread, flowing, stacked), how the text is cut into steps, text size and the
 * reading aids (focus, short lines, wide spacing), and applying them to the page.
 * Used by the session, the reader view and the settings panel. */
import { $, clamp } from './util.js';
import { loadStore } from './store.js';

export const SIZES = [0.82, 0.92, 1.04, 1.12, 1.19, 1.3, 1.42, 1.56]; // the first two were added later: 'size2' counts from the new start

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
  const r = $('reader');
  for (const k of ['focus', 'short', 'wide']) r.dataset[k] = aidOn(k) ? '1' : '0';
}
export function applySize() {
  const st = loadStore();
  const k = clamp(
    Number.isInteger(st.size2) ? st.size2 : (Number.isInteger(st.size) ? st.size : 2) + 2,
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
const stepSize = () => {
  const p = loadStore().parts;
  return layoutNow() !== 'thread' || p === false ? 'whole' : p === 'fine' ? 'fine' : 'parts';
};
export const cutOptions = () =>
  ({
    whole: { maxWords: 45 },
    parts: { maxWords: 28 },
    fine: { maxWords: fewWords(), minWords: Math.max(1, Math.min(3, fewWords() >> 1)), fine: true },
  })[stepSize()];
export const fewWords = () => {
  const n = loadStore().fewWords;
  return Number.isInteger(n) && n >= 3 && n <= 12 ? n : 6;
}; // "A few words": at most this many in a step
