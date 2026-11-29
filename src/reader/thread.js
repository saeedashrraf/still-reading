/* The thread layout's reckoning, shared by the readers: which chunks make one sentence card, the card's header,
 * the time left, the pink "off pace" marks from the tracker, where the dot sits and when the page should scroll.
 * Pure functions of the chunks, the tracker and measured numbers: they return values and never touch the DOM or
 * know which program they are in; each program reads its own elements and applies the classes.
 * Used by the Claude version (src/app: thread.js, reader-view.js, highlight.js) and the article reader
 * (src/article: thread.js, view.js, highlight.js). */

// A measured pace outside these bounds (words a minute) is not believed: it is likelier a misreading than a reader.
const WPM_MIN = 90;
const WPM_MAX = 600;
// The slowest pace counted for the time left, in words a minute: anything slower is not a reading pace.
const WPM_FLOOR = 60;
// How many chunks before the current one have their pink mark brought up to date: a new time changes the model's
// view of recent chunks most.
const MARKS_BACK = 30;
// The dot's distance below the card's top, in pixels (lower on the title), and how far past it the line fills.
const DOT_TOP = 12;
const DOT_TOP_TITLE = 22;
const FILL_PAST_DOT = 7;
// The scroll zone, as shares of the view's height: the page stays while the card's top is between ZONE_TOP and
// ZONE_BOTTOM and its bottom above ZONE_FLOOR; once it leaves, the card's top goes to SCROLL_TO.
const ZONE_TOP = 0.1;
const ZONE_BOTTOM = 0.52;
const ZONE_FLOOR = 0.86;
const SCROLL_TO = 0.3;

/**
 * The first and last chunk of the sentence that chunk i is a part of, or null when the sentence is one chunk.
 * @param {Array<{ sent?: *, parts?: number }>} steps the chunks
 * @param {number} i
 * @returns {[number, number] | null}
 */
export function partsAround(steps, i) {
  const step = steps[i];
  if (!step || !(step.parts > 1)) return null;
  let from = i,
    to = i;
  while (from > 0 && steps[from - 1].sent === step.sent) from--;
  while (to < steps.length - 1 && steps[to + 1].sent === step.sent) to++;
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
  const place = where ? `  ·  ¶${where[0]}` + (where[2] > 1 ? ` · ${where[1]} of ${where[2]}` : '') : '';
  return `Sentence ${i + 1}` + place;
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
      const wpm = tracker.wpm();
      if (wpm > WPM_MIN && wpm < WPM_MAX) return wpm;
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
  const minutes = Math.max(1, Math.round(words / Math.max(WPM_FLOOR, wpm)));
  return `· ${minutes} min ${onTitle ? 'read' : 'left'}`;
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
    for (let j = Math.max(0, i - MARKS_BACK); j <= Math.min(i, seen.N - 1); j++) {
      // a new time can change the reading of the sentences just before it
      const recorded = tracker.obs[j];
      out.push([j, !!recorded && recorded.kind === 'read' && seen.smoothed[j] >= tracker.o.offAt]);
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
  let y = onTitle ? DOT_TOP_TITLE : DOT_TOP;
  for (const offset of offsets) y += offset;
  y = Math.round(y);
  return { top: y, fill: y + FILL_PAST_DOT };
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
  if (top >= height * ZONE_TOP && top <= height * ZONE_BOTTOM && bottom <= height * ZONE_FLOOR) return null;
  return scrollTop + top - height * SCROLL_TO;
}
