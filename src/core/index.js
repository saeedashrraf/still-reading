/* Still Reading? — core logic. No DOM. Runs in the page and under Node tests. */
// The core's API in one place: every module's exports by name, and the whole of it as one object for callers that
// write C.parse(...). The programs and the tests import only this file.
import { parseBlocks, splitParagraphs } from './text/blocks.js';
import { splitSentences } from './text/sentences.js';
import { tokenize, measure } from './text/measure.js';
import { splitLong, parse, segment } from './text/steps.js';
import { median, mulberry32, hashString } from './math.js';
import { Tracker, DEFAULTS } from './tracker.js';
import { simulateTimes } from './simulate.js';
import { expectedSeconds, wordBudget, fmtClock } from './time.js';
import { dayStamp, slug, notesFilename, notesMarkdown, allNotesMarkdown } from './notes.js';
import { measuredProfile } from './profile.js';
import { pickQuizTargets } from './quiz.js';
import { parseFigure } from './figure.js';
import { paperFromPages, paperText, stripCitations } from './paper.js';

const SRCore = {
  splitParagraphs,
  splitSentences,
  splitLong,
  tokenize,
  measure,
  segment,
  parse,
  parseBlocks,
  parseFigure,
  paperFromPages,
  paperText,
  stripCitations,
  median,
  mulberry32,
  hashString,
  Tracker,
  DEFAULTS,
  simulateTimes,
  expectedSeconds,
  wordBudget,
  fmtClock,
  dayStamp,
  slug,
  notesFilename,
  notesMarkdown,
  allNotesMarkdown,
  measuredProfile,
  pickQuizTargets,
};

// Each part of the API by name, and the whole of it as one object for callers that write C.parse(...).
export {
  splitParagraphs,
  splitSentences,
  splitLong,
  tokenize,
  measure,
  segment,
  parse,
  parseBlocks,
  parseFigure,
  paperFromPages,
  paperText,
  stripCitations,
  median,
  mulberry32,
  hashString,
  Tracker,
  DEFAULTS,
  simulateTimes,
  expectedSeconds,
  wordBudget,
  fmtClock,
  dayStamp,
  slug,
  notesFilename,
  notesMarkdown,
  allNotesMarkdown,
  measuredProfile,
  pickQuizTargets,
};
export default SRCore;
