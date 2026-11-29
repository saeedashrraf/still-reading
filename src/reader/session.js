/* The shared reckoning of a session: finding the same words again after the text is cut into chunks anew (a
 * change of step size or layout), so the reader stays where they were and their marks stay on the same words.
 * Pure: given the chunks before and after, it returns chunk numbers. Must never touch the DOM or the tracker, or
 * know which program it is in. Used by the Claude version (src/app/session.js) and the article reader
 * (src/article/session.js). */

/**
 * The number of words before chunk i.
 * @param {Array<{ words: number }>} steps the chunks
 * @param {number} i
 * @returns {number}
 */
export function wordsBefore(steps, i) {
  let words = 0;
  for (let k = 0; k < i; k++) words += steps[k].words;
  return words;
}

/**
 * The chunk holding word number w (counted from 0): the first chunk whose words reach past w, or the last one.
 * @param {Array<{ i: number, words: number }>} steps the chunks
 * @param {number} w
 * @returns {number} that chunk's number (its `i`)
 */
export function stepAtWord(steps, w) {
  let sum = 0;
  for (const step of steps) {
    sum += step.words;
    if (sum > w) return step.i;
  }
  return steps.length - 1;
}

/**
 * Where you are, and which chunks are marked, once the text is cut again: each is found by the words before it.
 * @param {Array<{ words: number }>} before the chunks as they were
 * @param {Array<{ i: number, words: number }>} after the chunks of the new cut
 * @param {number} cur the chunk you were on; below 0 for the title, which stays the title (-1)
 * @param {Iterable<number>} marks the chunks marked
 * @returns {{ cur: number, marks: number[] }} marks in the order given (a chunk may appear twice)
 */
export function samePlaces(before, after, cur, marks) {
  return {
    cur: cur < 0 ? -1 : stepAtWord(after, wordsBefore(before, cur)),
    marks: [...marks].map((i) => stepAtWord(after, wordsBefore(before, i))),
  };
}
