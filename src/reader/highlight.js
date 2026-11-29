/* The highlight's timing, shared by the readers: the speed setting, the voice's pace, how long each word of the
 * sweep takes and when it starts, and which words the voice has already said.
 * Pure: given word lengths and paces it returns numbers and flags. Must never touch the DOM (each program splits
 * its sentence into word elements and sets their styles) or know which program it is in.
 * Used by the Claude version (src/app/highlight.js) and the article reader (src/article/highlight.js). */

// The highlight speed a reader may choose, and the one used when nothing valid is saved.
const SPEED_MIN = 0.3;
const SPEED_MAX = 1.5;
const SPEED_START = 0.7;
// A device voice at rate 1 says about this many words a minute.
const VOICE_WPM = 170;
// The share of a word's slot the wipe takes: nearly all of it behind a voice, which does not pause between words;
// less at reading pace, so that each word stands still a moment. Never shorter than WIPE_MIN_MS milliseconds.
const WIPE_SHARE_VOICE = 0.9;
const WIPE_SHARE_READING = 0.6;
const WIPE_MIN_MS = 60;
// Half a character of slack, so that a voice at the very start of a word counts as having said it.
const SAID_SLACK = 0.5;

/**
 * The highlight speed: the saved number if it is from 0.3 to 1.5 (rounded to a tenth), else 0.7.
 * @param {*} saved
 * @returns {number}
 */
export const hlSpeedFrom = (saved) => {
  const speed = Number(saved);
  return speed >= SPEED_MIN && speed <= SPEED_MAX ? Math.round(speed * 10) / 10 : SPEED_START;
};

/**
 * Milliseconds a word takes when a voice reads at `rate` (170 words a minute at rate 1).
 * @param {number} rate
 * @returns {number}
 */
export const voiceMsPerWord = (rate) => 60000 / (VOICE_WPM * rate);

/**
 * The sweep, word by word: each word gets a slot as long as it takes to read (or say), in proportion to its
 * length; the wipe takes the first part of the slot (90% following a voice, 60% at reading pace, never under
 * 60 ms) and the rest is a pause before the next word.
 * @param {number[]} lengths the length of each word as counted for its share
 * @param {number} total the length the shares are taken of
 * @param {number} gap milliseconds per word on average
 * @param {boolean} follow whether the sweep follows a voice
 * @returns {Array<{ delay: number, duration: number }>} whole milliseconds, for each word
 */
export function sweepTimings(lengths, total, gap, follow) {
  const out = [];
  let at = 0;
  for (const len of lengths) {
    const slot = (gap * lengths.length * len) / total;
    const wipe = slot * (follow ? WIPE_SHARE_VOICE : WIPE_SHARE_READING);
    out.push({ delay: Math.round(at), duration: Math.max(WIPE_MIN_MS, Math.round(wipe)) });
    at += slot;
  }
  return out;
}

/**
 * Which words the voice has said when it is `share` of the way through: a word counts once its start is
 * reached (with half a character of slack).
 * @param {number[]} lengths the length of each word
 * @param {number} share from 0 to 1
 * @param {number} total the length the share is taken of
 * @returns {boolean[]}
 */
export function saidWords(lengths, share, total) {
  const out = [];
  let seen = 0;
  for (const len of lengths) {
    out.push(seen <= share * total + SAID_SLACK);
    seen += len;
  }
  return out;
}
