/* The thread layout's reckoning, shared by the readers: which chunks make one sentence card, the card's header,
 * the time left, the pink "off pace" marks from the tracker, where the dot sits and when the page should scroll.
 * Pure functions of the chunks, the tracker and measured numbers: they return values and never touch the DOM or
 * know which program they are in; each program reads its own elements and applies the classes.
 * Used by the Claude version (src/app: thread.js, reader-view.js, highlight.js) and the article reader
 * (src/article: thread.js, view.js, highlight.js). */

/**
 * The first and last chunk of the sentence that chunk i is a part of, or null when the sentence is one chunk.
 * @param {Array<{ sent?: *, parts?: number }>} steps the chunks
 * @param {number} i
 * @returns {[number, number] | null}
 */
export function partsAround(steps, i) {
  const c = steps[i];
  if (!c || !(c.parts > 1)) return null;
  let from = i,
    to = i;
  while (from > 0 && steps[from - 1].sent === c.sent) from--;
  while (to < steps.length - 1 && steps[to + 1].sent === c.sent) to++;
  return from < to ? [from, to] : null;
}

/**
 * The small header over the card: "Sentence 4  ·  ¶2 · 1 of 3", "Sentence 4  ·  part 2 of 3", or for a code
 * block the program's own label.
 * @param {{ kind?: string, part?: number, parts?: number }} step the chunk at i
 * @param {number} i
 * @param {[number, number] | null} parts what partsAround() gave for i
 * @param {number[] | undefined} where [paragraph, sentence in it, sentences in it], or nothing to leave it out
 * @param {string} blockLabel the header of a code block (not timed)
 * @returns {string}
 */
export function cardHeader(step, i, parts, where, blockLabel) {
  if (step.kind === 'block') return blockLabel;
  if (parts) return `Sentence ${parts[0] + 1}  ·  part ${step.part + 1} of ${step.parts}`;
  const w = where;
  return `Sentence ${i + 1}` + (w ? `  ·  ¶${w[0]}` + (w[2] > 1 ? ` · ${w[1]} of ${w[2]}` : '') : '');
}

/**
 * The reader's pace in words a minute: the tracker's measure once it has a believable one (90 to 600), else
 * `fallback`. A tracker that is missing, not ready or fails gives the fallback.
 * @param {{ ready?: boolean, wpm: () => number } | null | undefined} tracker
 * @param {number} fallback
 * @returns {number}
 */
export function measuredWpm(tracker, fallback) {
  try {
    if (tracker && tracker.ready) {
      const x = tracker.wpm();
      if (x > 90 && x < 600) return x;
    }
  } catch (e) {
    /* keep the fallback */
  }
  return fallback;
}

/**
 * The words from each chunk to the end: out[j] = words in chunks j..end; out[steps.length] = 0.
 * @param {Array<{ words?: number }>} steps the chunks
 * @returns {number[]}
 */
export function wordsFromEach(steps) {
  const out = new Array(steps.length + 1).fill(0);
  for (let j = steps.length - 1; j >= 0; j--) out[j] = out[j + 1] + (steps[j].words || 0);
  return out;
}

/**
 * "· 4 min left" (or "· 4 min read" on the title), at least one minute; '' when no words are left.
 * @param {number} words the words still to come
 * @param {number} wpm the pace (never counted below 60)
 * @param {boolean} onTitle
 * @returns {string}
 */
export function timeLeftText(words, wpm, onTitle) {
  if (!words) return '';
  return `· ${Math.max(1, Math.round(words / Math.max(60, wpm)))} min ${onTitle ? 'read' : 'left'}`;
}

/**
 * The reading record on the line: for each of the 31 chunks up to i, whether the model now sees it as read off
 * pace (pink). Null when the tracker has no record yet (missing, not ready, or failing).
 * @param {*} tracker a core Tracker
 * @param {number} i the chunk you are on
 * @returns {Array<[number, boolean]> | null} [chunk, off pace?] pairs
 */
export function offPaceMarks(tracker, i) {
  try {
    if (!tracker || !tracker.ready) return null;
    const seen = tracker.compute();
    const out = [];
    for (let j = Math.max(0, i - 30); j <= Math.min(i, seen.N - 1); j++) {
      // a new time can change the reading of the sentences just before it
      const ob = tracker.obs[j];
      out.push([j, !!ob && ob.kind === 'read' && seen.smoothed[j] >= tracker.o.offAt]);
    }
    return out;
  } catch (e) {
    return null;
  }
}

/**
 * Where the dot sits on the line and how far the line is filled, in pixels.
 * @param {number[]} offsets the card's offsetTop and those of its offset parents up to the text, in that order
 * @param {boolean} onTitle whether the card is the title (the dot sits a little lower)
 * @returns {{ top: number, fill: number }}
 */
export function dotPlace(offsets, onTitle) {
  let y = onTitle ? 22 : 12;
  for (const o of offsets) y += o;
  y = Math.round(y);
  return { top: y, fill: y + 7 };
}

/**
 * Where to scroll the page to bring the current card into view, or null to stay. In the thread the card moves
 * down the line and the page follows only when the card's top leaves 10% to 52% of the view or its bottom passes
 * 86%; then the card goes to 30%. Outside the thread the sentence always goes to `lead` of the view.
 * @param {{ thread: boolean, scrollTop: number, top: number, bottom: number, height: number, lead: number }} m
 *   top and bottom of the card relative to the view's top; height of the view; lead a share of the height
 * @returns {number | null} the scrollTop wanted (not yet clamped at 0)
 */
export function scrollTarget({ thread, scrollTop, top, bottom, height, lead }) {
  if (!thread) return scrollTop + top - height * lead;
  if (top >= height * 0.1 && top <= height * 0.52 && bottom <= height * 0.86) return null;
  return scrollTop + top - height * 0.3;
}
