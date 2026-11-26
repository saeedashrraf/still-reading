/* The shared reckoning of a reading session: finding the same words again after the text is cut anew (a change of
 * step size or layout), so the reader stays where they were and their marks stay on the same words.
 * Pure: given the steps before and after, it returns step numbers. Must never touch the DOM, the tracker or know
 * which program it is in. Used by the Claude version (src/app/session.js) and the article reader (session.js). */

/**
 * The number of words before step i.
 * @param {Array<{ words: number }>} steps
 * @param {number} i
 */
export function wordsBefore(steps, i) {
  let w = 0;
  for (let k = 0; k < i; k++) w += steps[k].words;
  return w;
}

/**
 * The step holding word number w (counted from 0): the first step whose words reach past w, or the last step.
 * @param {Array<{ i: number, words: number }>} steps
 * @param {number} w
 * @returns {number} that step's number (its `i`)
 */
export function stepAtWord(steps, w) {
  let sum = 0;
  for (const c of steps) {
    sum += c.words;
    if (sum > w) return c.i;
  }
  return steps.length - 1;
}

/**
 * Where you are, and which steps are marked, once the text is cut again: each is found by the words before it.
 * @param {Array<{ words: number }>} before the steps as they were
 * @param {Array<{ i: number, words: number }>} after the steps of the new cut
 * @param {number} cur the step you were on; below 0 for the title, which stays the title (-1)
 * @param {Iterable<number>} marks the steps marked
 * @returns {{ cur: number, marks: number[] }} marks in the order given (a step may appear twice)
 */
export function samePlaces(before, after, cur, marks) {
  return {
    cur: cur < 0 ? -1 : stepAtWord(after, wordsBefore(before, cur)),
    marks: [...marks].map((i) => stepAtWord(after, wordsBefore(before, i))),
  };
}
