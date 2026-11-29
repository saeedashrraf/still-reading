// Text -> chunks: long sentences cut at clauses, very short ones joined to a neighbour. A chunk is one step of
// the text, the unit the reader moves by (readers see it called a "step"). parse() is the entry every program uses
// to turn a text into blocks and chunks; the options decide the step size (see src/reader/settings.js).

import { parseBlocks } from './blocks.js';
import { measure, wordCount } from './measure.js';
import { splitSentences, stripLinks } from './sentences.js';

// The step size when the caller names none, in words: a shorter chunk joins a neighbour, a longer sentence is cut.
const DEFAULT_MIN_WORDS = 6;
const DEFAULT_MAX_WORDS = 45;
// The fewest words either part of a sentence cut at a clause may have: a shorter part reads as a fragment.
const MIN_PART_WORDS = 6;
// The fewest words a piece of a few-word cut may have (or half the step size, if that is less).
const MIN_PIECE_WORDS = 3;

/**
 * @typedef {object} Chunk one step of the text
 * @property {number} i its number, from 0
 * @property {number} para the number of the block it came from
 * @property {string} text
 * @property {number} words
 * @property {number} load how much there is to read, in standard words (text/measure.js)
 * @property {'text' | 'block'} kind 'block' for a whole code block or table, which is not timed
 * @property {string} [sent] which sentence it belongs to: "<block>.<sentence in the block>"
 * @property {number} [part] which part of that sentence it is, from 0
 * @property {number} [parts] how many parts the sentence was cut into
 */

// Where a few-word cut may fall before a joining word ("that", "of", "with"), in English and German.
const JOINING =
  /\s+(?=(?:and|or|but|nor|so|yet|that|which|who|whom|whose|when|where|while|because|although|though|if|unless|until|since|as|than|to|of|in|on|at|for|with|by|from|into|onto|about|after|before|between|through|during|without|und|oder|aber|dass|weil|wenn|mit|von|zu|auf|aus|bei|nach)\s)/gi;
// A sentence cut into pieces of at most maxWords: at a strong mark (; : dash), then before a joining word after a
// comma, then at any comma, then before a joining word, then at any space. Each round tries the cut nearest the
// middle first, and no piece may be shorter than a few words.
function splitFine(sentence, maxWords) {
  if (wordCount(sentence) <= maxWords) return [sentence];
  const mid = sentence.length / 2;
  const least = Math.min(MIN_PIECE_WORDS, Math.floor(maxWords / 2));
  for (const where of [
    /[;:—–]\s+/g,
    /,\s+(?=(?:and|but|or|which|because|while|although|so|und|aber|oder|weil|dass)\b)/gi,
    /,\s+/g,
    JOINING,
    /\s+/g,
  ]) {
    const cuts = [];
    let found;
    where.lastIndex = 0;
    while ((found = where.exec(sentence)) !== null) {
      cuts.push(found.index + found[0].length);
      if (found[0].length === 0) where.lastIndex++;
    }
    cuts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    for (const cut of cuts) {
      const head = sentence.slice(0, cut).trim(),
        tail = sentence.slice(cut).trim();
      if (wordCount(head) >= least && wordCount(tail) >= least) {
        return [...splitFine(head, maxWords), ...splitFine(tail, maxWords)];
      }
    }
  }
  return [sentence];
}
/**
 * A sentence over maxWords cut where a clause ends (; : dash, or a comma before a joining word), nearest the middle
 * first, never leaving a part under 6 words. With `fine`, for short chunks of a few words, it also cuts at any
 * comma, then before a joining word ("that", "of", "with"), then anywhere, so that every piece fits.
 * @param {string} sentence
 * @param {number} maxWords
 * @param {boolean} [fine]
 * @returns {string[]} the parts, in order; the sentence alone when it fits or cannot be cut
 */
