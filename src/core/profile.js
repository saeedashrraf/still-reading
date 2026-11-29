// Profile: what was recorded about one reader across texts, as fixed sentences.
// Used by the Claude version's profile view. A sentence appears only once there is enough record to support it.

import { median } from './math.js';

// Records needed before a pattern is put into words: where the pace first goes off is said from this many texts,
// what marked sentences are like from this many marked and as many passed over. Fewer would be noise.
const MIN_TEXTS_FOR_FADE = 3;
const MIN_SENTENCES_TO_COMPARE = 5;
// The pace is given to the nearest this many words a minute: finer would claim more than is measured.
const WPM_STEP = 5;

/**
 * The reader's profile as sentences shown on the page.
 * @param {Array<object>} history one record per reading: timed (chunks timed), wpm, firstOff (how far in, from 0
 *   to 1, the pace first went off, or null), notes (chunks marked), nw and ow (words in marked and in passed-over
 *   chunks), oc (chunks passed over), rephrased (times simpler wording was asked for)
 * @param {{ onRight: number, onTotal: number, offRight: number, offTotal: number } | null} quiz memory-check
 *   answers so far, on followed and on off-pace sentences
 * @returns {string[]}
 */
function measuredProfile(history, quiz) {
  const lines = [];
  const n = history.length;
  if (!n) return lines;
  const total = (k) => history.reduce((a, h) => a + (h[k] || 0), 0);
  lines.push(`${n} ${n === 1 ? 'text' : 'texts'} read here, ${total('timed')} timed sentences.`);
  const paces = history.map((h) => h.wpm).filter((v) => Number.isFinite(v) && v > 0);
  if (paces.length) lines.push(`You read at about ${Math.round(median(paces) / WPM_STEP) * WPM_STEP} words a minute.`);
  const fades = history.map((h) => h.firstOff).filter((v) => v !== null && v !== undefined);
  if (fades.length >= MIN_TEXTS_FOR_FADE)
    lines.push(
      `When your pace broke away from a text, it first did so about ${Math.round(100 * median(fades))}% of the way in (from ${fades.length} texts).`,
    );
  const marked = total('notes');
  const passed = total('oc');
  if (marked >= MIN_SENTENCES_TO_COMPARE && passed >= MIN_SENTENCES_TO_COMPARE)
    lines.push(
      `The sentences you mark average ${Math.round(total('nw') / marked)} words. The ones you pass over average ${Math.round(total('ow') / passed)}.`,
    );
  else if (marked) lines.push(`${marked} ${marked === 1 ? 'sentence' : 'sentences'} marked so far.`);
  const rephrased = total('rephrased');
  if (rephrased) lines.push(`You asked for simpler wording ${rephrased} ${rephrased === 1 ? 'time' : 'times'}.`);
  if (quiz && quiz.onTotal)
    lines.push(
      `Memory checks: ${quiz.onRight} of ${quiz.onTotal} right on sentences you followed${quiz.offTotal ? `, ${quiz.offRight} of ${quiz.offTotal} on flagged ones` : ''}.`,
    );
  return lines;
}

export { measuredProfile };
