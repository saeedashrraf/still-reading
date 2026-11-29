// Still Reading? core: the pure logic every program shares (cutting a text into chunks, the tracker, times, notes,
// the profile, the memory check, figures and PDF papers). No DOM and no browser globals: it runs in the page and
// under plain Node in the tests. The programs and the tests import only this file. The names exported here (and
// the default object holding the same) are what the programs rely on: add to them, do not rename them.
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

/** The whole core as one object, for callers that write core.parse(...). */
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

// The same, name by name.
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
