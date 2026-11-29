/* The step size every reader offers: how a text is cut into chunks (whole sentences, long ones in parts, or a few
 * words at a time) and the bounds of "a few words". Pure: it is given the layout and the saved choices.
 * Must never touch the DOM, read storage or know which program it is in: each program reads its own saved
 * settings (under its own names) and passes them in. Used by the Claude version and the article reader. */

/** "A few words": the most words in a chunk may be set from min to max; start is used when nothing valid is saved. */
export const FEW_WORDS = { min: 3, max: 12, start: 6 };

/**
 * The most words in a chunk when cutting "a few words": the saved number if it is a whole number in bounds.
 * @param {*} saved the saved choice, as stored
 * @returns {number}
 */
export const fewWordsFrom = (saved) =>
  Number.isInteger(saved) && saved >= FEW_WORDS.min && saved <= FEW_WORDS.max ? saved : FEW_WORDS.start;

/**
 * Which cut is in use: 'whole' outside the thread or when parts are off, 'fine' for a few words, else 'parts'.
 * @param {boolean} thread whether the thread layout is showing
 * @param {*} parts the saved choice: false (whole sentences), 'fine' (a few words), anything else (in parts)
 * @returns {'whole' | 'fine' | 'parts'}
 */
export const stepSizeFor = (thread, parts) =>
  !thread || parts === false ? 'whole' : parts === 'fine' ? 'fine' : 'parts';

/**
 * The options handed to the core's parse() for the step size in use. Parts cut long sentences at 28 words rather
 * than 45; with a few words, a chunk under half the size (from 1 to 3 words) joins a neighbour.
 * @param {boolean} thread whether the thread layout is showing
 * @param {*} parts the saved step-size choice (see stepSizeFor)
 * @param {*} words the saved number of words for "a few words" (see fewWordsFrom)
 * @returns {{ maxWords: number, minWords?: number, fine?: boolean }}
 */
export function cutOptionsFor(thread, parts, words) {
  const few = fewWordsFrom(words);
  // the most words in a chunk, for each step size; a few words also says when a chunk is too short to stand alone
  return {
    whole: { maxWords: 45 },
    parts: { maxWords: 28 },
    fine: { maxWords: few, minWords: Math.max(1, Math.min(3, few >> 1)), fine: true },
  }[stepSizeFor(thread, parts)];
}
