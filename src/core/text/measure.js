// How much there is to read in a piece of text: its words, and its load in "standard words".
// Used by text/steps.js to cut and weigh chunks; the tracker reads the load of each chunk.

/**
 * The words of a text: runs of letters and digits, kept whole across inner apostrophes, hyphens, dots and commas
 * ("don't", "3.5", "1,000").
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
  return text.match(/[\p{L}\p{N}]+(?:[’'\-.,][\p{L}\p{N}]+)*/gu) || [];
}

// Cost of one word in "standard words": an average 4.7-letter word costs about 1, long words a little more each
// letter, and anything with a digit in it 1.5.
function wordCost(tok) {
  if (/\p{N}/u.test(tok)) return 1.5;
  const n = tok.replace(/[^\p{L}]/gu, '').length;
  return 0.5 + 0.1 * n + (n > 8 ? 0.05 * (n - 8) : 0);
}

/**
 * The words in a text and its load: the cost of its words, plus a little for each pause mark (comma, dash,
 * bracket) and for the text as a whole.
 * @param {string} text
 * @returns {{ words: number, load: number }} load in standard words
 */
function measure(text) {
  const toks = tokenize(text);
  let s = 0;
  for (const t of toks) s += wordCost(t);
  const pauses = (text.match(/[,;:()—–]/g) || []).length;
  return { words: toks.length, load: s + 0.2 * pauses + 0.5 };
}

/**
 * The number of words in a text, as tokenize counts them.
 * @param {string} s
 * @returns {number}
 */
const wordCount = (s) => tokenize(s).length;

export { tokenize, measure, wordCount };
