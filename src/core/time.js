// Time: how long a text should take one reader, how many words fit a time, and a m:ss clock.
// Used by the programs when they estimate reading times and ask Claude for a text of a given length.

import { DEFAULTS } from './tracker.js';

// Seconds counted for a glance at a code block or table, which is not timed.
const BLOCK_SECONDS = 3;
// The shortest text worth asking Claude for, in words.
const MIN_BUDGET_WORDS = 40;
// The share of the time left for reading words; the rest goes to the pauses between sentences.
const READING_SHARE = 0.9;

/**
 * How long the chunks should take a reader of pace `mu`, tapping included.
 * @param {Array<import('./text/steps.js').Chunk>} chunks
 * @param {number} mu the reader's pace: log seconds per standard word (see the tracker)
 * @param {number} [overhead] seconds per chunk spent tapping; the tracker's default when left out
 * @returns {number} seconds
 */
function expectedSeconds(chunks, mu, overhead) {
  const tapping = overhead === undefined ? DEFAULTS.overhead : overhead;
  let seconds = 0;
  for (const c of chunks) {
    seconds += c.kind === 'block' ? tapping + BLOCK_SECONDS : tapping + Math.exp(mu + Math.log(c.load));
  }
  return seconds;
}

/**
 * How many words to ask for so that a text takes `seconds` at `wpm`, leaving room for the pause between
 * sentences. Rounded to tens, never under 40.
 * @param {number} seconds
 * @param {number} wpm words a minute
 * @returns {number}
 */
function wordBudget(seconds, wpm) {
  return Math.max(MIN_BUDGET_WORDS, Math.round(((seconds / 60) * wpm * READING_SHARE) / 10) * 10);
}

/**
 * Seconds as a clock: 125.9 -> "2:05".
 * @param {number} sec
 * @returns {string}
 */
const fmtClock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');

export { expectedSeconds, wordBudget, fmtClock };