function splitLong(sentence, maxWords, fine) {
  if (fine) return splitFine(sentence, maxWords);
  if (wordCount(sentence) <= maxWords) return [sentence];
  const cuts = [];
  const strong = /[;:—–]\s+/g;
  let found;
  while ((found = strong.exec(sentence)) !== null) cuts.push(found.index + found[0].length);
  if (!cuts.length) {
    const weak = /,\s+(?=(?:and|but|or|which|because|while|although|so|und|aber|oder|weil|dass)\b)/gi;
    while ((found = weak.exec(sentence)) !== null) cuts.push(found.index + found[0].length);
  }
  if (!cuts.length) return [sentence];
  const mid = sentence.length / 2;
  cuts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  const cut = cuts[0];
  const head = sentence.slice(0, cut).trim();
  const tail = sentence.slice(cut).trim();
  if (wordCount(head) < MIN_PART_WORDS || wordCount(tail) < MIN_PART_WORDS) return [sentence];
  return [...splitLong(head, maxWords), ...splitLong(tail, maxWords)];
}

// A paragraph as chunks. Each is { t, sid, k, n }: its text, which sentence of the paragraph it came from, and
// that it is part k of n of that sentence (n > 1 only when a long sentence was cut).
function chunkParagraph(paragraph, options) {
  const pieces = [];
  splitSentences(paragraph).forEach((sentence, sid) => {
    const cut = splitLong(sentence, options.maxWords, options.fine);
    cut.forEach((t, k) => pieces.push({ t, sid, k, n: cut.length }));
  });
  const isShort = (p) => wordCount(p.t) < options.minWords;
  const fits = (a, b) => wordCount(a.t) + wordCount(b.t) <= options.maxWords;
  // A very short sentence joins a neighbour, so that every chunk carries enough reading to be timed. It counts as
  // part of that neighbour.
  const steps = [];
  for (const p of pieces) {
    const prev = steps[steps.length - 1];
    if (prev && isShort(prev) && fits(prev, p))
      steps[steps.length - 1] = { t: prev.t + ' ' + p.t, sid: p.sid, k: p.k, n: p.n };
    else steps.push(p);
  }
  if (steps.length > 1) {
    const last = steps[steps.length - 1],
      before = steps[steps.length - 2];
    if (isShort(last) && fits(before, last))
      steps.splice(steps.length - 2, 2, { t: before.t + ' ' + last.t, sid: before.sid, k: before.k, n: before.n });
  }
  return steps;
}

/**
 * A text cut into blocks and chunks. Headings are kept as blocks but give no chunks; a code block or table is one
 * chunk; blocks left with no chunk are dropped.
 * @param {string} text plain text or Markdown
 * @param {{ minWords?: number, maxWords?: number, fine?: boolean }} [opts] a chunk shorter than minWords (6) joins
 *   a neighbour; a sentence over maxWords (45) is cut; fine cuts down to a few words (see splitLong)
 * @returns {{ blocks: Array<import('./blocks.js').Block>, chunks: Chunk[] }}
 */
function parse(text, opts) {
  const options = Object.assign({ minWords: DEFAULT_MIN_WORDS, maxWords: DEFAULT_MAX_WORDS }, opts);
  const blocks = parseBlocks(text);
  const chunks = [];
  blocks.forEach((block, blockIndex) => {
    block.chunks = [];
    if (block.type === 'h') return;
    if (block.type === 'code' || block.type === 'table') {
      const measured = measure(block.text);
      chunks.push({
        i: chunks.length,
        para: blockIndex,
        text: block.text,
        words: measured.words,
        load: Math.max(measured.load, 1),
        kind: 'block',
      });
      block.chunks.push(chunks.length - 1);
      return;
    }
    for (const piece of chunkParagraph(stripLinks(block.text), options)) {
      const measured = measure(piece.t);
      if (!measured.words) continue;
      chunks.push({
        i: chunks.length,
        para: blockIndex,
        text: piece.t,
        words: measured.words,
        load: measured.load,
        kind: 'text',
        sent: blockIndex + '.' + piece.sid,
        part: piece.k,
        parts: piece.n,
      });
      block.chunks.push(chunks.length - 1);
    }
  });
  return { blocks: blocks.filter((b) => b.type === 'h' || b.chunks.length), chunks };
}
/**
 * The chunks of a text alone, as parse() makes them.
 * @param {string} text
 * @param {object} [opts] as for parse()
 * @returns {Chunk[]}
 */
function segment(text, opts) {
  return parse(text, opts).chunks;
}

export { splitLong, parse, segment };
