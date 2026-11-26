// Text -> reading steps: long sentences cut at clauses, very short ones joined to a neighbour.
// parse() is the entry every program uses to turn a text into blocks and steps (chunks).

import { parseBlocks } from './blocks.js';
import { measure, wordCount } from './measure.js';
import { splitSentences, stripLinks } from './sentences.js';

/** A sentence over maxWords, cut where a clause ends. With `fine`, for short steps of a few words: it also cuts at
 *  any comma, then before a joining word ("that", "of", "with"), then at the middle, so that every piece fits. */
const JOINING =
  /\s+(?=(?:and|or|but|nor|so|yet|that|which|who|whom|whose|when|where|while|because|although|though|if|unless|until|since|as|than|to|of|in|on|at|for|with|by|from|into|onto|about|after|before|between|through|during|without|und|oder|aber|dass|weil|wenn|mit|von|zu|auf|aus|bei|nach)\s)/gi;
function splitFine(sentence, maxWords) {
  if (wordCount(sentence) <= maxWords) return [sentence];
  const mid = sentence.length / 2;
  const least = Math.min(3, Math.floor(maxWords / 2));
  for (const re of [
    /[;:—–]\s+/g,
    /,\s+(?=(?:and|but|or|which|because|while|although|so|und|aber|oder|weil|dass)\b)/gi,
    /,\s+/g,
    JOINING,
    /\s+/g,
  ]) {
    const cuts = [];
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(sentence)) !== null) {
      cuts.push(m.index + m[0].length);
      if (m[0].length === 0) re.lastIndex++;
    }
    cuts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    for (const cut of cuts) {
      const a = sentence.slice(0, cut).trim(),
        b = sentence.slice(cut).trim();
      if (wordCount(a) >= least && wordCount(b) >= least) return [...splitFine(a, maxWords), ...splitFine(b, maxWords)];
    }
  }
  return [sentence];
}
function splitLong(sentence, maxWords, fine) {
  if (fine) return splitFine(sentence, maxWords);
  if (wordCount(sentence) <= maxWords) return [sentence];
  const cands = [];
  const strong = /[;:—–]\s+/g;
  let m;
  while ((m = strong.exec(sentence)) !== null) cands.push(m.index + m[0].length);
  if (!cands.length) {
    const weak = /,\s+(?=(?:and|but|or|which|because|while|although|so|und|aber|oder|weil|dass)\b)/gi;
    while ((m = weak.exec(sentence)) !== null) cands.push(m.index + m[0].length);
  }
  if (!cands.length) return [sentence];
  const mid = sentence.length / 2;
  cands.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  const cut = cands[0];
  const a = sentence.slice(0, cut).trim();
  const b = sentence.slice(cut).trim();
  if (wordCount(a) < 6 || wordCount(b) < 6) return [sentence];
  return [...splitLong(a, maxWords), ...splitLong(b, maxWords)];
}

/**
 * A paragraph as reading steps. Each step is { t, sid, k, n }: its text, which sentence of the paragraph it came from,
 * and that it is part k of n of that sentence (n > 1 only when a long sentence was cut at a clause).
 */
function chunkParagraph(par, o) {
  const pieces = [];
  splitSentences(par).forEach((sentence, sid) => {
    const cut = splitLong(sentence, o.maxWords, o.fine);
    cut.forEach((t, k) => pieces.push({ t, sid, k, n: cut.length }));
  });
  const isShort = (p) => wordCount(p.t) < o.minWords;
  const fits = (a, b) => wordCount(a.t) + wordCount(b.t) <= o.maxWords;
  // A very short sentence joins a neighbour, so every step carries a usable amount of reading.
  // It counts as part of that neighbour.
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

/** Text -> { blocks, chunks }. A chunk is one reading step: a sentence, or a whole code block or table. */
function parse(text, opts) {
  const o = Object.assign({ minWords: 6, maxWords: 45 }, opts);
  const blocks = parseBlocks(text);
  const chunks = [];
  blocks.forEach((b, bi) => {
    b.chunks = [];
    if (b.type === 'h') return;
    if (b.type === 'code' || b.type === 'table') {
      const m = measure(b.text);
      chunks.push({
        i: chunks.length,
        para: bi,
        text: b.text,
        words: m.words,
        load: Math.max(m.load, 1),
        kind: 'block',
      });
      b.chunks.push(chunks.length - 1);
      return;
    }
    for (const step of chunkParagraph(stripLinks(b.text), o)) {
      const t = step.t;
      const m = measure(t);
      if (!m.words) continue;
      chunks.push({
        i: chunks.length,
        para: bi,
        text: t,
        words: m.words,
        load: m.load,
        kind: 'text',
        sent: bi + '.' + step.sid,
        part: step.k,
        parts: step.n,
      });
      b.chunks.push(chunks.length - 1);
    }
  });
  return { blocks: blocks.filter((b) => b.type === 'h' || b.chunks.length), chunks };
}
function segment(text, opts) {
  return parse(text, opts).chunks;
}

export { splitLong, parse, segment };
